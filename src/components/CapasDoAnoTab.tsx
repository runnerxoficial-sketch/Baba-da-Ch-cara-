import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  Edit3,
  Flame,
  History,
  ImagePlus,
  Lock,
  Plus,
  Search,
  Settings,
  Shuffle,
  Trash2,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  Associado,
  CalendarioPresencaRegistro,
  CampeaoHistorico,
  Campeonato,
  CapasConfig,
  CapasZeroBackup,
  CapasZeroLogEntry,
  EventoPontuacao,
  EventoPontuacaoGolItem,
  EventoPontuacaoTime,
  GolRegistro,
  Jogo,
  JogoEvento,
  PlanilhaAnualAtletaRegistro,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import {
  atuaComoGoleiro,
  auditarCapasDoAno,
  calcularArtilhariaDoAno,
  calcularArtilhariaSeparada,
  calcularRankingCapasSeparado,
  calcularResumoAvulsosDoAno,
  converterHistoricoParaEvento,
  findDuplicatePlayersInTeams,
  isAtletaGoleiro,
  isHistoricoElegivelParaImportar,
  somarLinhaEGolArtilharia,
  somarLinhaEGolRankingCapas,
  sortearTimesBalanceados,
} from '../utils/capasArtilharia';
import {
  normalizeRosterName,
  resolveOfficialTeamIdByName,
} from '../utils/rosterRepair';
import { CapasImagemImportPanel } from './CapasImagemImportPanel';

interface CapasDoAnoTabProps {
  isYuri: boolean;
  isDirecao?: boolean;
  associados: Associado[];
  eventosPontuacao: EventoPontuacao[];
  capasConfig: CapasConfig;
  campeonatoAtual: Campeonato;
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  golsLegacy: GolRegistro[];
  campeoesHistoricos: CampeaoHistorico[];
  calendarioPresencas: CalendarioPresencaRegistro[];
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
  capasZeroBackups?: CapasZeroBackup[];
  capasZeroLog?: CapasZeroLogEntry[];
  onSaveCapasConfig: (next: CapasConfig) => void;
  onSaveEventosPontuacao: (next: EventoPontuacao[]) => void;
  onSavePlanilhaRegistros?: (next: PlanilhaAnualAtletaRegistro[]) => void;
  onZerarCapasAno?: (ano: number) => CapasZeroBackup | null;
  onRestaurarCapasAno?: (backupId: string) => boolean;
  onAssignApelidoAssociado?: (associadoId: string, novoApelido: string) => void;
  onCreateAssociadoWithInvite?: (params: {
    nome: string;
    ehGoleiro?: boolean;
    apelido?: string;
  }) => Promise<{ associado: Associado; inviteUrl: string }>;
  onOpenBabaRapido?: (editEvento?: EventoPontuacao) => void;
  championshipTimes?: TimeCampeonato[];
}

