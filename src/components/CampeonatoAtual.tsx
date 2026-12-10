import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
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
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  Shield,
  ShieldAlert,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import {
  Associado,
  CalendarioPresencaRegistro,
  CampeaoHistorico,
  Campeonato,
  CampeonatoSubTab,
  ClassificacaoImportadaItem,
  ClassificacaoLinha,
  DisciplinaConfig,
  ElencoJogador,
  EventoPontuacao,
  GolRegistro,
  GuestVoteInviteContext,
  Jogo,
  JogoEvento,
  NivelAcesso,
  RevelacaoRodada,
  SumulaJogo,
  TimeCampeonato,
  VotacaoPrazoConfig,
  VotoAnulacaoRegistro,
  VotoCapitaoRodada,
  VotoCraque,
} from '../types/club';
import { calcularAproveitamentoPct, formatarAproveitamento } from '../utils/simuladorEngine';
import {
  calcularDisciplina,
  calcularEstatisticasJogadores,
  calcularResultadoSelecaoLivre,
  calcularSelecaoRodada,
  getRodadasCampeonato,
  obterPlacarEfetivoJogo,
  ordenarJogos,
  RODADA_SELECAO_CAMPEONATO,
  VAGAS_CLASSIFICACAO,
} from '../utils/tournamentEngine';
import {
  buildTextoClassificacaoWhatsApp,
  buildTextoRodadaWhatsApp,
  compartilharClassificacaoWhatsApp,
  compartilharRodadaWhatsApp,
} from '../utils/whatsappShare';
import {
  PublicPublishResult,
  PublicSyncFeedback,
  SubmitVoteFirestoreResult,
} from '../services/firestoreSync';
import { ModoTelaoModal } from './ModoTelaoModal';
import { RankingsTab } from './RankingsTab';
import { SelecaoRodadaSvg } from './SelecaoRodadaSvg';
import { SimuladorCampeonato } from './SimuladorCampeonato';
import { VotacaoCapitaesTab, VotosSelecaoSyncStatus } from './VotacaoCapitaesTab';
import { getStatusPrazoVotacao } from './VotacaoPrazoControls';

interface CampeonatoAtualProps {
  subTab: CampeonatoSubTab;
  onChangeSubTab: (sub: CampeonatoSubTab) => void;
  nivelAcesso: NivelAcesso;
  loggedAssociado: Associado | null;
  isYuri: boolean;
  isFirebaseAdmin?: boolean;
  hasPendingPublicPublish?: boolean;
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
  explicacoesDesempate: string[];
  onUpdateCampeonato: (patch: Partial<Campeonato>) => void;
  onUpdateTime: (timeId: string, patch: Partial<TimeCampeonato>) => void;
  onUpdateJogo: (jogoId: string, patch: Partial<Jogo>) => void;
  onBatchUpdateJogosAndCampeonato?: (
    updates: Array<{ jogoId: string; patch: Partial<Jogo> }>,
    campPatch?: Partial<Campeonato>
  ) => Promise<PublicPublishResult>;
  onRegenerarTabela: () => void;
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
}

const SUB_TABS: Array<{ id: CampeonatoSubTab; label: string }> = [
  { id: 'classificacao', label: 'Classificação' },
  { id: 'tabela', label: 'Tabela de Jogos' },
  { id: 'elencos', label: 'Elencos' },
  { id: 'rankings', label: 'Rankings' },
  { id: 'votacao', label: 'Votação da Rodada' },
  { id: 'disciplina', label: 'Disciplina' },
  { id: 'selecao', label: 'Vencedores / Time Ideal' },
  { id: 'selecaoCampeonato', label: 'Seleção do Campeonato' },
];

