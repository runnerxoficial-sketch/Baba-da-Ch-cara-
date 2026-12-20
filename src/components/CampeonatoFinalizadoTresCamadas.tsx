import { useMemo, useState } from 'react';
import { Award, ListOrdered, Shield, Trophy } from 'lucide-react';
import {
  Associado,
  Campeonato,
  Jogo,
  JogoEvento,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { calcularClassificacaoCompleta } from '../utils/tournamentEngine';

interface Props {
  campeonato: Campeonato;
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  associados: Associado[];
  isDirecao: boolean;
  onUpdateCampeonato?: (patch: Partial<Campeonato>) => void;
}

/**
 * Campeonato finalizado guardado na aba Campeonatos/Histórico, em três
 * camadas: 1) resumo e premiações, 2) classificação completa,
 * 3) jogos/súmulas/gols/cartões/disciplina (somente leitura).
 */
export function CampeonatoFinalizadoTresCamadas({
  campeonato,
  times,
  jogos,
  eventos,
  sumulas,
  associados,
  isDirecao,
  onUpdateCampeonato,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [camada, setCamada] = useState<1 | 2 | 3>(1);

  const jogosCamp = useMemo(
    () =>
      jogos
        .filter((j) => !j.campeonatoId || j.campeonatoId === campeonato.id)
        .sort((a, b) => (a.numeroJogo ?? 99) - (b.numeroJogo ?? 99)),
    [jogos, campeonato.id]
  );
  const final = jogosCamp.find((j) => j.fase === 'final');
  const nomeTime = (id?: string) =>
    times.find((t) => t.id === id)?.nomeTime || 'A definir';
  const nomeAssoc = (id?: string) => {
    const a = associados.find((x) => x.id === id);
    return a ? a.apelido || a.nome : 'A definir pela diretoria';
  };

  const sumulaFinal = final ? sumulas.find((s) => s.jogoId === final.id) : undefined;
  const penMandante = (sumulaFinal?.penaltis || []).filter(
    (p) => p.timeId === final?.timeMandanteId && p.convertido
  ).length;
  const penVisitante = (sumulaFinal?.penaltis || []).filter(
    (p) => p.timeId === final?.timeVisitanteId && p.convertido
  ).length;
  const campeaoId =
    final && final.placarMandante !== null && final.placarVisitante !== null
      ? final.placarMandante > final.placarVisitante ||
        (final.placarMandante === final.placarVisitante && penMandante > penVisitante)
        ? final.timeMandanteId
        : final.timeVisitanteId
      : undefined;
  const viceId = campeaoId
    ? campeaoId === final?.timeMandanteId
      ? final?.timeVisitanteId
      : final?.timeMandanteId
    : undefined;

  const artilharia = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const ev of eventos) {
      if (ev.tipo !== 'gol') continue;
      if (!jogosCamp.some((j) => j.id === ev.jogoId)) continue;
      contagem.set(ev.associadoId, (contagem.get(ev.associadoId) || 0) + 1);
    }
    return [...contagem.entries()]
      .map(([associadoId, gols]) => ({ associadoId, gols }))
      .sort((a, b) => b.gols - a.gols);
  }, [eventos, jogosCamp]);
  const maxGols = artilharia[0]?.gols || 0;
  const artilheiros = artilharia.filter((a) => a.gols === maxGols && maxGols > 0);

  const classificacao = useMemo(
    () => calcularClassificacaoCompleta(times, jogosCamp, eventos, sumulas).linhas,
    [times, jogosCamp, eventos, sumulas]
  );

  const cartoes = useMemo(() => {
    const contagem = new Map<string, { amarelos: number; vermelhos: number }>();
    for (const ev of eventos) {
      if (ev.tipo !== 'amarelo' && ev.tipo !== 'vermelho') continue;
      if (!jogosCamp.some((j) => j.id === ev.jogoId)) continue;
      const atual = contagem.get(ev.associadoId) || { amarelos: 0, vermelhos: 0 };
      if (ev.tipo === 'amarelo') atual.amarelos += 1;
      else atual.vermelhos += 1;
      contagem.set(ev.associadoId, atual);
    }
    return [...contagem.entries()]
      .map(([associadoId, c]) => ({ associadoId, ...c }))
      .sort((a, b) => b.vermelhos - a.vermelhos || b.amarelos - a.amarelos);
  }, [eventos, jogosCamp]);

  if (!final || final.status !== 'finalizado') return null;

  const premiacaoSelect = (
    label: string,
    valor: string | undefined,
    campo: 'melhorJogadorAssociadoId' | 'melhorGoleiroAssociadoId'
  ) => (
    <div className="rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className="text-sm font-extrabold text-slate-900 dark:text-white">
        {nomeAssoc(valor)}
      </p>
      {isDirecao && onUpdateCampeonato && (
        <select
          aria-label={`Definir ${label}`}
          value={valor || ''}
          onChange={(e) =>
            onUpdateCampeonato({ [campo]: e.target.value || undefined })
          }
          className="mt-2 w-full min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
        >
          <option value="">A definir pela diretoria</option>
          {associados
            .filter((a) => a.status === 'ativo')
            .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR'))
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.apelido || a.nome}
              </option>
            ))}
        </select>
      )}
    </div>
  );

  return (
    <section className="rounded-3xl border border-emerald-900/60 bg-white dark:bg-[#0C2422] p-4 sm:p-5 space-y-4">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
          <span>
            <span className="block font-display text-base font-extrabold text-slate-900 dark:text-white">
              {campeonato.rotuloEdicao} — {campeonato.tema}
            </span>
            <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Finalizado · Campeão: {nomeTime(campeaoId)} · Toque para ver todas as informações
            </span>
          </span>
        </span>
        <span className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635]">
          {aberto ? 'Fechar' : 'Abrir'}
        </span>
      </button>

      {aberto && (
        <>
          <div className="flex flex-wrap gap-2">
            {(
              [
                [1, '1ª camada · Resumo e premiações', Award],
                [2, '2ª camada · Classificação', ListOrdered],
                [3, '3ª camada · Jogos e súmulas', Shield],
              ] as const
            ).map(([n, label, Icon]) => (
              <button
                key={n}
                type="button"
                onClick={() => setCamada(n)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  camada === n
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {camada === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#A3E635]/10 border border-[#A3E635]/40 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Campeão</p>
                <p className="text-base font-extrabold text-slate-900 dark:text-white">{nomeTime(campeaoId)}</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Final: {nomeTime(final.timeMandanteId)} {final.placarMandante} x {final.placarVisitante}{' '}
                  {nomeTime(final.timeVisitanteId)}
                  {penMandante || penVisitante ? ` · Pênaltis ${penMandante} a ${penVisitante}` : ''}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Vice-campeão</p>
                <p className="text-base font-extrabold text-slate-900 dark:text-white">{nomeTime(viceId)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Artilheiro(s)</p>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {artilheiros.length
                    ? `${artilheiros.map((a) => nomeAssoc(a.associadoId)).join(' e ')} — ${maxGols} gols`
                    : 'A definir pela diretoria'}
                </p>
              </div>
              {premiacaoSelect('Melhor jogador', campeonato.melhorJogadorAssociadoId, 'melhorJogadorAssociadoId')}
              {premiacaoSelect('Melhor goleiro', campeonato.melhorGoleiroAssociadoId, 'melhorGoleiroAssociadoId')}
            </div>
          )}

          {camada === 2 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 dark:text-slate-400">
                    <th className="py-1 pr-2">#</th><th className="py-1 pr-2">Clube</th>
                    <th className="py-1 pr-2">PTS</th><th className="py-1 pr-2">J</th>
                    <th className="py-1 pr-2">V</th><th className="py-1 pr-2">E</th>
                    <th className="py-1 pr-2">D</th><th className="py-1 pr-2">GP</th>
                    <th className="py-1 pr-2">GC</th><th className="py-1 pr-2">SG</th>
                    <th className="py-1">%</th>
                  </tr>
                </thead>
                <tbody>
                  {classificacao.map((l, idx) => (
                    <tr key={l.time.id} className="border-t border-slate-200 dark:border-emerald-900/40 font-semibold text-slate-800 dark:text-slate-100">
                      <td className="py-1.5 pr-2">{idx + 1}</td>
                      <td className="py-1.5 pr-2">{l.time.nomeTime}</td>
                      <td className="py-1.5 pr-2 font-extrabold">{l.pontos}</td>
                      <td className="py-1.5 pr-2">{l.jogos}</td>
                      <td className="py-1.5 pr-2">{l.vitorias}</td>
                      <td className="py-1.5 pr-2">{l.empates}</td>
                      <td className="py-1.5 pr-2">{l.derrotas}</td>
                      <td className="py-1.5 pr-2">{l.golsPro}</td>
                      <td className="py-1.5 pr-2">{l.golsContra}</td>
                      <td className="py-1.5 pr-2">{l.saldoGols > 0 ? `+${l.saldoGols}` : l.saldoGols}</td>
                      <td className="py-1.5">{l.jogos ? `${((l.pontos / (l.jogos * 3)) * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {camada === 3 && (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Somente leitura — jogos, súmulas, gols, cartões e disciplina do campeonato finalizado.
              </p>
              <div className="space-y-1.5">
                {jogosCamp.map((j) => {
                  const golsJogo = eventos.filter((e) => e.jogoId === j.id && e.tipo === 'gol');
                  const cartoesJogo = eventos.filter(
                    (e) => e.jogoId === j.id && (e.tipo === 'amarelo' || e.tipo === 'vermelho')
                  );
                  return (
                    <div key={j.id} className="rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 px-3 py-2 text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">
                        Jogo {String(j.numeroJogo ?? '').padStart(2, '0')} · {j.rotuloData} —{' '}
                        {nomeTime(j.timeMandanteId)} {j.placarMandante ?? '–'} x {j.placarVisitante ?? '–'}{' '}
                        {nomeTime(j.timeVisitanteId)}
                        {j.fase === 'final' && (penMandante || penVisitante)
                          ? ` · Pênaltis ${penMandante} a ${penVisitante}`
                          : ''}
                      </p>
                      {golsJogo.length > 0 && (
                        <p className="text-slate-600 dark:text-slate-300">
                          Gols: {golsJogo.map((e) => nomeAssoc(e.associadoId)).join(', ')}
                        </p>
                      )}
                      {cartoesJogo.length > 0 && (
                        <p className="text-slate-600 dark:text-slate-300">
                          Cartões:{' '}
                          {cartoesJogo
                            .map((e) => `${nomeAssoc(e.associadoId)} (${e.tipo === 'vermelho' ? 'vermelho' : 'amarelo'})`)
                            .join(', ')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              {artilharia.length > 0 && (
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  <strong>Artilharia:</strong>{' '}
                  {artilharia.slice(0, 10).map((a) => `${nomeAssoc(a.associadoId)} ${a.gols}`).join(' · ')}
                </p>
              )}
              {cartoes.length > 0 && (
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  <strong>Disciplina:</strong>{' '}
                  {cartoes
                    .slice(0, 10)
                    .map(
                      (c) =>
                        `${nomeAssoc(c.associadoId)} (${c.amarelos} amarelo${c.amarelos === 1 ? '' : 's'}${c.vermelhos ? `, ${c.vermelhos} vermelho` : ''})`
                    )
                    .join(' · ')}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
