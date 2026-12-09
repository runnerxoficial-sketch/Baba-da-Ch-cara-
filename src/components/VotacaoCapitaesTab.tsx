import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  Associado,
  EleitorExtraRodada,
  Jogo,
  JogoEvento,
  LinhaEscalacaoItem,
  NivelAcesso,
  RevelacaoRodada,
  SumulaJogo,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoAnulacaoRegistro,
  VotoCapitaoRodada,
  ZonaCampo,
} from '../types/club';
import {
  ADMIN_NOME,
  getCapitaesObrigatoriosDosTimes,
  normalizarCelular,
  SENHA_PADRAO_UNICA,
  verificarSenhaUnica,
} from '../utils/phoneAuth';
import {
  calcularResultadoSelecaoLivre,
  getJogadoresQueAtuaramNaRodada,
  getRodadasCampeonato,
  obterPlacarEfetivoJogo,
} from '../utils/tournamentEngine';
import {
  checkVoteExistsOnServerByToken,
  fetchVoterContextByTokenFromFirestore,
  SubmitVoteFirestoreResult,
  SyncEleitoresResult,
} from '../services/firestoreSync';
import { SelecaoRodadaSvg } from './SelecaoRodadaSvg';
import { getStatusPrazoVotacao, VotacaoPrazoControls } from './VotacaoPrazoControls';

const PRESIDENTE_ID = 'assoc-of-01';

export interface StandaloneVoterContext {
  rodada: number;
  token: string;
  eleitorId: string;
  nome: string;
  tipo: 'capitao' | 'presidente' | 'convidado';
  ehAssociado?: boolean;
  associadoId?: string;
  aberta?: boolean;
  encerraEm?: string | null;
  jogadoresDoDiaIds?: string[];
}

export interface VotosSelecaoSyncStatus {
  status: 'live' | 'needs_direcao_auth' | 'permission_denied' | 'error';
  lastUpdatedAtMs: number | null;
  fromCache?: boolean;
  errorMessage?: string;
}

interface VotacaoCapitaesTabProps {
  nivelAcesso: NivelAcesso;
  loggedAssociado: Associado | null;
  isYuri: boolean;
  isFirebaseAdmin?: boolean;
  votosSelecaoSyncStatus?: VotosSelecaoSyncStatus;
  syncedEleitorTokens?: string[];
  eleitoresSyncStatus?: SyncEleitoresResult | null;
  anulacoesVoto?: VotoAnulacaoRegistro[];
  times: TimeCampeonato[];
  jogos: Jogo[];
  associados: Associado[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  votosCapitaes: VotoCapitaoRodada[];
  revelacoesRodada: RevelacaoRodada[];
  selecaoPrazos: Record<number, VotacaoPrazoConfig>;
  eleitoresExtras: EleitorExtraRodada[];
  eleitoresTokens: Record<string, string>;
  mostrarVotosIndividuaisPorRodada: Record<number, boolean>;
  standaloneVoter?: StandaloneVoterContext | null;
  onSubmitVotoCapitao: (
    voto: VotoCapitaoRodada,
    token: string
  ) => Promise<SubmitVoteFirestoreResult>;
  onRefreshVotos?: () => Promise<void>;
  onSyncEleitoresAgora?: () => Promise<SyncEleitoresResult>;
  onOpenDiagnostico?: () => void;
  onConnectDirecao?: () => Promise<void>;
  onUpdateSelecaoPrazo: (rodada: number, next: VotacaoPrazoConfig) => void;
  onAddEleitorExtra: (extra: Omit<EleitorExtraRodada, 'id' | 'token' | 'criadoEm'>) => void;
  onRemoveEleitorExtra: (extraId: string, deleteVote: boolean) => void;
  onAnnulVotoCapitao?: (
    voto: VotoCapitaoRodada,
    token: string,
    motivo: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onToggleMostrarVotosIndividuais: (rodada: number, show: boolean) => void;
  onRevealRodada: (revelacao: RevelacaoRodada) => void;
  onHideRevealRodada: (rodada: number) => void;
  onSelectAssociado: (associado: Associado) => void;
  onOpenSelecaoOficial?: (rodada: number) => void;
}

type ZoneTarget = 'GOL' | 'ATA' | 'MEI' | 'ZAG';

const ZONES_LINHA: Array<{ id: 'ATA' | 'MEI' | 'ZAG'; label: string; badge: string }> = [
  { id: 'ATA', label: 'Ataque (ATA)', badge: 'ATA' },
  { id: 'MEI', label: 'Meio-campo (MEI)', badge: 'MEI' },
  { id: 'ZAG', label: 'Defesa (ZAG)', badge: 'ZAG' },
];

export function VotacaoCapitaesTab({
  nivelAcesso,
  loggedAssociado,
  isYuri,
  isFirebaseAdmin = false,
  votosSelecaoSyncStatus,
  syncedEleitorTokens = [],
  eleitoresSyncStatus = null,
  anulacoesVoto = [],
  times,
  jogos,
  associados,
  sumulas,
  eventos,
  votosCapitaes,
  revelacoesRodada,
  selecaoPrazos,
  eleitoresExtras,
  eleitoresTokens,
  mostrarVotosIndividuaisPorRodada,
  standaloneVoter = null,
  onSubmitVotoCapitao,
  onRefreshVotos,
  onSyncEleitoresAgora,
  onOpenDiagnostico,
  onConnectDirecao,
  onUpdateSelecaoPrazo,
  onAddEleitorExtra,
  onRemoveEleitorExtra,
  onAnnulVotoCapitao,
  onToggleMostrarVotosIndividuais,
  onRevealRodada,
  onHideRevealRodada,
  onSelectAssociado,
  onOpenSelecaoOficial,
}: VotacaoCapitaesTabProps) {
  const isStandalone = Boolean(standaloneVoter);
  const availableRounds = useMemo(
    () =>
      Array.from(
        new Set([
          ...getRodadasCampeonato(jogos),
          ...Object.keys(selecaoPrazos)
            .map(Number)
            .filter((n) => Number.isFinite(n) && n >= 1),
          ...eleitoresExtras.map((e) => e.rodada),
          ...votosCapitaes.map((v) => v.rodada),
          ...revelacoesRodada.map((r) => r.rodada),
        ])
      ).sort((a, b) => a - b),
    [jogos, selecaoPrazos, eleitoresExtras, votosCapitaes, revelacoesRodada]
  );

  const [selectedRodada, setSelectedRodada] = useState<number>(
    standaloneVoter?.rodada || availableRounds[0] || 1
  );
  useEffect(() => {
    if (!standaloneVoter && availableRounds.length > 0 && !availableRounds.includes(selectedRodada)) {
      setSelectedRodada(availableRounds[0]);
    }
  }, [availableRounds, selectedRodada, standaloneVoter]);

  const activeRodada = standaloneVoter ? standaloneVoter.rodada : selectedRodada;

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);
  const associadoMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);

  const mandatoryCaptains = useMemo(
    () => getCapitaesObrigatoriosDosTimes(times, associados),
    [times, associados]
  );
  const captainIdSet = useMemo(
    () => new Set(mandatoryCaptains.map((c) => c.associado.id)),
    [mandatoryCaptains]
  );

  const presidentAssoc = useMemo(
    () => associadoMap.get(PRESIDENTE_ID) ?? null,
    [associadoMap]
  );
  const isPresidentCaptain = captainIdSet.has(PRESIDENTE_ID);
  const presidentCaptainTeam = useMemo(
    () => mandatoryCaptains.find((c) => c.associado.id === PRESIDENTE_ID)?.time ?? null,
    [mandatoryCaptains]
  );

  // Lista unificada de eleitores automáticos (Capitães primeiro -> Presidente por último, 1 único voto por pessoa)
  const automaticVoters = useMemo(() => {
    const list: Array<{
      eleitorId: string;
      associado: Associado;
      time?: TimeCampeonato;
      isCapitao: boolean;
      isPresidente: boolean;
    }> = [];

    for (const item of mandatoryCaptains) {
      list.push({
        eleitorId: `cap_${item.associado.id}`,
        associado: item.associado,
        time: item.time,
        isCapitao: true,
        isPresidente: item.associado.id === PRESIDENTE_ID,
      });
    }

    if (!isPresidentCaptain && presidentAssoc) {
      list.push({
        eleitorId: `pres_${PRESIDENTE_ID}`,
        associado: presidentAssoc,
        time: presidentAssoc.timeId ? teamMap.get(presidentAssoc.timeId) : undefined,
        isCapitao: false,
        isPresidente: true,
      });
    }

    return list;
  }, [isPresidentCaptain, presidentAssoc, mandatoryCaptains, teamMap]);

  const roundExtras = useMemo(
    () => eleitoresExtras.filter((e) => e.rodada === activeRodada),
    [eleitoresExtras, activeRodada]
  );

  const roundVotes = useMemo(
    () => votosCapitaes.filter((v) => v.rodada === activeRodada),
    [votosCapitaes, activeRodada]
  );

  const presidentVote = useMemo(
    () =>
      roundVotes.find(
        (v) =>
          v.capitaoAssociadoId === PRESIDENTE_ID ||
          v.eleitorId === `cap_${PRESIDENTE_ID}` ||
          v.eleitorId === `pres_${PRESIDENTE_ID}`
      ) ?? null,
    [roundVotes]
  );

  const [pastedVoterContext, setPastedVoterContext] = useState<StandaloneVoterContext | null>(null);
  const [tokenLoginInput, setTokenLoginInput] = useState('');
  const [loadingTokenLogin, setLoadingTokenLogin] = useState(false);

  const effectiveExternalVoter =
    standaloneVoter ||
    (pastedVoterContext && pastedVoterContext.rodada === activeRodada ? pastedVoterContext : null);

  const basePrazo: VotacaoPrazoConfig = selecaoPrazos[activeRodada] || {
    encerraEm: null,
    encerrada: false,
  };
  const currentPrazo: VotacaoPrazoConfig = effectiveExternalVoter
    ? {
        encerraEm:
          effectiveExternalVoter.encerraEm !== undefined
            ? effectiveExternalVoter.encerraEm
            : basePrazo.encerraEm,
        encerrada:
          effectiveExternalVoter.aberta === false ? true : Boolean(basePrazo.encerrada),
      }
    : basePrazo;
  const statusPrazo = getStatusPrazoVotacao(currentPrazo, nowMs);

  // Lista combinada de eleitores que podem acessar cédula via login no app
  const eligibleInAppVoters = useMemo(() => {
    const list: Array<{
      eleitorId: string;
      associadoId: string;
      nome: string;
      subtitulo: string;
      tipo: 'capitao' | 'presidente' | 'convidado';
      timeId: string;
      isPresidente?: boolean;
      isCapitao?: boolean;
    }> = [];

    for (const item of automaticVoters) {
      const subtitulo =
        item.isPresidente && item.isCapitao && item.time
          ? `Presidente · Capitão · ${item.time.nomeTime}`
          : item.isPresidente
          ? 'Presidente · Eleitor automático'
          : `Capitão · ${item.time?.nomeTime || 'Time'}`;

      list.push({
        eleitorId: item.eleitorId,
        associadoId: item.associado.id,
        nome: item.associado.apelido || item.associado.nome || ADMIN_NOME,
        subtitulo,
        tipo: item.isCapitao ? 'capitao' : 'presidente',
        timeId: item.time?.id || item.associado.timeId || '',
        isPresidente: item.isPresidente,
        isCapitao: item.isCapitao,
      });
    }

    for (const ex of roundExtras) {
      if (
        ex.associadoId &&
        !captainIdSet.has(ex.associadoId) &&
        ex.associadoId !== PRESIDENTE_ID
      ) {
        const assoc = associadoMap.get(ex.associadoId);
        if (assoc) {
          list.push({
            eleitorId: ex.id,
            associadoId: assoc.id,
            nome: assoc.apelido || assoc.nome,
            subtitulo: 'Convidado • só melhor jogador',
            tipo: 'convidado',
            timeId: assoc.timeId || '',
          });
        }
      }
    }

    return list;
  }, [automaticVoters, roundExtras, captainIdSet, associadoMap]);

