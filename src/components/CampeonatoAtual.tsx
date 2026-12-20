import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  HelpCircle,
  Loader2,
  LogIn,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  UserMinus,
  X,
  Zap,
} from 'lucide-react';
import {
  Associado,
  CalendarioPresencaRegistro,
  CampeaoHistorico,
  Campeonato,
  CampeonatoSubTab,
  CapasConfig,
  ClassificacaoImportadaItem,
  ClassificacaoLinha,
  ClubStoreState,
  ConfiguracoesAssociacao,
  DisciplinaConfig,
  ElencoJogador,
  EleicaoCapitaesConfig,
  EventoPontuacao,
  GolRegistro,
  GuestVoteInviteContext,
  InscricaoCampeonatoConfig,
  InscricaoCampeonatoRegistro,
  Jogo,
  JogoEvento,
  NivelAcesso,
  PlanilhaAnualAtletaRegistro,
  ProcessoDisciplinarAnual,
  RecopaEdicao,
  RevelacaoRodada,
  SumulaJogo,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoAnulacaoRegistro,
  VotoCapitaoRodada,
  VotoCraque,
  VotoEleicaoCapitao,
} from '../types/club';
import { formatDataBR } from '../utils/financeiroHelpers';
import { calcularAproveitamentoPct, formatarAproveitamento } from '../utils/simuladorEngine';
import {
  calcularAlertaFinalDia15Min,
  calcularClassificacaoComImportada,
  calcularDisciplina,
  calcularEstatisticasJogadores,
  calcularResultadoSelecaoLivre,
  calcularSelecaoRodada,
  DuplicateMatchesCleanupResult,
  formatDurationMMSS,
  getDiaChaveJogo,
  getDiasDeVotacao,
  getRosterPlayersForTeam,
  hasJogoFinalizadoComPlacarReal,
  limparJogosDuplicadosState,
  dataIsoEfetivaJogo,
  isValidIsoDateYmd,
  obterPlacarEfetivoJogo,
  resolverClassificacaoImportadaEfetiva,
  ordenarJogos,
  RODADA_SELECAO_CAMPEONATO,
  VAGAS_CLASSIFICACAO,
} from '../utils/tournamentEngine';
import {
  agruparJogosPorData,
  aplicarAuditoriaCalendario,
  auditarCalendarioState,
  CalendarioAuditReport,
  getDefaultTabelaGroupKey,
} from '../utils/calendarioAudit';
import {
  restaurarCalendarioOficial12Edicao,
  RestoreCalendarioOficialResult,
} from '../data/initialData';
import {
  APP_BUILD_VERSION_LABEL,
  CalendarioOficialApplyResult,
  diagnosticarElencos,
  downloadStoreBackupJson,
  formatTimeHHMM,
  FullRepairExecutionResult,
  normalizeRosterName,
  previewAplicarCalendarioOficialState,
  repararElencosState,
  resolveOfficialTeamIdByName,
  RosterDiagnosisReport,
  RosterRepairResult,
} from '../utils/rosterRepair';
import {
  buildTextoClassificacaoWhatsApp,
  buildTextoDisciplinaWhatsApp,
  buildTextoMvpWhatsApp,
  buildTextoRodadaWhatsApp,
  buildTextoTimeDaRodadaWhatsApp,
  compartilharClassificacaoWhatsApp,
  compartilharTextoWhatsApp,
  copiarTextoSeguro,
} from '../utils/whatsappShare';
import {
  compartilharImagemDisciplina,
  compartilharImagemMvp,
  compartilharImagemTabelaRodada,
  compartilharImagemTimeDaRodada,
} from '../utils/compartilharImagem';
import {
  MoveVotoResult,
  PublicPublishResult,
  PublicSyncFeedback,
  SubmitVoteFirestoreResult,
} from '../services/firestoreSync';
import { CampeoesHistoria } from './CampeoesHistoria';
import { EleicaoCapitaesTab } from './EleicaoCapitaesTab';
import { InscricaoCampeonatosTab } from './InscricaoCampeonatosTab';
import { ModoTelaoModal } from './ModoTelaoModal';
import { NotasCapitaesTab } from './NotasCapitaesTab';
import { RankingsTab } from './RankingsTab';
import { SelecaoRodadaSvg } from './SelecaoRodadaSvg';
import { ShareMenuButton } from './ShareMenuButton';
import { SimuladorCampeonato } from './SimuladorCampeonato';
import { TeamEscudo } from './TeamEscudo';
import { VotacaoCapitaesTab, VotosSelecaoSyncStatus } from './VotacaoCapitaesTab';
import { getStatusPrazoVotacao } from './VotacaoPrazoControls';
import {
  ComissaoDecisaoModal,
  ComissaoStatusBadge,
  getComissaoDecisaoSummary,
} from './ComissaoDecisaoModal';

