import { ChangeEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Image as ImageIcon,
  Lock,
  MapPin,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  ShieldCheck,
  Tag,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import {
  Associado,
  Campeonato,
  CompetenciaMensal,
  ConfiguracoesAssociacao,
  FinanceiroConfig,
  FinanceiroFormaPagamento,
  FinanceiroMovimento,
  FinanceiroResumoPublico,
  NivelAcesso,
  Pagamento,
  ParticipacaoMensal,
  ProcessoDisciplinarAnual,
  StatusParticipacaoMensal,
} from '../types/club';
import {
  buildAutoEntradasEAreceber,
  buildPrestacaoContasWhatsApp,
  calcularFluxoCaixaExtrato,
  comprimirComprovanteBase64,
  exportFinanceiroCSV,
  ExtratoItem,
  formatBRL,
  formatDataBR,
  formatMesAnoLabel,
  gerarPrestacaoContasPNG,
  getTodayIsoLocal,
  imprimirPrestacaoContasPDF,
  isFutureDateIso,
} from '../utils/financeiroHelpers';

type FinanceiroSubTab = 'resumo' | 'areceber' | 'entradas' | 'saidas' | 'extrato';

interface FinanceiroTabProps {
  nivelAcesso: NivelAcesso;
  isYuri: boolean;
  isGestorFinanceiro: boolean;
  loggedAssociado: Associado | null;
  configuracoes: ConfiguracoesAssociacao;
  campeonatoAtual: Campeonato;
  associados: Associado[];
  pagamentos: Pagamento[];
  competencias: CompetenciaMensal[];
  participacoesMensais: ParticipacaoMensal[];
  financeiroConfig: FinanceiroConfig;
  financeiroMovimentos: FinanceiroMovimento[];
  financeiroResumoPublico?: FinanceiroResumoPublico;
  disciplinaProcessos?: ProcessoDisciplinarAnual[];
  onUpdateConfig: (patch: Partial<ConfiguracoesAssociacao>) => void;
  onUpdateCompetencia: (id: string, patch: Partial<CompetenciaMensal>) => void;
  onUpdateParticipacao: (
    competenciaId: string,
    associadoId: string,
    patch: Partial<ParticipacaoMensal>
  ) => void;
  onAddPagamento: (novo: Omit<Pagamento, 'id'>) => void;
  onUpdatePagamento: (id: string, patch: Partial<Pagamento>) => void;
  onUpdateFinanceiroConfig: (patch: Partial<FinanceiroConfig>) => void;
  onAddMovimento: (novo: Omit<FinanceiroMovimento, 'id' | 'criadoEm'>) => void;
  onPayMultaDisciplinar?: (procId: string, forma: FinanceiroFormaPagamento) => void;
  onResetFinanceiro?: () => Promise<{ ok: boolean; error?: string }>;
  onSelectAssociado: (associado: Associado) => void;
}

const STATUS_BADGE: Record<StatusParticipacaoMensal, { label: string; cls: string }> = {
  pago: {
    label: 'Pago',
    cls: 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]',
  },
  pendente: {
    label: 'Pendente',
    cls: 'bg-amber-400/20 text-amber-600 dark:text-amber-300',
  },
  participando: {
    label: 'Participando',
    cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  },
  desistiu_mes: {
    label: 'Desistiu do mês',
    cls: 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
  cancelado: {
    label: 'Cancelado',
    cls: 'bg-red-500/15 text-red-500',
  },
};

const CATEGORIAS_ENTRADA_AVULSA = [
  'Doação',
  'Patrocínio',
  'Venda de bebida/camisa',
  'Rifa / Ação entre amigos',
  'Taxa avulsa',
  'Outros',
];

export function FinanceiroTab({
  isYuri,
  isGestorFinanceiro,
  loggedAssociado,
  configuracoes,
  campeonatoAtual,
  associados,
  pagamentos,
  competencias,
  participacoesMensais,
  financeiroConfig,
  financeiroMovimentos,
  financeiroResumoPublico,
  disciplinaProcessos = [],
  onUpdateConfig,
  onUpdateCompetencia,
  onUpdateParticipacao,
  onAddPagamento,
  onUpdatePagamento,
  onUpdateFinanceiroConfig,
  onAddMovimento,
  onPayMultaDisciplinar,
  onResetFinanceiro,
  onSelectAssociado,
}: FinanceiroTabProps) {
  const [subTab, setSubTab] = useState<FinanceiroSubTab>('resumo');
  const [periodoFiltro, setPeriodoFiltro] = useState<string>('tudo');
  const [copiedPix, setCopiedPix] = useState(false);
  const [showResetBox, setShowResetBox] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingFin, setResettingFin] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Edição competência & PIX
  const compAtiva = competencias.find((c) => c.ativa) || competencias[0];
  const [editingComp, setEditingComp] = useState(false);
  const [valorDraft, setValorDraft] = useState(String(compAtiva?.valorMensal ?? 80));
  const [sabadosDraft, setSabadosDraft] = useState(String(compAtiva?.qtdSabados ?? 4));
  const [campoDraft, setCampoDraft] = useState(compAtiva?.campoLocal || 'Chácara Alegria');
  const [pixDraft, setPixDraft] = useState(configuracoes.chavePix);
  const [obsDraft, setObsDraft] = useState(compAtiva?.observacoes || '');

  // Saldo inicial (Presidente)
  const [editingSaldoInicial, setEditingSaldoInicial] = useState(false);
  const [saldoInicialDraft, setSaldoInicialDraft] = useState(
    String(financeiroConfig.saldoInicial ?? 0)
  );
  const [saldoInicialDataDraft, setSaldoInicialDataDraft] = useState(
    financeiroConfig.saldoInicialData || getTodayIsoLocal()
  );

  // Formulário Desistência
  const [avisoAssocId, setAvisoAssocId] = useState('');
  const [motivoDesistencia, setMotivoDesistencia] = useState('');
  const [avisoMsg, setAvisoMsg] = useState('');

  // Filtro A receber
  const [filtroStatus, setFiltroStatus] = useState<
    'todos' | 'deixou_de_pagar' | StatusParticipacaoMensal
  >('todos');
  const [showNovaCobranca, setShowNovaCobranca] = useState(false);
  const [cobAssocId, setCobAssocId] = useState('');
  const [cobTipo, setCobTipo] = useState<'inscricao_campeonato' | 'taxa_extra'>(
    'inscricao_campeonato'
  );
  const [cobReferencia, setCobReferencia] = useState(
    `Inscrição ${campeonatoAtual.rotuloEdicao}`
  );
  const [cobValor, setCobValor] = useState('120');
  const [cobVencimento, setCobVencimento] = useState(getTodayIsoLocal());

  // Modal Nova Entrada Avulsa
  const [showNovaEntrada, setShowNovaEntrada] = useState(false);
  const [entData, setEntData] = useState(getTodayIsoLocal());
  const [entValor, setEntValor] = useState('');
  const [entCategoria, setEntCategoria] = useState('Doação');
  const [entDescricao, setEntDescricao] = useState('');
  const [entForma, setEntForma] = useState<FinanceiroFormaPagamento>('Pix');
  const [entQuemPagou, setEntQuemPagou] = useState('');
  const [entVincularCamp, setEntVincularCamp] = useState(true);
  const [entErro, setEntErro] = useState('');

  // Modal Registrar Gasto (Saída)
  const [showNovoGasto, setShowNovoGasto] = useState(false);
  const [saiData, setSaiData] = useState(getTodayIsoLocal());
  const [saiValor, setSaiValor] = useState('');
  const [saiCategoria, setSaiCategoria] = useState(
    financeiroConfig.categoriasSaida[0] || 'Arbitragem'
  );
  const [saiDescricao, setSaiDescricao] = useState('');
  const [saiQuemPagou, setSaiQuemPagou] = useState(
    loggedAssociado?.apelido || loggedAssociado?.nome || 'Yuri Nogueira'
  );
  const [saiForma, setSaiForma] = useState<FinanceiroFormaPagamento>('Dinheiro');
  const [saiVincularCamp, setSaiVincularCamp] = useState(true);
  const [saiComprovante, setSaiComprovante] = useState<string | undefined>(undefined);
  const [saiErro, setSaiErro] = useState('');

  // Gerenciar Categorias de Saída
  const [showCategoriasEditor, setShowCategoriasEditor] = useState(false);
  const [novaCategoriaDraft, setNovaCategoriaDraft] = useState('');

  // Modal Estorno
  const [estornoTarget, setEstornoTarget] = useState<ExtratoItem | null>(null);
  const [estornoMotivo, setEstornoMotivo] = useState('');
  const [estornoErro, setEstornoErro] = useState('');

  // Filtros do Extrato
  const [extratoFiltroTipo, setExtratoFiltroTipo] = useState<
    'todos' | 'entrada' | 'saida' | 'estorno'
  >('todos');
  const [extratoFiltroCategoria, setExtratoFiltroCategoria] = useState('todas');

  // Visualizar comprovante
  const [comprovantePreview, setComprovantePreview] = useState<{
    descricao: string;
    url: string;
  } | null>(null);

  // Prestação de contas
  const [showPrestacaoModal, setShowPrestacaoModal] = useState(false);
  const [copiedWhats, setCopiedWhats] = useState(false);
  const [pngFeedback, setPngFeedback] = useState('');

  const effectiveSubTab: FinanceiroSubTab =
    !isGestorFinanceiro && subTab === 'areceber' ? 'resumo' : subTab;

  const associadosOficiais = useMemo(
    () =>
      associados
        .filter((a) => a.ehAssociadoOficial)
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [associados]
  );

  const { autoEntradas, aReceber, resumoPublico } = useMemo(
    () =>
      buildAutoEntradasEAreceber({
        pagamentos,
        participacoesMensais,
        competencias,
        associados,
        campeonatoAtual,
        disciplinaProcessos,
      }),
    [pagamentos, participacoesMensais, competencias, associados, campeonatoAtual, disciplinaProcessos]
  );

  // Quando Associado comum acessa e o documento privado não está carregado localmente,
  // usa o resumo público anonimizado vindo do Firestore para manter o CAIXA ATUAL exato.
  const usarResumoAnonimizado =
    !isGestorFinanceiro && Boolean(financeiroResumoPublico);

  const fluxo = useMemo(
    () =>
      calcularFluxoCaixaExtrato({
        financeiroConfig,
        financeiroMovimentos,
        autoEntradas: usarResumoAnonimizado ? [] : autoEntradas,
        resumoPublico: usarResumoAnonimizado ? financeiroResumoPublico : resumoPublico,
        canSeePersonalNames: isGestorFinanceiro,
      }),
    [
      financeiroConfig,
      financeiroMovimentos,
      autoEntradas,
      usarResumoAnonimizado,
      financeiroResumoPublico,
      resumoPublico,
      isGestorFinanceiro,
    ]
  );

  const mesesDisponiveis = useMemo(() => {
    const set = new Set<string>();
    set.add(getTodayIsoLocal().slice(0, 7));
    fluxo.extratoOrdenado.forEach((item) => {
      if (/^\d{4}-\d{2}/.test(item.data)) {
        set.add(item.data.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [fluxo.extratoOrdenado]);

  const matchPeriodo = (item: Pick<ExtratoItem, 'data' | 'campeonatoId'>) => {
    if (periodoFiltro === 'tudo') return true;
    if (periodoFiltro === `camp:${campeonatoAtual.id}`) {
      return item.campeonatoId === campeonatoAtual.id;
    }
    if (periodoFiltro.startsWith('mes:')) {
      const targetMes = periodoFiltro.slice(4);
      return item.data.startsWith(targetMes);
    }
    return true;
  };

  const extratoNoPeriodo = useMemo(
    () => fluxo.extratoOrdenado.filter(matchPeriodo),
    [fluxo.extratoOrdenado, periodoFiltro, campeonatoAtual.id]
  );

  const kpisPeriodo = useMemo(() => {
    let totalRecebido = 0;
    let totalGasto = 0;
    const gastosCatMap = new Map<string, number>();

    for (const item of extratoNoPeriodo) {
      if (item.efeitoCaixa > 0) {
        totalRecebido += item.efeitoCaixa;
      } else if (item.efeitoCaixa < 0) {
        const abs = Math.abs(item.efeitoCaixa);
        totalGasto += abs;
        gastosCatMap.set(item.categoria, (gastosCatMap.get(item.categoria) || 0) + abs);
      }
    }

    // Estornos de saída reduzem o gasto da categoria correspondente
    for (const item of extratoNoPeriodo) {
      if (item.tipo === 'estorno' && item.estornoTipoOriginal === 'saida') {
        const prev = gastosCatMap.get(item.categoria) || 0;
        const next = Math.max(0, prev - item.valor);
        if (next === 0) gastosCatMap.delete(item.categoria);
        else gastosCatMap.set(item.categoria, next);
      }
    }

    const gastosPorCategoria = Array.from(gastosCatMap.entries())
      .map(([categoria, total]) => ({ categoria, total }))
      .sort((a, b) => b.total - a.total);

    return {
      totalRecebido,
      totalGasto,
      saldoPeriodo: totalRecebido - totalGasto,
      gastosPorCategoria,
    };
  }, [extratoNoPeriodo]);

  const mensalChartData = useMemo(() => {
    const map = new Map<string, { mes: string; entradas: number; saidas: number }>();
    for (const item of fluxo.extratoOrdenado) {
      const mes = item.data.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(mes)) continue;
      const cur = map.get(mes) || { mes, entradas: 0, saidas: 0 };
      if (item.efeitoCaixa > 0) cur.entradas += item.efeitoCaixa;
      else if (item.efeitoCaixa < 0) cur.saidas += Math.abs(item.efeitoCaixa);
      map.set(mes, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .slice(-6);
  }, [fluxo.extratoOrdenado]);

  const maxChartVal = useMemo(() => {
    let max = 100;
    mensalChartData.forEach((d) => {
      if (d.entradas > max) max = d.entradas;
      if (d.saidas > max) max = d.saidas;
    });
    return max;
  }, [mensalChartData]);

  // Controle mensalidades A receber
  const partMap = useMemo(() => {
    const map = new Map<string, ParticipacaoMensal>();
    if (!compAtiva) return map;
    participacoesMensais
      .filter((p) => p.competenciaId === compAtiva.id)
      .forEach((p) => map.set(p.associadoId, p));
    return map;
  }, [participacoesMensais, compAtiva]);

  const inadimplentes = useMemo(
    () =>
      associadosOficiais.filter((a) => {
        const st = partMap.get(a.id)?.status ?? 'pendente';
        return st === 'pendente' || st === 'participando';
      }),
    [associadosOficiais, partMap]
  );

  const listaMensalidadeFiltrada = useMemo(
    () =>
      associadosOficiais.filter((a) => {
        if (filtroStatus === 'todos') return true;
        const st = partMap.get(a.id)?.status ?? 'pendente';
        if (filtroStatus === 'deixou_de_pagar') {
          return st === 'pendente' || st === 'participando';
        }
        return st === filtroStatus;
      }),
    [associadosOficiais, partMap, filtroStatus]
  );

  const pagamentosExtrasPendentes = useMemo(
    () =>
      pagamentos.filter(
        (p) =>
          p.tipo !== 'mensalidade' &&
          (p.status === 'pendente' || p.status === 'atrasado')
      ),
    [pagamentos]
  );

  const multasAReceber = useMemo(
    () => aReceber.filter((item) => item.sourceType === 'multa'),
    [aReceber]
  );

  const entradasList = useMemo(
    () =>
      extratoNoPeriodo.filter(
        (item) => item.tipo === 'entrada'
      ),
    [extratoNoPeriodo]
  );

  const saidasList = useMemo(
    () =>
      extratoNoPeriodo.filter(
        (item) => item.tipo === 'saida'
      ),
    [extratoNoPeriodo]
  );

  const categoriasExtrato = useMemo(() => {
    const set = new Set<string>();
    fluxo.extratoOrdenado.forEach((i) => set.add(i.categoria));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [fluxo.extratoOrdenado]);

  const extratoFiltrado = useMemo(
    () =>
      extratoNoPeriodo.filter((item) => {
        if (extratoFiltroTipo !== 'todos' && item.tipo !== extratoFiltroTipo) return false;
        if (
          extratoFiltroCategoria !== 'todas' &&
          item.categoria !== extratoFiltroCategoria
        ) {
          return false;
        }
        return true;
      }),
    [extratoNoPeriodo, extratoFiltroTipo, extratoFiltroCategoria]
  );

  const totalAReceberPublico = usarResumoAnonimizado
    ? financeiroResumoPublico?.totalAReceber ?? 0
    : aReceber.reduce((acc, r) => acc + r.valor, 0);
  const qtdAReceberPublico = usarResumoAnonimizado
    ? financeiroResumoPublico?.qtdAReceber ?? 0
    : aReceber.length;

  const periodoLabel =
    periodoFiltro === 'tudo'
      ? 'Todo o histórico'
      : periodoFiltro.startsWith('mes:')
      ? formatMesAnoLabel(periodoFiltro.slice(4))
      : campeonatoAtual.rotuloEdicao;

  const prestacaoPayload = useMemo(
    () => ({
      periodoLabel,
      presidente: configuracoes.presidente,
      caixaAtual: fluxo.caixaAtual,
      saldoInicial: financeiroConfig.saldoInicial || 0,
      totalEntradas: kpisPeriodo.totalRecebido,
      totalSaidas: kpisPeriodo.totalGasto,
      saldoPeriodo: kpisPeriodo.saldoPeriodo,
      totalAReceber: totalAReceberPublico,
      gastosPorCategoria: kpisPeriodo.gastosPorCategoria,
      ultimosLancamentos: extratoNoPeriodo.slice(0, 12).map((item) => ({
        data: item.data,
        tipoLabel:
          item.tipo === 'entrada'
            ? 'Entrada'
            : item.tipo === 'saida'
            ? 'Saída'
            : 'Estorno',
        descricao: item.descricao,
        valor: item.efeitoCaixa,
      })),
    }),
    [
      periodoLabel,
      configuracoes.presidente,
      fluxo.caixaAtual,
      financeiroConfig.saldoInicial,
      kpisPeriodo,
      totalAReceberPublico,
      extratoNoPeriodo,
    ]
  );

  const handleCopyPix = async () => {
    try {
      await navigator.clipboard.writeText(configuracoes.chavePix);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2000);
    } catch {
      setCopiedPix(false);
    }
  };

  const handleRegistrarDesistencia = (e: React.FormEvent) => {
    e.preventDefault();
    if (!compAtiva || !avisoAssocId) return;
    onUpdateParticipacao(compAtiva.id, avisoAssocId, {
      status: 'desistiu_mes',
      motivoDesistencia: motivoDesistencia.trim() || 'Pausa informada pelo associado',
      dataAviso: getTodayIsoLocal(),
    });
    setAvisoMsg(
      'Desistência do mês registrada! Você não entrará na cobrança desta competência.'
    );
    setMotivoDesistencia('');
    setTimeout(() => setAvisoMsg(''), 4000);
  };

  const handleSaveNovaEntrada = (e: React.FormEvent) => {
    e.preventDefault();
    setEntErro('');
    const valorNum = Number(entValor.replace(',', '.'));
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      setEntErro('Informe um valor válido maior que zero.');
      return;
    }
    if (!entData || isFutureDateIso(entData)) {
      setEntErro('A data da entrada não pode ser futura (registre apenas o que já entrou no caixa).');
      return;
    }
    if (!entDescricao.trim()) {
      setEntErro('Descreva a origem desta entrada.');
      return;
    }
    onAddMovimento({
      tipo: 'entrada',
      valor: Number(valorNum.toFixed(2)),
      data: entData,
      categoria: entCategoria,
      descricao: entDescricao.trim(),
      formaPagamento: entForma,
      ...(entQuemPagou.trim() ? { quemPagou: entQuemPagou.trim() } : {}),
      ...(entVincularCamp
        ? {
            campeonatoId: campeonatoAtual.id,
            campeonatoRotulo: campeonatoAtual.rotuloEdicao,
          }
        : {}),
      criadoPorId: loggedAssociado?.id,
      criadoPorNome:
        loggedAssociado?.apelido || loggedAssociado?.nome || configuracoes.presidente,
    });
    setEntValor('');
    setEntDescricao('');
    setEntQuemPagou('');
    setShowNovaEntrada(false);
  };

  const handleComprovanteUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await comprimirComprovanteBase64(file);
      setSaiComprovante(dataUrl);
      setSaiErro('');
    } catch {
      setSaiErro('Não foi possível processar a foto do comprovante.');
    }
  };

  const handleSaveNovoGasto = (e: React.FormEvent) => {
    e.preventDefault();
    setSaiErro('');
    const valorNum = Number(saiValor.replace(',', '.'));
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      setSaiErro('Informe um valor pago válido maior que zero.');
      return;
    }
    if (!saiData || isFutureDateIso(saiData)) {
      setSaiErro('Só é permitido registrar gastos já pagos (data igual ou anterior a hoje).');
      return;
    }
    if (!saiDescricao.trim()) {
      setSaiErro('Informe a descrição do gasto.');
      return;
    }
    onAddMovimento({
      tipo: 'saida',
      valor: Number(valorNum.toFixed(2)),
      data: saiData,
      categoria: saiCategoria || 'Outros',
      descricao: saiDescricao.trim(),
      formaPagamento: saiForma,
      ...(saiQuemPagou.trim() ? { quemPagou: saiQuemPagou.trim() } : {}),
      ...(saiVincularCamp
        ? {
            campeonatoId: campeonatoAtual.id,
            campeonatoRotulo: campeonatoAtual.rotuloEdicao,
          }
        : {}),
      ...(saiComprovante ? { comprovanteDataUrl: saiComprovante } : {}),
      criadoPorId: loggedAssociado?.id,
      criadoPorNome:
        loggedAssociado?.apelido || loggedAssociado?.nome || configuracoes.presidente,
    });
    setSaiValor('');
    setSaiDescricao('');
    setSaiComprovante(undefined);
    setShowNovoGasto(false);
  };

  const handleConfirmEstorno = (e: React.FormEvent) => {
    e.preventDefault();
    if (!estornoTarget) return;
    if (!estornoMotivo.trim()) {
      setEstornoErro('Informe o motivo do estorno/correção para manter a auditoria.');
      return;
    }
    if (estornoTarget.tipo !== 'entrada' && estornoTarget.tipo !== 'saida') return;
    onAddMovimento({
      tipo: 'estorno',
      estornoTipoOriginal: estornoTarget.tipo,
      valor: estornoTarget.valor,
      data: getTodayIsoLocal(),
      categoria: estornoTarget.categoria,
      descricao: `Estorno: ${estornoTarget.descricao}`,
      formaPagamento: estornoTarget.formaPagamento,
      ...(estornoTarget.campeonatoId
        ? {
            campeonatoId: estornoTarget.campeonatoId,
            campeonatoRotulo: estornoTarget.campeonatoRotulo,
          }
        : {}),
      estornoDe: estornoTarget.id,
      motivoEstorno: estornoMotivo.trim(),
      criadoPorId: loggedAssociado?.id,
      criadoPorNome:
        loggedAssociado?.apelido || loggedAssociado?.nome || configuracoes.presidente,
    });
    setEstornoTarget(null);
    setEstornoMotivo('');
    setEstornoErro('');
  };

  const handleAddCobrancaAReceber = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(cobValor.replace(',', '.'));
    if (!cobAssocId || !cobReferencia.trim() || !Number.isFinite(val) || val <= 0) return;
    onAddPagamento({
      associadoId: cobAssocId,
      campeonatoId: cobTipo === 'inscricao_campeonato' ? campeonatoAtual.id : undefined,
      tipo: cobTipo,
      referencia: cobReferencia.trim(),
      valor: Number(val.toFixed(2)),
      status: 'pendente',
      dataVencimento: cobVencimento || getTodayIsoLocal(),
      dataPagamento: null,
      formaPagamento: 'Pix',
    });
    setShowNovaCobranca(false);
    setCobAssocId('');
  };

  const subTabs: Array<{ id: FinanceiroSubTab; label: string }> = [
    { id: 'resumo', label: 'Resumo' },
    ...(isGestorFinanceiro ? [{ id: 'areceber' as const, label: 'A receber' }] : []),
    { id: 'entradas', label: 'Entradas' },
    { id: 'saidas', label: 'Saídas' },
    { id: 'extrato', label: 'Extrato' },
  ];

  // ================= VISÃO RESTRITA DO ASSOCIADO =================
  if (!isGestorFinanceiro) {
    const meusPagamentosTodos = loggedAssociado
      ? pagamentos.filter((p) => p.associadoId === loggedAssociado.id)
      : [];
    const meusPendentes = meusPagamentosTodos.filter(
      (p) => p.status === 'pendente' || p.status === 'atrasado'
    );
    const meusPagos = meusPagamentosTodos.filter((p) => p.status === 'pago');

    const minhasParticipacoes = loggedAssociado
      ? participacoesMensais.filter((p) => p.associadoId === loggedAssociado.id)
      : [];
    const minhaPartAtiva = compAtiva
      ? minhasParticipacoes.find((p) => p.competenciaId === compAtiva.id)
      : undefined;
    const mensalidadeAtivaEmAberto = Boolean(
      loggedAssociado &&
        compAtiva &&
        (!minhaPartAtiva ||
          minhaPartAtiva.status === 'pendente' ||
          minhaPartAtiva.status === 'participando')
    );

    const mensalidadesPagasPart = minhasParticipacoes.filter((p) => p.status === 'pago');

    const minhasMultasComissao = loggedAssociado
      ? disciplinaProcessos.filter((proc) => {
          if (proc.associadoId !== loggedAssociado.id) return false;
          if (!proc.geraMulta || (proc.valorMulta || 0) <= 0 || proc.statusMulta === 'isento') {
            return false;
          }
          const linkedPagId = proc.pagamentoMultaId || `pag-multa-${proc.id}`;
          return !meusPagamentosTodos.some((p) => p.id === linkedPagId);
        })
      : [];
    const minhasMultasPendentes = minhasMultasComissao.filter(
      (proc) => proc.statusMulta === 'pendente'
    );
    const minhasMultasPagas = minhasMultasComissao.filter(
      (proc) => proc.statusMulta === 'pago'
    );

    const showTranspCaixa = Boolean(financeiroResumoPublico?.mostrarCaixaEGastos);
    const showTranspReceb = Boolean(financeiroResumoPublico?.mostrarRecebimentos);
    const showTranspNomes = Boolean(financeiroResumoPublico?.mostrarNomes);
    const temTransparenciaAtiva = Boolean(
      financeiroResumoPublico && (showTranspCaixa || showTranspReceb)
    );

    return (
      <div className="space-y-5">
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Meus pagamentos</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Acompanhe apenas suas cobranças, pagamentos confirmados e a chave PIX do clube.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#A3E635]/10 border border-[#A3E635]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                {configuracoes.tipoChavePix}
              </p>
              <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {configuracoes.chavePix}
              </p>
              {compAtiva && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  Mensalidade {compAtiva.mesAno}:{' '}
                  <strong>{formatBRL(compAtiva.valorMensal)}</strong> ({compAtiva.qtdSabados} sáb. ·{' '}
                  {compAtiva.campoLocal})
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleCopyPix}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copiedPix ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedPix ? 'PIX Copiado!' : 'Copiar Chave PIX'}</span>
            </button>
          </div>
        </div>

        {!loggedAssociado ? (
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
            <Lock className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                Extrato individual protegido por privacidade
              </p>
              <p>
                Você entrou pelo acesso rápido geral de Associado. Para preservar a privacidade dos atletas, valores devidos e comprovantes individuais de outros associados não ficam expostos aqui. Em caso de dúvida sobre suas mensalidades, fale com a Presidência ou copie a chave PIX acima.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Minhas cobranças pendentes / atrasadas */}
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Minhas cobranças em aberto
                </h2>
                {!mensalidadeAtivaEmAberto && meusPendentes.length === 0 && minhasMultasPendentes.length === 0 ? (
                  <p className="text-xs text-emerald-700 dark:text-[#A3E635] py-4">
                    Nenhuma cobrança pendente no momento.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                    {mensalidadeAtivaEmAberto && compAtiva && (
                      <div className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            Mensalidade {compAtiva.mesAno}
                          </p>
                          <p className="text-[11px] text-amber-600 dark:text-amber-300">
                            Competência em aberto ({compAtiva.campoLocal})
                          </p>
                        </div>
                        <span className="font-display text-sm font-extrabold text-amber-600 dark:text-amber-300 tabular-nums">
                          {formatBRL(compAtiva.valorMensal)}
                        </span>
                      </div>
                    )}
                    {meusPendentes.map((pag) => (
                      <div
                        key={pag.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {pag.referencia}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Vencimento: {formatDataBR(pag.dataVencimento)} ·{' '}
                            <span className="font-semibold text-amber-600 dark:text-amber-300">
                              {pag.status === 'atrasado' ? 'Atrasado' : 'Pendente'}
                            </span>
                          </p>
                        </div>
                        <span className="font-display text-sm font-extrabold text-amber-600 dark:text-amber-300 tabular-nums">
                          {formatBRL(pag.valor)}
                        </span>
                      </div>
                    ))}
                    {minhasMultasPendentes.map((proc) => (
                      <div
                        key={proc.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            Multa disciplinar ({proc.origem === 'baba' ? 'Baba' : 'Campeonato'})
                          </p>
                          <p className="text-[11px] text-amber-600 dark:text-amber-300">
                            {formatDataBR(proc.dataIso)} · Decisão da Comissão
                          </p>
                        </div>
                        <span className="font-display text-sm font-extrabold text-amber-600 dark:text-amber-300 tabular-nums">
                          {formatBRL(proc.valorMulta || 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Meus pagamentos realizados */}
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Meus pagamentos realizados
                </h2>
                {meusPagos.length === 0 && mensalidadesPagasPart.length === 0 && minhasMultasPagas.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    Nenhum pagamento registrado ainda no seu histórico.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                    {mensalidadesPagasPart.map((part) => {
                      const comp = competencias.find((c) => c.id === part.competenciaId);
                      return (
                        <div
                          key={part.id}
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-900 dark:text-white">
                              Mensalidade {comp?.mesAno || part.competenciaId}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Pago {part.dataPagamento ? `em ${formatDataBR(part.dataPagamento)}` : ''}
                            </p>
                          </div>
                          <span className="font-display text-sm font-extrabold text-emerald-600 dark:text-[#A3E635] tabular-nums">
                            {formatBRL(comp?.valorMensal ?? 0)}
                          </span>
                        </div>
                      );
                    })}
                    {meusPagos.map((pag) => (
                      <div
                        key={pag.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {pag.referencia}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Pago {pag.dataPagamento ? `em ${formatDataBR(pag.dataPagamento)}` : ''}
                          </p>
                        </div>
                        <span className="font-display text-sm font-extrabold text-emerald-600 dark:text-[#A3E635] tabular-nums">
                          {formatBRL(pag.valor)}
                        </span>
                      </div>
                    ))}
                    {minhasMultasPagas.map((proc) => (
                      <div
                        key={proc.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            Multa disciplinar ({formatDataBR(proc.dataIso)})
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Pago{' '}
                            {proc.dataPagamentoMulta
                              ? `em ${formatDataBR(proc.dataPagamentoMulta)}`
                              : ''}
                          </p>
                        </div>
                        <span className="font-display text-sm font-extrabold text-emerald-600 dark:text-[#A3E635] tabular-nums">
                          {formatBRL(proc.valorMulta || 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {compAtiva && minhaPartAtiva?.status !== 'desistiu_mes' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onUpdateParticipacao(compAtiva.id, loggedAssociado.id, {
                    status: 'desistiu_mes',
                    motivoDesistencia: motivoDesistencia.trim() || 'Pausa informada pelo associado',
                    dataAviso: getTodayIsoLocal(),
                  });
                  setAvisoMsg('Desistência do mês registrada.');
                  setMotivoDesistencia('');
                  setTimeout(() => setAvisoMsg(''), 4000);
                }}
                className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <UserX className="w-4 h-4 text-amber-500" />
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Não vai jogar este mês? Avisar Desistência ({compAtiva.mesAno})
                  </h2>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={motivoDesistencia}
                    onChange={(e) => setMotivoDesistencia(e.target.value)}
                    placeholder="Motivo (opcional: viagem, lesão...)"
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Registrar Desistência
                  </button>
                </div>
                {avisoMsg && (
                  <p className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635]">
                    {avisoMsg}
                  </p>
                )}
              </form>
            )}
          </>
        )}

        {/* Transparência do clube (somente leitura, controlada exclusivamente pelo Presidente) */}
        {temTransparenciaAtiva && financeiroResumoPublico && (
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Transparência do clube
                </h2>
              </div>

              {showTranspCaixa && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-[#071716] text-white border border-emerald-900/60">
                      <div className="text-[11px] text-[#A3E635] font-bold uppercase">
                        Caixa Atual
                      </div>
                      <div className="font-display text-2xl font-extrabold tabular-nums mt-1">
                        {formatBRL(financeiroResumoPublico.caixaAtual ?? 0)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Saldo inicial{' '}
                        {financeiroResumoPublico.saldoInicialData
                          ? `(${formatDataBR(financeiroResumoPublico.saldoInicialData)})`
                          : ''}
                      </div>
                      <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
                        {formatBRL(financeiroResumoPublico.saldoInicial ?? 0)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total gasto
                      </div>
                      <div className="font-display text-xl font-extrabold text-red-500 tabular-nums mt-1">
                        {formatBRL(financeiroResumoPublico.totalSaidasGeral ?? 0)}
                      </div>
                    </div>
                  </div>

                  {(financeiroResumoPublico.gastosPorCategoria || []).length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Gastos por categoria
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(financeiroResumoPublico.gastosPorCategoria || []).map((c) => (
                          <div
                            key={c.categoria}
                            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between text-xs"
                          >
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {c.categoria}
                            </span>
                            <span className="font-mono font-bold text-red-500 tabular-nums">
                              {formatBRL(c.total)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(financeiroResumoPublico.saidasPublicas || []).length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Saídas registradas
                      </h3>
                      <div className="divide-y divide-slate-200 dark:divide-emerald-900/40 border border-slate-200 dark:border-emerald-900/50 rounded-2xl px-3">
                        {(financeiroResumoPublico.saidasPublicas || []).map((s) => (
                          <div
                            key={s.id}
                            className="py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate">
                                {s.descricao}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDataBR(s.data)} · {s.categoria} · {s.formaPagamento}
                                {showTranspNomes && s.quemPagou ? ` · ${s.quemPagou}` : ''}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-red-500 tabular-nums shrink-0">
                              -{formatBRL(s.valor)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {showTranspReceb && (
                <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-emerald-900/50">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total recebido
                      </div>
                      <div className="font-display text-xl font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums mt-1">
                        {formatBRL(
                          financeiroResumoPublico.totalEntradasGeral ??
                            financeiroResumoPublico.totalEntradasAssociados ??
                            0
                        )}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/60">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pagamentos de associados
                      </div>
                      <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
                        {formatBRL(financeiroResumoPublico.totalEntradasAssociados ?? 0)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/35">
                      <div className="text-[11px] text-amber-700 dark:text-amber-200">
                        Total a receber ({financeiroResumoPublico.qtdAReceber ?? 0} pendência(s))
                      </div>
                      <div className="font-display text-xl font-extrabold text-amber-600 dark:text-amber-300 tabular-nums mt-1">
                        {formatBRL(financeiroResumoPublico.totalAReceber ?? 0)}
                      </div>
                    </div>
                  </div>

                  {(financeiroResumoPublico.entradasPublicas || []).length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Entradas registradas
                      </h3>
                      <div className="divide-y divide-slate-200 dark:divide-emerald-900/40 border border-slate-200 dark:border-emerald-900/50 rounded-2xl px-3">
                        {(financeiroResumoPublico.entradasPublicas || []).map((ent) => (
                          <div
                            key={ent.id}
                            className="py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate">
                                {ent.descricao}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDataBR(ent.data)} · {ent.categoria} · {ent.formaPagamento}
                                {showTranspNomes && ent.quemPagou ? ` · ${ent.quemPagou}` : ''}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-emerald-600 dark:text-[#A3E635] tabular-nums shrink-0">
                              +{formatBRL(ent.valor)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {showTranspNomes && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {(financeiroResumoPublico.pagadoresNomes || []).length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-[#A3E635]">
                            Pagamentos confirmados
                          </h3>
                          <div className="divide-y divide-slate-200 dark:divide-emerald-900/40 border border-slate-200 dark:border-emerald-900/50 rounded-2xl px-3">
                            {(financeiroResumoPublico.pagadoresNomes || []).map((p, idx) => (
                              <div
                                key={`${p.nome}-${idx}`}
                                className="py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-900 dark:text-white truncate">
                                    {p.nome}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {p.referencia} · {formatDataBR(p.data)}
                                  </p>
                                </div>
                                <span className="font-mono font-bold text-emerald-600 dark:text-[#A3E635] tabular-nums shrink-0">
                                  {formatBRL(p.valor)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {(financeiroResumoPublico.devedoresNomes || []).length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                            A receber (com nomes)
                          </h3>
                          <div className="divide-y divide-slate-200 dark:divide-emerald-900/40 border border-amber-400/35 rounded-2xl px-3">
                            {(financeiroResumoPublico.devedoresNomes || []).map((d, idx) => (
                              <div
                                key={`${d.nome}-${idx}`}
                                className="py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-900 dark:text-white truncate">
                                    {d.nome}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {d.referencia} · Venc.: {formatDataBR(d.dataVencimento)}
                                  </p>
                                </div>
                                <span className="font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums shrink-0">
                                  {formatBRL(d.valor)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho Financeiro + Sub-abas + Regra de Caixa */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Financeiro &amp; Caixa do Clube</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Regra do clube: gestão 100% à vista — não há dívidas futuras nem contas a pagar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPrestacaoModal(true)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Compartilhar prestação de contas</span>
            </button>
          </div>
        </div>

        {/* Sub-abas horizontais */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {subTabs.map((t) => {
            const active = effectiveSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#112E2B]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {!isGestorFinanceiro && (
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
            <span>
              Modo Associado: transparência total de saldos, entradas e gastos por categoria. Nomes individuais e lista de cobrança ficam visíveis apenas para a Presidência/Tesouraria.
            </span>
          </div>
        )}
      </div>

      {/* ================= SUB-ABA RESUMO ================= */}
      {effectiveSubTab === 'resumo' && (
        <div className="space-y-5">
          {/* Card Destaque CAIXA ATUAL + Filtro de Período */}
          <div className="bg-gradient-to-br from-[#071716] via-[#0C2422] to-[#112E2B] border border-emerald-900/70 rounded-3xl p-5 sm:p-6 text-white space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#A3E635]">
                  Caixa Atual Disponível
                </span>
                <div className="font-display text-4xl sm:text-5xl font-extrabold text-white mt-1 tabular-nums">
                  {formatBRL(fluxo.caixaAtual)}
                </div>
                <p className="text-xs text-slate-300 mt-1 tabular-nums">
                  Saldo inicial ({formatBRL(financeiroConfig.saldoInicial || 0)} em{' '}
                  {formatDataBR(financeiroConfig.saldoInicialData)}) + Entradas (
                  {formatBRL(fluxo.totalEntradasGeral)}) − Saídas (
                  {formatBRL(fluxo.totalSaidasGeral)})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar período financeiro"
                  value={periodoFiltro}
                  onChange={(e) => setPeriodoFiltro(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#071716] border border-emerald-800/80 text-xs font-semibold text-white"
                >
                  <option value="tudo">Período: Tudo</option>
                  <option value={`camp:${campeonatoAtual.id}`}>
                    Campeonato: {campeonatoAtual.rotuloEdicao}
                  </option>
                  {mesesDisponiveis.map((m) => (
                    <option key={m} value={`mes:${m}`}>
                      Mês: {formatMesAnoLabel(m)}
                    </option>
                  ))}
                </select>
                {isGestorFinanceiro && (
                  <button
                    type="button"
                    onClick={() => {
                      setSaldoInicialDraft(String(financeiroConfig.saldoInicial ?? 0));
                      setSaldoInicialDataDraft(
                        financeiroConfig.saldoInicialData || getTodayIsoLocal()
                      );
                      setEditingSaldoInicial(!editingSaldoInicial);
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-[#112E2B] border border-[#A3E635]/40 text-[#A3E635] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Saldo inicial</span>
                  </button>
                )}
              </div>
            </div>

            {editingSaldoInicial && isGestorFinanceiro && (
              <div className="p-4 rounded-2xl bg-[#071716]/90 border border-emerald-800/70 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Saldo inicial do caixa (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={saldoInicialDraft}
                    onChange={(e) => setSaldoInicialDraft(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#0C2422] border border-emerald-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Data de referência
                  </label>
                  <input
                    type="date"
                    max={getTodayIsoLocal()}
                    value={saldoInicialDataDraft}
                    onChange={(e) => setSaldoInicialDataDraft(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#0C2422] border border-emerald-800 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateFinanceiroConfig({
                      saldoInicial: Number(saldoInicialDraft) || 0,
                      saldoInicialData: saldoInicialDataDraft || getTodayIsoLocal(),
                      atualizadoPor: loggedAssociado?.nome || configuracoes.presidente,
                      atualizadoEm: new Date().toISOString(),
                    });
                    setEditingSaldoInicial(false);
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                >
                  Salvar Saldo Inicial
                </button>
              </div>
            )}

            {/* 4 Cards do Período */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-[#071716]/75 border border-emerald-900/60">
                <div className="text-[11px] text-slate-400">Total recebido ({periodoLabel})</div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-[#A3E635] tabular-nums mt-1">
                  {formatBRL(kpisPeriodo.totalRecebido)}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#071716]/75 border border-emerald-900/60">
                <div className="text-[11px] text-slate-400">Total gasto ({periodoLabel})</div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-red-400 tabular-nums mt-1">
                  {formatBRL(kpisPeriodo.totalGasto)}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#071716]/75 border border-emerald-900/60">
                <div className="text-[11px] text-slate-400">Saldo do período</div>
                <div
                  className={`font-display text-xl sm:text-2xl font-extrabold tabular-nums mt-1 ${
                    kpisPeriodo.saldoPeriodo >= 0 ? 'text-white' : 'text-red-400'
                  }`}
                >
                  {formatBRL(kpisPeriodo.saldoPeriodo)}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/35">
                <div className="text-[11px] text-amber-200">
                  A receber (associados devem)
                </div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-amber-300 tabular-nums mt-1">
                  {formatBRL(totalAReceberPublico)}
                </div>
                <div className="text-[10px] text-amber-200/80 mt-0.5 flex items-center justify-between gap-1">
                  <span>{qtdAReceberPublico} pendência(s)</span>
                  {isGestorFinanceiro && (
                    <button
                      type="button"
                      onClick={() => setSubTab('areceber')}
                      className="underline font-bold cursor-pointer"
                    >
                      Ver lista →
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Gráfico Mensal (Entradas x Saídas) + Gastos por Categoria */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Entradas × Saídas por Mês
                </h2>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#A3E635] font-semibold">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#A3E635]" />
                    Entradas
                  </span>
                  <span className="inline-flex items-center gap-1 text-red-500 font-semibold">
                    <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                    Saídas
                  </span>
                </div>
              </div>

              {mensalChartData.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  Sem movimentações registradas ainda.
                </p>
              ) : (
                <div className="space-y-3">
                  {mensalChartData.map((row) => (
                    <div key={row.mes} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          {formatMesAnoLabel(row.mes)}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          +{formatBRL(row.entradas)} / -{formatBRL(row.saidas)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#071716] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#A3E635]"
                            style={{
                              width: `${Math.min(100, (row.entradas / maxChartVal) * 100)}%`,
                            }}
                          />
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#071716] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-red-500"
                            style={{
                              width: `${Math.min(100, (row.saidas / maxChartVal) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Gastos por Categoria ({periodoLabel})
              </h2>
              {kpisPeriodo.gastosPorCategoria.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma saída registrada neste período.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {kpisPeriodo.gastosPorCategoria.map((c) => {
                    const pct =
                      kpisPeriodo.totalGasto > 0
                        ? Math.round((c.total / kpisPeriodo.totalGasto) * 100)
                        : 0;
                    return (
                      <div key={c.categoria} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {c.categoria}
                          </span>
                          <span className="font-mono font-bold text-red-500 tabular-nums">
                            {formatBRL(c.total)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#071716] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-red-500/80"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Mensalidade Variável + PIX + Aviso de Desistência (mantido do fluxo anterior) */}
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Mensalidade Variável &amp; PIX — {compAtiva?.mesAno}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>
                    R$ {compAtiva?.valorMensal?.toFixed(2).replace('.', ',') ?? '80,00'} ·{' '}
                    {compAtiva?.qtdSabados ?? 4} sábados · {compAtiva?.campoLocal}
                  </span>
                </p>
              </div>
              {isGestorFinanceiro && (
                <button
                  type="button"
                  onClick={() => {
                    setValorDraft(String(compAtiva?.valorMensal ?? 80));
                    setSabadosDraft(String(compAtiva?.qtdSabados ?? 4));
                    setCampoDraft(compAtiva?.campoLocal || 'Chácara Alegria');
                    setPixDraft(configuracoes.chavePix);
                    setObsDraft(compAtiva?.observacoes || '');
                    setEditingComp(!editingComp);
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{editingComp ? 'Fechar edição' : 'Configurar Mês & PIX'}</span>
                </button>
              )}
            </div>

            {editingComp && isGestorFinanceiro && compAtiva && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Valor do Mês (R$)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="5"
                      value={valorDraft}
                      onChange={(e) => setValorDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Quantidade de Sábados
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={sabadosDraft}
                      onChange={(e) => setSabadosDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Campo Utilizado
                    </label>
                    <select
                      value={campoDraft}
                      onChange={(e) => setCampoDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    >
                      <option value="Chácara Alegria">Chácara Alegria</option>
                      <option value="Chácara de Baia">Chácara de Baia</option>
                      <option value="Outro campo eventual">Outro campo eventual</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Chave PIX da Associação
                    </label>
                    <input
                      type="text"
                      value={pixDraft}
                      onChange={(e) => setPixDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Justificativa / Observação
                    </label>
                    <input
                      type="text"
                      value={obsDraft}
                      onChange={(e) => setObsDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onUpdateCompetencia(compAtiva.id, {
                      valorMensal: Math.max(0, Number(valorDraft) || 0),
                      qtdSabados: Math.max(1, Math.min(5, Number(sabadosDraft) || 4)),
                      campoLocal: campoDraft,
                      observacoes: obsDraft,
                    });
                    onUpdateConfig({ chavePix: pixDraft.trim() || configuracoes.chavePix });
                    setEditingComp(false);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                >
                  Salvar Alterações
                </button>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-[#A3E635]/10 border border-[#A3E635]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                  {configuracoes.tipoChavePix}
                </p>
                <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  {configuracoes.chavePix}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyPix}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedPix ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedPix ? 'PIX Copiado!' : 'Copiar Chave PIX'}</span>
              </button>
            </div>
          </div>

          {/* Aviso de Desistência Temporária */}
          <form
            onSubmit={handleRegistrarDesistencia}
            className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <UserX className="w-4 h-4 text-amber-500" />
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Não vai jogar este mês? Avisar Desistência Temporária ({compAtiva?.mesAno})
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={avisoAssocId}
                onChange={(e) => setAvisoAssocId(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              >
                <option value="">Selecione seu nome...</option>
                {associadosOficiais.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={motivoDesistencia}
                onChange={(e) => setMotivoDesistencia(e.target.value)}
                placeholder="Motivo (opcional: viagem, lesão...)"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={!avisoAssocId}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Registrar Desistência do Mês
              </button>
            </div>
            {avisoMsg && (
              <p className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635]">{avisoMsg}</p>
            )}
          </form>

          {/* Transparência para associados + Permissões Financeiras (Modo Diretoria) */}
          {isGestorFinanceiro && (
            <>
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Transparência para associados
                  </h2>
                </div>
                <div className="p-3 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Quem tiver o app poderá ver essas informações</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        key: 'mostrarCaixaEGastos' as const,
                        label: 'Mostrar saldo do caixa e gastos (sem nomes)',
                        checked: Boolean(financeiroConfig.mostrarCaixaEGastos),
                      },
                      {
                        key: 'mostrarRecebimentos' as const,
                        label: 'Mostrar total recebido e a receber (sem nomes)',
                        checked: Boolean(financeiroConfig.mostrarRecebimentos),
                      },
                      {
                        key: 'mostrarNomes' as const,
                        label: 'Mostrar nomes junto aos valores',
                        checked: Boolean(financeiroConfig.mostrarNomes),
                      },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                        {item.label}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.checked}
                        onClick={() =>
                          onUpdateFinanceiroConfig({ [item.key]: !item.checked })
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                          item.checked ? 'bg-[#A3E635]' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition ${
                            item.checked ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </label>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Privacidade &amp; Controle de Caixa
                  </h2>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                  Por enquanto, somente o Presidente vê o financeiro completo do clube (entradas, saídas, saldo e lista a receber). Associados e demais diretores veem apenas os próprios pagamentos, salvo quando você ativar a transparência acima.
                </p>

                {onResetFinanceiro && (
                  <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold text-red-600 dark:text-red-300">
                          Zerar valores do financeiro
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Limpa saldo inicial, entradas, gastos, mensalidades antigas e desativa transparência pública para começar do zero.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const backup = {
                              exportadoEm: new Date().toISOString(),
                              financeiroConfig,
                              financeiroMovimentos,
                              pagamentos,
                              participacoesMensais,
                            };
                            const blob = new Blob([JSON.stringify(backup, null, 2)], {
                              type: 'application/json',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `baba-financeiro-backup-${getTodayIsoLocal()}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Baixar cópia (JSON) antes de zerar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowResetBox(!showResetBox);
                            setResetConfirmText('');
                            setResetFeedback(null);
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-600 dark:text-red-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Zerar valores do financeiro</span>
                        </button>
                      </div>
                    </div>

                    {showResetBox && (
                      <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 space-y-2.5">
                        <p className="text-xs font-semibold text-red-700 dark:text-red-200">
                          Atenção: esta ação apaga todas as movimentações financeiras e zera o caixa no Firestore. Baixe a cópia JSON acima se quiser guardar o histórico. Para confirmar, digite <strong>ZERAR</strong> abaixo:
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={resetConfirmText}
                            onChange={(e) => setResetConfirmText(e.target.value)}
                            placeholder="Digite ZERAR"
                            className="flex-1 min-h-[40px] px-3 rounded-xl border border-red-400/50 bg-white dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={resetConfirmText.trim() !== 'ZERAR' || resettingFin}
                            onClick={async () => {
                              setResettingFin(true);
                              setResetFeedback(null);
                              const res = await onResetFinanceiro();
                              setResettingFin(false);
                              if (res.ok) {
                                setResetFeedback({ ok: true, msg: 'Financeiro zerado ✔' });
                                setShowResetBox(false);
                                setResetConfirmText('');
                              } else {
                                setResetFeedback({
                                  ok: false,
                                  msg: res.error || 'Erro ao zerar financeiro.',
                                });
                              }
                            }}
                            className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                          >
                            {resettingFin ? 'Zerando...' : 'Confirmar e zerar financeiro'}
                          </button>
                        </div>
                      </div>
                    )}

                    {resetFeedback && (
                      <p
                        className={`text-xs font-bold ${
                          resetFeedback.ok
                            ? 'text-[#65A30D] dark:text-[#A3E635]'
                            : 'text-red-500'
                        }`}
                      >
                        {resetFeedback.msg}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= SUB-ABA A RECEBER (Exclusivo Direção / Tesoureiro) ================= */}
      {effectiveSubTab === 'areceber' && isGestorFinanceiro && (
        <div className="space-y-5">
          {/* Resumo A receber + Botão Nova cobrança */}
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  A Receber dos Associados ({formatBRL(totalAReceberPublico)})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mensalidades e inscrições pendentes ou atrasadas que os associados ainda devem ao clube.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNovaCobranca(!showNovaCobranca)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nova cobrança a receber</span>
              </button>
            </div>

            {showNovaCobranca && (
              <form
                onSubmit={handleAddCobrancaAReceber}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <select
                    required
                    value={cobAssocId}
                    onChange={(e) => setCobAssocId(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="">Selecione o associado/atleta...</option>
                    {associados
                      .slice()
                      .sort((a, b) => a.nome.localeCompare(b.nome))
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nome}
                        </option>
                      ))}
                  </select>
                  <select
                    value={cobTipo}
                    onChange={(e) =>
                      setCobTipo(e.target.value as 'inscricao_campeonato' | 'taxa_extra')
                    }
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="inscricao_campeonato">Inscrição do campeonato</option>
                    <option value="taxa_extra">Taxa extra / camisa / evento</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={cobReferencia}
                    onChange={(e) => setCobReferencia(e.target.value)}
                    placeholder="Referência (ex.: Inscrição 12ª Ed.)"
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      required
                      value={cobValor}
                      onChange={(e) => setCobValor(e.target.value)}
                      placeholder="Valor R$"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                    <input
                      type="date"
                      value={cobVencimento}
                      onChange={(e) => setCobVencimento(e.target.value)}
                      className="min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                >
                  Adicionar à lista A Receber
                </button>
              </form>
            )}

            {/* Inscrições / Taxas extras pendentes */}
            {pagamentosExtrasPendentes.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                  Inscrições &amp; Taxas Pendentes ({pagamentosExtrasPendentes.length})
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-emerald-900/40 border border-amber-400/35 rounded-2xl px-3">
                  {pagamentosExtrasPendentes.map((pag) => {
                    const assoc = associados.find((a) => a.id === pag.associadoId);
                    return (
                      <div
                        key={pag.id}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {assoc?.nome || 'Associado'} — {pag.referencia}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Valor: {formatBRL(pag.valor)} · Venc.: {formatDataBR(pag.dataVencimento)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePagamento(pag.id, {
                              status: 'pago',
                              dataPagamento: getTodayIsoLocal(),
                              formaPagamento: 'Pix',
                            })
                          }
                          className="min-h-[36px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer self-start sm:self-center"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirmar Pagamento</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Multas Disciplinares pendentes (Comissão Disciplinar) */}
            {multasAReceber.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-300">
                  Multas da Comissão Disciplinar Pendentes ({multasAReceber.length})
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-emerald-900/40 border border-red-500/35 rounded-2xl px-3">
                  {multasAReceber.map((item) => (
                    <div
                      key={item.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {item.associadoNome} — {item.referencia}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Valor: {formatBRL(item.valor)} · Data: {formatDataBR(item.dataVencimento)}
                        </p>
                      </div>
                      {onPayMultaDisciplinar && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPayMultaDisciplinar(item.sourceId, 'Pix')}
                            className="min-h-[36px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmar Pix</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPayMultaDisciplinar(item.sourceId, 'Dinheiro')}
                            className="min-h-[36px] px-3 rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold cursor-pointer"
                          >
                            Dinheiro
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Lista completa dos 28 associados oficiais (mensalidade) */}
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Mensalidade {compAtiva?.mesAno} ({associadosOficiais.length} Associados Oficiais)
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'deixou_de_pagar', label: `Deixou de pagar (${inadimplentes.length})` },
                    { id: 'pago', label: 'Pagos' },
                    { id: 'pendente', label: 'Pendentes' },
                    { id: 'desistiu_mes', label: 'Desistiu do mês' },
                    { id: 'cancelado', label: 'Cancelado' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroStatus(f.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                      filtroStatus === f.id
                        ? f.id === 'deixou_de_pagar'
                          ? 'bg-red-500 text-white'
                          : 'bg-[#A3E635] text-[#071716]'
                        : f.id === 'deixou_de_pagar'
                        ? 'bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-300'
                        : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {inadimplentes.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/35 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-red-600 dark:text-red-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Quem deixou de pagar ({inadimplentes.length}) — {compAtiva?.mesAno}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {inadimplentes.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onSelectAssociado(a)}
                      className="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-500/30 text-[11px] font-semibold text-red-700 dark:text-red-200 hover:bg-red-500/25 cursor-pointer"
                    >
                      {a.nome}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-emerald-900/40">
              {listaMensalidadeFiltrada.map((a) => {
                const part = partMap.get(a.id);
                const st: StatusParticipacaoMensal = part?.status ?? 'pendente';
                const badge = STATUS_BADGE[st];
                const naoPagou = st === 'pendente' || st === 'participando';

                return (
                  <div
                    key={a.id}
                    className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      naoPagou ? 'bg-red-500/5 -mx-2 px-2 rounded-xl' : ''
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectAssociado(a)}
                          className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white hover:text-[#A3E635] cursor-pointer"
                        >
                          {a.nome}
                        </button>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      {part?.motivoDesistencia && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Motivo: {part.motivoDesistencia}
                        </p>
                      )}
                    </div>

                    {compAtiva && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateParticipacao(compAtiva.id, a.id, {
                              status: 'pago',
                              dataPagamento: getTodayIsoLocal(),
                              formaPagamento: 'Pix',
                            })
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#A3E635]/20 hover:bg-[#A3E635]/35 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Pago</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateParticipacao(compAtiva.id, a.id, {
                              status: 'pendente',
                              dataPagamento: null,
                            })
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 text-amber-600 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Pendente</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateParticipacao(compAtiva.id, a.id, {
                              status: 'desistiu_mes',
                              motivoDesistencia: 'Pausa registrada pela Direção',
                            })
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-300 text-[11px] font-bold cursor-pointer"
                        >
                          Desistiu mês
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateParticipacao(compAtiva.id, a.id, {
                              status: 'cancelado',
                            })
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-red-500/15 text-red-500 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Cancelar</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= SUB-ABA ENTRADAS ================= */}
      {effectiveSubTab === 'entradas' && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <ArrowDownLeft className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Entradas ({formatBRL(kpisPeriodo.totalRecebido)})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inclui automaticamente pagamentos confirmados de associados (sem duplicidade) e entradas avulsas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportFinanceiroCSV(
                    `entradas_baba_chacara_${getTodayIsoLocal()}.csv`,
                    ['Data', 'Categoria', 'Descrição', 'Forma', 'Valor (R$)', 'Origem'],
                    entradasList.map((e) => [
                      formatDataBR(e.data),
                      e.categoria,
                      e.descricao,
                      e.formaPagamento,
                      e.valor.toFixed(2).replace('.', ','),
                      e.criadoPorNome,
                    ])
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV Entradas</span>
              </button>
              {isGestorFinanceiro && (
                <button
                  type="button"
                  onClick={() => setShowNovaEntrada(!showNovaEntrada)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nova entrada avulsa</span>
                </button>
              )}
            </div>
          </div>

          {showNovaEntrada && isGestorFinanceiro && (
            <form
              onSubmit={handleSaveNovaEntrada}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-emerald-500/35 space-y-3"
            >
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Registrar Entrada Avulsa (já recebida)
              </h3>
              {entErro && (
                <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-500 font-semibold">
                  {entErro}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Data recebida (até hoje)
                  </label>
                  <input
                    type="date"
                    max={getTodayIsoLocal()}
                    required
                    value={entData}
                    onChange={(e) => setEntData(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Valor (R$)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={entValor}
                    onChange={(e) => setEntValor(e.target.value)}
                    placeholder="Ex.: 150,00"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Categoria
                  </label>
                  <select
                    value={entCategoria}
                    onChange={(e) => setEntCategoria(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  >
                    {CATEGORIAS_ENTRADA_AVULSA.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={entDescricao}
                  onChange={(e) => setEntDescricao(e.target.value)}
                  placeholder="Descrição (ex.: Patrocínio bar, venda de camisas...)"
                  className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <select
                  value={entForma}
                  onChange={(e) => setEntForma(e.target.value as FinanceiroFormaPagamento)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                >
                  <option value="Pix">Pix</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <input
                  type="text"
                  value={entQuemPagou}
                  onChange={(e) => setEntQuemPagou(e.target.value)}
                  placeholder="Origem / quem pagou (opcional)"
                  className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={entVincularCamp}
                    onChange={(e) => setEntVincularCamp(e.target.checked)}
                  />
                  <span>Vincular à {campeonatoAtual.rotuloEdicao}</span>
                </label>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                >
                  Confirmar Entrada
                </button>
              </div>
            </form>
          )}

          {entradasList.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Nenhuma entrada encontrada no período selecionado.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-emerald-900/40">
              {entradasList.map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDataBR(item.data)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635] text-[10px] font-bold">
                        {item.categoria}
                      </span>
                      <span className="text-[10px] text-slate-400">{item.formaPagamento}</span>
                      {item.jaEstornado && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-500 text-[10px] font-bold">
                          Estornado
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      {item.descricao}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-display text-base font-extrabold text-emerald-600 dark:text-[#A3E635] tabular-nums">
                      +{formatBRL(item.valor)}
                    </span>
                    {isGestorFinanceiro &&
                      item.origem === 'movimento_manual' &&
                      !item.jaEstornado && (
                        <button
                          type="button"
                          onClick={() => {
                            setEstornoTarget(item);
                            setEstornoMotivo('');
                            setEstornoErro('');
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-slate-600 dark:text-slate-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Estornar</span>
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= SUB-ABA SAÍDAS ================= */}
      {effectiveSubTab === 'saidas' && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <ArrowUpRight className="w-5 h-5 text-red-500" />
                <span>Saídas / Gastos Pagos ({formatBRL(kpisPeriodo.totalGasto)})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registre somente gastos já quitados à vista (dinheiro ou Pix).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isGestorFinanceiro && (
                <button
                  type="button"
                  onClick={() => setShowCategoriasEditor(!showCategoriasEditor)}
                  className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>Categorias</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  exportFinanceiroCSV(
                    `saidas_baba_chacara_${getTodayIsoLocal()}.csv`,
                    ['Data', 'Categoria', 'Descrição', 'Forma', 'Valor (R$)', 'Lançado por'],
                    saidasList.map((s) => [
                      formatDataBR(s.data),
                      s.categoria,
                      s.descricao,
                      s.formaPagamento,
                      s.valor.toFixed(2).replace('.', ','),
                      s.criadoPorNome,
                    ])
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV Saídas</span>
              </button>
              {isGestorFinanceiro && (
                <button
                  type="button"
                  onClick={() => {
                    setSaiCategoria(financeiroConfig.categoriasSaida[0] || 'Arbitragem');
                    setShowNovoGasto(!showNovoGasto);
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Registrar gasto</span>
                </button>
              )}
            </div>
          </div>

          {/* Editor de Categorias de Saída */}
          {showCategoriasEditor && isGestorFinanceiro && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Categorias de Saída Editáveis
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCategoriasEditor(false)}
                  className="text-xs text-slate-400 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {financeiroConfig.categoriasSaida.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <span>{cat}</span>
                    {financeiroConfig.categoriasSaida.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFinanceiroConfig({
                            categoriasSaida: financeiroConfig.categoriasSaida.filter(
                              (c) => c !== cat
                            ),
                          })
                        }
                        aria-label={`Remover categoria ${cat}`}
                        className="text-red-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={novaCategoriaDraft}
                  onChange={(e) => setNovaCategoriaDraft(e.target.value)}
                  placeholder="Nova categoria (ex.: Lavanderia de coletes)"
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = novaCategoriaDraft.trim();
                    if (!clean) return;
                    if (financeiroConfig.categoriasSaida.includes(clean)) return;
                    onUpdateFinanceiroConfig({
                      categoriasSaida: [...financeiroConfig.categoriasSaida, clean],
                    });
                    setNovaCategoriaDraft('');
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                >
                  Adicionar
                </button>
              </div>
            </div>
          )}

          {/* Formulário Registrar Gasto */}
          {showNovoGasto && isGestorFinanceiro && (
            <form
              onSubmit={handleSaveNovoGasto}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-red-500/35 space-y-3"
            >
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Registrar Gasto Pago à Vista
              </h3>
              {saiErro && (
                <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-500 font-semibold">
                  {saiErro}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Data do pagamento (até hoje)
                  </label>
                  <input
                    type="date"
                    max={getTodayIsoLocal()}
                    required
                    value={saiData}
                    onChange={(e) => setSaiData(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Valor pago (R$)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={saiValor}
                    onChange={(e) => setSaiValor(e.target.value)}
                    placeholder="Ex.: 180,00"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Categoria
                  </label>
                  <select
                    value={saiCategoria}
                    onChange={(e) => setSaiCategoria(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  >
                    {financeiroConfig.categoriasSaida.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={saiDescricao}
                  onChange={(e) => setSaiDescricao(e.target.value)}
                  placeholder="Descrição (ex.: Árbitro sábado, 2 fardos de água + gelo...)"
                  className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <select
                  value={saiForma}
                  onChange={(e) => setSaiForma(e.target.value as FinanceiroFormaPagamento)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                >
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Pix">Pix</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <input
                  type="text"
                  value={saiQuemPagou}
                  onChange={(e) => setSaiQuemPagou(e.target.value)}
                  placeholder="Quem pagou / retirou"
                  className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <label className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>{saiComprovante ? 'Comprovante anexado' : 'Foto comprovante (opc.)'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleComprovanteUpload}
                    className="hidden"
                  />
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saiVincularCamp}
                    onChange={(e) => setSaiVincularCamp(e.target.checked)}
                  />
                  <span>{campeonatoAtual.rotuloEdicao}</span>
                </label>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-extrabold cursor-pointer"
                >
                  Salvar Gasto
                </button>
              </div>
            </form>
          )}

          {saidasList.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Nenhuma saída registrada no período selecionado.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-emerald-900/40">
              {saidasList.map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDataBR(item.data)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-600 dark:text-red-300 text-[10px] font-bold">
                        {item.categoria}
                      </span>
                      <span className="text-[10px] text-slate-400">{item.formaPagamento}</span>
                      {item.jaEstornado && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-500 text-[10px] font-bold">
                          Estornado
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      {item.descricao}
                    </p>
                    {isGestorFinanceiro && item.quemPagou && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pago/retirado por: {item.quemPagou}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.comprovanteDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setComprovantePreview({
                            descricao: item.descricao,
                            url: item.comprovanteDataUrl!,
                          })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>Comprovante</span>
                      </button>
                    )}
                    <span className="font-display text-base font-extrabold text-red-500 tabular-nums">
                      -{formatBRL(item.valor)}
                    </span>
                    {isGestorFinanceiro && !item.jaEstornado && (
                      <button
                        type="button"
                        onClick={() => {
                          setEstornoTarget(item);
                          setEstornoMotivo('');
                          setEstornoErro('');
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-slate-600 dark:text-slate-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Estornar</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= SUB-ABA EXTRATO ================= */}
      {effectiveSubTab === 'extrato' && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Extrato Completo do Caixa</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ordem cronológica com saldo acumulado. Lançamentos nunca são apagados — erros são corrigidos por estorno auditado.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportFinanceiroCSV(
                  `extrato_baba_chacara_${getTodayIsoLocal()}.csv`,
                  [
                    'Data',
                    'Tipo',
                    'Categoria',
                    'Descrição',
                    'Forma',
                    'Valor (R$)',
                    'Saldo Após (R$)',
                    'Responsável',
                  ],
                  extratoFiltrado.map((e) => [
                    formatDataBR(e.data),
                    e.tipo.toUpperCase(),
                    e.categoria,
                    e.descricao,
                    e.formaPagamento,
                    e.efeitoCaixa.toFixed(2).replace('.', ','),
                    e.saldoApos.toFixed(2).replace('.', ','),
                    e.criadoPorNome,
                  ])
                )
              }
              className="min-h-[40px] px-3.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV do Extrato</span>
            </button>
          </div>

          {/* Filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={periodoFiltro}
              onChange={(e) => setPeriodoFiltro(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
            >
              <option value="tudo">Período: Tudo</option>
              <option value={`camp:${campeonatoAtual.id}`}>
                Campeonato: {campeonatoAtual.rotuloEdicao}
              </option>
              {mesesDisponiveis.map((m) => (
                <option key={m} value={`mes:${m}`}>
                  Mês: {formatMesAnoLabel(m)}
                </option>
              ))}
            </select>

            <select
              value={extratoFiltroTipo}
              onChange={(e) =>
                setExtratoFiltroTipo(
                  e.target.value as 'todos' | 'entrada' | 'saida' | 'estorno'
                )
              }
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
            >
              <option value="todos">Todos os tipos</option>
              <option value="entrada">Somente Entradas</option>
              <option value="saida">Somente Saídas</option>
              <option value="estorno">Somente Estornos</option>
            </select>

            <select
              value={extratoFiltroCategoria}
              onChange={(e) => setExtratoFiltroCategoria(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
            >
              <option value="todas">Todas as categorias</option>
              {categoriasExtrato.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {extratoFiltrado.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Nenhum lançamento encontrado com os filtros aplicados.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-emerald-900/40">
              {extratoFiltrado.map((item) => {
                const isPos = item.efeitoCaixa > 0;
                const isEstorno = item.tipo === 'estorno';
                return (
                  <div
                    key={item.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatDataBR(item.data)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isEstorno
                              ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                              : isPos
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635]'
                              : 'bg-red-500/15 text-red-600 dark:text-red-300'
                          }`}
                        >
                          {isEstorno ? 'Estorno' : isPos ? 'Entrada' : 'Saída'}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {item.categoria}
                        </span>
                        <span className="text-[10px] text-slate-400">{item.formaPagamento}</span>
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                        {item.descricao}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Lançado por {item.criadoPorNome}
                        {item.motivoEstorno ? ` · Motivo: ${item.motivoEstorno}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-right">
                        <div
                          className={`font-display text-base font-extrabold tabular-nums ${
                            isPos
                              ? 'text-emerald-600 dark:text-[#A3E635]'
                              : 'text-red-500'
                          }`}
                        >
                          {isPos ? '+' : '-'}
                          {formatBRL(Math.abs(item.efeitoCaixa))}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          Saldo: {formatBRL(item.saldoApos)}
                        </div>
                      </div>

                      {isGestorFinanceiro &&
                        item.origem === 'movimento_manual' &&
                        !item.jaEstornado &&
                        item.tipo !== 'estorno' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEstornoTarget(item);
                              setEstornoMotivo('');
                              setEstornoErro('');
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-slate-600 dark:text-slate-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Estornar</span>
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

      {/* MODAL ESTORNO / CORRIGIR */}
      {estornoTarget && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmEstorno}
            className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Estornar / Corrigir Lançamento
              </h3>
              <button
                type="button"
                onClick={() => setEstornoTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Para manter a transparência do extrato, o lançamento original{' '}
              <strong>{estornoTarget.descricao}</strong> ({formatBRL(estornoTarget.valor)}) não será excluído — será gerado um estorno compensatório com registro de auditoria.
            </p>
            {estornoErro && (
              <p className="text-xs font-semibold text-red-500">{estornoErro}</p>
            )}
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Motivo do estorno (obrigatório)
              </label>
              <input
                type="text"
                required
                value={estornoMotivo}
                onChange={(e) => setEstornoMotivo(e.target.value)}
                placeholder="Ex.: Valor lançado errado, corrigido em seguida"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEstornoTarget(null)}
                className="min-h-[40px] px-4 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                Confirmar Estorno
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL VISUALIZAR COMPROVANTE */}
      {comprovantePreview && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-emerald-900/70 rounded-2xl w-full max-w-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                Comprovante · {comprovantePreview.descricao}
              </h3>
              <button
                type="button"
                onClick={() => setComprovantePreview(null)}
                className="p-1.5 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={comprovantePreview.url}
              alt={comprovantePreview.descricao}
              className="w-full max-h-[70vh] object-contain rounded-xl bg-black/20"
            />
          </div>
        </div>
      )}

      {/* MODAL PRESTAÇÃO DE CONTAS */}
      {showPrestacaoModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Prestação de Contas · {periodoLabel}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compartilhe com os associados no WhatsApp, imagem PNG ou PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrestacaoModal(false)}
                className="p-1.5 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <pre className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap font-sans max-h-60 overflow-y-auto">
              {buildPrestacaoContasWhatsApp(prestacaoPayload)}
            </pre>

            {pngFeedback && (
              <p className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635]">
                {pngFeedback}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      buildPrestacaoContasWhatsApp(prestacaoPayload)
                    );
                    setCopiedWhats(true);
                    setTimeout(() => setCopiedWhats(false), 2500);
                  } catch {
                    // ignore
                  }
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedWhats ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedWhats ? 'Copiado!' : 'Copiar WhatsApp'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const res = await gerarPrestacaoContasPNG(prestacaoPayload);
                  setPngFeedback(
                    res.shared
                      ? 'Imagem compartilhada!'
                      : res.downloaded
                      ? 'Imagem PNG baixada!'
                      : ''
                  );
                  setTimeout(() => setPngFeedback(''), 3000);
                }}
                className="min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-[#112E2B] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-[#A3E635]" />
                <span>Baixar / Enviar PNG</span>
              </button>

              <button
                type="button"
                onClick={() => imprimirPrestacaoContasPDF(prestacaoPayload)}
                className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir / PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
