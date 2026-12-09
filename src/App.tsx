import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  Download,
  Home,
  Moon,
  MoreHorizontal,
  Shield,
  Star,
  Sun,
  Trophy,
  Unlock,
  UserRound,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AssociadosTab } from './components/AssociadosTab';
import { AssociadoPerfilModal } from './components/AssociadoPerfilModal';
import { AuthDirecaoModal } from './components/AuthDirecaoModal';
import { AccessSession, AuthGate } from './components/AuthGate';
import { CalendarioTab } from './components/CalendarioTab';
import { CampeonatoAtual } from './components/CampeonatoAtual';
import { CampeoesHistoria } from './components/CampeoesHistoria';
import { DiagnosticoFirebaseModal } from './components/DiagnosticoFirebaseModal';
import { FinanceiroTab } from './components/FinanceiroTab';
import { HubInicio } from './components/HubInicio';
import { ImportarCopaFacilModal } from './components/ImportarCopaFacilModal';
import { MaisMenuModal } from './components/MaisMenuModal';
import { MemorialSection } from './components/MemorialSection';
import { SqlSchemaModal } from './components/SqlSchemaModal';
import { SumulaModal } from './components/SumulaModal';
import {
  StandaloneVoterContext,
  VotacaoCapitaesTab,
  VotosSelecaoSyncStatus,
} from './components/VotacaoCapitaesTab';
import { getStatusPrazoVotacao } from './components/VotacaoPrazoControls';
import { gerarTabelaTurnoReturno, INITIAL_STATE } from './data/initialData';
import { auth, loginDirecaoGoogle, testFirestoreConnection } from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  annulVotoSelecaoByDirector,
  deleteEleitorAndVoteFromFirestore,
  fetchStandaloneVotingContextFromFirestore,
  flushOfflineQueue,
  forceFetchVotosSelecaoFromServer,
  generateStrongVoterToken,
  getAllVotacaoRounds,
  getOfflineQueueCount,
  mergeAssociadosContacts,
  migrateAndEnsureVotacaoPrivadaTokens,
  migrateLegacyVotesToFirestoreOnce,
  pushFinanceiroConfigToFirestore,
  pushFinanceiroMovimentoToFirestore,
  pushMemorialHomenagemToFirestore,
  pushMemorialToFirestore,
  pushParticipacaoToFirestore,
  pushPrivateFinanceToFirestore,
  pushPublicStateToFirestore,
  pushVotoCraqueToFirestore,
  saveVotacaoPrivadaTransaction,
  submitVotoSelecaoToFirestore,
  SubmitVoteFirestoreResult,
  subscribeRealtimeClubData,
  SyncEleitoresResult,
  syncVotacaoRodadasToFirestore,
  verifyIsFirebaseAdmin,
  VOTES_MIGRATION_SENTINEL_KEY,
} from './services/firestoreSync';
import {
  ADMIN_CELULAR,
  getCapitaesObrigatoriosDosTimes,
  isAssociadoAprovado,
  isDiretoriaId,
  isYuriDirecao,
  isYuriPrincipal,
  normalizarCelular,
} from './utils/phoneAuth';
import {
  Associado,
  CalendarioEvento,
  CalendarioPresencaRegistro,
  CampeaoHistorico,
  Campeonato,
  CampeonatoSubTab,
  ClubStoreState,
  ClubeSubTab,
  CompetenciaMensal,
  ConfiguracoesAssociacao,
  DisciplinaConfig,
  EleitorExtraRodada,
  FinanceiroConfig,
  FinanceiroMovimento,
  Jogo,
  JogoEvento,
  MemorialData,
  MemorialHomenagem,
  NivelAcesso,
  Pagamento,
  ParticipacaoMensal,
  RecopaEdicao,
  RespostaPresenca,
  RevelacaoRodada,
  SumulaJogo,
  SyncStatus,
  TabId,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoCapitaoRodada,
  VotoCraque,
} from './types/club';
import { getTodayIsoLocal, isFutureDateIso } from './utils/financeiroHelpers';
import {
  calcularClassificacaoComImportada,
  calcularDisciplina,
  calcularEstatisticasJogadores,
  calcularResultadoSelecaoLivre,
  getJogadoresQueAtuaramNaRodada,
  getRodadasCampeonato,
} from './utils/tournamentEngine';

const STORAGE_KEY_V2 = 'baba_chacara_store_v2';
const STORAGE_KEY_V1 = 'baba_chacara_store_v1';
const THEME_STORAGE_KEY = 'baba_chacara_theme';
const SESSION_STORAGE_KEY = 'baba_chacara_access_session_v2';
const BROADCAST_CHANNEL_NAME = 'baba_chacara_sync_v1';
const PRESIDENT_SEEN_VOTES_KEY = 'baba_president_seen_votes_v1';
const PRESIDENT_NOTIFS_KEY = 'baba_president_vote_notifs_v1';

interface VoteNotificationItem {
  id: string;
  rodada: number;
  message: string;
  timestampIso: string;
  read: boolean;
}

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'inicio', label: 'Início' },
  { id: 'campeonato', label: 'Campeonato' },
  { id: 'calendario', label: 'Calendário' },
  { id: 'pagamentos', label: 'Financeiro' },
  { id: 'clube', label: 'Clube' },
];

function hydrateStore(parsed: Partial<ClubStoreState> | null): ClubStoreState {
  if (!parsed || typeof parsed !== 'object') return INITIAL_STATE;

  // Garante os 6 integrantes oficiais da Diretoria / Súmula (Yuri, Quequeu, Matheus Araújo, Lismar, Marcos, Lucas Matos)
  let baseAssociados: Associado[] =
    Array.isArray(parsed.associados) && parsed.associados.length >= 45
      ? parsed.associados.map((a) => {
          const isDir = isDiretoriaId(a.id);
          const seedMatch = INITIAL_STATE.associados.find(
            (seed) => seed.id === a.id || seed.nome.toLowerCase() === a.nome.toLowerCase()
          );
          return {
            ...a,
            nome: a.id === 'assoc-of-23' ? 'Lismar' : a.nome,
            apelido: a.id === 'assoc-of-23' && a.apelido === 'Linsmar' ? 'Lismar' : a.apelido,
            telefone:
              a.id === 'assoc-of-01'
                ? normalizarCelular(a.telefone) || ADMIN_CELULAR
                : a.telefone || '',
            perfil: (isDir ? 'direcao' : 'associado') as Associado['perfil'],
            cargoDirecao: isDir
              ? seedMatch?.cargoDirecao || a.cargoDirecao || 'Diretoria / Súmula'
              : a.cargoDirecao === 'Goleiro / Direção'
              ? 'Goleiro'
              : a.cargoDirecao,
            status: isDir ? 'ativo' : a.status,
            statusClinico:
              a.id === 'assoc-of-29'
                ? 'afastado_machucado'
                : a.statusClinico || seedMatch?.statusClinico || 'ativo',
            aprovado: isDir
              ? true
              : typeof a.aprovado === 'boolean'
              ? a.aprovado
              : a.status === 'ativo',
            ehAssociadoOficial:
              typeof a.ehAssociadoOficial === 'boolean'
                ? a.ehAssociadoOficial
                : seedMatch?.ehAssociadoOficial ?? true,
            observacoes:
              a.id === 'assoc-of-23' || a.id === 'assoc-of-29'
                ? seedMatch?.observacoes || a.observacoes
                : a.observacoes,
          };
        })
      : INITIAL_STATE.associados;

  // Garante Lucas Matos (assoc-of-29) em stores migrados anteriores
  const lucasSeed = INITIAL_STATE.associados.find((a) => a.id === 'assoc-of-29');
  if (lucasSeed && !baseAssociados.some((a) => a.id === 'assoc-of-29')) {
    baseAssociados = [...baseAssociados, lucasSeed];
  }

  const hydratedTimes: TimeCampeonato[] =
    Array.isArray(parsed.times) && parsed.times.length > 0
      ? parsed.times
          .filter((t) => t.slotNumero >= 1 && t.slotNumero <= 5)
          .slice(0, 5)
          .map((t) => {
            const seedTeam = INITIAL_STATE.times.find((seed) => seed.id === t.id);
            return {
              ...t,
              sigla: t.sigla || seedTeam?.sigla,
              capitaoAssociadoId: t.capitaoAssociadoId || seedTeam?.capitaoAssociadoId,
            };
          })
      : INITIAL_STATE.times;

  const captainIds = new Set(
    hydratedTimes.map((t) => t.capitaoAssociadoId).filter((id): id is string => Boolean(id))
  );
  if (captainIds.size > 0) {
    baseAssociados = baseAssociados.map((a) => ({
      ...a,
      ehCapitao: captainIds.has(a.id),
    }));
  }

  const needsCampeoesMigration = (parsed.campeoesSchemaVersion ?? 0) < 2;
  let hydratedCampeoes: CampeaoHistorico[];
  if (!Array.isArray(parsed.campeoesHistoricos) || parsed.campeoesHistoricos.length === 0) {
    hydratedCampeoes = INITIAL_STATE.campeoesHistoricos;
  } else if (needsCampeoesMigration) {
    const existingMap = new Map(parsed.campeoesHistoricos.map((c) => [c.id, c]));
    hydratedCampeoes = INITIAL_STATE.campeoesHistoricos.map((seed) => {
      const old = existingMap.get(seed.id);
      if (!old) return seed;
      const oldIsLegacyPlaceholder =
        old.temaCampeonato?.includes('[Preencher') ||
        old.nomeTimeCampeao?.includes('[Preencher') ||
        (seed.id === 'hist-11' && old.temaCampeonato === 'Copa do Mundo 2026');
      return oldIsLegacyPlaceholder ? seed : { ...seed, ...old };
    });
    for (const old of parsed.campeoesHistoricos) {
      if (!hydratedCampeoes.some((c) => c.id === old.id)) {
        hydratedCampeoes.push(old);
      }
    }
  } else {
    hydratedCampeoes = parsed.campeoesHistoricos;
  }

  let hydratedRecopas: RecopaEdicao[] =
    Array.isArray(parsed.recopas) && parsed.recopas.length > 0
      ? parsed.recopas
      : INITIAL_STATE.recopas;
  if (needsCampeoesMigration) {
    hydratedRecopas = hydratedRecopas.map((r) => {
      if (r.id === 'recopa-2026' && r.tema1Semestre?.includes('Copa do Mundo')) {
        return INITIAL_STATE.recopas[0];
      }
      return r;
    });
  }

  return {
    ...INITIAL_STATE,
    ...parsed,
    configuracoes: {
      ...INITIAL_STATE.configuracoes,
      ...(parsed.configuracoes ?? {}),
      tesoureiroIds:
        Array.isArray(parsed.configuracoes?.tesoureiroIds) &&
        parsed.configuracoes.tesoureiroIds.length > 0
          ? parsed.configuracoes.tesoureiroIds
          : INITIAL_STATE.configuracoes.tesoureiroIds,
    },
    campeonatoAtual: {
      ...INITIAL_STATE.campeonatoAtual,
      ...(parsed.campeonatoAtual ?? {}),
    },
    times: hydratedTimes,
    elencoJogadores: Array.isArray(parsed.elencoJogadores)
      ? parsed.elencoJogadores
      : INITIAL_STATE.elencoJogadores,
    jogos:
      Array.isArray(parsed.jogos) && parsed.jogos.length > 0
        ? parsed.jogos
        : INITIAL_STATE.jogos,
    associados: baseAssociados,
    pagamentos: Array.isArray(parsed.pagamentos)
      ? parsed.pagamentos
      : INITIAL_STATE.pagamentos,
    competencias:
      Array.isArray(parsed.competencias) && parsed.competencias.length > 0
        ? parsed.competencias
        : INITIAL_STATE.competencias,
    participacoesMensais: Array.isArray(parsed.participacoesMensais)
      ? parsed.participacoesMensais
      : INITIAL_STATE.participacoesMensais,
    calendario:
      Array.isArray(parsed.calendario) && parsed.calendario.length > 0
        ? parsed.calendario
        : INITIAL_STATE.calendario,
    campeoesHistoricos: hydratedCampeoes,
    campeoesSchemaVersion: 2,
    gols: Array.isArray(parsed.gols) ? parsed.gols : [],
    escalacoes: Array.isArray(parsed.escalacoes) ? parsed.escalacoes : [],
    eventos: Array.isArray(parsed.eventos) ? parsed.eventos : [],
    sumulas: Array.isArray(parsed.sumulas) ? parsed.sumulas : [],
    presencas: Array.isArray(parsed.presencas) ? parsed.presencas : [],
    calendarioPresencas: Array.isArray(parsed.calendarioPresencas)
      ? parsed.calendarioPresencas
      : [],
    votosCraque: Array.isArray(parsed.votosCraque) ? parsed.votosCraque : [],
    votosCapitaes: Array.isArray(parsed.votosCapitaes)
      ? parsed.votosCapitaes.map((v) => {
          const rawTipo = v.eleitorTipo as string | undefined;
          const isGuest =
            rawTipo === 'convidado' ||
            rawTipo === 'associado' ||
            (!rawTipo && Boolean(v.eleitorId?.startsWith('extra-')));
          if (isGuest) {
            return {
              id: v.id,
              rodada: v.rodada,
              capitaoAssociadoId: v.capitaoAssociadoId,
              eleitorId: v.eleitorId,
              eleitorNome: v.eleitorNome,
              eleitorTipo: 'convidado' as const,
              timeId: v.timeId || '',
              melhorJogadorId: v.melhorJogadorId,
              enviadoEm: v.enviadoEm,
            };
          }
          return v;
        })
      : [],
    revelacoesRodada: Array.isArray(parsed.revelacoesRodada) ? parsed.revelacoesRodada : [],
    votacaoRodadasLiberadas: Array.isArray(parsed.votacaoRodadasLiberadas)
      ? parsed.votacaoRodadasLiberadas
      : [],
    eleitoresExtras: Array.isArray(parsed.eleitoresExtras)
      ? parsed.eleitoresExtras.map((e) => {
          const rawTipo = e.tipo as string;
          return {
            ...e,
            tipo: 'convidado' as const,
            ehAssociado: e.ehAssociado ?? (rawTipo === 'associado' || Boolean(e.associadoId)),
          };
        })
      : [],
    eleitoresTokens:
      parsed.eleitoresTokens && typeof parsed.eleitoresTokens === 'object'
        ? parsed.eleitoresTokens
        : {},
    anulacoesVoto: Array.isArray(parsed.anulacoesVoto) ? parsed.anulacoesVoto : [],
    selecaoPrazos:
      parsed.selecaoPrazos && typeof parsed.selecaoPrazos === 'object'
        ? parsed.selecaoPrazos
        : INITIAL_STATE.selecaoPrazos,
    presencaPrazos:
      parsed.presencaPrazos && typeof parsed.presencaPrazos === 'object'
        ? parsed.presencaPrazos
        : {},
    mostrarVotosIndividuaisPorRodada:
      parsed.mostrarVotosIndividuaisPorRodada &&
      typeof parsed.mostrarVotosIndividuaisPorRodada === 'object'
        ? parsed.mostrarVotosIndividuaisPorRodada
        : {},
    copaFacilMeta:
      parsed.copaFacilMeta && typeof parsed.copaFacilMeta === 'object'
        ? parsed.copaFacilMeta
        : INITIAL_STATE.copaFacilMeta,
    classificacaoImportada: Array.isArray(parsed.classificacaoImportada)
      ? parsed.classificacaoImportada
      : null,
    recopas: hydratedRecopas,
    disciplinaConfig: {
      ...INITIAL_STATE.disciplinaConfig,
      ...(parsed.disciplinaConfig ?? {}),
    },
    financeiroConfig:
      parsed.financeiroConfig && typeof parsed.financeiroConfig === 'object'
        ? {
            ...INITIAL_STATE.financeiroConfig,
            ...parsed.financeiroConfig,
            categoriasSaida:
              Array.isArray(parsed.financeiroConfig.categoriasSaida) &&
              parsed.financeiroConfig.categoriasSaida.length > 0
                ? parsed.financeiroConfig.categoriasSaida
                : INITIAL_STATE.financeiroConfig.categoriasSaida,
          }
        : INITIAL_STATE.financeiroConfig,
    financeiroMovimentos: Array.isArray(parsed.financeiroMovimentos)
      ? parsed.financeiroMovimentos
      : [],
    financeiroResumoPublico:
      parsed.financeiroResumoPublico && typeof parsed.financeiroResumoPublico === 'object'
        ? parsed.financeiroResumoPublico
        : undefined,
    memorial:
      parsed.memorial && typeof parsed.memorial === 'object'
        ? {
            ...INITIAL_STATE.memorial,
            ...parsed.memorial,
            marcos:
              Array.isArray(parsed.memorial.marcos) && parsed.memorial.marcos.length > 0
                ? parsed.memorial.marcos
                : INITIAL_STATE.memorial.marcos,
          }
        : INITIAL_STATE.memorial,
    memorialHomenagens: Array.isArray(parsed.memorialHomenagens)
      ? parsed.memorialHomenagens
      : [],
  };
}


