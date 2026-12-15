import { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, RefreshCw, Star, X } from 'lucide-react';
import {
  Associado,
  Jogo,
  NivelAcesso,
  SumulaJogo,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoCraque,
} from '../types/club';
import { forceFetchVotosCraqueFromServer } from '../services/firestoreSync';
import { TeamEscudo } from './TeamEscudo';
import { getStatusPrazoVotacao, VotacaoPrazoControls } from './VotacaoPrazoControls';

interface CraqueVotacaoModalProps {
  open: boolean;
  onClose: () => void;
  jogo: Jogo;
  mandante?: TimeCampeonato;
  visitante?: TimeCampeonato;
  sumula?: SumulaJogo;
  associados: Associado[];
  votosJogo: VotoCraque[];
  nivelAcesso: NivelAcesso;
  loggedAssociado?: Associado | null;
  onRegistrarVoto: (
    eleitorId: string,
    candidatoId: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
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
  loggedAssociado,
  onRegistrarVoto,
  onEncerrarVotacao,
  onUpdatePrazo,
}: CraqueVotacaoModalProps) {
  const [eleitorId, setEleitorId] = useState<string>('');
  const [candidatoId, setCandidatoId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'idle' | 'success' | 'error'; text: string }>({
    type: 'idle',
    text: '',
  });
  const [serverVotesOverride, setServerVotesOverride] = useState<VotoCraque[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setFeedback({ type: 'idle', text: '' });
    setCandidatoId('');
    setServerVotesOverride(null);
    setRefreshError('');
    if (nivelAcesso === 'associado' && loggedAssociado) {
      setEleitorId(loggedAssociado.id);
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [open, jogo.id, nivelAcesso, loggedAssociado]);

  const effectiveVotosJogo = useMemo(() => {
    const map = new Map<string, VotoCraque>();
    for (const v of votosJogo) {
      map.set(v.id, v);
    }
    for (const v of serverVotesOverride || []) {
      if (v.jogoId === jogo.id) {
        map.set(v.id, v);
      }
    }
    return Array.from(map.values());
  }, [votosJogo, serverVotesOverride, jogo.id]);

  const candidatos = useMemo(() => {
    const escalados = new Set([
      ...(sumula?.escalacaoMandanteIds ?? []),
      ...(sumula?.escalacaoVisitanteIds ?? []),
    ]);
    return associados.filter((a) => {
      if (escalados.size > 0) return escalados.has(a.id);
      return (Boolean(mandante?.id) && a.timeId === mandante?.id) || (Boolean(visitante?.id) && a.timeId === visitante?.id);
    });
  }, [associados, sumula, mandante?.id, visitante?.id]);

  const contagem = useMemo(() => {
    const map = new Map<string, number>();
    effectiveVotosJogo.forEach((v) => {
      map.set(v.candidatoAssociadoId, (map.get(v.candidatoAssociadoId) ?? 0) + 1);
    });
    return candidatos
      .map((a) => ({ associado: a, votos: map.get(a.id) ?? 0 }))
      .sort((a, b) => b.votos - a.votos || a.associado.nome.localeCompare(b.associado.nome));
  }, [candidatos, effectiveVotosJogo]);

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

  const handleRefreshVotes = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const res = await forceFetchVotosCraqueFromServer();
      if (res.ok && res.votos) {
        setServerVotesOverride(res.votos);
      } else if (!res.ok) {
        setRefreshError(res.error || 'Erro ao buscar votos do Firestore.');
      }
    } finally {
      setRefreshing(false);
    }
  };

  const effectiveEleitorId =
    nivelAcesso === 'associado' ? loggedAssociado?.id || '' : eleitorId;

  const handleVotar = async () => {
    if (submitting) return;
    if (nivelAcesso === 'visitante') {
      setFeedback({
        type: 'error',
        text: 'Entre como Associado para votar no Craque do Jogo.',
      });
      return;
    }
    if (!votacaoAberta) {
      setFeedback({ type: 'error', text: 'O prazo desta votação já encerrou.' });
      return;
    }
    if (!effectiveEleitorId || !candidatoId) {
      setFeedback({ type: 'error', text: 'Selecione quem está votando e o jogador escolhido.' });
      return;
    }
    const jaVotou = effectiveVotosJogo.some((v) => v.eleitorAssociadoId === effectiveEleitorId);
    if (jaVotou) {
      setFeedback({ type: 'error', text: 'Este associado já registrou voto nesta partida.' });
      return;
    }

    setSubmitting(true);
    setFeedback({ type: 'idle', text: '' });
    try {
      const result = await onRegistrarVoto(effectiveEleitorId, candidatoId);
      if (result && result.ok === false) {
        setFeedback({
          type: 'error',
          text: result.error || 'Não foi possível gravar o voto no Firestore.',
        });
        return;
      }
      setFeedback({
        type: 'success',
        text: 'Voto gravado no Firestore para o Craque do Jogo ✔',
      });
      setCandidatoId('');
    } finally {
      setSubmitting(false);
    }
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
              <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                <TeamEscudo team={mandante} teamId={jogo.timeMandanteId} size="2xs" />
                <span>{mandante?.nomeTime || `Time não encontrado (${jogo.timeMandanteId})`}</span>
                <span>×</span>
                <TeamEscudo team={visitante} teamId={jogo.timeVisitanteId} size="2xs" />
                <span>{visitante?.nomeTime || `Time não encontrado (${jogo.timeVisitanteId})`}</span>
                {jogo.rotuloData ? <span>· {jogo.rotuloData}</span> : null}
                {isDirecao ? <span>· {effectiveVotosJogo.length} voto(s)</span> : null}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {isDirecao && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefreshVotes()}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          <VotacaoPrazoControls
            titulo="Prazo da Votação — Craque do Jogo"
            prazo={prazoConfig}
            canEdit={isDirecao}
            canSeeVoteCount={isDirecao}
            voteCount={effectiveVotosJogo.length}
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

          {refreshError && (
            <p className="text-xs font-semibold text-red-500 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {refreshError}
            </p>
          )}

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

          {votacaoAberta && nivelAcesso === 'visitante' && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <span>
                Modo Visitante: apenas associados identificados e a Direção podem registrar voto para Craque do Jogo.
              </span>
            </div>
          )}

          {votacaoAberta && nivelAcesso !== 'visitante' && (
            <div className="space-y-3 bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 rounded-2xl p-4">
              {isDirecao ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Quem está votando? (1 voto por associado)
                  </label>
                  <select
                    value={eleitorId}
                    onChange={(e) => {
                      setEleitorId(e.target.value);
                      setFeedback({ type: 'idle', text: '' });
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/70 bg-white dark:bg-[#0C2422] text-sm text-slate-900 dark:text-white"
                  >
                    <option value="">Selecione seu nome...</option>
                    {associados
                      .slice()
                      .sort((a, b) => a.nome.localeCompare(b.nome))
                      .map((a) => {
                        const votou = effectiveVotosJogo.some((v) => v.eleitorAssociadoId === a.id);
                        return (
                          <option key={a.id} value={a.id} disabled={votou}>
                            {a.nome} {votou ? '✓ (já votou)' : ''}
                          </option>
                        );
                      })}
                  </select>
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2">
                  <span>
                    Votando como:{' '}
                    <strong className="text-[#65A30D] dark:text-[#A3E635]">
                      {loggedAssociado?.apelido || loggedAssociado?.nome || 'Associado'}
                    </strong>
                  </span>
                  {effectiveEleitorId &&
                    effectiveVotosJogo.some((v) => v.eleitorAssociadoId === effectiveEleitorId) && (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-[#A3E635]">
                        ✓ Já votou
                      </span>
                    )}
                </div>
              )}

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
                          className={`text-[10px] flex items-center gap-1 min-w-0 ${
                            active ? 'text-[#071716]/80' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <TeamEscudo
                            team={c.timeId === mandante?.id ? mandante : visitante}
                            teamId={c.timeId === mandante?.id ? jogo.timeMandanteId : jogo.timeVisitanteId}
                            size="2xs"
                          />
                          <span className="truncate">
                            {c.timeId === mandante?.id
                              ? mandante?.nomeTime || `Time não encontrado (${jogo.timeMandanteId})`
                              : visitante?.nomeTime || `Time não encontrado (${jogo.timeVisitanteId})`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {feedback.text && (
                <p
                  className={`text-xs font-semibold ${
                    feedback.type === 'error'
                      ? 'text-red-500 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2'
                      : 'text-emerald-700 dark:text-[#A3E635]'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleVotar()}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'Gravando voto...' : 'Confirmar voto'}</span>
              </button>
            </div>
          )}

          {(isDirecao || encerrada) && (
            <div className="space-y-3">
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
                  {effectiveVotosJogo.length === 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Nenhum voto registrado ainda.
                    </p>
                  )}
                </div>
              </div>

              {isDirecao && effectiveVotosJogo.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Quem votou ({effectiveVotosJogo.length})
                  </h4>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {effectiveVotosJogo.map((v) => {
                      const eleitor = associados.find((a) => a.id === v.eleitorAssociadoId);
                      const escolhido = associados.find((a) => a.id === v.candidatoAssociadoId);
                      return (
                        <div
                          key={v.id}
                          className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/40 text-[11px]"
                        >
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {eleitor?.apelido || eleitor?.nome || v.eleitorAssociadoId}
                          </span>
                          <span className="font-bold text-amber-600 dark:text-amber-300 shrink-0">
                            ★ {escolhido?.apelido || escolhido?.nome || v.candidatoAssociadoId}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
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
