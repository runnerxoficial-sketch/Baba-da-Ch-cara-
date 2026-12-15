import { useMemo, useState } from 'react';
import {
  Award,
  RefreshCw,
  Search,
  Shield,
  Trophy,
  Users,
} from 'lucide-react';
import {
  Associado,
  NivelAcesso,
  TimeCampeonato,
  VotoCapitaoRodada,
} from '../types/club';
import {
  calcularNotasCapitaesCampeonato,
  formatNotaMediaPt,
} from '../utils/notasJogadores';
import { TeamEscudo } from './TeamEscudo';

interface NotasCapitaesTabProps {
  nivelAcesso: NivelAcesso;
  isYuri: boolean;
  associados: Associado[];
  times: TimeCampeonato[];
  votosCapitaes: VotoCapitaoRodada[];
  diasDeVotacao: Array<{
    rodadaRef: number;
    tituloCompleto: string;
    ordinalLabel?: string;
  }>;
  onRefreshVotos?: () => Promise<void>;
  onSelectAssociado?: (associado: Associado) => void;
}

type SortMode = 'media_desc' | 'media_asc' | 'capitaes_desc' | 'nome_asc';
type PosicaoFiltro = 'todas' | 'Zagueiro' | 'Lateral' | 'Meio-campo' | 'Atacante' | 'Linha';

function getNotaColor(media: number): string {
  if (media >= 4) {
    return 'bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] border-[#A3E635]/50';
  }
  if (media >= 3) {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40';
  }
  return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40';
}

