import { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, Star, X } from 'lucide-react';
import {
  Associado,
  Jogo,
  NivelAcesso,
  SumulaJogo,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoCraque,
} from '../types/club';
import { getStatusPrazoVotacao, VotacaoPrazoControls } from './VotacaoPrazoControls';

interface CraqueVotacaoModalProps {
  open: boolean;
  onClose: () => void;
  jogo: Jogo;
  mandante: TimeCampeonato;
  visitante: TimeCampeonato;
  sumula?: SumulaJogo;
  associados: Associado[];
  votosJogo: VotoCraque[];
  nivelAcesso: NivelAcesso;
  onRegistrarVoto: (eleitorId: string, candidatoId: string) => void;
  onEncerrarVotacao: (vencedorId?: string) => void;
  onUpdatePrazo?: (next: VotacaoPrazoConfig, vencedorSugeridoId?: string) => void;
}

export function CraqueVotacaoModal({
  open,
  onClose,
  jogo,
  mandante,
  visitante,
  sumula,
  associados,
  votosJogo,
  nivelAcesso,
  onRegistrarVoto,
  onEncerrarVotacao,
  onUpdatePrazo,
}: CraqueVotacaoModalProps) {
  const [eleitorId, setEleitorId] = useState<string>('');
  const [candidatoId, setCandidatoId] = useState<string>('');
  const [feedback, setFeedback] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setFeedback('');
    setCandidatoId('');
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [open, jogo.id]);

  const candidatos = useMemo(() => {
    const escalados = new Set([
      ...(sumula?.escalacaoMandanteIds ?? []),
      ...(sumula?.escalacaoVisitanteIds ?? []),
    ]);
    return associados.filter((a) => {
      if (escalados.size > 0) return escalados.has(a.id);
      return a.timeId === mandante.id || a.timeId === visitante.id;
    });
  }, [associados, sumula, mandante.id, visitante.id]);

  const contagem = useMemo(() => {
    const map = new Map<string, number>();
    votosJogo.forEach((v) => {
      map.set(v.candidatoAssociadoId, (map.get(v.candidatoAssociadoId) ?? 0) + 1);
    });
    return candidatos
      .map((a) => ({ associado: a, votos: map.get(a.id) ?? 0 }))
      .sort((a, b) => b.votos - a.votos || a.associado.nome.localeCompare(b.associado.nome));
  }, [candidatos, votosJogo]);

  const lider = contagem[0];
  const isDirecao = nivelAcesso === 'direcao';
  const prazoConfig: VotacaoPrazoConfig = {
    encerraEm: sumula?.craqueEncerraEm ?? null,
    encerrada: Boolean(sumula?.votacaoCraqueEncerrada),
  };
  const statusPrazo = getStatusPrazoVotacao(prazoConfig, nowMs);
  const votacaoAberta = statusPrazo.aberta;
  const encerrada = !votacaoAberta;

  if (!open) return null;

  const handleVotar = () => {
    if (!votacaoAberta) {
      setFeedback('O prazo desta votação já encerrou.');
      return;
    }
    if (!eleitorId || !candidatoId) {
      setFeedback('Selecione quem está votando e o jogador escolhido.');
      return;
    }
    const jaVotou = votosJogo.some((v) => v.eleitorAssociadoId === eleitorId);
    if (jaVotou) {
      setFeedback('Este associado já registrou voto nesta partida.');
      return;
    }
    onRegistrarVoto(eleitorId, candidatoId);
    setFeedback('Voto contabilizado para o Craque do Jogo!');
    setCandidatoId('');
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] flex items-center justify-center">
              <Star className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Craque do Jogo — Jogo {String(jogo.numeroJogo ?? '').padStart(2, '0')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mandante.nomeTime} × {visitante.nomeTime}
                {isDirecao ? ` · ${votosJogo.length} voto(s)` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          <VotacaoPrazoControls
            titulo="Prazo da Votação — Craque do Jogo"
            prazo={prazoConfig}
            canEdit={isDirecao}
            canSeeVoteCount={isDirecao}
            voteCount={votosJogo.length}
            onChangePrazo={(next) => {
              const vencedorSugerido =
                next.encerrada && lider && lider.votos > 0 ? lider.associado.id : undefined;
              if (onUpdatePrazo) {
                onUpdatePrazo(next, vencedorSugerido);
              } else if (next.encerrada) {
                onEncerrarVotacao(vencedorSugerido);
              }
            }}
          />

          {encerrada && (sumula?.craqueVencedorId || (lider && lider.votos > 0)) && (
            <div className="p-4 rounded-2xl bg-[#A3E635]/15 border border-[#A3E635]/50 flex items-center gap-3">
              <Award className="w-6 h-6 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                  Craque Eleito
                </p>
                <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {associados.find(
                    (a) => a.id === (sumula?.craqueVencedorId || lider?.associado.id)
                  )?.nome || 'Atleta'}
                </p>
              </div>
            </div>
          )}

          {votacaoAberta && (
            <div className="space-y-3 bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 rounded-2xl p-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Quem está votando? (1 voto por associado)
                </label>
                <select
                  value={eleitorId}
                  onChange={(e) => {
                    setEleitorId(e.target.value);
                    setFeedback('');
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/70 bg-white dark:bg-[#0C2422] text-sm text-slate-900 dark:text-white"
                >
                  <option value="">Selecione seu nome...</option>
                  {associados
                    .slice()
                    .sort((a, b) => a.nome.localeCompare(b.nome))
                    .map((a) => {
                      const votou = votosJogo.some((v) => v.eleitorAssociadoId === a.id);
                      return (
                        <option key={a.id} value={a.id} disabled={votou}>
                          {a.nome} {votou ? '✓ (já votou)' : ''}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Escolha o Craque da Partida
                </label>
                <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  {candidatos.map((c) => {
                    const active = candidatoId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCandidatoId(c.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                            : 'bg-white dark:bg-[#112E2B] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-emerald-900/60 hover:border-[#A3E635]/60'
                        }`}
                      >
                        <div className="truncate">{c.apelido || c.nome}</div>
                        <div
                          className={`text-[10px] ${
                            active ? 'text-[#071716]/80' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {c.timeId === mandante.id ? mandante.nomeTime : visitante.nomeTime}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {feedback && (
                <p className="text-xs font-medium text-emerald-700 dark:text-[#A3E635]">
                  {feedback}
                </p>
              )}

              <button
                type="button"
                onClick={handleVotar}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirmar voto</span>
              </button>
            </div>
          )}

          {(isDirecao || encerrada) && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {encerrada ? 'Resultado da Votação' : 'Parcial da Votação (Direção)'}
              </h4>
              <div className="space-y-1.5">
                {contagem
                  .filter((c) => c.votos > 0)
                  .slice(0, 6)
                  .map((c, idx) => (
                    <div
                      key={c.associado.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#112E2B]/60 border border-slate-200 dark:border-emerald-900/40 text-xs"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {idx === 0 ? '★ ' : ''}
                        {c.associado.nome}
                      </span>
                      <span className="font-mono font-bold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                        {c.votos} voto(s)
                      </span>
                    </div>
                  ))}
                {votosJogo.length === 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhum voto registrado ainda.
                  </p>
                )}
              </div>
            </div>
          )}

          {isDirecao && votacaoAberta && (
            <button
              type="button"
              onClick={() =>
                onEncerrarVotacao(lider && lider.votos > 0 ? lider.associado.id : undefined)
              }
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-950 text-white border border-slate-700 dark:border-emerald-700/60 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Encerrar votação e consagrar Craque</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