type InnerView = 'capas' | 'artilharia' | 'imagem' | 'eventos' | 'config';

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatDataBR(iso: string): string {
  const m = (iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function tipoLabel(tipo: EventoPontuacao['tipo']): string {
  if (tipo === 'baba') return 'Baba';
  if (tipo === 'quadrangular') return 'Quadrangular';
  return 'Campeonato';
}

export function CapasDoAnoTab({
  isYuri,
  isDirecao = false,
  associados,
  eventosPontuacao,
  capasConfig,
  campeonatoAtual,
  jogos,
  eventos,
  sumulas,
  golsLegacy,
  campeoesHistoricos,
  calendarioPresencas,
  planilhaRegistros = [],
  capasZeroBackups = [],
  capasZeroLog = [],
  onSaveCapasConfig,
  onSaveEventosPontuacao,
  onSavePlanilhaRegistros,
  onZerarCapasAno,
  onRestaurarCapasAno,
  onAssignApelidoAssociado,
  onCreateAssociadoWithInvite,
  onOpenBabaRapido,
  championshipTimes = [],
}: CapasDoAnoTabProps) {
  const canUseImageImport = Boolean(isYuri || isDirecao);
  const canManageCapas = Boolean(isYuri || isDirecao);
  const currentYear = new Date().getFullYear();

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, campeonatoAtual.ano || currentYear]);
    for (const ev of eventosPontuacao) {
      const y = Number((ev.data || '').slice(0, 4));
      if (Number.isInteger(y) && y >= 2020) years.add(y);
    }
    for (const j of jogos) {
      const y = Number((j.dataIso || '').slice(0, 4));
      if (Number.isInteger(y) && y >= 2020) years.add(y);
    }
    for (const reg of planilhaRegistros) {
      const y = Number(reg.ano);
      if (Number.isInteger(y) && y >= 2020) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, campeonatoAtual.ano, eventosPontuacao, jogos, planilhaRegistros]);

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [innerView, setInnerView] = useState<InnerView>('capas');
  const [searchTerm, setSearchTerm] = useState('');
  const [capasScopeFilter, setCapasScopeFilter] = useState<'todos' | 'linha' | 'goleiros'>('todos');
  const [somarLinhaEGol, setSomarLinhaEGol] = useState(false);
  const [artilhariaFiltro, setArtilhariaFiltro] = useState<
    'todas' | 'baba' | 'quadrangular' | 'campeonato'
  >('todas');
  const [detailPlayerId, setDetailPlayerId] = useState<string | null>(null);
  const [zerarModalOpen, setZerarModalOpen] = useState(false);
  const [zerarConfirmText, setZerarConfirmText] = useState('');
  const [zerarFeedbackMsg, setZerarFeedbackMsg] = useState<string | null>(null);

  const auditoriaCapasAno = useMemo(
    () =>
      auditarCapasDoAno({
        associados,
        eventosPontuacao,
        capasConfig,
        planilhaRegistros,
        ano: selectedYear,
      }),
    [associados, eventosPontuacao, capasConfig, planilhaRegistros, selectedYear]
  );

  const latestBackupForYear = useMemo(
    () =>
      capasZeroBackups.find((b) => b.ano === selectedYear && !b.restauradoEm) ||
      capasZeroBackups.find((b) => b.ano === selectedYear) ||
      null,
    [capasZeroBackups, selectedYear]
  );

  const logsForYear = useMemo(
    () => capasZeroLog.filter((l) => l.ano === selectedYear),
    [capasZeroLog, selectedYear]
  );

  const handleConfirmZerarAno = () => {
    if (!canManageCapas || !onZerarCapasAno) return;
    if (zerarConfirmText.trim().toUpperCase() !== 'ZERAR') return;
    const backup = onZerarCapasAno(selectedYear);
    if (backup) {
      try {
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup-capas-${selectedYear}-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch {
        // backup também fica salvo no estado do app
      }
      setZerarFeedbackMsg(
        `Capas de ${selectedYear} zeradas com backup (${backup.qtdEventos} evento(s) e ${backup.qtdPlanilhaComCapas} linha(s) da planilha). Gols, jogos e outros anos foram preservados.`
      );
    }
    setZerarConfirmText('');
    setZerarModalOpen(false);
  };

  const handleRestaurarBackup = (backupId: string) => {
    if (!canManageCapas || !onRestaurarCapasAno) return;
    const ok = onRestaurarCapasAno(backupId);
    if (ok) {
      setZerarFeedbackMsg(`Pontuação anterior de ${selectedYear} restaurada com sucesso.`);
    }
  };

  // Estados exclusivos de Yuri (edição)
  const [cfgDraft, setCfgDraft] = useState<CapasConfig>(capasConfig);
  const [cfgSavedMsg, setCfgSavedMsg] = useState('');

  // Editor de evento (novo / editar)
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [evTitulo, setEvTitulo] = useState('');
  const [evData, setEvData] = useState(getTodayIso());
  const [evTipo, setEvTipo] = useState<EventoPontuacao['tipo']>('baba');
  const [evTimes, setEvTimes] = useState<EventoPontuacaoTime[]>([
    { id: 'time-1', nome: 'Time A', jogadorIds: [] },
    { id: 'time-2', nome: 'Time B', jogadorIds: [] },
  ]);
  const [evCampeaoId, setEvCampeaoId] = useState('time-1');
  const [evViceId, setEvViceId] = useState('');
  const [evGols, setEvGols] = useState<EventoPontuacaoGolItem[]>([]);
  const [evObs, setEvObs] = useState('');
  const [activeTeamSlotId, setActiveTeamSlotId] = useState('time-1');
  const [playerPickSearch, setPlayerPickSearch] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [capasUnmatchedTeams, setCapasUnmatchedTeams] = useState<string[]>([]);
  const [capasAllowUnmatchedConfirm, setCapasAllowUnmatchedConfirm] = useState(false);

  // Sorteador de times
  const [drawModalOpen, setDrawModalOpen] = useState(false);
  const [drawDateIso, setDrawDateIso] = useState(getTodayIso());
  const [drawTitle, setDrawTitle] = useState('Baba de Sábado');
  const [drawTipo, setDrawTipo] = useState<'baba' | 'quadrangular'>('baba');
  const [drawNumTeams, setDrawNumTeams] = useState(2);
  const [drawSelectedIds, setDrawSelectedIds] = useState<string[]>([]);
  const [drawResultTeams, setDrawResultTeams] = useState<EventoPontuacaoTime[]>([]);

  // Importação do histórico
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importSelectedIds, setImportSelectedIds] = useState<string[]>([]);

  const associadoMap = useMemo(
    () => new Map(associados.map((a) => [a.id, a])),
    [associados]
  );

  const rankingCapasSeparado = useMemo(
    () =>
      calcularRankingCapasSeparado({
        associados,
        eventosPontuacao,
        capasConfig,
        ano: selectedYear,
        planilhaRegistros,
      }),
    [associados, eventosPontuacao, capasConfig, selectedYear, planilhaRegistros]
  );

  const filterBySearch = (item: { associado: Associado }) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    const n = (item.associado.nome || '').toLowerCase();
    const ap = (item.associado.apelido || '').toLowerCase();
    return n.includes(q) || ap.includes(q);
  };

  const filteredCapasLinha = useMemo(
    () => rankingCapasSeparado.jogadoresLinha.filter(filterBySearch),
    [rankingCapasSeparado.jogadoresLinha, searchTerm]
  );

  const filteredCapasGoleiros = useMemo(
    () => rankingCapasSeparado.goleiros.filter(filterBySearch),
    [rankingCapasSeparado.goleiros, searchTerm]
  );

  const hasPlanilhaCapasLinha = useMemo(
    () => filteredCapasLinha.some((r) => (r.planilhaCapas || 0) > 0),
    [filteredCapasLinha]
  );

  const rankingCapasCombinado = useMemo(
    () =>
      somarLinhaEGolRankingCapas(
        rankingCapasSeparado.jogadoresLinha,
        rankingCapasSeparado.goleiros
      ),
    [rankingCapasSeparado]
  );

  const filteredCapasCombinado = useMemo(
    () => rankingCapasCombinado.filter(filterBySearch),
    [rankingCapasCombinado, searchTerm]
  );

  const artilhariaSeparada = useMemo(
    () =>
      calcularArtilhariaSeparada({
        associados,
        eventosPontuacao,
        campeonatoAtual,
        jogos,
        eventos,
        sumulas,
        golsLegacy,
        ano: selectedYear,
        filtroCompeticao: artilhariaFiltro,
        planilhaRegistros,
      }),
    [
      associados,
      eventosPontuacao,
      campeonatoAtual,
      jogos,
      eventos,
      sumulas,
      golsLegacy,
      selectedYear,
      artilhariaFiltro,
      planilhaRegistros,
    ]
  );

  const filteredArtilhariaLinha = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return artilhariaSeparada.jogadoresLinha.filter((item) => {
      if (item.totalGols === 0 && !q) return false;
      if (!q) return true;
      const n = (item.associado.nome || '').toLowerCase();
      const ap = (item.associado.apelido || '').toLowerCase();
      return n.includes(q) || ap.includes(q);
    });
  }, [artilhariaSeparada.jogadoresLinha, searchTerm]);

  const filteredArtilhariaGoleiros = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return artilhariaSeparada.goleiros.filter((item) => {
      const hasAnyData =
        item.totalGols > 0 ||
        (item.golsSofridos || 0) > 0 ||
        item.eventosDisputados > 0;
      if (!hasAnyData && !q) return false;
      if (!q) return true;
      const n = (item.associado.nome || '').toLowerCase();
      const ap = (item.associado.apelido || '').toLowerCase();
      return n.includes(q) || ap.includes(q);
    });
  }, [artilhariaSeparada.goleiros, searchTerm]);

  const artilhariaCombinada = useMemo(
    () =>
      somarLinhaEGolArtilharia(
        artilhariaSeparada.jogadoresLinha,
        artilhariaSeparada.goleiros
      ),
    [artilhariaSeparada]
  );

  const filteredArtilhariaCombinada = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return artilhariaCombinada.filter((item) => {
      if (item.totalGols === 0 && !q) return false;
      if (!q) return true;
      const n = (item.associado.nome || '').toLowerCase();
      const ap = (item.associado.apelido || '').toLowerCase();
      return n.includes(q) || ap.includes(q);
    });
  }, [artilhariaCombinada, searchTerm]);

  const hasPlanilhaGolsLinha = useMemo(
    () => filteredArtilhariaLinha.some((r) => (r.golsPlanilha || 0) > 0),
    [filteredArtilhariaLinha]
  );

  const topScorerYear = useMemo(
    () => artilhariaSeparada.jogadoresLinha.find((a) => a.totalGols > 0) ?? null,
    [artilhariaSeparada.jogadoresLinha]
  );

  const yearEvents = useMemo(
    () =>
      eventosPontuacao
        .filter((ev) => Number((ev.data || '').slice(0, 4)) === selectedYear)
        .sort((a, b) => b.data.localeCompare(a.data)),
    [eventosPontuacao, selectedYear]
  );

  const resumoAvulsos = useMemo(
    () =>
      calcularResumoAvulsosDoAno({
        eventosPontuacao,
        capasConfig,
        ano: selectedYear,
      }),
    [eventosPontuacao, capasConfig, selectedYear]
  );

  const duplicatePlayersInEditor = useMemo(
    () => findDuplicatePlayersInTeams(evTimes, associadoMap),
    [evTimes, associadoMap]
  );

  const editorAllRosterIds = useMemo(() => {
    const set = new Set<string>();
    for (const t of evTimes) {
      for (const pid of t.jogadorIds) set.add(pid);
    }
    return Array.from(set);
  }, [evTimes]);

  const detailPlayer = detailPlayerId ? associadoMap.get(detailPlayerId) ?? null : null;
  const detailCapasLinhaRow = useMemo(() => {
    if (!detailPlayerId) return null;
    return (
      rankingCapasSeparado.jogadoresLinha.find((r) => r.associado.id === detailPlayerId) ?? null
    );
  }, [detailPlayerId, rankingCapasSeparado.jogadoresLinha]);

  const detailCapasGkRow = useMemo(() => {
    if (!detailPlayerId) return null;
    return rankingCapasSeparado.goleiros.find((r) => r.associado.id === detailPlayerId) ?? null;
  }, [detailPlayerId, rankingCapasSeparado.goleiros]);

  const detailCapasRow = useMemo(() => {
    if (!detailPlayer) return null;
    if (detailPlayer.jogaLinhaEGol) {
      return (
        somarLinhaEGolRankingCapas(
          detailCapasLinhaRow ? [detailCapasLinhaRow] : [],
          detailCapasGkRow ? [detailCapasGkRow] : []
        )[0] ?? null
      );
    }
    return isAtletaGoleiro(detailPlayer) ? detailCapasGkRow : detailCapasLinhaRow;
  }, [detailPlayer, detailCapasLinhaRow, detailCapasGkRow]);

  const detailArtilhariaTodos = useMemo(() => {
    if (!detailPlayerId) return null;
    if (artilhariaFiltro === 'todas') return artilhariaSeparada;
    return {
      jogadoresLinha: calcularArtilhariaDoAno({
        associados,
        eventosPontuacao,
        campeonatoAtual,
        jogos,
        eventos,
        sumulas,
        golsLegacy,
        ano: selectedYear,
        filtroCompeticao: 'todas',
        apenasGoleiros: false,
        apenasLinha: true,
        planilhaRegistros,
      }),
      goleiros: calcularArtilhariaDoAno({
        associados,
        eventosPontuacao,
        campeonatoAtual,
        jogos,
        eventos,
        sumulas,
        golsLegacy,
        ano: selectedYear,
        filtroCompeticao: 'todas',
        apenasGoleiros: true,
        apenasLinha: false,
        planilhaRegistros,
      }),
    };
  }, [
    detailPlayerId,
    artilhariaFiltro,
    artilhariaSeparada,
    associados,
    eventosPontuacao,
    campeonatoAtual,
    jogos,
    eventos,
    sumulas,
    golsLegacy,
    selectedYear,
    planilhaRegistros,
  ]);

  const detailGolsLinhaRow = useMemo(() => {
    if (!detailPlayerId || !detailArtilhariaTodos) return null;
    return (
      detailArtilhariaTodos.jogadoresLinha.find((r) => r.associado.id === detailPlayerId) ?? null
    );
  }, [detailPlayerId, detailArtilhariaTodos]);

  const detailGolsGkRow = useMemo(() => {
    if (!detailPlayerId || !detailArtilhariaTodos) return null;
    return detailArtilhariaTodos.goleiros.find((r) => r.associado.id === detailPlayerId) ?? null;
  }, [detailPlayerId, detailArtilhariaTodos]);

  const detailGolsRow = useMemo(() => {
    if (!detailPlayer) return null;
    if (detailPlayer.jogaLinhaEGol) {
      return (
        somarLinhaEGolArtilharia(
          detailGolsLinhaRow ? [detailGolsLinhaRow] : [],
          detailGolsGkRow ? [detailGolsGkRow] : []
        )[0] ?? null
      );
    }
    return isAtletaGoleiro(detailPlayer) ? detailGolsGkRow : detailGolsLinhaRow;
  }, [detailPlayer, detailGolsLinhaRow, detailGolsGkRow]);

  const eligibleHistoricos = useMemo(
    () =>
      campeoesHistoricos.filter(
        (c) =>
          isHistoricoElegivelParaImportar(c) &&
          !eventosPontuacao.some((ev) => ev.campeaoHistoricoId === c.id || ev.id === `ev-hist-${c.id}`)
      ),
    [campeoesHistoricos, eventosPontuacao]
  );

  // Handlers com trava estrita para Yuri
  const handleSaveConfig = () => {
    if (!isYuri) return;
    onSaveCapasConfig({
      baba: Math.max(0, Number(cfgDraft.baba) || 0),
      quadrangularCampeao: Math.max(0, Number(cfgDraft.quadrangularCampeao) || 0),
      campeonatoCampeao: Math.max(0, Number(cfgDraft.campeonatoCampeao) || 0),
      campeonatoVice: Math.max(0, Number(cfgDraft.campeonatoVice) || 0),
    });
    setCfgSavedMsg('Pontuação atualizada ✔');
    setTimeout(() => setCfgSavedMsg(''), 3000);
  };

  const openNewEventEditor = () => {
    if (!isYuri) return;
    setEditingEventId(null);
    setEvTitulo('Baba de Sábado');
    setEvData(getTodayIso());
    setEvTipo('baba');
    setEvTimes([
      { id: 'time-1', nome: 'Time A', jogadorIds: [] },
      { id: 'time-2', nome: 'Time B', jogadorIds: [] },
    ]);
    setEvCampeaoId('time-1');
    setEvViceId('');
    setEvGols([]);
    setEvObs('');
    setActiveTeamSlotId('time-1');
    setPlayerPickSearch('');
    setCapasUnmatchedTeams([]);
    setCapasAllowUnmatchedConfirm(false);
    setEditorOpen(true);
  };

  const openEditEventEditor = (ev: EventoPontuacao) => {
    if (!isYuri) return;
    setEditingEventId(ev.id);
    setEvTitulo(ev.titulo);
    setEvData(ev.data);
    setEvTipo(ev.tipo);
    setEvTimes(
      ev.times.map((t) => ({
        ...t,
        jogadorIds: [...t.jogadorIds],
        ...(t.posicoesPorJogador ? { posicoesPorJogador: { ...t.posicoesPorJogador } } : {}),
      }))
    );
    setEvCampeaoId(ev.campeaoTimeId || ev.times[0]?.id || '');
    setEvViceId(ev.viceTimeId || '');
    setEvGols((ev.gols || []).map((g) => ({ ...g })));
    setEvObs(ev.observacoes || '');
    setActiveTeamSlotId(ev.times[0]?.id || 'time-1');
    setPlayerPickSearch('');
    setCapasUnmatchedTeams([]);
    setCapasAllowUnmatchedConfirm(false);
    setEditorOpen(true);
  };

  const handleTogglePlayerInActiveTeam = (pid: string) => {
    if (!isYuri) return;
    const assoc = associadoMap.get(pid);
    setEvTimes((prev) =>
      prev.map((t) => {
        if (t.id !== activeTeamSlotId) return t;
        const exists = t.jogadorIds.includes(pid);
        const nextIds = exists ? t.jogadorIds.filter((id) => id !== pid) : [...t.jogadorIds, pid];
        const nextPos = { ...(t.posicoesPorJogador || {}) };
        if (exists) {
          delete nextPos[pid];
        } else if (assoc?.jogaLinhaEGol && !nextPos[pid]) {
          nextPos[pid] = isAtletaGoleiro(assoc) ? 'goleiro' : 'linha';
        }
        return {
          ...t,
          jogadorIds: nextIds,
          ...(Object.keys(nextPos).length > 0 ? { posicoesPorJogador: nextPos } : { posicoesPorJogador: undefined }),
        };
      })
    );
  };

  const handleSetPlayerEventRole = (teamId: string, pid: string, role: 'linha' | 'goleiro') => {
    if (!isYuri) return;
    setEvTimes((prev) =>
      prev.map((t) => {
        if (t.id !== teamId) return t;
        return {
          ...t,
          posicoesPorJogador: {
            ...(t.posicoesPorJogador || {}),
            [pid]: role,
          },
        };
      })
    );
  };

  const handleAddTeamSlot = () => {
    if (!isYuri || evTimes.length >= 6) return;
    const nextId = `time-${Date.now().toString(36)}`;
    const nextName = `Time ${String.fromCharCode(65 + evTimes.length)}`;
    setEvTimes((prev) => [...prev, { id: nextId, nome: nextName, jogadorIds: [] }]);
    setActiveTeamSlotId(nextId);
  };

  const handleAdjustGoal = (jogadorId: string, delta: number) => {
    if (!isYuri) return;
    setEvGols((prev) => {
      const existing = prev.find((g) => g.jogadorId === jogadorId);
      const nextQtd = Math.max(0, (existing?.quantidade || 0) + delta);
      if (nextQtd === 0) {
        return prev.filter((g) => g.jogadorId !== jogadorId);
      }
      if (existing) {
        return prev.map((g) =>
          g.jogadorId === jogadorId ? { ...g, quantidade: nextQtd } : g
        );
      }
      return [...prev, { jogadorId, quantidade: nextQtd }];
    });
  };

  const handleSaveEvent = () => {
    if (!isYuri) return;
    if (!evTitulo.trim() || !evData || evTimes.length === 0) return;

    let finalTimes = evTimes;
    let finalCampeaoId = evCampeaoId || evTimes[0].id;
    let finalViceId = evViceId;

    if (evTipo === 'campeonato' && championshipTimes.length > 0) {
      const unmatched: string[] = [];
      const idRemap = new Map<string, string>();
      finalTimes = evTimes.map((t) => {
        const officialId = resolveOfficialTeamIdByName(t.nome);
        const byOfficialId = officialId
          ? championshipTimes.find((ct) => ct.id === officialId)
          : undefined;
        const byNormalizedName = championshipTimes.find(
          (ct) => normalizeRosterName(ct.nomeTime) === normalizeRosterName(t.nome)
        );
        const matched = byOfficialId || byNormalizedName || championshipTimes.find((ct) => ct.id === t.id);
        if (!matched) {
          unmatched.push(t.nome || t.id);
          return t;
        }
        idRemap.set(t.id, matched.id);
        return {
          ...t,
          id: matched.id,
          nome: matched.nomeTime,
        };
      });

      if (unmatched.length > 0 && !capasAllowUnmatchedConfirm) {
        setCapasUnmatchedTeams(unmatched);
        return;
      }
      finalCampeaoId = idRemap.get(finalCampeaoId) || finalCampeaoId;
      if (finalViceId) {
        finalViceId = idRemap.get(finalViceId) || finalViceId;
      }
    }

    const cleanGols = evGols.filter((g) => g.quantidade > 0);
    const id = editingEventId || `ev-pt-${Date.now().toString(36)}`;
    const nextEvento: EventoPontuacao = {
      id,
      data: evData,
      tipo: evTipo,
      titulo: evTitulo.trim(),
      times: finalTimes,
      campeaoTimeId: finalCampeaoId || finalTimes[0].id,
      ...(evTipo === 'campeonato' && finalViceId ? { viceTimeId: finalViceId } : {}),
      gols: evTipo === 'campeonato' ? [] : cleanGols,
      ...(evObs.trim() ? { observacoes: evObs.trim() } : {}),
    };

    const nextList = editingEventId
      ? eventosPontuacao.map((e) => (e.id === editingEventId ? nextEvento : e))
      : [nextEvento, ...eventosPontuacao];

    onSaveEventosPontuacao(nextList);
    setSelectedYear(Number(evData.slice(0, 4)) || currentYear);
    setCapasUnmatchedTeams([]);
    setCapasAllowUnmatchedConfirm(false);
    setEditorOpen(false);
    setInnerView('eventos');
  };

  const handleDeleteEvento = (id: string) => {
    if (!isYuri) return;
    onSaveEventosPontuacao(eventosPontuacao.filter((e) => e.id !== id));
    setDeleteConfirmId(null);
  };

  const handleLoadConfirmedForDraw = (dateIso: string) => {
    if (!isYuri) return;
    const confirmedIds = calendarioPresencas
      .filter((p) => p.dataIso === dateIso && p.resposta === 'vou')
      .map((p) => p.associadoId);
    setDrawSelectedIds(Array.from(new Set(confirmedIds)));
  };

  const handleRunDraw = () => {
    if (!isYuri || drawSelectedIds.length < 2) return;
    const result = sortearTimesBalanceados({
      participantesIds: drawSelectedIds,
      associados,
      qtdTimes: drawNumTeams,
    });
    setDrawResultTeams(result);
  };

  const handleMovePlayerInDraw = (playerId: string, toTeamId: string) => {
    if (!isYuri) return;
    setDrawResultTeams((prev) =>
      prev.map((t) => {
        const cleaned = t.jogadorIds.filter((id) => id !== playerId);
        return t.id === toTeamId
          ? { ...t, jogadorIds: [...cleaned, playerId] }
          : { ...t, jogadorIds: cleaned };
      })
    );
  };

  const handleApplyDrawToEventEditor = () => {
    if (!isYuri || drawResultTeams.length === 0) return;
    setEditingEventId(null);
    setEvTitulo(drawTitle.trim() || 'Baba de Sábado');
    setEvData(drawDateIso || getTodayIso());
    setEvTipo(drawTipo);
    setEvTimes(drawResultTeams);
    setEvCampeaoId(drawResultTeams[0].id);
    setEvViceId('');
    setEvGols([]);
    setEvObs('Times sorteados de forma balanceada por posição.');
    setActiveTeamSlotId(drawResultTeams[0].id);
    setDrawModalOpen(false);
    setEditorOpen(true);
  };

  const handleImportSelectedHistoricos = () => {
    if (!isYuri || importSelectedIds.length === 0) return;
    const imported: EventoPontuacao[] = [];
    for (const hid of importSelectedIds) {
      const camp = campeoesHistoricos.find((c) => c.id === hid);
      if (!camp) continue;
      imported.push(converterHistoricoParaEvento({ camp, associados }));
    }
    if (imported.length > 0) {
      onSaveEventosPontuacao([...imported, ...eventosPontuacao]);
    }
    setImportSelectedIds([]);
    setImportModalOpen(false);
    setInnerView('eventos');
  };

  const effectiveView: InnerView =
    !isYuri && (innerView === 'eventos' || innerView === 'config')
      ? 'capas'
      : !canUseImageImport && innerView === 'imagem'
      ? 'capas'
      : innerView;

  return (
    <div className="space-y-5">
      {/* Cabeçalho principal + seletor de ano */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                Capas do Ano &amp; Artilharia
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Pontuação anual por conquistas em Babas, Quadrangulares e Campeonatos ({capasConfig.baba} pt Baba · {capasConfig.quadrangularCampeao} pts Quadrangular · {capasConfig.campeonatoCampeao}/{capasConfig.campeonatoVice} pts Campeonato). Goleiros em quadro separado.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="capas-year-select" className="text-xs font-bold text-slate-500 dark:text-slate-400">
              Ano:
            </label>
            <select
              id="capas-year-select"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-extrabold text-slate-900 dark:text-white"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Sub-navegação interna */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInnerView('capas')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
              effectiveView === 'capas'
                ? 'bg-[#A3E635] text-[#071716]'
                : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-emerald-900/60'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Ranking de Capas</span>
          </button>

          <button
            type="button"
            onClick={() => setInnerView('artilharia')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
              effectiveView === 'artilharia'
                ? 'bg-[#A3E635] text-[#071716]'
                : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-emerald-900/60'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Artilharia do ano</span>
          </button>

          {canUseImageImport && onSavePlanilhaRegistros && (
            <button
              type="button"
              onClick={() => setInnerView('imagem')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                effectiveView === 'imagem'
                  ? 'bg-[#A3E635] text-[#071716]'
                  : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-emerald-900/60'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Importar Imagem (Ctrl+V)</span>
            </button>
          )}

          {isYuri && (
            <>
              <button
                type="button"
                onClick={() => setInnerView('eventos')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  effectiveView === 'eventos'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-emerald-900/60'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Eventos ({yearEvents.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCfgDraft(capasConfig);
                  setInnerView('config');
                }}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  effectiveView === 'config'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-emerald-900/60'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Configurar pontos</span>
              </button>
            </>
          )}
        </div>

        {/* Barra de ações rápidas (Yuri somente) */}
        {isYuri && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-emerald-900/50">
            {onOpenBabaRapido && (
              <button
                type="button"
                onClick={() => onOpenBabaRapido()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Zap className="w-4 h-4" />
                <span>Importar 4 Times (Texto / PDF)</span>
              </button>
            )}

            <button
              type="button"
              onClick={openNewEventEditor}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                onOpenBabaRapido
                  ? 'bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-800 dark:text-slate-100'
                  : 'bg-[#A3E635] hover:bg-[#84CC16] text-[#071716]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo evento</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawDateIso(getTodayIso());
                setDrawResultTeams([]);
                handleLoadConfirmedForDraw(getTodayIso());
                setDrawModalOpen(true);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Sortear times</span>
            </button>

            {eligibleHistoricos.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setImportSelectedIds(eligibleHistoricos.map((h) => h.id));
                  setImportModalOpen(true);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-amber-500" />
                <span>Importar do histórico ({eligibleHistoricos.length})</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* VIEW 1: RANKING DE CAPAS (QUADROS SEPARADOS: LINHA & GOLEIROS) */}
      {effectiveView === 'capas' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar atleta pelo nome ou apelido..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {!somarLinhaEGol &&
                  (
                    [
                      { id: 'todos', label: 'Todos (Separados)' },
                      { id: 'linha', label: 'Só Linha' },
                      { id: 'goleiros', label: 'Só Goleiros' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCapasScopeFilter(opt.id)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                        capasScopeFilter === opt.id
                          ? opt.id === 'goleiros'
                            ? 'bg-amber-400 text-slate-950 border-amber-400'
                            : 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                          : 'bg-slate-50 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => setSomarLinhaEGol((v) => !v)}
                  aria-pressed={somarLinhaEGol}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                    somarLinhaEGol
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                  }`}
                >
                  Somar linha + gol
                </button>
              </div>
            </div>

            {somarLinhaEGol ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-[#A3E635]">
                    Ranking Combinado · Linha + Gol ({filteredCapasCombinado.length})
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Soma das conquistas de Linha + Goleiro sem duplicidade
                  </span>
                </div>

                {filteredCapasCombinado.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                    Nenhum atleta encontrado para {selectedYear}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-emerald-900/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-2">#</th>
                          <th className="py-2.5 px-2">Atleta</th>
                          <th className="py-2.5 px-2 text-right">Linha</th>
                          <th className="py-2.5 px-2 text-right">Gol</th>
                          <th className="py-2.5 px-2 text-right">Babas</th>
                          <th className="py-2.5 px-2 text-right">Camp.</th>
                          <th className="py-2.5 pl-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40 text-xs">
                        {filteredCapasCombinado.map((row, idx) => (
                          <tr
                            key={row.associado.id}
                            onClick={() => setDetailPlayerId(row.associado.id)}
                            className="hover:bg-slate-50 dark:hover:bg-[#071716]/70 cursor-pointer"
                          >
                            <td className="py-3 pr-2 font-mono font-bold text-slate-500 dark:text-slate-400">
                              {idx + 1}º
                            </td>
                            <td className="py-3 px-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-slate-900 dark:text-white truncate">
                                  {row.associado.apelido || row.associado.nome}
                                </span>
                                {row.associado.jogaLinhaEGol && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold shrink-0">
                                    Linha + Gol
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.capasLinha}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.capasGoleiro}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.babas}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.campeonatos}
                            </td>
                            <td className="py-3 pl-2 text-right font-mono font-extrabold tabular-nums text-[#65A30D] dark:text-[#A3E635]">
                              {row.totalCapas}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <>
            {capasScopeFilter !== 'goleiros' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-[#A3E635]/15 border border-[#A3E635]/40 text-[11px] font-extrabold uppercase tracking-wider text-[#3F6212] dark:text-[#A3E635]">
                    Jogadores de Linha ({filteredCapasLinha.length})
                  </span>
                </div>

                {filteredCapasLinha.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                    Nenhum jogador de linha encontrado para {selectedYear}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-emerald-900/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-2">#</th>
                          <th className="py-2.5 px-2">Atleta</th>
                          <th className="py-2.5 px-2 text-right">Babas</th>
                          <th className="py-2.5 px-2 text-right">Quadrang.</th>
                          <th className="py-2.5 px-2 text-right">Camp.</th>
                          {hasPlanilhaCapasLinha && (
                            <th className="py-2.5 px-2 text-right">Planilha</th>
                          )}
                          <th className="py-2.5 pl-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40 text-xs">
                        {filteredCapasLinha.map((row, idx) => (
                          <tr
                            key={row.associado.id}
                            onClick={() => setDetailPlayerId(row.associado.id)}
                            className="hover:bg-slate-50 dark:hover:bg-[#071716]/70 cursor-pointer"
                          >
                            <td className="py-3 pr-2 font-mono font-bold text-slate-500 dark:text-slate-400">
                              {idx + 1}º
                            </td>
                            <td className="py-3 px-2">
                              <div className="flex items-center gap-2.5">
                                {row.associado.fotoDataUrl ? (
                                  <img
                                    src={row.associado.fotoDataUrl}
                                    alt=""
                                    className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-emerald-900/60"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-lg bg-[#112E2B] text-[#A3E635] flex items-center justify-center font-mono text-[11px] font-extrabold shrink-0">
                                    {(row.associado.apelido || row.associado.nome)
                                      .slice(0, 2)
                                      .toUpperCase()}
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="font-bold text-slate-900 dark:text-white truncate">
                                    {row.associado.apelido || row.associado.nome}
                                  </p>
                                  {row.associado.jogaLinhaEGol && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold shrink-0">
                                      Linha + Gol
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.babas}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.quadrangulares}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.campeonatos}
                            </td>
                            {hasPlanilhaCapasLinha && (
                              <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {row.planilhaCapas || 0}
                              </td>
                            )}
                            <td className="py-3 pl-2 text-right font-mono font-extrabold tabular-nums text-[#65A30D] dark:text-[#A3E635]">
                              {row.totalCapas}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {capasScopeFilter !== 'linha' && (
              <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/40 text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Quadro Separado · Goleiros ({filteredCapasGoleiros.length})
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pontuação e estatísticas independentes dos jogadores de linha
                  </span>
                </div>

                {filteredCapasGoleiros.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-5">
                    Nenhum goleiro encontrado para {selectedYear}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-emerald-900/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-2">#</th>
                          <th className="py-2.5 px-2">Goleiro</th>
                          <th className="py-2.5 px-2 text-right">Babas</th>
                          <th className="py-2.5 px-2 text-right">Quad.</th>
                          <th className="py-2.5 px-2 text-right">Camp.</th>
                          <th className="py-2.5 px-2 text-right">Planilha</th>
                          <th className="py-2.5 px-2 text-right">Jogos</th>
                          <th className="py-2.5 px-2 text-right">Gols Sofr.</th>
                          <th className="py-2.5 pl-2 text-right">Capas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40 text-xs">
                        {filteredCapasGoleiros.map((row, idx) => (
                          <tr
                            key={row.associado.id}
                            onClick={() => setDetailPlayerId(row.associado.id)}
                            className="hover:bg-amber-500/5 cursor-pointer"
                          >
                            <td className="py-3 pr-2 font-mono font-bold text-slate-500 dark:text-slate-400">
                              {idx + 1}º
                            </td>
                            <td className="py-3 px-2">
                              <div className="flex items-center gap-2.5">
                                {row.associado.fotoDataUrl ? (
                                  <img
                                    src={row.associado.fotoDataUrl}
                                    alt=""
                                    className="w-8 h-8 rounded-lg object-cover shrink-0 border border-amber-400/50"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-lg bg-amber-400/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-mono text-[11px] font-extrabold shrink-0">
                                    {(row.associado.apelido || row.associado.nome)
                                      .slice(0, 2)
                                      .toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-bold text-slate-900 dark:text-white truncate">
                                      {row.associado.apelido || row.associado.nome}
                                    </p>
                                    {row.associado.jogaLinhaEGol && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold shrink-0">
                                        Linha + Gol
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-bold text-amber-600 dark:text-amber-300">
                                    Goleiro
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.babas}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.quadrangulares}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.campeonatos}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.planilhaCapas || 0}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.jogosPlanilha || 0}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {row.golsSofridos || 0}
                            </td>
                            <td className="py-3 pl-2 text-right font-mono font-extrabold tabular-nums text-amber-600 dark:text-amber-300">
                              {row.totalCapas}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
              </>
            )}

            {resumoAvulsos.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/50 space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Avulsos do dia com pontuação / gols em {selectedYear}
                </p>
                <div className="flex flex-wrap gap-2">
                  {resumoAvulsos.map((av) => (
                    <span
                      key={`${av.avulsoId}-${av.nome}`}
                      className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {av.nome}: {av.pontos} pt(s) · {av.gols} gol(s)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Auditoria somente leitura + Zerar / Restaurar (somente Direção) */}
            {canManageCapas && (
              <div className="pt-4 border-t border-slate-200 dark:border-emerald-900/60 space-y-3">
                <div className="rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Auditoria para a Direção · Capas {selectedYear}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total = Eventos + Planilha Anual (somente leitura). Verifique possíveis lançamentos duplicados.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {latestBackupForYear && onRestaurarCapasAno && (
                        <button
                          type="button"
                          onClick={() => handleRestaurarBackup(latestBackupForYear.id)}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-700 dark:text-sky-300 text-[11px] font-extrabold cursor-pointer"
                        >
                          Restaurar pontuação anterior
                        </button>
                      )}
                      {onZerarCapasAno && (
                        <button
                          type="button"
                          onClick={() => {
                            setZerarConfirmText('');
                            setZerarModalOpen(true);
                          }}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-600 dark:text-red-300 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Zerar pontuação de capas do ano</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {zerarFeedbackMsg && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-800 dark:text-[#A3E635] text-[11px] font-semibold">
                      {zerarFeedbackMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Eventos no ano
                      </span>
                      <strong className="font-mono text-base tabular-nums">
                        {auditoriaCapasAno.totalEventosAno}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Planilha (capas &gt; 0)
                      </span>
                      <strong className="font-mono text-base tabular-nums">
                        {auditoriaCapasAno.totalLinhasPlanilhaComCapas}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Com as 2 fontes
                      </span>
                      <strong className="font-mono text-base text-amber-600 dark:text-amber-300 tabular-nums">
                        {auditoriaCapasAno.atletasComDuasFontes.length}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Prováveis duplicatas
                      </span>
                      <strong className="font-mono text-base text-red-500 tabular-nums">
                        {auditoriaCapasAno.possiveisDuplicatas.length}
                      </strong>
                    </div>
                  </div>

                  {auditoriaCapasAno.atletasComDuasFontes.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
                      <p className="font-bold">
                        Atletas somando Eventos + Planilha (possível contagem dupla):
                      </p>
                      <p>
                        {auditoriaCapasAno.atletasComDuasFontes
                          .slice(0, 8)
                          .map(
                            (a) =>
                              `${a.nomeAtleta} (Ev ${a.pontosEventos} + Pl ${a.pontosPlanilha} = ${a.total})`
                          )
                          .join(' · ')}
                      </p>
                    </div>
                  )}

                  {logsForYear.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-emerald-900/50">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Histórico de zeramento / restauração ({selectedYear})
                      </p>
                      {logsForYear.slice(0, 4).map((l) => (
                        <p key={l.id} className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                          {l.acao === 'zerar' ? 'ZEROU' : 'RESTAUROU'} · {new Date(l.dataHora).toLocaleString('pt-BR')} ·{' '}
                          {l.autorNome} · {l.qtdEventos} ev. / {l.qtdPlanilha} plan. / {l.qtdAtletas} atl.
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: ARTILHARIA DO ANO (LINHA & GOLEIROS SEPARADOS) */}
      {effectiveView === 'artilharia' && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          {topScorerYear && (
            <button
              type="button"
              onClick={() => setDetailPlayerId(topScorerYear.associado.id)}
              className="w-full rounded-2xl bg-gradient-to-r from-[#071716] to-[#112E2B] border border-amber-400/50 p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  Artilheiro do Ano (Linha) · {selectedYear}
                </p>
                <p className="font-display text-lg font-extrabold text-white mt-0.5">
                  {topScorerYear.associado.apelido || topScorerYear.associado.nome}
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Babas: {topScorerYear.golsBabas} · Quadrangulares: {topScorerYear.golsQuadrangulares} · Campeonato: {topScorerYear.golsCampeonato}
                  {(topScorerYear.golsPlanilha || 0) > 0
                    ? ` · Planilha: ${topScorerYear.golsPlanilha}`
                    : ''}
                </p>
              </div>
              <span className="px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-mono text-sm font-extrabold shrink-0">
                {topScorerYear.totalGols} gols
              </span>
            </button>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'todas', label: 'Todas' },
                  { id: 'baba', label: 'Babas' },
                  { id: 'quadrangular', label: 'Quadrangulares' },
                  { id: 'campeonato', label: 'Campeonato' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setArtilhariaFiltro(tab.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                    artilhariaFiltro === tab.id
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-emerald-900/60'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSomarLinhaEGol((v) => !v)}
                aria-pressed={somarLinhaEGol}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                  somarLinhaEGol
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                }`}
              >
                Somar linha + gol
              </button>
            </div>

            <div className="relative sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar atleta..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>
          </div>

          {somarLinhaEGol ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-[#A3E635]">
                  Artilharia Combinada · Linha + Gol ({filteredArtilhariaCombinada.length})
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Soma gols na linha e no gol sem duplicidade
                </span>
              </div>

              {filteredArtilhariaCombinada.length === 0 ? (
                <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                  Nenhum gol contabilizado em {selectedYear} para este filtro.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-emerald-900/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-2">#</th>
                        <th className="py-2.5 px-2">Atleta</th>
                        <th className="py-2.5 px-2 text-right">Linha</th>
                        <th className="py-2.5 px-2 text-right">Gol</th>
                        <th className="py-2.5 px-2 text-right">Babas</th>
                        <th className="py-2.5 px-2 text-right">Camp.</th>
                        <th className="py-2.5 pl-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40 text-xs">
                      {filteredArtilhariaCombinada.map((row, idx) => (
                        <tr
                          key={row.associado.id}
                          onClick={() => setDetailPlayerId(row.associado.id)}
                          className="hover:bg-slate-50 dark:hover:bg-[#071716]/70 cursor-pointer"
                        >
                          <td className="py-3 pr-2 font-mono font-bold text-slate-500 dark:text-slate-400">
                            {idx + 1}º
                          </td>
                          <td className="py-3 px-2 font-bold text-slate-900 dark:text-white">
                            <span>{row.associado.apelido || row.associado.nome}</span>
                            {row.associado.jogaLinhaEGol && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold">
                                Linha + Gol
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {row.golsLinha}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {row.golsGoleiro}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {row.golsBabas}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {row.golsCampeonato}
                          </td>
                          <td className="py-3 pl-2 text-right font-mono font-extrabold tabular-nums text-amber-600 dark:text-amber-300">
                            {row.totalGols}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <>
          <div className="space-y-2.5">
            <span className="inline-block px-2.5 py-1 rounded-lg bg-[#A3E635]/15 border border-[#A3E635]/40 text-[11px] font-extrabold uppercase tracking-wider text-[#3F6212] dark:text-[#A3E635]">
              Artilharia — Jogadores de Linha ({filteredArtilhariaLinha.length})
            </span>

            {filteredArtilhariaLinha.length === 0 ? (
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                Nenhum gol de jogador de linha contabilizado em {selectedYear} para este filtro.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-emerald-900/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-2">#</th>
                      <th className="py-2.5 px-2">Atleta</th>
                      <th className="py-2.5 px-2 text-right">Babas</th>
                      <th className="py-2.5 px-2 text-right">Quad.</th>
                      <th className="py-2.5 px-2 text-right">Camp.</th>
                      {hasPlanilhaGolsLinha && (
                        <th className="py-2.5 px-2 text-right">Planilha</th>
                      )}
                      <th className="py-2.5 px-2 text-right">Média/ev.</th>
                      <th className="py-2.5 pl-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40 text-xs">
                    {filteredArtilhariaLinha.map((row, idx) => (
                      <tr
                        key={row.associado.id}
                        onClick={() => setDetailPlayerId(row.associado.id)}
                        className="hover:bg-slate-50 dark:hover:bg-[#071716]/70 cursor-pointer"
                      >
                        <td className="py-3 pr-2 font-mono font-bold text-slate-500 dark:text-slate-400">
                          {idx + 1}º
                        </td>
                        <td className="py-3 px-2 font-bold text-slate-900 dark:text-white">
                          <span>{row.associado.apelido || row.associado.nome}</span>
                          {row.associado.jogaLinhaEGol && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold">
                              Linha + Gol
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.golsBabas}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.golsQuadrangulares}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.golsCampeonato}
                        </td>
                        {hasPlanilhaGolsLinha && (
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {row.golsPlanilha || 0}
                          </td>
                        )}
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.mediaPorEvento.toFixed(2)}
                        </td>
                        <td className="py-3 pl-2 text-right font-mono font-extrabold tabular-nums text-amber-600 dark:text-amber-300">
                          {row.totalGols}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Quadro separado de Goleiros na mesma tela */}
          <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/40 text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Quadro Separado · Goleiros ({filteredArtilhariaGoleiros.length})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Gols, jogos e gols sofridos dos goleiros sem misturar com a linha
              </span>
            </div>

            {filteredArtilhariaGoleiros.length === 0 ? (
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-5">
                Nenhum dado de goleiro registrado em {selectedYear} para este filtro.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-emerald-900/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-2">#</th>
                      <th className="py-2.5 px-2">Goleiro</th>
                      <th className="py-2.5 px-2 text-right">Jogos</th>
                      <th className="py-2.5 px-2 text-right">Gols Sofr.</th>
                      <th className="py-2.5 px-2 text-right">Babas</th>
                      <th className="py-2.5 px-2 text-right">Camp.</th>
                      <th className="py-2.5 pl-2 text-right">Gols</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40 text-xs">
                    {filteredArtilhariaGoleiros.map((row, idx) => (
                      <tr
                        key={row.associado.id}
                        onClick={() => setDetailPlayerId(row.associado.id)}
                        className="hover:bg-amber-500/5 cursor-pointer"
                      >
                        <td className="py-3 pr-2 font-mono font-bold text-slate-500 dark:text-slate-400">
                          {idx + 1}º
                        </td>
                        <td className="py-3 px-2 font-bold text-slate-900 dark:text-white">
                          {row.associado.apelido || row.associado.nome}{' '}
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-300">
                            (GOL)
                          </span>
                          {row.associado.jogaLinhaEGol && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold">
                              Linha + Gol
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.eventosDisputados}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.golsSofridos || 0}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.golsBabas}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.golsCampeonato}
                        </td>
                        <td className="py-3 pl-2 text-right font-mono font-extrabold tabular-nums text-amber-600 dark:text-amber-300">
                          {row.totalGols}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
            </>
          )}
        </div>
      )}

      {/* VIEW 2B: IMPORTAR PLANILHA POR IMAGEM (UPLOAD / CTRL+V) */}
      {effectiveView === 'imagem' && canUseImageImport && onSavePlanilhaRegistros && (
        <CapasImagemImportPanel
          selectedYear={selectedYear}
          onChangeYear={setSelectedYear}
          availableYears={availableYears}
          associados={associados}
          planilhaRegistros={planilhaRegistros}
          onSavePlanilhaRegistros={onSavePlanilhaRegistros}
          onAssignApelidoAssociado={onAssignApelidoAssociado}
          onCreateAssociadoWithInvite={onCreateAssociadoWithInvite}
        />
      )}

      {/* VIEW 3: EVENTOS (SOMENTE YURI) */}
      {effectiveView === 'eventos' && isYuri && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Somente você (Presidente) pode alterar esta seção.</span>
          </div>

          {yearEvents.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhum evento registrado para {selectedYear}. Use &quot;Novo evento&quot; ou &quot;Sortear times&quot;.
            </div>
          ) : (
            <div className="space-y-3">
              {yearEvents.map((ev) => {
                const campTeam = ev.times.find((t) => t.id === ev.campeaoTimeId);
                const viceTeam = ev.viceTimeId
                  ? ev.times.find((t) => t.id === ev.viceTimeId)
                  : undefined;
                const totalGolsEv =
                  (ev.gols || []).reduce((acc, g) => acc + g.quantidade, 0) +
                  (ev.golsAvulsos || []).reduce((acc, g) => acc + g.quantidade, 0);
                const campTotalPlayers =
                  (campTeam?.jogadorIds.length || 0) + (campTeam?.avulsos?.length || 0);
                const totalAvulsosEv = ev.times.reduce(
                  (acc, t) => acc + (t.avulsos?.length || 0),
                  0
                );

                return (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-slate-200 dark:border-emerald-900/50 bg-slate-50 dark:bg-[#071716]/70 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-extrabold uppercase">
                          {tipoLabel(ev.tipo)}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDataBR(ev.data)}
                        </span>
                        {typeof ev.pontosCustomCampeao === 'number' && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                            +{ev.pontosCustomCampeao} pt(s) campeão
                          </span>
                        )}
                        {totalAvulsosEv > 0 && (
                          <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                            {totalAvulsosEv} avulso(s)
                          </span>
                        )}
                        {ev.tipo !== 'campeonato' && totalGolsEv > 0 && (
                          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300">
                            · {totalGolsEv} gol(s)
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {ev.titulo}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Campeão: <strong>{campTeam?.nome || '—'}</strong> ({campTotalPlayers} jogadores)
                        {viceTeam ? ` · Vice: ${viceTeam.nome} (${viceTeam.jogadorIds.length})` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onOpenBabaRapido && ev.tipo !== 'campeonato' && (
                        <button
                          type="button"
                          onClick={() => onOpenBabaRapido(ev)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635]/20 border border-[#A3E635]/50 text-xs font-extrabold text-[#3F6212] dark:text-[#A3E635] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>Editar 4 Times</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditEventEditor(ev)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      {deleteConfirmId === ev.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteEvento(ev.id)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-extrabold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(null)}
                            className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(ev.id)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Excluir</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: CONFIGURAR PONTOS (SOMENTE YURI) */}
      {effectiveView === 'config' && isYuri && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Somente você (Presidente) pode alterar esta seção.</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Baba (time campeão)
              </span>
              <input
                type="number"
                min={0}
                value={cfgDraft.baba}
                onChange={(e) =>
                  setCfgDraft((p) => ({ ...p, baba: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono font-bold text-slate-900 dark:text-white"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Quadrangular (campeão)
              </span>
              <input
                type="number"
                min={0}
                value={cfgDraft.quadrangularCampeao}
                onChange={(e) =>
                  setCfgDraft((p) => ({
                    ...p,
                    quadrangularCampeao: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono font-bold text-slate-900 dark:text-white"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Campeonato (campeão)
              </span>
              <input
                type="number"
                min={0}
                value={cfgDraft.campeonatoCampeao}
                onChange={(e) =>
                  setCfgDraft((p) => ({
                    ...p,
                    campeonatoCampeao: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono font-bold text-slate-900 dark:text-white"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Campeonato (vice-campeão)
              </span>
              <input
                type="number"
                min={0}
                value={cfgDraft.campeonatoVice}
                onChange={(e) =>
                  setCfgDraft((p) => ({
                    ...p,
                    campeonatoVice: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono font-bold text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSaveConfig}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold cursor-pointer"
            >
              Salvar pontuação
            </button>
            {cfgSavedMsg && (
              <span className="text-xs font-extrabold text-emerald-600 dark:text-[#A3E635]">
                {cfgSavedMsg}
              </span>
            )}
          </div>
        </div>
      )}

      {/* MODAL DETALHE DO ATLETA (CAPAS + GOLS NO ANO) */}
      {detailPlayer && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Resumo Anual · {selectedYear}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    {detailPlayer.apelido || detailPlayer.nome}
                  </h3>
                  {detailPlayer.jogaLinhaEGol && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/45 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold">
                      Linha + Gol
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailPlayerId(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 p-3.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                  Capas no ano{' '}
                  {detailPlayer.jogaLinhaEGol
                    ? '(Linha + Gol)'
                    : isAtletaGoleiro(detailPlayer)
                    ? '(Goleiro)'
                    : ''}
                </p>
                <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                  {detailCapasRow?.totalCapas ?? 0}
                </p>
                {detailPlayer.jogaLinhaEGol && (
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mt-1">
                    Linha: {detailCapasLinhaRow?.totalCapas ?? 0} · Goleiro:{' '}
                    {detailCapasGkRow?.totalCapas ?? 0} · Total: {detailCapasRow?.totalCapas ?? 0}
                  </p>
                )}
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  Babas: {detailCapasRow?.babas ?? 0} · Quad.: {detailCapasRow?.quadrangulares ?? 0} · Camp.: {detailCapasRow?.campeonatos ?? 0}
                  {(detailCapasRow?.planilhaCapas || 0) > 0 ? ` · Planilha: ${detailCapasRow?.planilhaCapas}` : ''}
                </p>
              </div>

              <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-3.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                  {detailPlayer.jogaLinhaEGol
                    ? 'Gols no ano (Linha + Gol)'
                    : isAtletaGoleiro(detailPlayer)
                    ? 'Desempenho & Gols'
                    : 'Gols no ano'}
                </p>
                <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                  {detailGolsRow?.totalGols ?? 0}
                </p>
                {detailPlayer.jogaLinhaEGol && (
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mt-1">
                    Linha: {detailGolsLinhaRow?.totalGols ?? 0} · Goleiro:{' '}
                    {detailGolsGkRow?.totalGols ?? 0} · Total: {detailGolsRow?.totalGols ?? 0}
                  </p>
                )}
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  Babas: {detailGolsRow?.golsBabas ?? 0} · Quad.: {detailGolsRow?.golsQuadrangulares ?? 0} · Camp.: {detailGolsRow?.golsCampeonato ?? 0}
                  {(detailGolsRow?.golsPlanilha || 0) > 0 ? ` · Planilha: ${detailGolsRow?.golsPlanilha}` : ''}
                  {atuaComoGoleiro(detailPlayer) && (detailCapasRow?.golsSofridos || detailGolsRow?.golsSofridos)
                    ? ` · Gols Sofridos: ${detailCapasRow?.golsSofridos || detailGolsRow?.golsSofridos || 0}`
                    : ''}
                </p>
              </div>
            </div>

            {(detailCapasRow?.papeisNaoInformados || 0) > 0 && (
              <div className="px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/40 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                {detailCapasRow?.papeisNaoInformados} evento(s) com papel não informado foram atribuídos à função principal ({isAtletaGoleiro(detailPlayer) ? 'Goleiro' : 'Linha'}). Edite o evento se quiser ajustar.
              </div>
            )}

            {(() => {
              const eventosDet = (detailCapasRow?.eventosDetalhe || []).filter(
                (d) => d.fonte !== 'planilha'
              );
              const planilhaDet = (detailCapasRow?.eventosDetalhe || []).filter(
                (d) => d.fonte === 'planilha'
              );
              const subtotalEventos =
                (detailCapasRow?.babas ?? 0) +
                (detailCapasRow?.quadrangulares ?? 0) +
                (detailCapasRow?.campeonatos ?? 0);
              const subtotalPlanilha = detailCapasRow?.planilhaCapas ?? 0;
              const temDuasFontes = subtotalEventos > 0 && subtotalPlanilha > 0;

              return (
                <div className="space-y-3">
                  <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2 text-xs font-mono font-bold">
                    <span className="text-slate-700 dark:text-slate-200">
                      Eventos: {subtotalEventos}
                    </span>
                    <span className="text-sky-600 dark:text-sky-300">
                      Planilha: {subtotalPlanilha}
                    </span>
                    <span className="text-[#65A30D] dark:text-[#A3E635]">
                      Total: {subtotalEventos} + {subtotalPlanilha} = {detailCapasRow?.totalCapas ?? 0}
                    </span>
                  </div>

                  {temDuasFontes && (
                    <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/45 text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                      <span>
                        Atenção: este atleta tem pontos vindos tanto de Eventos quanto da Planilha Anual em {selectedYear}. Confira se não há contagem dupla.
                      </span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Eventos ({subtotalEventos} pt{subtotalEventos === 1 ? '' : 's'})
                    </p>
                    {eventosDet.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nenhum evento pontuado registrado para este atleta em {selectedYear}.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {eventosDet.map((d, dIdx) => (
                          <div
                            key={`${d.eventoId}-${d.papel}-${d.categoriaContada || 'std'}-${dIdx}`}
                            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-bold text-slate-900 dark:text-white truncate">
                                  {d.titulo}
                                </p>
                                {detailPlayer.jogaLinhaEGol && d.categoriaContada && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                                      d.categoriaContada === 'goleiro'
                                        ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                                        : 'bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635]'
                                    }`}
                                  >
                                    como {d.categoriaContada === 'goleiro' ? 'Goleiro' : 'Linha'}
                                  </span>
                                )}
                                {d.papelNaoInformado && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#112E2B] text-slate-600 dark:text-slate-300 text-[9px] font-bold shrink-0">
                                    papel não informado
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDataBR(d.data)} · {tipoLabel(d.tipo)} ({d.papel === 'campeao' ? 'Campeão' : 'Vice'})
                              </p>
                            </div>
                            <span className="font-mono font-extrabold text-[#65A30D] dark:text-[#A3E635] shrink-0">
                              +{d.pontos}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-emerald-900/50">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-300">
                      Planilha Anual ({subtotalPlanilha} pt{subtotalPlanilha === 1 ? '' : 's'})
                    </p>
                    {planilhaDet.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nenhuma capa importada via Planilha Anual neste ano.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {planilhaDet.map((d, dIdx) => (
                          <div
                            key={`${d.eventoId}-${dIdx}`}
                            className="px-3 py-2 rounded-xl bg-sky-500/8 border border-sky-500/35 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate">
                                {d.titulo}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Planilha {selectedYear} · {d.categoriaContada === 'goleiro' ? 'Goleiro' : 'Linha'}
                              </p>
                            </div>
                            <span className="font-mono font-extrabold text-sky-600 dark:text-sky-300 shrink-0">
                              +{d.pontos}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO PARA ZERAR CAPAS DO ANO (DIREÇÃO) */}
      {canManageCapas && zerarModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0C2422] border border-red-500/60 rounded-2xl p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-red-500">
                  Ação protegida · Direção
                </p>
                <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  Zerar capas de {selectedYear}?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setZerarModalOpen(false)}
                className="min-h-[34px] min-w-[34px] rounded-xl bg-slate-100 dark:bg-[#071716] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 space-y-1 text-slate-800 dark:text-slate-200">
              <p>
                <strong>O que será zerado em {selectedYear}:</strong>
              </p>
              <p>• {auditoriaCapasAno.totalEventosAno} evento(s) de pontuação do ano</p>
              <p>• {auditoriaCapasAno.totalLinhasPlanilhaComCapas} linha(s) da Planilha Anual com capas &gt; 0 (somente o campo capas vira 0)</p>
              <p>• {auditoriaCapasAno.totalAtletasAfetados} atleta(s) afetado(s)</p>
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Um backup JSON será baixado automaticamente e salvo para permitir restaurar depois. <strong>Gols, jogos, gols sofridos, artilharia e outros anos NÃO serão alterados.</strong>
            </p>

            <div className="space-y-1.5">
              <label className="block font-bold text-slate-700 dark:text-slate-200">
                Digite <span className="font-mono text-red-500">ZERAR</span> para confirmar:
              </label>
              <input
                type="text"
                value={zerarConfirmText}
                onChange={(e) => setZerarConfirmText(e.target.value)}
                placeholder="ZERAR"
                className="w-full min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-emerald-900/70 bg-slate-50 dark:bg-[#071716] font-mono font-bold"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setZerarModalOpen(false)}
                className="min-h-[38px] px-4 rounded-xl bg-slate-100 dark:bg-[#071716] font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={zerarConfirmText.trim().toUpperCase() !== 'ZERAR'}
                onClick={handleConfirmZerarAno}
                className="min-h-[38px] px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-extrabold cursor-pointer"
              >
                Confirmar e baixar backup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDITOR DE EVENTO (YURI ONLY) */}
      {isYuri && editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  {editingEventId ? 'Editar Evento' : 'Novo Evento de Pontuação'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Somente você (Presidente) pode alterar esta seção.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-bold text-slate-700 dark:text-slate-200">Título</span>
                <input
                  type="text"
                  value={evTitulo}
                  onChange={(e) => setEvTitulo(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Data</span>
                <input
                  type="date"
                  value={evData}
                  onChange={(e) => setEvData(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Tipo</span>
                <select
                  value={evTipo}
                  onChange={(e) => setEvTipo(e.target.value as EventoPontuacao['tipo'])}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-bold"
                >
                  <option value="baba">Baba</option>
                  <option value="quadrangular">Quadrangular</option>
                  <option value="campeonato">Campeonato</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Time Campeão</span>
                <select
                  value={evCampeaoId}
                  onChange={(e) => setEvCampeaoId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-bold"
                >
                  {evTimes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome} ({t.jogadorIds.length})
                    </option>
                  ))}
                </select>
              </label>

              {evTipo === 'campeonato' && (
                <label className="space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Time Vice-campeão
                  </span>
                  <select
                    value={evViceId}
                    onChange={(e) => setEvViceId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white font-bold"
                  >
                    <option value="">Sem vice definido</option>
                    {evTimes
                      .filter((t) => t.id !== evCampeaoId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome} ({t.jogadorIds.length})
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>

            {duplicatePlayersInEditor.length > 0 && (
              <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Atenção: jogador(es) em mais de um time neste mesmo evento:{' '}
                  <strong>
                    {duplicatePlayersInEditor.map((a) => a.apelido || a.nome).join(', ')}
                  </strong>
                </span>
              </div>
            )}

            {/* Seleção de times e escalação */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Times participantes
                </p>
                <button
                  type="button"
                  onClick={handleAddTeamSlot}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  + Time
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {evTimes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTeamSlotId(t.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer border ${
                      activeTeamSlotId === t.id
                        ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                        : 'bg-slate-50 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                    }`}
                  >
                    {t.nome} ({t.jogadorIds.length})
                  </button>
                ))}
              </div>

              {/* Selecionar time oficial no Campeonato ou editar nome em Baba/Quadrangular */}
              {evTimes.find((t) => t.id === activeTeamSlotId) && (
                <div className="flex flex-wrap items-center gap-2">
                  {evTipo === 'campeonato' && championshipTimes.length > 0 ? (
                    <select
                      value={
                        championshipTimes.find(
                          (ct) =>
                            ct.id === activeTeamSlotId ||
                            normalizeRosterName(ct.nomeTime) ===
                              normalizeRosterName(
                                evTimes.find((t) => t.id === activeTeamSlotId)?.nome || ''
                              )
                        )?.id || ''
                      }
                      onChange={(e) => {
                        const chosen = championshipTimes.find((ct) => ct.id === e.target.value);
                        if (!chosen) return;
                        setCapasUnmatchedTeams([]);
                        setCapasAllowUnmatchedConfirm(false);
                        setEvTimes((prev) =>
                          prev.map((t) =>
                            t.id === activeTeamSlotId
                              ? { ...t, id: chosen.id, nome: chosen.nomeTime }
                              : t
                          )
                        );
                        if (evCampeaoId === activeTeamSlotId) setEvCampeaoId(chosen.id);
                        if (evViceId === activeTeamSlotId) setEvViceId(chosen.id);
                        setActiveTeamSlotId(chosen.id);
                      }}
                      className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                    >
                      <option value="">Selecionar time oficial do Campeonato...</option>
                      {championshipTimes.map((ct) => (
                        <option key={ct.id} value={ct.id}>
                          {ct.nomeTime} ({ct.id})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={evTimes.find((t) => t.id === activeTeamSlotId)?.nome || ''}
                      onChange={(e) =>
                        setEvTimes((prev) =>
                          prev.map((t) =>
                            t.id === activeTeamSlotId ? { ...t, nome: e.target.value } : t
                          )
                        )
                      }
                      placeholder="Nome do time"
                      className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                    />
                  )}
                  {evTimes.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = evTimes.filter((t) => t.id !== activeTeamSlotId);
                        setEvTimes(remaining);
                        setActiveTeamSlotId(remaining[0]?.id || '');
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-bold cursor-pointer"
                    >
                      Remover time
                    </button>
                  )}
                </div>
              )}

              <input
                type="text"
                value={playerPickSearch}
                onChange={(e) => setPlayerPickSearch(e.target.value)}
                placeholder="Filtrar atletas para colocar no time ativo..."
                className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />

              <div className="max-h-44 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1">
                {associados
                  .filter((a) => {
                    const q = playerPickSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      a.nome.toLowerCase().includes(q) ||
                      (a.apelido || '').toLowerCase().includes(q)
                    );
                  })
                  .map((a) => {
                    const activeTeam = evTimes.find((t) => t.id === activeTeamSlotId);
                    const inActive = Boolean(activeTeam?.jogadorIds.includes(a.id));
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => handleTogglePlayerInActiveTeam(a.id)}
                        className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-left text-xs font-bold flex items-center justify-between gap-1 cursor-pointer ${
                          inActive
                            ? 'bg-[#A3E635]/20 border-[#A3E635] text-slate-900 dark:text-white'
                            : 'bg-slate-50 dark:bg-[#071716] border-slate-200 dark:border-emerald-900/50 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className="truncate">{a.apelido || a.nome}</span>
                        {inActive && <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />}
                      </button>
                    );
                  })}
              </div>

              {(() => {
                const activeTeam = evTimes.find((t) => t.id === activeTeamSlotId);
                const dualInTeam = (activeTeam?.jogadorIds || [])
                  .map((pid) => associadoMap.get(pid))
                  .filter((a): a is Associado => Boolean(a && a.jogaLinhaEGol));
                if (!activeTeam || dualInTeam.length === 0) return null;
                return (
                  <div className="p-2.5 rounded-xl bg-amber-400/10 border border-amber-400/40 space-y-1.5 text-xs">
                    <p className="text-[11px] font-extrabold text-amber-800 dark:text-amber-200">
                      Função neste evento (atletas Linha + Gol no {activeTeam.nome}):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {dualInTeam.map((a) => {
                        const raw = activeTeam.posicoesPorJogador?.[a.id] || '';
                        const currentRole: 'linha' | 'goleiro' =
                          raw.toLowerCase().includes('gol')
                            ? 'goleiro'
                            : raw
                            ? 'linha'
                            : isAtletaGoleiro(a)
                            ? 'goleiro'
                            : 'linha';
                        return (
                          <div
                            key={a.id}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-amber-400/40"
                          >
                            <span className="font-bold text-slate-900 dark:text-white">
                              {a.apelido || a.nome}:
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSetPlayerEventRole(activeTeam.id, a.id, 'linha')}
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer ${
                                currentRole === 'linha'
                                  ? 'bg-[#A3E635] text-[#071716]'
                                  : 'bg-slate-100 dark:bg-[#071716] text-slate-500 dark:text-slate-300'
                              }`}
                            >
                              Linha
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetPlayerEventRole(activeTeam.id, a.id, 'goleiro')}
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer ${
                                currentRole === 'goleiro'
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-slate-100 dark:bg-[#071716] text-slate-500 dark:text-slate-300'
                              }`}
                            >
                              Goleiro
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Gols do evento (para Baba e Quadrangular — Campeonato lê da súmula) */}
            {evTipo !== 'campeonato' && editorAllRosterIds.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-emerald-900/50">
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                  Gols neste {tipoLabel(evTipo)} (Artilharia do ano)
                </p>
                <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {editorAllRosterIds.map((pid) => {
                    const p = associadoMap.get(pid);
                    if (!p) return null;
                    const qtd = evGols.find((g) => g.jogadorId === pid)?.quantidade || 0;
                    return (
                      <div
                        key={pid}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                          {p.apelido || p.nome}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAdjustGoal(pid, -1)}
                            className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-[#112E2B] font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <span className="w-6 text-center font-mono font-extrabold">
                            {qtd}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustGoal(pid, 1)}
                            className="w-7 h-7 rounded-lg bg-[#A3E635] text-[#071716] font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {capasUnmatchedTeams.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/50 text-xs space-y-2">
                <p className="font-extrabold text-amber-800 dark:text-amber-200">
                  Time(s) sem vínculo com os clubes oficiais do Campeonato: {capasUnmatchedTeams.join(', ')}. Nenhum time novo será criado no Campeonato.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCapasAllowUnmatchedConfirm(true);
                      setCapasUnmatchedTeams([]);
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                  >
                    Confirmar mesmo assim
                  </button>
                  <button
                    type="button"
                    onClick={() => setCapasUnmatchedTeams([])}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 font-semibold cursor-pointer"
                  >
                    Voltar e vincular
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEvent}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                {capasAllowUnmatchedConfirm ? 'Salvar evento confirmado' : 'Salvar evento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SORTEAR TIMES BALANCEADOS (YURI ONLY) */}
      {isYuri && drawModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  Sortear Times Balanceados
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Puxa os confirmados (&quot;Eu vou&quot;) do Calendário ou permite seleção manual por posição.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-bold text-slate-700 dark:text-slate-200">Título</span>
                <input
                  type="text"
                  value={drawTitle}
                  onChange={(e) => setDrawTitle(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Data</span>
                <input
                  type="date"
                  value={drawDateIso}
                  onChange={(e) => {
                    setDrawDateIso(e.target.value);
                    handleLoadConfirmedForDraw(e.target.value);
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Qtd. times</span>
                <select
                  value={drawNumTeams}
                  onChange={(e) => setDrawNumTeams(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-bold"
                >
                  {[2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} times
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-600 dark:text-slate-300">
                  <Users className="w-3.5 h-3.5 inline mr-1" />
                  {drawSelectedIds.length} selecionado(s)
                </span>
                <button
                  type="button"
                  onClick={() => handleLoadConfirmedForDraw(drawDateIso)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 font-bold cursor-pointer"
                >
                  Puxar confirmados da data
                </button>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={drawTipo}
                  onChange={(e) => setDrawTipo(e.target.value as 'baba' | 'quadrangular')}
                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-bold"
                >
                  <option value="baba">Baba</option>
                  <option value="quadrangular">Quadrangular</option>
                </select>
                <button
                  type="button"
                  disabled={drawSelectedIds.length < 2}
                  onClick={handleRunDraw}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] font-extrabold cursor-pointer disabled:opacity-45"
                >
                  Sortear agora
                </button>
              </div>
            </div>

            <div className="max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1">
              {associados.map((a) => {
                const checked = drawSelectedIds.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() =>
                      setDrawSelectedIds((prev) =>
                        prev.includes(a.id) ? prev.filter((id) => id !== a.id) : [...prev, a.id]
                      )
                    }
                    className={`px-2 py-1.5 rounded-lg border text-left text-[11px] font-bold truncate cursor-pointer ${
                      checked
                        ? 'bg-[#A3E635]/20 border-[#A3E635] text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-[#071716] border-slate-200 dark:border-emerald-900/50 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {a.apelido || a.nome}
                  </button>
                );
              })}
            </div>

            {drawResultTeams.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-emerald-900/50">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 dark:text-[#A3E635]">
                  Times sorteados (ajuste movendo se quiser antes de salvar)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {drawResultTeams.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 p-3 space-y-1.5"
                    >
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {t.nome} ({t.jogadorIds.length})
                      </p>
                      {t.jogadorIds.map((pid) => {
                        const p = associadoMap.get(pid);
                        if (!p) return null;
                        return (
                          <div
                            key={pid}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate text-slate-700 dark:text-slate-200">
                              {p.apelido || p.nome}{' '}
                              <span className="text-slate-400">({p.posicao})</span>
                            </span>
                            <select
                              value={t.id}
                              onChange={(e) => handleMovePlayerInDraw(pid, e.target.value)}
                              className="px-1.5 py-0.5 rounded bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[10px] font-bold"
                            >
                              {drawResultTeams.map((dest) => (
                                <option key={dest.id} value={dest.id}>
                                  {dest.nome}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleApplyDrawToEventEditor}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                  >
                    Continuar para definir campeão e salvar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL IMPORTAR DO HISTÓRICO (YURI ONLY) */}
      {isYuri && importModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Importar Campeonatos do Histórico
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Converte edições finalizadas de Campeões Históricos em eventos de Capa do ano.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {eligibleHistoricos.map((c) => {
                const selected = importSelectedIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setImportSelectedIds((prev) =>
                        prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                      )
                    }
                    className={`w-full p-3 rounded-xl border text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                      selected
                        ? 'bg-[#A3E635]/15 border-[#A3E635]'
                        : 'bg-slate-50 dark:bg-[#071716] border-slate-200 dark:border-emerald-900/50'
                    }`}
                  >
                    <div>
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        {c.rotuloEdicao} · {c.temaCampeonato}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Campeão: {c.nomeTimeCampeao} {c.ano ? `(${c.ano})` : ''}
                      </p>
                    </div>
                    {selected && <Check className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={importSelectedIds.length === 0}
                onClick={handleImportSelectedHistoricos}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer disabled:opacity-45"
              >
                Importar selecionados ({importSelectedIds.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