export function NotasCapitaesTab({
  nivelAcesso,
  isYuri,
  associados,
  times,
  votosCapitaes,
  diasDeVotacao,
  onRefreshVotos,
  onSelectAssociado,
}: NotasCapitaesTabProps) {
  const [busca, setBusca] = useState('');
  const [filtroPosicao, setFiltroPosicao] = useState<PosicaoFiltro>('todas');
  const [filtroTime, setFiltroTime] = useState<string>('todos');
  const [filtroRodada, setFiltroRodada] = useState<'todas' | number>('todas');
  const [ordenacao, setOrdenacao] = useState<SortMode>('media_desc');
  const [refreshing, setRefreshing] = useState(false);

  const canAccess = nivelAcesso === 'direcao' || isYuri;

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);

  const votesWithNotasCount = useMemo(
    () =>
      votosCapitaes.filter(
        (v) =>
          v.eleitorTipo !== 'convidado' &&
          v.notas &&
          Object.keys(v.notas).length > 0
      ).length,
    [votosCapitaes]
  );

  const allItems = useMemo(
    () =>
      calcularNotasCapitaesCampeonato({
        votosCapitaes,
        associados,
        diasDeVotacao,
      }),
    [votosCapitaes, associados, diasDeVotacao]
  );

  const filteredItems = useMemo(() => {
    const q = busca.trim().toLowerCase();

    const mapped = allItems
      .map((item) => {
        if (filtroRodada === 'todas') {
          return {
            ...item,
            mediaExibida: item.mediaGeral,
            qtdCapitaesExibida: item.qtdCapitaes,
          };
        }
        const roundEntry = item.porRodada.find((r) => r.rodada === filtroRodada);
        if (!roundEntry) return null;
        return {
          ...item,
          mediaExibida: roundEntry.media,
          qtdCapitaesExibida: roundEntry.qtdCapitaes,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .filter((item) => {
        const a = item.associado;
        if (filtroPosicao !== 'todas' && a.posicao !== filtroPosicao) return false;
        if (filtroTime !== 'todos' && a.timeId !== filtroTime) return false;
        if (!q) return true;
        return (
          a.nome.toLowerCase().includes(q) ||
          a.apelido.toLowerCase().includes(q) ||
          String(a.numeroCamisa ?? '').includes(q) ||
          (teamMap.get(a.timeId || '')?.nomeTime || '').toLowerCase().includes(q)
        );
      });

    return [...mapped].sort((a, b) => {
      if (ordenacao === 'media_desc') {
        return (
          b.mediaExibida - a.mediaExibida ||
          b.qtdCapitaesExibida - a.qtdCapitaesExibida ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
        );
      }
      if (ordenacao === 'media_asc') {
        return (
          a.mediaExibida - b.mediaExibida ||
          b.qtdCapitaesExibida - a.qtdCapitaesExibida ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
        );
      }
      if (ordenacao === 'capitaes_desc') {
        return (
          b.qtdCapitaesExibida - a.qtdCapitaesExibida ||
          b.mediaExibida - a.mediaExibida ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
        );
      }
      return (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      );
    });
  }, [allItems, filtroRodada, filtroPosicao, filtroTime, busca, ordenacao, teamMap]);

  if (!canAccess) {
    return (
      <div className="bg-white dark:bg-[#0C2422] border border-amber-500/40 rounded-2xl p-6 text-center space-y-2">
        <Shield className="w-7 h-7 text-amber-500 mx-auto" />
        <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
          Acesso exclusivo da Direção
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          As notas dadas pelos capitães durante o campeonato são confidenciais e visíveis apenas para a Direção.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Award className="w-5 h-5 text-amber-500 shrink-0" />
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                Notas dos Capitães no Campeonato (0 a 5)
              </h2>
              <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold uppercase">
                Só Direção
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Consolidado sigiloso das notas (0 a 5) atribuídas pelos capitães na votação por dia. Nunca é exibido a capitães, associados ou visitantes, nem entra em PNG/WhatsApp.
            </p>
          </div>

          {onRefreshVotos && (
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefreshVotos();
                } finally {
                  setRefreshing(false);
                }
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Atualizar notas</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Jogadores avaliados
            </p>
            <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
              {allItems.length}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Cédulas com notas
            </p>
            <p className="font-mono text-lg font-extrabold text-[#65A30D] dark:text-[#A3E635]">
              {votesWithNotasCount}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Maior média atual
            </p>
            <p className="font-mono text-lg font-extrabold text-amber-600 dark:text-amber-300">
              {allItems[0]
                ? `${formatNotaMediaPt(allItems[0].mediaGeral)} (${
                    allItems[0].associado.apelido || allItems[0].associado.nome
                  })`
                : '—'}
            </p>
          </div>
        </div>

        {/* Filtros */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar jogador ou time..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
            />
          </div>

          <select
            aria-label="Filtrar por rodada"
            value={filtroRodada === 'todas' ? 'todas' : String(filtroRodada)}
            onChange={(e) =>
              setFiltroRodada(e.target.value === 'todas' ? 'todas' : Number(e.target.value))
            }
            className="lg:col-span-3 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="todas">Média geral do campeonato</option>
            {diasDeVotacao.map((d) => (
              <option key={d.rodadaRef} value={d.rodadaRef}>
                {d.tituloCompleto}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por time"
            value={filtroTime}
            onChange={(e) => setFiltroTime(e.target.value)}
            className="lg:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="todos">Todos times</option>
            {times.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nomeTime}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por posição"
            value={filtroPosicao}
            onChange={(e) => setFiltroPosicao(e.target.value as PosicaoFiltro)}
            className="lg:col-span-1 min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="todas">Posição</option>
            <option value="Zagueiro">Zagueiro</option>
            <option value="Lateral">Lateral</option>
            <option value="Meio-campo">Meio-campo</option>
            <option value="Atacante">Atacante</option>
            <option value="Linha">Linha</option>
          </select>

          <select
            aria-label="Ordenar ranking"
            value={ordenacao}
            onChange={(e) => setOrdenacao(e.target.value as SortMode)}
            className="lg:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="media_desc">Maior média</option>
            <option value="media_asc">Menor média</option>
            <option value="capitaes_desc">Mais capitães</option>
            <option value="nome_asc">Nome (A–Z)</option>
          </select>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-8 text-center space-y-2">
          <Trophy className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Nenhuma nota de capitão registrada para este filtro ainda
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Quando os capitães enviarem suas notas opcionais (0 a 5) na aba &quot;Votação por Dia&quot;, o ranking por média aparecerá aqui automaticamente.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
          <div className="divide-y divide-slate-200/80 dark:divide-emerald-900/50">
            {filteredItems.map((item, idx) => {
              const a = item.associado;
              const team = a.timeId ? teamMap.get(a.timeId) : undefined;
              return (
                <div
                  key={a.id}
                  className="px-4 py-3.5 space-y-2 hover:bg-slate-50/70 dark:hover:bg-[#112E2B]/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? 'bg-amber-400 text-slate-950'
                            : idx === 1
                            ? 'bg-slate-300 text-slate-900'
                            : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {onSelectAssociado ? (
                            <button
                              type="button"
                              onClick={() => onSelectAssociado(a)}
                              className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white hover:underline cursor-pointer text-left truncate"
                            >
                              {a.apelido || a.nome}
                            </button>
                          ) : (
                            <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                              {a.apelido || a.nome}
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#071716] text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            {a.posicao}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 truncate">
                          {team && <TeamEscudo team={team} size="2xs" />}
                          <span>{team?.nomeTime || 'Sem time'}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>
                          {item.qtdCapitaesExibida}{' '}
                          {item.qtdCapitaesExibida === 1 ? 'capitão' : 'capitães'}
                        </span>
                      </span>

                      <span
                        className={`px-3 py-1 rounded-xl border text-xs font-extrabold font-mono ${getNotaColor(
                          item.mediaExibida
                        )}`}
                      >
                        média {formatNotaMediaPt(item.mediaExibida)} / 5
                      </span>
                    </div>
                  </div>

                  {/* Desdobramento por rodada + média geral */}
                  <div className="flex flex-wrap items-center gap-1.5 pl-10 text-[11px]">
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-[#A3E635] font-bold">
                      Geral: {formatNotaMediaPt(item.mediaGeral)} ({item.totalAvaliacoes} aval.)
                    </span>
                    {item.porRodada.map((r) => (
                      <span
                        key={r.rodada}
                        className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-slate-600 dark:text-slate-300 font-mono"
                      >
                        {r.rotulo}: <strong>{formatNotaMediaPt(r.media)}</strong> ({r.qtdCapitaes} cap.)
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