function loadInitialStore(): ClubStoreState {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) return hydrateStore(JSON.parse(rawV2));
    const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) return hydrateStore(JSON.parse(rawV1));
    return INITIAL_STATE;
  } catch {
    return INITIAL_STATE;
  }
}

export default function App() {
  const [store, setStore] = useState<ClubStoreState>(loadInitialStore);
  const [session, setSession] = useState<AccessSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AccessSession;
      if (parsed && (parsed.tipo === 'convidado' || parsed.tipo === 'associado' || parsed.tipo === 'direcao')) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });

  const initialProfileHint = useMemo<NivelAcesso | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search).get('perfil')?.toLowerCase();
    if (p === 'convidado') return 'convidado';
    if (p === 'associado') return 'associado';
    if (p === 'diretoria' || p === 'direcao') return 'direcao';
    return null;
  }, []);

  const [activeTab, setActiveTab] = useState<TabId>('inicio');
  const [campSubTab, setCampSubTab] = useState<CampeonatoSubTab>('classificacao');
  const [clubeSubTab, setClubeSubTab] = useState<ClubeSubTab>('associados');

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('live');
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('agora');
  const [pendingQueueCount, setPendingQueueCount] = useState(() => getOfflineQueueCount());

  const [activeSumulaJogoId, setActiveSumulaJogoId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('aoVivo');
    return param || null;
  });

  const [selectedAssociado, setSelectedAssociado] = useState<Associado | null>(null);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [maisModalOpen, setMaisModalOpen] = useState(false);
  const [diagModalOpen, setDiagModalOpen] = useState(false);
  const [copaFacilOpen, setCopaFacilOpen] = useState(false);
  const [copaBackupStore, setCopaBackupStore] = useState<ClubStoreState | null>(null);
  const [iosGuideToast, setIosGuideToast] = useState(false);
  const [votosSelecaoSyncStatus, setVotosSelecaoSyncStatus] = useState<VotosSelecaoSyncStatus>({
    status: 'needs_direcao_auth',
    lastUpdatedAtMs: null,
  });
  const [syncedEleitorTokens, setSyncedEleitorTokens] = useState<string[]>([]);
  const [eleitoresSyncStatus, setEleitoresSyncStatus] = useState<SyncEleitoresResult | null>(null);
  const [voteNotifications, setVoteNotifications] = useState<VoteNotificationItem[]>(() => {
    try {
      const raw = localStorage.getItem(PRESIDENT_NOTIFS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
    } catch {
      return [];
    }
  });
  const [activeVoteToasts, setActiveVoteToasts] = useState<VoteNotificationItem[]>([]);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);

  // Detecção de link individual de votação (?votarRodada=R&token=T) sem exigir login
  const standaloneParams = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const sp = new URLSearchParams(window.location.search);
    const rodadaParam = Number(sp.get('votarRodada'));
    const tokenParam = sp.get('token')?.trim() || '';
    if (rodadaParam >= 1 && tokenParam) {
      return { rodada: rodadaParam, token: tokenParam };
    }
    return null;
  }, []);
  const [standaloneState, setStandaloneState] = useState<{
    loading: boolean;
    error: string;
    voter: StandaloneVoterContext | null;
    existingVote: VotoCapitaoRodada | null;
    snapshot: Partial<ClubStoreState> | null;
  }>({
    loading: Boolean(standaloneParams),
    error: '',
    voter: null,
    existingVote: null,
    snapshot: null,
  });

  const isOnline = useOnlineStatus();
  const { isInstalled: pwaInstalled, triggerInstall } = usePWAInstall();
  const applyingRemoteRef = useRef(false);
  const storeRef = useRef(store);
  storeRef.current = store;
  const seenVoteKeysRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = localStorage.getItem(PRESIDENT_SEEN_VOTES_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(parsed) ? parsed : []);
      } catch {
        return new Set<string>();
      }
    })()
  );
  const seenAllCapsRoundsRef = useRef<Set<number>>(new Set());

  const loggedAssociado = useMemo(
    () =>
      session?.tipo === 'direcao' && session.associadoId
        ? store.associados.find((a) => a.id === session.associadoId) ?? null
        : null,
    [store.associados, session]
  );

  // Perfis de Diretoria / Súmula (6 integrantes autorizados)
  const isDiretoriaAtiva = useMemo(
    () => session?.tipo === 'direcao' && isYuriDirecao(loggedAssociado),
    [session, loggedAssociado]
  );

  const isYuri = useMemo(
    () => session?.tipo === 'direcao' && isYuriPrincipal(loggedAssociado),
    [session, loggedAssociado]
  );

  const isGestorFinanceiro = useMemo(
    () =>
      isYuri ||
      Boolean(
        loggedAssociado &&
          (store.configuracoes.tesoureiroIds || ['assoc-of-01']).includes(loggedAssociado.id)
      ),
    [isYuri, loggedAssociado, store.configuracoes.tesoureiroIds]
  );

  const nivelAcesso: NivelAcesso = isDiretoriaAtiva
    ? 'direcao'
    : session?.tipo === 'convidado'
    ? 'convidado'
    : 'associado';

  const visibleNavItems = useMemo(() => {
    if (nivelAcesso === 'convidado') {
      return NAV_ITEMS.filter((i) => i.id === 'campeonato' || i.id === 'calendario');
    }
    return NAV_ITEMS;
  }, [nivelAcesso]);

  useEffect(() => {
    if (nivelAcesso === 'convidado' && activeTab !== 'campeonato' && activeTab !== 'calendario') {
      setActiveTab('campeonato');
    }
  }, [nivelAcesso, activeTab]);

  // Persiste sessão do perfil conectado
  useEffect(() => {
    try {
      if (session) {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [session]);

  // Sincroniza classe dark no <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Persiste store localmente (sem armazenar votosCapitaes após migração e sem tokens privados para não-Direção) e notifica outras abas
  useEffect(() => {
    try {
      const migrated = Boolean(localStorage.getItem(VOTES_MIGRATION_SENTINEL_KEY));
      const baseStore = migrated ? { ...store, votosCapitaes: [] } : store;
      const storeToPersist = isDiretoriaAtiva
        ? baseStore
        : {
            ...baseStore,
            eleitoresTokens: {},
            eleitoresExtras: [],
            anulacoesVoto: [],
          };
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(storeToPersist));
      if (!applyingRemoteRef.current && typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        bc.postMessage({ type: 'store_update', store: storeToPersist });
        bc.close();
      }
    } catch {
      // Ignora cota
    }
  }, [store, isDiretoriaAtiva]);

  // Escuta atualizações em tempo real de outras abas (ex: Yuri liberando cadastro)
  useEffect(() => {
    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY_V2 && ev.newValue) {
        try {
          applyingRemoteRef.current = true;
          setStore(hydrateStore(JSON.parse(ev.newValue)));
          setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 50);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.onmessage = (event) => {
        if (event.data?.type === 'store_update' && event.data.store) {
          applyingRemoteRef.current = true;
          setStore(hydrateStore(event.data.store));
          setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 50);
        }
      };
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      bc?.close();
    };
  }, []);

  // Startup testConnection + Firebase Auth listener
  useEffect(() => {
    testFirestoreConnection().then((res) => {
      if (!res.ok && res.offline) {
        setSyncStatus('offline');
      }
    });

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const isAdm = await verifyIsFirebaseAdmin(
          user.uid,
          user.email,
          user.emailVerified,
          user.isAnonymous
        );
        setIsFirebaseAdmin(isAdm);
        if (isAdm) {
          await flushOfflineQueue();
          setPendingQueueCount(getOfflineQueueCount());
        }
      } else {
        setIsFirebaseAdmin(false);
      }
    });
    return () => unsubAuth();
  }, []);

  const isYuriRef = useRef(isYuri);
  isYuriRef.current = isYuri;
  const isFirebaseAdminRef = useRef(isFirebaseAdmin);
  isFirebaseAdminRef.current = isFirebaseAdmin;
  const isGestorFinanceiroRef = useRef(isGestorFinanceiro);
  isGestorFinanceiroRef.current = isGestorFinanceiro;

  // Notificações em tempo real para o Presidente (quem votou + horário, sem revelar escolhas)
  const processPresidentVoteNotifications = useCallback((incomingVotes: VotoCapitaoRodada[]) => {
    if (!isYuriRef.current) return;
    const currentStore = storeRef.current;
    const newItems: VoteNotificationItem[] = [];
    let seenChanged = false;

    for (const v of incomingVotes) {
      const key = `${v.rodada}:${v.eleitorId || v.capitaoAssociadoId || v.id}`;
      if (seenVoteKeysRef.current.has(key)) continue;
      seenVoteKeysRef.current.add(key);
      seenChanged = true;

      const assoc = v.capitaoAssociadoId
        ? currentStore.associados.find((a) => a.id === v.capitaoAssociadoId)
        : undefined;
      const nome = v.eleitorNome || assoc?.apelido || assoc?.nome || 'Eleitor';
      let roleLabel = 'Convidado';
      if (v.eleitorTipo === 'presidente') {
        roleLabel = 'Presidente';
      } else if (v.eleitorTipo !== 'convidado') {
        const team = currentStore.times.find(
          (t) =>
            (v.timeId && t.id === v.timeId) ||
            (v.capitaoAssociadoId && t.capitaoAssociadoId === v.capitaoAssociadoId)
        );
        roleLabel = team ? `Capitão do ${team.nomeTime}` : 'Capitão';
      }

      newItems.push({
        id: `notif-${key}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        rodada: v.rodada,
        message: `✔ ${nome} votou (${roleLabel}) · ${v.rodada}ª Rodada`,
        timestampIso: v.enviadoEm || new Date().toISOString(),
        read: false,
      });
    }

    const captains = getCapitaesObrigatoriosDosTimes(currentStore.times, currentStore.associados);
    if (captains.length > 0) {
      for (const r of getAllVotacaoRounds(currentStore)) {
        const alreadyAllCaps = seenAllCapsRoundsRef.current.has(r);
        const isRevealed = (currentStore.revelacoesRodada || []).some(
          (rev) => rev.rodada === r && rev.revelada
        );
        if (alreadyAllCaps || isRevealed) continue;

        const rVotes = incomingVotes.filter((v) => v.rodada === r);
        const allVoted = captains.every(({ associado }) =>
          rVotes.some(
            (v) =>
              v.eleitorTipo !== 'convidado' &&
              (v.capitaoAssociadoId === associado.id || v.eleitorId === `cap_${associado.id}`)
          )
        );
        if (allVoted) {
          seenAllCapsRoundsRef.current.add(r);
          if (newItems.some((item) => item.rodada === r)) {
            newItems.push({
              id: `notif-allcaps-r${r}-${Date.now()}`,
              rodada: r,
              message: `Todos os capitães já votaram na ${r}ª Rodada. Você já pode encerrar a votação.`,
              timestampIso: new Date().toISOString(),
              read: false,
            });
          }
        }
      }
    }

    if (seenChanged) {
      try {
        localStorage.setItem(
          PRESIDENT_SEEN_VOTES_KEY,
          JSON.stringify(Array.from(seenVoteKeysRef.current).slice(-200))
        );
      } catch {
        // ignore
      }
    }

    if (newItems.length > 0) {
      setVoteNotifications((prev) => {
        const next = [...newItems.reverse(), ...prev].slice(0, 40);
        try {
          localStorage.setItem(PRESIDENT_NOTIFS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setActiveVoteToasts((prev) => [...prev, ...newItems].slice(-4));
      for (const item of newItems) {
        window.setTimeout(() => {
          setActiveVoteToasts((prev) => prev.filter((t) => t.id !== item.id));
        }, 6500);
      }
    }
  }, []);

  // Subscrições em tempo real do Firestore
  useEffect(() => {
    if (!isFirebaseAdmin) {
      setVotosSelecaoSyncStatus({
        status: 'needs_direcao_auth',
        lastUpdatedAtMs: null,
      });
    }

    const unsub = subscribeRealtimeClubData(isFirebaseAdmin, {
      onPublicPayload: (payload, updatedAt) => {
        applyingRemoteRef.current = true;
        setStore((prev) => {
          const remoteAssocs = Array.isArray(payload.associados) ? payload.associados : null;
          let mergedAssocs = prev.associados;
          if (remoteAssocs) {
            const prevMap = new Map(prev.associados.map((a) => [a.id, a]));
            mergedAssocs = remoteAssocs.map((ra) => {
              const local = prevMap.get(ra.id);
              return {
                ...ra,
                telefone: ra.telefone || local?.telefone || '',
                email: ra.email || local?.email || '',
                senhaHash: ra.senhaHash || local?.senhaHash,
              };
            });
            // Preserva cadastros pendentes locais ainda não enviados ao Firestore
            for (const local of prev.associados) {
              if (!remoteAssocs.some((ra) => ra.id === local.id)) {
                mergedAssocs.push(local);
              }
            }
          }
        const manterFinanceiroPrivado =
            isFirebaseAdminRef.current || isGestorFinanceiroRef.current;
          const isDirecaoPriv = isFirebaseAdminRef.current;
          const safePayload = { ...payload } as Partial<ClubStoreState>;
          delete safePayload.eleitoresTokens;
          delete safePayload.eleitoresExtras;
          delete safePayload.anulacoesVoto;
          return hydrateStore({
            ...prev,
            ...safePayload,
            associados: mergedAssocs,
            financeiroResumoPublico: payload.financeiroResumoPublico,
            ...(isDirecaoPriv
              ? {}
              : {
                  eleitoresTokens: {},
                  eleitoresExtras: [],
                  anulacoesVoto: [],
                }),
            ...(manterFinanceiroPrivado
              ? {}
              : {
                  pagamentos: [],
                  participacoesMensais: [],
                  financeiroMovimentos: [],
                  financeiroConfig: {
                    ...INITIAL_STATE.financeiroConfig,
                    saldoInicial: 0,
                  },
                }),
          });
        });
        setLastUpdatedLabel(
          new Date(updatedAt).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
        setSyncStatus(navigator.onLine ? 'live' : 'offline');
        setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 50);
      },
      onPrivateFinance: (priv) => {
        applyingRemoteRef.current = true;
        setStore((prev) => ({
          ...prev,
          pagamentos: Array.isArray(priv.pagamentos) ? priv.pagamentos : prev.pagamentos,
          associados: mergeAssociadosContacts(prev.associados, priv.contatos),
        }));
        setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 50);
      },
      onVotacaoPrivada: (priv) => {
        applyingRemoteRef.current = true;
        setStore((prev) => ({
          ...prev,
          eleitoresTokens: priv.eleitoresTokens,
          eleitoresExtras: priv.eleitoresExtras,
          anulacoesVoto: priv.anulacoesVoto,
        }));
        setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 50);
      },
      onEleitoresVotacao: (docs) => {
        setSyncedEleitorTokens(docs.map((d) => d.token));
      },
      onPresencas: (presencas) => {
        setStore((prev) => ({ ...prev, presencas }));
      },
      onVotos: (votosCraque) => {
        setStore((prev) => ({ ...prev, votosCraque }));
      },
      onVotosSelecao: (incoming, meta) => {
        setVotosSelecaoSyncStatus({
          status: 'live',
          lastUpdatedAtMs: meta.updatedAtMs,
          fromCache: meta.fromCache,
          errorMessage: undefined,
        });
        setStore((prev) => {
          let migrated = false;
          try {
            migrated = Boolean(localStorage.getItem(VOTES_MIGRATION_SENTINEL_KEY));
          } catch {
            migrated = false;
          }
          if (migrated) {
            return { ...prev, votosCapitaes: incoming };
          }
          const current = prev.votosCapitaes || [];
          const merged = [...current];
          for (const inc of incoming) {
            const idx = merged.findIndex(
              (v) =>
                v.rodada === inc.rodada &&
                ((v.eleitorId && inc.eleitorId && v.eleitorId === inc.eleitorId) ||
                  (inc.capitaoAssociadoId && v.capitaoAssociadoId === inc.capitaoAssociadoId) ||
                  v.id === inc.id)
            );
            if (idx === -1) merged.push(inc);
            else merged[idx] = inc;
          }
          return { ...prev, votosCapitaes: merged };
        });
        processPresidentVoteNotifications(incoming);
      },
      onVotosSelecaoError: ({ permissionDenied, message }) => {
        setVotosSelecaoSyncStatus({
          status: permissionDenied ? 'permission_denied' : 'error',
          lastUpdatedAtMs: null,
          errorMessage: message,
        });
      },
      onParticipacoes: (participacoesMensais) => {
        setStore((prev) => ({ ...prev, participacoesMensais }));
      },
      onFinanceiroConfig: (financeiroConfig) => {
        setStore((prev) => ({
          ...prev,
          financeiroConfig: { ...INITIAL_STATE.financeiroConfig, ...financeiroConfig },
        }));
      },
      onFinanceiroMovimentos: (movs) => {
        setStore((prev) => {
          const prevMap = new Map((prev.financeiroMovimentos || []).map((m) => [m.id, m]));
          const merged = movs.map((m) => {
            const local = prevMap.get(m.id);
            return local ? { ...local, ...m } : m;
          });
          for (const local of prev.financeiroMovimentos || []) {
            if (!merged.some((m) => m.id === local.id)) {
              merged.push(local);
            }
          }
          return { ...prev, financeiroMovimentos: merged };
        });
      },
      onMemorial: (memorial) => {
        setStore((prev) => ({
          ...prev,
          memorial: { ...INITIAL_STATE.memorial, ...memorial },
        }));
      },
      onMemorialHomenagens: (homenagens) => {
        setStore((prev) => {
          const current = prev.memorialHomenagens || [];
          const merged = [...current];
          for (const inc of homenagens) {
            const idx = merged.findIndex((h) => h.id === inc.id);
            if (idx === -1) {
              merged.push(inc);
            } else {
              const incTs = Date.parse(inc.moderadoEm || inc.criadoEm) || 0;
              const curTs = Date.parse(merged[idx].moderadoEm || merged[idx].criadoEm) || 0;
              if (incTs >= curTs) merged[idx] = inc;
            }
          }
          return { ...prev, memorialHomenagens: merged };
        });
      },
      onError: () => {
        if (!navigator.onLine) setSyncStatus('offline');
      },
    });
    return () => unsub();
  }, [isFirebaseAdmin, processPresidentVoteNotifications]);

  const handleRefreshVotosSelecao = useCallback(async () => {
    if (!isFirebaseAdmin) {
      setVotosSelecaoSyncStatus({
        status: 'needs_direcao_auth',
        lastUpdatedAtMs: null,
      });
      return;
    }
    const res = await forceFetchVotosSelecaoFromServer();
    if (res.ok && res.votos) {
      setVotosSelecaoSyncStatus({
        status: 'live',
        lastUpdatedAtMs: res.fetchedAtMs || Date.now(),
        fromCache: false,
        errorMessage: undefined,
      });
      setStore((prev) => ({ ...prev, votosCapitaes: res.votos! }));
      processPresidentVoteNotifications(res.votos);
    } else {
      setVotosSelecaoSyncStatus({
        status: res.permissionDenied ? 'permission_denied' : 'error',
        lastUpdatedAtMs: null,
        errorMessage: res.message,
      });
    }
  }, [isFirebaseAdmin, processPresidentVoteNotifications]);

  const handleConnectDirecao = useCallback(async () => {
    try {
      await loginDirecaoGoogle();
    } catch {
      setAuthModalOpen(true);
    }
  }, []);

  // Migração única automática de votos antigos para o Firestore (qualquer Direção conectada)
  useEffect(() => {
    if (standaloneParams || !isFirebaseAdmin || !isOnline) return;
    let cancelled = false;
    void migrateLegacyVotesToFirestoreOnce(storeRef.current).then(({ alreadyDone }) => {
      if (!cancelled && !alreadyDone) {
        void handleRefreshVotosSelecao();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [standaloneParams, isFirebaseAdmin, isOnline, handleRefreshVotosSelecao]);

  // Flush automático da fila offline ao voltar a conexão
  useEffect(() => {
    if (!isOnline) {
      setSyncStatus('offline');
      return;
    }
    setSyncStatus('syncing');
    flushOfflineQueue().then(({ remaining }) => {
      setPendingQueueCount(remaining);
      setSyncStatus(remaining > 0 ? 'syncing' : 'live');
    });
  }, [isOnline]);

  // Push automático para Firestore quando a Direção autenticada altera o store
  const syncStoreToCloud = useCallback(
    async (nextStore: ClubStoreState, includeFinance = false) => {
      if (!isFirebaseAdmin || applyingRemoteRef.current) return;
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      const okPublic = await pushPublicStateToFirestore(nextStore);
      let okPriv = true;
      if (includeFinance) {
        okPriv = await pushPrivateFinanceToFirestore(nextStore);
      }
      setPendingQueueCount(getOfflineQueueCount());
      if (!navigator.onLine) setSyncStatus('offline');
      else if (okPublic && okPriv) {
        setSyncStatus('live');
        setLastUpdatedLabel('agora');
      } else {
        setSyncStatus('offline');
      }
    },
    [isFirebaseAdmin]
  );

  const commitStore = useCallback(
    (updater: (prev: ClubStoreState) => ClubStoreState, includeFinance = false) => {
      setStore((prev) => {
        const next = updater(prev);
        void syncStoreToCloud(next, includeFinance);
        return next;
      });
    },
    [syncStoreToCloud]
  );

  // Sincroniza URL ?aoVivo=<jogoId> ao abrir/fechar súmula
  const openSumula = (jogoId: string) => {
    const jogo = store.jogos.find((j) => j.id === jogoId);
    if (jogo && !store.sumulas.some((s) => s.jogoId === jogoId)) {
      const presVouM = store.presencas
        .filter((p) => p.rodada === jogo.rodada && p.timeId === jogo.timeMandanteId && p.resposta === 'vou')
        .map((p) => p.associadoId);
      const presVouV = store.presencas
        .filter((p) => p.rodada === jogo.rodada && p.timeId === jogo.timeVisitanteId && p.resposta === 'vou')
        .map((p) => p.associadoId);

      const defaultM = store.associados
        .filter((a) => a.timeId === jogo.timeMandanteId)
        .map((a) => a.id);
      const defaultV = store.associados
        .filter((a) => a.timeId === jogo.timeVisitanteId)
        .map((a) => a.id);

      const novaSumula: SumulaJogo = {
        jogoId,
        arbitro: store.configuracoes.presidente,
        local: jogo.local || store.campeonatoAtual.localPadrao,
        dataHora: jogo.rotuloData,
        duracaoTempoMin: 20,
        periodoAtual: 'nao_iniciado',
        cronometroIniciadoEm: null,
        segundosAcumulados: 0,
        escalacaoMandanteIds: presVouM.length > 0 ? presVouM : defaultM,
        escalacaoVisitanteIds: presVouV.length > 0 ? presVouV : defaultV,
        observacoesArbitro: '',
        encerrada: jogo.status === 'finalizado',
        penaltis: [],
      };
      commitStore((prev) => ({
        ...prev,
        sumulas: [...prev.sumulas, novaSumula],
      }));
    }

    setActiveSumulaJogoId(jogoId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('aoVivo', jogoId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const closeSumula = () => {
    setActiveSumulaJogoId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('aoVivo');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  // Carrega contexto de votação por link individual (?votarRodada=R&token=T) direto do Firestore
  const loadStandaloneVotingContext = useCallback(async () => {
    if (!standaloneParams) return;
    setStandaloneState((prev) => ({ ...prev, loading: true, error: '' }));
    const res = await fetchStandaloneVotingContextFromFirestore(
      standaloneParams.rodada,
      standaloneParams.token
    );
    if (res.ok && res.voter) {
      setStandaloneState({
        loading: false,
        error: '',
        voter: res.voter,
        existingVote: res.existingVote ?? null,
        snapshot: res.snapshot ?? null,
      });
    } else {
      setStandaloneState({
        loading: false,
        error:
          res.error ||
          'Link não encontrado. Peça um novo link ao Presidente.',
        voter: null,
        existingVote: null,
        snapshot: null,
      });
    }
  }, [standaloneParams]);

  useEffect(() => {
    if (!standaloneParams) return;
    void loadStandaloneVotingContext();
  }, [standaloneParams, loadStandaloneVotingContext]);

  const lastMigrationKeyRef = useRef<string>('');
  const lastEleitoresSyncFingerprintRef = useRef<string>('');

  const runSyncEleitoresNow = useCallback(
    async (targetStore?: ClubStoreState): Promise<SyncEleitoresResult> => {
      const stateToSync = targetStore || storeRef.current;
      const res = await syncVotacaoRodadasToFirestore(stateToSync);
      setEleitoresSyncStatus(res);
      if (res.tokensAtivos.length > 0 || res.ok) {
        setSyncedEleitorTokens(res.tokensAtivos);
      }
      return res;
    },
    []
  );

  const votacaoRoundsKey = useMemo(
    () => getAllVotacaoRounds(store).join(','),
    [store.jogos, store.selecaoPrazos, store.eleitoresExtras, store.votosCapitaes, store.revelacoesRodada]
  );

  const votacaoCaptainsKey = useMemo(
    () =>
      getCapitaesObrigatoriosDosTimes(store.times, store.associados)
        .map((c) => `${c.time.id}:${c.associado.id}`)
        .join(','),
    [store.times, store.associados]
  );

  // Migração única + geração segura de tokens APENAS pela Direção autenticada em votacao_privada/main
  useEffect(() => {
    if (standaloneParams || !isFirebaseAdmin || !isOnline) return;
    const migKey = `${votacaoRoundsKey}|${votacaoCaptainsKey}`;
    if (lastMigrationKeyRef.current === migKey) return;
    lastMigrationKeyRef.current = migKey;

    let cancelled = false;
    void migrateAndEnsureVotacaoPrivadaTokens(storeRef.current).then(async (res) => {
      if (cancelled || !res.ok) return;
      const nextStore: ClubStoreState = {
        ...storeRef.current,
        eleitoresTokens: res.data.eleitoresTokens,
        eleitoresExtras: res.data.eleitoresExtras,
        anulacoesVoto: res.data.anulacoesVoto,
      };
      applyingRemoteRef.current = true;
      setStore((prev) => ({
        ...prev,
        eleitoresTokens: res.data.eleitoresTokens,
        eleitoresExtras: res.data.eleitoresExtras,
        anulacoesVoto: res.data.anulacoesVoto,
      }));
      window.setTimeout(() => {
        applyingRemoteRef.current = false;
      }, 50);
      await runSyncEleitoresNow(nextStore);
    });
    return () => {
      cancelled = true;
    };
  }, [standaloneParams, isFirebaseAdmin, isOnline, votacaoRoundsKey, votacaoCaptainsKey, runSyncEleitoresNow]);

  // Sincroniza eleitores_votacao (tokens, prazos e jogadores do dia) para QUALQUER Direção conectada
  const eleitoresSyncFingerprint = useMemo(
    () =>
      JSON.stringify({
        r: votacaoRoundsKey,
        c: votacaoCaptainsKey,
        t: store.eleitoresTokens || {},
        e: store.eleitoresExtras || [],
        p: store.selecaoPrazos || {},
        j: store.jogos.map((j) => `${j.id}:${j.rodada}:${j.status}`),
        s: store.sumulas.map((s) => `${s.jogoId}:${s.escalacaoMandanteIds.length}:${s.escalacaoVisitanteIds.length}`),
        ev: store.eventos.length,
      }),
    [
      votacaoRoundsKey,
      votacaoCaptainsKey,
      store.eleitoresTokens,
      store.eleitoresExtras,
      store.selecaoPrazos,
      store.jogos,
      store.sumulas,
      store.eventos.length,
    ]
  );

  useEffect(() => {
    if (standaloneParams || !isFirebaseAdmin || !isOnline) return;
    if (lastEleitoresSyncFingerprintRef.current === eleitoresSyncFingerprint) return;
    const timeout = window.setTimeout(() => {
      lastEleitoresSyncFingerprintRef.current = eleitoresSyncFingerprint;
      void runSyncEleitoresNow(storeRef.current);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [standaloneParams, isFirebaseAdmin, isOnline, eleitoresSyncFingerprint, runSyncEleitoresNow]);

  // Publica automaticamente resultado da rodada quando o prazo expirar naturalmente (respeita ocultação manual revelada: false)
  useEffect(() => {
    if (standaloneParams || !isFirebaseAdmin || !isOnline) return;

    const checkAndAutoPublishExpiredRounds = () => {
      const curr = storeRef.current;
      const now = Date.now();
      const rounds = getAllVotacaoRounds(curr);
      const nextRevelacoes = [...(curr.revelacoesRodada || [])];
      let changed = false;

      for (const rodada of rounds) {
        const prazo = curr.selecaoPrazos?.[rodada];
        const expiredByClock =
          !prazo?.encerrada &&
          Boolean(prazo?.encerraEm) &&
          !Number.isNaN(Date.parse(prazo!.encerraEm!)) &&
          Date.parse(prazo!.encerraEm!) <= now;
        const closedExplicitly = Boolean(prazo?.encerrada);
        if (!expiredByClock && !closedExplicitly) continue;

        const existingRev = nextRevelacoes.find((r) => r.rodada === rodada);
        if (existingRev && existingRev.revelada === false) {
          // Ocultada manualmente pela Direção: não republicar automaticamente
          continue;
        }

        const rVotes = (curr.votosCapitaes || []).filter((v) => v.rodada === rodada);
        if (rVotes.length === 0) continue;

        const computed = calcularResultadoSelecaoLivre({
          rodada,
          votos: rVotes,
          associados: curr.associados,
          jogos: curr.jogos,
          eventos: curr.eventos,
          sumulas: curr.sumulas,
        });

        const hasResult = Boolean(
          computed.melhorJogadorId || (computed.goleiroId && computed.linhaIds.length === 6)
        );
        if (!hasResult) continue;

        const sameAsExisting =
          existingRev &&
          existingRev.revelada === true &&
          existingRev.melhorJogadorId === computed.melhorJogadorId &&
          existingRev.goleiroId === computed.goleiroId &&
          JSON.stringify(existingRev.linhaIds) === JSON.stringify(computed.linhaIds) &&
          existingRev.melhorJogadorVotos === computed.melhorJogadorVotos;

        if (!sameAsExisting) {
          const updatedRev: RevelacaoRodada = {
            rodada,
            revelada: true,
            reveladaEm: existingRev?.reveladaEm || new Date().toISOString(),
            melhorJogadorId: computed.melhorJogadorId,
            goleiroId: computed.goleiroId,
            linhaIds: computed.linhaIds,
            linhaEscalacao: computed.linhaEscalacao,
            melhorJogadorVotos: computed.melhorJogadorVotos,
            votosPorJogador: computed.votosPorJogador,
            observacao: existingRev?.observacao,
          };
          const filtered = nextRevelacoes.filter((r) => r.rodada !== rodada);
          filtered.push(updatedRev);
          nextRevelacoes.length = 0;
          nextRevelacoes.push(...filtered);
          changed = true;
        }
      }

      if (changed) {
        const nextStore: ClubStoreState = {
          ...curr,
          revelacoesRodada: nextRevelacoes,
        };
        storeRef.current = nextStore;
        setStore(nextStore);
        void syncStoreToCloud(nextStore);
      }
    };

    checkAndAutoPublishExpiredRounds();
    const intervalId = window.setInterval(checkAndAutoPublishExpiredRounds, 15000);
    return () => window.clearInterval(intervalId);
  }, [
    standaloneParams,
    isFirebaseAdmin,
    isOnline,
    store.selecaoPrazos,
    store.votosCapitaes,
    syncStoreToCloud,
  ]);

  // Busca homenagens do mural do Memorial enviadas pelo servidor relay
  useEffect(() => {
    if (standaloneParams) return;
    let active = true;
    const pullMemorialHomenagens = async () => {
      try {
        const res = await fetch('/api/memorial/homenagens');
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          homenagens?: MemorialHomenagem[];
        };
        if (!active || !data.ok || !Array.isArray(data.homenagens) || data.homenagens.length === 0) {
          return;
        }
        setStore((prev) => {
          const current = prev.memorialHomenagens || [];
          let changed = false;
          const merged = [...current];
          for (const inc of data.homenagens!) {
            const idx = merged.findIndex((h) => h.id === inc.id);
            if (idx === -1) {
              merged.push(inc);
              changed = true;
            } else {
              const incTs = Date.parse(inc.moderadoEm || inc.criadoEm) || 0;
              const curTs = Date.parse(merged[idx].moderadoEm || merged[idx].criadoEm) || 0;
              if (incTs > curTs) {
                merged[idx] = inc;
                changed = true;
              }
            }
          }
          return changed ? { ...prev, memorialHomenagens: merged } : prev;
        });
      } catch {
        // ignore
      }
    };

    void pullMemorialHomenagens();
    const id = window.setInterval(pullMemorialHomenagens, 20000);
    const onFocus = () => void pullMemorialHomenagens();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [standaloneParams]);

  // Cálculos reativos do Campeonato (suporta classificação importada do Copa Fácil até novo lançamento de súmula)
  const { linhas: classificacao, explicacoesDesempate } = useMemo(
    () =>
      calcularClassificacaoComImportada(
        store.times,
        store.jogos,
        store.eventos,
        store.sumulas,
        store.classificacaoImportada
      ),
    [store.times, store.jogos, store.eventos, store.sumulas, store.classificacaoImportada]
  );

  const disciplina = useMemo(
    () =>
      calcularDisciplina(
        store.associados,
        store.jogos,
        store.eventos,
        store.disciplinaConfig
      ),
    [store.associados, store.jogos, store.eventos, store.disciplinaConfig]
  );

  const suspensosIds = useMemo(
    () => new Set(disciplina.suspensos.map((s) => s.associado.id)),
    [disciplina.suspensos]
  );

  // Contagem de títulos "Melhor da Rodada" acumulados (rodadas reveladas ou encerradas com votos)
  const melhoresPorJogador = useMemo(() => {
    const counts: Record<string, number> = {};
    const now = Date.now();
    const dynamicRounds = Array.from(
      new Set([
        ...getRodadasCampeonato(store.jogos),
        ...(store.revelacoesRodada || []).map((r) => r.rodada),
        ...(store.votosCapitaes || []).map((v) => v.rodada),
      ])
    ).sort((a, b) => a - b);
    for (const r of dynamicRounds) {
      const rev = (store.revelacoesRodada || []).find((x) => x.rodada === r && x.revelada);
      let winnerId = rev?.melhorJogadorId;
      if (!winnerId) {
        const status = getStatusPrazoVotacao(store.selecaoPrazos?.[r], now);
        const rVotes = (store.votosCapitaes || []).filter((v) => v.rodada === r);
        if (!status.aberta && rVotes.length > 0) {
          winnerId = calcularResultadoSelecaoLivre({
            rodada: r,
            votos: rVotes,
            associados: store.associados,
            jogos: store.jogos,
            eventos: store.eventos,
            sumulas: store.sumulas,
          }).melhorJogadorId;
        }
      }
      if (winnerId) {
        counts[winnerId] = (counts[winnerId] || 0) + 1;
      }
    }
    return counts;
  }, [
    store.revelacoesRodada,
    store.selecaoPrazos,
    store.votosCapitaes,
    store.associados,
    store.jogos,
    store.eventos,
    store.sumulas,
  ]);

  const statsMap = useMemo(
    () =>
      calcularEstatisticasJogadores(
        store.associados,
        store.jogos,
        store.eventos,
        store.sumulas,
        store.gols,
        melhoresPorJogador
      ),
    [store.associados, store.jogos, store.eventos, store.sumulas, store.gols, melhoresPorJogador]
  );

  const competenciaAtiva = useMemo(
    () => store.competencias.find((c) => c.ativa) || store.competencias[0],
    [store.competencias]
  );

  // Handlers de domínio
  const handleNavigate = (tab: TabId, subTab?: CampeonatoSubTab) => {
    setActiveTab(tab);
    if (subTab) setCampSubTab(subTab);
  };

  const handleSaveSumula = (sumulaAtualizada: SumulaJogo) => {
    commitStore((prev) => {
      const exists = prev.sumulas.some((s) => s.jogoId === sumulaAtualizada.jogoId);
      const nextSumulas = exists
        ? prev.sumulas.map((s) => (s.jogoId === sumulaAtualizada.jogoId ? sumulaAtualizada : s))
        : [...prev.sumulas, sumulaAtualizada];

      const nextJogos = prev.jogos.map((j) => {
        if (j.id !== sumulaAtualizada.jogoId) return j;
        if (
          sumulaAtualizada.periodoAtual !== 'nao_iniciado' &&
          sumulaAtualizada.periodoAtual !== 'encerrado' &&
          !sumulaAtualizada.encerrada &&
          j.status !== 'adiado' &&
          j.status !== 'cancelado'
        ) {
          return { ...j, status: 'em_andamento' as const };
        }
        return j;
      });

      return { ...prev, sumulas: nextSumulas, jogos: nextJogos };
    });
  };

  const handleGravarESairSumula = (sumulaParaSalvar: SumulaJogo) => {
    commitStore((prev) => {
      const exists = prev.sumulas.some((s) => s.jogoId === sumulaParaSalvar.jogoId);
      const nextSumulas = exists
        ? prev.sumulas.map((s) => (s.jogoId === sumulaParaSalvar.jogoId ? sumulaParaSalvar : s))
        : [...prev.sumulas, sumulaParaSalvar];

      const nextJogos = prev.jogos.map((j) =>
        j.id === sumulaParaSalvar.jogoId && !sumulaParaSalvar.encerrada
          ? { ...j, status: 'em_andamento' as const }
          : j
      );

      return { ...prev, sumulas: nextSumulas, jogos: nextJogos };
    });
    closeSumula();
  };

  const handleDesfazerInicioSumula = (jogoId: string, sumulaResetada: SumulaJogo) => {
    commitStore((prev) => ({
      ...prev,
      jogos: prev.jogos.map((j) =>
        j.id === jogoId
          ? {
              ...j,
              status: 'agendado' as const,
              placarMandante: null,
              placarVisitante: null,
            }
          : j
      ),
      sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
        ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaResetada : s))
        : [...prev.sumulas, sumulaResetada],
    }));
  };

  const handleCancelarPartidaZero = (jogoId: string, sumulaZerada: SumulaJogo) => {
    commitStore((prev) => ({
      ...prev,
      classificacaoImportada: null,
      eventos: prev.eventos.filter((e) => e.jogoId !== jogoId),
      votosCraque: prev.votosCraque.filter((v) => v.jogoId !== jogoId),
      jogos: prev.jogos.map((j) =>
        j.id === jogoId
          ? {
              ...j,
              status: 'agendado' as const,
              placarMandante: null,
              placarVisitante: null,
              motivoAdiamento: undefined,
              novaDataAdiamento: undefined,
            }
          : j
      ),
      sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
        ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaZerada : s))
        : [...prev.sumulas, sumulaZerada],
    }));
    closeSumula();
  };

  const handleAdiarJogo = (
    jogoId: string,
    motivo: string,
    novaData: string,
    sumulaAtualizada: SumulaJogo
  ) => {
    commitStore((prev) => ({
      ...prev,
      classificacaoImportada: null,
      jogos: prev.jogos.map((j) =>
        j.id === jogoId
          ? {
              ...j,
              status: 'adiado' as const,
              placarMandante: null,
              placarVisitante: null,
              motivoAdiamento: motivo.trim() || undefined,
              novaDataAdiamento: novaData.trim() || undefined,
            }
          : j
      ),
      sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
        ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaAtualizada : s))
        : [...prev.sumulas, sumulaAtualizada],
    }));
    closeSumula();
  };

  const handleRestoreBaselineSumula = (
    jogoId: string,
    sumulaSnapshot: SumulaJogo,
    eventosSnapshot: JogoEvento[],
    jogoStatusSnapshot: Jogo['status']
  ) => {
    commitStore((prev) => ({
      ...prev,
      jogos: prev.jogos.map((j) =>
        j.id === jogoId ? { ...j, status: jogoStatusSnapshot } : j
      ),
      eventos: [
        ...prev.eventos.filter((e) => e.jogoId !== jogoId),
        ...eventosSnapshot,
      ],
      sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
        ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaSnapshot : s))
        : [...prev.sumulas, sumulaSnapshot],
    }));
    closeSumula();
  };

  const handleAddEvento = (novo: Omit<JogoEvento, 'id' | 'criadoEm'>) => {
    const evento: JogoEvento = {
      ...novo,
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      criadoEm: new Date().toISOString(),
    };
    commitStore((prev) => ({
      ...prev,
      eventos: [...prev.eventos, evento],
    }));
  };

  const handleDeleteEvento = (eventoId: string) => {
    commitStore((prev) => ({
      ...prev,
      eventos: prev.eventos.filter((e) => e.id !== eventoId),
    }));
  };

  const handleUndoLastEvento = (jogoId: string) => {
    commitStore((prev) => {
      const idx = [...prev.eventos].reverse().findIndex((e) => e.jogoId === jogoId);
      if (idx === -1) return prev;
      const realIdx = prev.eventos.length - 1 - idx;
      return {
        ...prev,
        eventos: prev.eventos.filter((_, i) => i !== realIdx),
      };
    });
  };

  const handleEncerrarSumula = (
    jogoId: string,
    placarMandante: number,
    placarVisitante: number,
    sumulaFinal: SumulaJogo
  ) => {
    commitStore((prev) => ({
      ...prev,
      classificacaoImportada: null,
      jogos: prev.jogos.map((j) =>
        j.id === jogoId
          ? {
              ...j,
              placarMandante,
              placarVisitante,
              status: 'finalizado',
            }
          : j
      ),
      sumulas: prev.sumulas.some((s) => s.jogoId === jogoId)
        ? prev.sumulas.map((s) => (s.jogoId === jogoId ? sumulaFinal : s))
        : [...prev.sumulas, sumulaFinal],
    }));
  };

  const handleReabrirSumula = (jogoId: string) => {
    const autorNome =
      loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente;
    commitStore((prev) => ({
      ...prev,
      classificacaoImportada: null,
      jogos: prev.jogos.map((j) =>
        j.id === jogoId ? { ...j, status: 'em_andamento' } : j
      ),
      sumulas: prev.sumulas.map((s) =>
        s.jogoId === jogoId
          ? {
              ...s,
              encerrada: false,
              periodoAtual: s.periodoAtual === 'encerrado' ? '2T' : s.periodoAtual,
              parada: true,
              cronometroIniciadoEm: null,
              historico: [
                ...(s.historico ?? []),
                {
                  id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  acao: 'reabriu' as const,
                  descricao: 'Súmula reaberta pela Direção',
                  autorNome,
                  autorId: loggedAssociado?.id,
                  dataHora: new Date().toISOString(),
                },
              ].slice(-60),
            }
          : s
      ),
    }));
  };

  const handleUpsertCalendarEvento = (dataIso: string, payload: Omit<CalendarioEvento, 'id'>) => {
    commitStore((prev) => {
      const existing = prev.calendario.find((ev) => ev.dataIso === dataIso);
      if (existing) {
        return {
          ...prev,
          calendario: prev.calendario.map((ev) =>
            ev.dataIso === dataIso ? { ...ev, ...payload } : ev
          ),
        };
      }
      return {
        ...prev,
        calendario: [...prev.calendario, { ...payload, id: `cal-${dataIso}` }],
      };
    });
  };

  const handleRegistrarCalendarioPresenca = (
    dataIso: string,
    associadoId: string,
    resposta: RespostaPresenca
  ) => {
    const registro: CalendarioPresencaRegistro = {
      id: `${dataIso}_${associadoId}`,
      dataIso,
      associadoId,
      resposta,
      atualizadoEm: new Date().toISOString(),
    };
    commitStore((prev) => {
      const list = prev.calendarioPresencas || [];
      const exists = list.some((p) => p.id === registro.id);
      const nextList = exists
        ? list.map((p) => (p.id === registro.id ? registro : p))
        : [...list, registro];
      return { ...prev, calendarioPresencas: nextList };
    });
  };

  const handleRegistrarVotoCraque = (
    jogoId: string,
    eleitorAssociadoId: string,
    candidatoAssociadoId: string
  ) => {
    const voto: VotoCraque = {
      id: `${jogoId}_${eleitorAssociadoId}`,
      jogoId,
      eleitorAssociadoId,
      candidatoAssociadoId,
      criadoEm: new Date().toISOString(),
    };
    setStore((prev) => ({
      ...prev,
      votosCraque: [...prev.votosCraque.filter((v) => v.id !== voto.id), voto],
    }));
    void pushVotoCraqueToFirestore(voto).then(() =>
      setPendingQueueCount(getOfflineQueueCount())
    );
  };

  const handleSubmitVotoCapitao = async (
    voto: VotoCapitaoRodada,
    token: string
  ): Promise<SubmitVoteFirestoreResult> => {
    if (nivelAcesso === 'convidado') {
      return {
        ok: false,
        status: 'permission_denied',
        message: 'Visitantes não podem registrar voto nesta votação.',
      };
    }

    const rawTipo = voto.eleitorTipo as string | undefined;
    const isGuestVote =
      rawTipo === 'convidado' ||
      rawTipo === 'associado' ||
      (!rawTipo && Boolean(voto.eleitorId?.startsWith('extra-')));

    let sanitizedVote: VotoCapitaoRodada;
    if (isGuestVote) {
      if (!voto.melhorJogadorId) {
        return {
          ok: false,
          status: 'error',
          message: 'Selecione o melhor jogador antes de confirmar.',
        };
      }
      if (!store.associados.some((a) => a.id === voto.melhorJogadorId)) {
        return {
          ok: false,
          status: 'error',
          message: 'O jogador escolhido não foi encontrado no cadastro.',
        };
      }
      sanitizedVote = {
        id: token || voto.id,
        rodada: voto.rodada,
        capitaoAssociadoId: voto.capitaoAssociadoId,
        eleitorId: voto.eleitorId,
        eleitorNome: voto.eleitorNome,
        eleitorTipo: 'convidado',
        timeId: voto.timeId || '',
        melhorJogadorId: voto.melhorJogadorId,
        enviadoEm: voto.enviadoEm,
      };
    } else {
      const linhaIds = Array.isArray(voto.linhaIds) ? voto.linhaIds : [];
      const uniquePlayers = new Set([voto.goleiroId, ...linhaIds].filter(Boolean));
      if (
        !voto.goleiroId ||
        linhaIds.length !== 6 ||
        uniquePlayers.size !== 7 ||
        !voto.melhorJogadorId ||
        !uniquePlayers.has(voto.melhorJogadorId)
      ) {
        return {
          ok: false,
          status: 'error',
          message: 'Monte 1 goleiro + 6 jogadores de linha e escolha o melhor entre eles.',
        };
      }
      sanitizedVote = {
        ...voto,
        id: token || voto.id,
        eleitorTipo: rawTipo === 'presidente' ? 'presidente' : 'capitao',
        linhaIds,
      };
    }

    const upsertVoteLocal = (saved: VotoCapitaoRodada) => {
      setStore((prev) => {
        const list = prev.votosCapitaes || [];
        const filtered = list.filter(
          (v) =>
            !(
              v.rodada === saved.rodada &&
              ((v.eleitorId && saved.eleitorId && v.eleitorId === saved.eleitorId) ||
                v.capitaoAssociadoId === saved.capitaoAssociadoId ||
                v.id === saved.id)
            )
        );
        return {
          ...prev,
          votosCapitaes: [...filtered, saved],
        };
      });
    };

    const res = await submitVotoSelecaoToFirestore({
      token,
      voto: sanitizedVote,
      isGuest: isGuestVote,
    });

    if (res.ok && res.status === 'confirmed') {
      upsertVoteLocal(res.voto);
      return res;
    }

    if (!res.ok && res.status === 'already_voted' && res.existingVote) {
      upsertVoteLocal(res.existingVote);
      return res;
    }

    if (!res.ok && res.status === 'pending_offline') {
      const originalWait = res.waitForServerConfirm;
      return {
        ...res,
        waitForServerConfirm: async () => {
          const confirmRes = await originalWait();
          if (confirmRes.confirmed) {
            upsertVoteLocal(res.voto);
          }
          return confirmRes;
        },
      };
    }

    return res;
  };

  const handleUpdateSelecaoPrazo = (rodada: number, next: VotacaoPrazoConfig) => {
    if (!isYuri) return;
    const encerradoAgora = Boolean(
      next.encerrada || (next.encerraEm && Date.parse(next.encerraEm) <= Date.now())
    );
    const prev = storeRef.current;
    let nextRevelacoes = prev.revelacoesRodada || [];
    if (encerradoAgora) {
      const rVotes = (prev.votosCapitaes || []).filter((v) => v.rodada === rodada);
      if (rVotes.length > 0) {
        const computed = calcularResultadoSelecaoLivre({
          rodada,
          votos: rVotes,
          associados: prev.associados,
          jogos: prev.jogos,
          eventos: prev.eventos,
          sumulas: prev.sumulas,
        });
        if (
          computed.melhorJogadorId ||
          (computed.goleiroId && computed.linhaIds.length === 6)
        ) {
          const existingRev = nextRevelacoes.find((x) => x.rodada === rodada);
          const aggregatedRev: RevelacaoRodada = {
            rodada,
            revelada: next.encerrada ? true : existingRev?.revelada ?? true,
            reveladaEm: existingRev?.reveladaEm || new Date().toISOString(),
            melhorJogadorId: computed.melhorJogadorId,
            goleiroId: computed.goleiroId,
            linhaIds: computed.linhaIds,
            linhaEscalacao: computed.linhaEscalacao,
            melhorJogadorVotos: computed.melhorJogadorVotos,
            votosPorJogador: computed.votosPorJogador,
            observacao: existingRev?.observacao,
          };
          nextRevelacoes = [
            ...nextRevelacoes.filter((x) => x.rodada !== rodada),
            aggregatedRev,
          ];
        }
      }
    } else {
      // Ao reabrir prazo explicitamente, limpa ocultação manual anterior para permitir publicação ao encerrar
      nextRevelacoes = nextRevelacoes.filter((x) => !(x.rodada === rodada && x.revelada === false));
    }

    const nextStore: ClubStoreState = {
      ...prev,
      selecaoPrazos: {
        ...(prev.selecaoPrazos || {}),
        [rodada]: next,
      },
      revelacoesRodada: nextRevelacoes,
    };
    storeRef.current = nextStore;
    setStore(nextStore);
    void syncStoreToCloud(nextStore);

    if (isFirebaseAdmin && isOnline) {
      void runSyncEleitoresNow(nextStore);
    }
  };

  const handleAddEleitorExtra = (
    extra: Omit<EleitorExtraRodada, 'id' | 'token' | 'criadoEm'>
  ) => {
    if (!isYuri) return;
    const id = `extra-${extra.rodada}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const token = generateStrongVoterToken();
    const record: EleitorExtraRodada = {
      ...extra,
      id,
      token,
      criadoEm: new Date().toISOString(),
    };
    const tokenKey = `r${extra.rodada}_${id}`;

    const prev = storeRef.current;
    const nextStore: ClubStoreState = {
      ...prev,
      eleitoresExtras: [...(prev.eleitoresExtras || []), record],
      eleitoresTokens: {
        ...(prev.eleitoresTokens || {}),
        [tokenKey]: token,
      },
    };
    storeRef.current = nextStore;
    setStore(nextStore);

    if (isFirebaseAdmin && isOnline) {
      void saveVotacaoPrivadaTransaction((curr) => ({
        ...curr,
        eleitoresExtras: [...curr.eleitoresExtras.filter((e) => e.id !== id), record],
        eleitoresTokens: {
          ...curr.eleitoresTokens,
          [tokenKey]: token,
        },
      })).then(() => {
        void runSyncEleitoresNow(nextStore);
      });
    }
  };

  const handleRemoveEleitorExtra = (extraId: string, deleteVote: boolean) => {
    if (!isYuri) return;
    const current = storeRef.current;
    const extraTarget = (current.eleitoresExtras || []).find((e) => e.id === extraId);
    const tokenKey = extraTarget ? `r${extraTarget.rodada}_${extraId}` : '';
    const token =
      extraTarget?.token ||
      (tokenKey ? current.eleitoresTokens?.[tokenKey] || '' : '');

    const nextTokens = { ...(current.eleitoresTokens || {}) };
    if (tokenKey) delete nextTokens[tokenKey];
    const nextStore: ClubStoreState = {
      ...current,
      eleitoresExtras: (current.eleitoresExtras || []).filter((e) => e.id !== extraId),
      eleitoresTokens: nextTokens,
      votosCapitaes: deleteVote
        ? (current.votosCapitaes || []).filter((v) => v.eleitorId !== extraId)
        : current.votosCapitaes,
    };
    storeRef.current = nextStore;
    setStore(nextStore);

    if (isFirebaseAdmin && isOnline) {
      void saveVotacaoPrivadaTransaction((curr) => {
        const txTokens = { ...curr.eleitoresTokens };
        if (tokenKey) delete txTokens[tokenKey];
        return {
          ...curr,
          eleitoresExtras: curr.eleitoresExtras.filter((e) => e.id !== extraId),
          eleitoresTokens: txTokens,
        };
      }).then(async () => {
        if (token) {
          await deleteEleitorAndVoteFromFirestore(token, deleteVote);
        }
        void runSyncEleitoresNow(nextStore);
      });
    }
  };

  const handleAnnulVotoCapitao = async (
    voto: VotoCapitaoRodada,
    token: string,
    motivo: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isYuri) {
      return { ok: false, error: 'Apenas o Presidente pode anular votos.' };
    }
    const res = await annulVotoSelecaoByDirector({
      token,
      voto,
      anuladoPorNome:
        loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
      anuladoPorUid: firebaseUser?.uid,
      motivo,
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    setStore((prev) => ({
      ...prev,
      votosCapitaes: (prev.votosCapitaes || []).filter(
        (v) =>
          !(
            v.rodada === voto.rodada &&
            (v.id === voto.id ||
              (v.eleitorId && voto.eleitorId && v.eleitorId === voto.eleitorId) ||
              (v.capitaoAssociadoId &&
                voto.capitaoAssociadoId &&
                v.capitaoAssociadoId === voto.capitaoAssociadoId))
          )
      ),
      anulacoesVoto: res.registro
        ? [res.registro, ...(prev.anulacoesVoto || [])].slice(0, 200)
        : prev.anulacoesVoto,
    }));
    void handleRefreshVotosSelecao();
    return { ok: true };
  };

  const handleToggleMostrarVotosIndividuais = (rodada: number, show: boolean) => {
    if (!isYuri) return;
    commitStore((prev) => ({
      ...prev,
      mostrarVotosIndividuaisPorRodada: {
        ...(prev.mostrarVotosIndividuaisPorRodada || {}),
        [rodada]: show,
      },
    }));
  };

  const handleRevealRodada = (revelacao: RevelacaoRodada) => {
    if (!isYuri) return;
    commitStore((prev) => {
      const list = prev.revelacoesRodada || [];
      const filtered = list.filter((r) => r.rodada !== revelacao.rodada);
      return {
        ...prev,
        revelacoesRodada: [...filtered, revelacao],
      };
    });
  };

  const handleHideRevealRodada = (rodada: number) => {
    if (!isYuri) return;
    commitStore((prev) => {
      const list = prev.revelacoesRodada || [];
      const existing = list.find((r) => r.rodada === rodada);
      const hiddenEntry: RevelacaoRodada = {
        rodada,
        revelada: false,
        reveladaEm: existing?.reveladaEm || new Date().toISOString(),
        melhorJogadorId: existing?.melhorJogadorId || '',
        goleiroId: existing?.goleiroId || '',
        linhaIds: existing?.linhaIds || [],
        linhaEscalacao: existing?.linhaEscalacao,
        melhorJogadorVotos: existing?.melhorJogadorVotos,
        votosPorJogador: existing?.votosPorJogador,
        observacao: existing?.observacao,
      };
      return {
        ...prev,
        revelacoesRodada: [...list.filter((r) => r.rodada !== rodada), hiddenEntry],
      };
    });
  };

  const handleUpdateTime = (timeId: string, patch: Partial<TimeCampeonato>) => {
    const baseStore = storeRef.current;
    const predictedTimes = baseStore.times.map((t) => (t.id === timeId ? { ...t, ...patch } : t));
    const predictedCaptainIds = new Set(
      predictedTimes.map((t) => t.capitaoAssociadoId).filter((id): id is string => Boolean(id))
    );
    const nextUpdated: ClubStoreState = {
      ...baseStore,
      times: predictedTimes,
      associados:
        'capitaoAssociadoId' in patch
          ? baseStore.associados.map((a) => ({
              ...a,
              ehCapitao: predictedCaptainIds.has(a.id),
            }))
          : baseStore.associados,
    };

    commitStore((prev) => {
      const nextTimes = prev.times.map((t) => (t.id === timeId ? { ...t, ...patch } : t));
      const captainIds = new Set(
        nextTimes.map((t) => t.capitaoAssociadoId).filter((id): id is string => Boolean(id))
      );
      const nextAssocs =
        'capitaoAssociadoId' in patch
          ? prev.associados.map((a) => ({
              ...a,
              ehCapitao: captainIds.has(a.id),
            }))
          : prev.associados;
      return {
        ...prev,
        times: nextTimes,
        associados: nextAssocs,
      };
    });

    if ('capitaoAssociadoId' in patch && isFirebaseAdmin && isOnline) {
      void migrateAndEnsureVotacaoPrivadaTokens(nextUpdated).then(async (res) => {
        if (!res.ok) return;
        const withTokens: ClubStoreState = {
          ...nextUpdated,
          eleitoresTokens: res.data.eleitoresTokens,
          eleitoresExtras: res.data.eleitoresExtras,
          anulacoesVoto: res.data.anulacoesVoto,
        };
        applyingRemoteRef.current = true;
        setStore((prev) => ({
          ...prev,
          eleitoresTokens: res.data.eleitoresTokens,
          eleitoresExtras: res.data.eleitoresExtras,
          anulacoesVoto: res.data.anulacoesVoto,
        }));
        window.setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 50);
        await runSyncEleitoresNow(withTokens);
      });
    }
  };

  const handleUpdateParticipacao = (
    competenciaId: string,
    associadoId: string,
    patch: Partial<ParticipacaoMensal>
  ) => {
    let targetRecord: ParticipacaoMensal | null = null;
    commitStore((prev) => {
      const exists = prev.participacoesMensais.find(
        (p) => p.competenciaId === competenciaId && p.associadoId === associadoId
      );
      if (exists) {
        targetRecord = { ...exists, ...patch };
        return {
          ...prev,
          participacoesMensais: prev.participacoesMensais.map((p) =>
            p.id === exists.id ? targetRecord! : p
          ),
        };
      }
      targetRecord = {
        id: `part_${competenciaId}_${associadoId}`,
        competenciaId,
        associadoId,
        status: patch.status || 'pendente',
        ...patch,
      };
      return {
        ...prev,
        participacoesMensais: [...prev.participacoesMensais, targetRecord],
      };
    }, true);

    if (targetRecord) {
      void pushParticipacaoToFirestore(targetRecord);
    }
  };

  const handleUpdateFinanceiroConfig = (patch: Partial<FinanceiroConfig>) => {
    if (!isGestorFinanceiro) return;
    const nextCfg: FinanceiroConfig = {
      ...store.financeiroConfig,
      ...patch,
      atualizadoPor:
        loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
      atualizadoEm: new Date().toISOString(),
    };
    commitStore((prev) => ({
      ...prev,
      financeiroConfig: nextCfg,
    }));
    void pushFinanceiroConfigToFirestore(nextCfg);
  };

  const handleAddFinanceiroMovimento = (
    novo: Omit<FinanceiroMovimento, 'id' | 'criadoEm'>
  ) => {
    if (!isGestorFinanceiro) return;
    const valorNum = Number(novo.valor);
    if (!Number.isFinite(valorNum) || valorNum <= 0) return;
    const dataIso = (novo.data || getTodayIsoLocal()).slice(0, 10);
    if (isFutureDateIso(dataIso)) return;

    const record: FinanceiroMovimento = {
      ...novo,
      id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      valor: valorNum,
      data: dataIso,
      criadoPorId: novo.criadoPorId || loggedAssociado?.id,
      criadoPorNome:
        novo.criadoPorNome ||
        loggedAssociado?.apelido ||
        loggedAssociado?.nome ||
        store.configuracoes.presidente,
      criadoEm: new Date().toISOString(),
    };

    commitStore((prev) => ({
      ...prev,
      financeiroMovimentos: [record, ...(prev.financeiroMovimentos || [])],
    }));
    void pushFinanceiroMovimentoToFirestore(record);
  };

  const handleUpdateMemorial = (patch: Partial<MemorialData>) => {
    if (!isYuri) return;
    const nextMemorial: MemorialData = {
      ...store.memorial,
      ...patch,
      atualizadoEm: new Date().toISOString(),
    };
    commitStore((prev) => ({
      ...prev,
      memorial: nextMemorial,
    }));
    void pushMemorialToFirestore(nextMemorial);
  };

  const handleAddMemorialHomenagem = async (payload: {
    autorNome: string;
    mensagem: string;
  }) => {
    const cleanMsg = payload.mensagem.trim().slice(0, 280);
    if (!cleanMsg) return;
    const autorNome = (
      payload.autorNome.trim() ||
      loggedAssociado?.apelido ||
      loggedAssociado?.nome ||
      'Associado Baba da Chácara'
    ).slice(0, 120);

    if (isDiretoriaAtiva) {
      const nowIso = new Date().toISOString();
      const item: MemorialHomenagem = {
        id: `hom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        autorNome,
        autorAssociadoId: loggedAssociado?.id,
        mensagem: cleanMsg,
        dataIso: nowIso.slice(0, 10),
        status: 'aprovado',
        criadoEm: nowIso,
        moderadoPor: loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente,
        moderadoEm: nowIso,
      };
      commitStore((prev) => ({
        ...prev,
        memorialHomenagens: [item, ...(prev.memorialHomenagens || [])],
      }));
      void pushMemorialHomenagemToFirestore(item);
      return;
    }

    try {
      const res = await fetch('/api/memorial/homenagens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autorNome,
          autorAssociadoId: loggedAssociado?.id,
          mensagem: cleanMsg,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; homenagem?: MemorialHomenagem };
      if (res.ok && data.ok && data.homenagem) {
        const created = data.homenagem;
        setStore((prev) => ({
          ...prev,
          memorialHomenagens: [created, ...(prev.memorialHomenagens || [])],
        }));
        if (auth.currentUser) {
          void pushMemorialHomenagemToFirestore(created);
        }
        return;
      }
    } catch {
      // fallback local pendente
    }

    const nowIso = new Date().toISOString();
    const fallbackItem: MemorialHomenagem = {
      id: `hom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      autorNome,
      autorAssociadoId: loggedAssociado?.id,
      mensagem: cleanMsg,
      dataIso: nowIso.slice(0, 10),
      status: 'pendente',
      criadoEm: nowIso,
    };
    setStore((prev) => ({
      ...prev,
      memorialHomenagens: [fallbackItem, ...(prev.memorialHomenagens || [])],
    }));
  };

  const handleModerateMemorialHomenagem = (id: string, status: 'aprovado' | 'removido') => {
    if (!isDiretoriaAtiva) return;
    const nowIso = new Date().toISOString();
    const moderadoPor =
      loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente;
    let updatedItem: MemorialHomenagem | null = null;

    commitStore((prev) => {
      const nextList = (prev.memorialHomenagens || []).map((h) => {
        if (h.id !== id) return h;
        updatedItem = {
          ...h,
          status,
          moderadoPor,
          moderadoEm: nowIso,
        };
        return updatedItem;
      });
      return {
        ...prev,
        memorialHomenagens: nextList,
      };
    });

    if (updatedItem) {
      void pushMemorialHomenagemToFirestore(updatedItem);
    }
    void fetch('/api/memorial/homenagens/moderate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status, moderadoPor }),
    }).catch(() => {});
  };

  const handleTriggerPWA = async () => {
    const res = await triggerInstall();
    if (res === 'ios-guide' || res === 'unavailable') {
      setIosGuideToast(true);
      setTimeout(() => setIosGuideToast(false), 6000);
    }
  };

  const activeSumulaJogo = useMemo(
    () => (activeSumulaJogoId ? store.jogos.find((j) => j.id === activeSumulaJogoId) : null),
    [activeSumulaJogoId, store.jogos]
  );

  const renderNavIcon = (id: TabId, active: boolean) => {
    const cls = `w-5 h-5 ${
      active
        ? 'text-[#65A30D] dark:text-[#A3E635]'
        : 'text-slate-500 dark:text-slate-400'
    }`;
    if (id === 'inicio') return <Home className={cls} />;
    if (id === 'campeonato') return <Trophy className={cls} />;
    if (id === 'calendario') return <Calendar className={cls} />;
    if (id === 'pagamentos') return <Wallet className={cls} />;
    return <Shield className={cls} />;
  };

  // Modo Link Individual de Votação (?votarRodada=R&token=T) — sem necessidade de login
  if (standaloneParams) {
    const snap = standaloneState.snapshot || {};
    const snapTimes = (snap.times as TimeCampeonato[] | undefined) || store.times;
    const snapAssocs = (snap.associados as Associado[] | undefined) || store.associados;
    const snapJogos = (snap.jogos as Jogo[] | undefined) || store.jogos;
    const snapSumulas = (snap.sumulas as SumulaJogo[] | undefined) || store.sumulas;
    const snapEventos = (snap.eventos as JogoEvento[] | undefined) || store.eventos;
    const snapPrazos =
      (snap.selecaoPrazos as Record<number, VotacaoPrazoConfig> | undefined) ||
      store.selecaoPrazos ||
      {};
    const snapExtras =
      (snap.eleitoresExtras as EleitorExtraRodada[] | undefined) || store.eleitoresExtras || [];
    const snapRevelacoes =
      (snap.revelacoesRodada as RevelacaoRodada[] | undefined) || store.revelacoesRodada || [];

    const combinedVotes = standaloneState.existingVote ? [standaloneState.existingVote] : [];

    const isStandaloneGuest = standaloneState.voter?.tipo === 'convidado';

    return (
      <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#071716] text-slate-900 dark:text-slate-100">
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0C2422]/95 backdrop-blur-md border-b border-slate-200 dark:border-emerald-900/60">
          <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg shrink-0" />
              <div className="min-w-0">
                <span className="font-display text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                  Baba da Chácara
                </span>
                <span className="text-[10px] font-semibold text-[#65A30D] dark:text-[#A3E635] block">
                  {isStandaloneGuest
                    ? `Melhor Jogador · ${standaloneParams.rodada}ª Rodada`
                    : `Votação da ${standaloneParams.rodada}ª Rodada`}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Alternar tema claro e escuro"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#A3E635]" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="max-w-5xl mx-auto px-3 sm:px-6 py-5">
          {standaloneState.loading ? (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-300">
              Conectando ao Firestore e validando seu link individual de votação...
            </div>
          ) : standaloneState.error || !standaloneState.voter ? (
            <div className="bg-white dark:bg-[#0C2422] border border-red-500/40 rounded-2xl p-8 text-center space-y-4">
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                {standaloneState.error || 'Link de votação inválido ou removido.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadStandaloneVotingContext()}
                  className="inline-flex min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-800/70 text-slate-700 dark:text-slate-200 text-xs font-bold items-center cursor-pointer"
                >
                  Tentar de novo
                </button>
                <a
                  href="/"
                  className="inline-flex min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold items-center"
                >
                  Abrir aplicativo principal
                </a>
              </div>
            </div>
          ) : (
            <VotacaoCapitaesTab
              nivelAcesso="associado"
              loggedAssociado={null}
              isYuri={false}
              times={snapTimes}
              jogos={snapJogos}
              associados={snapAssocs}
              sumulas={snapSumulas}
              eventos={snapEventos}
              votosCapitaes={combinedVotes}
              revelacoesRodada={snapRevelacoes}
              selecaoPrazos={snapPrazos}
              eleitoresExtras={snapExtras}
              eleitoresTokens={store.eleitoresTokens || {}}
              mostrarVotosIndividuaisPorRodada={{}}
              standaloneVoter={standaloneState.voter}
              onSubmitVotoCapitao={async (voto, token) => {
                const isGuestVote = standaloneState.voter?.tipo === 'convidado';
                const res = await submitVotoSelecaoToFirestore({
                  token: token || standaloneParams.token,
                  voto,
                  isGuest: isGuestVote,
                });
                if (res.ok && res.status === 'confirmed') {
                  setStandaloneState((prev) => ({ ...prev, existingVote: res.voto }));
                } else if (!res.ok && res.status === 'already_voted' && res.existingVote) {
                  setStandaloneState((prev) => ({ ...prev, existingVote: res.existingVote }));
                } else if (!res.ok && res.status === 'pending_offline') {
                  const originalWait = res.waitForServerConfirm;
                  return {
                    ...res,
                    waitForServerConfirm: async () => {
                      const confirmRes = await originalWait();
                      if (confirmRes.confirmed) {
                        setStandaloneState((prev) => ({ ...prev, existingVote: res.voto }));
                      }
                      return confirmRes;
                    },
                  };
                }
                return res;
              }}
              onUpdateSelecaoPrazo={() => {}}
              onAddEleitorExtra={() => {}}
              onRemoveEleitorExtra={() => {}}
              onToggleMostrarVotosIndividuais={() => {}}
              onRevealRodada={() => {}}
              onHideRevealRodada={() => {}}
              onSelectAssociado={() => {}}
            />
          )}
        </main>
      </div>
    );
  }

  // Bloqueio da tela inicial até selecionar o perfil e confirmar a senha padrão 987654321
  const sessaoValida =
    session &&
    (session.tipo !== 'direcao' || (loggedAssociado && isYuriDirecao(loggedAssociado)));

  if (!sessaoValida) {
    return (
      <AuthGate
        associados={store.associados}
        initialProfileHint={initialProfileHint}
        onLoginSuccess={(nextSession) => {
          setSession(nextSession);
          setActiveTab(nextSession.tipo === 'convidado' ? 'campeonato' : 'inicio');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F6F8F7] dark:bg-[#071716] text-slate-900 dark:text-slate-100">
      {/* Desktop Lean Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-[#0C2422] border-r border-slate-200 dark:border-emerald-900/60 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200 dark:border-emerald-900/60">
          <img src="/icon.svg" alt="" className="w-8 h-8 rounded-lg shrink-0" />
          <div className="min-w-0">
            <span className="font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-white block truncate">
              Baba da Chácara
            </span>
            <span className="text-[10px] font-semibold text-[#65A30D] dark:text-[#A3E635] block">
              {store.campeonatoAtual.rotuloEdicao} · 2026
            </span>
          </div>
        </div>

        <nav aria-label="Navegação lateral" className="flex-1 px-3 py-4 space-y-1">
          {visibleNavItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] border border-[#A3E635]/40'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#112E2B]'
                }`}
              >
                {renderNavIcon(item.id, active)}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-emerald-900/60 space-y-2">
          <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-[11px]">
            <p className="font-bold text-slate-800 dark:text-white truncate">
              {loggedAssociado
                ? loggedAssociado.apelido || loggedAssociado.nome
                : nivelAcesso === 'convidado'
                ? 'Acesso Convidado'
                : 'Acesso Associado'}
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              {nivelAcesso === 'direcao'
                ? 'Diretoria / Súmula'
                : nivelAcesso === 'convidado'
                ? 'Campeonato e Calendário'
                : 'Associado (Consulta)'}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Compact Top Header Bar */}
        <header className="sticky top-0 z-20 bg-white/90 dark:bg-[#071716]/90 backdrop-blur-md border-b border-slate-200 dark:border-emerald-900/60">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg md:hidden shrink-0" />
              <span className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white md:hidden truncate">
                Baba da Chácara
              </span>

              {/* Indicador de Sincronização em Tempo Real */}
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  syncStatus === 'live'
                    ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635]'
                    : syncStatus === 'syncing'
                    ? 'bg-amber-400/15 border-amber-400/40 text-amber-600 dark:text-amber-300'
                    : 'bg-slate-200 dark:bg-[#112E2B] border-slate-300 dark:border-emerald-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                {syncStatus === 'offline' ? (
                  <WifiOff className="w-3 h-3 shrink-0" />
                ) : (
                  <Wifi className="w-3 h-3 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {syncStatus === 'live'
                    ? `Ao vivo • atualizado ${lastUpdatedLabel}`
                    : syncStatus === 'syncing'
                    ? 'Sincronizando…'
                    : `Offline${pendingQueueCount > 0 ? ` (${pendingQueueCount} na fila)` : ''}`}
                </span>
                <span className="sm:hidden">
                  {syncStatus === 'live' ? 'Ao vivo' : syncStatus === 'syncing' ? 'Sincr.' : 'Offline'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!pwaInstalled && (
                <button
                  type="button"
                  onClick={handleTriggerPWA}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Instalar app</span>
                </button>
              )}

              {isYuri && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifDropdownOpen((prev) => !prev)}
                    aria-label="Notificações da votação"
                    className="relative min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    {voteNotifications.some((n) => !n.read) && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#A3E635] text-[#071716] text-[10px] font-extrabold flex items-center justify-center">
                        {voteNotifications.filter((n) => !n.read).length}
                      </span>
                    )}
                  </button>

                  {notifDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-2xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800/70 shadow-2xl z-40 overflow-hidden">
                      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-extrabold text-slate-900 dark:text-white">
                          Notificações da Votação
                        </span>
                        <div className="flex items-center gap-2">
                          {voteNotifications.some((n) => !n.read) && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoteNotifications((prev) => {
                                  const next = prev.map((n) => ({ ...n, read: true }));
                                  try {
                                    localStorage.setItem(PRESIDENT_NOTIFS_KEY, JSON.stringify(next));
                                  } catch {
                                    // ignore
                                  }
                                  return next;
                                });
                              }}
                              className="text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
                            >
                              Marcar lidas
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setNotifDropdownOpen(false)}
                            aria-label="Fechar notificações"
                            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-emerald-900/40">
                        {voteNotifications.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                            Nenhum voto registrado ainda.
                          </div>
                        ) : (
                          voteNotifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                setVoteNotifications((prev) => {
                                  const next = prev.map((item) =>
                                    item.id === n.id ? { ...item, read: true } : item
                                  );
                                  try {
                                    localStorage.setItem(PRESIDENT_NOTIFS_KEY, JSON.stringify(next));
                                  } catch {
                                    // ignore
                                  }
                                  return next;
                                });
                                setActiveTab('campeonato');
                                setCampSubTab('votacao');
                                setNotifDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 text-xs transition-colors cursor-pointer hover:bg-slate-50 dark:hover:bg-[#112E2B] ${
                                n.read ? 'opacity-75' : 'bg-[#A3E635]/5'
                              }`}
                            >
                              <p className="font-semibold text-slate-900 dark:text-white leading-snug">
                                {n.message}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {new Date(n.timestampIso).toLocaleString('pt-BR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                aria-label="Alternar tema claro e escuro"
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-[#A3E635]" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                aria-label="Perfil de Acesso"
                title={
                  loggedAssociado
                    ? loggedAssociado.nome
                    : nivelAcesso === 'convidado'
                    ? 'Convidado'
                    : 'Associado'
                }
                className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  nivelAcesso === 'direcao'
                    ? 'bg-[#A3E635]/15 border-[#A3E635]/50 text-[#65A30D] dark:text-[#A3E635]'
                    : 'bg-slate-100 dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                {nivelAcesso === 'direcao' ? (
                  <Unlock className="w-3.5 h-3.5" />
                ) : (
                  <UserRound className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline max-w-[120px] truncate">
                  {nivelAcesso === 'direcao'
                    ? loggedAssociado?.apelido || 'Diretoria'
                    : nivelAcesso === 'convidado'
                    ? 'Convidado'
                    : 'Associado'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMaisModalOpen(true)}
                aria-label="Mais opções"
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline">Mais</span>
              </button>
            </div>
          </div>
        </header>

        {isYuri && activeVoteToasts.length > 0 && (
          <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-32px)] pointer-events-none">
            {activeVoteToasts.map((toast) => (
              <div
                key={toast.id}
                className="pointer-events-auto rounded-2xl bg-[#0C2422] border border-[#A3E635]/60 text-white px-4 py-3 shadow-2xl flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold leading-snug">{toast.message}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('campeonato');
                      setCampSubTab('votacao');
                      setActiveVoteToasts((prev) => prev.filter((t) => t.id !== toast.id));
                    }}
                    className="text-[11px] font-bold text-[#A3E635] mt-1 cursor-pointer"
                  >
                    Abrir painel da votação →
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveVoteToasts((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  aria-label="Fechar aviso"
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {iosGuideToast && (
          <div className="max-w-6xl mx-auto w-full px-4 pt-3">
            <div className="p-3 rounded-xl bg-[#0C2422] border border-[#A3E635]/50 text-white text-xs flex items-center justify-between gap-2">
              <span>
                Para instalar no iPhone/iPad: toque em <strong>Compartilhar</strong> no Safari e depois em <strong>&quot;Adicionar à Tela de Início&quot;</strong>.
              </span>
              <button
                type="button"
                onClick={() => setIosGuideToast(false)}
                className="text-[#A3E635] font-bold cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 pb-24 md:pb-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              {activeTab === 'inicio' && nivelAcesso !== 'convidado' && (
                <HubInicio
                  nivelAcesso={nivelAcesso}
                  currentUser={loggedAssociado}
                  configuracoes={store.configuracoes}
                  campeonato={store.campeonatoAtual}
                  times={store.times}
                  jogos={store.jogos}
                  sumulas={store.sumulas}
                  eventos={store.eventos}
                  classificacao={classificacao}
                  associados={store.associados}
                  competenciaAtiva={competenciaAtiva}
                  participacoesMensais={
                    nivelAcesso === 'direcao'
                      ? store.participacoesMensais
                      : loggedAssociado
                      ? store.participacoesMensais.filter(
                          (p) => p.associadoId === loggedAssociado.id
                        )
                      : []
                  }
                  onNavigate={handleNavigate}
                  onNavigateClubeAssociados={() => {
                    setClubeSubTab('associados');
                    setActiveTab('clube');
                  }}
                  onApproveAssociado={(id: string) =>
                    commitStore(
                      (prev) => ({
                        ...prev,
                        associados: prev.associados.map((a) =>
                          a.id === id
                            ? { ...a, status: 'ativo', aprovado: true, perfil: 'associado' }
                            : a
                        ),
                      }),
                      true
                    )
                  }
                  onUpdateParticipacao={handleUpdateParticipacao}
                  onUpdateConfig={(patch: Partial<ConfiguracoesAssociacao>) =>
                    commitStore((prev) => ({
                      ...prev,
                      configuracoes: { ...prev.configuracoes, ...patch },
                    }))
                  }
                  onOpenSumula={openSumula}
                  onSelectAssociado={setSelectedAssociado}
                />
              )}

              {activeTab === 'campeonato' && (
                <CampeonatoAtual
                  subTab={campSubTab}
                  onChangeSubTab={setCampSubTab}
                  nivelAcesso={nivelAcesso}
                  loggedAssociado={loggedAssociado}
                  isYuri={isYuri}
                  isFirebaseAdmin={isFirebaseAdmin}
                  votosSelecaoSyncStatus={votosSelecaoSyncStatus}
                  syncedEleitorTokens={syncedEleitorTokens}
                  eleitoresSyncStatus={eleitoresSyncStatus}
                  anulacoesVoto={store.anulacoesVoto || []}
                  campeonato={store.campeonatoAtual}
                  times={store.times}
                  jogos={store.jogos}
                  associados={store.associados}
                  elencoJogadores={store.elencoJogadores}
                  sumulas={store.sumulas}
                  eventos={store.eventos}
                  golsLegacy={store.gols}
                  votosCraque={store.votosCraque}
                  votosCapitaes={store.votosCapitaes || []}
                  revelacoesRodada={store.revelacoesRodada || []}
                  selecaoPrazos={store.selecaoPrazos || {}}
                  eleitoresExtras={store.eleitoresExtras || []}
                  eleitoresTokens={store.eleitoresTokens || {}}
                  mostrarVotosIndividuaisPorRodada={
                    store.mostrarVotosIndividuaisPorRodada || {}
                  }
                  melhoresPorJogador={melhoresPorJogador}
                  disciplinaConfig={store.disciplinaConfig}
                  classificacao={classificacao}
                  explicacoesDesempate={explicacoesDesempate}
                  onUpdateCampeonato={(patch: Partial<Campeonato>) =>
                    commitStore((prev) => ({
                      ...prev,
                      campeonatoAtual: { ...prev.campeonatoAtual, ...patch },
                    }))
                  }
                  onUpdateTime={handleUpdateTime}
                  onUpdateJogo={(jogoId: string, patch: Partial<Jogo>) =>
                    commitStore((prev) => ({
                      ...prev,
                      classificacaoImportada: null,
                      jogos: prev.jogos.map((j) => (j.id === jogoId ? { ...j, ...patch } : j)),
                    }))
                  }
                  onRegenerarTabela={() =>
                    commitStore((prev) => ({
                      ...prev,
                      classificacaoImportada: null,
                      jogos: gerarTabelaTurnoReturno(prev.times, prev.campeonatoAtual.id),
                    }))
                  }
                  onOpenSumula={openSumula}
                  onUpdateDisciplinaConfig={(patch: Partial<DisciplinaConfig>) =>
                    commitStore((prev) => ({
                      ...prev,
                      disciplinaConfig: { ...prev.disciplinaConfig, ...patch },
                    }))
                  }
                  onSubmitVotoCapitao={handleSubmitVotoCapitao}
                  onRefreshVotos={handleRefreshVotosSelecao}
                  onSyncEleitoresAgora={() => runSyncEleitoresNow(storeRef.current)}
                  onOpenDiagnostico={isDiretoriaAtiva ? () => setDiagModalOpen(true) : undefined}
                  onConnectDirecao={handleConnectDirecao}
                  onUpdateSelecaoPrazo={handleUpdateSelecaoPrazo}
                  onAddEleitorExtra={handleAddEleitorExtra}
                  onRemoveEleitorExtra={handleRemoveEleitorExtra}
                  onAnnulVotoCapitao={handleAnnulVotoCapitao}
                  onToggleMostrarVotosIndividuais={handleToggleMostrarVotosIndividuais}
                  onRevealRodada={handleRevealRodada}
                  onHideRevealRodada={handleHideRevealRodada}
                  onSelectAssociado={setSelectedAssociado}
                  onOpenCopaFacil={isDiretoriaAtiva ? () => setCopaFacilOpen(true) : undefined}
                />
              )}

              {activeTab === 'calendario' && (
                <CalendarioTab
                  nivelAcesso={nivelAcesso}
                  eventos={store.calendario}
                  associados={store.associados}
                  calendarioPresencas={store.calendarioPresencas || []}
                  presencaPrazos={store.presencaPrazos || {}}
                  onUpdatePresencaPrazo={(dataIso: string, next: VotacaoPrazoConfig) =>
                    commitStore((prev) => ({
                      ...prev,
                      presencaPrazos: {
                        ...(prev.presencaPrazos || {}),
                        [dataIso]: next,
                      },
                    }))
                  }
                  onUpsertEvento={handleUpsertCalendarEvento}
                  onDeleteEvento={(id: string) =>
                    commitStore((prev) => ({
                      ...prev,
                      calendario: prev.calendario.filter((ev) => ev.id !== id),
                    }))
                  }
                  onRegistrarPresencaData={handleRegistrarCalendarioPresenca}
                />
              )}

              {activeTab === 'pagamentos' && nivelAcesso !== 'convidado' && (
                <FinanceiroTab
                  nivelAcesso={nivelAcesso}
                  isYuri={isYuri}
                  isGestorFinanceiro={isGestorFinanceiro}
                  loggedAssociado={loggedAssociado}
                  configuracoes={store.configuracoes}
                  campeonatoAtual={store.campeonatoAtual}
                  associados={store.associados}
                  pagamentos={
                    isGestorFinanceiro
                      ? store.pagamentos
                      : loggedAssociado
                      ? store.pagamentos.filter((p) => p.associadoId === loggedAssociado.id)
                      : []
                  }
                  competencias={store.competencias}
                  participacoesMensais={
                    isGestorFinanceiro
                      ? store.participacoesMensais
                      : loggedAssociado
                      ? store.participacoesMensais.filter(
                          (p) => p.associadoId === loggedAssociado.id
                        )
                      : []
                  }
                  financeiroConfig={
                    isGestorFinanceiro
                      ? store.financeiroConfig
                      : { ...INITIAL_STATE.financeiroConfig, saldoInicial: 0 }
                  }
                  financeiroMovimentos={isGestorFinanceiro ? store.financeiroMovimentos : []}
                  financeiroResumoPublico={store.financeiroResumoPublico}
                  onUpdateConfig={(patch: Partial<ConfiguracoesAssociacao>) =>
                    commitStore((prev) => ({
                      ...prev,
                      configuracoes: { ...prev.configuracoes, ...patch },
                    }))
                  }
                  onUpdateCompetencia={(id: string, patch: Partial<CompetenciaMensal>) =>
                    commitStore((prev) => ({
                      ...prev,
                      competencias: prev.competencias.map((c) =>
                        c.id === id ? { ...c, ...patch } : c
                      ),
                    }))
                  }
                  onUpdateParticipacao={handleUpdateParticipacao}
                  onAddPagamento={(novo: Omit<Pagamento, 'id'>) =>
                    commitStore(
                      (prev) => ({
                        ...prev,
                        pagamentos: [{ ...novo, id: `pag-${Date.now()}` }, ...prev.pagamentos],
                      }),
                      true
                    )
                  }
                  onUpdatePagamento={(id: string, patch: Partial<Pagamento>) =>
                    commitStore(
                      (prev) => ({
                        ...prev,
                        pagamentos: prev.pagamentos.map((p) =>
                          p.id === id ? { ...p, ...patch } : p
                        ),
                      }),
                      true
                    )
                  }
                  onUpdateFinanceiroConfig={handleUpdateFinanceiroConfig}
                  onAddMovimento={handleAddFinanceiroMovimento}
                  onSelectAssociado={setSelectedAssociado}
                />
              )}

              {activeTab === 'clube' && nivelAcesso !== 'convidado' && (
                <div className="space-y-5">
                  {/* Banner de Acesso Rápido ao Memorial Bolt */}
                  {clubeSubTab !== 'memorial' && (
                    <button
                      type="button"
                      onClick={() => setClubeSubTab('memorial')}
                      className="w-full rounded-2xl bg-[#10161B] hover:bg-[#161F26] border border-[#C9A227]/40 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#C9A227]/15 border border-[#C9A227]/40 flex items-center justify-center shrink-0">
                          <Star className="w-4 h-4 text-[#D4AF37]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-white truncate">
                            ★ Memorial · Vinícius &quot;Bolt&quot; Moreira
                          </p>
                          <p className="text-[11px] text-[#E7D494]/80 truncate">
                            Homenagem eterna, história da Copa Vinícius Moreira e mural do clube
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[#D4AF37] shrink-0">
                        Abrir →
                      </span>
                    </button>
                  )}

                  {/* Sub-abas da aba Clube */}
                  <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-2 flex items-center gap-1.5 overflow-x-auto">
                    {(
                      [
                        {
                          id: 'associados',
                          label: `Associados (${
                            nivelAcesso === 'direcao'
                              ? store.associados.length
                              : store.associados.filter(isAssociadoAprovado).length
                          })`,
                          icon: Users,
                        },
                        { id: 'campeoes', label: 'Campeões & RECOPA', icon: Trophy },
                        { id: 'historia', label: 'História & Config', icon: Award },
                        { id: 'memorial', label: 'Memorial Bolt', icon: Star },
                      ] as const
                    ).map((sub) => {
                      const active = clubeSubTab === sub.id;
                      const Icon = sub.icon;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setClubeSubTab(sub.id)}
                          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? sub.id === 'memorial'
                                ? 'bg-[#C9A227] text-[#0B0F13]'
                                : 'bg-[#A3E635] text-[#071716]'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#112E2B]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {clubeSubTab === 'associados' && (
                    <AssociadosTab
                      nivelAcesso={nivelAcesso}
                      associados={store.associados}
                      times={store.times}
                      onAddAssociado={(novo: Omit<Associado, 'id'>) =>
                        commitStore(
                          (prev) => ({
                            ...prev,
                            associados: [
                              { ...novo, id: `assoc-${Date.now()}` },
                              ...prev.associados,
                            ],
                          }),
                          true
                        )
                      }
                      onUpdateAssociado={(id: string, patch: Partial<Associado>) =>
                        commitStore(
                          (prev) => ({
                            ...prev,
                            associados: prev.associados.map((a) =>
                              a.id === id ? { ...a, ...patch } : a
                            ),
                          }),
                          true
                        )
                      }
                      onSelectAssociado={setSelectedAssociado}
                    />
                  )}

                  {(clubeSubTab === 'campeoes' || clubeSubTab === 'historia') && (
                    <CampeoesHistoria
                      nivelAcesso={nivelAcesso}
                      configuracoes={store.configuracoes}
                      campeoes={store.campeoesHistoricos}
                      recopas={store.recopas}
                      onUpdateConfig={(patch: Partial<ConfiguracoesAssociacao>) =>
                        commitStore((prev) => ({
                          ...prev,
                          configuracoes: { ...prev.configuracoes, ...patch },
                        }))
                      }
                      onAddCampeao={(novo: Omit<CampeaoHistorico, 'id'>) =>
                        commitStore((prev) => ({
                          ...prev,
                          campeoesHistoricos: [
                            { ...novo, id: `hist-${Date.now()}` },
                            ...prev.campeoesHistoricos,
                          ],
                        }))
                      }
                      onUpdateCampeao={(id: string, patch: Partial<CampeaoHistorico>) =>
                        commitStore((prev) => ({
                          ...prev,
                          campeoesHistoricos: prev.campeoesHistoricos.map((c) =>
                            c.id === id ? { ...c, ...patch } : c
                          ),
                        }))
                      }
                      onDeleteCampeao={(id: string) =>
                        commitStore((prev) => ({
                          ...prev,
                          campeoesHistoricos: prev.campeoesHistoricos.filter((c) => c.id !== id),
                        }))
                      }
                      onAddRecopa={(nova: Omit<RecopaEdicao, 'id'>) =>
                        commitStore((prev) => ({
                          ...prev,
                          recopas: [{ ...nova, id: `recopa-${Date.now()}` }, ...prev.recopas],
                        }))
                      }
                      onUpdateRecopa={(id: string, patch: Partial<RecopaEdicao>) =>
                        commitStore((prev) => ({
                          ...prev,
                          recopas: prev.recopas.map((r) => (r.id === id ? { ...r, ...patch } : r)),
                        }))
                      }
                    />
                  )}

                  {clubeSubTab === 'memorial' && (
                    <MemorialSection
                      nivelAcesso={nivelAcesso}
                      isYuri={isYuri}
                      loggedAssociado={loggedAssociado}
                      memorial={store.memorial}
                      homenagens={store.memorialHomenagens}
                      campeoesHistoricos={store.campeoesHistoricos}
                      campeonatoAtual={store.campeonatoAtual}
                      onUpdateMemorial={handleUpdateMemorial}
                      onAddHomenagem={handleAddMemorialHomenagem}
                      onModerateHomenagem={handleModerateMemorialHomenagem}
                    />
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Fixed Bottom Bar */}
      <nav
        aria-label="Navegação mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0C2422]/95 backdrop-blur-md border-t border-slate-200 dark:border-emerald-900/70"
      >
        <div
          className={`grid h-[62px] ${
            visibleNavItems.length === 5
              ? 'grid-cols-5'
              : visibleNavItems.length === 4
              ? 'grid-cols-4'
              : 'grid-cols-2'
          }`}
        >
          {visibleNavItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="flex flex-col items-center justify-center min-h-[44px] px-1 cursor-pointer"
              >
                {renderNavIcon(item.id, active)}
                <span
                  className={`text-[10px] tracking-tight mt-1 ${
                    active
                      ? 'font-bold text-[#65A30D] dark:text-[#A3E635]'
                      : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modais Globais */}
      {activeSumulaJogo && (
        <SumulaModal
          open={Boolean(activeSumulaJogo)}
          onClose={closeSumula}
          nivelAcesso={nivelAcesso}
          operadorNome={
            loggedAssociado?.apelido || loggedAssociado?.nome || store.configuracoes.presidente
          }
          operadorId={loggedAssociado?.id}
          campeonato={store.campeonatoAtual}
          jogo={activeSumulaJogo}
          mandante={
            store.times.find((t) => t.id === activeSumulaJogo.timeMandanteId) || store.times[0]
          }
          visitante={
            store.times.find((t) => t.id === activeSumulaJogo.timeVisitanteId) || store.times[1]
          }
          sumula={
            store.sumulas.find((s) => s.jogoId === activeSumulaJogo.id) || {
              jogoId: activeSumulaJogo.id,
              arbitro: store.configuracoes.presidente,
              local: activeSumulaJogo.local || store.campeonatoAtual.localPadrao,
              dataHora: activeSumulaJogo.rotuloData,
              duracaoTempoMin: 20,
              periodoAtual: 'nao_iniciado',
              cronometroIniciadoEm: null,
              segundosAcumulados: 0,
              escalacaoMandanteIds: [],
              escalacaoVisitanteIds: [],
              observacoesArbitro: '',
              encerrada: activeSumulaJogo.status === 'finalizado',
            }
          }
          eventosJogo={store.eventos.filter((e) => e.jogoId === activeSumulaJogo.id)}
          associados={store.associados}
          suspensosIds={suspensosIds}
          votosJogo={store.votosCraque.filter((v) => v.jogoId === activeSumulaJogo.id)}
          onSaveSumula={handleSaveSumula}
          onGravarESair={handleGravarESairSumula}
          onDesfazerInicio={handleDesfazerInicioSumula}
          onCancelarPartidaZero={handleCancelarPartidaZero}
          onAdiarJogo={handleAdiarJogo}
          onRestoreBaseline={handleRestoreBaselineSumula}
          onAddEvento={handleAddEvento}
          onDeleteEvento={handleDeleteEvento}
          onUndoLastEvento={handleUndoLastEvento}
          onEncerrarSumula={handleEncerrarSumula}
          onReabrirSumula={handleReabrirSumula}
          onRegistrarVotoCraque={handleRegistrarVotoCraque}
          onSelectAssociado={setSelectedAssociado}
        />
      )}

      <AssociadoPerfilModal
        key={selectedAssociado?.id || 'closed'}
        associado={
          selectedAssociado
            ? store.associados.find((a) => a.id === selectedAssociado.id) || selectedAssociado
            : null
        }
        onClose={() => setSelectedAssociado(null)}
        stats={selectedAssociado ? statsMap[selectedAssociado.id] : undefined}
        time={
          selectedAssociado?.timeId
            ? store.times.find((t) => t.id === selectedAssociado.timeId)
            : undefined
        }
        nivelAcesso={nivelAcesso}
        currentUserId={loggedAssociado?.id}
        campeonatoAtualRotulo={`${store.campeonatoAtual.rotuloEdicao} (${store.campeonatoAtual.tema})`}
        campeoesHistoricos={store.campeoesHistoricos}
        onUpdateAssociado={(id, patch) =>
          commitStore(
            (prev) => ({
              ...prev,
              associados: prev.associados.map((a) => (a.id === id ? { ...a, ...patch } : a)),
            }),
            true
          )
        }
      />

      <AuthDirecaoModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        nivelAcesso={nivelAcesso}
        currentUser={loggedAssociado}
        isYuri={isYuri}
        financeiroConfig={store.financeiroConfig}
        onUpdateFinanceiroConfig={handleUpdateFinanceiroConfig}
        firebaseUser={firebaseUser}
        isFirebaseAdmin={isFirebaseAdmin}
        onLogoutAccount={() => {
          setSession(null);
          setActiveTab('inicio');
        }}
        onUpdatePasswordHash={(associadoId, senhaHash) =>
          commitStore(
            (prev) => ({
              ...prev,
              associados: prev.associados.map((a) =>
                a.id === associadoId ? { ...a, senhaHash } : a
              ),
            }),
            true
          )
        }
      />

      <MaisMenuModal
        open={maisModalOpen}
        onClose={() => setMaisModalOpen(false)}
        nivelAcesso={nivelAcesso}
        store={store}
        onImportBackup={(next) => {
          const hydrated = hydrateStore(next);
          commitStore(() => hydrated, true);
        }}
        onResetDemo={() => {
          localStorage.removeItem(STORAGE_KEY_V2);
          localStorage.removeItem(STORAGE_KEY_V1);
          commitStore(() => INITIAL_STATE, true);
        }}
        onOpenSql={() => setSqlModalOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenDiagnostico={isDiretoriaAtiva ? () => setDiagModalOpen(true) : undefined}
        onOpenMemorial={
          nivelAcesso !== 'convidado'
            ? () => {
                setClubeSubTab('memorial');
                setActiveTab('clube');
              }
            : undefined
        }
        onOpenCopaFacil={isDiretoriaAtiva ? () => setCopaFacilOpen(true) : undefined}
        onTriggerPWAInstall={handleTriggerPWA}
        pwaInstalled={pwaInstalled}
      />

      <DiagnosticoFirebaseModal
        open={diagModalOpen}
        onClose={() => setDiagModalOpen(false)}
        isDirecao={isDiretoriaAtiva}
        expectedEleitoresCount={
          (() => {
            const rounds = getAllVotacaoRounds(store);
            const caps = getCapitaesObrigatoriosDosTimes(store.times, store.associados);
            const isPresCap = caps.some((c) => c.associado.id === 'assoc-of-01');
            const autoPerRound = caps.length + (isPresCap ? 0 : 1);
            return rounds.length * autoPerRound + (store.eleitoresExtras || []).length;
          })()
        }
        onSyncEleitoresAgora={() => runSyncEleitoresNow(storeRef.current)}
        publicStoreForRepair={store}
      />

      <ImportarCopaFacilModal
        open={copaFacilOpen}
        onClose={() => setCopaFacilOpen(false)}
        nivelAcesso={nivelAcesso}
        store={store}
        hasBackup={Boolean(copaBackupStore)}
        onApplyImport={(nextStore) => {
          setCopaBackupStore(store);
          const hydrated = hydrateStore(nextStore);
          commitStore(() => hydrated, true);
        }}
        onUndoImport={() => {
          if (!copaBackupStore) return;
          const restored = hydrateStore(copaBackupStore);
          commitStore(() => restored, true);
          setCopaBackupStore(null);
        }}
      />

      <SqlSchemaModal open={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
    </div>
  );
}