interface CampeonatoAtualProps {
  subTab: CampeonatoSubTab;
  onChangeSubTab: (sub: CampeonatoSubTab) => void;
  nivelAcesso: NivelAcesso;
  loggedAssociado: Associado | null;
  isYuri: boolean;
  isFirebaseAdmin?: boolean;
  hasPendingPublicPublish?: boolean;
  hasNewerServerData?: boolean;
  refreshingServer?: boolean;
  fullStore?: ClubStoreState;
  onApplyCleanedStore?: (next: ClubStoreState) => Promise<PublicPublishResult>;
  onRepararTudo?: () => Promise<{
    repair: FullRepairExecutionResult;
    publishRes: PublicPublishResult;
  } | null>;
  publicSyncFeedback?: PublicSyncFeedback;
  onDismissPublicSyncFeedback?: () => void;
  onPublishClassificacaoOficial?: () => Promise<PublicPublishResult | { ok: boolean; message: string }>;
  onRefreshPublicState?: () => Promise<{ ok: boolean; message: string }>;
  votosSelecaoSyncStatus?: VotosSelecaoSyncStatus;
  anulacoesVoto?: VotoAnulacaoRegistro[];
  campeonato: Campeonato;
  times: TimeCampeonato[];
  jogos: Jogo[];
  associados: Associado[];
  elencoJogadores: ElencoJogador[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  golsLegacy: GolRegistro[];
  votosCraque: VotoCraque[];
  votosCapitaes: VotoCapitaoRodada[];
  revelacoesRodada: RevelacaoRodada[];
  selecaoPrazos: Record<number, VotacaoPrazoConfig>;
  mostrarVotosIndividuaisPorRodada: Record<number, boolean>;
  melhoresPorJogador: Record<string, number>;
  disciplinaConfig: DisciplinaConfig;
  classificacao: ClassificacaoLinha[];
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  lastServerUpdatedIso?: string | null;
  campeoesHistoricos?: CampeaoHistorico[];
  eventosPontuacao?: EventoPontuacao[];
  calendarioPresencas?: CalendarioPresencaRegistro[];
  capasConfig?: CapasConfig;
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
  ausenciasDia?: Record<string, string[]>;
  onToggleAusenciaDia?: (diaChave: string, associadoId: string, ausente: boolean) => void;
  explicacoesDesempate: string[];
  onUpdateCampeonato: (patch: Partial<Campeonato>) => void;
  onUpdateTime: (timeId: string, patch: Partial<TimeCampeonato>) => void;
  onUpdateJogo: (jogoId: string, patch: Partial<Jogo>) => void;
  onBatchUpdateJogosAndCampeonato?: (
    updates: Array<{ jogoId: string; patch: Partial<Jogo> }>,
    campPatch?: Partial<Campeonato>
  ) => Promise<PublicPublishResult>;
  onRegenerarTabela: () => void;
  onCreateJogo?: (
    novo: Omit<Jogo, 'id' | 'campeonatoId'>,
    abrirSumulaLimpa?: boolean
  ) => void;
  onDeleteJogo?: (jogoId: string) => void;
  onReorderJogos?: (orderedIdsInRound: string[]) => void;
  onOpenSumula: (jogoId: string) => void;
  onUpdateDisciplinaConfig: (patch: Partial<DisciplinaConfig>) => void;
  onSubmitVotoCapitao: (
    voto: VotoCapitaoRodada
  ) => Promise<SubmitVoteFirestoreResult>;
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
  onOpenCopaFacil?: () => void;
  onOpenDisciplinaAnual?: () => void;
  onOpenCapasDoAno?: () => void;
  onOpenBabaRapido?: () => void;
  onSaveTabelaOficial?: (
    items: ClassificacaoImportadaItem[] | null
  ) => Promise<PublicPublishResult>;
  guestInviteContext?: GuestVoteInviteContext | null;
  simuladorTriggerKey?: number;
  isPublicVisitor?: boolean;
  onOpenLogin?: () => void;
  regulamentoCampeonato?: string;
  onUpdateRegulamentoCampeonato?: (texto: string) => void;
  eleicaoCapitaesConfig?: EleicaoCapitaesConfig;
  votosEleicaoCapitaes?: VotoEleicaoCapitao[];
  onUpdateEleicaoCapitaesConfig?: (patch: Partial<EleicaoCapitaesConfig>) => void;
  onSubmitVotoEleicaoCapitao?: (
    voto: VotoEleicaoCapitao
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteVotoEleicaoCapitao?: (votoId: string) => Promise<{ ok: boolean; error?: string }>;
  inscricoes2027Config?: InscricaoCampeonatoConfig;
  inscricoes2027?: InscricaoCampeonatoRegistro[];
  onUpdateInscricoes2027Config?: (patch: Partial<InscricaoCampeonatoConfig>) => void;
  onSaveInscricao2027?: (
    reg: InscricaoCampeonatoRegistro
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteInscricao2027?: (id: string) => Promise<{ ok: boolean; error?: string }>;
  recopas?: RecopaEdicao[];
  configuracoes?: ConfiguracoesAssociacao;
  onUpdateConfig?: (patch: Partial<ConfiguracoesAssociacao>) => void;
  onAddCampeaoHistorico?: (novo: Omit<CampeaoHistorico, 'id'>) => void;
  onUpdateCampeaoHistorico?: (id: string, patch: Partial<CampeaoHistorico>) => void;
  onDeleteCampeaoHistorico?: (id: string) => void;
  onAddRecopa?: (nova: Omit<RecopaEdicao, 'id'>) => void;
  onUpdateRecopa?: (id: string, patch: Partial<RecopaEdicao>) => void;
  onOpenImportarCopaFacilHistorico?: (targetHistId?: string) => void;
  onOpenEscudoManager?: (opts?: {
    initialTab?: 'atuais' | 'historicos';
    focusTeamId?: string | null;
  }) => void;
  disciplinaProcessos?: ProcessoDisciplinarAnual[];
  onUpdateProcesso?: (id: string, patch: Partial<ProcessoDisciplinarAnual>) => void;
  onAssignApelidoAssociado?: (associadoId: string, novoApelido: string) => void;
  onCreateAssociadoWithInvite?: (params: {
    nome: string;
    ehGoleiro?: boolean;
    apelido?: string;
  }) => Promise<{ associado: Associado; inviteUrl: string }>;
  onOpenRecopaAmbiente?: () => void;
}

const SUB_TABS: Array<{ id: CampeonatoSubTab; label: string }> = [
  { id: 'classificacao', label: 'Classificação' },
  { id: 'tabela', label: 'Tabela de Jogos' },
  { id: 'elencos', label: 'Elencos' },
  { id: 'rankings', label: 'Rankings' },
  { id: 'votacao', label: 'Votação por Dia' },
  { id: 'disciplina', label: 'Disciplina & Regras' },
  { id: 'selecao', label: 'Vencedores / Time Ideal' },
  { id: 'selecaoCampeonato', label: 'Seleção do Campeonato' },
  { id: 'capitaes', label: 'Votação de Capitães' },
  { id: 'notasCapitaes', label: 'Notas dos capitães' },
  { id: 'inscricao2027', label: 'Inscrição 2027' },
  { id: 'historico', label: 'Campeões & Copa V.M.' },
];

export function CampeonatoAtual({
  subTab,
  onChangeSubTab,
  nivelAcesso,
  loggedAssociado,
  isYuri,
  isFirebaseAdmin = false,
  hasNewerServerData = false,
  refreshingServer = false,
  fullStore,
  onApplyCleanedStore,
  onRepararTudo,
  publicSyncFeedback,
  onDismissPublicSyncFeedback,
  onPublishClassificacaoOficial,
  onRefreshPublicState,
  votosSelecaoSyncStatus,
  anulacoesVoto = [],
  campeonato,
  times,
  jogos,
  associados,
  elencoJogadores = [],
  sumulas,
  eventos,
  golsLegacy,
  votosCraque,
  votosCapitaes,
  revelacoesRodada,
  selecaoPrazos,
  mostrarVotosIndividuaisPorRodada,
  melhoresPorJogador,
  disciplinaConfig,
  classificacao: _classificacaoProp,
  classificacaoImportada = null,
  lastServerUpdatedIso = null,
  campeoesHistoricos = [],
  eventosPontuacao = [],
  calendarioPresencas = [],
  capasConfig,
  planilhaRegistros = [],
  ausenciasDia = {},
  onToggleAusenciaDia,
  explicacoesDesempate: _explicacoesDesempateProp,
  onUpdateCampeonato,
  onUpdateTime,
  onUpdateJogo,
  onBatchUpdateJogosAndCampeonato,
  onRegenerarTabela,
  onCreateJogo,
  onDeleteJogo,
  onReorderJogos,
  onOpenSumula,
  onUpdateDisciplinaConfig,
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
  onOpenCopaFacil,
  onOpenDisciplinaAnual,
  onOpenCapasDoAno,
  onOpenBabaRapido,
  onSaveTabelaOficial,
  guestInviteContext = null,
  simuladorTriggerKey = 0,
  isPublicVisitor = false,
  onOpenLogin,
  regulamentoCampeonato = '',
  onUpdateRegulamentoCampeonato,
  eleicaoCapitaesConfig,
  votosEleicaoCapitaes = [],
  onUpdateEleicaoCapitaesConfig,
  onSubmitVotoEleicaoCapitao,
  onDeleteVotoEleicaoCapitao,
  inscricoes2027Config,
  inscricoes2027 = [],
  onUpdateInscricoes2027Config,
  onSaveInscricao2027,
  onDeleteInscricao2027,
  recopas = [],
  configuracoes,
  onUpdateConfig,
  onAddCampeaoHistorico,
  onUpdateCampeaoHistorico,
  onDeleteCampeaoHistorico,
  onAddRecopa,
  onUpdateRecopa,
  onOpenImportarCopaFacilHistorico,
  onOpenEscudoManager,
  disciplinaProcessos = [],
  onUpdateProcesso,
  onAssignApelidoAssociado,
  onCreateAssociadoWithInvite,
  onOpenRecopaAmbiente,
}: CampeonatoAtualProps) {
  const temJogosFinalizadosComPlacar = useMemo(
    () => hasJogoFinalizadoComPlacarReal(jogos, eventos, sumulas),
    [jogos, eventos, sumulas]
  );
  const { linhas: classificacao, explicacoesDesempate } = useMemo(
    () =>
      calcularClassificacaoComImportada(
        times,
        jogos,
        eventos,
        sumulas,
        classificacaoImportada
      ),
    [times, jogos, eventos, sumulas, classificacaoImportada]
  );
  const diasDeVotacao = useMemo(() => getDiasDeVotacao(jogos), [jogos]);

  const dynamicRounds = useMemo(
    () =>
      Array.from(
        new Set(
          diasDeVotacao
            .map((d) => d.rodadaRef)
            .filter((r) => Number.isInteger(r) && r >= 1 && r <= 3)
        )
      ).sort((a, b) => a - b),
    [diasDeVotacao]
  );

  const isRoundVisiblePublicly = (rodada: number) => {
    const matchesDia = (r: number) =>
      rodada === 3 ? r >= 3 && r < RODADA_SELECAO_CAMPEONATO : r === rodada;
    const rev = revelacoesRodada.some((r) => matchesDia(r.rodada) && r.revelada);
    if (rev) return true;
    const status = getStatusPrazoVotacao(selecaoPrazos[rodada], Date.now());
    const hasVotes = votosCapitaes.some((v) => matchesDia(v.rodada));
    return !status.aberta && hasVotes;
  };
  const hasVisibleResultRound = dynamicRounds.some((r) => isRoundVisiblePublicly(r));
  const isDirecaoOnly = nivelAcesso === 'direcao' || isYuri;
  const effectiveSubTab: CampeonatoSubTab =
    (subTab === 'selecao' && !isYuri && !hasVisibleResultRound) ||
    (subTab === 'notasCapitaes' && !isDirecaoOnly)
      ? 'classificacao'
      : subTab;

  const [rodadaFiltro, setRodadaFiltro] = useState<'todas' | string | number>('');
  const [rodadaSelecao, setRodadaSelecao] = useState<number>(1);
  const [selectedTimeElenco, setSelectedTimeElenco] = useState<string>('todos');
  const [presencaDiaOpen, setPresencaDiaOpen] = useState<string | null>(null);
  const [editingCamp, setEditingCamp] = useState(false);
  const [edicaoNumDraft, setEdicaoNumDraft] = useState(String(campeonato.numeroEdicao ?? 12));
  const [temaDraft, setTemaDraft] = useState(campeonato.tema);
  const [nomeCopaDraft, setNomeCopaDraft] = useState(
    campeonato.nomeCopa || 'Copa Baba da Chácara'
  );
  const [localDraft, setLocalDraft] = useState(campeonato.localPadrao);
  const [linkCopaDraft, setLinkCopaDraft] = useState(campeonato.linkCopaFacil);
  const [obsLayoutDraft, setObsLayoutDraft] = useState(campeonato.layoutObservacoes);

  // Sincronização Copa Fácil & Firestore + Edição Direta da Tabela Oficial
  const [showCopaSync, setShowCopaSync] = useState(false);
  const [copiedCopaTabela, setCopiedCopaTabela] = useState(false);
  const [copaPasteText, setCopaPasteText] = useState('');
  const [copaSyncMsg, setCopaSyncMsg] = useState('');
  const [publishingNow, setPublishingNow] = useState(false);
  const [refreshingNow, setRefreshingNow] = useState(false);
  const [refreshStatusMsg, setRefreshStatusMsg] = useState<string | null>(null);
  const [modoTabela, setModoTabela] = useState<'oficial' | 'simulador'>('oficial');
  const [telaoOpen, setTelaoOpen] = useState(false);
  const [comissaoModalProcId, setComissaoModalProcId] = useState<string | null>(null);
  const [shareClassMsg, setShareClassMsg] = useState<string | null>(null);
  const [editingRegCamp, setEditingRegCamp] = useState(false);
  const [regCampDraft, setRegCampDraft] = useState(regulamentoCampeonato);

  const [dupModalOpen, setDupModalOpen] = useState(false);
  const [dupReport, setDupReport] = useState<DuplicateMatchesCleanupResult | null>(null);
  const [applyingDup, setApplyingDup] = useState(false);
  const [dupFeedback, setDupFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [rosterModalOpen, setRosterModalOpen] = useState(false);
  const [rosterDiagReport, setRosterDiagReport] = useState<RosterDiagnosisReport | null>(null);
  const [rosterRepairResult, setRosterRepairResult] = useState<RosterRepairResult | null>(null);
  const [applyingRosterRepair, setApplyingRosterRepair] = useState(false);
  const [rosterFeedback, setRosterFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [calOficialModalOpen, setCalOficialModalOpen] = useState(false);
  const [calOficialConfirmIds, setCalOficialConfirmIds] = useState<string[]>([]);
  const [calOficialPreview, setCalOficialPreview] = useState<CalendarioOficialApplyResult | null>(
    null
  );
  const [applyingCalOficial, setApplyingCalOficial] = useState(false);
  const [calOficialFeedback, setCalOficialFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [runningFullRepair, setRunningFullRepair] = useState(false);
  const [fullRepairReport, setFullRepairReport] = useState<{
    repair: FullRepairExecutionResult;
    publishRes: PublicPublishResult;
  } | null>(null);
  const [confirmRegenTabela, setConfirmRegenTabela] = useState(false);

  const [calAuditModalOpen, setCalAuditModalOpen] = useState(false);
  const [calAuditReport, setCalAuditReport] = useState<CalendarioAuditReport | null>(null);
  const [calAuditSelectedIds, setCalAuditSelectedIds] = useState<string[]>([]);
  const [calAuditCustomDates, setCalAuditCustomDates] = useState<Record<string, string>>({});
  const [calAuditConfirmFinalizados, setCalAuditConfirmFinalizados] = useState(false);
  const [applyingCalAudit, setApplyingCalAudit] = useState(false);
  const [calAuditFeedback, setCalAuditFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  type JogoFormDraft = {
    mode: 'create' | 'edit';
    jogoId?: string;
    timeMandanteId: string;
    timeVisitanteId: string;
    rodada: number;
    fase: Jogo['fase'];
    dataIso: string;
    horario: string;
    local: string;
    status: Jogo['status'];
    rotuloConfronto: string;
    error?: string;
  };
  const [jogoFormModal, setJogoFormModal] = useState<JogoFormDraft | null>(null);
  const [confirmDeleteJogoId, setConfirmDeleteJogoId] = useState<string | null>(null);
  const [confirmDeleteJogoStep, setConfirmDeleteJogoStep] = useState<1 | 2>(1);

  const isTabelaCamp12Travada = campeonato.id === 'camp-12-libertadores-2026';
  const [restoreOficialModalOpen, setRestoreOficialModalOpen] = useState(false);
  const [restorePreview, setRestorePreview] = useState<RestoreCalendarioOficialResult | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState('');
  const [restoringOficial, setRestoringOficial] = useState(false);
  const [restoreAutoBackupDone, setRestoreAutoBackupDone] = useState(false);
  const [restoreModalFeedback, setRestoreModalFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [restoreOficialBanner, setRestoreOficialBanner] = useState<string | null>(null);
  const [reviseHistMinutagemDias, setReviseHistMinutagemDias] = useState<Record<string, boolean>>(
    {}
  );
  const [copied15MinDia, setCopied15MinDia] = useState<string | null>(null);
  const [finalMandanteDraft, setFinalMandanteDraft] = useState('');
  const [finalVisitanteDraft, setFinalVisitanteDraft] = useState('');

  type TabelaDraftRow = {
    pontos: string;
    jogos: string;
    vitorias: string;
    empates: string;
    derrotas: string;
    golsPro: string;
    golsContra: string;
  };
  const [editingTabelaOficial, setEditingTabelaOficial] = useState(false);
  const [tabelaDrafts, setTabelaDrafts] = useState<Record<string, TabelaDraftRow>>({});
  const [savingTabela, setSavingTabela] = useState(false);
  const [tabelaEditMsg, setTabelaEditMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (simuladorTriggerKey > 0) {
      setModoTabela('simulador');
    }
  }, [simuladorTriggerKey]);

  const startEditingTabelaOficial = () => {
    const drafts: Record<string, TabelaDraftRow> = {};
    for (const row of classificacao) {
      drafts[row.time.id] = {
        pontos: String(row.pontos),
        jogos: String(row.jogos),
        vitorias: String(row.vitorias),
        empates: String(row.empates),
        derrotas: String(row.derrotas),
        golsPro: String(row.golsPro),
        golsContra: String(row.golsContra),
      };
    }
    setTabelaDrafts(drafts);
    setTabelaEditMsg(null);
    setEditingTabelaOficial(true);
  };

  const handleTabelaDraftChange = (
    timeId: string,
    field: keyof TabelaDraftRow,
    value: string
  ) => {
    setTabelaDrafts((prev) => ({
      ...prev,
      [timeId]: {
        ...(prev[timeId] || {
          pontos: '0',
          jogos: '0',
          vitorias: '0',
          empates: '0',
          derrotas: '0',
          golsPro: '0',
          golsContra: '0',
        }),
        [field]: value,
      },
    }));
  };

  const handleSaveTabelaOficial = async () => {
    if (!onSaveTabelaOficial || savingTabela) return;
    setSavingTabela(true);
    setTabelaEditMsg(null);
    try {
      const toInt = (val: string) => {
        const parsed = Math.floor(Number(val));
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      };
      const items: ClassificacaoImportadaItem[] = times.map((time, idx) => {
        const d = tabelaDrafts[time.id];
        const fallback = classificacao.find((c) => c.time.id === time.id);
        const pontos = d ? toInt(d.pontos) : fallback?.pontos ?? 0;
        const jogosNum = d ? toInt(d.jogos) : fallback?.jogos ?? 0;
        const vitorias = d ? toInt(d.vitorias) : fallback?.vitorias ?? 0;
        const empates = d ? toInt(d.empates) : fallback?.empates ?? 0;
        const derrotas = d ? toInt(d.derrotas) : fallback?.derrotas ?? 0;
        const golsPro = d ? toInt(d.golsPro) : fallback?.golsPro ?? 0;
        const golsContra = d ? toInt(d.golsContra) : fallback?.golsContra ?? 0;
        return {
          timeId: time.id,
          posicao: idx + 1,
          pontos,
          jogos: jogosNum,
          vitorias,
          empates,
          derrotas,
          golsPro,
          golsContra,
          saldoGols: golsPro - golsContra,
        };
      });
      const res = await onSaveTabelaOficial(items);
      if (res.ok) {
        setEditingTabelaOficial(false);
        setTabelaEditMsg({
          ok: true,
          text: 'Tabela Oficial salva e sincronizada no Firestore para todos os aparelhos!',
        });
      } else {
        setTabelaEditMsg({ ok: false, text: res.message });
      }
    } finally {
      setSavingTabela(false);
    }
  };

  const handleRecalcularPelasSumulas = async () => {
    if (!onSaveTabelaOficial || savingTabela) return;
    setSavingTabela(true);
    setTabelaEditMsg(null);
    try {
      const res = await onSaveTabelaOficial(null);
      if (res.ok) {
        setEditingTabelaOficial(false);
        setTabelaEditMsg({
          ok: true,
          text: 'Tabela recalculada automaticamente pelas Súmulas e salva no Firestore!',
        });
      } else {
        setTabelaEditMsg({ ok: false, text: res.message });
      }
    } finally {
      setSavingTabela(false);
    }
  };

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);
  const sumulaMap = useMemo(() => new Map(sumulas.map((s) => [s.jogoId, s])), [sumulas]);
  const assocMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);
  const jogosOrdenados = useMemo(() => ordenarJogos(jogos), [jogos]);

  const formatRotuloDataFromIso = (dataIso: string, horario: string) => {
    const cleanDate = dataIso.trim();
    const parts = cleanDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dateBr = parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : cleanDate;
    return horario.trim() ? `${dateBr} · ${horario.trim()}` : dateBr;
  };

  const openCreateJogoModal = (defaultRodada?: number) => {
    const firstTeam = times[0]?.id || '';
    const secondTeam = times[1]?.id || times[0]?.id || '';
    const targetRodada =
      defaultRodada ??
      (typeof rodadaFiltro === 'number' ? rodadaFiltro : 1);
    const refGame = jogosOrdenados.find((j) => j.rodada === targetRodada);
    const todayIso = new Date().toISOString().slice(0, 10);
    setJogoFormModal({
      mode: 'create',
      timeMandanteId: firstTeam,
      timeVisitanteId: secondTeam,
      rodada: targetRodada,
      fase: targetRodada >= 4 ? 'final' : targetRodada >= 3 ? 'returno' : 'turno',
      dataIso: refGame?.dataIso || todayIso,
      horario: '16:00',
      local: refGame?.local || campeonato.localPadrao,
      status: 'agendado',
      rotuloConfronto: '',
    });
  };

  const openEditJogoModal = (jogo: Jogo) => {
    setJogoFormModal({
      mode: 'edit',
      jogoId: jogo.id,
      timeMandanteId: jogo.timeMandanteId,
      timeVisitanteId: jogo.timeVisitanteId,
      rodada: jogo.rodada,
      fase: jogo.fase,
      dataIso: jogo.dataIso || new Date().toISOString().slice(0, 10),
      horario: jogo.horario || '16:00',
      local: jogo.local || campeonato.localPadrao,
      status: jogo.status,
      rotuloConfronto: jogo.rotuloConfronto || '',
    });
  };

  const handleSubmitJogoForm = (abrirSumulaLimpa = false) => {
    if (!jogoFormModal) return;
    const isFinalJogo = jogoFormModal.fase === 'final';
    const hasEmptyFinalTeam =
      isFinalJogo && (!jogoFormModal.timeMandanteId || !jogoFormModal.timeVisitanteId);

    if (!isFinalJogo && (!jogoFormModal.timeMandanteId || !jogoFormModal.timeVisitanteId)) {
      setJogoFormModal({ ...jogoFormModal, error: 'Selecione os dois times do confronto.' });
      return;
    }
    if (hasEmptyFinalTeam && (jogoFormModal.timeMandanteId || jogoFormModal.timeVisitanteId)) {
      setJogoFormModal({
        ...jogoFormModal,
        error: 'Na Final, selecione os dois times ou deixe ambos como "A definir (automático)".',
      });
      return;
    }
    if (
      !hasEmptyFinalTeam &&
      jogoFormModal.timeMandanteId === jogoFormModal.timeVisitanteId &&
      !jogoFormModal.rotuloConfronto.trim()
    ) {
      setJogoFormModal({
        ...jogoFormModal,
        error: 'Mandante e Visitante precisam ser times diferentes.',
      });
      return;
    }
    const rotuloData = formatRotuloDataFromIso(
      jogoFormModal.dataIso,
      jogoFormModal.horario
    );
    const resolvedRotuloConfronto = hasEmptyFinalTeam
      ? jogoFormModal.rotuloConfronto.trim() || '1º Colocado × 2º Colocado'
      : isFinalJogo
      ? undefined
      : jogoFormModal.rotuloConfronto.trim() || undefined;
    const finalPatch = isFinalJogo
      ? { finalDefinidaManualmente: !hasEmptyFinalTeam }
      : {};

    if (jogoFormModal.mode === 'create') {
      if (isTabelaCamp12Travada) {
        setJogoFormModal({
          ...jogoFormModal,
          error: 'Tabela oficial travada: não é permitido criar novos jogos na classificação.',
        });
        return;
      }
      onCreateJogo?.(
        {
          rodada: Math.max(1, Number(jogoFormModal.rodada) || 1),
          fase: jogoFormModal.fase,
          timeMandanteId: jogoFormModal.timeMandanteId,
          timeVisitanteId: jogoFormModal.timeVisitanteId,
          dataIso: jogoFormModal.dataIso.trim(),
          rotuloData,
          horario: jogoFormModal.horario.trim() || '16:00',
          local: jogoFormModal.local.trim() || campeonato.localPadrao,
          placarMandante: null,
          placarVisitante: null,
          status: jogoFormModal.status,
          rotuloConfronto: resolvedRotuloConfronto,
          ...finalPatch,
        },
        abrirSumulaLimpa && !hasEmptyFinalTeam
      );
      setJogoFormModal(null);
      return;
    }
    if (jogoFormModal.mode === 'edit' && jogoFormModal.jogoId) {
      const isLockedClassifEdit = isTabelaCamp12Travada && jogoFormModal.fase !== 'final';
      onUpdateJogo(
        jogoFormModal.jogoId,
        isLockedClassifEdit
          ? {
              dataIso: jogoFormModal.dataIso.trim(),
              rotuloData,
              horario: jogoFormModal.horario.trim() || '16:00',
              local: jogoFormModal.local.trim() || campeonato.localPadrao,
            }
          : {
              rodada: Math.max(1, Number(jogoFormModal.rodada) || 1),
              fase: jogoFormModal.fase,
              timeMandanteId: jogoFormModal.timeMandanteId,
              timeVisitanteId: jogoFormModal.timeVisitanteId,
              dataIso: jogoFormModal.dataIso.trim(),
              rotuloData,
              horario: jogoFormModal.horario.trim() || '16:00',
              local: jogoFormModal.local.trim() || campeonato.localPadrao,
              status: jogoFormModal.status,
              rotuloConfronto: resolvedRotuloConfronto,
              ...finalPatch,
            }
      );
      const editedId = jogoFormModal.jogoId;
      setJogoFormModal(null);
      if (abrirSumulaLimpa && !hasEmptyFinalTeam) {
        onOpenSumula(editedId);
      }
    }
  };

  const statsMap = useMemo(
    () =>
      calcularEstatisticasJogadores(
        associados,
        jogos,
        eventos,
        sumulas,
        golsLegacy,
        melhoresPorJogador
      ),
    [associados, jogos, eventos, sumulas, golsLegacy, melhoresPorJogador]
  );

  const disciplina = useMemo(
    () => calcularDisciplina(associados, jogos, eventos, disciplinaConfig),
    [associados, jogos, eventos, disciplinaConfig]
  );

  const selecaoRodada = useMemo(
    () =>
      calcularSelecaoRodada(
        rodadaSelecao,
        times,
        associados,
        jogos,
        eventos,
        sumulas,
        votosCraque
      ),
    [rodadaSelecao, times, associados, jogos, eventos, sumulas, votosCraque]
  );

  const top5Gols = useMemo(
    () =>
      Object.values(statsMap)
        .filter((s) => s.gols > 0)
        .sort((a, b) => b.gols - a.gols || b.assistencias - a.assistencias)
        .slice(0, 5),
    [statsMap]
  );

  const top5Assists = useMemo(
    () =>
      Object.values(statsMap)
        .filter((s) => s.assistencias > 0)
        .sort((a, b) => b.assistencias - a.assistencias || b.gols - a.gols)
        .slice(0, 5),
    [statsMap]
  );

  const jogosFiltrados = useMemo(
    () =>
      jogosOrdenados.filter((j) => {
        if (rodadaFiltro === 'todas' || rodadaFiltro === '') return true;
        if (typeof rodadaFiltro === 'string') {
          if (rodadaFiltro.startsWith('date:')) {
            const targetIso = rodadaFiltro.slice(5);
            // A Grande Final pertence ao filtro do seu dia (Sáb 19/12, 7 jogos).
            return dataIsoEfetivaJogo(j) === targetIso;
          }
          if (rodadaFiltro.startsWith('rodada:')) {
            const targetR = Number(rodadaFiltro.slice(7));
            return !dataIsoEfetivaJogo(j) && j.rodada === targetR;
          }
        }
        return j.rodada === rodadaFiltro;
      }),
    [jogosOrdenados, rodadaFiltro]
  );

  const finalJogo = useMemo(() => jogosOrdenados.find((j) => j.fase === 'final'), [jogosOrdenados]);

  useEffect(() => {
    if (finalJogo) {
      setFinalMandanteDraft(finalJogo.timeMandanteId || '');
      setFinalVisitanteDraft(finalJogo.timeVisitanteId || '');
    }
  }, [finalJogo?.id, finalJogo?.timeMandanteId, finalJogo?.timeVisitanteId]);

  const buildCopaFacilCsv = () => {
    const header = 'Jogo;Rodada;Data;Horario;TimeA;GolsA;GolsB;TimeB;Status';
    const rows = jogosOrdenados.map((j) => {
      const m =
        teamMap.get(j.timeMandanteId)?.nomeTime ||
        (j.rotuloConfronto ? j.rotuloConfronto : `Time não encontrado (${j.timeMandanteId})`);
      const v =
        teamMap.get(j.timeVisitanteId)?.nomeTime ||
        (j.rotuloConfronto ? j.rotuloConfronto : `Time não encontrado (${j.timeVisitanteId})`);
      const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);
      return `${j.numeroJogo ?? ''};${j.rodada};${j.dataIso || j.rotuloData};${j.horario || ''};${m};${
        placar ? placar.mandante : ''
      };${placar ? placar.visitante : ''};${v};${j.status}`;
    });
    return [header, ...rows].join('\n');
  };

  const buildCopaFacilTexto = () => {
    const linhasClass = classificacao
      .slice(0, 5)
      .map(
        (r, i) =>
          `${i + 1}º ${r.time.nomeTime} - ${r.pontos} pts (${r.jogos}J, ${r.vitorias}V, SG ${
            r.saldoGols >= 0 ? `+${r.saldoGols}` : r.saldoGols
          })`
      )
      .join('\n');
    const linhasJogos = jogosOrdenados
      .map((j) => {
        const m =
          teamMap.get(j.timeMandanteId)?.nomeTime ||
          (j.rotuloConfronto ? j.rotuloConfronto : `Time não encontrado (${j.timeMandanteId})`);
        const v =
          teamMap.get(j.timeVisitanteId)?.nomeTime ||
          (j.rotuloConfronto ? j.rotuloConfronto : `Time não encontrado (${j.timeVisitanteId})`);
        const p = obterPlacarEfetivoJogo(j, eventos, sumulas);
        const placarStr = p ? `${p.mandante} x ${p.visitante}` : 'x';
        return `Jogo ${String(j.numeroJogo ?? '').padStart(2, '0')}: ${m} ${placarStr} ${v} (${j.rotuloData})`;
      })
      .join('\n');
    return `CLASSIFICAÇÃO - ${campeonato.rotuloEdicao} (${campeonato.tema})\n${linhasClass}\n\nTABELA DE JOGOS\n${linhasJogos}`;
  };

  const handleCopyCopaTabela = async () => {
    try {
      await navigator.clipboard.writeText(buildCopaFacilTexto());
      setCopiedCopaTabela(true);
      setTimeout(() => setCopiedCopaTabela(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleDownloadCopaCsv = () => {
    const csv = buildCopaFacilCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `copa_facil_12_baba_chacara.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePublishClick = async () => {
    if (!onPublishClassificacaoOficial) return;
    setPublishingNow(true);
    try {
      await onPublishClassificacaoOficial();
    } finally {
      setPublishingNow(false);
    }
  };

  const handleRepararTudoClick = async () => {
    if (!onRepararTudo || runningFullRepair) return;
    setRunningFullRepair(true);
    try {
      const res = await onRepararTudo();
      if (res) {
        setFullRepairReport(res);
      }
    } finally {
      setRunningFullRepair(false);
    }
  };

  const handleRefreshClick = async () => {
    if (!onRefreshPublicState) return;
    setRefreshingNow(true);
    setRefreshStatusMsg(null);
    try {
      const res = await onRefreshPublicState();
      setRefreshStatusMsg(res.message);
      setTimeout(() => setRefreshStatusMsg(null), 4000);
    } finally {
      setRefreshingNow(false);
    }
  };

  const handleShareClassificacao = async () => {
    const res = await compartilharClassificacaoWhatsApp({ campeonato, classificacao });
    setShareClassMsg(
      res.shared
        ? 'Card compartilhado!'
        : res.downloaded
        ? 'Imagem PNG salva!'
        : 'Não foi possível gerar imagem.'
    );
    setTimeout(() => setShareClassMsg(null), 3500);
  };

  const handleCopyClassificacaoTexto = async () => {
    try {
      await navigator.clipboard.writeText(
        buildTextoClassificacaoWhatsApp({ campeonato, classificacao })
      );
      setShareClassMsg('Texto copiado para WhatsApp!');
      setTimeout(() => setShareClassMsg(null), 3500);
    } catch {
      setShareClassMsg('Erro ao copiar texto.');
      setTimeout(() => setShareClassMsg(null), 3500);
    }
  };

  const formattedServerUpdate = useMemo(() => {
    if (!lastServerUpdatedIso) return null;
    const ms = Date.parse(lastServerUpdatedIso);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [lastServerUpdatedIso]);

  const handleApplyCopaPaste = async () => {
    if (nivelAcesso !== 'direcao') return;
    const raw = copaPasteText.trim();
    if (!raw) {
      setCopaSyncMsg('Cole os dados da tabela ou placares do Copa Fácil antes de aplicar.');
      return;
    }

    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const updatesMap = new Map<string, Partial<Jogo>>();
    const normalizeTeam = (txt: string) =>
      txt
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    for (const line of lines) {
      // Formato CSV: numero;rodada;data;hora;mandante;gM;gV;visitante;status
      const csvParts = line.split(';');
      if (csvParts.length >= 8 && /^\d+$/.test(csvParts[0].trim())) {
        const numJogo = Number(csvParts[0].trim());
        const gmStr = csvParts[5].trim();
        const gvStr = csvParts[6].trim();
        const jogoMatch = jogos.find((j) => j.numeroJogo === numJogo);
        if (jogoMatch && gmStr !== '' && gvStr !== '' && !Number.isNaN(Number(gmStr)) && !Number.isNaN(Number(gvStr))) {
          updatesMap.set(jogoMatch.id, {
            placarMandante: Number(gmStr),
            placarVisitante: Number(gvStr),
            status: 'finalizado',
          });
          continue;
        }
      }

      // Formato texto: "Jogo 01: Peñarol 2 x 1 River Plate" ou "Peñarol 2 x 1 River Plate"
      const normLine = normalizeTeam(line);
      const scoreMatch = line.match(/(\d+)\s*[xX×]\s*(\d+)/);
      if (scoreMatch) {
        const gm = Number(scoreMatch[1]);
        const gv = Number(scoreMatch[2]);
        const numPrefix = line.match(/(?:jogo\s*)?(\d{1,2})\s*[:\-|]/i);
        if (numPrefix) {
          const numJogo = Number(numPrefix[1]);
          const jogoByNum = jogos.find((j) => j.numeroJogo === numJogo);
          if (jogoByNum) {
            updatesMap.set(jogoByNum.id, {
              placarMandante: gm,
              placarVisitante: gv,
              status: 'finalizado',
            });
            continue;
          }
        }

        const matchedTeams = times.filter((t) => normLine.includes(normalizeTeam(t.nomeTime)));
        if (matchedTeams.length >= 2) {
          const idx0 = normLine.indexOf(normalizeTeam(matchedTeams[0].nomeTime));
          const idx1 = normLine.indexOf(normalizeTeam(matchedTeams[1].nomeTime));
          const firstTeam = idx0 < idx1 ? matchedTeams[0] : matchedTeams[1];
          const secondTeam = idx0 < idx1 ? matchedTeams[1] : matchedTeams[0];
          const directJogo =
            jogos.find(
              (j) =>
                j.timeMandanteId === firstTeam.id &&
                j.timeVisitanteId === secondTeam.id &&
                j.status !== 'finalizado'
            ) ||
            jogos.find(
              (j) =>
                j.timeMandanteId === firstTeam.id &&
                j.timeVisitanteId === secondTeam.id
            );

          if (directJogo) {
            updatesMap.set(directJogo.id, {
              placarMandante: gm,
              placarVisitante: gv,
              status: 'finalizado',
            });
          } else {
            const reversedJogo =
              jogos.find(
                (j) =>
                  j.timeMandanteId === secondTeam.id &&
                  j.timeVisitanteId === firstTeam.id &&
                  j.status !== 'finalizado'
              ) ||
              jogos.find(
                (j) =>
                  j.timeMandanteId === secondTeam.id &&
                  j.timeVisitanteId === firstTeam.id
              );
            if (reversedJogo) {
              updatesMap.set(reversedJogo.id, {
                placarMandante: gv,
                placarVisitante: gm,
                status: 'finalizado',
              });
            }
          }
        }
      }
    }

    const updates = Array.from(updatesMap.entries()).map(([jogoId, patch]) => ({
      jogoId,
      patch,
    }));
    const atualizados = updates.length;
    const campPatch: Partial<Campeonato> = {
      layoutObservacoes:
        atualizados > 0
          ? `Sincronizado manualmente com Copa Fácil (${atualizados} placar(es) atualizado(s)).`
          : raw.slice(0, 260),
    };

    if (onBatchUpdateJogosAndCampeonato) {
      const res = await onBatchUpdateJogosAndCampeonato(updates, campPatch);
      setCopaSyncMsg(
        res.ok
          ? `${atualizados} jogo(s) atualizado(s) e publicados no Firestore para todos!`
          : res.message
      );
    } else {
      for (const u of updates) {
        onUpdateJogo(u.jogoId, u.patch);
      }
      onUpdateCampeonato(campPatch);
      setCopaSyncMsg(
        atualizados > 0
          ? `${atualizados} jogo(s) atualizado(s) na tabela e classificação!`
          : 'Notas de sincronização do Copa Fácil atualizadas.'
      );
    }
    setTimeout(() => setCopaSyncMsg(''), 5000);
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Campeonato + Sub-abas */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[11px] font-bold">
                {campeonato.rotuloEdicao}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {campeonato.semestre}º Semestre {campeonato.ano} · {campeonato.localPadrao}
              </span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
              {campeonato.tema}
            </h1>
            {campeonato.nomeCopa === 'Copa Vinícius Moreira' && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#10161B] border border-[#C9A227]/50 text-[#D4AF37] text-[11px] font-semibold mr-2">
                <span>★ Em homenagem a Vinícius &quot;Bolt&quot; Moreira</span>
              </div>
            )}

            {nivelAcesso !== 'direcao' && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Eye className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                  <span>Consulta pública ao vivo · Atualizado pela Direção / Súmula</span>
                </span>
                {isPublicVisitor && onOpenLogin && (
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#112E2B] hover:bg-[#A3E635]/20 border border-slate-200 dark:border-emerald-800/60 text-[11px] font-bold text-slate-800 dark:text-[#A3E635] cursor-pointer"
                  >
                    <LogIn className="w-3 h-3" />
                    <span>Entrar (Direção / Súmula)</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/^https?:\/\//i.test(campeonato.linkCopaFacil) && (
              <a
                href={campeonato.linkCopaFacil}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Abrir Copa Fácil</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              </a>
            )}
            {nivelAcesso === 'direcao' && onOpenCopaFacil && (
              <button
                type="button"
                onClick={onOpenCopaFacil}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Importar do Copa Fácil</span>
              </button>
            )}
            {isYuri && onOpenBabaRapido && (
              <button
                type="button"
                onClick={onOpenBabaRapido}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Lançar Baba (4 Times)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTelaoOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-[#112E2B] border border-emerald-800/60 text-[#A3E635] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Modo Telão</span>
            </button>
            {nivelAcesso === 'direcao' && onOpenEscudoManager && (
              <button
                type="button"
                onClick={() => onOpenEscudoManager({ initialTab: 'atuais' })}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Escudos</span>
              </button>
            )}
            {nivelAcesso === 'direcao' && (
              <button
                type="button"
                onClick={() => {
                  setEdicaoNumDraft(String(campeonato.numeroEdicao ?? 12));
                  setTemaDraft(campeonato.tema);
                  setNomeCopaDraft(campeonato.nomeCopa || 'Copa Baba da Chácara');
                  setLocalDraft(campeonato.localPadrao);
                  setLinkCopaDraft(campeonato.linkCopaFacil);
                  setObsLayoutDraft(campeonato.layoutObservacoes);
                  setEditingCamp(!editingCamp);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635]/20 border border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{editingCamp ? 'Fechar Edição' : 'Editar Campeonato'}</span>
              </button>
            )}
          </div>
        </div>



        {editingCamp && nivelAcesso === 'direcao' && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Número da Edição
                </label>
                <input
                  type="number"
                  value={edicaoNumDraft}
                  onChange={(e) => setEdicaoNumDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Tema do Campeonato
                </label>
                <input
                  type="text"
                  value={temaDraft}
                  onChange={(e) => setTemaDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Localização Padrão
                </label>
                <input
                  type="text"
                  value={localDraft}
                  onChange={(e) => setLocalDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Nome da Copa / Troféu
                </label>
                <select
                  value={nomeCopaDraft}
                  onChange={(e) => setNomeCopaDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                >
                  <option value="Copa Baba da Chácara">Copa Baba da Chácara</option>
                  <option value="Copa Vinícius Moreira">Copa Vinícius Moreira (Memorial Bolt)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Link Oficial Copa Fácil
                </label>
                <input
                  type="url"
                  value={linkCopaDraft}
                  onChange={(e) => setLinkCopaDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Notas / Atualização Manual da Direção
              </label>
              <input
                type="text"
                value={obsLayoutDraft}
                onChange={(e) => setObsLayoutDraft(e.target.value)}
                placeholder="Cole ou atualize notas do Copa Fácil..."
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const num = Number(edicaoNumDraft) || 12;
                  onUpdateCampeonato({
                    numeroEdicao: num,
                    rotuloEdicao: `${num}ª Edição`,
                    tema: temaDraft.trim() || campeonato.tema,
                    nomeCopa: nomeCopaDraft,
                    localPadrao: localDraft.trim() || 'Chácara Alegria',
                    linkCopaFacil: linkCopaDraft.trim() || campeonato.linkCopaFacil,
                    layoutObservacoes: obsLayoutDraft.trim(),
                  });
                  setEditingCamp(false);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
              >
                Salvar Campeonato
              </button>
              <button
                type="button"
                onClick={() => {
                  setTemaDraft(campeonato.tema);
                  setLocalDraft(campeonato.localPadrao);
                  setLinkCopaDraft(campeonato.linkCopaFacil);
                  setObsLayoutDraft(campeonato.layoutObservacoes);
                  setEditingCamp(false);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              {!isTabelaCamp12Travada && (
                <button
                  type="button"
                  onClick={() => setConfirmRegenTabela((v) => !v)}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerar Tabela</span>
                </button>
              )}
            </div>
            {!isTabelaCamp12Travada && confirmRegenTabela && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/50 text-xs space-y-2">
                <p className="font-bold text-amber-800 dark:text-amber-200">
                  Confirmar regeneração da tabela? Baixará uma cópia JSON antes de prosseguir:
                </p>
                <p className="text-[11px] text-slate-700 dark:text-slate-300">
                  {times
                    .map((t) => {
                      const matched = resolveOfficialTeamIdByName(t.nomeTime);
                      return `${t.nomeTime} (${matched ? `✓ ${matched}` : `não oficial: ${normalizeRosterName(t.nomeTime)}`})`;
                    })
                    .join(' · ')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (fullStore) {
                        downloadStoreBackupJson(fullStore, 'baba_antes_regenerar_tabela');
                      }
                      onRegenerarTabela();
                      setConfirmRegenTabela(false);
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                  >
                    Baixar JSON e confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRegenTabela(false)}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Sub-abas responsivas organizadas sem rolagem horizontal */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {SUB_TABS.filter((t) => {
            if (t.id === 'selecao') {
              return isYuri || hasVisibleResultRound;
            }
            if (t.id === 'notasCapitaes') {
              return isDirecaoOnly;
            }
            return true;
          }).map((t) => {
            const active = effectiveSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onChangeSubTab(t.id)}
                className={`min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold leading-tight text-center border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0C2422] dark:bg-[#133834] text-[#A3E635] border-[#65A30D] dark:border-[#A3E635] ring-1 ring-[#65A30D]/40 dark:ring-[#A3E635]/60 shadow-sm'
                    : 'bg-emerald-50/85 hover:bg-emerald-100/90 dark:bg-[#071716]/85 dark:hover:bg-[#112E2B] border-emerald-200/80 dark:border-emerald-900/60 text-[#365314] hover:text-[#14532D] dark:text-[#86EFAC] dark:hover:text-[#A3E635]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {publicSyncFeedback &&
        publicSyncFeedback.status !== 'idle' &&
        publicSyncFeedback.status !== 'needs_auth' && (
          <div
            className={`rounded-2xl px-4 py-3 border text-xs flex flex-wrap items-center justify-between gap-3 ${
              publicSyncFeedback.status === 'saved'
                ? 'bg-[#A3E635]/15 border-[#A3E635]/50 text-emerald-900 dark:text-[#A3E635]'
                : publicSyncFeedback.status === 'saving'
                ? 'bg-sky-500/12 border-sky-500/40 text-sky-700 dark:text-sky-300'
                : 'bg-red-500/12 border-red-500/45 text-red-700 dark:text-red-300'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {publicSyncFeedback.status === 'saving' ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              ) : publicSyncFeedback.status === 'saved' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span className="font-semibold">{publicSyncFeedback.message}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {publicSyncFeedback.status === 'error' && nivelAcesso === 'direcao' && onRepararTudo && (
                <button
                  type="button"
                  disabled={runningFullRepair}
                  onClick={() => void handleRepararTudoClick()}
                  className="min-h-[30px] px-3 py-1 rounded-lg bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {runningFullRepair ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Shield className="w-3 h-3" />
                  )}
                  <span>{runningFullRepair ? 'Reparando...' : 'Reparar tudo'}</span>
                </button>
              )}
              {publicSyncFeedback.status === 'error' && onPublishClassificacaoOficial && (
                <button
                  type="button"
                  disabled={publishingNow}
                  onClick={() => void handlePublishClick()}
                  className="min-h-[30px] px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {publishingNow ? 'Tentando...' : 'Tentar de novo'}
                </button>
              )}
              {onDismissPublicSyncFeedback && publicSyncFeedback.status !== 'saving' && (
                <button
                  type="button"
                  onClick={onDismissPublicSyncFeedback}
                  aria-label="Fechar aviso de sincronização"
                  className="p-1 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

      {fullRepairReport && (
        <div className="rounded-2xl px-4 py-3 border bg-emerald-500/10 border-[#A3E635]/50 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-emerald-900 dark:text-[#A3E635]">
              Relatório do Reparo Completo (ANTES → DEPOIS) · Backup JSON baixado
            </span>
            <button
              type="button"
              onClick={() => setFullRepairReport(null)}
              className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
              aria-label="Fechar relatório de reparo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px]">
            <div className="p-2 rounded-xl bg-white/70 dark:bg-[#071716]/70">
              <p className="text-slate-500">Times</p>
              <p className="font-bold">
                {fullRepairReport.repair.before.timesCount} → {fullRepairReport.repair.after.timesCount}
              </p>
            </div>
            <div className="p-2 rounded-xl bg-white/70 dark:bg-[#071716]/70">
              <p className="text-slate-500">Jogos</p>
              <p className="font-bold">
                {fullRepairReport.repair.before.jogosCount} → {fullRepairReport.repair.after.jogosCount}
              </p>
            </div>
            <div className="p-2 rounded-xl bg-white/70 dark:bg-[#071716]/70">
              <p className="text-slate-500">Jogadores c/ time</p>
              <p className="font-bold">
                {fullRepairReport.repair.before.jogadoresValidosCount} → {fullRepairReport.repair.after.jogadoresValidosCount}
              </p>
            </div>
            <div className="p-2 rounded-xl bg-white/70 dark:bg-[#071716]/70">
              <p className="text-slate-500">Súmulas</p>
              <p className="font-bold">
                {fullRepairReport.repair.before.sumulasCount} → {fullRepairReport.repair.after.sumulasCount}
              </p>
            </div>
            <div className="p-2 rounded-xl bg-white/70 dark:bg-[#071716]/70">
              <p className="text-slate-500">Eventos</p>
              <p className="font-bold">
                {fullRepairReport.repair.before.eventosCount} → {fullRepairReport.repair.after.eventosCount}
              </p>
            </div>
          </div>
          <p className="text-[11px] font-mono text-slate-700 dark:text-slate-300">
            Por time (antes → depois):{' '}
            {fullRepairReport.repair.after.jogadoresPorTime
              .map((afterItem) => {
                const beforeItem = fullRepairReport.repair.before.jogadoresPorTime.find(
                  (b) => b.nomeTime === afterItem.nomeTime
                );
                return `${afterItem.nomeTime}: ${beforeItem?.count ?? 0} → ${afterItem.count}`;
              })
              .join(' | ')}
          </p>
          <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
            {fullRepairReport.publishRes.ok
              ? '✅ Publicado e confirmado no Firestore.'
              : `⚠️ Reparo aplicado localmente, mas publicação respondeu: ${fullRepairReport.publishRes.message}`}
          </p>
        </div>
      )}

      {/* SUB-ABA 1: CLASSIFICAÇÃO (Oficial + Modo Simulador) */}
      {effectiveSubTab === 'classificacao' && (
        <div className="space-y-4">
          {/* Alternância Tabela Oficial | Modo Simulador */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl p-1 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60">
              <button
                type="button"
                onClick={() => setModoTabela('oficial')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                  modoTabela === 'oficial'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Tabela Oficial
              </button>
              <button
                type="button"
                onClick={() => setModoTabela('simulador')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                  modoTabela === 'simulador'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Modo Simulador
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {lastServerUpdatedIso && (
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Dados do servidor de <strong>{formatTimeHHMM(lastServerUpdatedIso)}</strong> · Versão:{' '}
                  <strong>{APP_BUILD_VERSION_LABEL}</strong>
                  {formattedServerUpdate ? ` (${formattedServerUpdate})` : ''}
                </span>
              )}
              {hasNewerServerData && (
                <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/50 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold">
                  Há dados mais novos no servidor
                </span>
              )}
              {onRefreshPublicState && (
                <button
                  type="button"
                  disabled={refreshingNow || refreshingServer}
                  onClick={() => void handleRefreshClick()}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${refreshingNow || refreshingServer ? 'animate-spin' : ''}`} />
                  <span>{refreshingNow || refreshingServer ? 'Atualizando...' : 'Atualizar agora'}</span>
                </button>
              )}
            </div>
          </div>

          {modoTabela === 'simulador' ? (
            <SimuladorCampeonato
              campeonatoRotulo={`${campeonato.rotuloEdicao} · ${campeonato.tema}`}
              times={times}
              jogos={jogos}
              eventos={eventos}
              sumulas={sumulas}
              classificacaoImportada={classificacaoImportada}
              votosCraque={votosCraque}
              golsLegacy={golsLegacy}
            />
          ) : (
            <>
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {temJogosFinalizadosComPlacar ||
                      !classificacaoImportada ||
                      classificacaoImportada.length === 0
                        ? 'Classificação Oficial (100% via Súmulas)'
                        : 'Classificação Oficial (Edição Diretoria)'}
                    </h2>
                    <span className="text-[11px] font-semibold text-[#65A30D] dark:text-[#A3E635]">
                      Top {VAGAS_CLASSIFICACAO} avançam à Grande Final
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(refreshStatusMsg || shareClassMsg) && (
                      <span className="text-[11px] font-semibold text-[#65A30D] dark:text-[#A3E635]">
                        {shareClassMsg || refreshStatusMsg}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleShareClassificacao}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-[#A3E635] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Compartilhar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyClassificacaoTexto}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar texto</span>
                    </button>
                    {onRefreshPublicState && (
                      <button
                        type="button"
                        disabled={refreshingNow}
                        onClick={handleRefreshClick}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${refreshingNow ? 'animate-spin' : ''}`} />
                        <span>{refreshingNow ? 'Atualizando…' : 'Atualizar tabela'}</span>
                      </button>
                    )}
                    {nivelAcesso === 'direcao' && onSaveTabelaOficial && !editingTabelaOficial && (
                      <button
                        type="button"
                        onClick={startEditingTabelaOficial}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-800 dark:text-amber-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar Tabela Oficial</span>
                      </button>
                    )}
                    {nivelAcesso === 'direcao' &&
                      onSaveTabelaOficial &&
                      resolverClassificacaoImportadaEfetiva(jogos, classificacaoImportada) &&
                      !editingTabelaOficial && (
                        <button
                          type="button"
                          disabled={savingTabela}
                          onClick={() => void handleRecalcularPelasSumulas()}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Recalcular pelas Súmulas</span>
                        </button>
                      )}
                    {nivelAcesso === 'direcao' && onPublishClassificacaoOficial && (
                      <button
                        type="button"
                        disabled={publishingNow}
                        onClick={handlePublishClick}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {publishingNow ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Cloud className="w-3.5 h-3.5" />
                        )}
                        <span>{publishingNow ? 'Publicando…' : 'Publicar Agora'}</span>
                      </button>
                    )}
                    {nivelAcesso === 'direcao' && onRepararTudo && (
                      <button
                        type="button"
                        disabled={runningFullRepair}
                        onClick={() => void handleRepararTudoClick()}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-800 dark:text-amber-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {runningFullRepair ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Shield className="w-3.5 h-3.5" />
                        )}
                        <span>{runningFullRepair ? 'Reparando…' : 'Reparar tudo'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {tabelaEditMsg && (
                  <div
                    className={`mx-4 sm:mx-5 mt-3 px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                      tabelaEditMsg.ok
                        ? 'bg-[#A3E635]/15 border-[#A3E635]/50 text-emerald-900 dark:text-[#A3E635]'
                        : 'bg-red-500/12 border-red-500/45 text-red-700 dark:text-red-300'
                    }`}
                  >
                    <span>{tabelaEditMsg.text}</span>
                    <button
                      type="button"
                      onClick={() => setTabelaEditMsg(null)}
                      className="p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {editingTabelaOficial && nivelAcesso === 'direcao' && (
                  <div className="mx-4 sm:mx-5 mt-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/45 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-extrabold text-amber-800 dark:text-amber-300">
                        Modo Edição Direta da Tabela Oficial
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Altere PTS, J, V, E, D, GP ou GC diretamente nos campos abaixo e clique em Salvar Tabela Oficial.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingTabela}
                        onClick={() => void handleSaveTabelaOficial()}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {savingTabela ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>{savingTabela ? 'Salvando…' : 'Salvar Tabela Oficial'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingTabela}
                        onClick={() => void handleRecalcularPelasSumulas()}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Recalcular pelas Súmulas</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingTabela}
                        onClick={() => setEditingTabelaOficial(false)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] text-left text-xs border-collapse">
                    <thead className="bg-slate-50 dark:bg-[#071716]/70 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-emerald-900/50">
                      <tr>
                        <th className="py-3 pl-4 pr-2 w-12 text-center">#</th>
                        <th className="py-3 px-2 min-w-[190px]">Clube (5 equipes)</th>
                        <th className="py-3 px-2 w-14 text-center">PTS</th>
                        <th className="py-3 px-2 w-12 text-center">J</th>
                        <th className="py-3 px-2 w-12 text-center">V</th>
                        <th className="py-3 px-2 w-12 text-center">E</th>
                        <th className="py-3 px-2 w-12 text-center">D</th>
                        <th className="py-3 px-2 w-14 text-center">GP</th>
                        <th className="py-3 px-2 w-14 text-center">GC</th>
                        <th className="py-3 px-2 w-12 text-center">SG</th>
                        <th className="py-3 px-2 w-16 text-center">Aprov.</th>
                        <th className="py-3 px-2 w-28 text-center">Últimos 5</th>
                        <th className="py-3 pl-2 pr-4 w-28 text-right">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                      {classificacao.slice(0, 5).map((row, idx) => {
                        const isFinalZone = idx < VAGAS_CLASSIFICACAO;
                        const draft = editingTabelaOficial ? tabelaDrafts[row.time.id] : undefined;
                        const displayPts = draft ? Math.max(0, Math.floor(Number(draft.pontos) || 0)) : row.pontos;
                        const displayJogos = draft ? Math.max(0, Math.floor(Number(draft.jogos) || 0)) : row.jogos;
                        const displayGp = draft ? Math.max(0, Math.floor(Number(draft.golsPro) || 0)) : row.golsPro;
                        const displayGc = draft ? Math.max(0, Math.floor(Number(draft.golsContra) || 0)) : row.golsContra;
                        const displaySg = displayGp - displayGc;
                        const aprovStr = formatarAproveitamento(
                          calcularAproveitamentoPct(displayPts, displayJogos)
                        );
                        return (
                          <tr
                            key={row.time.id}
                            className={
                              isFinalZone
                                ? 'bg-[#A3E635]/5 dark:bg-[#A3E635]/8'
                                : 'hover:bg-slate-50/70 dark:hover:bg-[#112E2B]/40'
                            }
                          >
                            <td className="py-3 pl-4 pr-2 font-mono font-bold tabular-nums text-center">
                              <span
                                className={`inline-flex w-6 h-6 rounded-full items-center justify-center text-[11px] ${
                                  isFinalZone
                                    ? 'bg-[#A3E635] text-[#071716]'
                                    : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {idx + 1}
                              </span>
                            </td>
                            <td className="py-3 px-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <TeamEscudo team={row.time} size="sm" />
                                <span className="font-display font-bold text-slate-900 dark:text-white whitespace-nowrap">
                                  {row.time.nomeTime}
                                </span>
                                {row.time.sigla && (
                                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#071716] text-slate-500 dark:text-[#A3E635] shrink-0">
                                    {row.time.sigla}
                                  </span>
                                )}
                              </div>
                            </td>
                            {editingTabelaOficial && draft ? (
                              <>
                                {(
                                  [
                                    'pontos',
                                    'jogos',
                                    'vitorias',
                                    'empates',
                                    'derrotas',
                                    'golsPro',
                                    'golsContra',
                                  ] as const
                                ).map((field) => (
                                  <td key={field} className="py-2 px-1 text-center">
                                    <input
                                      type="number"
                                      min={0}
                                      value={draft[field]}
                                      onChange={(e) =>
                                        handleTabelaDraftChange(row.time.id, field, e.target.value)
                                      }
                                      className={`w-12 min-h-[34px] px-1 rounded-lg border border-slate-300 dark:border-emerald-800 bg-white dark:bg-[#071716] text-center font-mono text-xs tabular-nums ${
                                        field === 'pontos'
                                          ? 'font-extrabold text-[#65A30D] dark:text-[#A3E635]'
                                          : 'font-semibold text-slate-900 dark:text-white'
                                      }`}
                                    />
                                  </td>
                                ))}
                              </>
                            ) : (
                              <>
                                <td className="py-3 px-2 text-center font-display text-sm font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                                  {row.pontos}
                                </td>
                                <td className="py-3 px-2 text-center tabular-nums">{row.jogos}</td>
                                <td className="py-3 px-2 text-center tabular-nums">{row.vitorias}</td>
                                <td className="py-3 px-2 text-center tabular-nums">{row.empates}</td>
                                <td className="py-3 px-2 text-center tabular-nums">{row.derrotas}</td>
                                <td className="py-3 px-2 text-center tabular-nums">{row.golsPro}</td>
                                <td className="py-3 px-2 text-center tabular-nums">{row.golsContra}</td>
                              </>
                            )}
                            <td className="py-3 px-2 text-center font-mono tabular-nums">
                              {displaySg >= 0 ? `+${displaySg}` : displaySg}
                            </td>
                            <td className="py-3 px-2 text-center font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                              {aprovStr}
                            </td>
                            <td className="py-3 px-2">
                              <div className="flex items-center justify-center gap-1">
                                {row.ultimos5.length === 0 ? (
                                  <span className="text-[10px] text-slate-400">—</span>
                                ) : (
                                  row.ultimos5.map((res, rIdx) => (
                                    <span
                                      key={rIdx}
                                      className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                                        res === 'V'
                                          ? 'bg-[#A3E635] text-[#071716]'
                                          : res === 'E'
                                          ? 'bg-amber-400 text-slate-950'
                                          : 'bg-red-500 text-white'
                                      }`}
                                    >
                                      {res}
                                    </span>
                                  ))
                                )}
                              </div>
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  row.statusVaga === 'classificado'
                                    ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                                    : row.statusVaga === 'eliminado'
                                    ? 'bg-red-500/15 text-red-500'
                                    : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                                }`}
                              >
                                {row.statusVaga === 'classificado'
                                  ? 'Classificado'
                                  : row.statusVaga === 'eliminado'
                                  ? 'Eliminado'
                                  : 'Na briga'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

            {/* Explicação dos Critérios de Desempate */}
            <div className="px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-[#071716]/70 border-t border-slate-200 dark:border-emerald-900/50 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                <HelpCircle className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Ordem oficial de desempate (8 critérios):</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                1º Pontos · 2º Vitórias · 3º Confronto direto (quando 2 times empatam) · 4º Saldo de gols · 5º Gols pró · 6º Menos cartões vermelhos · 7º Menos cartões amarelos · 8º Sorteio.
              </p>
              {explicacoesDesempate.length > 0 && (
                <ul className="space-y-1 pt-1 text-[11px] text-[#65A30D] dark:text-[#A3E635]">
                  {explicacoesDesempate.map((txt, idx) => (
                    <li key={idx}>• {txt}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

              {/* Card Grande Final (Jogo 21) */}
              {finalJogo && (() => {
                const finalMandante = teamMap.get(finalJogo.timeMandanteId);
                const finalVisitante = teamMap.get(finalJogo.timeVisitanteId);
                const finalAguardandoDefinicao =
                  finalJogo.fase === 'final' &&
                  (!finalJogo.timeMandanteId || !finalJogo.timeVisitanteId);
                const finalIsPlaceholder =
                  finalAguardandoDefinicao || Boolean(finalJogo.rotuloConfronto);
                const finalInvalid =
                  !finalIsPlaceholder &&
                  (!finalMandante || !finalVisitante || finalMandante.id === finalVisitante.id);

                return (
                  <div className="bg-gradient-to-r from-[#0C2422] to-[#112E2B] border border-[#A3E635]/40 rounded-2xl p-4 sm:p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#A3E635]">
                        Grande Final · Jogo 21
                      </span>
                      {finalIsPlaceholder ? (
                        <h3 className="font-display text-lg font-bold">
                          {finalJogo.rotuloConfronto || '1º Colocado × 2º Colocado'}
                        </h3>
                      ) : (
                        <h3 className="font-display text-lg font-bold flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            {finalMandante && <TeamEscudo team={finalMandante} size="sm" />}
                            <span>
                              {finalMandante?.nomeTime ||
                                `Time não encontrado (${finalJogo.timeMandanteId})`}
                            </span>
                          </span>
                          <span className="text-[#A3E635] text-sm">×</span>
                          <span className="inline-flex items-center gap-1.5">
                            {finalVisitante && <TeamEscudo team={finalVisitante} size="sm" />}
                            <span>
                              {finalVisitante?.nomeTime ||
                                `Time não encontrado (${finalJogo.timeVisitanteId})`}
                            </span>
                          </span>
                        </h3>
                      )}
                      <p className="text-xs text-slate-300">
                        {finalJogo.rotuloData} · Em caso de empate, disputa de pênaltis na súmula.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {nivelAcesso === 'direcao' && classificacao.length >= 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateJogo(finalJogo.id, {
                              timeMandanteId: classificacao[0].time.id,
                              timeVisitanteId: classificacao[1].time.id,
                              rotuloConfronto: '',
                              finalDefinidaManualmente: true,
                            })
                          }
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[#071716] border border-emerald-800 text-xs font-semibold text-slate-200 cursor-pointer"
                        >
                          Puxar 1º × 2º atuais
                        </button>
                      )}
                      {finalInvalid && nivelAcesso === 'direcao' && onRepararTudo && (
                        <button
                          type="button"
                          disabled={runningFullRepair}
                          onClick={() => void handleRepararTudoClick()}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          Reparar tudo
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={finalAguardandoDefinicao || finalInvalid}
                        onClick={() => onOpenSumula(finalJogo.id)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {finalAguardandoDefinicao ? 'Aguardando 1º e 2º' : 'Abrir Súmula da Final'}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* SUB-ABA 2: TABELA DE JOGOS (filtros: Todos, Sáb 05/12, Sáb 12/12, Sáb 19/12 — 7 jogos por dia, final no dia 19) */}
      {effectiveSubTab === 'tabela' && (
        <div className="space-y-5">
          {restoreOficialBanner && (
            <div className="px-4 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/50 text-emerald-900 dark:text-[#A3E635] text-xs font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{restoreOficialBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setRestoreOficialBanner(null)}
                className="p-1 rounded-lg hover:bg-emerald-500/20 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {(() => {
            const roundGroups = agruparJogosPorData(jogosOrdenados, campeonato.localPadrao);
            const activeTabelaKey =
              rodadaFiltro === 'todas'
                ? 'todas'
                : roundGroups.some((g) => g.key === rodadaFiltro)
                  ? String(rodadaFiltro)
                  : getDefaultTabelaGroupKey(roundGroups);

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRodadaFiltro('todas')}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        activeTabelaKey === 'todas'
                          ? 'bg-[#A3E635] text-[#071716] shadow-sm'
                          : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Todos ({jogosOrdenados.length})
                    </button>
                    {roundGroups.map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setRodadaFiltro(f.key)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          activeTabelaKey === f.key
                            ? 'bg-[#A3E635] text-[#071716] shadow-sm'
                            : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {f.label} ({f.jogos.length})
                      </button>
                    ))}
                  </div>

                  {nivelAcesso === 'direcao' && fullStore && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!isTabelaCamp12Travada && onCreateJogo && (
                        <button
                          type="button"
                          onClick={() => openCreateJogoModal()}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Novo Jogo / Súmula Limpa</span>
                        </button>
                      )}
                      {isYuri && onApplyCleanedStore && (
                        <button
                          type="button"
                          onClick={() => {
                            const preview = restaurarCalendarioOficial12Edicao(fullStore);
                            setRestorePreview(preview);
                            setRestoreConfirmText('');
                            setRestoreModalFeedback(null);
                            downloadStoreBackupJson(
                              fullStore,
                              'backup_antes_restaurar_calendario_12'
                            );
                            setRestoreAutoBackupDone(true);
                            setRestoreOficialModalOpen(true);
                          }}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restaurar calendário oficial</span>
                        </button>
                      )}
                      {onRepararTudo && !isTabelaCamp12Travada && (
                        <button
                          type="button"
                          disabled={runningFullRepair}
                          onClick={() => void handleRepararTudoClick()}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-[#A3E635] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {runningFullRepair ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Shield className="w-3.5 h-3.5" />
                          )}
                          <span>{runningFullRepair ? 'Reparando…' : 'Reparar tudo'}</span>
                        </button>
                      )}
                      {!isTabelaCamp12Travada && (
                        <button
                          type="button"
                          onClick={() => {
                            setCalOficialConfirmIds([]);
                            setCalOficialFeedback(null);
                            setCalOficialPreview(previewAplicarCalendarioOficialState(fullStore, []));
                            setCalOficialModalOpen(true);
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-700 dark:text-sky-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Aplicar calendário oficial</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const rep = auditarCalendarioState(fullStore.jogos, fullStore.times);
                          setCalAuditReport(rep);
                          setCalAuditSelectedIds(
                            rep.items
                              .filter((i) => i.aplicavelAuto && !i.isFinalizado)
                              .map((i) => i.id)
                          );
                          setCalAuditCustomDates({});
                          setCalAuditConfirmFinalizados(false);
                          setCalAuditFeedback(null);
                          setCalAuditModalOpen(true);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Auditar calendário</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDupReport(limparJogosDuplicadosState(fullStore));
                          setDupFeedback(null);
                          setDupModalOpen(true);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-700 dark:text-amber-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Verificar jogos duplicados</span>
                      </button>
                    </div>
                  )}
                </div>

                {roundGroups
                  .filter((g) => activeTabelaKey === 'todas' || g.key === activeTabelaKey)
                  .map((grupo) => {
                    const lista = grupo.jogos;
                    if (lista.length === 0) return null;
                    const diaChaveGrupo = getDiaChaveJogo(lista[0]);
                    const ausentesDiaGrupo = ausenciasDia[diaChaveGrupo] || [];
                    const ausentesDiaSet = new Set(ausentesDiaGrupo);
                    const ignorarHistoricoGrupo = Boolean(reviseHistMinutagemDias[diaChaveGrupo]);
                    const alertaDia = calcularAlertaFinalDia15Min({
                      diaChave: diaChaveGrupo,
                      times,
                      jogos,
                      sumulas,
                      eventos,
                      associados,
                      elencoJogadores,
                      ausentesDiaIds: ausentesDiaGrupo,
                      ignorarModoHistorico: ignorarHistoricoGrupo,
                    });
                    const teamIdsDoDia = Array.from(
                      new Set(
                        lista
                          .flatMap((j) => [j.timeMandanteId, j.timeVisitanteId])
                          .filter((id) => Boolean(id && teamMap.has(id)))
                      )
                    );

                    return (
                      <div key={grupo.key} className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                          <div>
                            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-[#A3E635]">
                              {grupo.titulo}
                            </h3>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {lista.length} jogo(s)
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {nivelAcesso === 'direcao' && onToggleAusenciaDia && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPresencaDiaOpen((prev) =>
                                    prev === diaChaveGrupo ? null : diaChaveGrupo
                                  )
                                }
                                className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                  presencaDiaOpen === diaChaveGrupo || ausentesDiaGrupo.length > 0
                                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-700 dark:text-amber-300'
                                    : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                                <span>
                                  {ausentesDiaGrupo.length > 0
                                    ? `Ausências do Dia (${ausentesDiaGrupo.length})`
                                    : 'Presença / Não foi'}
                                </span>
                              </button>
                            )}
                            <ShareMenuButton
                              compact
                              label="Compartilhar rodada"
                              onShareImage={() => {
                                const texto = buildTextoRodadaWhatsApp({
                                  campeonato,
                                  tituloRodada: grupo.titulo,
                                  jogos: lista,
                                  times,
                                  eventos,
                                  sumulas,
                                });
                                return compartilharImagemTabelaRodada({
                                  campeonato,
                                  tituloRodada: grupo.titulo,
                                  jogos: lista,
                                  times,
                                  eventos,
                                  sumulas,
                                  shareText: texto,
                                });
                              }}
                              onShareText={() => {
                                const texto = buildTextoRodadaWhatsApp({
                                  campeonato,
                                  tituloRodada: grupo.titulo,
                                  jogos: lista,
                                  times,
                                  eventos,
                                  sumulas,
                                });
                                return compartilharTextoWhatsApp(
                                  `${grupo.titulo} — Baba da Chácara`,
                                  texto
                                );
                              }}
                              onCopyText={() => {
                                const texto = buildTextoRodadaWhatsApp({
                                  campeonato,
                                  tituloRodada: grupo.titulo,
                                  jogos: lista,
                                  times,
                                  eventos,
                                  sumulas,
                                });
                                return copiarTextoSeguro(texto);
                              }}
                            />
                          </div>
                        </div>

                        {nivelAcesso === 'direcao' &&
                          onToggleAusenciaDia &&
                          presencaDiaOpen === diaChaveGrupo && (
                            <div className="bg-white dark:bg-[#0C2422] border border-amber-400/50 rounded-2xl p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h4 className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                    <UserMinus className="w-4 h-4 text-amber-500 dark:text-amber-300" />
                                    <span>
                                      Marcar Ausente no Sábado ({diaChaveGrupo}) — Regra dos 15 Minutos
                                    </span>
                                  </h4>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Atletas marcados como &quot;Não foi&quot; ficam dispensados da cobrança mínima de 15:00 no fechamento do dia.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setPresencaDiaOpen(null)}
                                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Fechar
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {teamIdsDoDia.map((tid) => {
                                  const t = teamMap.get(tid);
                                  if (!t) return null;
                                  const roster = getRosterPlayersForTeam(tid, associados, elencoJogadores);
                                  return (
                                    <div
                                      key={tid}
                                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 space-y-2"
                                    >
                                      <div className="flex items-center gap-1.5">
                                        <TeamEscudo team={t} size="xs" />
                                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                          {t.nomeTime}
                                        </span>
                                      </div>
                                      <div className="space-y-1 max-h-52 overflow-y-auto pr-1">
                                        {roster.map((p) => {
                                          const isAus = ausentesDiaSet.has(p.id);
                                          return (
                                            <div
                                              key={p.id}
                                              className={`px-2 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                                isAus
                                                  ? 'bg-slate-200/70 dark:bg-slate-900/70 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                                                  : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/40 text-slate-900 dark:text-slate-100'
                                              }`}
                                            >
                                              <span className="truncate font-medium">
                                                #{p.numeroCamisa ?? '-'} {p.apelido || p.nome}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onToggleAusenciaDia(diaChaveGrupo, p.id, !isAus)
                                                }
                                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                                                  isAus
                                                    ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-400/50'
                                                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                                                }`}
                                              >
                                                {isAus ? (
                                                  <>
                                                    <UserMinus className="w-3 h-3" />
                                                    <span>Não foi</span>
                                                  </>
                                                ) : (
                                                  <>
                                                    <UserCheck className="w-3 h-3" />
                                                    <span>Presente</span>
                                                  </>
                                                )}
                                              </button>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                        {(() => {
                          const jogosRegulares = lista.filter((j) => j.fase !== 'final');
                          const jogosFinal = lista.filter((j) => j.fase === 'final');

                          const renderJogoCard = (jogo: Jogo) => {
                            const idxInRound = lista.findIndex((item) => item.id === jogo.id);
                            const mandante = teamMap.get(jogo.timeMandanteId);
                            const visitante = teamMap.get(jogo.timeVisitanteId);
                            const sum = sumulaMap.get(jogo.id);
                            const placar = obterPlacarEfetivoJogo(jogo, eventos, sumulas);
                            const eventosDoJogo = eventos.filter((ev) => ev.jogoId === jogo.id);
                            const faltaConfirmarEventosSumula =
                              jogo.status === 'finalizado' &&
                              jogo.placarMandante !== null &&
                              jogo.placarVisitante !== null &&
                              eventosDoJogo.length === 0 &&
                              !sum;
                            const isRunningLive =
                              jogo.status !== 'adiado' &&
                              jogo.status !== 'cancelado' &&
                              jogo.status !== 'finalizado' &&
                              Boolean(
                                sum &&
                                  !sum.encerrada &&
                                  !sum.parada &&
                                  (sum.cronometroIniciadoEm !== null ||
                                    sum.periodoAtual === '1T' ||
                                    sum.periodoAtual === '2T')
                              );
                            const isInProgress =
                              jogo.status !== 'adiado' &&
                              jogo.status !== 'cancelado' &&
                              jogo.status !== 'finalizado' &&
                              (jogo.status === 'em_andamento' ||
                                Boolean(sum && sum.periodoAtual !== 'nao_iniciado' && !sum.encerrada));
                            const isHalfTime = Boolean(isInProgress && sum?.periodoAtual === 'intervalo');
                            const isFinalPlaceholder =
                              jogo.fase === 'final' &&
                              ((!jogo.timeMandanteId || !jogo.timeVisitanteId) ||
                                Boolean(jogo.rotuloConfronto));
                            const hasInvalidTeams =
                              !isFinalPlaceholder &&
                              (!mandante || !visitante || mandante.id === visitante.id);

                            return (
                              <div
                                key={jogo.id}
                                className={`bg-white dark:bg-[#0C2422] border rounded-2xl p-4 space-y-3 ${
                                  hasInvalidTeams
                                    ? 'border-red-500/75 ring-1 ring-red-500/35'
                                    : isRunningLive
                                    ? 'border-red-500/70 ring-1 ring-red-500/35'
                                    : jogo.status === 'adiado'
                                    ? 'border-amber-400/60'
                                    : jogo.fase === 'final'
                                    ? 'border-[#A3E635]/60'
                                    : 'border-slate-200 dark:border-emerald-900/60'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="font-mono font-semibold text-slate-500 dark:text-slate-400">
                                    {(() => {
                                      const iso = dataIsoEfetivaJogo(jogo);
                                      const dataCurta = iso
                                        ? `Sáb ${iso.slice(8, 10)}/${iso.slice(5, 7)}`
                                        : jogo.rotuloData;
                                      const numero =
                                        jogo.numeroJogo && jogo.numeroJogo > 0
                                          ? jogo.numeroJogo
                                          : idxInRound + 1;
                                      return jogo.fase === 'final'
                                        ? `JOGO ${numero} · GRANDE FINAL · ${dataCurta} · ${jogo.horario || ''}`
                                        : `JOGO ${numero} · ${dataCurta} · ${jogo.horario || ''}`;
                                    })()}
                                  </span>
                                  {jogo.status === 'cancelado' ? (
                                    <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 font-bold">
                                      Cancelada
                                    </span>
                                  ) : jogo.status === 'adiado' ? (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-500 font-bold">
                                      Adiada
                                    </span>
                                  ) : isHalfTime ? (
                                    <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-400 font-bold">
                                      Intervalo
                                    </span>
                                  ) : isRunningLive ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold">
                                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                                      {sum?.periodoAtual === '2T' ? '2º tempo' : sum?.periodoAtual === '1T' ? '1º tempo' : 'AO VIVO'}
                                    </span>
                                  ) : isInProgress ? (
                                    <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-300 font-bold">
                                      Em andamento
                                    </span>
                                  ) : jogo.status === 'finalizado' ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] font-bold">
                                      Encerrado
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#112E2B] text-slate-500 dark:text-slate-300 font-bold">
                                      Agendado
                                    </span>
                                  )}
                                </div>

                                {isFinalPlaceholder ? (
                                  <div className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-[#071716] text-center font-display text-sm font-bold text-[#65A30D] dark:text-[#A3E635]">
                                    {jogo.rotuloConfronto || '1º Colocado × 2º Colocado'}
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                    <div className="flex items-center justify-end gap-1.5 min-w-0">
                                      <span
                                        className={`font-display text-xs sm:text-sm font-bold truncate text-right ${
                                          mandante
                                            ? 'text-slate-900 dark:text-white'
                                            : 'text-red-600 dark:text-red-300'
                                        }`}
                                      >
                                        {mandante?.nomeTime || `Time não encontrado (${jogo.timeMandanteId})`}
                                      </span>
                                      <TeamEscudo
                                        team={mandante}
                                        teamId={jogo.timeMandanteId}
                                        size="sm"
                                      />
                                    </div>

                                    <div className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] font-display text-base font-extrabold text-slate-900 dark:text-[#A3E635] tabular-nums shrink-0 text-center">
                                      {placar ? `${placar.mandante} × ${placar.visitante}` : '×'}
                                    </div>

                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <TeamEscudo
                                        team={visitante}
                                        teamId={jogo.timeVisitanteId}
                                        size="sm"
                                      />
                                      <span
                                        className={`font-display text-xs sm:text-sm font-bold truncate ${
                                          visitante
                                            ? 'text-slate-900 dark:text-white'
                                            : 'text-red-600 dark:text-red-300'
                                        }`}
                                      >
                                        {visitante?.nomeTime || `Time não encontrado (${jogo.timeVisitanteId})`}
                                      </span>
                                    </div>
                                  </div>
                                )}

                                {faltaConfirmarEventosSumula && (
                                  <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-400/40 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                                    <span>
                                      Placar oficial salvo · Confirmar autores/cartões na Súmula
                                    </span>
                                  </div>
                                )}

                                {hasInvalidTeams && (
                                  <div className="p-2.5 rounded-xl bg-red-500/12 border border-red-500/45 text-[11px] text-red-700 dark:text-red-200 flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold">
                                      {mandante && visitante && mandante.id === visitante.id
                                        ? `Confronto inválido (${mandante.id} × ${visitante.id}). Súmula bloqueada.`
                                        : `Time não encontrado (${!mandante ? jogo.timeMandanteId : jogo.timeVisitanteId}). Súmula bloqueada.`}
                                    </span>
                                    {nivelAcesso === 'direcao' && onRepararTudo && (
                                      <button
                                        type="button"
                                        disabled={runningFullRepair}
                                        onClick={() => void handleRepararTudoClick()}
                                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-extrabold cursor-pointer disabled:opacity-60"
                                      >
                                        {runningFullRepair ? 'Reparando...' : 'Reparar tudo'}
                                      </button>
                                    )}
                                  </div>
                                )}

                                {jogo.status === 'adiado' && (jogo.motivoAdiamento || jogo.novaDataAdiamento) && (
                                  <p className="text-[11px] text-amber-500 dark:text-amber-300 bg-amber-500/10 rounded-xl px-2.5 py-1.5">
                                    {jogo.motivoAdiamento ? `Motivo: ${jogo.motivoAdiamento}` : 'Jogo adiado'}
                                    {jogo.novaDataAdiamento ? ` · Nova data: ${jogo.novaDataAdiamento}` : ''}
                                  </p>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-emerald-900/40">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {jogo.rotuloData} · {jogo.local || campeonato.localPadrao}
                                  </span>

                                  <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                                    {nivelAcesso === 'direcao' && (() => {
                                      const isClassifTravada =
                                        isTabelaCamp12Travada && jogo.fase !== 'final';
                                      return (
                                        <>
                                          {!isClassifTravada &&
                                            onReorderJogos &&
                                            lista.length > 1 &&
                                            idxInRound >= 0 && (
                                              <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-emerald-900/60 overflow-hidden">
                                                <button
                                                  type="button"
                                                  disabled={idxInRound === 0}
                                                  title="Subir ordem do jogo"
                                                  onClick={() => {
                                                    if (idxInRound === 0) return;
                                                    const ids = lista.map((item) => item.id);
                                                    [ids[idxInRound - 1], ids[idxInRound]] = [
                                                      ids[idxInRound],
                                                      ids[idxInRound - 1],
                                                    ];
                                                    onReorderJogos(ids);
                                                  }}
                                                  className="min-h-[34px] min-w-[30px] px-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#112E2B] disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                                >
                                                  <ArrowUp className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={idxInRound === lista.length - 1}
                                                  title="Descer ordem do jogo"
                                                  onClick={() => {
                                                    if (idxInRound >= lista.length - 1) return;
                                                    const ids = lista.map((item) => item.id);
                                                    [ids[idxInRound + 1], ids[idxInRound]] = [
                                                      ids[idxInRound],
                                                      ids[idxInRound + 1],
                                                    ];
                                                    onReorderJogos(ids);
                                                  }}
                                                  className="min-h-[34px] min-w-[30px] px-1.5 border-l border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#112E2B] disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                                >
                                                  <ArrowDown className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            )}
                                          <button
                                            type="button"
                                            title={
                                              isClassifTravada
                                                ? 'Editar data, horário e local'
                                                : 'Editar confronto, dia e horário'
                                            }
                                            onClick={() => openEditJogoModal(jogo)}
                                            className="min-h-[34px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#112E2B] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Edit3 className="w-3.5 h-3.5" />
                                            <span>{isClassifTravada ? 'Horário/Local' : 'Editar'}</span>
                                          </button>
                                          {!isClassifTravada &&
                                            onDeleteJogo &&
                                            (confirmDeleteJogoId === jogo.id ? (
                                              <div className="inline-flex items-center gap-1 bg-red-500/15 border border-red-500/40 rounded-xl px-2 py-1 text-[10px] font-bold text-red-500">
                                                {confirmDeleteJogoStep === 1 ? (
                                                  <>
                                                    <span>Excluir?</span>
                                                    <button
                                                      type="button"
                                                      onClick={() => setConfirmDeleteJogoStep(2)}
                                                      className="px-1.5 py-0.5 rounded bg-red-600 text-white cursor-pointer"
                                                    >
                                                      Sim (1/2)
                                                    </button>
                                                  </>
                                                ) : (
                                                  <>
                                                    <span>Confirma?</span>
                                                    <button
                                                      type="button"
                                                      onClick={() => {
                                                        if (fullStore) {
                                                          downloadStoreBackupJson(
                                                            fullStore,
                                                            'baba_antes_excluir_jogo'
                                                          );
                                                        }
                                                        onDeleteJogo(jogo.id);
                                                        setConfirmDeleteJogoId(null);
                                                        setConfirmDeleteJogoStep(1);
                                                      }}
                                                      className="px-1.5 py-0.5 rounded bg-red-700 text-white cursor-pointer"
                                                    >
                                                      Baixar JSON e Excluir (2/2)
                                                    </button>
                                                  </>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setConfirmDeleteJogoId(null);
                                                    setConfirmDeleteJogoStep(1);
                                                  }}
                                                  className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 cursor-pointer"
                                                >
                                                  Não
                                                </button>
                                              </div>
                                            ) : (
                                              <button
                                                type="button"
                                                title="Remover jogo da tabela"
                                                onClick={() => {
                                                  setConfirmDeleteJogoStep(1);
                                                  setConfirmDeleteJogoId(jogo.id);
                                                }}
                                                className="min-h-[34px] min-w-[34px] px-2 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10 flex items-center justify-center cursor-pointer"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            ))}
                                        </>
                                      );
                                    })()}
                                    <button
                                      type="button"
                                      disabled={isFinalPlaceholder || hasInvalidTeams}
                                      onClick={() => onOpenSumula(jogo.id)}
                                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 disabled:cursor-not-allowed text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                                    >
                                      <Play className="w-3.5 h-3.5" />
                                      <span>
                                        {isFinalPlaceholder
                                          ? 'Aguardando 1º e 2º'
                                          : sum?.encerrada || jogo.status === 'finalizado'
                                          ? 'Ver Súmula'
                                          : sum
                                          ? 'Abrir Súmula'
                                          : nivelAcesso === 'direcao'
                                          ? 'Liberar Súmula'
                                          : 'Abrir Súmula'}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          };

                          return (
                            <div className="space-y-4">
                              {jogosRegulares.length > 0 && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  {jogosRegulares.map((jogo) => renderJogoCard(jogo))}
                                </div>
                              )}
                              {jogosFinal.length > 0 && (
                                <div className="rounded-2xl border-2 border-[#A3E635]/55 bg-gradient-to-br from-[#A3E635]/10 via-white to-emerald-50/40 dark:from-[#A3E635]/10 dark:via-[#0C2422] dark:to-[#071716] p-4 space-y-3">
                                  <div className="grid grid-cols-1 gap-3">
                                    {jogosFinal.map((jogo) => renderJogoCard(jogo))}
                                  </div>
                                  {nivelAcesso === 'direcao' && jogosFinal[0] && (
                                    <div className="p-3 rounded-xl bg-white/80 dark:bg-[#071716]/85 border border-emerald-900/40 space-y-2.5 text-xs">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-bold text-slate-900 dark:text-white">
                                          Definir confrontos da Final (Direção)
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {classificacao.length >= 2 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const mId = classificacao[0].time.id;
                                                const vId = classificacao[1].time.id;
                                                setFinalMandanteDraft(mId);
                                                setFinalVisitanteDraft(vId);
                                                onUpdateJogo(jogosFinal[0].id, {
                                                  timeMandanteId: mId,
                                                  timeVisitanteId: vId,
                                                  rotuloConfronto: '',
                                                  finalDefinidaManualmente: true,
                                                });
                                              }}
                                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#A3E635]/20 border border-[#A3E635]/50 text-[#4D7C0F] dark:text-[#A3E635] text-[11px] font-bold cursor-pointer"
                                            >
                                              Usar 1º × 2º atuais ({classificacao[0].time.nomeTime} × {classificacao[1].time.nomeTime})
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setFinalMandanteDraft('');
                                              setFinalVisitanteDraft('');
                                              onUpdateJogo(jogosFinal[0].id, {
                                                timeMandanteId: '',
                                                timeVisitanteId: '',
                                                rotuloConfronto: '1º Colocado × 2º Colocado',
                                                finalDefinidaManualmente: false,
                                              });
                                            }}
                                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                                          >
                                            Automático (1º × 2º)
                                          </button>
                                        </div>
                                      </div>
                                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
                                        <label className="space-y-1">
                                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                            Time A (1º)
                                          </span>
                                          <select
                                            value={finalMandanteDraft}
                                            onChange={(e) => setFinalMandanteDraft(e.target.value)}
                                            className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-900 dark:text-white font-bold"
                                          >
                                            <option value="">A definir (1º colocado)</option>
                                            {times.map((t) => (
                                              <option key={t.id} value={t.id}>
                                                {t.nomeTime}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                        <label className="space-y-1">
                                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                            Time B (2º)
                                          </span>
                                          <select
                                            value={finalVisitanteDraft}
                                            onChange={(e) => setFinalVisitanteDraft(e.target.value)}
                                            className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-900 dark:text-white font-bold"
                                          >
                                            <option value="">A definir (2º colocado)</option>
                                            {times.map((t) => (
                                              <option key={t.id} value={t.id}>
                                                {t.nomeTime}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                        <button
                                          type="button"
                                          disabled={
                                            Boolean(
                                              (finalMandanteDraft && !finalVisitanteDraft) ||
                                                (!finalMandanteDraft && finalVisitanteDraft) ||
                                                (finalMandanteDraft &&
                                                  finalMandanteDraft === finalVisitanteDraft)
                                            )
                                          }
                                          onClick={() => {
                                            const bothSelected = Boolean(
                                              finalMandanteDraft &&
                                                finalVisitanteDraft &&
                                                finalMandanteDraft !== finalVisitanteDraft
                                            );
                                            onUpdateJogo(jogosFinal[0].id, {
                                              timeMandanteId: bothSelected ? finalMandanteDraft : '',
                                              timeVisitanteId: bothSelected ? finalVisitanteDraft : '',
                                              rotuloConfronto: bothSelected
                                                ? ''
                                                : '1º Colocado × 2º Colocado',
                                              finalDefinidaManualmente: bothSelected,
                                            });
                                          }}
                                          className="min-h-[38px] px-3.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-45 text-[#071716] font-extrabold cursor-pointer"
                                        >
                                          Salvar Final
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Alerta Final de Minutagem (15 min) ao encerrar todos os jogos do dia */}
                        {alertaDia.todosJogosEncerrados && (
                          alertaDia.isHistoricoEncerrado && !ignorarHistoricoGrupo ? (
                            <div className="rounded-2xl border border-emerald-500/45 bg-emerald-500/10 p-3.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                                <div>
                                  <h4 className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                    Cumprido / Encerrado (histórico) · {diaChaveGrupo}
                                  </h4>
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                    Sábado passado concluído sem registro ao vivo de cronômetro/substituições. Atletas presentes dispensados do alerta automático.
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {alertaDia.ausentesNoDia.length > 0 && (
                                  <span className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-[#071716] border border-slate-300 dark:border-emerald-900/60 text-[10px] font-bold text-slate-700 dark:text-slate-300">
                                    {alertaDia.ausentesNoDia.length} ausente(s) no sábado
                                  </span>
                                )}
                                {(nivelAcesso === 'direcao' || isYuri) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReviseHistMinutagemDias((prev) => ({
                                        ...prev,
                                        [diaChaveGrupo]: true,
                                      }))
                                    }
                                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#071716] border border-emerald-700/40 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white cursor-pointer"
                                  >
                                    Revisar minutagem manual
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                          <div
                            className={`rounded-2xl border p-3.5 space-y-2.5 ${
                              alertaDia.abaixoDe15.length > 0
                                ? 'bg-amber-500/10 border-amber-400/55'
                                : 'bg-emerald-500/10 border-emerald-500/45'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                {alertaDia.abaixoDe15.length > 0 ? (
                                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                                )}
                                <div>
                                  <h4 className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                    {alertaDia.abaixoDe15.length > 0
                                      ? `Fechamento do Dia (${diaChaveGrupo}) · Alerta Regra dos 15 Minutos (${alertaDia.abaixoDe15.length} presente(s) abaixo de 15:00)`
                                      : `Fechamento do Dia (${diaChaveGrupo}) · Regra dos 15 Minutos Cumprida`}
                                  </h4>
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                    {alertaDia.abaixoDe15.length > 0
                                      ? `Todos os ${alertaDia.jogosFinalizadosCount} jogos do dia foram encerrados. Atletas presentes listados abaixo ficaram com menos de 15:00 em campo:`
                                      : `Todos os ${alertaDia.presentesTotal} atletas presentes nos ${alertaDia.jogosFinalizadosCount} jogos encerrados cumpriram pelo menos 15:00 em campo.`}
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {alertaDia.ausentesNoDia.length > 0 && (
                                  <span className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-[#071716] border border-slate-300 dark:border-emerald-900/60 text-[10px] font-bold text-slate-700 dark:text-slate-300">
                                    {alertaDia.ausentesNoDia.length} ausente(s) no sábado (dispensados)
                                  </span>
                                )}
                                {ignorarHistoricoGrupo && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReviseHistMinutagemDias((prev) => ({
                                        ...prev,
                                        [diaChaveGrupo]: false,
                                      }))
                                    }
                                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#071716] border border-emerald-700/40 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                  >
                                    Voltar para modo histórico
                                  </button>
                                )}
                              </div>
                            </div>

                            {alertaDia.abaixoDe15.length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {alertaDia.abaixoDe15.map((al) => (
                                  <div
                                    key={`${al.time.id}-${al.associado.id}`}
                                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#071716]/90 border border-amber-400/40 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <button
                                        type="button"
                                        onClick={() => onSelectAssociado(al.associado)}
                                        className="font-bold text-slate-900 dark:text-white hover:text-[#65A30D] dark:hover:text-[#A3E635] truncate block text-left cursor-pointer"
                                      >
                                        #{al.associado.numeroCamisa ?? '-'}{' '}
                                        {al.associado.apelido || al.associado.nome}
                                      </button>
                                      <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                                        <TeamEscudo team={al.time} size="2xs" />
                                        <span className="truncate">{al.time.nomeTime}</span>
                                      </span>
                                    </div>
                                    <div className="text-right font-mono shrink-0 tabular-nums">
                                      <span className="font-extrabold text-amber-700 dark:text-amber-300 block">
                                        {formatDurationMMSS(al.segundosTotal)}
                                      </span>
                                      <span className="text-[10px] text-amber-600 dark:text-amber-200/80">
                                        faltam {formatDurationMMSS(al.faltaSegundosPara15)}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          )
                        )}

                        {/* Painel sempre visível: Regra dos 15 minutos (por time) + Copiar resumo */}
                        {(() => {
                          const dataTituloBR = isValidIsoDateYmd(diaChaveGrupo)
                            ? formatDataBR(diaChaveGrupo)
                            : grupo.titulo || diaChaveGrupo;
                          const emModoHistoricoSemTimer =
                            Boolean(alertaDia.isHistoricoEncerrado) && !ignorarHistoricoGrupo;

                          const timesDoPainel = teamIdsDoDia
                            .map((tid) => teamMap.get(tid))
                            .filter((t): t is TimeCampeonato => Boolean(t))
                            .sort((a, b) => a.nomeTime.localeCompare(b.nomeTime, 'pt-BR'));

                          const porTime = timesDoPainel.map((time) => {
                            const cumpriramTime = alertaDia.cumpriram
                              .filter((item) => item.time.id === time.id)
                              .sort((a, b) =>
                                (a.associado.apelido || a.associado.nome).localeCompare(
                                  b.associado.apelido || b.associado.nome,
                                  'pt-BR'
                                )
                              );
                            const abaixoTime = alertaDia.abaixoDe15
                              .filter((item) => item.time.id === time.id)
                              .sort((a, b) =>
                                (a.associado.apelido || a.associado.nome).localeCompare(
                                  b.associado.apelido || b.associado.nome,
                                  'pt-BR'
                                )
                              );
                            const ausentesTime = alertaDia.ausentesNoDia
                              .filter((item) => item.time.id === time.id)
                              .sort((a, b) =>
                                (a.associado.apelido || a.associado.nome).localeCompare(
                                  b.associado.apelido || b.associado.nome,
                                  'pt-BR'
                                )
                              );
                            return { time, cumpriramTime, abaixoTime, ausentesTime };
                          });

                          const handleCopiarResumo15Min = async () => {
                            const linhas: string[] = [
                              `⏱️ *Regra dos 15 minutos — Sábado ${dataTituloBR}*`,
                            ];
                            if (emModoHistoricoSemTimer) {
                              linhas.push(
                                'Dispensados por falta de registro de cronômetro (sábado passado).'
                              );
                              for (const { time, ausentesTime } of porTime) {
                                if (ausentesTime.length === 0) continue;
                                linhas.push('');
                                linhas.push(`*${time.nomeTime}*`);
                                linhas.push(
                                  `Ausentes (dispensados): ${ausentesTime
                                    .map((a) => a.associado.apelido || a.associado.nome)
                                    .join(', ')}`
                                );
                              }
                            } else {
                              linhas.push(
                                `${alertaDia.cumpriram.length} de ${alertaDia.presentesTotal} presentes já cumpriram 15 min${
                                  !alertaDia.todosJogosEncerrados
                                    ? ' (parcial — jogos em andamento)'
                                    : ''
                                }`
                              );
                              for (const { time, cumpriramTime, abaixoTime, ausentesTime } of porTime) {
                                if (
                                  cumpriramTime.length === 0 &&
                                  abaixoTime.length === 0 &&
                                  ausentesTime.length === 0
                                ) {
                                  continue;
                                }
                                linhas.push('');
                                linhas.push(`*${time.nomeTime}*`);
                                linhas.push('Cumpriram:');
                                if (cumpriramTime.length > 0) {
                                  for (const item of cumpriramTime) {
                                    linhas.push(
                                      `✅ ${item.associado.apelido || item.associado.nome} — ${formatDurationMMSS(item.segundosTotal)}`
                                    );
                                  }
                                } else {
                                  linhas.push('— Nenhum até o momento');
                                }
                                linhas.push('NÃO cumpriram:');
                                if (abaixoTime.length > 0) {
                                  for (const item of abaixoTime) {
                                    linhas.push(
                                      `⚠️ ${item.associado.apelido || item.associado.nome} — ${formatDurationMMSS(item.segundosTotal)} (faltam ${formatDurationMMSS(item.faltaSegundosPara15)})`
                                    );
                                  }
                                } else {
                                  linhas.push('— Nenhum');
                                }
                                if (ausentesTime.length > 0) {
                                  linhas.push(
                                    `Ausentes (dispensados): ${ausentesTime
                                      .map((a) => a.associado.apelido || a.associado.nome)
                                      .join(', ')}`
                                  );
                                }
                              }
                            }
                            const ok = await copiarTextoSeguro(linhas.join('\n'));
                            if (ok) {
                              setCopied15MinDia(diaChaveGrupo);
                              setTimeout(() => {
                                setCopied15MinDia((prev) =>
                                  prev === diaChaveGrupo ? null : prev
                                );
                              }, 2500);
                            }
                          };

                          return (
                            <div className="rounded-2xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h4 className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                    Regra dos 15 minutos
                                  </h4>
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                    {emModoHistoricoSemTimer
                                      ? 'Dispensados por falta de registro de cronômetro (sábado passado)'
                                      : `${alertaDia.cumpriram.length} de ${alertaDia.presentesTotal} presentes já cumpriram 15 min${
                                          !alertaDia.todosJogosEncerrados
                                            ? ' (parcial — jogos em andamento)'
                                            : ''
                                        }`}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {emModoHistoricoSemTimer &&
                                    (nivelAcesso === 'direcao' || isYuri) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setReviseHistMinutagemDias((prev) => ({
                                            ...prev,
                                            [diaChaveGrupo]: true,
                                          }))
                                        }
                                        className="min-h-[32px] px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-emerald-700/40 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#112E2B] cursor-pointer"
                                      >
                                        Revisar minutagem manual
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    onClick={() => void handleCopiarResumo15Min()}
                                    className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#A3E635]/15 hover:bg-[#A3E635]/25 border border-[#A3E635]/45 text-[11px] font-bold text-[#4D7C0F] dark:text-[#A3E635] inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    {copied15MinDia === diaChaveGrupo ? (
                                      <>
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Resumo copiado</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>Copiar resumo dos 15 min</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>

                              {!emModoHistoricoSemTimer && porTime.length > 0 && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                  {porTime.map(({ time, cumpriramTime, abaixoTime, ausentesTime }) => (
                                    <div
                                      key={time.id}
                                      className="rounded-xl border border-slate-200 dark:border-emerald-900/50 bg-slate-50/70 dark:bg-[#071716]/75 p-2.5 space-y-2"
                                    >
                                      <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-emerald-900/40 pb-1.5">
                                        <TeamEscudo team={time} size="2xs" />
                                        <span className="font-display text-xs font-bold text-slate-900 dark:text-white truncate">
                                          {time.nomeTime}
                                        </span>
                                      </div>

                                      <div className="space-y-1">
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-[#A3E635]">
                                          Cumpriram ({cumpriramTime.length})
                                        </p>
                                        {cumpriramTime.length > 0 ? (
                                          <ul className="space-y-1">
                                            {cumpriramTime.map((item) => (
                                              <li
                                                key={`${time.id}-ok-${item.associado.id}`}
                                                className="flex items-center justify-between gap-2 text-[11px]"
                                              >
                                                <button
                                                  type="button"
                                                  onClick={() => onSelectAssociado(item.associado)}
                                                  className="inline-flex items-center gap-1.5 min-w-0 text-left text-slate-800 dark:text-slate-100 hover:text-[#65A30D] dark:hover:text-[#A3E635] cursor-pointer"
                                                >
                                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                                                  <span className="truncate font-semibold">
                                                    {item.associado.apelido || item.associado.nome}
                                                  </span>
                                                </button>
                                                <span className="font-mono font-bold text-emerald-700 dark:text-[#A3E635] shrink-0 tabular-nums">
                                                  {formatDurationMMSS(item.segundosTotal)}
                                                </span>
                                              </li>
                                            ))}
                                          </ul>
                                        ) : (
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Nenhum até o momento
                                          </p>
                                        )}
                                      </div>

                                      <div className="space-y-1">
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                                          Ainda não cumpriram ({abaixoTime.length})
                                        </p>
                                        {abaixoTime.length > 0 ? (
                                          <ul className="space-y-1">
                                            {abaixoTime.map((item) => (
                                              <li
                                                key={`${time.id}-pend-${item.associado.id}`}
                                                className="flex items-center justify-between gap-2 text-[11px]"
                                              >
                                                <button
                                                  type="button"
                                                  onClick={() => onSelectAssociado(item.associado)}
                                                  className="inline-flex items-center gap-1.5 min-w-0 text-left text-slate-800 dark:text-slate-100 hover:text-amber-600 dark:hover:text-amber-300 cursor-pointer"
                                                >
                                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                                                  <span className="truncate font-semibold">
                                                    {item.associado.apelido || item.associado.nome}
                                                  </span>
                                                </button>
                                                <span className="font-mono text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
                                                  <span className="font-bold">
                                                    {formatDurationMMSS(item.segundosTotal)}
                                                  </span>{' '}
                                                  <span className="text-[10px] text-amber-600 dark:text-amber-200/80">
                                                    (faltam {formatDurationMMSS(item.faltaSegundosPara15)})
                                                  </span>
                                                </span>
                                              </li>
                                            ))}
                                          </ul>
                                        ) : (
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Nenhum
                                          </p>
                                        )}
                                      </div>

                                      {ausentesTime.length > 0 && (
                                        <div className="space-y-1">
                                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                            Ausentes (dispensados) ({ausentesTime.length})
                                          </p>
                                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                            {ausentesTime
                                              .map((a) => a.associado.apelido || a.associado.nome)
                                              .join(', ')}
                                          </p>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {emModoHistoricoSemTimer && alertaDia.ausentesNoDia.length > 0 && (
                                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                  <span className="font-bold">Ausentes (dispensados): </span>
                                  {alertaDia.ausentesNoDia
                                    .map((a) => a.associado.apelido || a.associado.nome)
                                    .join(', ')}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
              </>
            );
          })()}
        </div>
      )}

      {/* SUB-ABA 3: ELENCOS + TOP 5 GOLS + TOP 5 ASSISTÊNCIAS */}
      {effectiveSubTab === 'elencos' && (
        <div className="space-y-5">
          {/* Rankings Lado a Lado */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Top 5 Artilheiros (Súmulas)</span>
              </h3>
              {top5Gols.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhum gol registrado em súmulas ainda.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {top5Gols.map((st, idx) => (
                    <button
                      key={st.associado.id}
                      type="button"
                      onClick={() => onSelectAssociado(st.associado)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {idx + 1}º {st.associado.nome}
                      </span>
                      <span className="font-mono font-bold text-[#65A30D] dark:text-[#A3E635]">
                        {st.gols} gol(s)
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-500" />
                <span>Top 5 Assistências</span>
              </h3>
              {top5Assists.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma assistência registrada em súmulas ainda.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {top5Assists.map((st, idx) => (
                    <button
                      key={st.associado.id}
                      type="button"
                      onClick={() => onSelectAssociado(st.associado)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {idx + 1}º {st.associado.nome}
                      </span>
                      <span className="font-mono font-bold text-sky-500">
                        {st.assistencias} assist.
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Seletor de Clube (Todos os 5 elencos ou filtro por equipe) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedTimeElenco('todos')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  selectedTimeElenco === 'todos'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                }`}
              >
                Todos os 5 Elencos
              </button>
              {times.slice(0, 5).map((t) => {
                const active = selectedTimeElenco === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTimeElenco(t.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
                      active
                        ? 'bg-[#A3E635] text-[#071716]'
                        : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <TeamEscudo team={t} size="xs" />
                    <span>{t.nomeTime}</span>
                    {t.sigla && <span className="font-mono text-[10px] opacity-80">({t.sigla})</span>}
                  </button>
                );
              })}
            </div>

            {nivelAcesso === 'direcao' && fullStore && (
              <button
                type="button"
                onClick={() => {
                  setRosterDiagReport(
                    diagnosticarElencos(
                      fullStore.associados,
                      fullStore.times,
                      fullStore.elencoJogadores,
                      fullStore.sumulas,
                      fullStore.eventos,
                      fullStore.jogos
                    )
                  );
                  setRosterRepairResult(null);
                  setRosterFeedback(null);
                  setRosterModalOpen(true);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-700 dark:text-amber-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-4 h-4" />
                <span>Verificar elencos</span>
              </button>
            )}
          </div>

          {times.slice(0, 5).some((t) => !associados.some((a) => a.timeId === t.id)) && (
            <div className="p-3.5 rounded-2xl bg-amber-400/15 border border-amber-400/50 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                ⚠️ Há time(s) com 0 atletas vinculados neste elenco.{' '}
                {nivelAcesso === 'direcao' && fullStore
                  ? 'Clique em "Verificar elencos" para diagnosticar e restaurar o vínculo (timeId) pelos dados oficiais.'
                  : 'Solicite à Diretoria a verificação dos elencos.'}
              </span>
              {nivelAcesso === 'direcao' && fullStore && (
                <button
                  type="button"
                  onClick={() => {
                    setRosterDiagReport(
                      diagnosticarElencos(
                        fullStore.associados,
                        fullStore.times,
                        fullStore.elencoJogadores,
                        fullStore.sumulas,
                        fullStore.eventos,
                        fullStore.jogos
                      )
                    );
                    setRosterRepairResult(null);
                    setRosterFeedback(null);
                    setRosterModalOpen(true);
                  }}
                  className="min-h-[32px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                >
                  Diagnosticar agora
                </button>
              )}
            </div>
          )}

          <div className="space-y-4">
            {times
              .slice(0, 5)
              .filter((t) => selectedTimeElenco === 'todos' || selectedTimeElenco === t.id)
              .map((currentTeam) => {
                const players = associados
                  .filter((a) => a.timeId === currentTeam.id)
                  .sort((a, b) => (a.numeroCamisa ?? 99) - (b.numeroCamisa ?? 99));

                return (
                  <div
                    key={currentTeam.id}
                    className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <TeamEscudo team={currentTeam} size="lg" />
                        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {currentTeam.nomeTime}{' '}
                          {currentTeam.sigla ? `(${currentTeam.sigla})` : ''} · {players.length}{' '}
                          atletas
                        </h3>
                      </div>

                      {nivelAcesso === 'direcao' && (
                        <div className="flex flex-wrap items-center gap-2">
                          {onOpenEscudoManager && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenEscudoManager({
                                  initialTab: 'atuais',
                                  focusTeamId: currentTeam.id,
                                })
                              }
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Shield className="w-3.5 h-3.5" />
                              <span>Alterar escudo</span>
                            </button>
                          )}
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              Capitão (C):
                            </span>
                            <select
                              value={
                                currentTeam.capitaoAssociadoId ||
                                players.find((pl) => pl.ehCapitao)?.id ||
                                ''
                              }
                              onChange={(e) =>
                                onUpdateTime(currentTeam.id, {
                                  capitaoAssociadoId: e.target.value || undefined,
                                })
                              }
                              aria-label={`Capitão do ${currentTeam.nomeTime}`}
                              className="min-h-[36px] px-2.5 rounded-xl border border-amber-400/50 bg-amber-400/10 text-xs font-bold text-slate-900 dark:text-white"
                            >
                              <option value="">Selecionar capitão...</option>
                              {players.map((pl) => (
                                <option key={pl.id} value={pl.id}>
                                  #{String(pl.numeroCamisa ?? 0).padStart(2, '0')}{' '}
                                  {pl.apelido || pl.nome}
                                </option>
                              ))}
                            </select>
                          </div>

                          <span className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-[11px] font-mono text-slate-500 dark:text-slate-400 inline-flex items-center">
                            ID oficial: {currentTeam.id}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {players.map((p) => {
                        const st = statsMap[p.id];
                        const isCap = currentTeam.capitaoAssociadoId
                          ? currentTeam.capitaoAssociadoId === p.id
                          : Boolean(p.ehCapitao);
                        const roleTags = `${p.ehGoleiro || isCap ? ' ' : ''}${p.ehGoleiro ? '(G)' : ''}${isCap ? '(C)' : ''}`;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onSelectAssociado(p)}
                            className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer ${
                              isCap
                                ? 'bg-amber-400/10 border-amber-400/50 hover:border-amber-400'
                                : 'bg-slate-50 dark:bg-[#071716]/70 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-lg bg-[#112E2B] text-[#A3E635] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                                {String(p.numeroCamisa ?? '-').padStart(2, '0')}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {p.apelido || p.nome}
                                  {roleTags}
                                </p>
                                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {p.ehGoleiro ? 'Goleiro' : p.posicao} ·{' '}
                                  {p.ehAssociadoOficial ? 'Associado (A)' : 'Visitante'}
                                </p>
                              </div>
                            </div>
                            <div className="text-right text-[11px] font-mono shrink-0">
                              {st && st.gols > 0 && (
                                <span className="block font-bold text-[#65A30D] dark:text-[#A3E635]">
                                  {st.gols}G
                                </span>
                              )}
                              {st && st.assistencias > 0 && (
                                <span className="block text-sky-500">{st.assistencias}A</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* SUB-ABA: RANKINGS & COMPARADOR DE ATLETAS */}
      {effectiveSubTab === 'rankings' && (
        <RankingsTab
          associados={associados}
          times={times}
          jogos={jogos}
          eventos={eventos}
          sumulas={sumulas}
          golsLegacy={golsLegacy}
          votosCapitaes={votosCapitaes}
          revelacoesRodada={revelacoesRodada}
          melhoresPorJogador={melhoresPorJogador}
          campeoesHistoricos={campeoesHistoricos}
          recopas={recopas}
          eventosPontuacao={eventosPontuacao}
          calendarioPresencas={calendarioPresencas}
          capasConfig={capasConfig}
          planilhaRegistros={planilhaRegistros}
          disciplinaConfig={disciplinaConfig}
          campeonato={campeonato}
          onSelectAssociado={onSelectAssociado}
        />
      )}

      {/* SUB-ABA 4: DISCIPLINA & REGRAS EXCLUSIVAS DE CAMPEONATOS */}
      {effectiveSubTab === 'disciplina' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0C2422] border border-emerald-900/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#C9A227]/15 text-[#9A740C] dark:text-[#D4AF37] text-[10px] font-extrabold uppercase tracking-wider">
                Ambiente 2 · Regras Exclusivas de Campeonatos &amp; Copa Vinícius Moreira
              </span>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Suspensões e Cartões de Campeonato não se aplicam ao Baba da Chácara
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cartões vermelhos e amarelos desta competição (como o cartão de 1ª rodada do Alex) são cumpridos exclusivamente nos jogos do Campeonato / Copa Vinícius Moreira.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ShareMenuButton
                label="Compartilhar boletim"
                onShareImage={() => {
                  const texto = buildTextoDisciplinaWhatsApp({
                    campeonato,
                    suspensos: disciplina.suspensos,
                    pendurados: disciplina.pendurados,
                    limiteAmarelos: disciplinaConfig.amarelosParaSuspensao,
                  });
                  return compartilharImagemDisciplina({
                    campeonato,
                    suspensos: disciplina.suspensos,
                    pendurados: disciplina.pendurados,
                    limiteAmarelos: disciplinaConfig.amarelosParaSuspensao,
                    shareText: texto,
                  });
                }}
                onShareText={() => {
                  const texto = buildTextoDisciplinaWhatsApp({
                    campeonato,
                    suspensos: disciplina.suspensos,
                    pendurados: disciplina.pendurados,
                    limiteAmarelos: disciplinaConfig.amarelosParaSuspensao,
                  });
                  return compartilharTextoWhatsApp('Boletim Disciplinar — Baba da Chácara', texto);
                }}
                onCopyText={() => {
                  const texto = buildTextoDisciplinaWhatsApp({
                    campeonato,
                    suspensos: disciplina.suspensos,
                    pendurados: disciplina.pendurados,
                    limiteAmarelos: disciplinaConfig.amarelosParaSuspensao,
                  });
                  return copiarTextoSeguro(texto);
                }}
              />
              {onOpenDisciplinaAnual && (
                <button
                  type="button"
                  onClick={onOpenDisciplinaAnual}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-emerald-900/50 hover:border-[#A3E635] text-slate-800 dark:text-[#A3E635] text-xs font-extrabold shrink-0 cursor-pointer"
                >
                  Disciplina Anual do Baba →
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#0C2422] border border-red-500/40 rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-red-500 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5" />
                <span>Suspensos para a Próxima Rodada ({disciplina.suspensos.length})</span>
              </h3>
              {disciplina.suspensos.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhum atleta suspenso no momento.
                </p>
              ) : (
                <div className="space-y-2">
                  {disciplina.suspensos.map((item) => (
                    <div
                      key={item.associado.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-red-500/10 border border-red-500/30"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectAssociado(item.associado)}
                          className="text-xs font-bold text-slate-900 dark:text-white hover:underline cursor-pointer"
                        >
                          {item.associado.nome}
                        </button>
                        <p className="text-[11px] text-red-400">{item.motivoSuspensao}</p>
                      </div>
                      <span className="font-mono text-xs font-bold text-red-400">
                        🟥 {item.vermelhos} · 🟨 {item.amarelosAtivos}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#0C2422] border border-amber-400/50 rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-amber-500 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                <span>Pendurados ({disciplina.pendurados.length})</span>
              </h3>
              {disciplina.pendurados.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhum atleta pendurado (a 1 amarelo da suspensão).
                </p>
              ) : (
                <div className="space-y-2">
                  {disciplina.pendurados.map((item) => (
                    <div
                      key={item.associado.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-amber-400/10 border border-amber-400/30"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectAssociado(item.associado)}
                        className="text-xs font-bold text-slate-900 dark:text-white hover:underline cursor-pointer"
                      >
                        {item.associado.nome}
                      </button>
                      <span className="font-mono text-xs font-bold text-amber-500">
                        🟨 {item.amarelosAtivos}/{disciplinaConfig.amarelosParaSuspensao}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Ocorrências & Decisões da Comissão no Campeonato */}
          {(() => {
            const processosCamp = disciplinaProcessos
              .filter((p) => p.origem === 'campeonato')
              .slice()
              .sort((a, b) => (b.dataIso || '').localeCompare(a.dataIso || ''));
            if (processosCamp.length === 0) return null;
            return (
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    <span>Ocorrências &amp; Decisões da Comissão ({processosCamp.length})</span>
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {nivelAcesso === 'direcao'
                      ? 'Clique no status (ex.: Na comissão) para registrar ou editar a decisão'
                      : 'Clique no status para consultar os detalhes da Comissão'}
                  </span>
                </div>
                <div className="space-y-2">
                  {processosCamp.map((proc) => {
                    const assoc = associados.find((a) => a.id === proc.associadoId);
                    const summary = getComissaoDecisaoSummary(proc);
                    return (
                      <div
                        key={proc.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <ComissaoStatusBadge
                              status={proc.status}
                              canDecide={nivelAcesso === 'direcao'}
                              onClick={() => setComissaoModalProcId(proc.id)}
                            />
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {formatDataBR(proc.dataIso)}
                            </span>
                            {assoc ? (
                              <button
                                type="button"
                                onClick={() => onSelectAssociado(assoc)}
                                className="text-xs font-bold text-slate-900 dark:text-white hover:underline cursor-pointer"
                              >
                                {assoc.nome}
                              </button>
                            ) : (
                              <span className="text-xs font-bold text-slate-900 dark:text-white">
                                Atleta ({proc.associadoId})
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {proc.descricao}
                          </p>
                          <p
                            className={`text-[11px] font-semibold ${
                              summary.isPending && summary.headline === 'Sem decisão registrada'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-[#A3E635]'
                            }`}
                          >
                            {summary.headline}
                            {summary.details && summary.headline !== summary.details
                              ? ` · ${summary.details}`
                              : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Configurações de Disciplina (Direção) */}
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Regras Disciplinares</span>
              </h3>
              {nivelAcesso === 'direcao' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDisciplinaConfig({
                      zeradoParaMataMata: true,
                      zeradoEm: new Date().toISOString(),
                    })
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Zerar amarelos acumulados (fim fase de grupos)</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between">
                <span>Amarelos para suspensão automática:</span>
                {nivelAcesso === 'direcao' ? (
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={disciplinaConfig.amarelosParaSuspensao}
                    onChange={(e) =>
                      onUpdateDisciplinaConfig({
                        amarelosParaSuspensao: Math.max(1, Number(e.target.value) || 3),
                      })
                    }
                    className="w-16 min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-center font-mono font-bold"
                  />
                ) : (
                  <strong className="font-mono">{disciplinaConfig.amarelosParaSuspensao}</strong>
                )}
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between">
                <span>Jogos de suspensão por vermelho:</span>
                {nivelAcesso === 'direcao' ? (
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={disciplinaConfig.jogosSuspensaoVermelho}
                    onChange={(e) =>
                      onUpdateDisciplinaConfig({
                        jogosSuspensaoVermelho: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-16 min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-center font-mono font-bold"
                  />
                ) : (
                  <strong className="font-mono">{disciplinaConfig.jogosSuspensaoVermelho}</strong>
                )}
              </div>
            </div>
          </div>

          {/* Regulamento Exclusivo — Campeonatos & Copa Vinícius Moreira */}
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#C9A227]" />
                <span>Regulamento Exclusivo — Campeonatos &amp; Copa Vinícius Moreira</span>
              </h3>
              {nivelAcesso === 'direcao' && onUpdateRegulamentoCampeonato && (
                <button
                  type="button"
                  onClick={() => {
                    setRegCampDraft(regulamentoCampeonato);
                    setEditingRegCamp(!editingRegCamp);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{editingRegCamp ? 'Fechar Edição' : 'Editar Regulamento do Campeonato'}</span>
                </button>
              )}
            </div>
            {editingRegCamp && nivelAcesso === 'direcao' && onUpdateRegulamentoCampeonato ? (
              <div className="space-y-2">
                <textarea
                  rows={6}
                  value={regCampDraft}
                  onChange={(e) => setRegCampDraft(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs leading-relaxed"
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdateRegulamentoCampeonato(regCampDraft);
                    setEditingRegCamp(false);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                >
                  Salvar Regulamento de Campeonatos
                </button>
              </div>
            ) : (
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 rounded-xl p-3.5">
                {regulamentoCampeonato ||
                  'Regras exclusivas dos Campeonatos e Copa Vinícius Moreira em vigor.'}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* SUB-ABA 4: VOTAÇÃO DA RODADA */}
      {effectiveSubTab === 'votacao' && (
        <VotacaoCapitaesTab
          nivelAcesso={nivelAcesso}
          loggedAssociado={loggedAssociado}
          isYuri={isYuri}
          isFirebaseAdmin={isFirebaseAdmin}
          votosSelecaoSyncStatus={votosSelecaoSyncStatus}
          anulacoesVoto={anulacoesVoto}
          times={times}
          jogos={jogos}
          associados={associados}
          sumulas={sumulas}
          eventos={eventos}
          votosCapitaes={votosCapitaes}
          revelacoesRodada={revelacoesRodada}
          selecaoPrazos={selecaoPrazos}
          mostrarVotosIndividuaisPorRodada={mostrarVotosIndividuaisPorRodada}
          onSubmitVotoCapitao={onSubmitVotoCapitao}
          onRefreshVotos={onRefreshVotos}
          onOpenDiagnostico={onOpenDiagnostico}
          onConnectDirecao={onConnectDirecao}
          onUpdateSelecaoPrazo={onUpdateSelecaoPrazo}
          onAnnulVotoCapitao={onAnnulVotoCapitao}
          onToggleMostrarVotosIndividuais={onToggleMostrarVotosIndividuais}
          onRevealRodada={onRevealRodada}
          onHideRevealRodada={onHideRevealRodada}
          onSelectAssociado={onSelectAssociado}
          onOpenSelecaoOficial={(rod) => {
            setRodadaSelecao(rod);
            onChangeSubTab('selecao');
          }}
          guestInviteContext={guestInviteContext}
        />
      )}

      {/* SUB-ABA 6: VENCEDORES / TIME IDEAL (POR DIA DE JOGO) */}
      {effectiveSubTab === 'selecao' && (isYuri || hasVisibleResultRound) && (() => {
        const availableRounds = dynamicRounds.filter(
          (r) => isYuri || isRoundVisiblePublicly(r)
        );
        const activeRodada = availableRounds.includes(rodadaSelecao)
          ? rodadaSelecao
          : availableRounds[0] ?? 1;
        const activeDiaInfo = diasDeVotacao.find((d) => d.rodadaRef === activeRodada) || null;
        const matchesActiveDia = (r: number) =>
          activeRodada === 3
            ? r >= 3 && r < RODADA_SELECAO_CAMPEONATO
            : r === activeRodada;
        const rev =
          revelacoesRodada.find((item) => item.rodada === activeRodada) ??
          (activeRodada === 3
            ? revelacoesRodada.find(
                (item) => item.rodada > 3 && item.rodada < RODADA_SELECAO_CAMPEONATO
              )
            : undefined) ??
          null;
        const roundVotesForActive = votosCapitaes.filter((v) => matchesActiveDia(v.rodada));
        const computed =
          roundVotesForActive.length > 0
            ? calcularResultadoSelecaoLivre({
                rodada: activeRodada,
                votos: roundVotesForActive,
                associados,
                jogos,
                eventos,
                sumulas,
                dataIsoFilter: activeDiaInfo?.dataIso,
              })
            : null;

        const effectiveReveal: RevelacaoRodada | null = rev?.revelada
          ? rev
          : computed &&
            (computed.melhorJogadorId || (computed.goleiroId && computed.linhaIds.length === 6))
          ? {
              rodada: activeRodada,
              revelada: !getStatusPrazoVotacao(selecaoPrazos[activeRodada], Date.now()).aberta,
              reveladaEm: new Date().toISOString(),
              melhorJogadorId: computed.melhorJogadorId,
              goleiroId: computed.goleiroId,
              linhaIds: computed.linhaIds,
              linhaEscalacao: computed.linhaEscalacao,
              melhorJogadorVotos: computed.melhorJogadorVotos,
              desempateMelhorPorYuri: computed.desempateMelhorPorYuri,
              votosPorJogador: computed.votosPorJogador,
            }
          : null;

        const tituloDiaShare = activeDiaInfo
          ? `Seleção do Dia — ${activeDiaInfo.tituloCompleto}`
          : `Seleção da ${activeRodada}ª Rodada`;
        const dataDiaShare = activeDiaInfo?.dataFormatada;
        const goleiroObj = effectiveReveal?.goleiroId
          ? assocMap.get(effectiveReveal.goleiroId) ?? null
          : null;
        const linhaSlotsShare = effectiveReveal
          ? (effectiveReveal.linhaEscalacao && effectiveReveal.linhaEscalacao.length === 6
              ? effectiveReveal.linhaEscalacao
              : effectiveReveal.linhaIds.slice(0, 6).map((id, idx) => ({
                  associadoId: id,
                  zona: (idx < 2 ? 'ZAG' : idx < 4 ? 'MEI' : 'ATA') as 'ZAG' | 'MEI' | 'ATA',
                }))
            )
              .map((item) => {
                const assoc = assocMap.get(item.associadoId);
                return assoc ? { associado: assoc, zona: item.zona } : null;
              })
              .filter(
                (entry): entry is { associado: Associado; zona: 'ZAG' | 'MEI' | 'ATA' } =>
                  Boolean(entry)
              )
          : [];
        const melhorJogadorObj = effectiveReveal?.melhorJogadorId
          ? assocMap.get(effectiveReveal.melhorJogadorId) ?? null
          : null;
        const melhorTeamObj = melhorJogadorObj?.timeId
          ? teamMap.get(melhorJogadorObj.timeId)
          : undefined;
        const melhorStatsObj = melhorJogadorObj ? statsMap[melhorJogadorObj.id] : undefined;
        const melhorVotosQtd = melhorJogadorObj
          ? effectiveReveal?.melhorJogadorVotos ??
            effectiveReveal?.votosPorJogador?.[melhorJogadorObj.id]
          : undefined;

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {availableRounds.map((r) => {
                  const diaObj = diasDeVotacao.find((d) => d.rodadaRef === r);
                  const btnLabel = diaObj
                    ? diaObj.tituloCompleto
                    : `Rodada ${r}`;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRodadaSelecao(r)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        activeRodada === r
                          ? 'bg-[#A3E635] text-[#071716]'
                          : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {btnLabel}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ShareMenuButton
                  compact
                  label="Compartilhar Time"
                  disabledReason={
                    !effectiveReveal?.revelada
                      ? 'Disponível após encerrar e publicar a votação'
                      : !goleiroObj || linhaSlotsShare.length !== 6
                      ? 'Escalação completa ainda não definida'
                      : undefined
                  }
                  onShareImage={() => {
                    const texto = buildTextoTimeDaRodadaWhatsApp({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      melhorJogador: melhorJogadorObj,
                      melhorVotos: melhorVotosQtd,
                      goleiro: goleiroObj,
                      linha: linhaSlotsShare,
                      times,
                    });
                    return compartilharImagemTimeDaRodada({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      goleiro: goleiroObj,
                      linha: linhaSlotsShare,
                      melhorJogadorId: melhorJogadorObj?.id,
                      votosPorJogador: effectiveReveal?.votosPorJogador,
                      times,
                      shareText: texto,
                    });
                  }}
                  onShareText={() => {
                    const texto = buildTextoTimeDaRodadaWhatsApp({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      melhorJogador: melhorJogadorObj,
                      melhorVotos: melhorVotosQtd,
                      goleiro: goleiroObj,
                      linha: linhaSlotsShare,
                      times,
                    });
                    return compartilharTextoWhatsApp(`${tituloDiaShare} — Baba da Chácara`, texto);
                  }}
                  onCopyText={() => {
                    const texto = buildTextoTimeDaRodadaWhatsApp({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      melhorJogador: melhorJogadorObj,
                      melhorVotos: melhorVotosQtd,
                      goleiro: goleiroObj,
                      linha: linhaSlotsShare,
                      times,
                    });
                    return copiarTextoSeguro(texto);
                  }}
                />
                <ShareMenuButton
                  compact
                  label="Compartilhar MVP"
                  disabledReason={
                    !effectiveReveal?.revelada || !melhorJogadorObj
                      ? 'Disponível após encerrar e publicar o MVP'
                      : undefined
                  }
                  onShareImage={() => {
                    if (!melhorJogadorObj) {
                      return Promise.resolve({ shared: false, downloaded: false });
                    }
                    const texto = buildTextoMvpWhatsApp({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      melhorJogador: melhorJogadorObj,
                      time: melhorTeamObj,
                      votos: melhorVotosQtd,
                    });
                    return compartilharImagemMvp({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      melhorJogador: melhorJogadorObj,
                      time: melhorTeamObj,
                      votos: melhorVotosQtd,
                      gols: melhorStatsObj?.gols,
                      assistencias: melhorStatsObj?.assistencias,
                      shareText: texto,
                    });
                  }}
                  onShareText={() => {
                    if (!melhorJogadorObj) {
                      return Promise.resolve({ shared: false, copied: false });
                    }
                    const texto = buildTextoMvpWhatsApp({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      melhorJogador: melhorJogadorObj,
                      time: melhorTeamObj,
                      votos: melhorVotosQtd,
                    });
                    return compartilharTextoWhatsApp(
                      `Melhor Jogador — ${tituloDiaShare}`,
                      texto
                    );
                  }}
                  onCopyText={() => {
                    if (!melhorJogadorObj) return Promise.resolve(false);
                    const texto = buildTextoMvpWhatsApp({
                      campeonato,
                      tituloRodada: tituloDiaShare,
                      dataLabel: dataDiaShare,
                      melhorJogador: melhorJogadorObj,
                      time: melhorTeamObj,
                      votos: melhorVotosQtd,
                    });
                    return copiarTextoSeguro(texto);
                  }}
                />
              </div>
            </div>
            <SelecaoRodadaSvg
              rodada={activeRodada}
              tituloOverride={
                activeDiaInfo
                  ? `Seleção do Dia — ${activeDiaInfo.tituloCompleto}`
                  : undefined
              }
              melhorLabelOverride={
                activeDiaInfo ? `Melhor Jogador · Dia ${activeDiaInfo.dataFormatada}` : undefined
              }
              jogadores={isYuri ? selecaoRodada : []}
              revelacao={
                isYuri || isRoundVisiblePublicly(activeRodada) ? effectiveReveal : null
              }
              associados={associados}
              times={times}
              isYuri={isYuri}
              showDiretoriaDetails={nivelAcesso === 'direcao' || isYuri}
              onSelectAssociado={onSelectAssociado}
            />
          </div>
        );
      })()}

      {/* SUB-ABA 7: SELEÇÃO DO CAMPEONATO (RODADA FIXA 50) */}
      {effectiveSubTab === 'selecaoCampeonato' && (
        <VotacaoCapitaesTab
          rodadaFixa={RODADA_SELECAO_CAMPEONATO}
          nivelAcesso={nivelAcesso}
          loggedAssociado={loggedAssociado}
          isYuri={isYuri}
          isFirebaseAdmin={isFirebaseAdmin}
          votosSelecaoSyncStatus={votosSelecaoSyncStatus}
          anulacoesVoto={anulacoesVoto}
          times={times}
          jogos={jogos}
          associados={associados}
          sumulas={sumulas}
          eventos={eventos}
          votosCapitaes={votosCapitaes}
          revelacoesRodada={revelacoesRodada}
          selecaoPrazos={selecaoPrazos}
          mostrarVotosIndividuaisPorRodada={mostrarVotosIndividuaisPorRodada}
          onSubmitVotoCapitao={onSubmitVotoCapitao}
          onRefreshVotos={onRefreshVotos}
          onOpenDiagnostico={onOpenDiagnostico}
          onConnectDirecao={onConnectDirecao}
          onUpdateSelecaoPrazo={onUpdateSelecaoPrazo}
          onAnnulVotoCapitao={onAnnulVotoCapitao}
          onMoveVotosRodada={onMoveVotosRodada}
          onToggleMostrarVotosIndividuais={onToggleMostrarVotosIndividuais}
          onRevealRodada={onRevealRodada}
          onHideRevealRodada={onHideRevealRodada}
          onSelectAssociado={onSelectAssociado}
        />
      )}

      {/* SUB-ABA 8: DEFINIÇÃO MANUAL DE CAPITÃES (DIREÇÃO) + VOTAÇÃO DE CAPITÃES */}
      {effectiveSubTab === 'capitaes' && (
        <div className="space-y-4">
          {nivelAcesso === 'direcao' && (
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    Definir Capitães dos Times (Manual · Direção)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Escolha manualmente o capitão de cada equipe (atualiza o time e o marcador (C) no elenco).
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {times.map((team) => {
                  const roster = getRosterPlayersForTeam(team.id, associados, elencoJogadores);
                  const currentCapId =
                    team.capitaoAssociadoId || roster.find((pl) => pl.ehCapitao)?.id || '';
                  return (
                    <div
                      key={`cap-manual-${team.id}`}
                      className="rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <TeamEscudo team={team} size="sm" />
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {team.nomeTime}
                        </span>
                      </div>
                      <select
                        value={currentCapId}
                        onChange={(e) =>
                          onUpdateTime(team.id, {
                            capitaoAssociadoId: e.target.value || undefined,
                          })
                        }
                        aria-label={`Definir capitão do ${team.nomeTime}`}
                        className="w-full min-h-[38px] px-2.5 rounded-xl border border-amber-400/50 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-900 dark:text-white"
                      >
                        <option value="">Selecionar capitão...</option>
                        {roster.map((pl) => (
                          <option key={pl.id} value={pl.id}>
                            #{String(pl.numeroCamisa ?? 0).padStart(2, '0')}{' '}
                            {pl.apelido || pl.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {eleicaoCapitaesConfig && (
            <EleicaoCapitaesTab
              nivelAcesso={nivelAcesso}
              loggedAssociado={loggedAssociado || undefined}
              isYuri={isYuri}
              associados={associados}
              times={times}
              config={eleicaoCapitaesConfig}
              votos={votosEleicaoCapitaes}
              onUpdateConfig={(patch) => onUpdateEleicaoCapitaesConfig?.(patch)}
              onSubmitVoto={
                onSubmitVotoEleicaoCapitao ||
                (async () => ({ ok: false, error: 'Handler indisponível.' }))
              }
              onDeleteVoto={
                onDeleteVotoEleicaoCapitao ||
                (async () => ({ ok: false, error: 'Handler indisponível.' }))
              }
              onSelectAssociado={onSelectAssociado}
            />
          )}
        </div>
      )}

      {/* SUB-ABA: NOTAS DOS CAPITÃES (EXCLUSIVA DA DIREÇÃO) */}
      {effectiveSubTab === 'notasCapitaes' && isDirecaoOnly && (
        <NotasCapitaesTab
          nivelAcesso={nivelAcesso}
          isYuri={isYuri}
          associados={associados}
          times={times}
          votosCapitaes={votosCapitaes}
          diasDeVotacao={diasDeVotacao}
          onRefreshVotos={onRefreshVotos}
          onSelectAssociado={onSelectAssociado}
        />
      )}

      {/* SUB-ABA 9: INSCRIÇÃO PRÓXIMOS CAMPEONATOS (JUNHO / JULHO DE 2027) */}
      {effectiveSubTab === 'inscricao2027' && inscricoes2027Config && (
        <InscricaoCampeonatosTab
          nivelAcesso={nivelAcesso}
          loggedAssociado={loggedAssociado || undefined}
          isYuri={isYuri}
          associados={associados}
          config={inscricoes2027Config}
          inscricoes={inscricoes2027}
          onUpdateConfig={(patch) => onUpdateInscricoes2027Config?.(patch)}
          onSaveInscricao={
            onSaveInscricao2027 ||
            (async () => ({ ok: false, error: 'Handler indisponível.' }))
          }
          onDeleteInscricao={
            onDeleteInscricao2027 ||
            (async () => ({ ok: false, error: 'Handler indisponível.' }))
          }
          onSelectAssociado={onSelectAssociado}
        />
      )}

      {/* SUB-ABA 10: CAMPEÕES HISTÓRICOS & COPA VINÍCIUS MOREIRA */}
      {effectiveSubTab === 'historico' && configuracoes && (
        <CampeoesHistoria
          nivelAcesso={nivelAcesso}
          configuracoes={configuracoes}
          campeoes={campeoesHistoricos}
          recopas={recopas}
          associados={associados}
          times={times}
          campeonatoAtual={campeonato}
          jogos={jogos}
          eventos={eventos}
          sumulas={sumulas}
          onUpdateConfig={(patch) => onUpdateConfig?.(patch)}
          onAddCampeao={(c) => onAddCampeaoHistorico?.(c)}
          onUpdateCampeao={(id, p) => onUpdateCampeaoHistorico?.(id, p)}
          onDeleteCampeao={(id) => onDeleteCampeaoHistorico?.(id)}
          onAddRecopa={(r) => onAddRecopa?.(r)}
          onUpdateRecopa={(id, p) => onUpdateRecopa?.(id, p)}
          onOpenImportarCopaFacil={onOpenImportarCopaFacilHistorico}
          onOpenEscudoManager={
            onOpenEscudoManager
              ? () => onOpenEscudoManager({ initialTab: 'historicos' })
              : undefined
          }
          onAssignApelidoAssociado={onAssignApelidoAssociado}
          onCreateAssociadoWithInvite={onCreateAssociadoWithInvite}
          onOpenRecopaAmbiente={onOpenRecopaAmbiente}
          onUpdateCampeonatoAtual={onUpdateCampeonato}
        />
      )}

      <ModoTelaoModal
        open={telaoOpen}
        onClose={() => setTelaoOpen(false)}
        campeonato={campeonato}
        times={times}
        jogos={jogos}
        eventos={eventos}
        sumulas={sumulas}
        associados={associados}
        classificacao={classificacao}
      />

      {dupModalOpen && dupReport && fullStore && (
        <div
          className="fixed inset-0 z-[88] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Verificar Jogos Duplicados
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Comparação por data + times (mandante/visitante normalizados)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDupModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs flex-1">
              {dupReport.removedCount === 0 ? (
                <div className="p-4 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635] font-bold">
                  Nenhum jogo duplicado encontrado. Todos os {dupReport.nextState.jogos.length} jogos possuem confronto único.
                </div>
              ) : (
                <>
                  {(() => {
                    const totalEv = dupReport.groups.reduce((acc, g) => acc + g.remappedEventos, 0);
                    const totalSum = dupReport.groups.reduce((acc, g) => acc + g.remappedSumulas, 0);
                    return (
                      <div className="p-3.5 rounded-xl bg-amber-400/15 border border-amber-400/50 text-amber-800 dark:text-amber-200 space-y-1">
                        <p className="font-extrabold">
                          {dupReport.groups.length} grupo(s) duplicado(s) detectado(s) ·{' '}
                          {dupReport.removedCount} jogo(s) excedente(s) serão removidos e{' '}
                          {totalEv} evento(s) / {totalSum} súmula(s) unificados no jogo principal.
                        </p>
                      </div>
                    );
                  })()}

                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {dupReport.groups.map((g) => (
                      <div
                        key={g.canonicalKey}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 space-y-1"
                      >
                        <p className="font-bold text-slate-900 dark:text-white">
                          {teamMap.get(g.kept.timeMandanteId)?.nomeTime || g.kept.timeMandanteId} ×{' '}
                          {teamMap.get(g.kept.timeVisitanteId)?.nomeTime || g.kept.timeVisitanteId} ({g.kept.rotuloData})
                        </p>
                        <p className="text-[11px] font-mono text-[#65A30D] dark:text-[#A3E635]">
                          Mantido: {g.kept.id}
                        </p>
                        <p className="text-[11px] font-mono text-red-500">
                          Removido(s): {g.removed.map((r) => r.id).join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {dupFeedback && (
                <div
                  className={`p-3 rounded-xl border font-bold ${
                    dupFeedback.ok
                      ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                      : 'bg-red-500/10 border-red-500/40 text-red-500'
                  }`}
                >
                  {dupFeedback.text}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => downloadStoreBackupJson(fullStore, 'baba_antes_dedup')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar cópia (JSON)</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {onRepararTudo && (
                  <button
                    type="button"
                    disabled={runningFullRepair || applyingDup}
                    onClick={async () => {
                      await handleRepararTudoClick();
                      setDupModalOpen(false);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    {runningFullRepair ? 'Reparando...' : 'Reparar tudo'}
                  </button>
                )}
                {dupReport.removedCount > 0 && onApplyCleanedStore && (
                  <button
                    type="button"
                    disabled={applyingDup}
                    onClick={async () => {
                      setApplyingDup(true);
                      setDupFeedback(null);
                      try {
                        const pub = await onApplyCleanedStore(dupReport.nextState);
                        if (pub.ok) {
                          setDupFeedback({
                            ok: true,
                            text: `✅ ${dupReport.removedCount} duplicado(s) removido(s) e publicado no servidor.`,
                          });
                          setDupReport(limparJogosDuplicadosState(dupReport.nextState));
                        } else {
                          setDupFeedback({
                            ok: false,
                            text: `❌ Falhou ao publicar: ${pub.message}`,
                          });
                        }
                      } finally {
                        setApplyingDup(false);
                      }
                    }}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold cursor-pointer"
                  >
                    {applyingDup ? 'Publicando...' : 'Remover duplicados e publicar'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {calOficialModalOpen && calOficialPreview && fullStore && (
        <div
          className="fixed inset-0 z-[88] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-sky-500" />
                  <span>Aplicar Calendário Oficial (12º Campeonato)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Prévia segura: só jogos agendados sem eventos ou súmula iniciada mudam de sábado/horário; placares, súmulas e eventos são preservados.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCalOficialModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {!calOficialPreview.changed &&
              calOficialPreview.conflitosIdaVolta.length === 0 &&
              calOficialPreview.jaRealizadosNaoMovidos.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635] font-bold">
                  Todos os jogos já estão alinhados com o calendário oficial (1ª rodada: 7 jogos · 2ª rodada: 7 jogos · 3ª rodada: 6 jogos + Final).
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30">
                      <p className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
                        Mudam de sábado
                      </p>
                      <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                        {calOficialPreview.mudancasSabado.length}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40">
                      <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                        Duplicados unidos
                      </p>
                      <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                        {calOficialPreview.duplicadosUnidos.length}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                      <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-[#A3E635]">
                        Jogos criados
                      </p>
                      <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                        {calOficialPreview.jogosCriados.length}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30">
                      <p className="text-[10px] font-bold uppercase text-red-600 dark:text-red-400">
                        Protegidos / Ida-Volta
                      </p>
                      <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                        {calOficialPreview.jaRealizadosNaoMovidos.length +
                          calOficialPreview.conflitosIdaVolta.length}
                      </p>
                    </div>
                  </div>

                  {calOficialPreview.conflitosIdaVolta.length > 0 && (
                    <div className="space-y-2 p-3.5 rounded-xl bg-red-500/10 border border-red-500/40">
                      <p className="font-extrabold text-red-600 dark:text-red-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          Conflitos de Ida / Volta detectados (confirme individualmente antes de trocar):
                        </span>
                      </p>
                      {calOficialPreview.conflitosIdaVolta.map((c) => {
                        const checked = calOficialConfirmIds.includes(c.conflictKey);
                        return (
                          <div
                            key={c.conflictKey}
                            className="p-3 rounded-xl bg-white dark:bg-[#071716]/90 border border-red-500/30 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {c.placarLabel}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-500 text-[10px] font-bold uppercase">
                                {c.statusAtual} · {c.faseAtual.toUpperCase()}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">
                              Atual: <strong>{c.sabadoAtualLabel}</strong> ({c.faseAtual}) · Calendário indica{' '}
                              <strong>{c.faseSugeridaPeloCalendario.toUpperCase()}</strong> em{' '}
                              <strong>{c.sabadoDestinoLabel}</strong>.
                            </p>
                            {c.canSwapSafely ? (
                              <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const nextIds = e.target.checked
                                      ? [...calOficialConfirmIds, c.conflictKey]
                                      : calOficialConfirmIds.filter((id) => id !== c.conflictKey);
                                    setCalOficialConfirmIds(nextIds);
                                    setCalOficialPreview(
                                      previewAplicarCalendarioOficialState(fullStore, nextIds)
                                    );
                                  }}
                                  className="w-4 h-4 accent-[#A3E635]"
                                />
                                <span className="font-bold text-slate-800 dark:text-slate-100">
                                  Confirmar troca individual: mover resultado de{' '}
                                  {c.faseAtual.toUpperCase()} para {c.faseSugeridaPeloCalendario.toUpperCase()}
                                </span>
                              </label>
                            ) : (
                              <p className="text-[11px] font-semibold text-red-500">
                                Troca bloqueada automaticamente: {c.blockedReason}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {calOficialPreview.jaRealizadosNaoMovidos.length > 0 && (
                    <div className="space-y-2 p-3.5 rounded-xl bg-amber-400/10 border border-amber-400/40">
                      <p className="font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <Shield className="w-4 h-4 shrink-0" />
                        <span>Jogos já realizados protegidos (não serão movidos automaticamente):</span>
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {calOficialPreview.jaRealizadosNaoMovidos.map((p) => (
                          <div
                            key={p.jogoId}
                            className="p-2.5 rounded-lg bg-white dark:bg-[#071716]/85 border border-amber-400/30 space-y-0.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {p.placarLabel}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                                {p.motivo}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">
                              Sábado atual mantido: <strong>{p.sabadoAtualLabel}</strong> · Previsto no calendário:{' '}
                              {p.sabadoCalendarioLabel} ({p.faseAtual})
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {calOficialPreview.mudancasSabado.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        Jogos agendados que mudam de sábado / horário ({calOficialPreview.mudancasSabado.length}):
                      </p>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {calOficialPreview.mudancasSabado.map((m) => (
                          <div
                            key={m.jogoId}
                            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="font-bold text-slate-900 dark:text-white">
                              {m.confrontoLabel} ({m.fase.toUpperCase()})
                            </span>
                            <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300">
                              {m.deLabel} → <strong>{m.paraLabel}</strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {calOficialPreview.duplicadosUnidos.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        Duplicados do mesmo confronto e fase que serão unidos ({calOficialPreview.duplicadosUnidos.length}):
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {calOficialPreview.duplicadosUnidos.map((d) => (
                          <div
                            key={d.canonicalKey}
                            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 space-y-0.5"
                          >
                            <p className="font-bold text-slate-900 dark:text-white">
                              {d.confrontoLabel} ({d.fase.toUpperCase()})
                            </p>
                            <p className="text-[11px] font-mono text-[#65A30D] dark:text-[#A3E635]">
                              Mantido: {d.keptJogoId} · Removido(s): {d.removedJogoIds.join(', ')} (
                              {d.remappedSumulas} súmula(s), {d.remappedEventos} evento(s) preservados)
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {calOficialPreview.jogosCriados.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        Jogos faltantes que serão criados como agendados ({calOficialPreview.jogosCriados.length}):
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {calOficialPreview.jogosCriados.map((c) => (
                          <div
                            key={c.jogoId}
                            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="font-bold text-slate-900 dark:text-white">
                              Jogo {String(c.numeroJogo).padStart(2, '0')} · {c.confrontoLabel} ({c.fase.toUpperCase()})
                            </span>
                            <span className="font-mono text-[11px] text-[#65A30D] dark:text-[#A3E635]">
                              {c.rodada === 4 ? 'Final' : `${c.rodada}º Sábado`} · {c.dataIso.slice(8, 10)}/{c.dataIso.slice(5, 7)} {c.horario}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {calOficialFeedback && (
                <div
                  className={`p-3 rounded-xl border font-bold ${
                    calOficialFeedback.ok
                      ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                      : 'bg-red-500/10 border-red-500/40 text-red-500'
                  }`}
                >
                  {calOficialFeedback.text}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadStoreBackupJson(fullStore, 'baba_antes_calendario_oficial')
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar cópia (JSON)</span>
              </button>

              {calOficialPreview.changed && onApplyCleanedStore && (
                <button
                  type="button"
                  disabled={applyingCalOficial}
                  onClick={async () => {
                    setApplyingCalOficial(true);
                    setCalOficialFeedback(null);
                    try {
                      downloadStoreBackupJson(fullStore, 'baba_antes_calendario_oficial');
                      const applied = previewAplicarCalendarioOficialState(
                        fullStore,
                        calOficialConfirmIds
                      );
                      const pub = await onApplyCleanedStore(applied.nextState);
                      if (pub.ok) {
                        setCalOficialFeedback({
                          ok: true,
                          text: `✅ Calendário oficial aplicado (${applied.mudancasSabado.length} movido(s), ${applied.duplicadosUnidos.length} duplicado(s) unido(s), ${applied.jogosCriados.length} criado(s)) e publicado com confirmação do servidor!`,
                        });
                        setCalOficialConfirmIds([]);
                        setCalOficialPreview(
                          previewAplicarCalendarioOficialState(applied.nextState, [])
                        );
                      } else {
                        setCalOficialFeedback({
                          ok: false,
                          text: `❌ Alteração local aplicada, mas falhou ao publicar no servidor: ${pub.message}`,
                        });
                      }
                    } finally {
                      setApplyingCalOficial(false);
                    }
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold cursor-pointer"
                >
                  {applyingCalOficial
                    ? 'Salvando e publicando...'
                    : 'Confirmar, baixar JSON e publicar'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {calAuditModalOpen && calAuditReport && fullStore && (
        <div
          className="fixed inset-0 z-[89] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-500" />
                  <span>Auditar Calendário ({calAuditReport.totalJogosAnalisados} jogos analisados)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Verifica divergência entre rótulo e data real, confrontos repetidos na mesma fase, returno antes do turno, jogos SEM DATA e datas fora de sábado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCalAuditModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs flex-1">
              {calAuditReport.items.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635] font-bold">
                  Nenhuma inconsistência encontrada no calendário! Todas as datas, rótulos e fases estão consistentes.
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    {calAuditReport.items.map((item) => {
                      const customIso = calAuditCustomDates[item.id] || '';
                      const hasValidFix = Boolean(
                        item.aplicavelAuto || isValidIsoDateYmd(customIso)
                      );
                      const checked = calAuditSelectedIds.includes(item.id);
                      const depoisIsoPreview = isValidIsoDateYmd(customIso)
                        ? customIso
                        : item.depois.dataIso || 'Definir data';
                      return (
                        <div
                          key={item.id}
                          className={`p-3.5 rounded-xl border space-y-2 ${
                            item.isFinalizado
                              ? 'bg-red-500/10 border-red-500/40'
                              : 'bg-slate-50 dark:bg-[#071716]/80 border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 font-bold text-slate-900 dark:text-white cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!hasValidFix}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setCalAuditSelectedIds((prev) =>
                                      prev.includes(item.id) ? prev : [...prev, item.id]
                                    );
                                  } else {
                                    setCalAuditSelectedIds((prev) =>
                                      prev.filter((id) => id !== item.id)
                                    );
                                  }
                                }}
                                className="w-4 h-4 accent-[#A3E635]"
                              />
                              <span>{item.confrontoLabel}</span>
                            </label>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                item.isFinalizado
                                  ? 'bg-red-500/20 text-red-600 dark:text-red-300'
                                  : 'bg-amber-400/20 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {item.statusJogo} · {item.tipo.replace(/_/g, ' ')}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-700 dark:text-slate-300">
                            {item.motivo}
                          </p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="p-2 rounded-lg bg-white/80 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40">
                              <p className="text-[10px] font-extrabold uppercase text-slate-400">
                                ANTES
                              </p>
                              <p className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                                Data: {item.antes.dataIso || 'SEM DATA'} · Fase: {item.antes.fase} · R{item.antes.rodada}
                              </p>
                              {item.antes.rotuloData && (
                                <p className="text-[10px] text-slate-500 truncate">
                                  Rótulo: {item.antes.rotuloData}
                                </p>
                              )}
                            </div>

                            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                              <p className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-[#A3E635]">
                                DEPOIS
                              </p>
                              <p className="font-mono text-[11px] text-emerald-900 dark:text-emerald-200">
                                Data: {depoisIsoPreview} · Fase: {item.depois.fase} · R{item.depois.rodada}
                              </p>
                              {(item.tipo === 'sem_data' ||
                                item.tipo === 'nao_sabado' ||
                                item.tipo === 'returno_antes_turno') && (
                                <div className="flex items-center gap-1.5 pt-0.5">
                                  <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                    Nova data:
                                  </span>
                                  <input
                                    type="date"
                                    value={customIso || item.depois.dataIso || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setCalAuditCustomDates((prev) => ({
                                        ...prev,
                                        [item.id]: val,
                                      }));
                                      if (isValidIsoDateYmd(val) && !checked) {
                                        setCalAuditSelectedIds((prev) => [...prev, item.id]);
                                      }
                                    }}
                                    className="min-h-[28px] px-2 rounded border border-emerald-500/50 bg-white dark:bg-[#071716] text-[11px] font-mono"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {calAuditReport.items.some(
                    (i) => i.isFinalizado && calAuditSelectedIds.includes(i.id)
                  ) && (
                    <label className="flex items-start gap-2 p-3 rounded-xl bg-red-500/15 border border-red-500/50 text-red-700 dark:text-red-200 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={calAuditConfirmFinalizados}
                        onChange={(e) => setCalAuditConfirmFinalizados(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-red-500"
                      />
                      <span>
                        Confirmação extra obrigatória: autorizo alterar a data/fase de jogos com status &quot;finalizado&quot; selecionados acima (placares e súmulas permanecem intactos; histórico registrado no jogo).
                      </span>
                    </label>
                  )}
                </>
              )}

              {calAuditFeedback && (
                <div
                  className={`p-3 rounded-xl border font-bold ${
                    calAuditFeedback.ok
                      ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                      : 'bg-red-500/10 border-red-500/40 text-red-500'
                  }`}
                >
                  {calAuditFeedback.text}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => downloadStoreBackupJson(fullStore, 'baba_antes_auditoria_calendario')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar cópia (JSON)</span>
              </button>

              {calAuditReport.items.length > 0 && onApplyCleanedStore && (
                <button
                  type="button"
                  disabled={applyingCalAudit || calAuditSelectedIds.length === 0}
                  onClick={async () => {
                    setApplyingCalAudit(true);
                    setCalAuditFeedback(null);
                    try {
                      const selections = calAuditReport.items
                        .filter((i) => calAuditSelectedIds.includes(i.id))
                        .map((item) => ({
                          item,
                          customDataIso: calAuditCustomDates[item.id],
                        }));
                      const autor =
                        loggedAssociado?.apelido || loggedAssociado?.nome || 'Diretoria';
                      const { nextStore, appliedCount, skippedFinalizadosCount } =
                        aplicarAuditoriaCalendario({
                          store: fullStore,
                          selections,
                          autor,
                          confirmarJogosFinalizados: calAuditConfirmFinalizados,
                        });
                      if (appliedCount === 0) {
                        setCalAuditFeedback({
                          ok: false,
                          text:
                            skippedFinalizadosCount > 0
                              ? 'Marque a confirmação extra para alterar jogos já finalizados.'
                              : 'Nenhuma correção válida selecionada para aplicar.',
                        });
                        return;
                      }
                      const pub = await onApplyCleanedStore(nextStore);
                      if (pub.ok) {
                        setCalAuditFeedback({
                          ok: true,
                          text: `✅ ${appliedCount} ajuste(s) aplicado(s) com histórico salvo e publicado no servidor.${
                            skippedFinalizadosCount > 0
                              ? ` (${skippedFinalizadosCount} jogo(s) finalizado(s) ignorado(s) sem confirmação extra.)`
                              : ''
                          }`,
                        });
                        const nextRep = auditarCalendarioState(nextStore.jogos, nextStore.times);
                        setCalAuditReport(nextRep);
                        setCalAuditSelectedIds([]);
                        setCalAuditConfirmFinalizados(false);
                      } else {
                        setCalAuditFeedback({
                          ok: false,
                          text: `❌ Alterado localmente, mas falhou ao publicar: ${pub.message}`,
                        });
                      }
                    } finally {
                      setApplyingCalAudit(false);
                    }
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold cursor-pointer"
                >
                  {applyingCalAudit
                    ? 'Aplicando e publicando...'
                    : `Aplicar correções (${calAuditSelectedIds.length}) e publicar`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {rosterModalOpen && rosterDiagReport && fullStore && (
        <div
          className="fixed inset-0 z-[88] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Diagnóstico &amp; Reparo de Elencos
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Verifica e restaura o vínculo <code>timeId</code> usando cadastro oficial, eventos e súmulas
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRosterModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {rosterDiagReport.teams.map((tr) => (
                  <div
                    key={tr.timeId}
                    className={`p-3 rounded-xl border ${
                      tr.countBefore === 0
                        ? 'bg-red-500/10 border-red-500/40'
                        : 'bg-slate-50 dark:bg-[#071716]/80 border-slate-200 dark:border-emerald-900/50'
                    }`}
                  >
                    <p className="font-bold text-slate-900 dark:text-white">{tr.nomeTime}</p>
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                      Atual: <strong>{tr.countBefore}</strong> atleta(s) → Recuperável:{' '}
                      <strong className="text-[#65A30D] dark:text-[#A3E635]">{tr.countAfter}</strong>
                    </p>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 space-y-1">
                <p>
                  • Atletas sem <code>timeId</code> válido atualmente:{' '}
                  <strong>{rosterDiagReport.associadosSemTime + rosterDiagReport.associadosTimeInvalido}</strong>
                </p>
                <p>
                  • Vínculos recuperáveis automaticamente:{' '}
                  <strong>{rosterDiagReport.recuperaveis.length}</strong> · Atletas da base oficial ausentes:{' '}
                  <strong>{rosterDiagReport.associadosFaltantesDoSeed}</strong>
                </p>
              </div>

              {rosterDiagReport.recuperaveis.length > 0 && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {rosterDiagReport.recuperaveis.slice(0, 20).map((entry) => (
                    <div
                      key={`${entry.associadoId}-${entry.timeId}`}
                      className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#071716]/60 border border-slate-200 dark:border-emerald-900/40 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {entry.nome}
                      </span>
                      <span className="font-mono text-[#65A30D] dark:text-[#A3E635] shrink-0">
                        → {entry.timeNome} ({entry.fonte})
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {rosterRepairResult && (
                <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635] font-semibold">
                  Reparo gerado: {rosterRepairResult.repairedPlayers.length} vínculo(s) restaurado(s) e{' '}
                  {rosterRepairResult.addedSeedAssociatesCount} atleta(s) reinserido(s).
                </div>
              )}

              {rosterFeedback && (
                <div
                  className={`p-3 rounded-xl border font-bold ${
                    rosterFeedback.ok
                      ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                      : 'bg-red-500/10 border-red-500/40 text-red-500'
                  }`}
                >
                  {rosterFeedback.text}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => downloadStoreBackupJson(fullStore, 'baba_antes_reparo_elencos')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar cópia (JSON)</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {onRepararTudo && (
                  <button
                    type="button"
                    disabled={runningFullRepair || applyingRosterRepair}
                    onClick={async () => {
                      await handleRepararTudoClick();
                      setRosterModalOpen(false);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    {runningFullRepair ? 'Reparando...' : 'Reparar tudo'}
                  </button>
                )}
                {onApplyCleanedStore && (
                  <button
                    type="button"
                    disabled={applyingRosterRepair}
                    onClick={async () => {
                      setApplyingRosterRepair(true);
                      setRosterFeedback(null);
                      try {
                        const repaired = repararElencosState(fullStore);
                        setRosterRepairResult(repaired);
                        setRosterDiagReport(repaired.reportAfter);
                        if (repaired.repairedPlayers.length === 0 && repaired.addedSeedAssociatesCount === 0) {
                          setRosterFeedback({
                            ok: true,
                            text: 'Todos os elencos já estão completos e vinculados corretamente.',
                          });
                          return;
                        }
                        const pub = await onApplyCleanedStore(repaired.nextState);
                        if (pub.ok) {
                          setRosterFeedback({
                            ok: true,
                            text: `✅ Elencos reparados (${repaired.repairedPlayers.length} vínculos, ${repaired.addedSeedAssociatesCount} reinseridos) e publicados no servidor!`,
                          });
                        } else {
                          setRosterFeedback({
                            ok: false,
                            text: `❌ Reparo local aplicado, mas falhou ao publicar: ${pub.message}`,
                          });
                        }
                      } finally {
                        setApplyingRosterRepair(false);
                      }
                    }}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold cursor-pointer"
                  >
                    {applyingRosterRepair ? 'Reparando...' : 'Reparar elencos e publicar'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cadastrar / Editar Jogo ou Abrir Súmula Limpa (Diretoria) */}
      {jogoFormModal && nivelAcesso === 'direcao' && (
        <div
          className="fixed inset-0 z-[88] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {jogoFormModal.mode === 'create'
                    ? 'Novo Jogo / Abrir Súmula Limpa'
                    : 'Editar Jogo na Tabela'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ao abrir a súmula, os elencos dos dois times serão puxados automaticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJogoFormModal(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {(() => {
                const isLockedClassifEdit = Boolean(
                  isTabelaCamp12Travada &&
                    jogoFormModal.mode === 'edit' &&
                    jogoFormModal.fase !== 'final'
                );
                return (
                  <>
                    {isLockedClassifEdit && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/50 text-amber-800 dark:text-amber-200 font-semibold">
                        Tabela oficial travada: na classificação, a Direção edita apenas <strong>Data</strong>, <strong>Horário</strong> e <strong>Local</strong>. O placar e os lances são registrados pela Súmula.
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          Time A (Mandante)
                        </span>
                        <select
                          disabled={isLockedClassifEdit}
                          value={jogoFormModal.timeMandanteId}
                          onChange={(e) =>
                            setJogoFormModal({
                              ...jogoFormModal,
                              timeMandanteId: e.target.value,
                              error: undefined,
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-bold disabled:opacity-60"
                        >
                          {jogoFormModal.fase === 'final' && (
                            <option value="">A definir (automático: 1º × 2º)</option>
                          )}
                          {times.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nomeTime}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          Time B (Visitante)
                        </span>
                        <select
                          disabled={isLockedClassifEdit}
                          value={jogoFormModal.timeVisitanteId}
                          onChange={(e) =>
                            setJogoFormModal({
                              ...jogoFormModal,
                              timeVisitanteId: e.target.value,
                              error: undefined,
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-bold disabled:opacity-60"
                        >
                          {jogoFormModal.fase === 'final' && (
                            <option value="">A definir (automático: 1º × 2º)</option>
                          )}
                          {times.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nomeTime}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          Data (Dia do Jogo)
                        </span>
                        <input
                          type="date"
                          value={jogoFormModal.dataIso}
                          onChange={(e) =>
                            setJogoFormModal({ ...jogoFormModal, dataIso: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          Horário
                        </span>
                        <input
                          type="time"
                          value={jogoFormModal.horario}
                          onChange={(e) =>
                            setJogoFormModal({ ...jogoFormModal, horario: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                        />
                      </label>

                      <label className="space-y-1 col-span-2 sm:col-span-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">Rodada</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          disabled={isLockedClassifEdit}
                          value={jogoFormModal.rodada}
                          onChange={(e) =>
                            setJogoFormModal({
                              ...jogoFormModal,
                              rodada: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-mono font-bold disabled:opacity-60"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">Fase</span>
                        <select
                          disabled={isLockedClassifEdit}
                          value={jogoFormModal.fase}
                          onChange={(e) =>
                            setJogoFormModal({
                              ...jogoFormModal,
                              fase: e.target.value as Jogo['fase'],
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-semibold disabled:opacity-60"
                        >
                          <option value="turno">1ª Fase</option>
                          <option value="returno">2ª Fase</option>
                          <option value="final">Grande Final</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">Status</span>
                        <select
                          disabled={isLockedClassifEdit}
                          value={jogoFormModal.status}
                          onChange={(e) =>
                            setJogoFormModal({
                              ...jogoFormModal,
                              status: e.target.value as Jogo['status'],
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-semibold disabled:opacity-60"
                        >
                          <option value="agendado">A disputar (Preparar confronto)</option>
                          <option value="em_andamento">Em andamento (Ao vivo)</option>
                          <option value="finalizado">Finalizado</option>
                          <option value="adiado">Adiado</option>
                          <option value="cancelado">Cancelado</option>
                        </select>
                      </label>
                    </div>
                  </>
                );
              })()}

              <label className="block space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Local</span>
                <input
                  type="text"
                  value={jogoFormModal.local}
                  onChange={(e) =>
                    setJogoFormModal({ ...jogoFormModal, local: e.target.value })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                />
              </label>

              {jogoFormModal.error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-500 font-bold">
                  {jogoFormModal.error}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setJogoFormModal(null)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSubmitJogoForm(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white dark:bg-[#071716] border border-emerald-700/60 text-slate-900 dark:text-[#A3E635] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{jogoFormModal.mode === 'create' ? 'Salvar na Tabela' : 'Salvar Alterações'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSubmitJogoForm(true)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {jogoFormModal.mode === 'create'
                    ? 'Abrir Súmula Limpa Agora'
                    : 'Salvar e Abrir Súmula'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {restoreOficialModalOpen && isYuri && fullStore && restorePreview && (
        <div
          className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-500" />
                  <span>Restaurar Calendário Oficial (12º Campeonato)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Substitui SOMENTE jogos, súmulas e lances de <code>camp-12-libertadores-2026</code> pelos dados oficiais.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreOficialModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {restoreAutoBackupDone && (
                <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/40 text-emerald-800 dark:text-[#A3E635] font-semibold flex items-center gap-2">
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    Cópia JSON de segurança baixada automaticamente antes da restauração.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/50">
                  <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    Jogos gravados
                  </p>
                  <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-white">
                    {restorePreview.stats.jogos}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/50">
                  <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    Súmulas (05/12)
                  </p>
                  <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-white">
                    {restorePreview.stats.sumulas}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/50">
                  <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    Lances (05/12)
                  </p>
                  <p className="font-mono text-xl font-extrabold text-slate-900 dark:text-white">
                    {restorePreview.stats.eventos}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                <p>
                  • <strong>Sáb 05/12:</strong> 7 jogos finalizados com súmulas e 22 lances oficiais.
                </p>
                <p>
                  • <strong>Sáb 12/12:</strong> 7 jogos finalizados com placares oficiais (prontos para completar lances na súmula).
                </p>
                <p>
                  • <strong>Sáb 19/12 + Final:</strong> 6 jogos agendados + Final (Jogo 21 · 18:00 · Chácara Alegria).
                </p>
                <p className="text-emerald-700 dark:text-[#A3E635] font-semibold pt-1">
                  Preservados intactos: associados, financeiro, votos, capas do ano, histórico de campeões e IDs oficiais dos 5 times.
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  Digite <code className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 font-mono">RESTAURAR</code> para liberar a gravação oficial:
                </span>
                <input
                  type="text"
                  value={restoreConfirmText}
                  onChange={(e) => setRestoreConfirmText(e.target.value)}
                  placeholder="Digite RESTAURAR"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-emerald-800/70 bg-white dark:bg-[#071716] text-slate-900 dark:text-white font-mono font-bold uppercase"
                />
              </label>

              {restoreModalFeedback && (
                <div
                  className={`p-3 rounded-xl border font-bold ${
                    restoreModalFeedback.ok
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-800 dark:text-[#A3E635]'
                      : 'bg-red-500/10 border-red-500/40 text-red-500'
                  }`}
                >
                  {restoreModalFeedback.text}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadStoreBackupJson(fullStore, 'backup_antes_restaurar_calendario_12')
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar JSON</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRestoreOficialModalOpen(false)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={
                    restoringOficial ||
                    restoreConfirmText.trim().toUpperCase() !== 'RESTAURAR' ||
                    !onApplyCleanedStore
                  }
                  onClick={async () => {
                    if (!onApplyCleanedStore) return;
                    setRestoringOficial(true);
                    setRestoreModalFeedback(null);
                    try {
                      const { nextState, stats } = restaurarCalendarioOficial12Edicao(fullStore);
                      const pub = await onApplyCleanedStore(nextState);
                      if (pub.ok) {
                        const msg = `Calendário oficial restaurado e publicado com confirmação do servidor (${stats.jogos} jogos · ${stats.sumulas} súmulas · ${stats.eventos} lances).`;
                        setRestoreModalFeedback({ ok: true, text: `✅ ${msg}` });
                        setRestoreOficialBanner(msg);
                        setRestoreConfirmText('');
                      } else {
                        setRestoreModalFeedback({
                          ok: false,
                          text: `❌ Alterado localmente, mas falhou ao publicar no servidor: ${pub.message}`,
                        });
                      }
                    } finally {
                      setRestoringOficial(false);
                    }
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-extrabold cursor-pointer"
                >
                  {restoringOficial
                    ? 'Gravando e publicando...'
                    : 'Restaurar e publicar no servidor'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {(() => {
        const modalProc = comissaoModalProcId
          ? disciplinaProcessos.find((p) => p.id === comissaoModalProcId) || null
          : null;
        return (
          <ComissaoDecisaoModal
            open={Boolean(modalProc)}
            onClose={() => setComissaoModalProcId(null)}
            processo={modalProc}
            atleta={
              modalProc
                ? associados.find((a) => a.id === modalProc.associadoId) || null
                : null
            }
            nivelAcesso={nivelAcesso}
            loggedAssociado={loggedAssociado}
            onSaveProcesso={onUpdateProcesso}
          />
        );
      })()}
    </div>
  );
}