export function CampeonatoAtual({
  subTab,
  onChangeSubTab,
  nivelAcesso,
  loggedAssociado,
  isYuri,
  isFirebaseAdmin = false,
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
  classificacao,
  classificacaoImportada = null,
  lastServerUpdatedIso = null,
  campeoesHistoricos = [],
  eventosPontuacao = [],
  calendarioPresencas = [],
  explicacoesDesempate,
  onUpdateCampeonato,
  onUpdateTime,
  onUpdateJogo,
  onBatchUpdateJogosAndCampeonato,
  onRegenerarTabela,
  onOpenSumula,
  onUpdateDisciplinaConfig,
  onSubmitVotoCapitao,
  onRefreshVotos,
  onOpenDiagnostico,
  onConnectDirecao,
  onUpdateSelecaoPrazo,
  onAnnulVotoCapitao,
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
}: CampeonatoAtualProps) {
  const dynamicRounds = useMemo(
    () =>
      Array.from(
        new Set([
          ...getRodadasCampeonato(jogos),
          ...revelacoesRodada.map((r) => r.rodada),
          ...votosCapitaes.map((v) => v.rodada),
          ...Object.keys(selecaoPrazos)
            .map(Number)
            .filter((n) => Number.isFinite(n) && n >= 1),
        ])
      )
        .filter((r) => r >= 1 && r < RODADA_SELECAO_CAMPEONATO)
        .sort((a, b) => a - b),
    [jogos, revelacoesRodada, votosCapitaes, selecaoPrazos]
  );

  const isRoundVisiblePublicly = (rodada: number) => {
    const rev = revelacoesRodada.some((r) => r.rodada === rodada && r.revelada);
    if (rev) return true;
    const status = getStatusPrazoVotacao(selecaoPrazos[rodada], Date.now());
    const hasVotes = votosCapitaes.some((v) => v.rodada === rodada);
    return !status.aberta && hasVotes;
  };
  const hasVisibleResultRound = dynamicRounds.some((r) => isRoundVisiblePublicly(r));
  const effectiveSubTab: CampeonatoSubTab =
    subTab === 'selecao' && !isYuri && !hasVisibleResultRound ? 'classificacao' : subTab;

  const [rodadaFiltro, setRodadaFiltro] = useState<'todas' | 1 | 2 | 3 | 4>('todas');
  const [rodadaSelecao, setRodadaSelecao] = useState<number>(1);
  const [selectedTimeElenco, setSelectedTimeElenco] = useState<string>('todos');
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
  const [shareClassMsg, setShareClassMsg] = useState<string | null>(null);
  const [shareRodadaMsg, setShareRodadaMsg] = useState<{ rodada: number; msg: string } | null>(null);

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
      jogosOrdenados.filter((j) => (rodadaFiltro === 'todas' ? true : j.rodada === rodadaFiltro)),
    [jogosOrdenados, rodadaFiltro]
  );

  const finalJogo = useMemo(() => jogosOrdenados.find((j) => j.fase === 'final'), [jogosOrdenados]);

  const buildCopaFacilCsv = () => {
    const header = 'Jogo;Rodada;Data;Horario;Mandante;PlacarMandante;PlacarVisitante;Visitante;Status';
    const rows = jogosOrdenados.map((j) => {
      const m = teamMap.get(j.timeMandanteId)?.nomeTime || '1º Colocado';
      const v = teamMap.get(j.timeVisitanteId)?.nomeTime || '2º Colocado';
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
        const m = teamMap.get(j.timeMandanteId)?.nomeTime || '1º Colocado';
        const v = teamMap.get(j.timeVisitanteId)?.nomeTime || '2º Colocado';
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

  const handleShareRodada = async (
    rodadaNumero: number,
    tituloRodada: string,
    listaJogos: Jogo[]
  ) => {
    const res = await compartilharRodadaWhatsApp({
      campeonato,
      rodadaNumero,
      tituloRodada,
      jogos: listaJogos,
      times,
      eventos,
      sumulas,
    });
    setShareRodadaMsg({
      rodada: rodadaNumero,
      msg: res.shared ? 'Card compartilhado!' : res.downloaded ? 'PNG salvo!' : 'Falha ao gerar PNG',
    });
    setTimeout(() => setShareRodadaMsg(null), 3500);
  };

  const handleCopyRodadaTexto = async (
    rodadaNumero: number,
    tituloRodada: string,
    listaJogos: Jogo[]
  ) => {
    try {
      await navigator.clipboard.writeText(
        buildTextoRodadaWhatsApp({
          campeonato,
          tituloRodada,
          jogos: listaJogos,
          times,
          eventos,
          sumulas,
        })
      );
      setShareRodadaMsg({ rodada: rodadaNumero, msg: 'Resumo copiado!' });
      setTimeout(() => setShareRodadaMsg(null), 3500);
    } catch {
      setShareRodadaMsg({ rodada: rodadaNumero, msg: 'Erro ao copiar.' });
      setTimeout(() => setShareRodadaMsg(null), 3500);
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
          const targetJogo = jogos.find(
            (j) =>
              j.timeMandanteId === firstTeam.id &&
              j.timeVisitanteId === secondTeam.id &&
              j.status !== 'finalizado'
          ) || jogos.find((j) => j.timeMandanteId === firstTeam.id && j.timeVisitanteId === secondTeam.id);

          if (targetJogo) {
            updatesMap.set(targetJogo.id, {
              placarMandante: gm,
              placarVisitante: gv,
              status: 'finalizado',
            });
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
            <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-semibold text-emerald-900 dark:text-[#A3E635]">
              <span>
                Formato oficial: 5 times em turno e returno (20 jogos) + Final (Jogo 21) entre 1º e 2º colocados.
              </span>
            </div>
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
            {onOpenCapasDoAno && (
              <button
                type="button"
                onClick={onOpenCapasDoAno}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>Capas &amp; Artilharia</span>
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
            <button
              type="button"
              onClick={() => setShowCopaSync(!showCopaSync)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-sky-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{showCopaSync ? 'Ocultar Sync Copa Fácil' : 'Sincronização Copa Fácil'}</span>
            </button>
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

        {/* Lista rápida dos 5 clubes oficiais (travado em 5 times) */}
        <div className="flex flex-wrap items-center gap-2">
          {times.slice(0, 5).map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: t.corPrimaria }}
              />
              <span>{t.nomeTime}</span>
              {t.sigla && (
                <span className="font-mono text-[10px] text-slate-500 dark:text-[#A3E635]">
                  ({t.sigla})
                </span>
              )}
            </span>
          ))}
        </div>

        {/* Bloco de Sincronização Copa Fácil */}
        {showCopaSync && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-sky-500/40 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Sincronização Copa Fácil (12º Campeonato)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Exporte a tabela formatada para colar no Copa Fácil ou atualize placares manualmente pela Diretoria.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyCopaTabela}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedCopaTabela ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCopaTabela ? 'Tabela Copiada!' : 'Copiar Tabela (Texto)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCopaCsv}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Exportar CSV</span>
                </button>
              </div>
            </div>

            {nivelAcesso === 'direcao' && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-emerald-900/50">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Colar / atualizar dados da tabela de jogos (ex.: &quot;Jogo 01: Peñarol 2 x 1 River Plate&quot; ou linhas CSV):
                </label>
                <textarea
                  rows={3}
                  value={copaPasteText}
                  onChange={(e) => setCopaPasteText(e.target.value)}
                  placeholder="Ex.: Jogo 01: Peñarol 2 x 1 River Plate&#10;Jogo 02: Boca Juniors 1 x 0 Independiente del Valle"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white font-mono"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleApplyCopaPaste}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Aplicar Dados na Tabela
                  </button>
                  {copaSyncMsg && (
                    <span className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635]">
                      {copaSyncMsg}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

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
                onClick={onRegenerarTabela}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Restaurar Tabela Oficial 21 Jogos</span>
              </button>
            </div>
          </div>
        )}

        {/* Sub-abas horizontais roláveis no mobile */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {SUB_TABS.filter((t) => {
            if (t.id === 'selecao') {
              return isYuri || hasVisibleResultRound;
            }
            return true;
          }).map((t) => {
            const active = effectiveSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeSubTab(t.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716]/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
            className={`rounded-2xl px-4 py-3 border text-xs flex items-center justify-between gap-3 ${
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

            {formattedServerUpdate && (
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Última atualização do servidor: <strong>{formattedServerUpdate}</strong>
              </span>
            )}
          </div>

          {modoTabela === 'simulador' ? (
            <SimuladorCampeonato
              campeonatoRotulo={`${campeonato.rotuloEdicao} · ${campeonato.tema}`}
              times={times}
              jogos={jogos}
              eventos={eventos}
              sumulas={sumulas}
              classificacaoImportada={classificacaoImportada}
            />
          ) : (
            <>
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {classificacaoImportada && classificacaoImportada.length > 0
                        ? 'Classificação Oficial (Edição Diretoria)'
                        : 'Classificação Oficial (100% via Súmulas)'}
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
                      classificacaoImportada &&
                      classificacaoImportada.length > 0 &&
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
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ backgroundColor: row.time.corPrimaria }}
                                />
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
              {finalJogo && (
                <div className="bg-gradient-to-r from-[#0C2422] to-[#112E2B] border border-[#A3E635]/40 rounded-2xl p-4 sm:p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#A3E635]">
                      Grande Final · Jogo 21
                    </span>
                    <h3 className="font-display text-lg font-bold">
                      {finalJogo.rotuloConfronto
                        ? finalJogo.rotuloConfronto
                        : `${teamMap.get(finalJogo.timeMandanteId)?.nomeTime || '1º Colocado'} × ${teamMap.get(finalJogo.timeVisitanteId)?.nomeTime || '2º Colocado'}`}
                    </h3>
                    <p className="text-xs text-slate-300">
                      {finalJogo.rotuloData} · Em caso de empate, disputa de pênaltis na súmula.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {nivelAcesso === 'direcao' && classificacao.length >= 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateJogo(finalJogo.id, {
                            timeMandanteId: classificacao[0].time.id,
                            timeVisitanteId: classificacao[1].time.id,
                            rotuloConfronto: '',
                          })
                        }
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-[#071716] border border-emerald-800 text-xs font-semibold text-slate-200 cursor-pointer"
                      >
                        Puxar 1º × 2º atuais
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenSumula(finalJogo.id)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                    >
                      Abrir Súmula da Final
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SUB-ABA 2: TABELA DE JOGOS (21 Jogos agrupados por rodada + Abrir Súmula) */}
      {effectiveSubTab === 'tabela' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'todas', label: 'Todos (21)' },
                { id: 1, label: '1ª Rodada (05/12)' },
                { id: 2, label: '2ª Rodada (12/12)' },
                { id: 3, label: '3ª Rodada (19/12)' },
                { id: 4, label: 'Final (Jogo 21)' },
              ] as const
            ).map((f) => (
              <button
                key={String(f.id)}
                type="button"
                onClick={() => setRodadaFiltro(f.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  rodadaFiltro === f.id
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {[
            { rodada: 1, titulo: '1ª Rodada — 05/12/2026 (Sábado) · Chácara Alegria' },
            { rodada: 2, titulo: '2ª Rodada — 12/12/2026 (Sábado) · Chácara Alegria' },
            { rodada: 3, titulo: '3ª Rodada — 19/12/2026 (Sábado) · Chácara Alegria' },
            { rodada: 4, titulo: 'Jogo 21 — GRANDE FINAL — 19/12/2026 (Sábado) · 18:00' },
          ]
            .filter((g) => rodadaFiltro === 'todas' || rodadaFiltro === g.rodada)
            .map((grupo) => {
              const lista = jogosFiltrados.filter((j) => j.rodada === grupo.rodada);
              if (lista.length === 0) return null;

              return (
                <div key={grupo.rodada} className="space-y-3">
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
                      {shareRodadaMsg && shareRodadaMsg.rodada === grupo.rodada && (
                        <span className="text-[11px] font-semibold text-[#65A30D] dark:text-[#A3E635]">
                          {shareRodadaMsg.msg}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleShareRodada(grupo.rodada, grupo.titulo, lista)}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-[#A3E635] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Compartilhar rodada</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyRodadaTexto(grupo.rodada, grupo.titulo, lista)}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar texto</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {lista.map((jogo) => {
                      const mandante = teamMap.get(jogo.timeMandanteId);
                      const visitante = teamMap.get(jogo.timeVisitanteId);
                      const sum = sumulaMap.get(jogo.id);
                      const placar = obterPlacarEfetivoJogo(jogo, eventos, sumulas);
                      const isLive =
                        jogo.status !== 'adiado' &&
                        jogo.status !== 'cancelado' &&
                        jogo.status !== 'finalizado' &&
                        ((sum &&
                          sum.periodoAtual !== 'nao_iniciado' &&
                          sum.periodoAtual !== 'encerrado' &&
                          !sum.encerrada) ||
                          jogo.status === 'em_andamento');
                      const isStopped = Boolean(isLive && (sum?.parada || (sum && sum.cronometroIniciadoEm === null && sum.periodoAtual !== 'nao_iniciado' && sum.periodoAtual !== 'intervalo')));
                      const isPendingScore = Boolean(
                        isStopped &&
                          (sum?.observacoesArbitro?.toLowerCase().includes('pendente') ||
                            jogo.observacoes?.toLowerCase().includes('pendente'))
                      );
                      const isHalfTime = Boolean(isLive && sum?.periodoAtual === 'intervalo');
                      const isFinalPlaceholder = jogo.fase === 'final' && Boolean(jogo.rotuloConfronto);
                      const eventosCard = eventos.filter(
                        (e) =>
                          e.jogoId === jogo.id &&
                          (e.tipo === 'gol' ||
                            e.tipo === 'penalti_marcado' ||
                            e.tipo === 'gol_contra' ||
                            e.tipo === 'amarelo' ||
                            e.tipo === 'vermelho')
                      );

                      return (
                        <div
                          key={jogo.id}
                          className={`bg-white dark:bg-[#0C2422] border rounded-2xl p-4 space-y-3 ${
                            isPendingScore
                              ? 'border-amber-400/75 ring-1 ring-amber-400/35'
                              : isLive
                              ? isStopped
                                ? 'border-orange-400/70 ring-1 ring-orange-400/30'
                                : 'border-red-500/70 ring-1 ring-red-500/40'
                              : jogo.status === 'adiado'
                              ? 'border-amber-400/60'
                              : jogo.fase === 'final'
                              ? 'border-[#A3E635]/60'
                              : 'border-slate-200 dark:border-emerald-900/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono font-semibold text-slate-500 dark:text-slate-400">
                              {jogo.fase === 'final'
                                ? 'JOGO 21 · FINAL'
                                : `JOGO ${String(jogo.numeroJogo ?? '').padStart(2, '0')} · ${jogo.fase.toUpperCase()}`}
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
                            ) : isPendingScore ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 font-bold">
                                Placar pendente
                              </span>
                            ) : isStopped ? (
                              <span className="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400 font-bold">
                                Parada
                              </span>
                            ) : isLive ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                                {sum?.periodoAtual === '2T' ? '2º tempo' : sum?.periodoAtual === '1T' ? '1º tempo' : 'AO VIVO'}
                              </span>
                            ) : jogo.status === 'finalizado' ? (
                              <span className="px-2 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] font-bold">
                                Finalizada
                              </span>
                            ) : (
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                {jogo.horario || jogo.rotuloData}
                              </span>
                            )}
                          </div>

                          {isFinalPlaceholder ? (
                            <div className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-[#071716] text-center font-display text-sm font-bold text-[#65A30D] dark:text-[#A3E635]">
                              {jogo.rotuloConfronto}
                            </div>
                          ) : (
                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                              <div className="flex items-center justify-end gap-1.5 min-w-0">
                                <span className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate text-right">
                                  {mandante?.nomeTime || 'Mandante'}
                                </span>
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ backgroundColor: mandante?.corPrimaria }}
                                />
                              </div>

                              <div className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] font-display text-base font-extrabold text-slate-900 dark:text-[#A3E635] tabular-nums shrink-0 text-center">
                                {placar ? `${placar.mandante} × ${placar.visitante}` : '×'}
                                {isPendingScore && placar && (
                                  <span className="block text-[9px] font-sans font-bold uppercase tracking-wider text-amber-500 dark:text-amber-300 leading-none mt-0.5">
                                    parcial
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ backgroundColor: visitante?.corPrimaria }}
                                />
                                <span className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {visitante?.nomeTime || 'Visitante'}
                                </span>
                              </div>
                            </div>
                          )}

                          {!isFinalPlaceholder && eventosCard.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {eventosCard.map((ev) => {
                                const player = assocMap.get(ev.associadoId);
                                const team = teamMap.get(ev.timeId);
                                const nomeCurto = player?.apelido || player?.nome || 'Atleta';
                                const icon =
                                  ev.tipo === 'gol' || ev.tipo === 'penalti_marcado'
                                    ? '⚽'
                                    : ev.tipo === 'gol_contra'
                                    ? '🥅'
                                    : ev.tipo === 'amarelo'
                                    ? '🟨'
                                    : '🟥';
                                const suffix =
                                  ev.tipo === 'gol_contra'
                                    ? ` (${team?.sigla || 'GC'} · GC)`
                                    : team?.sigla
                                    ? ` (${team.sigla})`
                                    : '';
                                return (
                                  <span
                                    key={ev.id}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border ${
                                      ev.tipo === 'vermelho'
                                        ? 'bg-red-500/12 border-red-500/35 text-red-600 dark:text-red-300'
                                        : ev.tipo === 'amarelo'
                                        ? 'bg-amber-400/12 border-amber-400/35 text-amber-700 dark:text-amber-300'
                                        : ev.tipo === 'gol_contra'
                                        ? 'bg-rose-500/12 border-rose-500/35 text-rose-600 dark:text-rose-300'
                                        : 'bg-[#A3E635]/12 border-[#A3E635]/35 text-emerald-800 dark:text-[#A3E635]'
                                    }`}
                                  >
                                    <span>{icon}</span>
                                    <span>
                                      {nomeCurto}
                                      {suffix}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          {isPendingScore && (jogo.observacoes || sum?.observacoesArbitro) && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-2.5 py-1.5 leading-snug">
                              {jogo.observacoes || sum?.observacoesArbitro}
                            </p>
                          )}

                          {jogo.status === 'adiado' && (jogo.motivoAdiamento || jogo.novaDataAdiamento) && (
                            <p className="text-[11px] text-amber-500 dark:text-amber-300 bg-amber-500/10 rounded-xl px-2.5 py-1.5">
                              {jogo.motivoAdiamento ? `Motivo: ${jogo.motivoAdiamento}` : 'Jogo adiado'}
                              {jogo.novaDataAdiamento ? ` · Nova data: ${jogo.novaDataAdiamento}` : ''}
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-emerald-900/40">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {jogo.rotuloData} · {jogo.local || campeonato.localPadrao}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenSumula(jogo.id)}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>
                                {sum?.encerrada
                                  ? 'Ver Súmula'
                                  : isPendingScore
                                  ? 'Completar Súmula'
                                  : 'Abrir Súmula'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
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
                  <span
                    className="w-3 h-3 rounded-full border border-white/40"
                    style={{ backgroundColor: t.corPrimaria }}
                  />
                  <span>{t.nomeTime}</span>
                  {t.sigla && <span className="font-mono text-[10px] opacity-80">({t.sigla})</span>}
                </button>
              );
            })}
          </div>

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
                        <span
                          className="w-5 h-5 rounded-full"
                          style={{ backgroundColor: currentTeam.corPrimaria }}
                        />
                        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {currentTeam.nomeTime}{' '}
                          {currentTeam.sigla ? `(${currentTeam.sigla})` : ''} · {players.length}{' '}
                          atletas
                        </h3>
                      </div>

                      {nivelAcesso === 'direcao' && (
                        <div className="flex flex-wrap items-center gap-2">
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

                          <input
                            type="text"
                            value={currentTeam.nomeTime}
                            onChange={(e) =>
                              onUpdateTime(currentTeam.id, { nomeTime: e.target.value })
                            }
                            className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                            aria-label="Editar nome do clube"
                          />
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
                                  {p.ehAssociadoOficial ? 'Associado (A)' : 'Convidado'}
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
          eventosPontuacao={eventosPontuacao}
          calendarioPresencas={calendarioPresencas}
          disciplinaConfig={disciplinaConfig}
          campeonato={campeonato}
          onSelectAssociado={onSelectAssociado}
        />
      )}

      {/* SUB-ABA 4: DISCIPLINA (Suspensos, Pendurados e Reset) */}
      {effectiveSubTab === 'disciplina' && (
        <div className="space-y-4">
          {onOpenDisciplinaAnual && (
            <div className="bg-white dark:bg-[#0C2422] border border-emerald-900/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Comissão Disciplinar Anual, Babas de Sábado &amp; Multas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Consulte ocorrências do ano inteiro, decisões da Comissão, regras vigentes e multas enviadas ao Financeiro.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenDisciplinaAnual}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold shrink-0 cursor-pointer"
              >
                Abrir Disciplina Anual →
              </button>
            </div>
          )}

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

      {/* SUB-ABA 6: VENCEDORES / TIME IDEAL */}
      {effectiveSubTab === 'selecao' && (isYuri || hasVisibleResultRound) && (() => {
        const availableRounds = dynamicRounds.filter(
          (r) => isYuri || isRoundVisiblePublicly(r)
        );
        const activeRodada = availableRounds.includes(rodadaSelecao)
          ? rodadaSelecao
          : availableRounds[0] ?? 1;
        const rev = revelacoesRodada.find((item) => item.rodada === activeRodada) ?? null;
        const roundVotesForActive = votosCapitaes.filter((v) => v.rodada === activeRodada);
        const computed =
          roundVotesForActive.length > 0
            ? calcularResultadoSelecaoLivre({
                rodada: activeRodada,
                votos: roundVotesForActive,
                associados,
                jogos,
                eventos,
                sumulas,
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
              votosPorJogador: computed.votosPorJogador,
            }
          : null;

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {availableRounds.map((r) => (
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
                  {r}ª Rodada
                </button>
              ))}
            </div>
            <SelecaoRodadaSvg
              rodada={activeRodada}
              jogadores={isYuri ? selecaoRodada : []}
              revelacao={
                isYuri || isRoundVisiblePublicly(activeRodada) ? effectiveReveal : null
              }
              associados={associados}
              times={times}
              isYuri={isYuri}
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
          onToggleMostrarVotosIndividuais={onToggleMostrarVotosIndividuais}
          onRevealRodada={onRevealRodada}
          onHideRevealRodada={onHideRevealRodada}
          onSelectAssociado={onSelectAssociado}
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
    </div>
  );
}