  // Identificação automática quando usuário abre link individual, cola código ou é Yuri conectado
  const autoLoggedVoter = useMemo(() => {
    if (effectiveExternalVoter) {
      const normalizedTipo =
        (effectiveExternalVoter.tipo as string) === 'associado'
          ? 'convidado'
          : effectiveExternalVoter.tipo;
      return {
        eleitorId: effectiveExternalVoter.eleitorId,
        associadoId: effectiveExternalVoter.associadoId || effectiveExternalVoter.eleitorId,
        nome: effectiveExternalVoter.nome,
        tipo: normalizedTipo,
        timeId: effectiveExternalVoter.associadoId
          ? associadoMap.get(effectiveExternalVoter.associadoId)?.timeId || ''
          : '',
        isPresidente: effectiveExternalVoter.associadoId === PRESIDENTE_ID,
      };
    }
    if (isYuri) {
      const matchPres = eligibleInAppVoters.find((v) => v.associadoId === PRESIDENTE_ID);
      if (matchPres) return matchPres;
      return {
        eleitorId: isPresidentCaptain ? `cap_${PRESIDENTE_ID}` : `pres_${PRESIDENTE_ID}`,
        associadoId: PRESIDENTE_ID,
        nome: loggedAssociado?.apelido || loggedAssociado?.nome || ADMIN_NOME,
        subtitulo: isPresidentCaptain
          ? `Presidente · Capitão · ${presidentCaptainTeam?.nomeTime || ''}`
          : 'Presidente · Eleitor automático',
        tipo: isPresidentCaptain ? ('capitao' as const) : ('presidente' as const),
        timeId: presidentCaptainTeam?.id || loggedAssociado?.timeId || '',
        isPresidente: true,
        isCapitao: isPresidentCaptain,
      };
    }
    if (!loggedAssociado || !isFirebaseAdmin) return null;
    const match = eligibleInAppVoters.find((v) => v.associadoId === loggedAssociado.id);
    if (!match) return null;
    return match;
  }, [
    effectiveExternalVoter,
    isYuri,
    isFirebaseAdmin,
    loggedAssociado,
    eligibleInAppVoters,
    associadoMap,
    isPresidentCaptain,
    presidentCaptainTeam,
  ]);

  const [verifiedVoterId, setVerifiedVoterId] = useState<string | null>(null);
  const [selectedVoterLogin, setSelectedVoterLogin] = useState<string>(
    () => eligibleInAppVoters[0]?.associadoId || ''
  );
  const [voterPassword, setVoterPassword] = useState('');
  const [voterAuthError, setVoterAuthError] = useState('');
  const [checkingAuth, setCheckingAuth] = useState(false);

  useEffect(() => {
    if (
      eligibleInAppVoters.length > 0 &&
      !eligibleInAppVoters.some((v) => v.associadoId === selectedVoterLogin)
    ) {
      setSelectedVoterLogin(eligibleInAppVoters[0].associadoId);
    }
  }, [eligibleInAppVoters, selectedVoterLogin]);

  const activeVoter = useMemo(() => {
    if (autoLoggedVoter) return autoLoggedVoter;
    if (!verifiedVoterId || !isFirebaseAdmin) return null;
    return eligibleInAppVoters.find((v) => v.associadoId === verifiedVoterId) ?? null;
  }, [autoLoggedVoter, verifiedVoterId, isFirebaseAdmin, eligibleInAppVoters]);

  const [showPresidentBallot, setShowPresidentBallot] = useState(false);
  const ballotSectionRef = useRef<HTMLDivElement | null>(null);

