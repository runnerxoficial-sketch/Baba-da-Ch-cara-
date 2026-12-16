import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  FileText,
  Gavel,
  History,
  Loader2,
  MessageSquareShare,
  Plus,
  Scale,
  ScrollText,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Associado,
  CalendarioEvento,
  DecisaoMultaComissao,
  DecisaoSuspensaoComissao,
  FinanceiroFormaPagamento,
  HistoricoDecisaoDisciplinar,
  NivelAcesso,
  ProcessoDisciplinarAnual,
  ResultadoDisciplinarComissao,
  StatusMultaDisciplinar,
  StatusProcessoDisciplinar,
  TipoOcorrenciaDisciplinar,
} from '../types/club';
import {
  AnaliseRegulamentoResult,
  buildComunicadoOficialDisciplinar,
  formatDataHoraBR,
  getMultaDecisaoLabel,
  getResultadoLabel,
  inferirDecisoesProcesso,
  TIPO_OCORRENCIA_LABEL,
} from '../utils/disciplinaComunicado';
import {
  formatBRL,
  formatDataBR,
  getTodayIsoLocal,
  isMultaDisciplinarAtiva,
} from '../utils/financeiroHelpers';
import {
  ComissaoDecisaoModal,
  ComissaoStatusBadge,
  isProcessoNaComissao,
} from './ComissaoDecisaoModal';

interface DisciplinaAnualTabProps {
  nivelAcesso: NivelAcesso;
  loggedAssociado: Associado | null;
  associados: Associado[];
  calendario?: CalendarioEvento[];
  processos: ProcessoDisciplinarAnual[];
  regulamentoAnual: string;
  onUpdateRegulamento: (texto: string) => void;
  onAddProcesso: (proc: Omit<ProcessoDisciplinarAnual, 'id' | 'criadoEm'>) => void;
  onUpdateProcesso: (id: string, patch: Partial<ProcessoDisciplinarAnual>) => void;
  onDeleteProcesso: (id: string) => void;
  onPayMulta: (id: string, forma: FinanceiroFormaPagamento) => void;
  onSelectAssociado: (associado: Associado) => void;
}

const STATUS_META: Record<
  StatusProcessoDisciplinar,
  { label: string; cls: string }
