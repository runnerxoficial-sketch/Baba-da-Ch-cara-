import { useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  Associado,
  Jogo,
  JogoEvento,
  NivelAcesso,
  RevelacaoRodada,
  SumulaJogo,
  TimeCampeonato,
  VotoCapitaoRodada,
} from '../types/club';
import {
  CAPITAES_OFICIAIS,
  isCapitaoAutorizado,
  SENHA_PADRAO_UNICA,
  verificarSenhaUnica,
} from '../utils/phoneAuth';
import { calcularEstatisticasJogadores, obterPlacarEfetivoJogo } from '../utils/tournamentEngine';

interface VotacaoCapitaesTabProps {
  nivelAcesso: NivelAcesso;
  loggedAssociado: Associado | null;
  isYuri: boolean;
  times: TimeCampeonato[];
  jogos: Jogo[];
  associados: Associado[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  votosCapitaes: VotoCapitaoRodada[];
  revelacoesRodada: RevelacaoRodada[];
  rodadasLiberadas: number[];
  onSubmitVotoCapitao: (voto: VotoCapitaoRodada) => void;
  onRevealRodada: (revelacao: RevelacaoRodada) => void;
  onHideRevealRodada: (rodada: number) => void;
  onToggleRodadaLiberada: (rodada: number) => void;
  onSelectAssociado: (associado: Associado) => void;
  onOpenSelecaoOficial?: (rodada: number) => void;
}

type PitchSlotKey = 'GOL' | 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
type TargetSelection = PitchSlotKey | 'CRAQUE';

const LINHA_SLOT_META: Array<{
  key: Exclude<PitchSlotKey, 'GOL'>;
  index: number;
  label: string;
  setor: string;
}> = [
  { key: 'L0', index: 0, label: 'ZAG 1', setor: 'Defesa' },
  { key: 'L1', index: 1, label: 'ZAG 2', setor: 'Defesa' },
  { key: 'L2', index: 2, label: 'MEI 1', setor: 'Meio' },
  { key: 'L3', index: 3, label: 'MEI 2', setor: 'Meio' },
  { key: 'L4', index: 4, label: 'ATA 1', setor: 'Ataque' },
  { key: 'L5', index: 5, label: 'ATA 2', setor: 'Ataque' },
];

const FALLBACK_SATURDAY_BY_ROUND: Record<number, string> = {
  1: '2026-12-05',
  2: '2026-12-12',
  3: '2026-12-19',
};

function getSundayDeadlineForRound(rodada: number, roundGames: Jogo[]): Date {
  const satIso =
    roundGames.find((g) => g.dataIso)?.dataIso ||
    FALLBACK_SATURDAY_BY_ROUND[rodada] ||
    '2026-12-05';
  const [y, m, d] = satIso.split('-').map((n) => Number(n));
  // Domingo seguinte às 10:00h (horário local)
  return new Date(y, (m || 12) - 1, (d || 5) + 1, 10, 0, 0, 0);
}

function formatRemainingTime(ms: number): string {
  if (ms <= 0) return 'Prazo encerrado';
  const totalMin = Math.floor(ms / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}min restantes`;
  if (hours > 0) return `${hours}h ${mins}min restantes`;
  return `${mins}min restantes`;
}

export function VotacaoCapitaesTab({
  nivelAcesso,
  loggedAssociado,
  isYuri,
  times,
  jogos,
  associados,
  sumulas,
  eventos,
  votosCapitaes,
  revelacoesRodada,
  rodadasLiberadas,
  onSubmitVotoCapitao,
  onRevealRodada,
  onHideRevealRodada,
  onToggleRodadaLiberada,
  onSelectAssociado,
  onOpenSelecaoOficial,
}: VotacaoCapitaesTabProps) {
  const [selectedRodada, setSelectedRodada] = useState<number>(1);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Identificação de Capitão quando usuário entrou como Associado ou Diretoria não-capitã
  const autoCapitaoId =
    loggedAssociado && isCapitaoAutorizado(loggedAssociado.id) ? loggedAssociado.id : null;
  const [verifiedCapitaoId, setVerifiedCapitaoId] = useState<string | null>(autoCapitaoId);
  const [selectedCapitaoLogin, setSelectedCapitaoLogin] = useState<string>(
    CAPITAES_OFICIAIS[0].associadoId
  );
  const [capitaoPassword, setCapitaoPassword] = useState('');
  const [capitaoAuthError, setCapitaoAuthError] = useState('');
  const [checkingCapitaoAuth, setCheckingCapitaoAuth] = useState(false);

  // Formulário de Voto (1 Goleiro + 6 Linha + Melhor Jogador)
  const [goleiroId, setGoleiroId] = useState<string | null>(null);
  const [linhaSlots, setLinhaSlots] = useState<Array<string | null>>([
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  const [melhorJogadorId, setMelhorJogadorId] = useState<string | null>(null);
  const [activeTarget, setActiveTarget] = useState<TargetSelection | null>('GOL');
  const [selectedBenchPlayerId, setSelectedBenchPlayerId] = useState<string | null>(null);
  const [benchTeamFilter, setBenchTeamFilter] = useState<string>('todos');
  const [benchSearch, setBenchSearch] = useState('');
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [draggingPlayerId, setDraggingPlayerId] = useState<string | null>(null);
  const [revealObsDraft, setRevealObsDraft] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (autoCapitaoId) {
      setVerifiedCapitaoId(autoCapitaoId);
    }
  }, [autoCapitaoId]);

  const activeCapitaoId = autoCapitaoId || verifiedCapitaoId;
  const activeCapitaoInfo = useMemo(
    () => CAPITAES_OFICIAIS.find((c) => c.associadoId === activeCapitaoId) ?? null,
    [activeCapitaoId]
  );

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);
  const associadoMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);

  // Atletas elegíveis dos 5 times oficiais
  const fiveTeamIds = useMemo(() => new Set(times.slice(0, 5).map((t) => t.id)), [times]);
  const eligiblePlayers = useMemo(
    () =>
      associados
        .filter((a) => a.timeId && fiveTeamIds.has(a.timeId))
        .sort((a, b) => {
          if (a.timeId !== b.timeId) return (a.timeId || '').localeCompare(b.timeId || '');
          return (a.numeroCamisa ?? 99) - (b.numeroCamisa ?? 99);
        }),
    [associados, fiveTeamIds]
  );

  const roundGames = useMemo(
    () => jogos.filter((j) => j.rodada === selectedRodada),
    [jogos, selectedRodada]
  );

  const finishedCount = roundGames.filter((j) => j.status === 'finalizado').length;
  const allRoundGamesFinished = roundGames.length > 0 && finishedCount === roundGames.length;
  const manualOverrideOpen = rodadasLiberadas.includes(selectedRodada);

  const deadlineDate = useMemo(
    () => getSundayDeadlineForRound(selectedRodada, roundGames),
    [selectedRodada, roundGames]
  );
  const deadlineExpired = nowMs > deadlineDate.getTime();
  const votingWindowOpen = manualOverrideOpen || (allRoundGamesFinished && !deadlineExpired);

  const existingVoteForActiveCapitao = useMemo(() => {
    if (!activeCapitaoId) return null;
    return (
      votosCapitaes.find(
        (v) => v.rodada === selectedRodada && v.capitaoAssociadoId === activeCapitaoId
      ) ?? null
    );
  }, [votosCapitaes, selectedRodada, activeCapitaoId]);

  // Carrega voto já enviado pelo próprio capitão (se houver) ao trocar rodada/capitão
  useEffect(() => {
    setSubmitError('');
    setSubmitMessage('');
    if (existingVoteForActiveCapitao) {
      setGoleiroId(existingVoteForActiveCapitao.goleiroId || null);
      const nextLinha: Array<string | null> = [null, null, null, null, null, null];
      existingVoteForActiveCapitao.linhaIds.slice(0, 6).forEach((id, idx) => {
        nextLinha[idx] = id;
      });
      setLinhaSlots(nextLinha);
      setMelhorJogadorId(existingVoteForActiveCapitao.melhorJogadorId || null);
    } else {
      setGoleiroId(null);
      setLinhaSlots([null, null, null, null, null, null]);
      setMelhorJogadorId(null);
    }
  }, [selectedRodada, activeCapitaoId, existingVoteForActiveCapitao]);

  const roundVotes = useMemo(
    () => votosCapitaes.filter((v) => v.rodada === selectedRodada),
    [votosCapitaes, selectedRodada]
  );

  const currentReveal = useMemo(
    () => revelacoesRodada.find((r) => r.rodada === selectedRodada) ?? null,
    [revelacoesRodada, selectedRodada]
  );

  // Estatísticas da rodada apenas para desempate automático na apuração exclusiva de Yuri
  const roundStats = useMemo(
    () =>
      calcularEstatisticasJogadores(
        associados,
        roundGames,
        eventos.filter((e) => roundGames.some((g) => g.id === e.jogoId)),
        sumulas,
        []
      ),
    [associados, roundGames, eventos, sumulas]
  );

  // Apuração consolidada — calculada apenas quando isYuri === true
  const apuracaoYuri = useMemo(() => {
    if (!isYuri) return null;

    const melhorCounts = new Map<string, number>();
    const goleiroCounts = new Map<string, number>();
    const linhaCounts = new Map<string, number>();

    for (const voto of roundVotes) {
      if (voto.melhorJogadorId) {
        melhorCounts.set(
          voto.melhorJogadorId,
          (melhorCounts.get(voto.melhorJogadorId) || 0) + 1
        );
      }
      if (voto.goleiroId) {
        goleiroCounts.set(voto.goleiroId, (goleiroCounts.get(voto.goleiroId) || 0) + 1);
      }
      for (const lid of voto.linhaIds) {
        linhaCounts.set(lid, (linhaCounts.get(lid) || 0) + 1);
      }
    }

    const sortWithTiebreak = (entries: Array<[string, number]>) =>
      entries
        .map(([id, votos]) => {
          const st = roundStats[id];
          const scoreTie = (st?.gols || 0) * 3 + (st?.assistencias || 0) * 2;
          return {
            associado: associadoMap.get(id),
            votos,
            scoreTie,
          };
        })
        .filter((item): item is { associado: Associado; votos: number; scoreTie: number } =>
          Boolean(item.associado)
        )
        .sort((a, b) => b.votos - a.votos || b.scoreTie - a.scoreTie);

    const rankingMelhor = sortWithTiebreak(Array.from(melhorCounts.entries()));
    const rankingGoleiro = sortWithTiebreak(Array.from(goleiroCounts.entries()));
    const rankingLinha = sortWithTiebreak(Array.from(linhaCounts.entries()));

    const topGoleiro = rankingGoleiro[0]?.associado.id || null;
    const topLinha = rankingLinha
      .filter((item) => item.associado.id !== topGoleiro)
      .slice(0, 6)
      .map((item) => item.associado.id);

    return {
      rankingMelhor,
      rankingGoleiro,
      rankingLinha,
      sugestaoMelhorId: rankingMelhor[0]?.associado.id || topLinha[0] || topGoleiro || '',
      sugestaoGoleiroId: topGoleiro || '',
      sugestaoLinhaIds: topLinha,
    };
  }, [isYuri, roundVotes, roundStats, associadoMap]);

  const filteredBenchPlayers = useMemo(() => {
    const q = benchSearch.trim().toLowerCase();
    return eligiblePlayers.filter((p) => {
      if (benchTeamFilter !== 'todos' && p.timeId !== benchTeamFilter) return false;
      if (!q) return true;
      const nome = (p.apelido || p.nome).toLowerCase();
      const num = String(p.numeroCamisa ?? '');
      return nome.includes(q) || p.nome.toLowerCase().includes(q) || num.includes(q);
    });
  }, [eligiblePlayers, benchTeamFilter, benchSearch]);

  const assignedLinhaCount = linhaSlots.filter(Boolean).length;
  const isBallotComplete =
    Boolean(goleiroId) && assignedLinhaCount === 6 && Boolean(melhorJogadorId);

  const assignPlayerToTarget = (playerId: string, target: TargetSelection) => {
    setSubmitError('');
    setSubmitMessage('');
    if (target === 'CRAQUE') {
      setMelhorJogadorId(playerId);
      setSelectedBenchPlayerId(null);
      return;
    }

    if (target === 'GOL') {
      // Se o jogador já estava em algum slot de linha, remove de lá para não duplicar no Time da Rodada
      setLinhaSlots((prev) => prev.map((id) => (id === playerId ? null : id)));
      setGoleiroId(playerId);
      setSelectedBenchPlayerId(null);
      const nextEmptyIdx = linhaSlots.findIndex((id) => id === null);
      if (nextEmptyIdx !== -1) {
        setActiveTarget(LINHA_SLOT_META[nextEmptyIdx].key);
      }
      return;
    }

    const slotMeta = LINHA_SLOT_META.find((m) => m.key === target);
    if (!slotMeta) return;

    // Remove de goleiro ou de outro slot de linha se já estiver escalado
    if (goleiroId === playerId) {
      setGoleiroId(null);
    }
    setLinhaSlots((prev) => {
      const next = prev.map((id) => (id === playerId ? null : id));
      next[slotMeta.index] = playerId;
      const nextEmpty = next.findIndex((id, i) => id === null && i !== slotMeta.index);
      if (nextEmpty !== -1) {
        setActiveTarget(LINHA_SLOT_META[nextEmpty].key);
      } else if (!melhorJogadorId) {
        setActiveTarget('CRAQUE');
      }
      return next;
    });
    setSelectedBenchPlayerId(null);
  };

  const handleBenchPlayerTap = (playerId: string) => {
    if (!votingWindowOpen || !activeCapitaoId) return;
    if (activeTarget) {
      assignPlayerToTarget(playerId, activeTarget);
      return;
    }
    setSelectedBenchPlayerId((prev) => (prev === playerId ? null : playerId));
  };

  const handleTargetSlotTap = (target: TargetSelection) => {
    if (!votingWindowOpen || !activeCapitaoId) return;
    if (selectedBenchPlayerId) {
      assignPlayerToTarget(selectedBenchPlayerId, target);
      return;
    }
    setActiveTarget((prev) => (prev === target ? null : target));
  };

  const handleDragStart = (e: DragEvent, playerId: string) => {
    e.dataTransfer.setData('text/plain', playerId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingPlayerId(playerId);
  };

  const handleDropOnTarget = (e: DragEvent, target: TargetSelection) => {
    e.preventDefault();
    const pid = e.dataTransfer.getData('text/plain') || draggingPlayerId;
    setDraggingPlayerId(null);
    if (!pid || !votingWindowOpen || !activeCapitaoId) return;
    assignPlayerToTarget(pid, target);
  };

  const handleAuthenticateCapitao = async () => {
    setCapitaoAuthError('');
    if (!isCapitaoAutorizado(selectedCapitaoLogin)) {
      setCapitaoAuthError('Selecione um dos 5 capitães oficiais.');
      return;
    }
    const capAssoc = associadoMap.get(selectedCapitaoLogin);
    setCheckingCapitaoAuth(true);
    try {
      const ok = await verificarSenhaUnica(capitaoPassword, capAssoc?.senhaHash);
      if (!ok) {
        setCapitaoAuthError(`Senha inválida. Use a senha padrão (${SENHA_PADRAO_UNICA}).`);
        return;
      }
      setVerifiedCapitaoId(selectedCapitaoLogin);
      setCapitaoPassword('');
    } finally {
      setCheckingCapitaoAuth(false);
    }
  };

  const handleSubmitVote = () => {
    setSubmitError('');
    setSubmitMessage('');
    if (!activeCapitaoId || !activeCapitaoInfo) {
      setSubmitError('Identifique-se como um dos 5 capitães oficiais antes de votar.');
      return;
    }
    if (!votingWindowOpen) {
      setSubmitError('A votação desta rodada está fechada no momento.');
      return;
    }
    const cleanLinhaIds = linhaSlots.filter((id): id is string => Boolean(id));
    const uniqueSet = new Set([goleiroId, ...cleanLinhaIds].filter(Boolean));
    if (!goleiroId || cleanLinhaIds.length !== 6 || uniqueSet.size !== 7) {
      setSubmitError(
        'Selecione exatamente 1 Goleiro e 6 Jogadores de Linha distintos no Time da Rodada.'
      );
      return;
    }
    if (!melhorJogadorId) {
      setSubmitError('Selecione também o Melhor Jogador da Rodada.');
      return;
    }

    const voto: VotoCapitaoRodada = {
      id: `voto-cap-r${selectedRodada}-${activeCapitaoId}`,
      rodada: selectedRodada,
      capitaoAssociadoId: activeCapitaoId,
      timeId: activeCapitaoInfo.timeId,
      melhorJogadorId,
      goleiroId,
      linhaIds: cleanLinhaIds,
      enviadoEm: new Date().toISOString(),
    };

    onSubmitVotoCapitao(voto);
    setSubmitMessage(
      isYuri
        ? 'Seu voto de capitão foi registrado na apuração da rodada!'
        : 'Seu voto foi enviado! O resultado oficial será revelado por Yuri após domingo às 10:00h.'
    );
  };

  const handlePublishReveal = () => {
    if (!isYuri || !apuracaoYuri) return;
    if (
      !apuracaoYuri.sugestaoGoleiroId ||
      apuracaoYuri.sugestaoLinhaIds.length !== 6 ||
      !apuracaoYuri.sugestaoMelhorId
    ) {
      return;
    }
    onRevealRodada({
      rodada: selectedRodada,
      revelada: true,
      reveladaEm: new Date().toISOString(),
      melhorJogadorId: apuracaoYuri.sugestaoMelhorId,
      goleiroId: apuracaoYuri.sugestaoGoleiroId,
      linhaIds: apuracaoYuri.sugestaoLinhaIds,
      observacao: revealObsDraft.trim() || undefined,
    });
  };

  const renderPlayerBadge = (playerId: string | null) => {
    if (!playerId) return null;
    const assoc = associadoMap.get(playerId);
    if (!assoc) return null;
    const team = assoc.timeId ? teamMap.get(assoc.timeId) : undefined;
    return { assoc, team };
  };

  const deadlineStr = deadlineDate.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
  });

  return (
    <div className="space-y-5">
      {/* Seletor de Rodada + Prazo Oficial */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[11px] font-bold inline-flex items-center gap-1">
                <Crown className="w-3 h-3" />
                <span>Votação dos 5 Capitães</span>
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                1 Goleiro + 6 Linha · Melhor Jogador da Rodada
              </span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
              Votação Oficial — {selectedRodada}ª Rodada
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[1, 2, 3].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedRodada(r)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  selectedRodada === r
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                {r}ª Rodada
              </button>
            ))}
          </div>
        </div>

        {/* Banner de Prazo e Status de Liberação */}
        <div
          className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            votingWindowOpen
              ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
              : 'bg-amber-500/10 border-amber-500/40'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Clock
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                votingWindowOpen ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-amber-500'
              }`}
            />
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-slate-900 dark:text-white">
                Prazo para envio dos votos: até domingo às 10:00h ({deadlineStr})
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {!allRoundGamesFinished && !manualOverrideOpen
                  ? `Votação bloqueada: aguardando o encerramento de todos os jogos da ${selectedRodada}ª Rodada (${finishedCount}/${roundGames.length} finalizados no sábado).`
                  : deadlineExpired && !manualOverrideOpen
                  ? 'Prazo limite de domingo às 10:00h encerrado para esta rodada.'
                  : `Votação liberada! Todos os ${roundGames.length} jogos da rodada ${
                      allRoundGamesFinished ? 'foram encerrados' : 'estão liberados pela presidência'
                    } · ${formatRemainingTime(deadlineDate.getTime() - nowMs)}.`}
              </p>
            </div>
          </div>