  const openPresidentBallot = () => {
    setShowPresidentBallot(true);
    window.setTimeout(() => {
      ballotSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  // Estado da Cédula Livre (1 Goleiro + 6 Linha sem min/max por setor + ★ Melhor Jogador entre os 7)
  const [goleiroId, setGoleiroId] = useState<string | null>(null);
  const [linhaEscalacao, setLinhaEscalacao] = useState<LinhaEscalacaoItem[]>([]);
  const [melhorJogadorId, setMelhorJogadorId] = useState<string | null>(null);
  const [activeZone, setActiveZone] = useState<ZoneTarget>('GOL');
  const [selectedBenchPlayerId, setSelectedBenchPlayerId] = useState<string | null>(null);
  const [benchTeamFilter, setBenchTeamFilter] = useState<string>('todos');
  const [benchSearch, setBenchSearch] = useState('');
  const [draggingPlayerId, setDraggingPlayerId] = useState<string | null>(null);
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmittingVote, setIsSubmittingVote] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [pendingVotePayload, setPendingVotePayload] = useState<{
    voto: VotoCapitaoRodada;
    token: string;
    isGuest: boolean;
  } | null>(null);
  const [pendingOfflineState, setPendingOfflineState] = useState<{
    rodada: number;
    eleitorId: string;
    voto: VotoCapitaoRodada;
    message: string;
  } | null>(null);
  const [serverCheckedVote, setServerCheckedVote] = useState<VotoCapitaoRodada | null>(null);
  const [isRefreshingVotes, setIsRefreshingVotes] = useState(false);
  const [connectingDirecao, setConnectingDirecao] = useState(false);

  // Controles de Yuri (fechamento com pendentes, convidar eleitor, anular voto, remover eleitor com voto, etc.)
  const [confirmClosePending, setConfirmClosePending] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteTab, setInviteTab] = useState<'associado' | 'convidado'>('associado');
  const [inviteSearch, setInviteSearch] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [pendingRemoveExtra, setPendingRemoveExtra] = useState<EleitorExtraRodada | null>(null);
  const [annulTarget, setAnnulTarget] = useState<{
    voto: VotoCapitaoRodada;
    token: string;
    nome: string;
  } | null>(null);
  const [annulMotivo, setAnnulMotivo] = useState('');
  const [annulError, setAnnulError] = useState('');
  const [isAnnullingVote, setIsAnnullingVote] = useState(false);
  const [isSyncingEleitores, setIsSyncingEleitores] = useState(false);
  const [copiedTokenKey, setCopiedTokenKey] = useState<string | null>(null);
  const [revealObsDraft, setRevealObsDraft] = useState('');

  // Token do eleitor ativo (standalone, código colado no app ou autenticado como Direção)
  const activeVoterToken = useMemo(() => {
    if (effectiveExternalVoter?.token) return effectiveExternalVoter.token;
    if (!activeVoter) return '';
    if (activeVoter.tipo === 'convidado') {
      const extra = roundExtras.find((e) => e.id === activeVoter.eleitorId);
      return (
        extra?.token ||
        eleitoresTokens[`r${activeRodada}_${activeVoter.eleitorId}`] ||
        ''
      );
    }
    if (activeVoter.eleitorId === `pres_${PRESIDENTE_ID}`) {
      return (
        eleitoresTokens[`r${activeRodada}_pres_${PRESIDENTE_ID}`] ||
        eleitoresTokens[`r${activeRodada}_${activeVoter.eleitorId}`] ||
        ''
      );
    }
    return (
      eleitoresTokens[`r${activeRodada}_cap_${activeVoter.associadoId}`] ||
      eleitoresTokens[`r${activeRodada}_${activeVoter.eleitorId}`] ||
      ''
    );
  }, [effectiveExternalVoter, activeVoter, roundExtras, eleitoresTokens, activeRodada]);

  // Verifica no servidor se o eleitor ativo já votou (inclusive quando não é Yuri dentro do app)
  useEffect(() => {
    setServerCheckedVote(null);
    if (isStandalone || !activeVoter || !activeVoterToken) return;
    let cancelled = false;
    void checkVoteExistsOnServerByToken(activeVoterToken).then((found) => {
      if (!cancelled && found) {
        setServerCheckedVote(found);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isStandalone, activeVoter?.eleitorId, activeVoterToken, activeRodada]);

  const existingVoteForActiveVoter = useMemo(() => {
    if (!activeVoter) return null;
    if (
      serverCheckedVote &&
      serverCheckedVote.rodada === activeRodada &&
      (serverCheckedVote.eleitorId === activeVoter.eleitorId ||
        serverCheckedVote.capitaoAssociadoId === activeVoter.associadoId)
    ) {
      return serverCheckedVote;
    }
    return (
      roundVotes.find(
        (v) =>
          v.eleitorId === activeVoter.eleitorId ||
          (activeVoter.associadoId && v.capitaoAssociadoId === activeVoter.associadoId) ||
          (activeVoter.associadoId === PRESIDENTE_ID &&
            (v.eleitorId === `cap_${PRESIDENTE_ID}` ||
              v.eleitorId === `pres_${PRESIDENTE_ID}`))
      ) ?? null
    );
  }, [roundVotes, activeVoter, serverCheckedVote, activeRodada]);

  const isGuestVoter =
    activeVoter?.tipo === 'convidado' || (activeVoter?.tipo as string | undefined) === 'associado';

  const [selectedGuestTeamId, setSelectedGuestTeamId] = useState<string | null>(null);
  const [guestSearch, setGuestSearch] = useState('');

  // Limpa estados transitórios ao trocar rodada ou eleitor
  useEffect(() => {
    setSubmitError('');
    setSubmitMessage('');
    setConfirmModalOpen(false);
    setPendingVotePayload(null);
    setSelectedGuestTeamId(null);
    setGuestSearch('');
    setGoleiroId(null);
    setLinhaEscalacao([]);
    setMelhorJogadorId(null);
  }, [activeRodada, activeVoter?.eleitorId]);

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

  const jogadoresDoDia = useMemo(() => {
    const base = getJogadoresQueAtuaramNaRodada({
      rodada: activeRodada,
      jogos,
      sumulas,
      eventos,
      associados,
      times,
    });
    const dbIds = effectiveExternalVoter?.jogadoresDoDiaIds;
    if (Array.isArray(dbIds) && dbIds.length > 0) {
      const dbSet = new Set(dbIds);
      const fromDb = associados
        .filter((a) => dbSet.has(a.id))
        .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome));
      if (fromDb.length > 0) {
        return {
          ...base,
          jogadores: fromDb,
          ids: fromDb.map((a) => a.id),
        };
      }
    }
    return base;
  }, [activeRodada, jogos, sumulas, eventos, associados, times, effectiveExternalVoter?.jogadoresDoDiaIds]);

  const roundTeamsForGuest = useMemo(() => {
    const teamIdsFromGames = new Set<string>();
    for (const j of jogos.filter((item) => item.rodada === activeRodada)) {
      if (j.timeMandanteId) teamIdsFromGames.add(j.timeMandanteId);
      if (j.timeVisitanteId) teamIdsFromGames.add(j.timeVisitanteId);
    }
    const baseTeams = times.slice(0, 5);
    const matching = baseTeams.filter(
      (t) =>
        teamIdsFromGames.size === 0 ||
        teamIdsFromGames.has(t.id) ||
        jogadoresDoDia.jogadores.some((p) => p.timeId === t.id)
    );
    return matching.length > 0 ? matching : baseTeams;
  }, [times, jogos, activeRodada, jogadoresDoDia.jogadores]);

  const filteredGuestPlayers = useMemo(() => {
    const q = guestSearch.trim().toLowerCase();
    return jogadoresDoDia.jogadores.filter((p) => {
      if (selectedGuestTeamId && selectedGuestTeamId !== '__todos__' && p.timeId !== selectedGuestTeamId) {
        return false;
      }
      if (!q) return true;
      const apelido = (p.apelido || p.nome).toLowerCase();
      const teamName = (teamMap.get(p.timeId || '')?.nomeTime || '').toLowerCase();
      const teamSigla = (teamMap.get(p.timeId || '')?.sigla || '').toLowerCase();
      const num = String(p.numeroCamisa ?? '');
      return (
        apelido.includes(q) ||
        p.nome.toLowerCase().includes(q) ||
        teamName.includes(q) ||
        teamSigla.includes(q) ||
        num.includes(q)
      );
    });
  }, [jogadoresDoDia.jogadores, selectedGuestTeamId, guestSearch, teamMap]);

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

  const roundGames = useMemo(
    () => jogos.filter((j) => j.rodada === activeRodada),
    [jogos, activeRodada]
  );

  const selectedPlayerSet = useMemo(() => {
    const s = new Set<string>();
    if (goleiroId) s.add(goleiroId);
    for (const item of linhaEscalacao) s.add(item.associadoId);
    return s;
  }, [goleiroId, linhaEscalacao]);

  const isBallotComplete =
    Boolean(goleiroId) &&
    linhaEscalacao.length === 6 &&
    selectedPlayerSet.size === 7 &&
    Boolean(melhorJogadorId) &&
    Boolean(melhorJogadorId && selectedPlayerSet.has(melhorJogadorId));

  // Remoção limpa: se remover quem estava com ★, desmarca a estrela
  const removePlayerFromPitch = (playerId: string) => {
    setSubmitError('');
    setSubmitMessage('');
    if (goleiroId === playerId) {
      setGoleiroId(null);
    }
    setLinhaEscalacao((prev) => prev.filter((item) => item.associadoId !== playerId));
    if (melhorJogadorId === playerId) {
      setMelhorJogadorId(null);
    }
  };

  const assignPlayerToZone = (playerId: string, zone: ZoneTarget) => {
    if (!statusPrazo.aberta || !activeVoter) return;
    setSubmitError('');
    setSubmitMessage('');

    if (zone === 'GOL') {
      const displacedGk = goleiroId && goleiroId !== playerId ? goleiroId : null;
      if (displacedGk && melhorJogadorId === displacedGk) {
        setMelhorJogadorId(null);
      }
      setLinhaEscalacao((prev) => prev.filter((item) => item.associadoId !== playerId));
      setGoleiroId(playerId);
      setSelectedBenchPlayerId(null);
      if (linhaEscalacao.length < 6) {
        setActiveZone('ATA');
      }
      return;
    }

    // Mover/adicionar para zona de linha (ZAG, MEI, ATA) sem mínimo/máximo por setor
    const alreadyInLine = linhaEscalacao.some((item) => item.associadoId === playerId);
    if (!alreadyInLine && linhaEscalacao.length >= 6) {
      setSubmitError(
        'Você já escalou 6 jogadores de linha. Remova um atleta (×) no campinho antes de adicionar outro.'
      );
      return;
    }

    if (goleiroId === playerId) {
      setGoleiroId(null);
    }

    setLinhaEscalacao((prev) => {
      const filtered = prev.filter((item) => item.associadoId !== playerId);
      return [...filtered, { associadoId: playerId, zona: zone }];
    });
    setSelectedBenchPlayerId(null);
  };

  const handleBenchPlayerTap = (playerId: string) => {
    if (!statusPrazo.aberta || !activeVoter) return;
    if (activeZone) {
      assignPlayerToZone(playerId, activeZone);
      return;
    }
    setSelectedBenchPlayerId((prev) => (prev === playerId ? null : playerId));
  };

  const handleZoneTap = (zone: ZoneTarget) => {
    if (!statusPrazo.aberta || !activeVoter) return;
    if (selectedBenchPlayerId) {
      assignPlayerToZone(selectedBenchPlayerId, zone);
      return;
    }
    setActiveZone(zone);
  };

  const handleDragStart = (e: DragEvent, playerId: string) => {
    e.dataTransfer.setData('text/plain', playerId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingPlayerId(playerId);
  };

  const handleDropOnZone = (e: DragEvent, zone: ZoneTarget) => {
    e.preventDefault();
    const pid = e.dataTransfer.getData('text/plain') || draggingPlayerId;
    setDraggingPlayerId(null);
    if (!pid || !statusPrazo.aberta || !activeVoter) return;
    assignPlayerToZone(pid, zone);
  };

  const handleAuthenticateVoter = async () => {
    setVoterAuthError('');
    const target = eligibleInAppVoters.find((v) => v.associadoId === selectedVoterLogin);
    if (!target) {
      setVoterAuthError('Selecione um eleitor autorizado.');
      return;
    }
    const assoc = associadoMap.get(target.associadoId);
    setCheckingAuth(true);
    try {
      const ok = await verificarSenhaUnica(voterPassword, assoc?.senhaHash);
      if (!ok) {
        setVoterAuthError(`Senha inválida. Use a senha padrão (${SENHA_PADRAO_UNICA}).`);
        return;
      }
      setVerifiedVoterId(target.associadoId);
      setVoterPassword('');
    } finally {
      setCheckingAuth(false);
    }
  };

  const handleOpenTokenLogin = async () => {
    setVoterAuthError('');
    if (!tokenLoginInput.trim()) {
      setVoterAuthError('Cole o link individual completo ou o código recebido do Presidente.');
      return;
    }
    setLoadingTokenLogin(true);
    try {
      const res = await fetchVoterContextByTokenFromFirestore(tokenLoginInput);
      if (!res.ok || !res.voter) {
        setVoterAuthError(res.error || 'Link ou código não encontrado.');
        return;
      }
      setPastedVoterContext(res.voter);
      setSelectedRodada(res.voter.rodada);
      setServerCheckedVote(res.existingVote ?? null);
      setTokenLoginInput('');
      setVoterAuthError('');
    } finally {
      setLoadingTokenLogin(false);
    }
  };

  const buildAndValidatePendingVote = (): {
    voto: VotoCapitaoRodada;
    token: string;
    isGuest: boolean;
  } | null => {
    setSubmitError('');
    setSubmitMessage('');
    if (!activeVoter) {
      setSubmitError('Identifique-se antes de enviar seu voto.');
      return null;
    }
    if (existingVoteForActiveVoter) {
      setSubmitError('Você já votou nesta rodada. O voto é definitivo e não pode ser alterado.');
      return null;
    }
    if (!statusPrazo.aberta) {
      setSubmitError('A votação desta rodada está encerrada.');
      return null;
    }
    const token = activeVoterToken.trim();
    if (!token || token.length < 12) {
      setSubmitError(
        'Token de votação não encontrado. Peça ao Presidente para atualizar os links da rodada.'
      );
      return null;
    }

    if (isGuestVoter) {
      if (!melhorJogadorId) {
        setSubmitError('Toque em um jogador da lista para escolher o Melhor Jogador do dia.');
        return null;
      }
      if (jogadoresDoDia.ids.length > 0 && !jogadoresDoDia.ids.includes(melhorJogadorId)) {
        setSubmitError('Escolha um jogador que atuou nesta rodada.');
        return null;
      }

      const votoConvidado: VotoCapitaoRodada = {
        id: token,
        rodada: activeRodada,
        capitaoAssociadoId: activeVoter.associadoId || activeVoter.eleitorId,
        eleitorId: activeVoter.eleitorId,
        eleitorNome: activeVoter.nome,
        eleitorTipo: 'convidado',
        timeId: activeVoter.timeId || '',
        melhorJogadorId,
        enviadoEm: new Date().toISOString(),
      };
      return { voto: votoConvidado, token, isGuest: true };
    }

    if (!goleiroId || linhaEscalacao.length !== 6 || selectedPlayerSet.size !== 7) {
      setSubmitError('Escale exatamente 1 Goleiro e 6 Jogadores de Linha únicos no campinho.');
      return null;
    }
    if (!melhorJogadorId || !selectedPlayerSet.has(melhorJogadorId)) {
      setSubmitError(
        'Marque a estrela (★) em 1 dos 7 jogadores do campinho para escolher o Melhor Jogador da Rodada.'
      );
      return null;
    }

    const voto: VotoCapitaoRodada = {
      id: token,
      rodada: activeRodada,
      capitaoAssociadoId: activeVoter.associadoId || activeVoter.eleitorId,
      eleitorId: activeVoter.eleitorId,
      eleitorNome: activeVoter.nome,
      eleitorTipo: activeVoter.tipo === 'presidente' ? 'presidente' : 'capitao',
      timeId: activeVoter.timeId || '',
      melhorJogadorId,
      goleiroId,
      linhaIds: linhaEscalacao.map((item) => item.associadoId),
      linhaEscalacao,
      enviadoEm: new Date().toISOString(),
    };
    return { voto, token, isGuest: false };
  };

  const handleOpenConfirmModal = () => {
    const built = buildAndValidatePendingVote();
    if (!built) return;
    setPendingVotePayload(built);
    setConfirmModalOpen(true);
  };

  const executeSubmitPayload = async (payload: {
    voto: VotoCapitaoRodada;
    token: string;
    isGuest: boolean;
  }) => {
    if (isSubmittingVote) return;
    setIsSubmittingVote(true);
    setSubmitError('');
    setSubmitMessage('');
    try {
      const res = await onSubmitVotoCapitao(payload.voto, payload.token);
      if (res.ok && res.status === 'confirmed') {
        setConfirmModalOpen(false);
        setPendingVotePayload(null);
        setPendingOfflineState(null);
        setServerCheckedVote(res.voto);
        setShowPresidentBallot(false);
        setSubmitMessage('Voto registrado ✔');
        return;
      }

      if (res.status === 'already_voted') {
        setConfirmModalOpen(false);
        setPendingVotePayload(null);
        setPendingOfflineState(null);
        if (res.existingVote) {
          setServerCheckedVote(res.existingVote);
        }
        setShowPresidentBallot(false);
        setSubmitMessage('Você já votou ✔');
        return;
      }

      if (res.status === 'pending_offline') {
        setConfirmModalOpen(false);
        setPendingVotePayload(null);
        setPendingOfflineState({
          rodada: payload.voto.rodada,
          eleitorId: payload.voto.eleitorId || payload.voto.capitaoAssociadoId,
          voto: res.voto,
          message: res.message,
        });
        const handleConfirmWhenOnline = async () => {
          const confirmedRes = await res.waitForServerConfirm();
          if (confirmedRes.confirmed) {
            setPendingOfflineState(null);
            setServerCheckedVote(res.voto);
            setShowPresidentBallot(false);
            setSubmitMessage('Voto registrado ✔');
          } else if (confirmedRes.error) {
            setSubmitError(`Não foi possível enviar ao voltar a conexão: ${confirmedRes.error}`);
          }
        };
        if (typeof window !== 'undefined') {
          const onOnline = () => {
            window.removeEventListener('online', onOnline);
            void handleConfirmWhenOnline();
          };
          window.addEventListener('online', onOnline);
        }
        void handleConfirmWhenOnline();
        return;
      }

      // Falha real (sem permissão, login anônimo desativado ou erro de rede)
      setConfirmModalOpen(false);
      setSubmitError(res.message);
    } finally {
      setIsSubmittingVote(false);
    }
  };

  const handleConfirmDefinitiveVote = async () => {
    const payload = pendingVotePayload || buildAndValidatePendingVote();
    if (!payload) return;
    await executeSubmitPayload(payload);
  };

  const handleRetryFailedVote = async () => {
    const payload = pendingVotePayload || buildAndValidatePendingVote();
    if (!payload) return;
    await executeSubmitPayload(payload);
  };

  // Apuração da rodada
  const resultadoLivre = useMemo(
    () =>
      calcularResultadoSelecaoLivre({
        rodada: activeRodada,
        votos: roundVotes,
        associados,
        jogos,
        eventos,
        sumulas,
      }),
    [activeRodada, roundVotes, associados, jogos, eventos, sumulas]
  );

  const currentReveal = useMemo(
    () => revelacoesRodada.find((r) => r.rodada === activeRodada) ?? null,
    [revelacoesRodada, activeRodada]
  );

  const handlePublishReveal = () => {
    const canPublish =
      isYuri &&
      Boolean(
        resultadoLivre.melhorJogadorId ||
          (resultadoLivre.goleiroId && resultadoLivre.linhaIds.length === 6)
      );
    if (!canPublish) {
      return;
    }
    onRevealRodada({
      rodada: activeRodada,
      revelada: true,
      reveladaEm: new Date().toISOString(),
      melhorJogadorId: resultadoLivre.melhorJogadorId,
      goleiroId: resultadoLivre.goleiroId,
      linhaIds: resultadoLivre.linhaIds,
      linhaEscalacao: resultadoLivre.linhaEscalacao,
      melhorJogadorVotos: resultadoLivre.melhorJogadorVotos,
      votosPorJogador: resultadoLivre.votosPorJogador,
      observacao: revealObsDraft.trim() || undefined,
    });
  };

  // Capitães pendentes nesta rodada
  const pendingCaptains = useMemo(
    () =>
      mandatoryCaptains.filter(
        (cap) =>
          !roundVotes.some(
            (v) =>
              v.eleitorTipo !== 'convidado' &&
              (v.eleitorId === `cap_${cap.associado.id}` ||
                v.capitaoAssociadoId === cap.associado.id)
          )
      ),
    [mandatoryCaptains, roundVotes]
  );

  const getVoterToken = (eleitorId: string, fallbackToken?: string): string => {
    const key = `r${activeRodada}_${eleitorId}`;
    return eleitoresTokens[key] || fallbackToken || '';
  };

  const buildVoterLink = (token: string): string => {
    if (typeof window === 'undefined' || !token) return '';
    return `${window.location.origin}/?votarRodada=${activeRodada}&token=${encodeURIComponent(
      token
    )}`;
  };

  const copyLink = async (key: string, url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTokenKey(key);
      window.setTimeout(() => setCopiedTokenKey(null), 2200);
    } catch {
      // ignore
    }
  };

  const buildWhatsAppShareUrl = (
    nome: string,
    telefone: string | undefined,
    url: string,
    isReminder: boolean,
    isGuest = false
  ) => {
    const cleanPhone = normalizarCelular(telefone || '');
    const msg = isGuest
      ? isReminder
        ? `Fala ${nome}! Você foi convidado para escolher o melhor jogador do dia na ${activeRodada}ª Rodada do Baba da Chácara. Vote direto por este link: ${url}`
        : `Fala ${nome}! Você foi convidado para escolher o melhor jogador do dia na ${activeRodada}ª Rodada do Baba da Chácara. Acesse seu link individual (sem login): ${url}`
      : isReminder
      ? `Fala ${nome}! Ainda falta o seu voto na Seleção da ${activeRodada}ª Rodada do Baba da Chácara. Vote direto por este link: ${url}`
      : `Fala ${nome}! Segue seu link individual (sem login) para votar na Seleção da ${activeRodada}ª Rodada do Baba da Chácara: ${url}`;
    const encoded = encodeURIComponent(msg);
    if (cleanPhone.length >= 10) {
      const fullPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
      return `https://wa.me/${fullPhone}?text=${encoded}`;
    }
    return `https://wa.me/?text=${encoded}`;
  };

  const yuriShowVoteDetails = mostrarVotosIndividuaisPorRodada[activeRodada] ?? true;

  const canCurrentUserSeeResult =
    isYuri ||
    Boolean(currentReveal?.revelada) ||
    (!statusPrazo.aberta && roundVotes.length > 0 && currentReveal?.revelada !== false);

  const revealForDisplay: RevelacaoRodada | null = useMemo(() => {
    if (currentReveal?.revelada) return currentReveal;
    if (
      resultadoLivre.melhorJogadorId ||
      (resultadoLivre.goleiroId && resultadoLivre.linhaIds.length === 6)
    ) {
      return {
        rodada: activeRodada,
        revelada: !statusPrazo.aberta,
        reveladaEm: currentPrazo.encerraEm || new Date().toISOString(),
        melhorJogadorId: resultadoLivre.melhorJogadorId,
        goleiroId: resultadoLivre.goleiroId,
        linhaIds: resultadoLivre.linhaIds,
        linhaEscalacao: resultadoLivre.linhaEscalacao,
        melhorJogadorVotos: resultadoLivre.melhorJogadorVotos,
        votosPorJogador: resultadoLivre.votosPorJogador,
      };
    }
    return null;
  }, [currentReveal, resultadoLivre, activeRodada, statusPrazo.aberta, currentPrazo.encerraEm]);

  const inviteAssocCandidates = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    return associados
      .filter((a) => {
        if (!q) return true;
        return (
          a.nome.toLowerCase().includes(q) ||
          (a.apelido || '').toLowerCase().includes(q) ||
          (teamMap.get(a.timeId || '')?.nomeTime || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome));
  }, [associados, inviteSearch, teamMap]);

  const renderPitchCard = (playerId: string, currentZona: ZonaCampo) => {
    const assoc = associadoMap.get(playerId);
    if (!assoc) return null;
    const team = assoc.timeId ? teamMap.get(assoc.timeId) : undefined;
    const isStarred = melhorJogadorId === playerId;
    const isCaptain = Boolean(assoc.ehCapitao || captainIdSet.has(assoc.id));

    return (
      <div
        key={playerId}
        draggable={statusPrazo.aberta && Boolean(activeVoter)}
        onDragStart={(e) => handleDragStart(e, playerId)}
        onClick={(e) => e.stopPropagation()}
        className={`relative rounded-xl p-2 bg-[#071716]/95 border-2 transition-all flex flex-col gap-1.5 min-w-[116px] max-w-[165px] ${
          isStarred ? 'border-amber-400 shadow-lg shadow-amber-400/15' : 'border-white/35'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            disabled={!statusPrazo.aberta || !activeVoter}
            onClick={() =>
              setMelhorJogadorId((prev) => (prev === playerId ? null : playerId))
            }
            title="Marcar como Melhor Jogador da Rodada"
            className={`min-h-[26px] px-1.5 rounded-lg inline-flex items-center gap-1 text-[10px] font-extrabold cursor-pointer ${
              isStarred
                ? 'bg-amber-400 text-slate-950'
                : 'bg-[#112E2B] text-slate-300 hover:text-amber-300'
            }`}
          >
            <Star className={`w-3 h-3 ${isStarred ? 'fill-slate-950' : ''}`} />
            <span>{isStarred ? 'Melhor' : 'Craque'}</span>
          </button>

          {statusPrazo.aberta && activeVoter && (
            <button
              type="button"
              onClick={() => removePlayerFromPitch(playerId)}
              className="w-6 h-6 rounded-lg bg-red-500/15 text-red-300 hover:text-red-200 text-xs font-bold flex items-center justify-center cursor-pointer"
              aria-label={`Remover ${assoc.apelido || assoc.nome}`}
            >
              ×
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center font-mono text-[10px] font-extrabold text-white border-2 shrink-0"
            style={{
              borderColor: team?.corPrimaria || '#A3E635',
              backgroundColor: '#112E2B',
            }}
          >
            {String(assoc.numeroCamisa ?? 0).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-white truncate">
              {assoc.apelido || assoc.nome}
              {isCaptain ? ' (C)' : ''}
            </p>
            <p className="text-[9px] text-[#A3E635] font-mono truncate">
              {team?.sigla || 'BABA'}
            </p>
          </div>
        </div>

        {/* Trocar setor livremente entre ZAG / MEI / ATA */}
        {currentZona !== 'GOL' && statusPrazo.aberta && activeVoter && (
          <div className="grid grid-cols-3 gap-1 pt-0.5">
            {(['ZAG', 'MEI', 'ATA'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => assignPlayerToZone(playerId, z)}
                className={`py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer ${
                  currentZona === z
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-[#112E2B] text-slate-300 hover:text-white'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const formatDateTimePtBr = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
    })} às ${d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  const closedStatusMessage = useMemo(() => {
    if (currentPrazo.encerraEm) {
      const ms = Date.parse(currentPrazo.encerraEm);
      if (!Number.isNaN(ms) && ms <= nowMs) {
        return `Votação encerrada em ${formatDateTimePtBr(currentPrazo.encerraEm)}`;
      }
    }
    if (standaloneVoter?.aberta === false && !currentPrazo.encerraEm) {
      return 'Votação ainda não aberta pelo Presidente.';
    }
    return `Votação encerrada na ${activeRodada}ª Rodada`;
  }, [currentPrazo.encerraEm, standaloneVoter?.aberta, nowMs, activeRodada]);

  const renderDefinitiveVotedBanner = (voto: VotoCapitaoRodada, title = 'Você já votou ✔') => {
    const chosenBest = voto.melhorJogadorId ? associadoMap.get(voto.melhorJogadorId) : null;
    const chosenTeam = chosenBest?.timeId ? teamMap.get(chosenBest.timeId) : undefined;
    return (
      <div className="bg-white dark:bg-[#0C2422] border-2 border-[#A3E635]/60 rounded-2xl p-5 sm:p-6 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#A3E635]/20 border border-[#A3E635]/50 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6 text-[#65A30D] dark:text-[#A3E635]" />
        </div>
        <div className="space-y-1">
          <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
            {title}
          </h3>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Registrado em {formatDateTimePtBr(voto.enviadoEm)}
          </p>
          {chosenBest && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Melhor jogador:{' '}
              <strong className="text-slate-900 dark:text-white">
                {chosenBest.apelido || chosenBest.nome}
              </strong>
              {chosenTeam ? ` (${chosenTeam.nomeTime})` : ''}
            </p>
          )}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Seu voto é definitivo e já foi confirmado no servidor. O resultado final será exibido após o encerramento da votação.
        </p>
      </div>
    );
  };

  const renderPendingOfflineBanner = () => {
    if (!pendingOfflineState || pendingOfflineState.rodada !== activeRodada) return null;
    return (
      <div className="bg-amber-500/10 border-2 border-amber-400/60 rounded-2xl p-5 text-center space-y-2">
        <WifiOff className="w-7 h-7 text-amber-400 mx-auto" />
        <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
          Aguardando envio… (sem conexão)
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
          Seu voto foi salvo na fila deste aparelho e será enviado automaticamente para o servidor assim que a internet voltar.
        </p>
      </div>
    );
  };

  const renderGuestThreeStepBallot = () => {
    const showPlayersList = Boolean(selectedGuestTeamId) || guestSearch.trim().length > 0;
    const selectedTeam =
      selectedGuestTeamId && selectedGuestTeamId !== '__todos__'
        ? teamMap.get(selectedGuestTeamId)
        : undefined;
    const selectedPlayer = melhorJogadorId ? associadoMap.get(melhorJogadorId) ?? null : null;
    const selectedPlayerTeam = selectedPlayer?.timeId
      ? teamMap.get(selectedPlayer.timeId)
      : undefined;

    return (
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-extrabold inline-flex items-center gap-1">
              <Star className="w-3 h-3 fill-current" />
              <span>Convidado • só melhor jogador</span>
            </span>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
              Você foi convidado para escolher o melhor jogador do dia.
            </h3>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300">
            {showPlayersList ? 'Passo 2 de 3 · Jogador' : 'Passo 1 de 3 · Time ou Busca'}
          </span>
        </div>

        {/* Busca direta sempre disponível */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={guestSearch}
            onChange={(e) => setGuestSearch(e.target.value)}
            placeholder="Buscar jogador do dia por apelido, nome, time ou camisa..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
          />
        </div>

        {/* PASSO 1: ESCOLHA O TIME OU TODOS */}
        {!showPlayersList ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Toque em um time da {activeRodada}ª Rodada, use a busca acima ou abra a lista completa ({jogadoresDoDia.jogadores.length} jogadores):
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedGuestTeamId('__todos__');
                  setSubmitError('');
                }}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#A3E635]/20 hover:bg-[#A3E635]/30 border border-[#A3E635]/50 text-xs font-extrabold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
              >
                Ver todos do dia ({jogadoresDoDia.jogadores.length})
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {roundTeamsForGuest.map((team) => {
                const countPlayers = jogadoresDoDia.jogadores.filter(
                  (p) => p.timeId === team.id
                ).length;
                return (
                  <button
                    key={team.id}
                    type="button"
                    onClick={() => {
                      setSelectedGuestTeamId(team.id);
                      setGuestSearch('');
                      setSubmitError('');
                    }}
                    className="p-4 rounded-2xl border-2 border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]/80 hover:border-[#A3E635] text-left flex items-center justify-between gap-3 transition-all cursor-pointer min-h-[68px]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-10 h-10 rounded-xl flex items-center justify-center font-display text-xs font-extrabold text-white shrink-0 border-2 border-white/25"
                        style={{ backgroundColor: team.corPrimaria || '#112E2B' }}
                      >
                        {team.sigla || team.nomeTime.slice(0, 3).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                          {team.nomeTime}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {countPlayers} jogador(es) no dia
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635] shrink-0">
                      Ver elenco →
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* PASSO 2: LISTA DE JOGADORES */
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGuestTeamId(null);
                    setGuestSearch('');
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar aos times</span>
                </button>
                {selectedGuestTeamId !== '__todos__' && (
                  <button
                    type="button"
                    onClick={() => setSelectedGuestTeamId('__todos__')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-bold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
                  >
                    Todos do dia ({jogadoresDoDia.jogadores.length})
                  </button>
                )}
              </div>

              {selectedTeam ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-900 dark:text-white">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: selectedTeam.corPrimaria }}
                  />
                  <span>{selectedTeam.nomeTime}</span>
                </div>
              ) : (
                <span className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200">
                  Todos os jogadores do dia
                </span>
              )}
            </div>

            {filteredGuestPlayers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-xl border border-dashed border-slate-200 dark:border-emerald-900/50 space-y-2">
                <p>Nenhum jogador encontrado com esse filtro.</p>
                {selectedGuestTeamId && selectedGuestTeamId !== '__todos__' && (
                  <button
                    type="button"
                    onClick={() => setSelectedGuestTeamId('__todos__')}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                  >
                    Mostrar todos os jogadores do dia
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {filteredGuestPlayers.map((p) => {
                  const team = p.timeId ? teamMap.get(p.timeId) : undefined;
                  const isSelected = melhorJogadorId === p.id;
                  const displayName = p.apelido || p.nome;
                  const initials = displayName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0]?.toUpperCase() || '')
                    .join('');

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setMelhorJogadorId(p.id);
                        setSubmitError('');
                        setSubmitMessage('');
                      }}
                      className={`p-3 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-amber-400/15 border-amber-400 shadow-sm'
                          : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {p.fotoDataUrl ? (
                          <img
                            src={p.fotoDataUrl}
                            alt={displayName}
                            className="w-11 h-11 rounded-full object-cover shrink-0 border-2"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          />
                        ) : (
                          <span
                            className="w-11 h-11 rounded-full bg-[#112E2B] text-white font-display text-xs font-extrabold flex items-center justify-center shrink-0 border-2"
                            style={{ borderColor: team?.corPrimaria || '#A3E635' }}
                          >
                            {initials || String(p.numeroCamisa ?? 0).padStart(2, '0')}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {p.ehGoleiro ? 'Goleiro' : p.posicao || 'Linha'} ·{' '}
                            {team?.sigla || team?.nomeTime || 'Baba'}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-400'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${isSelected ? 'fill-slate-950' : ''}`} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {submitError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-500 font-semibold">
            <span>{submitError}</span>
            <button
              type="button"
              onClick={() => void handleRetryFailedVote()}
              disabled={isSubmittingVote}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-red-500 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              Tentar de novo
            </button>
          </div>
        )}

        <div className="pt-2 border-t border-slate-200 dark:border-emerald-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
            {selectedPlayer ? (
              <span>
                Melhor jogador:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {selectedPlayer.apelido || selectedPlayer.nome}
                </strong>
                {selectedPlayerTeam ? ` (${selectedPlayerTeam.nomeTime})` : ''}
              </span>
            ) : (
              <span>
                {showPlayersList
                  ? 'Toque em um jogador da lista para continuar.'
                  : 'Escolha um time ou busque o jogador acima.'}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!melhorJogadorId || isSubmittingVote}
            onClick={handleOpenConfirmModal}
            className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Star className="w-4 h-4 fill-[#071716]" />
            <span>{isSubmittingVote ? 'Enviando...' : 'Votar no melhor jogador'}</span>
          </button>
        </div>
      </div>
    );
  };

  // Tela dedicada e enxuta para CONVIDADO por link individual (3 passos, sem campinho)
  if (isStandalone && isGuestVoter && activeVoter) {
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1">
              <Star className="w-3 h-3 fill-current" />
              <span>Convidado · {activeRodada}ª Rodada</span>
            </span>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {activeVoter.nome}
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
              Você foi convidado para escolher o melhor jogador do dia.
            </p>
          </div>

          <VotacaoPrazoControls
            titulo={`Prazo da ${activeRodada}ª Rodada`}
            prazo={currentPrazo}
            canEdit={false}
            canSeeVoteCount={false}
            voteCount={0}
            onChangePrazo={() => {}}
          />
        </div>

        {!statusPrazo.aberta ? (
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-5 text-center space-y-1.5">
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {closedStatusMessage}
              </p>
              {existingVoteForActiveVoter && (
                <p className="text-xs text-[#65A30D] dark:text-[#A3E635] font-semibold">
                  Você já votou ✔ em {formatDateTimePtBr(existingVoteForActiveVoter.enviadoEm)}
                </p>
              )}
            </div>
            {canCurrentUserSeeResult && revealForDisplay && (
              <SelecaoRodadaSvg
                rodada={activeRodada}
                jogadores={[]}
                revelacao={revealForDisplay}
                associados={associados}
                times={times}
                isYuri={false}
              />
            )}
          </div>
        ) : pendingOfflineState?.rodada === activeRodada ? (
          renderPendingOfflineBanner()
        ) : existingVoteForActiveVoter ? (
          renderDefinitiveVotedBanner(
            existingVoteForActiveVoter,
            `Você já votou ✔ em ${formatDateTimePtBr(existingVoteForActiveVoter.enviadoEm)}`
          )
        ) : (
          renderGuestThreeStepBallot()
        )}

        {confirmModalOpen && pendingVotePayload && (
          <div
            className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
              <div className="space-y-1">
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-500 text-[10px] font-extrabold">
                  Confirmação Definitiva
                </span>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Seu voto é definitivo e não poderá ser mudado. Confirmar?
                </h3>
              </div>
              {(() => {
                const chosen = associadoMap.get(pendingVotePayload.voto.melhorJogadorId);
                const chosenTeam = chosen?.timeId ? teamMap.get(chosen.timeId) : undefined;
                return (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 block">Melhor jogador:</span>
                    <strong className="text-sm text-slate-900 dark:text-white">
                      {chosen?.apelido || chosen?.nome || 'Selecionado'}
                      {chosenTeam ? ` (${chosenTeam.nomeTime})` : ''}
                    </strong>
                  </div>
                );
              })()}
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={isSubmittingVote}
                  onClick={() => setConfirmModalOpen(false)}
                  className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Voltar e revisar
                </button>
                <button
                  type="button"
                  disabled={isSubmittingVote}
                  onClick={() => void handleConfirmDefinitiveVote()}
                  className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold cursor-pointer"
                >
                  {isSubmittingVote ? 'Gravando no servidor...' : 'Confirmar voto'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Seletor de Rodada + Prazo Dinâmico */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[11px] font-bold inline-flex items-center gap-1">
                <Crown className="w-3 h-3" />
                <span>
                  {isStandalone
                    ? `Votação por Link Individual · ${activeRodada}ª Rodada`
                    : 'Seleção da Rodada (Formação Livre)'}
                </span>
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                1 Goleiro + 6 Linha (sem limite por posição) + ★ Melhor Jogador
              </span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
              {standaloneVoter
                ? `Votando como: ${standaloneVoter.nome}`
                : `Votação Oficial — ${activeRodada}ª Rodada`}
            </h2>
          </div>

          {!isStandalone && (
            <div className="flex flex-wrap items-center gap-2">
              {availableRounds.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setSelectedRodada(r);
                    setConfirmClosePending(false);
                  }}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    activeRodada === r
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {r}ª Rodada
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Controle Dinâmico de Prazo */}
        <VotacaoPrazoControls
          titulo={`Prazo da ${activeRodada}ª Rodada`}
          prazo={currentPrazo}
          canEdit={isYuri && !isStandalone}
          canSeeVoteCount={isYuri && !isStandalone}
          voteCount={roundVotes.length}
          editLabel="Yuri"
          onChangePrazo={(next) => {
            setConfirmClosePending(false);
            onUpdateSelecaoPrazo(activeRodada, next);
          }}
          onRequestClose={() => {
            if (pendingCaptains.length > 0) {
              setConfirmClosePending(true);
              return false;
            }
            return true;
          }}
        />

        {confirmClosePending && isYuri && (
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs">
              <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  Ainda faltam {pendingCaptains.length} capitão(ões) obrigatório(s):{' '}
                  {pendingCaptains.map((c) => c.associado.apelido || c.associado.nome).join(', ')}.
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  Deseja encerrar a votação mesmo assim?
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClosePending(false)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClosePending(false);
                  onUpdateSelecaoPrazo(activeRodada, { ...currentPrazo, encerrada: true });
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold cursor-pointer"
              >
                Encerrar mesmo assim
              </button>
            </div>
          </div>
        )}

        {/* Jogos da Rodada para Referência */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Jogos da {activeRodada}ª Rodada ({roundGames.filter((j) => j.status === 'finalizado').length}/
            {roundGames.length} encerrados)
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

      {/* Aviso explícito quando link standalone do Capitão/Presidente estiver fechado ou vencido */}
      {isStandalone && !isGuestVoter && !statusPrazo.aberta && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-5 text-center space-y-1.5">
          <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {closedStatusMessage}
          </p>
          {existingVoteForActiveVoter && (
            <p className="text-xs text-[#65A30D] dark:text-[#A3E635] font-semibold">
              Você já votou ✔ em {formatDateTimePtBr(existingVoteForActiveVoter.enviadoEm)}
            </p>
          )}
        </div>
      )}

      {/* Resultado Final após encerramento (para não-eleitores ou link encerrado) */}
      {!statusPrazo.aberta && canCurrentUserSeeResult && revealForDisplay && (
        <SelecaoRodadaSvg
          rodada={activeRodada}
          jogadores={[]}
          revelacao={revealForDisplay}
          associados={associados}
          times={times}
          isYuri={isYuri}
          onSelectAssociado={isStandalone ? undefined : onSelectAssociado}
        />
      )}

      {/* Cédula de Votação + Identificação (Standalone, Associado, Convidado com link ou Direção) */}
      {(isStandalone || isYuri || nivelAcesso !== 'convidado' || statusPrazo.aberta || Boolean(pastedVoterContext)) && (
        <div className="space-y-5">
          {/* Painel de Identificação dentro do app (oculto no link individual) */}
          {!isStandalone && isYuri ? (
            <div className="bg-white dark:bg-[#0C2422] border border-[#A3E635]/50 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[10px] font-extrabold inline-flex items-center gap-1">
                    <Crown className="w-3 h-3" />
                    <span>Presidente</span>
                  </span>
                  {isPresidentCaptain && presidentCaptainTeam && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                      Capitão · {presidentCaptainTeam.nomeTime} (1 voto único)
                    </span>
                  )}
                  {presidentVote ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-extrabold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        Você votou ·{' '}
                        {new Date(presidentVote.enviadoEm).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                      Pendente nesta rodada
                    </span>
                  )}
                </div>

                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {loggedAssociado?.apelido || loggedAssociado?.nome || ADMIN_NOME}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {statusPrazo.aberta
                    ? presidentVote
                      ? `Você já votou ✔ (${formatDateTimePtBr(presidentVote.enviadoEm)}). O voto é definitivo e tem peso igual (1 voto).`
                      : !isFirebaseAdmin
                      ? 'Conecte sua conta Google da Direção para liberar seu token de voto e visualizar todos os votos em tempo real.'
                      : 'Eleitor automático com peso igual (1 voto): escale 1 Goleiro + 6 de Linha e marque o ★ Melhor Jogador.'
                    : presidentVote
                    ? 'Votação encerrada. Seu voto foi contabilizado no resultado final.'
                    : 'Votação encerrada sem voto registrado da Presidência nesta rodada.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isFirebaseAdmin && onConnectDirecao ? (
                  <button
                    type="button"
                    disabled={connectingDirecao}
                    onClick={async () => {
                      setConnectingDirecao(true);
                      try {
                        await onConnectDirecao();
                      } finally {
                        setConnectingDirecao(false);
                      }
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{connectingDirecao ? 'Conectando...' : 'Conectar Google (Direção)'}</span>
                  </button>
                ) : statusPrazo.aberta && !presidentVote && activeVoterToken.length < 12 && onSyncEleitoresAgora ? (
                  <button
                    type="button"
                    disabled={isSyncingEleitores}
                    onClick={async () => {
                      setIsSyncingEleitores(true);
                      try {
                        await onSyncEleitoresAgora();
                      } finally {
                        setIsSyncingEleitores(false);
                      }
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncingEleitores ? 'animate-spin' : ''}`} />
                    <span>{isSyncingEleitores ? 'Gerando link...' : 'Sincronizar para votar'}</span>
                  </button>
                ) : (
                  statusPrazo.aberta &&
                  !presidentVote && (
                    <button
                      type="button"
                      onClick={() => {
                        if (showPresidentBallot) {
                          setShowPresidentBallot(false);
                        } else {
                          openPresidentBallot();
                        }
                      }}
                      className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                        showPresidentBallot
                          ? 'bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                          : 'bg-[#A3E635] hover:bg-[#84CC16] text-[#071716]'
                      }`}
                    >
                      <Crown className="w-4 h-4" />
                      <span>{showPresidentBallot ? 'Fechar meu voto' : 'Meu voto'}</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ) : (
            !isStandalone && (
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {activeVoter
                          ? `Eleitor Identificado: ${activeVoter.nome}`
                          : 'Entrar para Votar com Link ou Código Individual'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {activeVoter
                          ? activeVoter.tipo === 'convidado'
                            ? 'Convidado • voto exclusivo no Melhor Jogador do dia.'
                            : 'Capitão / Eleitor • time completo (1 GOL + 6 Linha) + Melhor Jogador.'
                          : 'Cole o link individual (ou código) enviado pelo presidente Yuri para abrir sua cédula de votação com segurança.'}
                      </p>
                    </div>
                  </div>

                  {pastedVoterContext && (
                    <button
                      type="button"
                      onClick={() => {
                        setPastedVoterContext(null);
                        setServerCheckedVote(null);
                        setTokenLoginInput('');
                        setVoterAuthError('');
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Trocar eleitor / código
                    </button>
                  )}

                  {activeVoter && !autoLoggedVoter && (
                    <button
                      type="button"
                      onClick={() => setVerifiedVoterId(null)}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Trocar eleitor
                    </button>
                  )}
                </div>

                {!activeVoter && (
                  <div className="space-y-3 pt-1">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={tokenLoginInput}
                        onChange={(e) => {
                          setTokenLoginInput(e.target.value);
                          setVoterAuthError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleOpenTokenLogin();
                        }}
                        placeholder="Cole aqui o link (?votarRodada=...) ou código do eleitor..."
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={loadingTokenLogin}
                        onClick={() => void handleOpenTokenLogin()}
                        className="min-h-[44px] px-5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        {loadingTokenLogin ? 'Validando link...' : 'Abrir minha cédula'}
                      </button>
                    </div>

                    {isFirebaseAdmin && eligibleInAppVoters.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 dark:border-emerald-900/40">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Ou selecionar eleitor (Direção conectada)
                          </label>
                          <select
                            value={selectedVoterLogin}
                            onChange={(e) => {
                              setSelectedVoterLogin(e.target.value);
                              setVoterAuthError('');
                            }}
                            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-semibold text-slate-900 dark:text-white"
                          >
                            {eligibleInAppVoters.map((v) => (
                              <option key={v.associadoId} value={v.associadoId}>
                                {v.nome} ({v.subtitulo})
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
                            value={voterPassword}
                            onChange={(e) => {
                              setVoterPassword(e.target.value);
                              setVoterAuthError('');
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleAuthenticateVoter();
                            }}
                            placeholder="Digite 987654321"
                            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white"
                          />
                        </div>

                        <div className="flex items-end">
                          <button
                            type="button"
                            disabled={checkingAuth}
                            onClick={() => void handleAuthenticateVoter()}
                            className="w-full min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-[#112E2B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                          >
                            {checkingAuth ? 'Validando...' : 'Liberar Minha Cédula'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {voterAuthError && (
                  <p className="text-xs font-semibold text-red-500">{voterAuthError}</p>
                )}
              </div>
            )
          )}

          {/* Estado definitivo / aguardando conexão para eleitor autenticado (exceto painel fechado de Yuri) */}
          {activeVoter && statusPrazo.aberta && (!isYuri || isStandalone || showPresidentBallot) && (
            <>
              {pendingOfflineState?.rodada === activeRodada && renderPendingOfflineBanner()}
              {!pendingOfflineState &&
                existingVoteForActiveVoter &&
                renderDefinitiveVotedBanner(
                  existingVoteForActiveVoter,
                  `Você já votou ✔ em ${formatDateTimePtBr(existingVoteForActiveVoter.enviadoEm)}`
                )}
            </>
          )}

          {/* Se o eleitor ativo dentro do app for Convidado e ainda NÃO votou, mostra tela 3 passos sem campinho */}
          {activeVoter &&
            statusPrazo.aberta &&
            isGuestVoter &&
            !existingVoteForActiveVoter &&
            !(pendingOfflineState?.rodada === activeRodada) &&
            renderGuestThreeStepBallot()}

          {/* Campinho Livre + Bancada (APENAS para Capitães e Presidente que ainda NÃO votaram) */}
          {activeVoter &&
            statusPrazo.aberta &&
            !isGuestVoter &&
            !existingVoteForActiveVoter &&
            !(pendingOfflineState?.rodada === activeRodada) &&
            (!isYuri || isStandalone || showPresidentBallot) && (
            <div ref={ballotSectionRef} className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Coluna Esquerda: Campinho Formação Livre (1 GOL + 6 Linha + ★) */}
              <div className="xl:col-span-6 space-y-4">
                <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 space-y-3">
                  {isYuri && !isStandalone && (
                    <div className="p-2.5 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>
                          Identificado como: Presidente ({activeVoter.nome})
                          {isPresidentCaptain && presidentCaptainTeam
                            ? ` · Capitão (${presidentCaptainTeam.nomeTime})`
                            : ''}
                        </span>
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Campinho Livre — Time da Rodada (7 Atletas)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Coloque 1 Goleiro + 6 de Linha em qualquer formação (ex: 6 na Defesa ou 3 ATA + 3 MEI) e marque a ★ do Melhor Jogador.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-mono font-bold">
                      GOL {goleiroId ? '1' : '0'}/1 · LINHA {linhaEscalacao.length}/6
                    </span>
                  </div>

                  {/* Resumo obrigatório do Melhor Jogador (★ entre os 7) */}
                  <div
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      melhorJogadorId
                        ? 'bg-amber-400/15 border-amber-400/60 text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-[#071716]/70 border-dashed border-amber-400/50 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Star
                        className={`w-4 h-4 shrink-0 ${
                          melhorJogadorId ? 'text-amber-400 fill-amber-400' : 'text-amber-400'
                        }`}
                      />
                      <span className="font-semibold truncate">
                        {melhorJogadorId && associadoMap.get(melhorJogadorId)
                          ? `Melhor Jogador (★): #${String(
                              associadoMap.get(melhorJogadorId)?.numeroCamisa ?? 0
                            ).padStart(2, '0')} ${
                              associadoMap.get(melhorJogadorId)?.apelido ||
                              associadoMap.get(melhorJogadorId)?.nome
                            }`
                          : 'Obrigatório: toque no botão ★ de um dos 7 jogadores no campinho para eleger o Melhor Jogador.'}
                      </span>
                    </div>
                  </div>

                  {/* Gramado Livre */}
                  <div className="relative rounded-2xl p-3.5 sm:p-4 bg-gradient-to-b from-[#0C2D26] via-[#0E382F] to-[#09241F] border-2 border-[#A3E635]/35 shadow-inner space-y-3 overflow-hidden">
                    <div className="pointer-events-none absolute inset-2.5 rounded-xl border border-[#A3E635]/20" />
                    <div className="pointer-events-none absolute left-2.5 right-2.5 top-1/2 border-t border-[#A3E635]/20" />

                    {/* Zonas de Linha: Ataque, Meio, Defesa */}
                    {ZONES_LINHA.map((zone) => {
                      const zonePlayers = linhaEscalacao.filter((item) => item.zona === zone.id);
                      const isActive = activeZone === zone.id;
                      return (
                        <div
                          key={zone.id}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => handleDropOnZone(e, zone.id)}
                          onClick={() => handleZoneTap(zone.id)}
                          className={`relative z-10 rounded-xl p-2.5 border-2 transition-all cursor-pointer min-h-[84px] ${
                            isActive
                              ? 'bg-[#071716]/80 border-[#A3E635] ring-2 ring-[#A3E635]/30'
                              : 'bg-[#071716]/45 border-dashed border-[#A3E635]/40 hover:border-[#A3E635]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A3E635]">
                              {zone.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-300">
                              {zonePlayers.length} jogador(es)
                            </span>
                          </div>

                          {zonePlayers.length === 0 ? (
                            <p className="text-[11px] text-slate-300/80 text-center py-2">
                              Toque aqui ou arraste atletas da bancada para {zone.badge}
                            </p>
                          ) : (
                            <div className="flex flex-wrap justify-center gap-2">
                              {zonePlayers.map((item) => renderPitchCard(item.associadoId, item.zona))}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Zona do Goleiro (1 vaga) */}
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnZone(e, 'GOL')}
                      onClick={() => handleZoneTap('GOL')}
                      className={`relative z-10 rounded-xl p-2.5 border-2 transition-all cursor-pointer min-h-[82px] ${
                        activeZone === 'GOL'
                          ? 'bg-[#071716]/85 border-amber-400 ring-2 ring-amber-400/35'
                          : 'bg-[#071716]/55 border-dashed border-amber-400/55 hover:border-amber-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300">
                          Goleiro (GOL · 1 vaga)
                        </span>
                        <span className="text-[10px] font-mono text-amber-200">
                          {goleiroId ? '1/1' : '0/1'}
                        </span>
                      </div>

                      {goleiroId ? (
                        <div className="flex justify-center">
                          {renderPitchCard(goleiroId, 'GOL')}
                        </div>
                      ) : (
                        <p className="text-[11px] text-amber-100/80 text-center py-2">
                          Toque aqui ou arraste o Goleiro da bancada
                        </p>
                      )}
                    </div>
                  </div>

                  {submitError && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-500 font-semibold">
                      <span>{submitError}</span>
                      <button
                        type="button"
                        onClick={() => void handleRetryFailedVote()}
                        disabled={isSubmittingVote}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-red-500 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        Tentar de novo
                      </button>
                    </div>
                  )}
                  {submitMessage && (
                    <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-semibold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{submitMessage}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setGoleiroId(null);
                        setLinhaEscalacao([]);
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
                      disabled={!statusPrazo.aberta || !isBallotComplete || isSubmittingVote}
                      onClick={handleOpenConfirmModal}
                      className="min-h-[48px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] text-xs font-extrabold cursor-pointer"
                    >
                      {isSubmittingVote ? 'Enviando...' : 'Enviar Voto'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Bancada dos 5 Times */}
              <div className="xl:col-span-6 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>Jogadores da Rodada (5 Times)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Zona ativa para toque rápido: <strong>{activeZone}</strong> (ou arraste direto para Ataque, Meio, Defesa ou Goleiro).
                  </p>
                </div>

                {/* Filtros por time */}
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[540px] overflow-y-auto pr-1">
                  {filteredBenchPlayers.map((p) => {
                    const team = p.timeId ? teamMap.get(p.timeId) : undefined;
                    const isGol = goleiroId === p.id;
                    const linhaItem = linhaEscalacao.find((item) => item.associadoId === p.id);
                    const isCraque = melhorJogadorId === p.id;
                    const isCap = Boolean(p.ehCapitao || captainIdSet.has(p.id));
                    const isSelectedBench = selectedBenchPlayerId === p.id;

                    return (
                      <div
                        key={p.id}
                        draggable={statusPrazo.aberta}
                        onDragStart={(e) => handleDragStart(e, p.id)}
                        onClick={() => handleBenchPlayerTap(p.id)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-grab active:cursor-grabbing ${
                          isSelectedBench
                            ? 'bg-[#A3E635]/20 border-[#A3E635]'
                            : isGol || linhaItem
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
                              {isCap ? ' (C)' : ''}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {team?.nomeTime || 'Clube'} · {p.ehGoleiro ? 'Goleiro' : 'Linha'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isCraque && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold">
                              ★
                            </span>
                          )}
                          {isGol && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[9px] font-bold">
                              GOL
                            </span>
                          )}
                          {linhaItem && (
                            <span className="px-1.5 py-0.5 rounded bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[9px] font-bold">
                              {linhaItem.zona}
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

          {/* Aviso de privacidade durante votação aberta para quem não é Yuri */}
          {!isYuri && statusPrazo.aberta && (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <EyeOff className="w-5 h-5 text-slate-400 shrink-0" />
              <span>
                Os votos individuais são sigilosos durante a votação. O resultado final (Time Ideal + Melhor Jogador) será exibido automaticamente após o encerramento do prazo.
              </span>
            </div>
          )}

          {/* PAINEL DO PRESIDENTE YURI: QUEM VOTA NESTA RODADA + APURAÇÃO */}
          {isYuri && !isStandalone && (() => {
            const totalVotersCount = automaticVoters.length + roundExtras.length;
            const automaticVotedCount = automaticVoters.filter((item) =>
              roundVotes.some(
                (v) =>
                  v.eleitorTipo !== 'convidado' &&
                  (v.eleitorId === item.eleitorId ||
                    v.capitaoAssociadoId === item.associado.id ||
                    (item.isPresidente &&
                      (v.eleitorId === `cap_${PRESIDENTE_ID}` ||
                        v.eleitorId === `pres_${PRESIDENTE_ID}`)))
              )
            ).length;
            const extrasVotedCount = roundExtras.filter((extra) =>
              roundVotes.some((v) => v.eleitorId === extra.id)
            ).length;
            const votedTotalCount = Math.max(automaticVotedCount + extrasVotedCount, roundVotes.length);
            const allCaptainsVoted =
              mandatoryCaptains.length > 0 && pendingCaptains.length === 0;
            const lastUpdateSecs =
              votosSelecaoSyncStatus?.lastUpdatedAtMs != null
                ? Math.max(
                    0,
                    Math.floor((nowMs - votosSelecaoSyncStatus.lastUpdatedAtMs) / 1000)
                  )
                : null;
            const syncedSet = new Set(syncedEleitorTokens);
            const roundExpectedTokens: string[] = [
              ...automaticVoters.map((item) =>
                getVoterToken(
                  item.isCapitao ? `cap_${item.associado.id}` : `pres_${item.associado.id}`
                )
              ),
              ...roundExtras.map((ex) => getVoterToken(ex.id, ex.token)),
            ].filter((tok) => tok.length >= 12);
            const syncedRoundCount = roundExpectedTokens.filter((tok) =>
              syncedSet.has(tok)
            ).length;
            const roundAllSynced =
              roundExpectedTokens.length > 0 && syncedRoundCount === roundExpectedTokens.length;
            const lastSyncTimeLabel = eleitoresSyncStatus?.sincronizadoEm
              ? new Date(eleitoresSyncStatus.sincronizadoEm).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : null;
            const roundAnulacoes = anulacoesVoto.filter((a) => a.rodada === activeRodada);

            return (
            <div className="bg-white dark:bg-[#0C2422] border-2 border-[#A3E635]/50 rounded-2xl p-4 sm:p-5 space-y-5">
              {/* Status de leitura em tempo real / Direção */}
              {!isFirebaseAdmin ? (
                <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        Entre como Direção para ver os votos
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Conecte sua conta Google de Direção (e-mail verificado) para ler a coleção <code>votos_selecao</code> em tempo real no Firestore.
                      </p>
                    </div>
                  </div>
                  {onConnectDirecao && (
                    <button
                      type="button"
                      disabled={connectingDirecao}
                      onClick={async () => {
                        setConnectingDirecao(true);
                        try {
                          await onConnectDirecao();
                        } finally {
                          setConnectingDirecao(false);
                        }
                      }}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold shrink-0 cursor-pointer"
                    >
                      {connectingDirecao ? 'Conectando...' : 'Conectar Google (Direção)'}
                    </button>
                  )}
                </div>
              ) : votosSelecaoSyncStatus?.status === 'permission_denied' ||
                votosSelecaoSyncStatus?.status === 'error' ? (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-red-500">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold">Erro ao carregar votos do Firestore</p>
                      <p>{votosSelecaoSyncStatus.errorMessage}</p>
                    </div>
                  </div>
                  {onRefreshVotos && (
                    <button
                      type="button"
                      disabled={isRefreshingVotes}
                      onClick={async () => {
                        setIsRefreshingVotes(true);
                        try {
                          await onRefreshVotos();
                        } finally {
                          setIsRefreshingVotes(false);
                        }
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingVotes ? 'animate-spin' : ''}`} />
                      <span>Tentar de novo</span>
                    </button>
                  )}
                </div>
              ) : null}

              {/* Barra Visível de Sincronização de Convites no Firestore + Diagnóstico */}
              {isFirebaseAdmin && (
                <div
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                    roundAllSynced && (!eleitoresSyncStatus || eleitoresSyncStatus.erros.length === 0)
                      ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                      : 'bg-amber-500/10 border-amber-500/40'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                      {roundAllSynced ? (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span>
                        Convites sincronizados: {syncedRoundCount} de {totalVotersCount}{' '}
                        {roundAllSynced ? '✔' : '⚠'}
                        {lastSyncTimeLabel ? ` (última sincronização às ${lastSyncTimeLabel})` : ''}
                      </span>
                    </p>
                    {eleitoresSyncStatus && eleitoresSyncStatus.erros.length > 0 && (
                      <p className="text-[11px] text-red-500 font-semibold">
                        Falha em {eleitoresSyncStatus.erros.length} convite(s):{' '}
                        {eleitoresSyncStatus.erros.map((e) => e.nome || e.token).join(', ')} —{' '}
                        {eleitoresSyncStatus.erros[0]?.motivo}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onSyncEleitoresAgora && (
                      <button
                        type="button"
                        disabled={isSyncingEleitores}
                        onClick={async () => {
                          setIsSyncingEleitores(true);
                          try {
                            await onSyncEleitoresAgora();
                          } finally {
                            setIsSyncingEleitores(false);
                          }
                        }}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingEleitores ? 'animate-spin' : ''}`} />
                        <span>
                          {isSyncingEleitores ? 'Sincronizando...' : 'Sincronizar convites agora'}
                        </span>
                      </button>
                    )}
                    {onOpenDiagnostico && (
                      <button
                        type="button"
                        onClick={onOpenDiagnostico}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-400/50 text-xs font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Activity className="w-3.5 h-3.5" />
                        <span>Diagnóstico da votação</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {!isFirebaseAdmin && onOpenDiagnostico && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onOpenDiagnostico}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-400/50 text-xs font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>Diagnóstico da votação</span>
                  </button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                      Exclusivo de Yuri Nogueira · Controle de Eleitores e Apuração
                    </span>
                    {isFirebaseAdmin && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#A3E635] animate-pulse" />
                        <span>
                          Ao vivo
                          {lastUpdateSecs !== null ? ` • atualizado há ${lastUpdateSecs}s` : ''}
                        </span>
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
                    Quem vota na {activeRodada}ª Rodada —{' '}
                    <span className="text-[#65A30D] dark:text-[#A3E635]">
                      {votedTotalCount} de {totalVotersCount} já votaram
                    </span>
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onRefreshVotos && (
                    <button
                      type="button"
                      disabled={isRefreshingVotes}
                      onClick={async () => {
                        setIsRefreshingVotes(true);
                        try {
                          await onRefreshVotos();
                        } finally {
                          setIsRefreshingVotes(false);
                        }
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] ${
                          isRefreshingVotes ? 'animate-spin' : ''
                        }`}
                      />
                      <span>{isRefreshingVotes ? 'Atualizando...' : 'Atualizar votos'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowInviteModal(true)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Convidar eleitor (só melhor jogador)</span>
                  </button>

                  <label className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={yuriShowVoteDetails}
                      onChange={(e) =>
                        onToggleMostrarVotosIndividuais(activeRodada, e.target.checked)
                      }
                      className="rounded border-slate-300 text-[#A3E635]"
                    />
                    <span>Mostrar escolhas de cada voto</span>
                  </label>

                  {currentReveal?.revelada ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenSelecaoOficial?.(activeRodada)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ver em Time Ideal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onHideRevealRodada(activeRodada)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-500 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ocultar Publicação</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        !resultadoLivre.melhorJogadorId &&
                        (!resultadoLivre.goleiroId || resultadoLivre.linhaIds.length !== 6)
                      }
                      onClick={handlePublishReveal}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-40 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Publicar Resultado Agora</span>
                    </button>
                  )}
                </div>
              </div>

              {allCaptainsVoted && statusPrazo.aberta && (
                <div className="p-3.5 rounded-2xl bg-[#A3E635]/15 border border-[#A3E635]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                    <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                    <span>
                      Todos os capitães já votaram. Você já pode encerrar a votação.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSelecaoPrazo(activeRodada, { ...currentPrazo, encerrada: true })
                    }
                    className="min-h-[34px] px-3 py-1 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold shrink-0 cursor-pointer"
                  >
                    Encerrar votação agora
                  </button>
                </div>
              )}

              {/* 1. Eleitores Automáticos: Capitães dos Times -> Presidente (1 voto por pessoa) */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Eleitores Automáticos — Capitães dos Times &amp; Presidência ({automaticVoters.length})
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {automaticVoters.map((voterItem) => {
                    const { associado: cap, time, isCapitao, isPresidente, eleitorId } = voterItem;
                    const voto = roundVotes.find(
                      (v) =>
                        v.eleitorTipo !== 'convidado' &&
                        (v.eleitorId === eleitorId ||
                          v.capitaoAssociadoId === cap.id ||
                          (isPresidente &&
                            (v.eleitorId === `cap_${PRESIDENTE_ID}` ||
                              v.eleitorId === `pres_${PRESIDENTE_ID}`)))
                    );
                    const token = getVoterToken(
                      isCapitao ? `cap_${cap.id}` : `pres_${cap.id}`
                    );
                    const isInviteSynced = Boolean(token && syncedSet.has(token));
                    const voterUrl = isCapitao && token ? buildVoterLink(token) : '';
                    const key = `auto_${activeRodada}_${cap.id}`;

                    return (
                      <div
                        key={cap.id}
                        className={`p-3 rounded-xl border text-xs space-y-2 ${
                          voto
                            ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                            : 'bg-slate-50 dark:bg-[#071716]/60 border-slate-200 dark:border-emerald-900/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <strong className="text-slate-900 dark:text-white truncate">
                                {cap.apelido || cap.nome}
                                {isCapitao ? ' (C)' : ''}
                              </strong>
                              {isPresidente && (
                                <span className="px-1.5 py-0.5 rounded bg-[#A3E635]/25 text-[#65A30D] dark:text-[#A3E635] text-[9px] font-extrabold inline-flex items-center gap-0.5">
                                  <Crown className="w-2.5 h-2.5" />
                                  <span>Presidente • time + melhor jogador</span>
                                </span>
                              )}
                              {isCapitao && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[9px] font-bold">
                                  Capitão • time + melhor jogador
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                {isCapitao && time
                                  ? time.nomeTime
                                  : 'Eleitor automático · 1 voto'}
                              </p>
                              {isFirebaseAdmin && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    isInviteSynced
                                      ? 'bg-emerald-500/15 text-[#65A30D] dark:text-[#A3E635]'
                                      : 'bg-red-500/15 text-red-500'
                                  }`}
                                >
                                  {isInviteSynced
                                    ? 'Convite ativo ✔'
                                    : 'Convite NÃO sincronizado ✖'}
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`text-[10px] font-bold shrink-0 inline-flex items-center gap-1 ${
                              voto ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-amber-500'
                            }`}
                          >
                            {voto ? (
                              <span>✔ Votou · {formatDateTimePtBr(voto.enviadoEm)}</span>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                <span>Pendente</span>
                              </>
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {isPresidente &&
                            statusPrazo.aberta &&
                            !voto &&
                            isFirebaseAdmin &&
                            activeVoterToken.length >= 12 && (
                              <button
                                type="button"
                                onClick={openPresidentBallot}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Crown className="w-3 h-3" />
                                <span>Meu voto</span>
                              </button>
                            )}

                          {!isPresidente && voterUrl && (
                            <>
                              <button
                                type="button"
                                onClick={() => void copyLink(key, voterUrl)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[10px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedTokenKey === key ? (
                                  <Check className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedTokenKey === key ? 'Copiado!' : 'Copiar link'}</span>
                              </button>

                              <a
                                href={buildWhatsAppShareUrl(
                                  cap.apelido || cap.nome,
                                  cap.telefone,
                                  voterUrl,
                                  !voto,
                                  false
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>{voto ? 'Enviar pelo WhatsApp' : 'Lembrar pelo WhatsApp'}</span>
                              </a>
                            </>
                          )}

                          {voto && onAnnulVotoCapitao && isFirebaseAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnnulTarget({
                                  voto,
                                  token: token || voto.id,
                                  nome: cap.apelido || cap.nome,
                                });
                                setAnnulMotivo('');
                                setAnnulError('');
                              }}
                              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-500 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Anular voto</span>
                            </button>
                          )}
                        </div>

                        {yuriShowVoteDetails && voto && (
                          <div className="pt-1.5 border-t border-slate-200 dark:border-emerald-900/40 text-[10px] space-y-0.5 text-slate-700 dark:text-slate-300">
                            <p>
                              <strong>★ Melhor:</strong>{' '}
                              {associadoMap.get(voto.melhorJogadorId)?.apelido ||
                                associadoMap.get(voto.melhorJogadorId)?.nome ||
                                '-'}
                            </p>
                            {voto.goleiroId && (
                              <p>
                                <strong>GOL:</strong>{' '}
                                {associadoMap.get(voto.goleiroId)?.apelido ||
                                  associadoMap.get(voto.goleiroId)?.nome ||
                                  '-'}
                              </p>
                            )}
                            {Array.isArray(voto.linhaIds) && voto.linhaIds.length > 0 && (
                              <p>
                                <strong>Linha:</strong>{' '}
                                {voto.linhaIds
                                  .map((id) => associadoMap.get(id)?.apelido || associadoMap.get(id)?.nome)
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Eleitores extras convidados por Yuri (votam somente no Melhor Jogador) */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Convidados por Yuri — Voto Só no Melhor Jogador ({roundExtras.length})
                </p>

                {roundExtras.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhum convidado adicionado nesta rodada. Clique em &quot;Convidar eleitor (só melhor jogador)&quot; para liberar qualquer associado ou convidado externo por link.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {roundExtras.map((extra) => {
                      const voto = roundVotes.find((v) => v.eleitorId === extra.id);
                      const token = getVoterToken(extra.id, extra.token);
                      const isInviteSynced = Boolean(token && syncedSet.has(token));
                      const voterUrl = buildVoterLink(token);
                      const key = `extra_${extra.id}`;

                      return (
                        <div
                          key={extra.id}
                          className={`p-3 rounded-xl border text-xs space-y-2 ${
                            voto
                              ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                              : 'bg-slate-50 dark:bg-[#071716]/60 border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <strong className="text-slate-900 dark:text-white truncate">
                                  {extra.nome}
                                </strong>
                                <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[9px] font-bold">
                                  Convidado • só melhor jogador
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <p
                                  className={`text-[10px] font-bold inline-flex items-center gap-1 ${
                                    voto ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-amber-500'
                                  }`}
                                >
                                  {voto
                                    ? `✔ Votou · ${formatDateTimePtBr(voto.enviadoEm)}`
                                    : '⏳ Pendente'}
                                </p>
                                {isFirebaseAdmin && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                      isInviteSynced
                                        ? 'bg-emerald-500/15 text-[#65A30D] dark:text-[#A3E635]'
                                        : 'bg-red-500/15 text-red-500'
                                    }`}
                                  >
                                    {isInviteSynced
                                      ? 'Convite ativo ✔'
                                      : 'Convite NÃO sincronizado ✖'}
                                  </span>
                                )}
                              </div>
                            </div>

                            {statusPrazo.aberta && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (voto) {
                                    setPendingRemoveExtra(extra);
                                  } else {
                                    onRemoveEleitorExtra(extra.id, false);
                                  }
                                }}
                                title="Remover eleitor"
                                className="w-6 h-6 rounded-lg bg-red-500/15 text-red-500 text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {voterUrl && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void copyLink(key, voterUrl)}
                                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[10px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedTokenKey === key ? (
                                    <Check className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedTokenKey === key ? 'Copiado!' : 'Copiar link'}</span>
                                </button>

                                <a
                                  href={buildWhatsAppShareUrl(
                                    extra.nome,
                                    extra.telefone,
                                    voterUrl,
                                    !voto,
                                    true
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>{voto ? 'Enviar pelo WhatsApp' : 'Lembrar pelo WhatsApp'}</span>
                                </a>
                              </>
                            )}

                            {voto && onAnnulVotoCapitao && isFirebaseAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAnnulTarget({
                                    voto,
                                    token: token || voto.id,
                                    nome: extra.nome,
                                  });
                                  setAnnulMotivo('');
                                  setAnnulError('');
                                }}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-500 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Anular voto</span>
                              </button>
                            )}
                          </div>

                          {yuriShowVoteDetails && voto && (
                            <div className="pt-1.5 border-t border-slate-200 dark:border-emerald-900/40 text-[10px] space-y-0.5 text-slate-700 dark:text-slate-300">
                              <p>
                                <strong>★ Melhor:</strong>{' '}
                                {associadoMap.get(voto.melhorJogadorId)?.apelido ||
                                  associadoMap.get(voto.melhorJogadorId)?.nome ||
                                  '-'}
                              </p>
                              <p className="text-[9px] text-slate-500 dark:text-slate-400">
                                Voto exclusivo para Melhor Jogador
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Lista completa de TODOS os votos registrados na rodada (sem nenhum filtro) */}
              {roundVotes.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Todos os Votos Registrados na {activeRodada}ª Rodada ({roundVotes.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {roundVotes
                      .slice()
                      .sort((a, b) => Date.parse(b.enviadoEm || '') - Date.parse(a.enviadoEm || ''))
                      .map((v) => {
                        const melhor = v.melhorJogadorId
                          ? associadoMap.get(v.melhorJogadorId)
                          : undefined;
                        const gol = v.goleiroId ? associadoMap.get(v.goleiroId) : undefined;
                        const isGuest = v.eleitorTipo === 'convidado';
                        const nomeEleitor =
                          v.eleitorNome ||
                          associadoMap.get(v.capitaoAssociadoId)?.apelido ||
                          associadoMap.get(v.capitaoAssociadoId)?.nome ||
                          'Eleitor';
                        const badgeTipo =
                          v.eleitorTipo === 'presidente'
                            ? 'Presidente'
                            : isGuest
                            ? 'Convidado'
                            : 'Capitão';

                        return (
                          <div
                            key={v.id}
                            className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <strong className="text-slate-900 dark:text-white truncate">
                                  {nomeEleitor}
                                </strong>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    v.eleitorTipo === 'presidente'
                                      ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                                      : isGuest
                                      ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                                      : 'bg-amber-400/20 text-amber-600 dark:text-amber-300'
                                  }`}
                                >
                                  {badgeTipo}
                                </span>
                              </div>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                                {formatDateTimePtBr(v.enviadoEm)}
                              </span>
                            </div>

                            <div className="text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5">
                              <p>
                                <strong className="text-amber-500">★ Melhor Jogador:</strong>{' '}
                                {melhor?.apelido || melhor?.nome || '-'}
                              </p>
                              {!isGuest && gol && (
                                <p>
                                  <strong className="text-[#65A30D] dark:text-[#A3E635]">GOL:</strong>{' '}
                                  {gol.apelido || gol.nome}
                                </p>
                              )}
                              {!isGuest && Array.isArray(v.linhaIds) && v.linhaIds.length > 0 && (
                                <p>
                                  <strong className="text-sky-500">Linha:</strong>{' '}
                                  {v.linhaIds
                                    .map((id) => associadoMap.get(id)?.apelido || associadoMap.get(id)?.nome)
                                    .filter(Boolean)
                                    .join(', ')}
                                </p>
                              )}
                            </div>

                            {onAnnulVotoCapitao && isFirebaseAdmin && (
                              <div className="pt-1 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAnnulTarget({
                                      voto: v,
                                      token: v.id,
                                      nome: nomeEleitor,
                                    });
                                    setAnnulMotivo('');
                                    setAnnulError('');
                                  }}
                                  className="min-h-[28px] px-2.5 py-0.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-500 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>Anular voto</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {roundAnulacoes.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2 text-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Registro de Votos Anulados — {activeRodada}ª Rodada ({roundAnulacoes.length})
                  </p>
                  <div className="space-y-1.5">
                    {roundAnulacoes.map((a) => (
                      <div
                        key={a.id}
                        className="px-3 py-2 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                      >
                        <div>
                          <strong className="text-slate-900 dark:text-white">
                            {a.eleitorNome}
                          </strong>{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            · Motivo: {a.motivo}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                          Por {a.anuladoPorNome} em {formatDateTimePtBr(a.anuladoEm)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Confirmação ao remover eleitor que já votou */}
              {pendingRemoveExtra && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    <strong>{pendingRemoveExtra.nome}</strong> já registrou voto nesta rodada. Deseja manter ou apagar o voto?
                  </p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveEleitorExtra(pendingRemoveExtra.id, false);
                        setPendingRemoveExtra(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                    >
                      Manter voto
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveEleitorExtra(pendingRemoveExtra.id, true);
                        setPendingRemoveExtra(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Apagar voto
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRemoveExtra(null)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#071716] text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {/* Rankings consolidados + Observação */}
              {roundVotes.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                    <h4 className="text-xs font-bold text-amber-500 uppercase tracking-wider">
                      Melhor Jogador (★)
                    </h4>
                    <div className="space-y-1.5">
                      {resultadoLivre.rankingMelhor.slice(0, 5).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa}{' '}
                            {item.associado.apelido || item.associado.nome}
                          </span>
                          <span className="font-mono font-bold text-amber-500">
                            {item.votos} ★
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
                      {resultadoLivre.rankingGoleiro.slice(0, 4).map((item, i) => (
                        <button
                          key={item.associado.id}
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}º #{item.associado.numeroCamisa}{' '}
                            {item.associado.apelido || item.associado.nome}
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
                      Top 6 Linha (Formação Livre)
                    </h4>
                    <div className="space-y-1.5">
                      {resultadoLivre.rankingLinha.slice(0, 7).map((item, i) => (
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
                            {i + 1}º #{item.associado.numeroCamisa}{' '}
                            {item.associado.apelido || item.associado.nome} ({item.zonaPreferida})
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
                  Observação opcional para a publicação do resultado
                </label>
                <input
                  type="text"
                  value={revealObsDraft}
                  onChange={(e) => setRevealObsDraft(e.target.value)}
                  placeholder="Ex.: Seleção oficial da rodada eleita com formação livre."
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            );
          })()}
        </div>
      )}

      {/* Modal de Confirmação Definitiva de Voto (Capitão / Presidente / Convidado) */}
      {confirmModalOpen && pendingVotePayload && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-500 text-[10px] font-extrabold">
                Confirmação Definitiva
              </span>
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Seu voto é definitivo e não poderá ser mudado. Confirmar?
              </h3>
            </div>

            {pendingVotePayload.isGuest ? (
              (() => {
                const chosen = associadoMap.get(pendingVotePayload.voto.melhorJogadorId);
                const chosenTeam = chosen?.timeId ? teamMap.get(chosen.timeId) : undefined;
                return (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 block">Melhor jogador:</span>
                    <strong className="text-sm text-slate-900 dark:text-white">
                      {chosen?.apelido || chosen?.nome || 'Selecionado'}
                      {chosenTeam ? ` (${chosenTeam.nomeTime})` : ''}
                    </strong>
                  </div>
                );
              })()
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs space-y-1.5">
                <p>
                  <strong className="text-amber-500">★ Melhor Jogador:</strong>{' '}
                  <span className="text-slate-900 dark:text-white font-semibold">
                    {associadoMap.get(pendingVotePayload.voto.melhorJogadorId)?.apelido ||
                      associadoMap.get(pendingVotePayload.voto.melhorJogadorId)?.nome ||
                      '-'}
                  </span>
                </p>
                <p>
                  <strong className="text-[#65A30D] dark:text-[#A3E635]">Goleiro:</strong>{' '}
                  <span className="text-slate-800 dark:text-slate-200">
                    {pendingVotePayload.voto.goleiroId
                      ? associadoMap.get(pendingVotePayload.voto.goleiroId)?.apelido ||
                        associadoMap.get(pendingVotePayload.voto.goleiroId)?.nome
                      : '-'}
                  </span>
                </p>
                <p>
                  <strong className="text-sky-500">6 de Linha:</strong>{' '}
                  <span className="text-slate-800 dark:text-slate-200">
                    {(pendingVotePayload.voto.linhaIds || [])
                      .map((id) => associadoMap.get(id)?.apelido || associadoMap.get(id)?.nome)
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={isSubmittingVote}
                onClick={() => setConfirmModalOpen(false)}
                className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Voltar e revisar
              </button>
              <button
                type="button"
                disabled={isSubmittingVote}
                onClick={() => void handleConfirmDefinitiveVote()}
                className="flex-1 min-h-[48px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                {isSubmittingVote ? 'Gravando no servidor...' : 'Confirmar voto'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Convidar Eleitor (Yuri) */}
      {showInviteModal && isYuri && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Convidar Eleitor — {activeRodada}ª Rodada
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Convidados (associados ou externos) votam <strong>somente no melhor jogador do dia</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 pt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setInviteTab('associado')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  inviteTab === 'associado'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                }`}
              >
                Associado do Clube ({associados.length})
              </button>
              <button
                type="button"
                onClick={() => setInviteTab('convidado')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  inviteTab === 'convidado'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                }`}
              >
                Convidado Externo
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {inviteTab === 'associado' ? (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={inviteSearch}
                      onChange={(e) => setInviteSearch(e.target.value)}
                      placeholder="Buscar qualquer associado (ativo, inativo ou pendente)..."
                      className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-2">
                    {inviteAssocCandidates.map((a) => {
                      const isCap = captainIdSet.has(a.id);
                      const isPres = a.id === PRESIDENTE_ID;
                      const alreadyExtra = roundExtras.some((e) => e.associadoId === a.id);
                      const team = a.timeId ? teamMap.get(a.timeId) : undefined;
                      return (
                        <div
                          key={a.id}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate">
                              {a.apelido || a.nome}
                              {a.nome !== a.apelido && a.apelido ? ` (${a.nome})` : ''}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              Status: {a.status} · {team?.nomeTime || 'Sem time no campeonato'}
                            </p>
                          </div>

                          {isPres ? (
                            <span className="px-2 py-1 rounded-lg bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-bold shrink-0">
                              {isCap ? 'Presidente / Capitão' : 'Já é Presidente'}
                            </span>
                          ) : isCap ? (
                            <span className="px-2 py-1 rounded-lg bg-amber-400/20 text-amber-500 text-[10px] font-bold shrink-0">
                              Já é Capitão
                            </span>
                          ) : alreadyExtra ? (
                            <span className="px-2 py-1 rounded-lg bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-bold shrink-0">
                              Já convidado
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onAddEleitorExtra({
                                  rodada: activeRodada,
                                  tipo: 'convidado',
                                  ehAssociado: true,
                                  associadoId: a.id,
                                  nome: a.apelido || a.nome,
                                  telefone: a.telefone || undefined,
                                });
                              }}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold shrink-0 cursor-pointer"
                            >
                              Convidar (só melhor)
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!guestName.trim()) return;
                    onAddEleitorExtra({
                      rodada: activeRodada,
                      tipo: 'convidado',
                      ehAssociado: false,
                      nome: guestName.trim(),
                      telefone: normalizarCelular(guestPhone) || undefined,
                    });
                    setGuestName('');
                    setGuestPhone('');
                    setShowInviteModal(false);
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Nome do Convidado Externo *
                    </label>
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Ex.: Árbitro João / Convidado"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Telefone / WhatsApp (opcional)
                    </label>
                    <input
                      type="tel"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="75999999999"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Convidados externos votam apenas por link individual nesta rodada e não são cadastrados na lista de associados do clube.
                  </p>
                  <button
                    type="submit"
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                  >
                    Gerar Link de Voto para Convidado
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Modal de Anulação de Voto (Presidente + Motivo obrigatório) */}
      {annulTarget && isYuri && (
        <div
          className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-red-500/40 rounded-t-3xl sm:rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <span className="px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-500 text-[10px] font-extrabold">
                Anular Voto no Servidor
              </span>
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Anular voto de {annulTarget.nome}?
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                O voto será removido definitivamente de <code>votos_selecao</code>, ficará registrado no histórico com o motivo informado e o eleitor voltará a poder votar pelo mesmo link.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Motivo da anulação *
              </label>
              <input
                type="text"
                value={annulMotivo}
                onChange={(e) => {
                  setAnnulMotivo(e.target.value);
                  setAnnulError('');
                }}
                placeholder="Ex.: Eleitor solicitou correção por escolha acidental"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
            </div>

            {annulError && (
              <p className="text-xs font-semibold text-red-500">{annulError}</p>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={isAnnullingVote}
                onClick={() => setAnnulTarget(null)}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isAnnullingVote || !onAnnulVotoCapitao}
                onClick={async () => {
                  if (annulMotivo.trim().length < 3) {
                    setAnnulError('Informe um motivo com pelo menos 3 caracteres.');
                    return;
                  }
                  if (!onAnnulVotoCapitao) return;
                  setIsAnnullingVote(true);
                  setAnnulError('');
                  try {
                    const res = await onAnnulVotoCapitao(
                      annulTarget.voto,
                      annulTarget.token,
                      annulMotivo.trim()
                    );
                    if (res.ok) {
                      setAnnulTarget(null);
                      setAnnulMotivo('');
                    } else {
                      setAnnulError(res.error || 'Falha ao anular o voto.');
                    }
                  } finally {
                    setIsAnnullingVote(false);
                  }
                }}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
              >
                {isAnnullingVote ? 'Anulando...' : 'Confirmar anulação'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