> = {
  aguardando_comissao: {
    label: 'Aguardando Comissão',
    cls: 'bg-amber-400/20 text-amber-700 dark:text-amber-300',
  },
  em_analise: {
    label: 'Em análise',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  decidido: {
    label: 'Decidido',
    cls: 'bg-red-500/15 text-red-600 dark:text-red-300',
  },
  cumprido: {
    label: 'Cumprido',
    cls: 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]',
  },
  absolvido: {
    label: 'Absolvido',
    cls: 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
};

function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export function DisciplinaAnualTab({
  nivelAcesso,
  loggedAssociado,
  associados,
  calendario = [],
  processos,
  regulamentoAnual,
  onUpdateRegulamento,
  onAddProcesso,
  onUpdateProcesso,
  onDeleteProcesso,
  onPayMulta,
  onSelectAssociado,
}: DisciplinaAnualTabProps) {
  const isDirecao = nivelAcesso === 'direcao';
  const currentYear = new Date().getFullYear();

  const [selectedYear, setSelectedYear] = useState<string>(String(currentYear));
  const [statusFilter, setStatusFilter] = useState<'todos' | StatusProcessoDisciplinar>('todos');
  const [showNewForm, setShowNewForm] = useState(false);

  // Novo processo
  const [newDataIso, setNewDataIso] = useState(getTodayIsoLocal());
  const [newOrigem, setNewOrigem] = useState<'baba' | 'campeonato'>('baba');
  const [newAssocId, setNewAssocId] = useState('');
  const [newTipo, setNewTipo] = useState<TipoOcorrenciaDisciplinar>('falta_grave');
  const [newDescricao, setNewDescricao] = useState('');
  const [newSuspBabas, setNewSuspBabas] = useState('1');
  const [newGeraMulta, setNewGeraMulta] = useState(false);
  const [newValorMulta, setNewValorMulta] = useState('50');
  const [newEnviarParaComissao, setNewEnviarParaComissao] = useState(true);

  // Edição do Regulamento / Regras da Comissão
  const [editingReg, setEditingReg] = useState(false);
  const [regDraft, setRegDraft] = useState(regulamentoAnual);
  const [regSavedMsg, setRegSavedMsg] = useState('');

  // Julgamento da Comissão (decisões independentes por processo)
  const [editingProcId, setEditingProcId] = useState<string | null>(null);
  const [editResultado, setEditResultado] =
    useState<ResultadoDisciplinarComissao>('responsavel');
  const [editStatus, setEditStatus] = useState<StatusProcessoDisciplinar>('decidido');
  const [editSuspDecisao, setEditSuspDecisao] =
    useState<DecisaoSuspensaoComissao>('aplicada');
  const [editSuspBabas, setEditSuspBabas] = useState('1');
  const [editSuspStatus, setEditSuspStatus] =
    useState<'pendente' | 'cumprida' | 'isenta'>('pendente');
  const [editDecisaoMulta, setEditDecisaoMulta] =
    useState<DecisaoMultaComissao>('nao_aplicada');
  const [editValorMulta, setEditValorMulta] = useState('50');
  const [editStatusMulta, setEditStatusMulta] =
    useState<StatusMultaDisciplinar>('pendente');
  const [editDecisao, setEditDecisao] = useState('');

  // Comunicado Oficial & Consulta ao Regulamento via IA
  const [openComunicadoProcId, setOpenComunicadoProcId] = useState<string | null>(null);
  const [generatingProcId, setGeneratingProcId] = useState<string | null>(null);
  const [comunicadoErrorByProc, setComunicadoErrorByProc] = useState<Record<string, string>>({});
  const [analiseExtraByProc, setAnaliseExtraByProc] = useState<
    Record<string, AnaliseRegulamentoResult>
  >({});
  const [draftTextoByProc, setDraftTextoByProc] = useState<Record<string, string>>({});
  const [editingTextoProcId, setEditingTextoProcId] = useState<string | null>(null);
  const [copiedProcId, setCopiedProcId] = useState<string | null>(null);
  const [savedComunicadoProcId, setSavedComunicadoProcId] = useState<string | null>(null);
  const [expandedHistoryByProc, setExpandedHistoryByProc] = useState<Record<string, boolean>>({});
  const [comissaoModalProcId, setComissaoModalProcId] = useState<string | null>(null);

  const assocMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);
  const sortedAssocs = useMemo(
    () =>
      associados
        .filter((a) => a.status !== 'inativo')
        .slice()
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [associados]
  );

  // Ocorrências exclusivas do ambiente Baba da Chácara (Babas de sábado e quadrangulares)
  const processosBaba = useMemo(
    () => processos.filter((p) => p.origem === 'baba'),
    [processos]
  );

  const years = useMemo(() => {
    const set = new Set<number>([currentYear]);
    processosBaba.forEach((p) => {
      if (p.ano) set.add(p.ano);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [processosBaba, currentYear]);

  const processosFiltrados = useMemo(() => {
    return processosBaba
      .filter((p) => {
        if (selectedYear !== 'todos' && String(p.ano) !== selectedYear) return false;
        if (statusFilter !== 'todos' && p.status !== statusFilter) return false;
        return true;
      })
      .sort(
        (a, b) =>
          (b.dataIso || '').localeCompare(a.dataIso || '') ||
          b.criadoEm.localeCompare(a.criadoEm)
      );
  }, [processosBaba, selectedYear, statusFilter]);

  const suspensosAtivos = useMemo(() => {
    return processosBaba
      .filter(
        (p) =>
          p.suspensaoStatus === 'pendente' &&
          p.suspensaoBabas > 0 &&
          (p.status !== 'absolvido' || p.suspensaoDecisao === 'aplicada')
      )
      .map((p) => ({
        processo: p,
        associado: assocMap.get(p.associadoId),
      }))
      .filter((item): item is { processo: ProcessoDisciplinarAnual; associado: Associado } =>
        Boolean(item.associado)
      );
  }, [processosBaba, assocMap]);

  const aguardaComissaoCount = useMemo(
    () =>
      processosBaba.filter(
        (p) => p.status === 'aguardando_comissao' || p.status === 'em_analise'
      ).length,
    [processosBaba]
  );

  const totalMultasPendentes = useMemo(
    () =>
      processosBaba
        .filter((p) => isMultaDisciplinarAtiva(p) && p.statusMulta === 'pendente')
        .reduce((acc, p) => acc + (p.valorMulta || 0), 0),
    [processosBaba]
  );

  // Datas do Calendário (eventos cadastrados + sábados recentes/próximos do ano)
  const opcoesSabadosCalendario = useMemo(() => {
    const map = new Map<string, { dataIso: string; label: string; origem: 'baba' | 'campeonato' }>();
    calendario.forEach((ev) => {
      if (!ev.dataIso) return;
      const isCamp = ev.tipo === 'rodada' || ev.tipo === 'final';
      map.set(ev.dataIso, {
        dataIso: ev.dataIso,
        label: `${formatDataBR(ev.dataIso)} — ${ev.titulo}`,
        origem: isCamp ? 'campeonato' : 'baba',
      });
    });

    const base = new Date();
    const dayOfWeek = base.getDay();
    const diffToSat = 6 - dayOfWeek;
    for (let offsetWeeks = -6; offsetWeeks <= 4; offsetWeeks++) {
      const dt = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate() + diffToSat + offsetWeeks * 7
      );
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      if (!map.has(iso)) {
        map.set(iso, {
          dataIso: iso,
          label: `${formatDataBR(iso)} — Baba de Sábado`,
          origem: 'baba',
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.dataIso.localeCompare(a.dataIso));
  }, [calendario]);

  const handleCreateProcesso = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirecao || !newAssocId || !newDescricao.trim()) return;
    const dataIso = newDataIso || getTodayIsoLocal();
    const ano = Number(dataIso.slice(0, 4)) || currentYear;
    const susp = Math.max(0, Number(newSuspBabas) || 0);
    const multaVal = newGeraMulta ? Math.max(0, Number(newValorMulta.replace(',', '.')) || 0) : 0;
    const hasMulta = newGeraMulta && multaVal > 0;
    const decidindoAgora = !newEnviarParaComissao;
    const autorNome = loggedAssociado?.apelido || loggedAssociado?.nome || 'Comissão Disciplinar';
    const nowIso = new Date().toISOString();

    const resultadoInicial: ResultadoDisciplinarComissao =
      susp > 0 ? 'responsavel' : 'advertencia';
    const decisaoMultaInicial: DecisaoMultaComissao = hasMulta ? 'aplicada' : 'nao_aplicada';
    const suspDecisaoInicial: DecisaoSuspensaoComissao =
      susp > 0 ? 'aplicada' : 'nao_aplicada';
    const decisaoTexto = decidindoAgora
      ? `${susp > 0 ? `${susp} baba(s) de suspensão` : 'Advertência oficial'}${
          hasMulta ? ` + Multa de ${formatBRL(multaVal)}` : ''
        }`
      : undefined;

    onAddProcesso({
      ano,
      dataIso,
      associadoId: newAssocId,
      origem: 'baba',
      tipoOcorrencia: newTipo,
      descricao: newDescricao.trim(),
      status: decidindoAgora ? 'decidido' : 'aguardando_comissao',
      ...(decidindoAgora ? { resultadoDisciplinar: resultadoInicial } : {}),
      suspensaoDecisao: suspDecisaoInicial,
      suspensaoBabas: susp,
      suspensaoStatus: susp > 0 ? 'pendente' : 'isenta',
      decisaoComissao: decisaoTexto,
      decididoPor: decidindoAgora ? autorNome : undefined,
      decididoEm: decidindoAgora ? nowIso : undefined,
      decisaoMulta: decisaoMultaInicial,
      geraMulta: hasMulta,
      valorMulta: hasMulta ? Number(multaVal.toFixed(2)) : undefined,
      statusMulta: hasMulta ? 'pendente' : undefined,
      ...(decidindoAgora
        ? {
            historicoDecisoes: [
              {
                id: `hist-${Date.now()}`,
                dataHora: nowIso,
                autorNome,
                status: 'decidido',
                resultadoDisciplinar: resultadoInicial,
                decisaoMulta: decisaoMultaInicial,
                valorMulta: hasMulta ? Number(multaVal.toFixed(2)) : undefined,
                statusMulta: hasMulta ? 'pendente' : undefined,
                suspensaoDecisao: suspDecisaoInicial,
                suspensaoBabas: susp,
                decisaoComissao: decisaoTexto || '',
              },
            ],
          }
        : {}),
    });

    setNewAssocId('');
    setNewDescricao('');
    setNewSuspBabas('1');
    setNewGeraMulta(false);
    setNewValorMulta('50');
    setShowNewForm(false);
  };

  const openEditor = (p: ProcessoDisciplinarAnual) => {
    const inferred = inferirDecisoesProcesso(p);
    setEditingProcId(p.id);
    setEditResultado(inferred.resultadoDisciplinar);
    setEditStatus(
      p.status === 'aguardando_comissao'
        ? inferred.resultadoDisciplinar === 'absolvido'
          ? 'absolvido'
          : 'decidido'
        : p.status
    );
    setEditSuspDecisao(inferred.suspensaoDecisao);
    setEditSuspBabas(String(p.suspensaoBabas > 0 ? p.suspensaoBabas : 1));
    setEditSuspStatus(
      p.suspensaoStatus && p.suspensaoStatus !== 'isenta' ? p.suspensaoStatus : 'pendente'
    );
    setEditDecisaoMulta(inferred.decisaoMulta);
    setEditValorMulta(String(p.valorMulta && p.valorMulta > 0 ? p.valorMulta : 50));
    setEditStatusMulta(
      p.statusMulta === 'pago' || p.statusMulta === 'pendente' ? p.statusMulta : 'pendente'
    );
    setEditDecisao(p.decisaoComissao || '');
  };

  const handleResultadoChange = (novoRes: ResultadoDisciplinarComissao) => {
    setEditResultado(novoRes);
    if (novoRes === 'absolvido') {
      setEditStatus('absolvido');
    } else if (editStatus === 'absolvido' || editStatus === 'aguardando_comissao') {
      setEditStatus('decidido');
    }
  };

  const buildJulgamentoPatch = (p: ProcessoDisciplinarAnual): Partial<ProcessoDisciplinarAnual> => {
    const autorNome = loggedAssociado?.apelido || loggedAssociado?.nome || 'Comissão Disciplinar';
    const nowIso = new Date().toISOString();

    // Suspensão é decidida separadamente pela Comissão
    const suspNum =
      editSuspDecisao === 'aplicada' ? Math.max(1, Number(editSuspBabas) || 1) : 0;
    const nextSuspStatus: ProcessoDisciplinarAnual['suspensaoStatus'] =
      editSuspDecisao !== 'aplicada' || suspNum === 0
        ? 'isenta'
        : editStatus === 'cumprido'
        ? 'cumprida'
        : editSuspStatus === 'isenta'
        ? 'pendente'
        : editSuspStatus;

    // Multa é totalmente independente do resultado disciplinar (pode ser aplicada mesmo se absolvido, ou dispensada mesmo se responsável)
    const parsedValor = Math.max(0, Number(editValorMulta.replace(',', '.')) || 0);
    const multaAplicada = editDecisaoMulta === 'aplicada' && parsedValor > 0;
    const valorMultaFinal = multaAplicada ? Number(parsedValor.toFixed(2)) : undefined;
    const statusMultaFinal: StatusMultaDisciplinar =
      editDecisaoMulta === 'aplicada' && multaAplicada
        ? editStatusMulta === 'pago'
          ? 'pago'
          : 'pendente'
        : editDecisaoMulta === 'dispensada'
        ? 'dispensada'
        : 'isento';

    const partesResumo: string[] = [getResultadoLabel(editResultado)];
    if (editSuspDecisao === 'aplicada' && suspNum > 0) {
      partesResumo.push(`Suspensão de ${suspNum} ${suspNum === 1 ? 'baba' : 'babas'}`);
    } else if (editSuspDecisao === 'dispensada') {
      partesResumo.push('Suspensão dispensada pela Comissão');
    }
    partesResumo.push(getMultaDecisaoLabel(editDecisaoMulta, valorMultaFinal));

    const decisaoTexto = editDecisao.trim() || `${partesResumo.join(' · ')}.`;

    const historyEntry: HistoricoDecisaoDisciplinar = {
      id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      dataHora: nowIso,
      autorNome,
      status: editStatus,
      resultadoDisciplinar: editResultado,
      decisaoMulta: editDecisaoMulta,
      valorMulta: valorMultaFinal,
      statusMulta: statusMultaFinal,
      suspensaoDecisao: editSuspDecisao,
      suspensaoBabas: suspNum,
      decisaoComissao: decisaoTexto,
      dispositivoRegulamentar: p.dispositivoRegulamentar,
    };

    const historicoAnterior = Array.isArray(p.historicoDecisoes) ? p.historicoDecisoes : [];

    return {
      status: editStatus,
      resultadoDisciplinar: editResultado,
      suspensaoDecisao: editSuspDecisao,
      suspensaoBabas: suspNum,
      suspensaoStatus: nextSuspStatus,
      decisaoComissao: decisaoTexto,
      decididoPor: autorNome,
      decididoEm: nowIso,
      decisaoMulta: editDecisaoMulta,
      geraMulta: multaAplicada,
      valorMulta: valorMultaFinal,
      statusMulta: statusMultaFinal,
      dataPagamentoMulta:
        multaAplicada && statusMultaFinal === 'pago'
          ? p.dataPagamentoMulta || getTodayIsoLocal()
          : undefined,
      historicoDecisoes: [historyEntry, ...historicoAnterior].slice(0, 25),
    };
  };

  const handleSaveJulgamento = (p: ProcessoDisciplinarAnual): ProcessoDisciplinarAnual | null => {
    if (!isDirecao) return null;
    const patch = buildJulgamentoPatch(p);
    onUpdateProcesso(p.id, patch);
    setEditingProcId(null);
    return { ...p, ...patch };
  };

  const handleGerarComunicadoOficial = async (processoAtual: ProcessoDisciplinarAnual) => {
    if (!isDirecao) return;
    const assoc = assocMap.get(processoAtual.associadoId);
    const atletaNome = assoc?.nome || `Atleta (${processoAtual.associadoId})`;
    const inferred = inferirDecisoesProcesso(processoAtual);

    setGeneratingProcId(processoAtual.id);
    setComunicadoErrorByProc((prev) => {
      const next = { ...prev };
      delete next[processoAtual.id];
      return next;
    });

    try {
      const resp = await fetch('/api/disciplina/analisar-regulamento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regulamentoAnual,
          ocorrencia: {
            atletaNome,
            dataIso: processoAtual.dataIso,
            origem: processoAtual.origem,
            tipoOcorrencia:
              TIPO_OCORRENCIA_LABEL[processoAtual.tipoOcorrencia] || processoAtual.tipoOcorrencia,
            descricao: processoAtual.descricao,
            resultadoDisciplinar: getResultadoLabel(inferred.resultadoDisciplinar),
            decisaoMulta: getMultaDecisaoLabel(
              inferred.decisaoMulta,
              processoAtual.valorMulta
            ),
            valorMulta: processoAtual.valorMulta || 0,
            suspensaoDecisao: inferred.suspensaoDecisao,
            suspensaoBabas: processoAtual.suspensaoBabas,
            decisaoComissao: processoAtual.decisaoComissao || '',
          },
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        analise?: AnaliseRegulamentoResult;
      };

      if (!resp.ok || !data.ok || !data.analise) {
        setComunicadoErrorByProc((prev) => ({
          ...prev,
          [processoAtual.id]:
            data.message ||
            'Não foi possível consultar o regulamento automaticamente. Verifique a conexão e tente novamente.',
        }));
        setOpenComunicadoProcId(processoAtual.id);
        return;
      }

      const analise = data.analise;
      const textoComunicado = buildComunicadoOficialDisciplinar({
        processo: processoAtual,
        atletaNome,
        analise,
      });

      const autorComunicado =
        loggedAssociado?.apelido || loggedAssociado?.nome || 'Comissão Disciplinar';
      const nowIso = new Date().toISOString();

      setAnaliseExtraByProc((prev) => ({ ...prev, [processoAtual.id]: analise }));
      setDraftTextoByProc((prev) => ({ ...prev, [processoAtual.id]: textoComunicado }));
      setOpenComunicadoProcId(processoAtual.id);
      setEditingTextoProcId(null);

      onUpdateProcesso(processoAtual.id, {
        dispositivoRegulamentar: analise.dispositivoRegulamentar,
        fundamentacaoRegulamento: analise.explicacaoAplicacao,
        ressalvaComissao: analise.haDuvidaParaComissao ? analise.ressalvaComissao : undefined,
        comunicadoTexto: textoComunicado,
        comunicadoGeradoEm: nowIso,
        comunicadoGeradoPor: autorComunicado,
      });
    } catch {
      setComunicadoErrorByProc((prev) => ({
        ...prev,
        [processoAtual.id]:
          'Falha de rede ao consultar o regulamento no servidor. Tente novamente.',
      }));
      setOpenComunicadoProcId(processoAtual.id);
    } finally {
      setGeneratingProcId(null);
    }
  };

  const handleMontarSemIaFallback = (p: ProcessoDisciplinarAnual) => {
    const assoc = assocMap.get(p.associadoId);
    const atletaNome = assoc?.nome || `Atleta (${p.associadoId})`;
    const texto = buildComunicadoOficialDisciplinar({
      processo: p,
      atletaNome,
      analise: {
        dispositivoRegulamentar:
          p.dispositivoRegulamentar || 'Regulamento Anual vigente (análise manual da Comissão)',
        explicacaoAplicacao:
          p.fundamentacaoRegulamento ||
          'Comunicado montado manualmente pela Comissão com base no Regulamento Anual vigente.',
      },
    });
    setDraftTextoByProc((prev) => ({ ...prev, [p.id]: texto }));
    setComunicadoErrorByProc((prev) => {
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
    setOpenComunicadoProcId(p.id);
    setEditingTextoProcId(p.id);
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e KPIs */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#A3E635]/15 border border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-extrabold uppercase tracking-wider mb-1">
              Ambiente 1 · Baba da Chácara
            </span>
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Disciplina Anual do Baba &amp; Comissão</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Controle exclusivo dos Babas de Sábado e Quadrangulares: julgamentos da Comissão com decisões independentes, comunicados oficiais com consulta ao regulamento e multas aplicadas enviadas ao Financeiro.
            </p>
          </div>
          {isDirecao && (
            <button
              type="button"
              onClick={() => setShowNewForm(!showNewForm)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{showNewForm ? 'Cancelar' : 'Nova Ocorrência'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/35">
            <div className="text-[11px] font-bold uppercase text-red-600 dark:text-red-300">
              Suspensos para o Próximo Baba
            </div>
            <div className="font-display text-2xl font-extrabold text-red-600 dark:text-red-300 tabular-nums mt-1">
              {suspensosAtivos.length}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/35">
            <div className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">
              Aguardando Comissão
            </div>
            <div className="font-display text-2xl font-extrabold text-amber-600 dark:text-amber-300 tabular-nums mt-1">
              {aguardaComissaoCount}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/60">
            <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Multas Pendentes (Financeiro)
            </div>
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
              {formatBRL(totalMultasPendentes)}
            </div>
          </div>
        </div>
      </div>

      {/* Formulário Nova Ocorrência (Direção) */}
      {showNewForm && isDirecao && (
        <form
          onSubmit={handleCreateProcesso}
          className="bg-white dark:bg-[#0C2422] border-2 border-[#A3E635]/60 rounded-2xl p-4 sm:p-5 space-y-3"
        >
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Gavel className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
            <span>Registrar Ocorrência Disciplinar (Baba de Sábado)</span>
          </h2>
          {opcoesSabadosCalendario.length > 0 && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Vincular a Sábado de Baba / Data do Calendário
              </label>
              <select
                value={opcoesSabadosCalendario.some((o) => o.dataIso === newDataIso) ? newDataIso : ''}
                onChange={(e) => {
                  const found = opcoesSabadosCalendario.find((o) => o.dataIso === e.target.value);
                  if (found) {
                    setNewDataIso(found.dataIso);
                    setNewOrigem(found.origem);
                  }
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              >
                <option value="">Escolher sábado do calendário ou informar data abaixo...</option>
                {opcoesSabadosCalendario.map((opt) => (
                  <option key={opt.dataIso} value={opt.dataIso}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Data do ocorrido
              </label>
              <input
                type="date"
                required
                value={newDataIso}
                onChange={(e) => setNewDataIso(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Ambiente / Competição
              </label>
              <input
                type="text"
                readOnly
                value={`Baba de Sábado (${newOrigem === 'campeonato' ? 'Baba da Chácara' : 'Baba da Chácara'})`}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-100 dark:bg-[#071716]/60 text-xs font-bold text-slate-700 dark:text-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Atleta
              </label>
              <select
                required
                value={newAssocId}
                onChange={(e) => setNewAssocId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              >
                <option value="">Selecione o jogador...</option>
                {sortedAssocs.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome} ({a.apelido})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Tipo de ocorrência
              </label>
              <select
                value={newTipo}
                onChange={(e) => setNewTipo(e.target.value as TipoOcorrenciaDisciplinar)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              >
                {Object.entries(TIPO_OCORRENCIA_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Relato do ocorrido
            </label>
            <textarea
              rows={2}
              required
              value={newDescricao}
              onChange={(e) => setNewDescricao(e.target.value)}
              placeholder="Descreva o lance, discussão ou infração para análise da Comissão..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Suspensão inicial (Babas/Jogos)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={newSuspBabas}
                onChange={(e) => setNewSuspBabas(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newGeraMulta}
                  onChange={(e) => setNewGeraMulta(e.target.checked)}
                />
                <span>Aplicar multa financeira</span>
              </label>
              {newGeraMulta && (
                <input
                  type="number"
                  min={1}
                  step="1"
                  value={newValorMulta}
                  onChange={(e) => setNewValorMulta(e.target.value)}
                  placeholder="Valor R$"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                />
              )}
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={newEnviarParaComissao}
                onChange={(e) => setNewEnviarParaComissao(e.target.checked)}
              />
              <span>Deixar pendente na Comissão para julgamento</span>
            </label>
          </div>

          <button
            type="submit"
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
          >
            Registrar Ocorrência
          </button>
        </form>
      )}

      {/* Jogadores Suspensos no Momento */}
      <div className="bg-white dark:bg-[#0C2422] border border-red-500/45 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-red-600 dark:text-red-300 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5" />
            <span>Jogadores Suspensos no Momento ({suspensosAtivos.length})</span>
          </h2>
        </div>

        {suspensosAtivos.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nenhum atleta com suspensão disciplinar pendente para o próximo Baba ou jogo.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {suspensosAtivos.map(({ processo, associado }) => (
              <div
                key={processo.id}
                className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectAssociado(associado)}
                      className="text-sm font-bold text-slate-900 dark:text-white hover:underline cursor-pointer"
                    >
                      {associado.nome}
                    </button>
                    <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10px] font-bold">
                      Suspenso · {processo.suspensaoBabas}{' '}
                      {processo.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {formatDataBR(processo.dataIso)} ·{' '}
                    {processo.origem === 'baba' ? 'Baba de Sábado' : 'Campeonato'} ·{' '}
                    {TIPO_OCORRENCIA_LABEL[processo.tipoOcorrencia]}
                  </p>
                </div>

                {isDirecao && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProcesso(processo.id, {
                        suspensaoStatus: 'cumprida',
                        status:
                          !isMultaDisciplinarAtiva(processo) ||
                          processo.statusMulta !== 'pendente'
                            ? processo.status === 'absolvido'
                              ? 'absolvido'
                              : 'cumprido'
                            : processo.status,
                      })
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Marcar cumprida</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Regras da Comissão & Regulamento Anual */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
            <span>Regulamento Exclusivo — Baba da Chácara (Anual)</span>
          </h2>
          {isDirecao && (
            <button
              type="button"
              onClick={() => {
                setRegDraft(regulamentoAnual);
                setEditingReg(!editingReg);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{editingReg ? 'Fechar edição' : 'Editar Regras da Comissão'}</span>
            </button>
          )}
        </div>

        {editingReg && isDirecao ? (
          <div className="space-y-2.5">
            <textarea
              rows={7}
              value={regDraft}
              onChange={(e) => setRegDraft(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white leading-relaxed"
            />
            <button
              type="button"
              onClick={() => {
                onUpdateRegulamento(regDraft);
                setEditingReg(false);
                setRegSavedMsg('Regras da Comissão atualizadas ✔');
                setTimeout(() => setRegSavedMsg(''), 3500);
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
            >
              Salvar Regras da Comissão
            </button>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
            {regulamentoAnual}
          </div>
        )}
        {regSavedMsg && (
          <p className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635]">{regSavedMsg}</p>
        )}
      </div>

      {/* Histórico e Julgamentos da Comissão */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Processos &amp; Julgamentos da Comissão ({processosFiltrados.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value="todos">Todos os anos</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  Ano {y}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'todos' | StatusProcessoDisciplinar)
              }
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value="todos">Todos os status</option>
              <option value="aguardando_comissao">Aguardando Comissão</option>
              <option value="em_analise">Em análise</option>
              <option value="decidido">Decidido</option>
              <option value="cumprido">Cumprido</option>
              <option value="absolvido">Absolvido</option>
            </select>
          </div>
        </div>

        {processosFiltrados.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Nenhuma ocorrência disciplinar registrada com os filtros selecionados.
          </div>
        ) : (
          <div className="space-y-3">
            {processosFiltrados.map((p) => {
              const assoc = assocMap.get(p.associadoId);
              const isEditing = editingProcId === p.id;
              const isGenerating = generatingProcId === p.id;
              const isComunicadoOpen = openComunicadoProcId === p.id;
              const isEditingTexto = editingTextoProcId === p.id;
              const inferred = inferirDecisoesProcesso(p);
              const multaAtiva = isMultaDisciplinarAtiva(p);
              const pNaComissao = isProcessoNaComissao(p);
              const processoJulgado =
                Boolean(p.decididoEm) ||
                p.status === 'decidido' ||
                p.status === 'cumprido' ||
                p.status === 'absolvido';
              const comunicadoTextoAtual =
                draftTextoByProc[p.id] ?? p.comunicadoTexto ?? '';
              const analiseAtual = analiseExtraByProc[p.id];
              const errorComunicado = comunicadoErrorByProc[p.id];
              const historicoLista = Array.isArray(p.historicoDecisoes)
                ? p.historicoDecisoes
                : [];
              const historyExpanded = Boolean(expandedHistoryByProc[p.id]);

              return (
                <div
                  key={p.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <ComissaoStatusBadge
                          status={p.status}
                          canDecide={isDirecao}
                          onClick={() => setComissaoModalProcId(p.id)}
                        />
                        <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-[10px] font-bold">
                          {p.origem === 'baba' ? 'Baba de Sábado' : 'Campeonato'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {formatDataBR(p.dataIso)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {assoc ? (
                          <button
                            type="button"
                            onClick={() => onSelectAssociado(assoc)}
                            className="font-display text-sm font-bold text-slate-900 dark:text-white hover:underline cursor-pointer"
                          >
                            {assoc.nome}
                          </button>
                        ) : (
                          <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                            Atleta ({p.associadoId})
                          </span>
                        )}
                        <span className="text-xs font-semibold text-red-600 dark:text-red-300">
                          · {TIPO_OCORRENCIA_LABEL[p.tipoOcorrencia]}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300">{p.descricao}</p>

                      {p.decisaoComissao ? (
                        <p className="text-xs font-semibold text-slate-800 dark:text-[#A3E635]">
                          Decisão da Comissão: {p.decisaoComissao}
                        </p>
                      ) : pNaComissao ? (
                        <button
                          type="button"
                          onClick={() => setComissaoModalProcId(p.id)}
                          className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer text-left"
                        >
                          Sem decisão registrada · Clique para {isDirecao ? 'decidir' : 'ver detalhes'}
                        </button>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                        {processoJulgado && (
                          <span className="px-2 py-0.5 rounded-lg font-bold bg-slate-200/80 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200">
                            Resultado: {getResultadoLabel(inferred.resultadoDisciplinar)}
                          </span>
                        )}

                        {p.suspensaoBabas > 0 ? (
                          <span
                            className={`px-2 py-0.5 rounded-lg font-bold ${
                              p.suspensaoStatus === 'pendente'
                                ? 'bg-red-500/15 text-red-600 dark:text-red-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635]'
                            }`}
                          >
                            Suspensão: {p.suspensaoBabas}{' '}
                            {p.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'} (
                            {p.suspensaoStatus === 'pendente'
                              ? 'Pendente'
                              : p.suspensaoStatus === 'cumprida'
                              ? 'Cumprida'
                              : 'Isenta'}
                            )
                          </span>
                        ) : p.suspensaoDecisao === 'dispensada' ? (
                          <span className="px-2 py-0.5 rounded-lg font-bold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            Suspensão dispensada pela Comissão
                          </span>
                        ) : null}

                        {multaAtiva ? (
                          <span
                            className={`px-2 py-0.5 rounded-lg font-bold inline-flex items-center gap-1 ${
                              p.statusMulta === 'pago'
                                ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                                : 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <Wallet className="w-3 h-3" />
                            <span>
                              Multa {formatBRL(p.valorMulta || 0)} ·{' '}
                              {p.statusMulta === 'pago'
                                ? `Pago ${p.dataPagamentoMulta ? `em ${formatDataBR(p.dataPagamentoMulta)}` : ''}`
                                : 'Pendente no Financeiro'}
                            </span>
                          </span>
                        ) : p.decisaoMulta === 'dispensada' || p.statusMulta === 'dispensada' ? (
                          <span className="px-2 py-0.5 rounded-lg font-bold inline-flex items-center gap-1 bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <Wallet className="w-3 h-3" />
                            <span>Multa dispensada pela Comissão</span>
                          </span>
                        ) : processoJulgado ? (
                          <span className="px-2 py-0.5 rounded-lg font-bold inline-flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                            <Wallet className="w-3 h-3" />
                            <span>Sem multa (isento)</span>
                          </span>
                        ) : null}
                      </div>

                      {/* Metadados de auditoria: regra utilizada, quem julgou e data */}
                      {(p.dispositivoRegulamentar || p.decididoPor || p.decididoEm) && (
                        <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {p.dispositivoRegulamentar && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-[#A3E635] font-semibold">
                              <BookOpenCheck className="w-3.5 h-3.5" />
                              <span>Regra: {p.dispositivoRegulamentar}</span>
                            </span>
                          )}
                          {(p.decididoPor || p.decididoEm) && (
                            <span>
                              Julgado por <strong className="text-slate-700 dark:text-slate-200">{p.decididoPor || 'Comissão Disciplinar'}</strong>
                              {p.decididoEm ? ` em ${formatDataHoraBR(p.decididoEm)}` : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {isDirecao && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingProcId(null) : openEditor(p))}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-800 dark:text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Gavel className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                          <span>{isEditing ? 'Fechar' : 'Analisar / Decidir'}</span>
                        </button>

                        {processoJulgado && (
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => handleGerarComunicadoOficial(p)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {isGenerating ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isGenerating
                                ? 'Consultando regulamento...'
                                : 'GERAR COMUNICADO OFICIAL'}
                            </span>
                          </button>
                        )}

                        {p.comunicadoTexto && !isComunicadoOpen && (
                          <button
                            type="button"
                            onClick={() => setOpenComunicadoProcId(p.id)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Ver Comunicado</span>
                          </button>
                        )}

                        {multaAtiva && p.statusMulta === 'pendente' && (
                          <button
                            type="button"
                            onClick={() => onPayMulta(p.id, 'Pix')}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Pagar Multa (Pix)</span>
                          </button>
                        )}

                        <button
                          type="button"
                          aria-label="Excluir ocorrência"
                          onClick={() => onDeleteProcesso(p.id)}
                          className="min-h-[38px] min-w-[38px] rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-500 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Histórico de decisões anteriores */}
                  {historicoLista.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHistoryByProc((prev) => ({
                            ...prev,
                            [p.id]: !prev[p.id],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>Histórico de decisões ({historicoLista.length})</span>
                        {historyExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {historyExpanded && (
                        <div className="mt-2 space-y-1.5 pl-3 border-l-2 border-emerald-800/40">
                          {historicoLista.map((h) => (
                            <div
                              key={h.id}
                              className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 text-[11px] space-y-0.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                                <span className="font-bold text-slate-700 dark:text-slate-200">
                                  {h.autorNome}
                                </span>
                                <span className="font-mono">{formatDataHoraBR(h.dataHora)}</span>
                              </div>
                              <p className="text-slate-700 dark:text-slate-200">
                                {h.decisaoComissao}
                              </p>
                              <p className="text-slate-500 dark:text-slate-400">
                                {h.resultadoDisciplinar
                                  ? getResultadoLabel(h.resultadoDisciplinar)
                                  : STATUS_META[h.status]?.label}{' '}
                                ·{' '}
                                {h.decisaoMulta
                                  ? getMultaDecisaoLabel(h.decisaoMulta, h.valorMulta)
                                  : 'Multa não informada'}{' '}
                                · Suspensão: {h.suspensaoBabas}{' '}
                                {h.suspensaoBabas === 1 ? 'baba' : 'babas'}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Painel de Julgamento da Comissão (Decisões Independentes) */}
                  {isEditing && isDirecao && (
                    <div className="p-4 rounded-xl bg-white dark:bg-[#0C2422] border border-[#A3E635]/50 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                          Decisão da Comissão — Critérios Independentes
                        </h3>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Multa e suspensão podem ser definidas separadamente da absolvição ou responsabilização.
                        </span>
                      </div>

                      {/* A) Resultado Disciplinar + Status */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            A) Resultado disciplinar
                          </label>
                          <select
                            value={editResultado}
                            onChange={(e) =>
                              handleResultadoChange(e.target.value as ResultadoDisciplinarComissao)
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-semibold text-slate-900 dark:text-white"
                          >
                            <option value="absolvido">Jogador absolvido</option>
                            <option value="responsavel">
                              Jogador considerado responsável pela infração
                            </option>
                            <option value="advertencia">Advertência (quando cabível)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Status do processo
                          </label>
                          <select
                            value={editStatus}
                            onChange={(e) =>
                              setEditStatus(e.target.value as StatusProcessoDisciplinar)
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                          >
                            <option value="aguardando_comissao">Aguardando Comissão</option>
                            <option value="em_analise">Em análise</option>
                            <option value="decidido">Decidido</option>
                            <option value="cumprido">Cumprido</option>
                            <option value="absolvido">Absolvido</option>
                          </select>
                        </div>
                      </div>

                      {/* B) Decisão sobre Multa (Independente) */}
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              B) Decisão sobre multa (independente)
                            </label>
                            <select
                              value={editDecisaoMulta}
                              onChange={(e) =>
                                setEditDecisaoMulta(e.target.value as DecisaoMultaComissao)
                              }
                              className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-semibold text-slate-900 dark:text-white"
                            >
                              <option value="nao_aplicada">Multa não aplicada (isento)</option>
                              <option value="dispensada">Multa dispensada pela Comissão</option>
                              <option value="aplicada">
                                Multa aplicada (lançar no Financeiro)
                              </option>
                            </select>
                          </div>

                          {editDecisaoMulta === 'aplicada' && (
                            <>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  Valor da Multa (R$)
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  step="1"
                                  value={editValorMulta}
                                  onChange={(e) => setEditValorMulta(e.target.value)}
                                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  Situação no Financeiro
                                </label>
                                <select
                                  value={editStatusMulta === 'pago' ? 'pago' : 'pendente'}
                                  onChange={(e) =>
                                    setEditStatusMulta(e.target.value as StatusMultaDisciplinar)
                                  }
                                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                                >
                                  <option value="pendente">Pendente (gera cobrança)</option>
                                  <option value="pago">Pago</option>
                                </select>
                              </div>
                            </>
                          )}
                        </div>

                        {editDecisaoMulta === 'dispensada' && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            Multa dispensada: nenhuma cobrança será gerada no Financeiro.
                          </p>
                        )}
                      </div>

                      {/* C) Suspensão (Independente) */}
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              C) Decisão sobre suspensão
                            </label>
                            <select
                              value={editSuspDecisao}
                              onChange={(e) =>
                                setEditSuspDecisao(e.target.value as DecisaoSuspensaoComissao)
                              }
                              className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-semibold text-slate-900 dark:text-white"
                            >
                              <option value="nao_aplicada">Sem suspensão aplicada</option>
                              <option value="dispensada">
                                Suspensão dispensada pela Comissão
                              </option>
                              <option value="aplicada">Aplicar suspensão de Babas</option>
                            </select>
                          </div>

                          {editSuspDecisao === 'aplicada' && (
                            <>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  Quantidade (Babas/Jogos)
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={editSuspBabas}
                                  onChange={(e) => setEditSuspBabas(e.target.value)}
                                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  Situação da suspensão
                                </label>
                                <select
                                  value={editSuspStatus === 'cumprida' ? 'cumprida' : 'pendente'}
                                  onChange={(e) =>
                                    setEditSuspStatus(
                                      e.target.value as 'pendente' | 'cumprida'
                                    )
                                  }
                                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                                >
                                  <option value="pendente">Pendente (Ativa)</option>
                                  <option value="cumprida">Cumprida</option>
                                </select>
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Parecer / Fundamentação da Comissão
                        </label>
                        <input
                          type="text"
                          value={editDecisao}
                          onChange={(e) => setEditDecisao(e.target.value)}
                          placeholder="Descreva o entendimento da Comissão (opcional; será detalhado no Comunicado Oficial)"
                          className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveJulgamento(p)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                        >
                          Salvar Decisão da Comissão
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = handleSaveJulgamento(p);
                            if (updated) {
                              void handleGerarComunicadoOficial(updated);
                            }
                          }}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Salvar e Gerar Comunicado Oficial</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingProcId(null)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Painel do Comunicado Oficial (Pré-visualização, Regra Identificada, Edição e Cópia) */}
                  {isComunicadoOpen && isDirecao && (
                    <div className="p-4 rounded-xl bg-white dark:bg-[#0C2422] border-2 border-emerald-500/50 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <MessageSquareShare className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                          <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                            Comunicado Oficial da Comissão Disciplinar
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOpenComunicadoProcId(null)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Fechar
                        </button>
                      </div>

                      {errorComunicado && (
                        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-red-700 dark:text-red-300 space-y-2">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{errorComunicado}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleMontarSemIaFallback(p)}
                            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#071716] border border-red-500/30 text-[11px] font-bold text-slate-800 dark:text-white cursor-pointer"
                          >
                            Montar rascunho manualmente (sem consulta IA)
                          </button>
                        </div>
                      )}

                      {(analiseAtual || p.dispositivoRegulamentar) && (
                        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5 text-xs">
                          <div className="font-bold text-emerald-800 dark:text-[#A3E635] flex items-center gap-1.5">
                            <BookOpenCheck className="w-4 h-4 shrink-0" />
                            <span>
                              Regra aplicada:{' '}
                              {analiseAtual?.dispositivoRegulamentar ||
                                p.dispositivoRegulamentar}
                            </span>
                          </div>
                          {analiseAtual?.trechoRegra && (
                            <p className="text-[11px] italic text-slate-600 dark:text-slate-300">
                              &ldquo;{analiseAtual.trechoRegra}&rdquo;
                            </p>
                          )}
                          {(analiseAtual?.explicacaoAplicacao || p.fundamentacaoRegulamento) && (
                            <p className="text-[11px] text-slate-700 dark:text-slate-200">
                              {analiseAtual?.explicacaoAplicacao || p.fundamentacaoRegulamento}
                            </p>
                          )}
                          {(analiseAtual?.ressalvaComissao || p.ressalvaComissao) && (
                            <div className="mt-1.5 p-2 rounded-lg bg-amber-400/15 border border-amber-400/40 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>
                                <strong>Ressalva para a Comissão:</strong>{' '}
                                {analiseAtual?.ressalvaComissao || p.ressalvaComissao}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {comunicadoTextoAtual && (
                        <>
                          {isEditingTexto ? (
                            <div className="space-y-2">
                              <textarea
                                rows={12}
                                value={comunicadoTextoAtual}
                                onChange={(e) =>
                                  setDraftTextoByProc((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.value,
                                  }))
                                }
                                className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white leading-relaxed font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateProcesso(p.id, {
                                    comunicadoTexto: comunicadoTextoAtual,
                                    comunicadoGeradoEm: new Date().toISOString(),
                                    comunicadoGeradoPor:
                                      loggedAssociado?.apelido ||
                                      loggedAssociado?.nome ||
                                      'Comissão Disciplinar',
                                  });
                                  setEditingTextoProcId(null);
                                  setSavedComunicadoProcId(p.id);
                                  setTimeout(() => setSavedComunicadoProcId(null), 2500);
                                }}
                                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                              >
                                Salvar alterações do texto
                              </button>
                            </div>
                          ) : (
                            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                              {comunicadoTextoAtual}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await copyTextToClipboard(comunicadoTextoAtual);
                                if (ok) {
                                  setCopiedProcId(p.id);
                                  setTimeout(() => setCopiedProcId(null), 2800);
                                }
                              }}
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {copiedProcId === p.id ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                              <span>
                                {copiedProcId === p.id
                                  ? 'Copiado para o WhatsApp ✔'
                                  : 'Copiar Comunicado'}
                              </span>
                            </button>

                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(comunicadoTextoAtual)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <MessageSquareShare className="w-4 h-4" />
                              <span>Compartilhar no WhatsApp</span>
                            </a>

                            <button
                              type="button"
                              onClick={() =>
                                setEditingTextoProcId(isEditingTexto ? null : p.id)
                              }
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditingTexto ? 'Pré-visualizar' : 'Editar Texto'}</span>
                            </button>

                            {savedComunicadoProcId === p.id && (
                              <span className="text-xs font-bold text-[#65A30D] dark:text-[#A3E635]">
                                Texto salvo ✔
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {(() => {
        const modalProc = comissaoModalProcId
          ? processosBaba.find((item) => item.id === comissaoModalProcId) || null
          : null;
        return (
          <ComissaoDecisaoModal
            open={Boolean(modalProc)}
            onClose={() => setComissaoModalProcId(null)}
            processo={modalProc}
            atleta={modalProc ? assocMap.get(modalProc.associadoId) || null : null}
            nivelAcesso={nivelAcesso}
            loggedAssociado={loggedAssociado}
            onSaveProcesso={onUpdateProcesso}
          />
        );
      })()}
    </div>
  );
}
