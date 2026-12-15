import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import {
  Associado,
  GuestVoteInviteContext,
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
import { getTodayIsoLocal } from '../utils/financeiroHelpers';
import { isJogadorLinhaElegivel, sanitizeNotasCapitaoMap } from '../utils/notasJogadores';
import { ADMIN_NOME, getCapitaesObrigatoriosDosTimes } from '../utils/phoneAuth';
import { TeamEscudo } from './TeamEscudo';
import {
  calcularEstatisticasJogadores,
  calcularResultadoSelecaoLivre,
  getDiasDeVotacao,
  getJogadoresQueAtuaramNaRodada,
  RODADA_SELECAO_CAMPEONATO,
} from '../utils/tournamentEngine';
import {
  buildDirectVoteDocId,
  buildRodadaDocId,
  checkDirectVoteExistsOnServer,
  forceFetchVotosRodadaFromServer,
  getVotosRodadaCollectionPath,
  MoveVotoResult,
  SubmitVoteFirestoreResult,
  subscribeVotosRodadaRealtime,
} from '../services/firestoreSync';
import { SelecaoRodadaSvg } from './SelecaoRodadaSvg';
import { getStatusPrazoVotacao, VotacaoPrazoControls } from './VotacaoPrazoControls';

const PRESIDENTE_ID = 'assoc-of-01';
const GUEST_ID_STORAGE_KEY = 'baba_direct_guest_id_v1';
const GUEST_NAME_STORAGE_KEY = 'baba_direct_guest_name_v1';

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
  anulacoesVoto?: VotoAnulacaoRegistro[];
  times: TimeCampeonato[];
  jogos: Jogo[];
  associados: Associado[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  votosCapitaes: VotoCapitaoRodada[];
  revelacoesRodada: RevelacaoRodada[];
  selecaoPrazos: Record<number, VotacaoPrazoConfig>;
  mostrarVotosIndividuaisPorRodada: Record<number, boolean>;
  onSubmitVotoCapitao: (voto: VotoCapitaoRodada) => Promise<SubmitVoteFirestoreResult>;
  onRefreshVotos?: () => Promise<void>;
  onOpenDiagnostico?: () => void;
  onConnectDirecao?: () => Promise<void>;
  onUpdateSelecaoPrazo: (rodada: number, next: VotacaoPrazoConfig) => void;
  onAnnulVotoCapitao?: (
    voto: VotoCapitaoRodada,
    motivo: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onMoveVotosRodada?: (
    votos: VotoCapitaoRodada[],
    targetRodada: number
  ) => Promise<MoveVotoResult>;
  onToggleMostrarVotosIndividuais: (rodada: number, show: boolean) => void;
  onRevealRodada: (revelacao: RevelacaoRodada) => void;
  onHideRevealRodada: (rodada: number) => void;
  onSelectAssociado: (associado: Associado) => void;
  onOpenSelecaoOficial?: (rodada: number) => void;
  rodadaFixa?: number;
  guestInviteContext?: GuestVoteInviteContext | null;
}

export function getDiaSelectionKey(d: { rodadaRef: number; dataIso: string }): string {
  return d.dataIso ? `iso:${d.dataIso}:ref:${d.rodadaRef}` : `ref:${d.rodadaRef}`;
}

export function selectDefaultDiaDeVotacao<
  T extends { rodadaRef: number; dataIso: string; jogosDoDia: Jogo[] }
>(dias: T[], todayIso: string): T | null {
  if (dias.length === 0) return null;
  const exactToday = dias.find((d) => d.dataIso && d.dataIso === todayIso);
  if (exactToday) return exactToday;

  const playedDays = dias.filter((d) =>
    d.jogosDoDia.some((j) => j.status === 'finalizado' || j.status === 'em_andamento')
  );
  if (playedDays.length > 0) {
    return playedDays.reduce((latest, curr) => {
      if (curr.dataIso && latest.dataIso && curr.dataIso !== latest.dataIso) {
        return curr.dataIso > latest.dataIso ? curr : latest;
      }
      return curr.rodadaRef > latest.rodadaRef ? curr : latest;
    });
  }
  return dias[0];
}

export function isSelecaoCampeonatoAberta(
  selecaoPrazos: Record<number, VotacaoPrazoConfig> | undefined,
  nowMs = Date.now()
): boolean {
  const cfg = selecaoPrazos?.[RODADA_SELECAO_CAMPEONATO];
  if (!cfg) return false;
  return getStatusPrazoVotacao(cfg, nowMs).aberta;
}

type ZoneTarget = 'GOL' | 'ATA' | 'MEI' | 'ZAG';

const ZONES_LINHA: Array<{ id: ZonaCampo; label: string; shortLabel: string }> = [
  { id: 'ATA', label: 'Ataque', shortLabel: 'ATA' },
  { id: 'MEI', label: 'Meio-campo', shortLabel: 'MEI' },
  { id: 'ZAG', label: 'Defesa', shortLabel: 'ZAG' },
];

function getOrCreateGuestDeviceId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,40}$/.test(existing)) {
      return existing;
    }
    const created = `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(GUEST_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `g_${Date.now().toString(36)}`;
  }
}

function getSavedGuestName(): string {
  try {
    return localStorage.getItem(GUEST_NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function formatDateTimePt(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function VotacaoCapitaesTab({
  nivelAcesso,
  loggedAssociado,
  isYuri,
  isFirebaseAdmin = false,
  votosSelecaoSyncStatus,
  anulacoesVoto = [],
  times,
  jogos,
  associados,
  sumulas,
  eventos,
  votosCapitaes,
  revelacoesRodada,
  selecaoPrazos,
  mostrarVotosIndividuaisPorRodada,
  onSubmitVotoCapitao,
  onRefreshVotos,
  onOpenDiagnostico,
  onConnectDirecao,
  onUpdateSelecaoPrazo,
  onAnnulVotoCapitao,
  onMoveVotosRodada,
  onToggleMostrarVotosIndividuais,
  onRevealRodada,
  onHideRevealRodada,
  onSelectAssociado,
  onOpenSelecaoOficial,
  rodadaFixa,
  guestInviteContext = null,
}: VotacaoCapitaesTabProps) {
  const todayIso = useMemo(() => getTodayIsoLocal(), []);
  // Estrutura estrita em 3 Sábados (Dia 1, Dia 2 e Dia 3 com Final inclusa) — sem 4ª ou 5ª sessão extra
  const diasDeVotacao = useMemo(() => getDiasDeVotacao(jogos), [jogos]);

  const hasManualDiaSelectionRef = useRef(false);
  const [selectedDiaKey, setSelectedDiaKey] = useState<string>(() => {
    if (guestInviteContext?.rodada) {
      const match = diasDeVotacao.find((d) => d.rodadaRef === guestInviteContext.rodada);
      if (match) return getDiaSelectionKey(match);
    }
    const defDia = selectDefaultDiaDeVotacao(diasDeVotacao, todayIso);
    return defDia ? getDiaSelectionKey(defDia) : 'ref:1';
  });

  const appliedInviteTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof rodadaFixa === 'number') return;
    if (guestInviteContext?.token && guestInviteContext.rodada) {
      if (appliedInviteTokenRef.current !== guestInviteContext.token) {
        appliedInviteTokenRef.current = guestInviteContext.token;
        const match = diasDeVotacao.find((d) => d.rodadaRef === guestInviteContext.rodada);
        if (match) {
          hasManualDiaSelectionRef.current = true;
          setSelectedDiaKey(getDiaSelectionKey(match));
          return;
        }
      }
    }
    if (diasDeVotacao.length === 0) return;
    const stillExists = diasDeVotacao.some((d) => getDiaSelectionKey(d) === selectedDiaKey);
    if (!hasManualDiaSelectionRef.current || !stillExists) {
      const defDia = selectDefaultDiaDeVotacao(diasDeVotacao, todayIso);
      if (defDia) {
        const nextKey = getDiaSelectionKey(defDia);
        if (nextKey !== selectedDiaKey) {
          setSelectedDiaKey(nextKey);
        }
      }
    }
  }, [
    diasDeVotacao,
    selectedDiaKey,
    rodadaFixa,
    todayIso,
    guestInviteContext?.token,
    guestInviteContext?.rodada,
  ]);

  const isSelecaoCampeonato = rodadaFixa === RODADA_SELECAO_CAMPEONATO;
  const fixedRodada = typeof rodadaFixa === 'number' ? rodadaFixa : null;
  const activeDia = useMemo(() => {
    if (isSelecaoCampeonato) return null;
    if (fixedRodada !== null) {
      return diasDeVotacao.find((d) => d.rodadaRef === fixedRodada) ?? diasDeVotacao[0] ?? null;
    }
    return (
      diasDeVotacao.find((d) => getDiaSelectionKey(d) === selectedDiaKey) ??
      diasDeVotacao[0] ??
      null
    );
  }, [isSelecaoCampeonato, fixedRodada, diasDeVotacao, selectedDiaKey]);
  const activeRodada = fixedRodada !== null ? fixedRodada : activeDia?.rodadaRef ?? 1;
  const roundContextLabel = isSelecaoCampeonato
    ? 'Seleção do Campeonato'
    : activeDia?.tituloCompleto || `${activeRodada}ª Rodada`;
  const roundContextGenitive = isSelecaoCampeonato
    ? 'do Campeonato'
    : activeDia
    ? `da ${activeDia.tituloCompleto}`
    : `da ${activeRodada}ª Rodada`;
  const roundContextIn = isSelecaoCampeonato
    ? 'na Seleção do Campeonato'
    : activeDia
    ? `na ${activeDia.tituloCompleto}`
    : `na ${activeRodada}ª Rodada`;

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

  // Lista dos eleitores de Time Ideal + Melhor (5 Capitães + Presidente se não for capitão)
  const mandatoryVoters = useMemo(() => {
    const list: Array<{
      eleitorId: string;
      associado: Associado;
      time?: TimeCampeonato;
      isCapitao: boolean;
      isPresidente: boolean;
      roleLabel: string;
    }> = [];

    for (const item of mandatoryCaptains) {
      const isPres = item.associado.id === PRESIDENTE_ID;
      list.push({
        eleitorId: `cap_${item.associado.id}`,
        associado: item.associado,
        time: item.time,
        isCapitao: true,
        isPresidente: isPres,
        roleLabel: isPres
          ? `Capitão (${item.time.sigla || item.time.nomeTime}) + Presidente`
          : `Capitão · ${item.time.nomeTime}`,
      });
    }

    if (!isPresidentCaptain && presidentAssoc) {
      list.push({
        eleitorId: `pres_${PRESIDENTE_ID}`,
        associado: presidentAssoc,
        time: presidentAssoc.timeId ? teamMap.get(presidentAssoc.timeId) : undefined,
        isCapitao: false,
        isPresidente: true,
        roleLabel: 'Presidente do Baba',
      });
    }

    return list;
  }, [mandatoryCaptains, isPresidentCaptain, presidentAssoc, teamMap]);

  const hasValidInvite = Boolean(
    guestInviteContext &&
      guestInviteContext.token &&
      /^[a-zA-Z0-9_-]{3,80}$/.test(guestInviteContext.token)
  );

  // Modo de voto direto no app: Capitão/Presidente OU Convidado
  const [voterRoleMode, setVoterRoleMode] = useState<'capitao' | 'convidado'>(() =>
    hasValidInvite || nivelAcesso === 'visitante' ? 'convidado' : 'capitao'
  );
  const [selectedCaptainEleitorId, setSelectedCaptainEleitorId] = useState<string>(() => {
    if (loggedAssociado) {
      const found = mandatoryVoters.find((v) => v.associado.id === loggedAssociado.id);
      if (found) return found.eleitorId;
    }
    return mandatoryVoters[0]?.eleitorId || '';
  });

  useEffect(() => {
    if (
      mandatoryVoters.length > 0 &&
      !mandatoryVoters.some((v) => v.eleitorId === selectedCaptainEleitorId)
    ) {
      setSelectedCaptainEleitorId(mandatoryVoters[0].eleitorId);
    }
  }, [mandatoryVoters, selectedCaptainEleitorId]);

  // Identificação do Convidado persistida localmente no aparelho (ou via link de convite)
  const [guestDeviceId] = useState<string>(() => getOrCreateGuestDeviceId());
  const [guestName, setGuestName] = useState<string>(() => {
    if (hasValidInvite && guestInviteContext?.nome) {
      return guestInviteContext.nome;
    }
    const saved = getSavedGuestName();
    if (saved) return saved;
    if (loggedAssociado) return loggedAssociado.apelido || loggedAssociado.nome;
    return '';
  });

  useEffect(() => {
    if (hasValidInvite && guestInviteContext) {
      setVoterRoleMode('convidado');
      if (guestInviteContext.nome.trim()) {
        setGuestName(guestInviteContext.nome.trim());
      }
    }
  }, [hasValidInvite, guestInviteContext]);

  useEffect(() => {
    try {
      if (!hasValidInvite && guestName.trim()) {
        localStorage.setItem(GUEST_NAME_STORAGE_KEY, guestName.trim());
      }
    } catch {
      // ignore
    }
  }, [guestName, hasValidInvite]);

  // Yuri pode abrir sua própria cédula com o botão "Meu voto"
  const [showYuriBallot, setShowYuriBallot] = useState(false);

  // Estado dos prazos e revelação
  const round50Configured = Boolean(selecaoPrazos?.[RODADA_SELECAO_CAMPEONATO]);
  const prazoRodada: VotacaoPrazoConfig =
    isSelecaoCampeonato && !round50Configured
      ? { encerraEm: null, encerrada: true }
      : selecaoPrazos?.[activeRodada] || {
          encerraEm: null,
          encerrada: false,
        };
  const statusPrazo =
    isSelecaoCampeonato && !round50Configured
      ? {
          aberta: false,
          expirada: false,
          texto: 'Votação ainda não aberta pelo Presidente',
        }
      : getStatusPrazoVotacao(prazoRodada, nowMs);

  // Escuta direta em tempo real no Firestore para a rodada ativa: votacoes_rodada/{rodadaId}/votos
  const activeRodadaId = buildRodadaDocId(activeRodada);
  const activeRodadaPath = getVotosRodadaCollectionPath(activeRodada);
  const [directRoundVotesState, setDirectRoundVotesState] = useState<{
    rodada: number;
    votos: VotoCapitaoRodada[];
  }>({ rodada: activeRodada, votos: [] });
  const [directRoundSync, setDirectRoundSync] = useState<{
    status: 'loading' | 'live' | 'error';
    updatedAtMs: number | null;
    fromCache?: boolean;
    errorMessage?: string;
  }>({ status: 'loading', updatedAtMs: null });

  useEffect(() => {
    let cancelled = false;
    const targetRodada = activeRodada;
    setDirectRoundVotesState({ rodada: targetRodada, votos: [] });
    setDirectRoundSync({ status: 'loading', updatedAtMs: null });
    const unsub = subscribeVotosRodadaRealtime(targetRodada, {
      onVotes: (votos, meta) => {
        if (cancelled) return;
        setDirectRoundVotesState({ rodada: targetRodada, votos });
        setDirectRoundSync({
          status: 'live',
          updatedAtMs: meta.updatedAtMs,
          fromCache: meta.fromCache,
          errorMessage: undefined,
        });
      },
      onError: ({ message }) => {
        if (cancelled) return;
        setDirectRoundSync({
          status: 'error',
          updatedAtMs: null,
          errorMessage: message,
        });
      },
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeRodada]);

  const roundVotes = useMemo(() => {
    const map = new Map<string, VotoCapitaoRodada>();
    const matchesActiveDia = (r: number) =>
      activeRodada === 3
        ? r >= 3 && r < RODADA_SELECAO_CAMPEONATO
        : r === activeRodada;

    // Primeiro carrega eventuais votos legados (>3 e <50) no 3º dia, depois os do activeRodada têm precedência
    if (activeRodada === 3) {
      for (const v of votosCapitaes) {
        if (v.rodada > 3 && v.rodada < RODADA_SELECAO_CAMPEONATO) {
          map.set(v.eleitorId || v.capitaoAssociadoId || v.id, v);
        }
      }
    }
    for (const v of votosCapitaes) {
      if (v.rodada === activeRodada) {
        map.set(v.eleitorId || v.capitaoAssociadoId || v.id, v);
      }
    }
    if (directRoundVotesState.rodada === activeRodada) {
      for (const v of directRoundVotesState.votos) {
        if (matchesActiveDia(v.rodada)) {
          map.set(v.eleitorId || v.capitaoAssociadoId || v.id, v);
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      String(b.enviadoEm || '').localeCompare(String(a.enviadoEm || ''))
    );
  }, [votosCapitaes, directRoundVotesState, activeRodada]);
  const roundAnulacoes = useMemo(
    () =>
      anulacoesVoto.filter((a) =>
        activeRodada === 3
          ? a.rodada >= 3 && a.rodada < RODADA_SELECAO_CAMPEONATO
          : a.rodada === activeRodada
      ),
    [anulacoesVoto, activeRodada]
  );
  const revelacaoAtiva = useMemo(
    () =>
      revelacoesRodada.find((r) => r.rodada === activeRodada) ??
      (activeRodada === 3
        ? revelacoesRodada.find(
            (r) => r.rodada > 3 && r.rodada < RODADA_SELECAO_CAMPEONATO
          )
        : undefined) ??
      null,
    [revelacoesRodada, activeRodada]
  );

  // Jogadores disponíveis para votação no dia selecionado
  const roundPlayersInfo = useMemo(
    () =>
      getJogadoresQueAtuaramNaRodada({
        rodada: activeRodada,
        dataIsoFilter: activeDia?.dataIso || undefined,
        jogos,
        sumulas,
        eventos,
        associados,
        times,
      }),
    [activeRodada, activeDia?.dataIso, jogos, sumulas, eventos, associados, times]
  );

  // Eleitor ativo conforme a aba escolhida ("Sou Capitão" vs "Sou Convidado")
  const activeMandatoryVoter = useMemo(
    () => mandatoryVoters.find((v) => v.eleitorId === selectedCaptainEleitorId) ?? mandatoryVoters[0] ?? null,
    [mandatoryVoters, selectedCaptainEleitorId]
  );

  const guestEleitorId =
    hasValidInvite && guestInviteContext
      ? `conv_${guestInviteContext.token}`
      : `conv_${guestDeviceId}`;
  const activeEleitorId =
    voterRoleMode === 'capitao'
      ? activeMandatoryVoter?.eleitorId || ''
      : guestEleitorId;
  const activeDocId = activeEleitorId
    ? buildDirectVoteDocId(activeRodada, activeEleitorId)
    : '';

  // Verificação direta no servidor se este eleitor já votou nesta rodada
  const [serverExistingVotes, setServerExistingVotes] = useState<
    Record<string, VotoCapitaoRodada | null>
  >({});
  const [checkingServerVote, setCheckingServerVote] = useState(false);

  useEffect(() => {
    if (!activeDocId) return;
    let cancelled = false;
    setCheckingServerVote(true);
    void checkDirectVoteExistsOnServer(activeRodada, activeDocId)
      .then((found) => {
        if (!cancelled) {
          setServerExistingVotes((prev) => ({
            ...prev,
            [activeDocId]: found,
          }));
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingServerVote(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRodada, activeDocId]);

  const getVoteForMandatoryVoter = (voter: (typeof mandatoryVoters)[number]): VotoCapitaoRodada | null => {
    const docId = buildDirectVoteDocId(activeRodada, voter.eleitorId);
    const localFound =
      roundVotes.find(
        (v) =>
          v.id === docId ||
          v.eleitorId === voter.eleitorId ||
          (v.eleitorTipo !== 'convidado' && v.capitaoAssociadoId === voter.associado.id)
      ) ?? null;
    if (localFound) return localFound;
    return serverExistingVotes[docId] ?? null;
  };

  const existingVoteForActive: VotoCapitaoRodada | null = useMemo(() => {
    if (!activeEleitorId) return null;
    if (voterRoleMode === 'capitao' && activeMandatoryVoter) {
      return getVoteForMandatoryVoter(activeMandatoryVoter);
    }
    const localFound =
      roundVotes.find((v) => v.id === activeDocId || v.eleitorId === guestEleitorId) ?? null;
    return localFound || serverExistingVotes[activeDocId] || null;
  }, [
    activeEleitorId,
    activeDocId,
    voterRoleMode,
    activeMandatoryVoter,
    roundVotes,
    guestEleitorId,
    serverExistingVotes,
  ]);

  // Estado da cédula do Capitão (1 GOL + 6 Linha + ★ Melhor + Notas opcionais 0..5)
  const [goleiroId, setGoleiroId] = useState<string>('');
  const [linhaEscalacao, setLinhaEscalacao] = useState<LinhaEscalacaoItem[]>([]);
  const [melhorCapitaoId, setMelhorCapitaoId] = useState<string>('');
  const [activeZone, setActiveZone] = useState<ZoneTarget>('GOL');
  const [showAllPositions, setShowAllPositions] = useState(false);
  const [notasDraft, setNotasDraft] = useState<Record<string, number>>({});
  const [notasExpanded, setNotasExpanded] = useState(false);
  const [notasSearch, setNotasSearch] = useState('');
  const [notasTeamFilter, setNotasTeamFilter] = useState<string>('todos');

  // Estado da cédula do Convidado (★ Melhor Jogador)
  const [guestSelectedPlayerId, setGuestSelectedPlayerId] = useState<string>('');

  // Busca & Filtro de time
  const [playerSearch, setPlayerSearch] = useState('');
  const [teamFilterId, setTeamFilterId] = useState<string>('todos');

  // Confirmação definitiva & Feedback de envio
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{
    type: 'idle' | 'success' | 'pending_offline' | 'error';
    message: string;
    voto?: VotoCapitaoRodada;
  }>({ type: 'idle', message: '' });

  // Anulação & Convite WhatsApp (Yuri)
  const [annulTargetVote, setAnnulTargetVote] = useState<VotoCapitaoRodada | null>(null);
  const [annulMotivo, setAnnulMotivo] = useState('');
  const [annuling, setAnuling] = useState(false);
  const [annulError, setAnnulError] = useState('');
  const [refreshingVotes, setRefreshingVotes] = useState(false);
  const [showAnulacoesHistory, setShowAnulacoesHistory] = useState(false);
  const [inviteGuestName, setInviteGuestName] = useState('');
  const [generatedInvites, setGeneratedInvites] = useState<
    Array<{ id: string; nome: string; rodada: number; url: string; whatsappText: string }>
  >([]);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Mover votos da Seleção do Campeonato (Rodada 50) para outra rodada diária (Yuri)
  const [moveSelectedIds, setMoveSelectedIds] = useState<string[]>([]);
  const [moveTargetRodada, setMoveTargetRodada] = useState<number>(() => {
    const defDia = selectDefaultDiaDeVotacao(diasDeVotacao, todayIso);
    return defDia?.rodadaRef ?? diasDeVotacao[0]?.rodadaRef ?? 1;
  });
  const [movingVotes, setMovingVotes] = useState(false);
  const [moveFeedback, setMoveFeedback] = useState<{
    ok: boolean;
    message: string;
    skippedReasons?: string[];
  } | null>(null);

  useEffect(() => {
    if (
      diasDeVotacao.length > 0 &&
      !diasDeVotacao.some((d) => d.rodadaRef === moveTargetRodada)
    ) {
      const defDia = selectDefaultDiaDeVotacao(diasDeVotacao, todayIso);
      setMoveTargetRodada(defDia?.rodadaRef ?? diasDeVotacao[0].rodadaRef);
    }
  }, [diasDeVotacao, moveTargetRodada, todayIso]);

  // Limpa rascunho ao trocar de rodada ou eleitor
  useEffect(() => {
    setGoleiroId('');
    setLinhaEscalacao([]);
    setMelhorCapitaoId('');
    setGuestSelectedPlayerId('');
    setNotasDraft({});
    setNotasExpanded(false);
    setNotasSearch('');
    setNotasTeamFilter('todos');
    setActiveZone('GOL');
    setShowAllPositions(false);
    setConfirmModalOpen(false);
    setSubmitStatus({ type: 'idle', message: '' });
  }, [activeRodada, voterRoleMode, selectedCaptainEleitorId]);

  const handleSelectZone = (zone: ZoneTarget) => {
    setActiveZone(zone);
    setShowAllPositions(false);
  };

  const artilheiroCampeonato = useMemo(() => {
    if (!isSelecaoCampeonato) return null;
    const champGames = jogos.filter(
      (j) =>
        j.rodada < RODADA_SELECAO_CAMPEONATO &&
        j.status !== 'cancelado' &&
        j.status !== 'adiado'
    );
    const stats = calcularEstatisticasJogadores(associados, champGames, eventos, sumulas, []);
    const list = Object.values(stats)
      .filter((s) => s.gols > 0)
      .sort(
        (a, b) =>
          b.gols - a.gols ||
          b.assistencias - a.assistencias ||
          a.jogos - b.jogos ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
      );
    return list[0] ?? null;
  }, [isSelecaoCampeonato, associados, jogos, eventos, sumulas]);

  const filteredPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return roundPlayersInfo.jogadores.filter((p) => {
      if (teamFilterId !== 'todos' && p.timeId !== teamFilterId) return false;
      if (voterRoleMode === 'capitao' && !showAllPositions) {
        const isGol = Boolean(p.ehGoleiro || p.posicao === 'Goleiro');
        if (activeZone === 'GOL') {
          if (!isGol) return false;
        } else {
          if (isGol) return false;
          if (activeZone === 'ZAG') {
            if (p.posicao !== 'Zagueiro' && p.posicao !== 'Lateral' && p.posicao !== 'Linha') {
              return false;
            }
          } else if (activeZone === 'MEI') {
            if (p.posicao !== 'Meio-campo' && p.posicao !== 'Linha') {
              return false;
            }
          } else if (activeZone === 'ATA') {
            if (p.posicao !== 'Atacante' && p.posicao !== 'Linha') {
              return false;
            }
          }
        }
      }
      if (!q) return true;
      const nome = (p.nome || '').toLowerCase();
      const apelido = (p.apelido || '').toLowerCase();
      const camisa = String(p.numeroCamisa ?? '');
      return nome.includes(q) || apelido.includes(q) || camisa.includes(q);
    });
  }, [
    roundPlayersInfo.jogadores,
    playerSearch,
    teamFilterId,
    voterRoleMode,
    showAllPositions,
    activeZone,
  ]);

  const selectedLineIds = useMemo(
    () => new Set(linhaEscalacao.map((item) => item.associadoId)),
    [linhaEscalacao]
  );

  const chosenSevenIds = useMemo(() => {
    const ids = new Set<string>();
    if (goleiroId) ids.add(goleiroId);
    for (const l of linhaEscalacao) ids.add(l.associadoId);
    return ids;
  }, [goleiroId, linhaEscalacao]);

  // Se o melhor jogador marcado for removido do time ideal, desmarca automaticamente
  useEffect(() => {
    if (melhorCapitaoId && !chosenSevenIds.has(melhorCapitaoId)) {
      setMelhorCapitaoId('');
    }
  }, [melhorCapitaoId, chosenSevenIds]);

  const handleToggleCaptainPlayer = (player: Associado) => {
    // Se já está como GOL -> remove
    if (goleiroId === player.id) {
      setGoleiroId('');
      return;
    }
    // Se já está na linha -> remove
    if (selectedLineIds.has(player.id)) {
      setLinhaEscalacao((prev) => prev.filter((item) => item.associadoId !== player.id));
      return;
    }
    // Se zona ativa é GOL -> define goleiro e avança para ZAG
    if (activeZone === 'GOL') {
      setGoleiroId(player.id);
      setActiveZone('ZAG');
      setShowAllPositions(false);
      return;
    }
    if (linhaEscalacao.length >= 6) {
      return;
    }
    setLinhaEscalacao((prev) => [
      ...prev,
      { associadoId: player.id, zona: activeZone },
    ]);
  };

  const captainBallotReady =
    Boolean(activeMandatoryVoter) &&
    Boolean(goleiroId) &&
    linhaEscalacao.length === 6 &&
    Boolean(melhorCapitaoId) &&
    chosenSevenIds.has(melhorCapitaoId);

  const guestBallotReady =
    guestName.trim().length >= 2 && Boolean(guestSelectedPlayerId);

  const playersForNotas = useMemo(() => {
    const selfId = activeMandatoryVoter?.associado.id;
    return roundPlayersInfo.jogadores.filter(
      (p) => isJogadorLinhaElegivel(p) && p.id !== selfId
    );
  }, [roundPlayersInfo.jogadores, activeMandatoryVoter?.associado.id]);

  const filteredPlayersForNotas = useMemo(() => {
    const q = notasSearch.trim().toLowerCase();
    return playersForNotas.filter((p) => {
      if (notasTeamFilter !== 'todos' && p.timeId !== notasTeamFilter) return false;
      if (!q) return true;
      return (
        (p.nome || '').toLowerCase().includes(q) ||
        (p.apelido || '').toLowerCase().includes(q) ||
        String(p.numeroCamisa ?? '').includes(q)
      );
    });
  }, [playersForNotas, notasTeamFilter, notasSearch]);

  const sanitizedNotasToSubmit = useMemo(() => {
    if (voterRoleMode !== 'capitao' || isSelecaoCampeonato || !activeMandatoryVoter) {
      return {};
    }
    return sanitizeNotasCapitaoMap(notasDraft, {
      selfId: activeMandatoryVoter.associado.id,
      allowedPlayerIds: new Set(playersForNotas.map((p) => p.id)),
      maxKeys: 40,
    });
  }, [
    voterRoleMode,
    isSelecaoCampeonato,
    activeMandatoryVoter,
    notasDraft,
    playersForNotas,
  ]);

  const handleConfirmSubmit = async () => {
    if (submitting) return;

    let votoToSend: VotoCapitaoRodada;
    const nowIso = new Date().toISOString();

    if (voterRoleMode === 'capitao') {
      if (!activeMandatoryVoter || !captainBallotReady) return;
      const isPresOnly =
        activeMandatoryVoter.isPresidente && !activeMandatoryVoter.isCapitao;
      const hasNotas = Object.keys(sanitizedNotasToSubmit).length > 0;
      votoToSend = {
        id: activeDocId,
        rodada: activeRodada,
        capitaoAssociadoId: activeMandatoryVoter.associado.id,
        eleitorId: activeMandatoryVoter.eleitorId,
        eleitorNome:
          activeMandatoryVoter.associado.apelido || activeMandatoryVoter.associado.nome,
        eleitorTipo: isPresOnly ? 'presidente' : 'capitao',
        timeId: activeMandatoryVoter.time?.id || '',
        goleiroId,
        linhaIds: linhaEscalacao.map((l) => l.associadoId),
        linhaEscalacao,
        melhorJogadorId: melhorCapitaoId,
        ...(hasNotas ? { notas: sanitizedNotasToSubmit } : {}),
        enviadoEm: nowIso,
      };
    } else {
      if (!guestBallotReady) return;
      votoToSend = {
        id: activeDocId,
        rodada: activeRodada,
        capitaoAssociadoId: guestEleitorId,
        eleitorId: guestEleitorId,
        eleitorNome: guestName.trim(),
        eleitorTipo: 'convidado',
        timeId: '',
        melhorJogadorId: guestSelectedPlayerId,
        enviadoEm: nowIso,
      };
    }

    setSubmitting(true);
    setSubmitStatus({ type: 'idle', message: '' });

    try {
      const res = await onSubmitVotoCapitao(votoToSend);
      setConfirmModalOpen(false);

      if (res.ok && res.status === 'confirmed') {
        setServerExistingVotes((prev) => ({
          ...prev,
          [res.voto.id]: res.voto,
        }));
        setSubmitStatus({
          type: 'success',
          message: 'Voto registrado ✔',
          voto: res.voto,
        });
      } else if (!res.ok && res.status === 'already_voted') {
        if (res.existingVote) {
          setServerExistingVotes((prev) => ({
            ...prev,
            [res.existingVote!.id]: res.existingVote!,
          }));
        }
        setSubmitStatus({
          type: 'success',
          message: 'Você já votou ✔',
          voto: res.existingVote ?? undefined,
        });
      } else if (!res.ok && res.status === 'pending_offline') {
        setSubmitStatus({
          type: 'pending_offline',
          message: 'Aguardando envio… (sem conexão). Será enviado assim que a internet voltar.',
          voto: res.voto,
        });
        void res.waitForServerConfirm().then((confirmRes) => {
          if (confirmRes.confirmed) {
            setServerExistingVotes((prev) => ({
              ...prev,
              [res.voto.id]: res.voto,
            }));
            setSubmitStatus({
              type: 'success',
              message: 'Voto registrado ✔',
              voto: res.voto,
            });
          } else if (confirmRes.error) {
            setSubmitStatus({
              type: 'error',
              message: confirmRes.error,
            });
          }
        });
      } else {
        setSubmitStatus({
          type: 'error',
          message: res.message || 'Não foi possível registrar seu voto. Tente novamente.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Apuração consolidada do dia
  const resultadoApurado = useMemo(
    () =>
      calcularResultadoSelecaoLivre({
        rodada: activeRodada,
        dataIsoFilter: activeDia?.dataIso || undefined,
        votos: roundVotes,
        associados,
        jogos,
        eventos,
        sumulas,
      }),
    [activeRodada, activeDia?.dataIso, roundVotes, associados, jogos, eventos, sumulas]
  );

  const captainAndPresVotes = useMemo(
    () => roundVotes.filter((v) => v.eleitorTipo !== 'convidado'),
    [roundVotes]
  );
  const guestVotes = useMemo(
    () => roundVotes.filter((v) => v.eleitorTipo === 'convidado'),
    [roundVotes]
  );

  const handlePublishNow = () => {
    if (!isYuri) return;
    const rev: RevelacaoRodada = {
      rodada: activeRodada,
      revelada: true,
      reveladaEm: new Date().toISOString(),
      melhorJogadorId: resultadoApurado.melhorJogadorId,
      goleiroId: resultadoApurado.goleiroId,
      linhaIds: resultadoApurado.linhaIds,
      linhaEscalacao: resultadoApurado.linhaEscalacao,
      melhorJogadorVotos: resultadoApurado.melhorJogadorVotos,
      desempateMelhorPorYuri: resultadoApurado.desempateMelhorPorYuri,
      votosPorJogador: resultadoApurado.votosPorJogador,
    };
    onRevealRodada(rev);
  };

  const handleConfirmAnnul = async () => {
    if (!annulTargetVote || !onAnnulVotoCapitao || annuling) return;
    const cleanReason = annulMotivo.trim() || 'Anulado pela Presidência';
    setAnuling(true);
    setAnnulError('');
    try {
      const res = await onAnnulVotoCapitao(annulTargetVote, cleanReason);
      if (res.ok) {
        const deletedId = annulTargetVote.id;
        setServerExistingVotes((prev) => {
          const copy = { ...prev };
          delete copy[deletedId];
          return copy;
        });
        setAnnulTargetVote(null);
        setAnnulMotivo('');
      } else {
        setAnnulError(res.error || 'Falha ao anular voto.');
      }
    } finally {
      setAnuling(false);
    }
  };

  const handleManualRefreshRound = async () => {
    const targetRodada = activeRodada;
    setRefreshingVotes(true);
    try {
      const res = await forceFetchVotosRodadaFromServer(targetRodada);
      if (res.ok && res.votos) {
        setDirectRoundVotesState({ rodada: targetRodada, votos: res.votos });
        setDirectRoundSync({
          status: 'live',
          updatedAtMs: res.fetchedAtMs || Date.now(),
          fromCache: false,
          errorMessage: undefined,
        });
      } else if (!res.ok) {
        setDirectRoundSync({
          status: 'error',
          updatedAtMs: null,
          errorMessage: res.message || 'Não foi possível buscar os votos no Firestore.',
        });
      }
      if (onRefreshVotos) {
        await onRefreshVotos();
      }
    } finally {
      setRefreshingVotes(false);
    }
  };

  const handleGenerateGuestInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = inviteGuestName.trim();
    if (cleanName.length < 2) return;
    const token = `c${activeRodada}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/?conviteVoto=${encodeURIComponent(token)}&nome=${encodeURIComponent(
      cleanName
    )}&rodada=${activeRodada}`;
    const whatsappText = `Fala ${cleanName}! Você foi convidado(a) para votar no Melhor Jogador da ${roundContextLabel} do Baba da Chácara. Acesse seu link direto (1 voto único): ${url}`;
    const created = {
      id: token,
      nome: cleanName,
      rodada: activeRodada,
      url,
      whatsappText,
    };
    setGeneratedInvites((prev) => [created, ...prev].slice(0, 8));
    setInviteGuestName('');
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopiedInviteId(token);
      window.setTimeout(() => setCopiedInviteId((curr) => (curr === token ? null : curr)), 2800);
    } catch {
      // ignore clipboard fallback
    }
  };

  const handleCopyInvite = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInviteId(id);
      window.setTimeout(() => setCopiedInviteId((curr) => (curr === id ? null : curr)), 2600);
    } catch {
      // ignore
    }
  };

  const canSeeBallotSection =
    isSelecaoCampeonato && !round50Configured && !isYuri
      ? false
      : !isYuri || showYuriBallot;
  const mostrarVotosPublicos = Boolean(
    revelacaoAtiva?.revelada && mostrarVotosIndividuaisPorRodada[activeRodada]
  );

  const dailyContextBadge = activeDia
    ? `Melhor da Rodada · ${activeDia.ordinalLabel} (${activeDia.dataFormatada.slice(0, 5)})`
    : `Melhor da Rodada · ${activeRodada}ª Rodada`;

  const handleConfirmMoveVotes = async () => {
    if (!onMoveVotosRodada || movingVotes || moveSelectedIds.length === 0) return;
    const selected = roundVotes.filter((v) => moveSelectedIds.includes(v.id));
    if (selected.length === 0) return;
    setMovingVotes(true);
    setMoveFeedback(null);
    try {
      const res = await onMoveVotosRodada(selected, moveTargetRodada);
      if (!res.ok) {
        setMoveFeedback({
          ok: false,
          message: res.error || 'Falha ao mover votos selecionados.',
        });
        return;
      }
      const movedIds = new Set(selected.map((s) => s.id));
      setMoveSelectedIds((prev) => prev.filter((id) => !movedIds.has(id)));
      setServerExistingVotes((prev) => {
        const next = { ...prev };
        for (const v of selected) {
          delete next[v.id];
          const direct = buildDirectVoteDocId(
            v.rodada,
            v.eleitorId || v.capitaoAssociadoId
          );
          delete next[direct];
        }
        return next;
      });
      const targetDia = diasDeVotacao.find((d) => d.rodadaRef === moveTargetRodada);
      const targetLabel = targetDia?.tituloCompleto || `${moveTargetRodada}ª Rodada`;
      setMoveFeedback({
        ok: true,
        message: `${res.movedVotes.length} voto(s) movido(s) para ${targetLabel}.${
          res.skipped.length > 0 ? ` ${res.skipped.length} ignorado(s) por já existir voto no destino.` : ''
        }`,
        skippedReasons: res.skipped.map((s) => s.motivo),
      });
    } finally {
      setMovingVotes(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho simples + seletor de rodada */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Star className="w-5 h-5 text-amber-500 fill-amber-400 shrink-0" />
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                {isSelecaoCampeonato
                  ? 'Seleção do Campeonato'
                  : dailyContextBadge}
              </h2>
              {!isSelecaoCampeonato && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] text-[11px] font-extrabold">
                  Votação do dia
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              {isSelecaoCampeonato
                ? 'Eleição oficial da Seleção do Campeonato (1 GOL + 6 Linha) pelos Capitães/Presidência e Melhor Jogador do Campeonato por Capitães e Convidados.'
                : 'Votação separada por dia de jogos na tabela: Capitães montam o Time Ideal (1 GOL + 6 Linha) e escolhem o Melhor Jogador do dia; Convidados escolhem o Melhor Jogador do dia.'}
            </p>
          </div>

          {isYuri && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowYuriBallot((prev) => !prev)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border ${
                  showYuriBallot
                    ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-emerald-900/60'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                <span>{showYuriBallot ? 'Ocultar minha cédula' : 'Meu voto'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleManualRefreshRound()}
                disabled={refreshingVotes}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingVotes ? 'animate-spin' : ''}`} />
                <span>Atualizar votos</span>
              </button>

              {onOpenDiagnostico && (
                <button
                  type="button"
                  onClick={onOpenDiagnostico}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Diagnóstico</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Seletor agrupado por DIA de jogo (oculto no modo Seleção do Campeonato) */}
        {typeof rodadaFixa !== 'number' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {diasDeVotacao.map((dia) => {
                const diaKey = getDiaSelectionKey(dia);
                const activeKey = activeDia ? getDiaSelectionKey(activeDia) : selectedDiaKey;
                const active = diaKey === activeKey;
                return (
                  <button
                    key={diaKey}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      hasManualDiaSelectionRef.current = true;
                      setSelectedDiaKey(diaKey);
                    }}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-[#A3E635] text-[#071716]'
                        : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-emerald-900/60'
                    }`}
                  >
                    <span>{dia.tituloCompleto}</span>
                    {dia.jogosDoDia.length > 0 && (
                      <span className={`ml-1.5 text-[10px] font-mono ${active ? 'text-[#071716]/80' : 'text-slate-500 dark:text-slate-400'}`}>
                        ({dia.jogosDoDia.length} jogos)
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {activeDia && activeDia.jogosDoDia.length > 0 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Jogos deste dia ({activeDia.dataFormatada}):{' '}
                {activeDia.jogosDoDia
                  .map((j) => {
                    const m =
                      teamMap.get(j.timeMandanteId)?.sigla ||
                      teamMap.get(j.timeMandanteId)?.nomeTime ||
                      (j.fase === 'final' ? '1º Colocado' : `Time não encontrado (${j.timeMandanteId})`);
                    const v =
                      teamMap.get(j.timeVisitanteId)?.sigla ||
                      teamMap.get(j.timeVisitanteId)?.nomeTime ||
                      (j.fase === 'final' ? '2º Colocado' : `Time não encontrado (${j.timeVisitanteId})`);
                    return j.fase === 'final' ? `FINAL: ${m}×${v}` : `${m}×${v}`;
                  })
                  .join(' · ')}
              </p>
            )}
          </div>
        )}

        {/* Prazo da votação */}
        <VotacaoPrazoControls
          titulo={`Prazo · ${roundContextLabel}`}
          prazo={prazoRodada}
          canEdit={isYuri}
          canSeeVoteCount={isYuri}
          voteCount={roundVotes.length}
          onChangePrazo={(next) => onUpdateSelecaoPrazo(activeRodada, next)}
        />

        {isYuri && isSelecaoCampeonato && !round50Configured && (
          <div className="rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-700 dark:text-slate-200">
              <p className="font-extrabold text-slate-900 dark:text-white">
                Seleção do Campeonato fechada por padrão
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Para evitar votos acidentais antes da final, os eleitores não veem a cédula até você liberar.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSelecaoPrazo(RODADA_SELECAO_CAMPEONATO, {
                  encerraEm: null,
                  encerrada: false,
                })
              }
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Abrir votação da Seleção do Campeonato</span>
            </button>
          </div>
        )}
      </div>

      {/* Resultado oficial publicado (visível para todos quando revelado) */}
      {revelacaoAtiva?.revelada && (
        <div className="space-y-3">
          {isSelecaoCampeonato && artilheiroCampeonato && (
            <button
              type="button"
              onClick={() => onSelectAssociado(artilheiroCampeonato.associado)}
              className="w-full bg-white dark:bg-[#0C2422] border border-emerald-500/40 rounded-2xl p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-[#A3E635]">
                  Artilheiro do Campeonato
                </p>
                <p className="font-display text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {artilheiroCampeonato.associado.apelido || artilheiroCampeonato.associado.nome}
                </p>
              </div>
              <span className="px-3 py-1 rounded-xl bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] font-mono text-xs font-extrabold shrink-0">
                {artilheiroCampeonato.gols} gol(s) · {artilheiroCampeonato.assistencias} assist.
              </span>
            </button>
          )}

          <SelecaoRodadaSvg
            rodada={activeRodada}
            tituloOverride={
              isSelecaoCampeonato
                ? undefined
                : `Vencedores & Time Ideal — ${roundContextLabel}`
            }
            melhorLabelOverride={
              isSelecaoCampeonato
                ? undefined
                : `Melhor Jogador · ${roundContextLabel}`
            }
            jogadores={[]}
            revelacao={revelacaoAtiva}
            associados={associados}
            times={times}
            isYuri={isYuri}
            showDiretoriaDetails={nivelAcesso === 'direcao' || isYuri}
            onSelectAssociado={onSelectAssociado}
          />

          {mostrarVotosPublicos && roundVotes.length > 0 && (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Votos registrados {roundContextIn} ({roundVotes.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {roundVotes.map((v) => {
                  const best = associadoMap.get(v.melhorJogadorId);
                  return (
                    <div
                      key={v.id}
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {v.eleitorNome || 'Eleitor'}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          ({v.eleitorTipo === 'convidado' ? 'Convidado' : v.eleitorTipo === 'presidente' ? 'Presidente' : 'Capitão'})
                        </span>
                      </span>
                      <span className="font-bold text-amber-600 dark:text-amber-300 shrink-0">
                        ★ {best ? best.apelido || best.nome : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PAINEL DO PRESIDENTE (YURI) — VISÃO AO VIVO DOS VOTOS */}
      {isYuri && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-5">
          {/* Status de leitura em tempo real (votacoes_rodada/{rodadaId}/votos) */}
          {directRoundSync.status === 'error' ||
          votosSelecaoSyncStatus?.status === 'permission_denied' ||
          votosSelecaoSyncStatus?.status === 'error' ? (
            <div className="rounded-2xl border border-red-500/50 bg-red-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Erro ao carregar votos do Firestore ({activeRodadaPath})
                  </p>
                  <p className="text-xs text-red-600 dark:text-red-300 mt-0.5">
                    {directRoundSync.errorMessage ||
                      votosSelecaoSyncStatus?.errorMessage ||
                      'Falha de permissão ou rede ao ler os votos.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleManualRefreshRound()}
                  disabled={refreshingVotes}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#071716] border border-red-400/50 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                >
                  Tentar de novo
                </button>
                {onOpenDiagnostico && (
                  <button
                    type="button"
                    onClick={onOpenDiagnostico}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    Abrir Diagnóstico
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  Painel do Presidente ao vivo ({activeRodadaId}) · {roundVotes.length} voto(s) {roundContextIn} ({captainAndPresVotes.length} capitão/pres. · {guestVotes.length} convidado(s))
                </span>
              </div>
              <div className="flex items-center gap-2">
                {(directRoundSync.updatedAtMs || votosSelecaoSyncStatus?.lastUpdatedAtMs) && (
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Atualizado{' '}
                    {new Date(
                      directRoundSync.updatedAtMs || votosSelecaoSyncStatus!.lastUpdatedAtMs!
                    ).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* 1. Votos dos Capitães & Presidente */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Capitães dos Times & Presidente (Time Ideal + Melhor Jogador)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {mandatoryVoters.map((voter) => {
                const vote = getVoteForMandatoryVoter(voter);
                const melhor = vote ? associadoMap.get(vote.melhorJogadorId) : null;
                const gol = vote?.goleiroId ? associadoMap.get(vote.goleiroId) : null;
                const linhaNames = (vote?.linhaIds || [])
                  .map((id) => associadoMap.get(id))
                  .filter((a): a is Associado => Boolean(a))
                  .map((a) => a.apelido || a.nome);

                return (
                  <div
                    key={voter.eleitorId}
                    className={`rounded-xl border p-3 space-y-2 ${
                      vote
                        ? 'bg-emerald-500/5 border-emerald-500/35'
                        : 'bg-slate-50 dark:bg-[#071716]/70 border-slate-200 dark:border-emerald-900/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {voter.time ? (
                          <TeamEscudo team={voter.time} size="sm" />
                        ) : (
                          <span className="w-2.5 h-2.5 rounded-full bg-[#A3E635] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {voter.associado.apelido || voter.associado.nome}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {voter.roleLabel}
                          </p>
                        </div>
                      </div>

                      {vote ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded-lg bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                            Votou ✔
                          </span>
                          {onAnnulVotoCapitao && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnnulTargetVote(vote);
                                setAnnulMotivo('');
                                setAnnulError('');
                              }}
                              title="Anular este voto"
                              className="min-h-[32px] px-2 py-1 rounded-lg bg-red-500/10 text-red-600 dark:text-red-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Anular</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-200/80 dark:bg-[#112E2B] text-slate-600 dark:text-slate-300 text-[11px] font-semibold shrink-0">
                          Pendente
                        </span>
                      )}
                    </div>

                    {vote && (
                      <div className="pt-1.5 border-t border-slate-200/70 dark:border-emerald-900/40 text-[11px] space-y-1 text-slate-700 dark:text-slate-200">
                        <p>
                          <span className="font-bold text-amber-600 dark:text-amber-300">
                            ★ Melhor: {melhor ? melhor.apelido || melhor.nome : '—'}
                          </span>
                          {vote.enviadoEm && (
                            <span className="text-slate-400 ml-2 font-mono">
                              {formatDateTimePt(vote.enviadoEm)}
                            </span>
                          )}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300">
                          <strong className="text-slate-800 dark:text-slate-100">GOL:</strong>{' '}
                          {gol ? gol.apelido || gol.nome : '—'} ·{' '}
                          <strong className="text-slate-800 dark:text-slate-100">Linha:</strong>{' '}
                          {linhaNames.length > 0 ? linhaNames.join(', ') : '—'}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Votos de Convidados + Convite Rápido WhatsApp */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Votos de Convidados (Melhor Jogador · {guestVotes.length})
              </h3>
            </div>

            <form
              onSubmit={(e) => void handleGenerateGuestInvite(e)}
              className="rounded-xl border border-slate-200 dark:border-emerald-900/50 bg-slate-50 dark:bg-[#071716]/75 p-3 space-y-2.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Link2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <span>Gerar link de convite para Convidado ({roundContextLabel})</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={inviteGuestName}
                  onChange={(e) => setInviteGuestName(e.target.value)}
                  placeholder="Nome do convidado (ex.: Alan)"
                  className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={inviteGuestName.trim().length < 2}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Gerar e Copiar Convite WhatsApp</span>
                </button>
              </div>

              {generatedInvites.length > 0 && (
                <div className="space-y-2 pt-1">
                  {generatedInvites.map((inv) => {
                    const alreadyVoted = guestVotes.some(
                      (v) => v.eleitorId === `conv_${inv.id}`
                    );
                    const waUrl = `https://wa.me/?text=${encodeURIComponent(inv.whatsappText)}`;
                    return (
                      <div
                        key={inv.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 dark:text-white truncate">
                            {inv.nome} ·{' '}
                            {diasDeVotacao.find((d) => d.rodadaRef === inv.rodada)?.tituloCompleto ||
                              `${inv.rodada}ª Rodada`}{' '}
                            {alreadyVoted && (
                              <span className="ml-1 text-[10px] font-bold text-[#65A30D] dark:text-[#A3E635]">
                                (Já votou ✔)
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[260px] sm:max-w-[380px]">
                            {inv.url}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyInvite(inv.id, inv.whatsappText)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedInviteId === inv.id ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>
                              {copiedInviteId === inv.id ? 'Copiado!' : 'Copiar WhatsApp'}
                            </span>
                          </button>
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </form>

            {guestVotes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-xl p-3 border border-dashed border-slate-200 dark:border-emerald-900/50">
                Nenhum convidado votou ainda {roundContextIn}.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {guestVotes.map((v) => {
                  const melhor = associadoMap.get(v.melhorJogadorId);
                  return (
                    <div
                      key={v.id}
                      className="rounded-xl border border-slate-200 dark:border-emerald-900/50 bg-slate-50 dark:bg-[#071716]/75 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {v.eleitorNome || 'Convidado'}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-300 font-bold truncate">
                          ★ {melhor ? melhor.apelido || melhor.nome : '—'}
                          {v.enviadoEm ? (
                            <span className="font-normal font-mono text-slate-400 ml-1.5">
                              · {formatDateTimePt(v.enviadoEm)}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      {onAnnulVotoCapitao && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnnulTargetVote(v);
                            setAnnulMotivo('');
                            setAnnulError('');
                          }}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-500/10 text-red-600 dark:text-red-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Anular</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Apuração parcial + Publicação */}
          <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Apuração {roundContextGenitive}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ranking ao vivo com todos os votos recebidos.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onToggleMostrarVotosIndividuais(
                      activeRodada,
                      !mostrarVotosIndividuaisPorRodada[activeRodada]
                    )
                  }
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {mostrarVotosIndividuaisPorRodada[activeRodada] ? (
                    <Eye className="w-3.5 h-3.5 text-[#A3E635]" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {mostrarVotosIndividuaisPorRodada[activeRodada]
                      ? 'Votos individuais visíveis'
                      : 'Votos individuais ocultos'}
                  </span>
                </button>

                {revelacaoAtiva?.revelada ? (
                  <>
                    <button
                      type="button"
                      onClick={handlePublishNow}
                      disabled={roundVotes.length === 0}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Atualizar publicação</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onHideRevealRodada(activeRodada)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ocultar resultado</span>
                    </button>
                    {onOpenSelecaoOficial && (
                      <button
                        type="button"
                        onClick={() => onOpenSelecaoOficial(activeRodada)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ver Time Ideal</span>
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handlePublishNow}
                    disabled={roundVotes.length === 0}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Publicar Resultado Agora</span>
                  </button>
                )}
              </div>
            </div>

            {isSelecaoCampeonato && artilheiroCampeonato && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-emerald-700 dark:text-[#A3E635]">
                  Artilheiro do Campeonato (Automático)
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {artilheiroCampeonato.associado.apelido || artilheiroCampeonato.associado.nome} —{' '}
                  <strong className="font-mono text-emerald-700 dark:text-[#A3E635]">
                    {artilheiroCampeonato.gols} gol(s)
                  </strong>{' '}
                  · {artilheiroCampeonato.assistencias} assist.
                </span>
              </div>
            )}

            {roundVotes.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                      {isSelecaoCampeonato ? '★ Melhor Jogador do Campeonato' : '★ Top Melhor Jogador'}
                    </p>
                    {resultadoApurado.desempateMelhorPorYuri && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-[#A3E635] text-[10px] font-bold">
                        Desempate: voto do Yuri
                      </span>
                    )}
                  </div>
                  {resultadoApurado.rankingMelhor.slice(0, 5).map((item, idx) => (
                    <div key={item.associado.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {idx + 1}. {item.associado.apelido || item.associado.nome}
                      </span>
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-300 shrink-0">
                        {item.votos} voto(s)
                      </span>
                    </div>
                  ))}
                  {resultadoApurado.rankingMelhor.length === 0 && (
                    <p className="text-xs text-slate-500">Sem votos ainda.</p>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Goleiro mais votado
                  </p>
                  {resultadoApurado.rankingGoleiro.slice(0, 4).map((item, idx) => (
                    <div key={item.associado.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {idx + 1}. {item.associado.apelido || item.associado.nome}
                      </span>
                      <span className="font-mono font-bold text-[#65A30D] dark:text-[#A3E635] shrink-0">
                        {item.votos}v
                      </span>
                    </div>
                  ))}
                  {resultadoApurado.rankingGoleiro.length === 0 && (
                    <p className="text-xs text-slate-500">Aguardando voto de capitão.</p>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Top 6 Linha
                  </p>
                  {resultadoApurado.rankingLinha.slice(0, 6).map((item, idx) => (
                    <div key={item.associado.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {idx + 1}. {item.associado.apelido || item.associado.nome}
                      </span>
                      <span className="font-mono font-bold text-[#65A30D] dark:text-[#A3E635] shrink-0">
                        {item.votos}v
                      </span>
                    </div>
                  ))}
                  {resultadoApurado.rankingLinha.length === 0 && (
                    <p className="text-xs text-slate-500">Aguardando voto de capitão.</p>
                  )}
                </div>
              </div>
            )}

            {/* Prévia do campinho para Yuri antes mesmo de publicar */}
            {!revelacaoAtiva?.revelada &&
              (resultadoApurado.melhorJogadorId ||
                (resultadoApurado.goleiroId && resultadoApurado.linhaIds.length === 6)) && (
                <SelecaoRodadaSvg
                  rodada={activeRodada}
                  tituloOverride={
                    isSelecaoCampeonato
                      ? undefined
                      : `Vencedores & Time Ideal — ${roundContextLabel}`
                  }
                  melhorLabelOverride={
                    isSelecaoCampeonato
                      ? undefined
                      : `Melhor Jogador · ${roundContextLabel}`
                  }
                  jogadores={[]}
                  revelacao={{
                    rodada: activeRodada,
                    revelada: false,
                    reveladaEm: '',
                    melhorJogadorId: resultadoApurado.melhorJogadorId,
                    goleiroId: resultadoApurado.goleiroId,
                    linhaIds: resultadoApurado.linhaIds,
                    linhaEscalacao: resultadoApurado.linhaEscalacao,
                    melhorJogadorVotos: resultadoApurado.melhorJogadorVotos,
                    desempateMelhorPorYuri: resultadoApurado.desempateMelhorPorYuri,
                    votosPorJogador: resultadoApurado.votosPorJogador,
                  }}
                  associados={associados}
                  times={times}
                  isYuri={true}
                  showDiretoriaDetails={true}
                  onSelectAssociado={onSelectAssociado}
                />
              )}

            {/* Histórico de anulações (auditoria da Direção) */}
            {roundAnulacoes.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnulacoesHistory((p) => !p)}
                  className="text-xs font-bold text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  {showAnulacoesHistory
                    ? `Ocultar histórico de anulações (${roundAnulacoes.length})`
                    : `Ver histórico de anulações desta rodada (${roundAnulacoes.length})`}
                </button>
                {showAnulacoesHistory && (
                  <div className="mt-2 space-y-1.5">
                    {roundAnulacoes.map((a) => (
                      <div
                        key={a.id}
                        className="px-3 py-2 rounded-xl bg-red-500/5 border border-red-500/20 text-[11px] text-slate-600 dark:text-slate-300"
                      >
                        <strong className="text-slate-900 dark:text-white">{a.eleitorNome}</strong>{' '}
                        ({a.eleitorTipo}) anulado por {a.anuladoPorNome} em{' '}
                        {formatDateTimePt(a.anuladoEm)} — Motivo: {a.motivo}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Ferramenta da Presidência: Mover votos da Seleção do Campeonato (Rodada 50) para a rodada correta */}
          {isSelecaoCampeonato && onMoveVotosRodada && (
            <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-violet-500 shrink-0" />
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                      Mover votos para outra rodada
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Transfere votos gravados por engano na Seleção do Campeonato (Rodada 50) para o dia correto sem sobrescrever votos já existentes.
                    </p>
                  </div>
                </div>
                {roundVotes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setMoveSelectedIds((prev) =>
                        prev.length === roundVotes.length ? [] : roundVotes.map((v) => v.id)
                      )
                    }
                    className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {moveSelectedIds.length === roundVotes.length
                      ? 'Desmarcar todos'
                      : `Selecionar todos (${roundVotes.length})`}
                  </button>
                )}
              </div>

              {roundVotes.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-xl p-3 border border-dashed border-slate-200 dark:border-emerald-900/50">
                  Nenhum voto registrado na Rodada 50 para mover.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {roundVotes.map((v) => {
                      const checked = moveSelectedIds.includes(v.id);
                      const melhor = associadoMap.get(v.melhorJogadorId);
                      const hasTargetCollision = votosCapitaes.some(
                        (other) =>
                          other.rodada === moveTargetRodada &&
                          (other.eleitorId === v.eleitorId ||
                            (v.eleitorTipo !== 'convidado' &&
                              other.eleitorTipo !== 'convidado' &&
                              other.capitaoAssociadoId === v.capitaoAssociadoId))
                      );
                      return (
                        <label
                          key={`move-${v.id}`}
                          className={`rounded-xl border p-2.5 flex items-start gap-2.5 cursor-pointer text-xs ${
                            checked
                              ? 'bg-violet-500/10 border-violet-500/60'
                              : 'bg-slate-50 dark:bg-[#071716]/70 border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setMoveSelectedIds((prev) =>
                                isChecked
                                  ? [...prev, v.id]
                                  : prev.filter((id) => id !== v.id)
                              );
                            }}
                            className="mt-0.5 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="font-extrabold text-slate-900 dark:text-white truncate">
                                {v.eleitorNome || 'Eleitor'}{' '}
                                <span className="font-normal text-slate-500 dark:text-slate-400">
                                  ({v.eleitorTipo === 'convidado' ? 'Convidado' : v.eleitorTipo === 'presidente' ? 'Presidente' : 'Capitão'})
                                </span>
                              </span>
                              {hasTargetCollision && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                                  Já votou na {moveTargetRodada}ª
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-amber-600 dark:text-amber-300 truncate">
                              ★ {melhor ? melhor.apelido || melhor.nome : '—'}
                              {v.enviadoEm ? (
                                <span className="text-slate-400 font-mono ml-1.5">
                                  · {formatDateTimePt(v.enviadoEm)}
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        Mover para:
                      </span>
                      <select
                        value={moveTargetRodada}
                        onChange={(e) => setMoveTargetRodada(Number(e.target.value))}
                        className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                      >
                        {diasDeVotacao.map((d) => (
                          <option key={d.rodadaRef} value={d.rodadaRef}>
                            {d.tituloCompleto} (Rodada {d.rodadaRef})
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={movingVotes || moveSelectedIds.length === 0}
                      onClick={() => void handleConfirmMoveVotes()}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>
                        {movingVotes
                          ? 'Movendo votos...'
                          : `Mover ${moveSelectedIds.length} voto(s)`}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {moveFeedback && (
                <div
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    moveFeedback.ok
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-500/10 border-red-500/40 text-red-700 dark:text-red-300'
                  }`}
                >
                  <p className="font-bold">{moveFeedback.message}</p>
                  {moveFeedback.skippedReasons && moveFeedback.skippedReasons.length > 0 && (
                    <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                      {moveFeedback.skippedReasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Aviso de Seleção do Campeonato ainda fechada para não-Yuri */}
      {isSelecaoCampeonato && !isYuri && !round50Configured && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-center space-y-1.5">
          <Lock className="w-6 h-6 text-amber-500 mx-auto" />
          <p className="text-sm font-extrabold text-slate-900 dark:text-white">
            A votação da Seleção do Campeonato ainda não foi aberta pelo Presidente
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Para votar no Melhor da Rodada do dia, acesse a aba &quot;Votação por Dia&quot;.
          </p>
        </div>
      )}

      {/* CÉDULA DIRETA NO APP (Capitão / Presidente OU Convidado) */}
      {canSeeBallotSection && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-5">
          {isSelecaoCampeonato && (
            <div className="rounded-xl border border-violet-500/50 bg-violet-600/15 px-3.5 py-2.5 flex items-center gap-2 text-xs font-extrabold text-violet-800 dark:text-violet-200">
              <AlertTriangle className="w-4 h-4 text-violet-500 shrink-0" />
              <span>SELEÇÃO DO CAMPEONATO · não vale para o Melhor da Rodada do dia</span>
            </div>
          )}

          {/* Escolha simples do perfil de voto */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200 dark:border-emerald-900/50">
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Registrar seu voto ·{' '}
                {isSelecaoCampeonato ? 'Seleção do Campeonato' : dailyContextBadge}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {hasValidInvite && guestInviteContext
                  ? `Convite direto para ${guestInviteContext.nome}: escolha o Melhor Jogador (1 voto único).`
                  : 'Escolha abaixo se você vota como Capitão ou como Convidado.'}
              </p>
            </div>

            {!hasValidInvite && (
              <div className="inline-grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 gap-1">
                <button
                  type="button"
                  onClick={() => setVoterRoleMode('capitao')}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    voterRoleMode === 'capitao'
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Sou Capitão</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoterRoleMode('convidado')}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    voterRoleMode === 'convidado'
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Sou Convidado</span>
                </button>
              </div>
            )}
          </div>

          {/* Seleção do Capitão / Presidente */}
          {voterRoleMode === 'capitao' && (
            <div className="space-y-2.5">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                1. Selecione seu nome (Capitão ou Presidente)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {mandatoryVoters.map((voter) => {
                  const selected = voter.eleitorId === activeMandatoryVoter?.eleitorId;
                  const alreadyVoted = Boolean(getVoteForMandatoryVoter(voter));
                  return (
                    <button
                      key={voter.eleitorId}
                      type="button"
                      onClick={() => setSelectedCaptainEleitorId(voter.eleitorId)}
                      className={`min-h-[52px] p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#A3E635]/15 border-[#A3E635] ring-1 ring-[#A3E635]/60'
                          : 'bg-slate-50 dark:bg-[#071716] border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {voter.time ? (
                          <TeamEscudo team={voter.time} size="sm" />
                        ) : (
                          <Crown className="w-4 h-4 text-[#A3E635] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {voter.associado.apelido || voter.associado.nome}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {voter.roleLabel}
                          </p>
                        </div>
                      </div>
                      {alreadyVoted && (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold shrink-0">
                          Votou ✔
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Identificação do Convidado */}
          {voterRoleMode === 'convidado' && (
            <div className="space-y-2">
              <label
                htmlFor="guest-voter-name"
                className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                {hasValidInvite
                  ? '1. Convidado identificado pelo convite'
                  : '1. Seu nome para registrar o voto'}
              </label>
              <input
                id="guest-voter-name"
                type="text"
                value={guestName}
                readOnly={hasValidInvite && Boolean(guestInviteContext?.nome.trim())}
                onChange={(e) => {
                  if (!hasValidInvite) setGuestName(e.target.value);
                }}
                placeholder="Digite seu nome ou apelido (ex.: João Silva)"
                className={`w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#A3E635]/60 ${
                  hasValidInvite
                    ? 'bg-[#A3E635]/10 border-[#A3E635]/50 cursor-default'
                    : 'bg-slate-50 dark:bg-[#071716]'
                }`}
              />
            </div>
          )}

          {/* Feedback de envio offline/sucesso/erro */}
          {submitStatus.type === 'pending_offline' && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs font-bold text-amber-700 dark:text-amber-300">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{submitStatus.message}</span>
            </div>
          )}

          {submitStatus.type === 'error' && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{submitStatus.message}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleConfirmSubmit()}
                disabled={submitting}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-600 text-white font-bold cursor-pointer"
              >
                Tentar de novo
              </button>
            </div>
          )}

          {/* Estado: Já votou ✔ */}
          {checkingServerVote && !existingVoteForActive ? (
            <div className="rounded-xl border border-slate-200 dark:border-emerald-900/50 bg-slate-50 dark:bg-[#071716] p-5 text-center text-xs text-slate-500 dark:text-slate-400">
              Verificando registro do seu voto...
            </div>
          ) : existingVoteForActive ? (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                <div>
                  <p className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    Você já votou ✔
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Voto definitivo registrado{' '}
                    {existingVoteForActive.enviadoEm
                      ? `em ${formatDateTimePt(existingVoteForActive.enviadoEm)}`
                      : ''}
                    .
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-emerald-500/20 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                <p>
                  <strong className="text-amber-600 dark:text-amber-300">★ Melhor Jogador:</strong>{' '}
                  {(() => {
                    const p = associadoMap.get(existingVoteForActive.melhorJogadorId);
                    return p ? p.apelido || p.nome : 'Registrado';
                  })()}
                </p>
                {existingVoteForActive.eleitorTipo !== 'convidado' &&
                  existingVoteForActive.goleiroId && (
                    <p>
                      <strong>Time Ideal:</strong> GOL{' '}
                      {associadoMap.get(existingVoteForActive.goleiroId)?.apelido ||
                        associadoMap.get(existingVoteForActive.goleiroId)?.nome ||
                        '—'}{' '}
                      · Linha:{' '}
                      {(existingVoteForActive.linhaIds || [])
                        .map((id) => associadoMap.get(id)?.apelido || associadoMap.get(id)?.nome || '')
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  )}
              </div>
            </div>
          ) : !statusPrazo.aberta ? (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-center space-y-1">
              <Clock className="w-6 h-6 text-amber-500 mx-auto" />
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                Votação encerrada para {isSelecaoCampeonato ? 'a Seleção do Campeonato' : `a ${roundContextLabel}`}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Aguarde a Presidência reabrir o prazo ou publicar o resultado.
              </p>
            </div>
          ) : (
            /* CÉDULA ABERTA PARA VOTAR */
            <div className="space-y-4">
              {voterRoleMode === 'capitao' ? (
                <>
                  {/* Resumo e escolha da zona no Time Ideal */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                          {isSelecaoCampeonato
                            ? '2. Monte a Seleção do Campeonato (1 GOL + 6 Linha)'
                            : '2. Monte o Time Ideal (1 GOL + 6 Linha)'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Escolha a posição abaixo e toque nos jogadores para montar o time em formação livre.
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] font-mono text-xs font-extrabold">
                        GOL {goleiroId ? '1/1' : '0/1'} · Linha {linhaEscalacao.length}/6
                      </span>
                    </div>

                    {/* Botões de posição ativa */}
                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSelectZone('GOL')}
                        className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer border ${
                          activeZone === 'GOL'
                            ? 'bg-amber-400 text-slate-950 border-amber-400'
                            : 'bg-white dark:bg-[#0C2422] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                        }`}
                      >
                        GOL {goleiroId ? '✔' : ''}
                      </button>
                      {ZONES_LINHA.map((z) => {
                        const count = linhaEscalacao.filter((l) => l.zona === z.id).length;
                        return (
                          <button
                            key={z.id}
                            type="button"
                            onClick={() => handleSelectZone(z.id)}
                            className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer border ${
                              activeZone === z.id
                                ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                                : 'bg-white dark:bg-[#0C2422] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                            }`}
                          >
                            {z.shortLabel} ({count})
                          </button>
                        );
                      })}
                    </div>

                    {/* Jogadores já colocados no time */}
                    {(goleiroId || linhaEscalacao.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {goleiroId && (() => {
                          const golP = associadoMap.get(goleiroId);
                          return (
                            <button
                              type="button"
                              onClick={() => setGoleiroId('')}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/50 text-xs font-bold text-slate-900 dark:text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>GOL: {golP?.apelido || golP?.nome}</span>
                              <X className="w-3 h-3" />
                            </button>
                          );
                        })()}
                        {linhaEscalacao.map((item) => {
                          const p = associadoMap.get(item.associadoId);
                          return (
                            <button
                              key={item.associadoId}
                              type="button"
                              onClick={() =>
                                setLinhaEscalacao((prev) =>
                                  prev.filter((l) => l.associadoId !== item.associadoId)
                                )
                              }
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#A3E635]/20 border border-[#A3E635]/50 text-xs font-bold text-slate-900 dark:text-[#A3E635] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>
                                {item.zona}: {p?.apelido || p?.nome}
                              </span>
                              <X className="w-3 h-3" />
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            setGoleiroId('');
                            setLinhaEscalacao([]);
                            setMelhorCapitaoId('');
                          }}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-[#112E2B] text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Limpar
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Escolha do Melhor Jogador entre os 7 */}
                  {chosenSevenIds.size > 0 && (
                    <div className="rounded-2xl bg-amber-500/10 border border-amber-400/40 p-3.5 space-y-2.5">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        3. Marque o ★ Melhor Jogador entre os 7 escolhidos
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {Array.from(chosenSevenIds).map((pid) => {
                          const p = associadoMap.get(pid);
                          if (!p) return null;
                          const isBest = melhorCapitaoId === pid;
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => setMelhorCapitaoId(pid)}
                              className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border ${
                                isBest
                                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                                  : 'bg-white dark:bg-[#071716] text-slate-800 dark:text-slate-100 border-amber-400/40'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${isBest ? 'fill-slate-950' : 'text-amber-500'}`} />
                              <span>{p.apelido || p.nome}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-500 shrink-0" />
                  <span>
                    {isSelecaoCampeonato
                      ? '2. Toque em 1 jogador abaixo para votar no Melhor Jogador do Campeonato.'
                      : `2. Toque em 1 jogador abaixo para votar no Melhor Jogador (${roundContextLabel}).`}
                  </span>
                </div>
              )}

              {/* Busca + Filtro por time */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="Buscar jogador pelo nome, apelido ou camisa..."
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                </div>
                <select
                  value={teamFilterId}
                  onChange={(e) => setTeamFilterId(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-800 dark:text-slate-100"
                >
                  <option value="todos">Todos os times</option>
                  {times.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nomeTime}
                    </option>
                  ))}
                </select>
              </div>

              {/* Indicação de filtro de posição ativo + botão Ver todos (Capitão/Presidente) */}
              {voterRoleMode === 'capitao' && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {showAllPositions
                      ? `Mostrando todos (${filteredPlayers.length})`
                      : activeZone === 'GOL'
                      ? `Mostrando: Goleiros (${filteredPlayers.length})`
                      : activeZone === 'ZAG'
                      ? `Mostrando: Defesa (${filteredPlayers.length})`
                      : activeZone === 'MEI'
                      ? `Mostrando: Meio-campo (${filteredPlayers.length})`
                      : `Mostrando: Atacantes (${filteredPlayers.length})`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAllPositions((prev) => !prev)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                      showAllPositions
                        ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                        : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                    }`}
                  >
                    {showAllPositions ? 'Filtrar por posição' : 'Ver todos'}
                  </button>
                </div>
              )}

              {/* Lista dos jogadores da rodada */}
              {filteredPlayers.length === 0 ? (
                <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                  {voterRoleMode === 'capitao' && !showAllPositions
                    ? 'Nenhum jogador desta posição atuou nesta rodada'
                    : 'Nenhum jogador encontrado para o filtro atual.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {filteredPlayers.map((player) => {
                    const team = player.timeId ? teamMap.get(player.timeId) : undefined;
                    const stat = roundPlayersInfo.roundStats[player.id];
                    const isGol = goleiroId === player.id;
                    const linhaItem = linhaEscalacao.find((l) => l.associadoId === player.id);
                    const isGuestPick = guestSelectedPlayerId === player.id;
                    const isSelected =
                      voterRoleMode === 'capitao' ? Boolean(isGol || linhaItem) : isGuestPick;
                    const isBest =
                      voterRoleMode === 'capitao'
                        ? melhorCapitaoId === player.id
                        : isGuestPick;
                    const lineFullDisabled =
                      voterRoleMode === 'capitao' &&
                      !isSelected &&
                      activeZone !== 'GOL' &&
                      linhaEscalacao.length >= 6;
                    const isSemPosicao =
                      voterRoleMode === 'capitao' &&
                      player.posicao === 'Linha' &&
                      !player.ehGoleiro;

                    return (
                      <button
                        key={player.id}
                        type="button"
                        disabled={lineFullDisabled}
                        onClick={() => {
                          if (voterRoleMode === 'capitao') {
                            handleToggleCaptainPlayer(player);
                          } else {
                            setGuestSelectedPlayerId(player.id);
                          }
                        }}
                        className={`min-h-[60px] p-3 rounded-xl border text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-[#A3E635]/15 border-[#A3E635] ring-1 ring-[#A3E635]/60'
                            : 'bg-slate-50 dark:bg-[#071716]/80 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {player.fotoDataUrl ? (
                            <img
                              src={player.fotoDataUrl}
                              alt=""
                              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-emerald-900/60"
                            />
                          ) : (
                            <div
                              className="w-10 h-10 rounded-xl flex items-center justify-center font-mono text-xs font-extrabold text-white shrink-0"
                              style={{ backgroundColor: team?.corPrimaria || '#112E2B' }}
                            >
                              {getInitials(player.apelido || player.nome)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                              #{String(player.numeroCamisa ?? 0).padStart(2, '0')}{' '}
                              {player.apelido || player.nome}
                              {isBest ? ' ★' : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate inline-flex items-center gap-1 max-w-full">
                              {team && <TeamEscudo team={team} size="2xs" />}
                              <span className="truncate">
                                {team?.nomeTime || 'Baba da Chácara'}
                                {stat && (stat.gols > 0 || stat.assistencias > 0)
                                  ? ` · ${stat.gols}G ${stat.assistencias}A`
                                  : ''}
                              </span>
                            </p>
                            {isSemPosicao && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-emerald-900/50 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                sem posição
                              </span>
                            )}
                          </div>
                        </div>

                        {isSelected && (
                          <span className="px-2 py-1 rounded-lg bg-[#A3E635] text-[#071716] font-mono text-[10px] font-extrabold shrink-0 inline-flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            <span>
                              {voterRoleMode === 'capitao'
                                ? isGol
                                  ? 'GOL'
                                  : linhaItem?.zona
                                : '★'}
                            </span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Etapa opcional (Capitão / Presidente): Notas dos jogadores (0 a 5) */}
              {voterRoleMode === 'capitao' && !isSelecaoCampeonato && playersForNotas.length > 0 && (
                <div className="rounded-2xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <SlidersHorizontal className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                        <p className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                          4. Notas dos jogadores (Opcional · 0 a 5)
                        </p>
                        <span className="px-2 py-0.5 rounded-lg bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] font-mono text-[10px] font-extrabold">
                          {Object.keys(sanitizedNotasToSubmit).length}/{playersForNotas.length} avaliado(s)
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Dê notas de 0 a 5 para os jogadores de linha que atuaram nesta rodada (exceto você). Visível apenas para a Direção. Pode pular sem preencher.
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {Object.keys(notasDraft).length > 0 && (
                        <button
                          type="button"
                          onClick={() => setNotasDraft({})}
                          className="min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Limpar notas
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotasExpanded((prev) => !prev)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-extrabold text-slate-800 dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>
                          {notasExpanded ? 'Recolher notas' : 'Avaliar jogadores (opcional)'}
                        </span>
                        {notasExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {notasExpanded && (
                    <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-emerald-900/50">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={notasSearch}
                            onChange={(e) => setNotasSearch(e.target.value)}
                            placeholder="Filtrar jogador para dar nota..."
                            className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
                          />
                        </div>
                        <select
                          aria-label="Filtrar time nas notas"
                          value={notasTeamFilter}
                          onChange={(e) => setNotasTeamFilter(e.target.value)}
                          className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-800 dark:text-slate-100"
                        >
                          <option value="todos">Todos os times</option>
                          {times.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nomeTime}
                            </option>
                          ))}
                        </select>
                      </div>

                      {filteredPlayersForNotas.length === 0 ? (
                        <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-3">
                          Nenhum jogador de linha encontrado para o filtro.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[420px] overflow-y-auto pr-0.5">
                          {filteredPlayersForNotas.map((player) => {
                            const team = player.timeId ? teamMap.get(player.timeId) : undefined;
                            const hasNota = Object.prototype.hasOwnProperty.call(
                              notasDraft,
                              player.id
                            );
                            const currentNota = hasNota ? notasDraft[player.id] : null;
                            return (
                              <div
                                key={`nota-${player.id}`}
                                className="rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 p-2.5 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                      #{String(player.numeroCamisa ?? 0).padStart(2, '0')}{' '}
                                      {player.apelido || player.nome}
                                    </p>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 truncate">
                                      {team && <TeamEscudo team={team} size="2xs" />}
                                      <span>{team?.nomeTime || 'Baba da Chácara'}</span>
                                    </p>
                                  </div>
                                  {hasNota && (
                                    <span className="px-2 py-0.5 rounded-lg bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] font-mono text-[11px] font-extrabold shrink-0">
                                      Nota {currentNota}
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-6 gap-1">
                                  {[0, 1, 2, 3, 4, 5].map((notaVal) => {
                                    const selected = currentNota === notaVal;
                                    return (
                                      <button
                                        key={notaVal}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() =>
                                          setNotasDraft((prev) => {
                                            const next = { ...prev };
                                            if (next[player.id] === notaVal) {
                                              delete next[player.id];
                                            } else {
                                              next[player.id] = notaVal;
                                            }
                                            return next;
                                          })
                                        }
                                        className={`min-h-[34px] rounded-lg font-mono text-xs font-extrabold border cursor-pointer transition-colors ${
                                          selected
                                            ? 'bg-[#A3E635] text-[#071716] border-[#65A30D]'
                                            : 'bg-slate-50 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60 hover:border-[#A3E635]/60'
                                        }`}
                                      >
                                        {notaVal}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Botão principal de envio */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {voterRoleMode === 'capitao'
                    ? captainBallotReady
                      ? 'Escalação completa e Melhor Jogador escolhido. Pronto para enviar!'
                      : 'Complete 1 GOL + 6 Linha e marque o ★ Melhor Jogador.'
                    : guestBallotReady
                    ? `Escolhido: ${
                        associadoMap.get(guestSelectedPlayerId)?.apelido ||
                        associadoMap.get(guestSelectedPlayerId)?.nome
                      }`
                    : 'Preencha seu nome e toque em 1 jogador para votar.'}
                </p>

                <button
                  type="button"
                  disabled={
                    submitting ||
                    (voterRoleMode === 'capitao' ? !captainBallotReady : !guestBallotReady)
                  }
                  onClick={() => setConfirmModalOpen(true)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {voterRoleMode === 'capitao'
                      ? 'Enviar voto'
                      : 'Votar no melhor jogador'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal de Confirmação Definitiva do Voto */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Confirmar voto definitivo
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Seu voto é definitivo e não poderá ser mudado depois de confirmado.
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-extrabold ${
                isSelecaoCampeonato
                  ? 'bg-violet-500/15 border-violet-500/50 text-violet-800 dark:text-violet-200'
                  : 'bg-[#A3E635]/15 border-[#A3E635]/60 text-slate-900 dark:text-[#A3E635]'
              }`}
            >
              Você está votando em:{' '}
              {isSelecaoCampeonato
                ? 'Seleção do Campeonato (não conta para o Melhor da Rodada do dia)'
                : dailyContextBadge}
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3.5 text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
              <p>
                <strong>Eleitor:</strong>{' '}
                {voterRoleMode === 'capitao'
                  ? activeMandatoryVoter?.associado.apelido ||
                    activeMandatoryVoter?.associado.nome ||
                    ADMIN_NOME
                  : guestName.trim()}
              </p>
              <p>
                <strong className="text-amber-600 dark:text-amber-300">★ Melhor Jogador:</strong>{' '}
                {(() => {
                  const id =
                    voterRoleMode === 'capitao' ? melhorCapitaoId : guestSelectedPlayerId;
                  const p = associadoMap.get(id);
                  return p ? p.apelido || p.nome : '—';
                })()}
              </p>
              {voterRoleMode === 'capitao' && (
                <>
                  <p>
                    <strong>Goleiro:</strong>{' '}
                    {associadoMap.get(goleiroId)?.apelido ||
                      associadoMap.get(goleiroId)?.nome ||
                      '—'}
                  </p>
                  <p>
                    <strong>Linha (6):</strong>{' '}
                    {linhaEscalacao
                      .map((l) => {
                        const p = associadoMap.get(l.associadoId);
                        return `${l.zona}: ${p?.apelido || p?.nome || '—'}`;
                      })
                      .join(' · ')}
                  </p>
                  {!isSelecaoCampeonato && (
                    <p>
                      <strong>Notas dos jogadores (0 a 5):</strong>{' '}
                      {Object.keys(sanitizedNotasToSubmit).length > 0
                        ? `${Object.keys(sanitizedNotasToSubmit).length} jogador(es) avaliado(s)`
                        : 'Pulado (opcional)'}
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Voltar e revisar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSubmit()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                <span>{submitting ? 'Enviando...' : 'Confirmar voto'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Anulação de Voto (Presidente) */}
      {annulTargetVote && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0C2422] border border-red-500/40 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Ban className="w-5 h-5 text-red-500 shrink-0" />
                <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Anular voto de {annulTargetVote.eleitorNome || 'eleitor'}
                </h4>
              </div>
              <button
                type="button"
                disabled={annuling}
                onClick={() => setAnnulTargetVote(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Ao anular, o voto é removido do Firestore e o eleitor poderá votar novamente nesta rodada.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Motivo da anulação
              </label>
              <input
                type="text"
                value={annulMotivo}
                onChange={(e) => setAnnulMotivo(e.target.value)}
                placeholder="Ex.: Erro de preenchimento a pedido do capitão"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
            </div>

            {annulError && (
              <p className="text-xs font-bold text-red-500">{annulError}</p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={annuling}
                onClick={() => setAnnulTargetVote(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={annuling}
                onClick={() => void handleConfirmAnnul()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {annuling ? 'Anulando...' : 'Confirmar anulação'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