          {isYuri && (
            <button
              type="button"
              onClick={() => onToggleRodadaLiberada(selectedRodada)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer border ${
                manualOverrideOpen
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300'
                  : 'bg-[#071716] border-[#A3E635]/50 text-[#A3E635]'
              }`}
            >
              {manualOverrideOpen ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              <span>
                {manualOverrideOpen
                  ? 'Voltar trava automática'
                  : 'Liberar votação agora (Yuri)'}
              </span>
            </button>
          )}
        </div>

        {/* Jogos da Rodada para Referência dos Capitães (2-3 jogos no sábado) */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Jogos da {selectedRodada}ª Rodada (Referência de Sábado — {finishedCount}/{roundGames.length} encerrados)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {roundGames.map((j) => {
              const m = teamMap.get(j.timeMandanteId);
              const v = teamMap.get(j.timeVisitanteId);
              const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);
              return (
                <div
                  key={j.id}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: m?.corPrimaria || '#64748b' }}
                    />
                    <span className="font-semibold truncate text-slate-800 dark:text-slate-200">
                      {m?.sigla || m?.nomeTime}
                    </span>
                  </div>
                  <span className="font-mono font-extrabold text-slate-900 dark:text-[#A3E635] shrink-0">
                    {placar ? `${placar.mandante} x ${placar.visitante}` : j.horario || 'vs'}
                  </span>
                  <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
                    <span className="font-semibold truncate text-slate-800 dark:text-slate-200">
                      {v?.sigla || v?.nomeTime}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: v?.corPrimaria || '#64748b' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Restrição explícita para Convidado (Sem convidados na votação) */}
      {nivelAcesso === 'convidado' && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-6 text-center space-y-2">
          <Lock className="w-8 h-8 text-amber-500 mx-auto" />
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Votação Restrita aos 5 Capitães
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            A votação de Melhor Jogador e Time da Rodada é exclusiva dos 5 capitães oficiais
            (Denilson, Quequeu, Marcos, Tauã e Yuri). Não há participação de convidados na votação.
          </p>
        </div>
      )}

      {/* Identificação do Capitão + Cédula Interativa */}
      {nivelAcesso !== 'convidado' && (
        <div className="space-y-5">
          {/* Painel de Identificação de Capitão */}
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {activeCapitaoInfo
                      ? `Capitão Identificado: ${activeCapitaoInfo.nomeExibicao} (${activeCapitaoInfo.timeNome})`
                      : 'Identificação Obrigatória do Capitão (Somente os 5 Capitães)'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Somente Denilson, Quequeu, Marcos, Tauã (Tauan) e Yuri podem registrar voto na rodada.
                  </p>
                </div>
              </div>

              {activeCapitaoInfo && !autoCapitaoId && (
                <button
                  type="button"
                  onClick={() => setVerifiedCapitaoId(null)}
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Trocar capitão
                </button>
              )}
            </div>

            {!activeCapitaoInfo && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Selecione o Capitão
                  </label>
                  <select
                    value={selectedCapitaoLogin}
                    onChange={(e) => {
                      setSelectedCapitaoLogin(e.target.value);
                      setCapitaoAuthError('');
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {CAPITAES_OFICIAIS.map((cap) => (
                      <option key={cap.associadoId} value={cap.associadoId}>
                        {cap.nomeExibicao} — {cap.timeNome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Senha de acesso (padrão {SENHA_PADRAO_UNICA})
                  </label>
                  <input
                    type="password"
                    value={capitaoPassword}
                    onChange={(e) => {
                      setCapitaoPassword(e.target.value);
                      setCapitaoAuthError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAuthenticateCapitao();
                    }}
                    placeholder="Digite 987654321"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={checkingCapitaoAuth}
                    onClick={() => void handleAuthenticateCapitao()}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    {checkingCapitaoAuth ? 'Validando...' : 'Liberar Minha Cédula de Capitão'}
                  </button>
                </div>
              </div>
            )}

            {capitaoAuthError && (
              <p className="text-xs font-semibold text-red-500">{capitaoAuthError}</p>
            )}
          </div>

          {/* Área de Votação Interativa (Campinho + Bancada) */}
          {activeCapitaoInfo && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Coluna Esquerda: Melhor Jogador + Campinho Interativo (1 Goleiro + 6 Linha) */}
              <div className="xl:col-span-6 space-y-4">
                {/* Melhor Jogador da Rodada */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDropOnTarget(e, 'CRAQUE')}
                  onClick={() => handleTargetSlotTap('CRAQUE')}
                  className={`bg-white dark:bg-[#0C2422] rounded-2xl p-4 border-2 transition-all cursor-pointer ${
                    activeTarget === 'CRAQUE'
                      ? 'border-[#A3E635] ring-2 ring-[#A3E635]/30'
                      : 'border-slate-200 dark:border-emerald-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-amber-400/20 text-amber-500 flex items-center justify-center">
                        <Award className="w-4 h-4" />
                      </span>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
                          Melhor Jogador da Rodada
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Arraste um atleta aqui ou toque para selecionar
                        </p>
                      </div>
                    </div>

                    {melhorJogadorId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMelhorJogadorId(null);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 cursor-pointer"
                        aria-label="Remover Melhor Jogador"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {(() => {
                    const info = renderPlayerBadge(melhorJogadorId);
                    if (!info) {
                      return (
                        <div className="mt-3 py-3 px-4 rounded-xl border border-dashed border-slate-300 dark:border-emerald-800/70 text-center text-xs text-slate-500 dark:text-slate-400">
                          Nenhum atleta selecionado ainda — toque aqui e escolha na bancada
                        </div>
                      );
                    }
                    return (
                      <div className="mt-3 p-3 rounded-xl bg-[#071716] border border-[#A3E635]/50 flex items-center justify-between gap-2 text-white">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: info.team?.corPrimaria || '#A3E635' }}
                          />
                          <span className="px-2 py-0.5 rounded bg-[#112E2B] text-[#A3E635] font-mono text-xs font-bold">
                            #{String(info.assoc.numeroCamisa ?? 0).padStart(2, '0')}
                          </span>
                          <span className="font-bold text-sm">
                            {info.assoc.apelido || info.assoc.nome}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-300">{info.team?.nomeTime}</span>
                      </div>
                    );
                  })()}
                </div>

                {/* Campinho Interativo 1 Goleiro + 6 Linha */}
                <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Campinho Interativo — Time da Rodada (7 Atletas)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Arraste atletas da bancada para os círculos ou toque no círculo e depois no atleta.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-mono font-bold">
                      GOL {goleiroId ? '1' : '0'}/1 · LINHA {assignedLinhaCount}/6
                    </span>
                  </div>

                  {/* Gramado */}
                  <div className="relative rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#0C2D26] via-[#0E382F] to-[#09241F] border-2 border-[#A3E635]/35 shadow-inner space-y-5 overflow-hidden">
                    {/* Linhas decorativas do gramado */}
                    <div className="pointer-events-none absolute inset-3 rounded-xl border border-[#A3E635]/25" />
                    <div className="pointer-events-none absolute left-3 right-3 top-1/2 border-t border-[#A3E635]/20" />
                    <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full border border-[#A3E635]/20" />

                    {/* Ataque (2 Linha) */}
                    <div className="relative z-10 grid grid-cols-2 gap-3 max-w-sm mx-auto">
                      {LINHA_SLOT_META.slice(4, 6).map((slot) => {
                        const info = renderPlayerBadge(linhaSlots[slot.index]);
                        const isActive = activeTarget === slot.key;
                        return (
                          <div
                            key={slot.key}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => handleDropOnTarget(e, slot.key)}
                            onClick={() => handleTargetSlotTap(slot.key)}
                            className={`relative rounded-xl p-2.5 text-center border-2 transition-all cursor-pointer min-h-[74px] flex flex-col items-center justify-center ${
                              isActive
                                ? 'bg-[#071716] border-[#A3E635] ring-2 ring-[#A3E635]/40'
                                : info
                                ? 'bg-[#071716]/90 border-white/40'
                                : 'bg-[#071716]/55 border-dashed border-[#A3E635]/45 hover:border-[#A3E635]'
                            }`}
                          >
                            {info ? (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLinhaSlots((prev) =>
                                      prev.map((v, i) => (i === slot.index ? null : v))
                                    );
                                  }}
                                  className="absolute top-1 right-1.5 text-[11px] font-bold text-slate-400 hover:text-red-400 cursor-pointer"
                                  aria-label={`Remover ${slot.label}`}
                                >
                                  ×
                                </button>
                                <span
                                  className="w-7 h-7 rounded-full flex items-center justify-center font-mono text-[11px] font-extrabold text-white border-2"
                                  style={{
                                    borderColor: info.team?.corPrimaria || '#A3E635',
                                    backgroundColor: '#112E2B',
                                  }}
                                >
                                  {String(info.assoc.numeroCamisa ?? 0).padStart(2, '0')}
                                </span>
                                <span className="text-[11px] font-bold text-white truncate max-w-full mt-1">
                                  {info.assoc.apelido || info.assoc.nome}
                                </span>
                                <span className="text-[9px] text-[#A3E635] font-mono">
                                  {info.team?.sigla || slot.label}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-[10px] font-mono font-bold text-[#A3E635]">
                                  {slot.label}
                                </span>
                                <span className="text-[10px] text-slate-300">Linha</span>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Meio-Campo (2 Linha) */}
                    <div className="relative z-10 grid grid-cols-2 gap-3 max-w-md mx-auto">
                      {LINHA_SLOT_META.slice(2, 4).map((slot) => {
                        const info = renderPlayerBadge(linhaSlots[slot.index]);
                        const isActive = activeTarget === slot.key;
                        return (
                          <div
                            key={slot.key}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => handleDropOnTarget(e, slot.key)}
                            onClick={() => handleTargetSlotTap(slot.key)}
                            className={`relative rounded-xl p-2.5 text-center border-2 transition-all cursor-pointer min-h-[74px] flex flex-col items-center justify-center ${
                              isActive
                                ? 'bg-[#071716] border-[#A3E635] ring-2 ring-[#A3E635]/40'
                                : info
                                ? 'bg-[#071716]/90 border-white/40'
                                : 'bg-[#071716]/55 border-dashed border-[#A3E635]/45 hover:border-[#A3E635]'
                            }`}
                          >
                            {info ? (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLinhaSlots((prev) =>
                                      prev.map((v, i) => (i === slot.index ? null : v))
                                    );
                                  }}
                                  className="absolute top-1 right-1.5 text-[11px] font-bold text-slate-400 hover:text-red-400 cursor-pointer"
                                  aria-label={`Remover ${slot.label}`}
                                >
                                  ×
                                </button>
                                <span
                                  className="w-7 h-7 rounded-full flex items-center justify-center font-mono text-[11px] font-extrabold text-white border-2"
                                  style={{
                                    borderColor: info.team?.corPrimaria || '#A3E635',
                                    backgroundColor: '#112E2B',
                                  }}
                                >
                                  {String(info.assoc.numeroCamisa ?? 0).padStart(2, '0')}
                                </span>
                                <span className="text-[11px] font-bold text-white truncate max-w-full mt-1">
                                  {info.assoc.apelido || info.assoc.nome}
                                </span>
                                <span className="text-[9px] text-[#A3E635] font-mono">
                                  {info.team?.sigla || slot.label}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-[10px] font-mono font-bold text-[#A3E635]">
                                  {slot.label}
                                </span>
                                <span className="text-[10px] text-slate-300">Linha</span>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Defesa (2 Linha) */}
                    <div className="relative z-10 grid grid-cols-2 gap-3 max-w-sm mx-auto">
                      {LINHA_SLOT_META.slice(0, 2).map((slot) => {
                        const info = renderPlayerBadge(linhaSlots[slot.index]);
                        const isActive = activeTarget === slot.key;
                        return (
                          <div
                            key={slot.key}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => handleDropOnTarget(e, slot.key)}
                            onClick={() => handleTargetSlotTap(slot.key)}
                            className={`relative rounded-xl p-2.5 text-center border-2 transition-all cursor-pointer min-h-[74px] flex flex-col items-center justify-center ${
                              isActive
                                ? 'bg-[#071716] border-[#A3E635] ring-2 ring-[#A3E635]/40'
                                : info
                                ? 'bg-[#071716]/90 border-white/40'
                                : 'bg-[#071716]/55 border-dashed border-[#A3E635]/45 hover:border-[#A3E635]'
                            }`}
                          >
                            {info ? (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLinhaSlots((prev) =>
                                      prev.map((v, i) => (i === slot.index ? null : v))
                                    );
                                  }}
                                  className="absolute top-1 right-1.5 text-[11px] font-bold text-slate-400 hover:text-red-400 cursor-pointer"
                                  aria-label={`Remover ${slot.label}`}
                                >
                                  ×
                                </button>
                                <span
                                  className="w-7 h-7 rounded-full flex items-center justify-center font-mono text-[11px] font-extrabold text-white border-2"
                                  style={{
                                    borderColor: info.team?.corPrimaria || '#A3E635',
                                    backgroundColor: '#112E2B',
                                  }}
                                >
                                  {String(info.assoc.numeroCamisa ?? 0).padStart(2, '0')}
                                </span>
                                <span className="text-[11px] font-bold text-white truncate max-w-full mt-1">
                                  {info.assoc.apelido || info.assoc.nome}
                                </span>
                                <span className="text-[9px] text-[#A3E635] font-mono">
                                  {info.team?.sigla || slot.label}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-[10px] font-mono font-bold text-[#A3E635]">
                                  {slot.label}
                                </span>
                                <span className="text-[10px] text-slate-300">Linha</span>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Goleiro (1 vaga) */}
                    <div className="relative z-10 max-w-[170px] mx-auto">
                      {(() => {
                        const info = renderPlayerBadge(goleiroId);
                        const isActive = activeTarget === 'GOL';
                        return (
                          <div
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => handleDropOnTarget(e, 'GOL')}
                            onClick={() => handleTargetSlotTap('GOL')}
                            className={`relative rounded-xl p-2.5 text-center border-2 transition-all cursor-pointer min-h-[76px] flex flex-col items-center justify-center ${
                              isActive
                                ? 'bg-[#071716] border-[#A3E635] ring-2 ring-[#A3E635]/40'
                                : info
                                ? 'bg-[#071716]/90 border-amber-400/70'
                                : 'bg-[#071716]/65 border-dashed border-amber-400/60 hover:border-amber-300'
                            }`}
                          >
                            {info ? (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setGoleiroId(null);
                                  }}
                                  className="absolute top-1 right-1.5 text-[11px] font-bold text-slate-400 hover:text-red-400 cursor-pointer"
                                  aria-label="Remover Goleiro"
                                >
                                  ×
                                </button>
                                <span
                                  className="w-7 h-7 rounded-full flex items-center justify-center font-mono text-[11px] font-extrabold text-white border-2"
                                  style={{
                                    borderColor: info.team?.corPrimaria || '#F59E0B',
                                    backgroundColor: '#112E2B',
                                  }}
                                >
                                  {String(info.assoc.numeroCamisa ?? 0).padStart(2, '0')}
                                </span>
                                <span className="text-[11px] font-bold text-white truncate max-w-full mt-1">
                                  {info.assoc.apelido || info.assoc.nome}
                                </span>
                                <span className="text-[9px] text-amber-300 font-mono font-bold">
                                  GOLEIRO · {info.team?.sigla}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-[10px] font-mono font-bold text-amber-300">
                                  GOL (1 vaga)
                                </span>
                                <span className="text-[10px] text-slate-300">Goleiro</span>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Botão Enviar Voto */}
                  <div className="space-y-2 pt-1">
                    {submitError && (
                      <p className="text-xs font-semibold text-red-500">{submitError}</p>
                    )}
                    {submitMessage && (
                      <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-semibold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{submitMessage}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setGoleiroId(null);
                          setLinhaSlots([null, null, null, null, null, null]);
                          setMelhorJogadorId(null);
                          setSubmitError('');
                          setSubmitMessage('');
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        Limpar Cédula
                      </button>

                      <button
                        type="button"
                        disabled={!votingWindowOpen || !isBallotComplete}
                        onClick={handleSubmitVote}
                        className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] text-xs font-extrabold cursor-pointer"
                      >
                        {existingVoteForActiveCapitao
                          ? 'Atualizar Voto da Rodada'
                          : 'Enviar Voto Oficial do Capitão'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Bancada com Elencos dos 5 Times (Nome + Número) */}
              <div className="xl:col-span-6 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>Bancada dos 5 Times (Nome e Número)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {activeTarget
                        ? `Destino ativo: ${
                            activeTarget === 'CRAQUE'
                              ? 'Melhor Jogador da Rodada'
                              : activeTarget === 'GOL'
                              ? 'Goleiro do Time da Rodada'
                              : LINHA_SLOT_META.find((m) => m.key === activeTarget)?.label || 'Linha'
                          } (toque em um jogador)`
                        : 'Arraste um jogador para o campinho ou toque em um espaço do campo.'}
                    </p>
                  </div>
                </div>

                {/* Filtros por time e busca */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBenchTeamFilter('todos')}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer ${
                      benchTeamFilter === 'todos'
                        ? 'bg-[#A3E635] text-[#071716]'
                        : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Todos (5)
                  </button>
                  {times.slice(0, 5).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBenchTeamFilter(t.id)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        benchTeamFilter === t.id
                          ? 'bg-[#A3E635] text-[#071716]'
                          : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: t.corPrimaria }}
                      />
                      <span>{t.sigla || t.nomeTime}</span>
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={benchSearch}
                    onChange={(e) => setBenchSearch(e.target.value)}
                    placeholder="Buscar por nome ou número da camisa..."
                    className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {/* Lista de Atletas Arrastáveis */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[520px] overflow-y-auto pr-1">
                  {filteredBenchPlayers.map((p) => {
                    const team = p.timeId ? teamMap.get(p.timeId) : undefined;
                    const isGol = goleiroId === p.id;
                    const isLinha = linhaSlots.includes(p.id);
                    const isCraque = melhorJogadorId === p.id;
                    const isSelectedBench = selectedBenchPlayerId === p.id;

                    return (
                      <div
                        key={p.id}
                        draggable={votingWindowOpen}
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onClick={() => handleBenchPlayerTap(p.id)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-grab active:cursor-grabbing ${
                          isSelectedBench
                            ? 'bg-[#A3E635]/20 border-[#A3E635]'
                            : isGol || isLinha || isCraque
                            ? 'bg-emerald-500/10 border-[#A3E635]/50'
                            : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded-lg bg-[#112E2B] text-[#A3E635] font-mono text-xs font-extrabold flex items-center justify-center shrink-0 border"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          >
                            {String(p.numeroCamisa ?? 0).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {p.apelido || p.nome}
                              {p.ehGoleiro ? ' (G)' : ''}
                              {p.ehCapitao ? ' (C)' : ''}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {team?.nomeTime || 'Clube'} · {p.ehGoleiro ? 'Goleiro' : 'Linha'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isCraque && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-500 text-[9px] font-bold">
                              CRAQUE
                            </span>
                          )}
                          {isGol && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[9px] font-bold">
                              GOL
                            </span>
                          )}
                          {isLinha && (
                            <span className="px-1.5 py-0.5 rounded bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[9px] font-bold">
                              TIME
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Aviso de Privacidade para quem não é Yuri */}
          {!isYuri && (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <EyeOff className="w-5 h-5 text-slate-400 shrink-0" />
              <span>
                A contagem dos votos e a revelação dos vencedores da rodada ficam visíveis
                exclusivamente para o presidente <strong>Yuri Nogueira</strong> até a divulgação
                oficial após domingo às 10:00h.
              </span>
            </div>
          )}

          {/* APURAÇÃO E REVELAÇÃO EXCLUSIVA DE YURI NOGUEIRA */}
          {isYuri && apuracaoYuri && (
            <div className="bg-white dark:bg-[#0C2422] border-2 border-[#A3E635]/50 rounded-2xl p-4 sm:p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                    Exclusivo de Yuri Nogueira · Apuração Oficial
                  </span>
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
                    Apuração da {selectedRodada}ª Rodada ({roundVotes.length}/5 capitães votaram)
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {currentReveal?.revelada ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenSelecaoOficial?.(selectedRodada)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ver em Vencedores / Time Ideal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onHideRevealRodada(selectedRodada)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-500 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ocultar Revelação</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        !apuracaoYuri.sugestaoGoleiroId ||
                        apuracaoYuri.sugestaoLinhaIds.length !== 6 ||
                        !apuracaoYuri.sugestaoMelhorId
                      }
                      onClick={handlePublishReveal}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-40 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Revelar Oficialmente Vencedores / Time Ideal</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Status dos 5 Capitães */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {CAPITAES_OFICIAIS.map((cap) => {
                  const voto = roundVotes.find((v) => v.capitaoAssociadoId === cap.associadoId);
                  const craque = voto ? associadoMap.get(voto.melhorJogadorId) : null;
                  const gol = voto ? associadoMap.get(voto.goleiroId) : null;
                  return (
                    <div
                      key={cap.associadoId}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                        voto
                          ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                          : 'bg-slate-50 dark:bg-[#071716]/60 border-slate-200 dark:border-emerald-900/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <strong className="text-slate-900 dark:text-white truncate">
                          {cap.nomeExibicao}
                        </strong>
                        <span
                          className={`text-[10px] font-bold ${
                            voto ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-slate-400'
                          }`}
                        >
                          {voto ? 'Votou' : 'Pendente'}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{cap.timeNome}</p>
                      {voto && (
                        <div className="pt-1 border-t border-slate-200 dark:border-emerald-900/40 text-[10px] space-y-0.5 text-slate-700 dark:text-slate-300">
                          <p>
                            <strong>Craque:</strong> {craque?.apelido || craque?.nome || '-'}
                          </p>
                          <p>
                            <strong>GOL:</strong> {gol?.apelido || gol?.nome || '-'}
                          </p>
                          <p className="line-clamp-2">
                            <strong>Linha:</strong>{' '}
                            {voto.linhaIds
                              .map((id) => associadoMap.get(id)?.apelido || associadoMap.get(id)?.nome)
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Rankings Consolidados para Yuri */}
              {roundVotes.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <h4 className="text-xs font-bold text-amber-500 uppercase tracking-wider">
                      Melhor Jogador da Rodada
                    </h4>
                    <div className="space-y-1.5">
                      {apuracaoYuri.rankingMelhor.slice(0, 5).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa} {item.associado.apelido || item.associado.nome}
                          </span>
                          <span className="font-mono font-bold text-amber-500">
                            {item.votos}v
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <h4 className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635] uppercase tracking-wider">
                      Goleiro Mais Votado (1 vaga)
                    </h4>
                    <div className="space-y-1.5">
                      {apuracaoYuri.rankingGoleiro.slice(0, 4).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa} {item.associado.apelido || item.associado.nome}
                          </span>
                          <span className="font-mono font-bold text-[#65A30D] dark:text-[#A3E635]">
                            {item.votos}v
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <h4 className="text-xs font-bold text-sky-500 uppercase tracking-wider">
                      Top 6 Linha (Time da Rodada)
                    </h4>
                    <div className="space-y-1.5">
                      {apuracaoYuri.rankingLinha.slice(0, 7).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className={`w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            i < 6
                              ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/40'
                          }`}
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa} {item.associado.apelido || item.associado.nome}
                          </span>
                          <span className="font-mono font-bold text-sky-500">{item.votos}v</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Observação opcional para a revelação oficial
                </label>
                <input
                  type="text"
                  value={revealObsDraft}
                  onChange={(e) => setRevealObsDraft(e.target.value)}
                  placeholder="Ex.: Eleitos pelos 5 capitães após os jogos de sábado!"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
