import { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Gavel,
  Scale,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import {
  Associado,
  DecisaoMultaComissao,
  DecisaoSuspensaoComissao,
  HistoricoDecisaoDisciplinar,
  NivelAcesso,
  ProcessoDisciplinarAnual,
  ResultadoDisciplinarComissao,
  StatusMultaDisciplinar,
  StatusProcessoDisciplinar,
  TipoOcorrenciaDisciplinar,
} from '../types/club';
import {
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

export interface ComissaoOcorrenciaDraft {
  ano: number;
  dataIso: string;
  associadoId: string;
  origem: 'baba' | 'campeonato';
  jogoId?: string;
  eventoId?: string;
  tipoOcorrencia: TipoOcorrenciaDisciplinar;
  descricao: string;
}

export type QuickDecisionPreset =
  | 'absolvido'
  | 'advertencia'
  | 'suspensao'
  | 'multa'
  | 'suspensao_multa'
  | 'outra';

export function isProcessoNaComissao(
  proc: Pick<ProcessoDisciplinarAnual, 'status'>
): boolean {
  return proc.status === 'aguardando_comissao' || proc.status === 'em_analise';
}

export function getComissaoStatusBadgeMeta(
  status: StatusProcessoDisciplinar
): { label: string; shortLabel: string; cls: string; isPending: boolean } {
  switch (status) {
    case 'aguardando_comissao':
      return {
        label: 'Na comissão · Aguardando decisão',
        shortLabel: 'Na comissão',
        cls: 'bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/50 hover:bg-amber-400/30',
        isPending: true,
      };
    case 'em_analise':
      return {
        label: 'Na comissão · Em análise',
        shortLabel: 'Em análise',
        cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-400/40 hover:bg-sky-500/25',
        isPending: true,
      };
    case 'decidido':
      return {
        label: 'Decidido pela Comissão',
        shortLabel: 'Decidido',
        cls: 'bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635] border border-emerald-500/40 hover:bg-emerald-500/25',
        isPending: false,
      };
    case 'cumprido':
      return {
        label: 'Decidido · Cumprido',
        shortLabel: 'Cumprido',
        cls: 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] border border-[#A3E635]/50 hover:bg-[#A3E635]/30',
        isPending: false,
      };
    case 'absolvido':
      return {
        label: 'Decidido · Absolvido',
        shortLabel: 'Absolvido',
        cls: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-300/70 dark:hover:bg-slate-700',
        isPending: false,
      };
  }
}

export function getComissaoDecisaoSummary(proc: ProcessoDisciplinarAnual): {
  isPending: boolean;
  headline: string;
  details: string;
} {
  const pending = isProcessoNaComissao(proc);
  if (pending && !proc.decisaoComissao?.trim() && !proc.decididoEm) {
    return {
      isPending: true,
      headline: 'Sem decisão registrada',
      details: 'Ocorrência aguardando análise e deliberação da Comissão Disciplinar.',
    };
  }

  const inferred = inferirDecisoesProcesso(proc);
  const parts: string[] = [];

  if (!pending) {
    parts.push(getResultadoLabel(inferred.resultadoDisciplinar));
  }

  if (proc.suspensaoBabas > 0 && proc.suspensaoStatus !== 'isenta') {
    parts.push(
      `Suspensão: ${proc.suspensaoBabas} ${
        proc.suspensaoBabas === 1 ? 'baba/jogo' : 'babas/jogos'
      } (${proc.suspensaoStatus === 'cumprida' ? 'Cumprida' : 'Ativa'})`
    );
  } else if (proc.suspensaoDecisao === 'dispensada') {
    parts.push('Suspensão dispensada');
  }

  if (isMultaDisciplinarAtiva(proc)) {
    parts.push(
      `Multa ${formatBRL(proc.valorMulta || 0)} (${
        proc.statusMulta === 'pago' ? 'Pago' : 'Pendente'
      })`
    );
  } else if (proc.decisaoMulta === 'dispensada' || proc.statusMulta === 'dispensada') {
    parts.push('Multa dispensada');
  }

  const headline = proc.decisaoComissao?.trim()
    ? proc.decisaoComissao.trim()
    : pending
    ? 'Sem decisão registrada'
    : parts[0] || 'Decisão registrada pela Comissão';

  return {
    isPending: pending,
    headline,
    details: parts.join(' · '),
  };
}

interface ComissaoStatusBadgeProps {
  status: StatusProcessoDisciplinar;
  onClick?: () => void;
  compact?: boolean;
  canDecide?: boolean;
  className?: string;
}

export function ComissaoStatusBadge({
  status,
  onClick,
  compact = false,
  canDecide = false,
  className = '',
}: ComissaoStatusBadgeProps) {
  const meta = getComissaoStatusBadgeMeta(status);
  const label = compact ? meta.shortLabel : meta.label;
  const titleText = canDecide
    ? meta.isPending
      ? 'Clique para registrar a decisão da Comissão'
      : 'Clique para ver ou editar a decisão da Comissão'
    : 'Clique para ver os detalhes da Comissão';

  if (!onClick) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold ${meta.cls} ${className}`}
      >
        {meta.isPending ? (
          <Clock className="w-3 h-3 shrink-0" />
        ) : (
          <CheckCircle2 className="w-3 h-3 shrink-0" />
        )}
        <span>{label}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={titleText}
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold transition-colors cursor-pointer ${meta.cls} ${className}`}
    >
      {meta.isPending ? (
        <Clock className="w-3 h-3 shrink-0" />
      ) : (
        <CheckCircle2 className="w-3 h-3 shrink-0" />
      )}
      <span>{label}</span>
      <ChevronRight className="w-3 h-3 opacity-80 shrink-0" />
    </button>
  );
}

interface ComissaoDecisaoModalProps {
  open: boolean;
  onClose: () => void;
  processo: ProcessoDisciplinarAnual | null;
  draftOcorrencia?: ComissaoOcorrenciaDraft | null;
  atleta?: Associado | null;
  nivelAcesso: NivelAcesso;
  loggedAssociado?: Associado | null;
  onSaveProcesso?: (id: string, patch: Partial<ProcessoDisciplinarAnual>) => void;
  onCreateProcesso?: (proc: Omit<ProcessoDisciplinarAnual, 'id' | 'criadoEm'>) => void;
}

function inferQuickPreset(proc: ProcessoDisciplinarAnual | null): QuickDecisionPreset {
  if (!proc) return 'suspensao';
  const inferred = inferirDecisoesProcesso(proc);
  if (inferred.resultadoDisciplinar === 'absolvido' || proc.status === 'absolvido') {
    return 'absolvido';
  }
  if (inferred.resultadoDisciplinar === 'advertencia') {
    return 'advertencia';
  }
  const hasSusp =
    inferred.suspensaoDecisao === 'aplicada' && proc.suspensaoBabas > 0;
  const hasMulta =
    inferred.decisaoMulta === 'aplicada' && (proc.valorMulta || 0) > 0;
  if (hasSusp && hasMulta) return 'suspensao_multa';
  if (hasSusp) return 'suspensao';
  if (hasMulta) return 'multa';
  return 'outra';
}

export function ComissaoDecisaoModal({
  open,
  onClose,
  processo,
  draftOcorrencia = null,
  atleta,
  nivelAcesso,
  loggedAssociado,
  onSaveProcesso,
  onCreateProcesso,
}: ComissaoDecisaoModalProps) {
  const isDirecao = nivelAcesso === 'direcao';

  const [status, setStatus] = useState<StatusProcessoDisciplinar>('aguardando_comissao');
  const [preset, setPreset] = useState<QuickDecisionPreset>('suspensao');
  const [resultado, setResultado] =
    useState<ResultadoDisciplinarComissao>('responsavel');
  const [suspDecisao, setSuspDecisao] =
    useState<DecisaoSuspensaoComissao>('nao_aplicada');
  const [suspBabas, setSuspBabas] = useState<string>('1');
  const [suspStatus, setSuspStatus] = useState<'pendente' | 'cumprida' | 'isenta'>(
    'pendente'
  );
  const [decisaoMulta, setDecisaoMulta] =
    useState<DecisaoMultaComissao>('nao_aplicada');
  const [valorMulta, setValorMulta] = useState<string>('50');
  const [statusMulta, setStatusMulta] =
    useState<StatusMultaDisciplinar>('pendente');
  const [parecer, setParecer] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (processo) {
      const inferred = inferirDecisoesProcesso(processo);
      setStatus(processo.status);
      setPreset(inferQuickPreset(processo));
      setResultado(inferred.resultadoDisciplinar);
      setSuspDecisao(inferred.suspensaoDecisao);
      setSuspBabas(String(processo.suspensaoBabas || 1));
      setSuspStatus(processo.suspensaoStatus || 'pendente');
      setDecisaoMulta(inferred.decisaoMulta);
      setValorMulta(String(processo.valorMulta || 50));
      setStatusMulta(
        processo.statusMulta === 'pago'
          ? 'pago'
          : processo.statusMulta === 'dispensada'
          ? 'dispensada'
          : 'pendente'
      );
      setParecer(processo.decisaoComissao || '');
    } else if (draftOcorrencia) {
      setStatus('aguardando_comissao');
      setPreset('suspensao');
      setResultado('responsavel');
      setSuspDecisao('aplicada');
      setSuspBabas('1');
      setSuspStatus('pendente');
      setDecisaoMulta('nao_aplicada');
      setValorMulta('50');
      setStatusMulta('pendente');
      setParecer('');
    }
  }, [open, processo, draftOcorrencia]);

  if (!open || (!processo && !draftOcorrencia)) return null;

  const baseDataIso = processo?.dataIso || draftOcorrencia?.dataIso || getTodayIsoLocal();
  const baseOrigem = processo?.origem || draftOcorrencia?.origem || 'campeonato';
  const baseTipo = processo?.tipoOcorrencia || draftOcorrencia?.tipoOcorrencia || 'cartao_vermelho';
  const baseDescricao =
    processo?.descricao || draftOcorrencia?.descricao || 'Ocorrência disciplinar';
  const atletaNome =
    atleta?.nome ||
    (processo?.associadoId || draftOcorrencia?.associadoId || 'Atleta');

  const currentSummary = processo ? getComissaoDecisaoSummary(processo) : null;
  const currentMeta = getComissaoStatusBadgeMeta(
    processo?.status || 'aguardando_comissao'
  );

  const applyPreset = (nextPreset: QuickDecisionPreset) => {
    setPreset(nextPreset);
    setFormError(null);
    if (nextPreset === 'absolvido') {
      setResultado('absolvido');
      setStatus('absolvido');
      setSuspDecisao('nao_aplicada');
      setSuspStatus('isenta');
      setDecisaoMulta('nao_aplicada');
      return;
    }
    if (nextPreset === 'advertencia') {
      setResultado('advertencia');
      setStatus('decidido');
      setSuspDecisao('nao_aplicada');
      setDecisaoMulta('nao_aplicada');
      return;
    }
    if (nextPreset === 'suspensao') {
      setResultado('responsavel');
      setStatus('decidido');
      setSuspDecisao('aplicada');
      if (Number(suspBabas) <= 0) setSuspBabas('1');
      if (suspStatus === 'isenta') setSuspStatus('pendente');
      setDecisaoMulta('nao_aplicada');
      return;
    }
    if (nextPreset === 'multa') {
      setResultado('responsavel');
      setStatus('decidido');
      setSuspDecisao('nao_aplicada');
      setDecisaoMulta('aplicada');
      if (Number(valorMulta) <= 0) setValorMulta('50');
      if (statusMulta !== 'pago') setStatusMulta('pendente');
      return;
    }
    if (nextPreset === 'suspensao_multa') {
      setResultado('responsavel');
      setStatus('decidido');
      setSuspDecisao('aplicada');
      if (Number(suspBabas) <= 0) setSuspBabas('1');
      if (suspStatus === 'isenta') setSuspStatus('pendente');
      setDecisaoMulta('aplicada');
      if (Number(valorMulta) <= 0) setValorMulta('50');
      if (statusMulta !== 'pago') setStatusMulta('pendente');
      return;
    }
    setStatus('decidido');
  };

  const handleSave = () => {
    if (!isDirecao) return;
    setFormError(null);

    const isPendingSelected = status === 'aguardando_comissao' || status === 'em_analise';
    const suspNum =
      suspDecisao === 'aplicada' ? Math.max(1, Number(suspBabas) || 1) : 0;
    const suspStatusFinal: 'pendente' | 'cumprida' | 'isenta' =
      suspDecisao === 'aplicada'
        ? suspStatus === 'cumprida'
          ? 'cumprida'
          : 'pendente'
        : 'isenta';

    const multaAplicada = decisaoMulta === 'aplicada';
    const valorNum = multaAplicada ? Number(valorMulta) || 0 : 0;
    if (multaAplicada && valorNum <= 0) {
      setFormError('Informe um valor de multa maior que zero.');
      return;
    }

    const statusMultaFinal: StatusMultaDisciplinar =
      decisaoMulta === 'aplicada'
        ? statusMulta === 'pago'
          ? 'pago'
          : 'pendente'
        : decisaoMulta === 'dispensada'
        ? 'dispensada'
        : 'isento';

    const autorNome =
      loggedAssociado?.apelido || loggedAssociado?.nome || 'Comissão Disciplinar';
    const agoraIso = new Date().toISOString();

    const defaultParecer =
      parecer.trim() ||
      (isPendingSelected
        ? ''
        : resultado === 'absolvido'
        ? 'Jogador absolvido pela Comissão Disciplinar.'
        : resultado === 'advertencia'
        ? 'Advertência oficial registrada pela Comissão Disciplinar.'
        : suspNum > 0 && multaAplicada
        ? `Suspensão de ${suspNum} ${
            suspNum === 1 ? 'baba/jogo' : 'babas/jogos'
          } e multa de ${formatBRL(valorNum)}.`
        : suspNum > 0
        ? `Suspensão de ${suspNum} ${
            suspNum === 1 ? 'baba/jogo' : 'babas/jogos'
          }.`
        : multaAplicada
        ? `Multa disciplinar de ${formatBRL(valorNum)}.`
        : 'Deliberação registrada pela Comissão Disciplinar.');

    const historicoItem: HistoricoDecisaoDisciplinar = {
      id: `dec-${Date.now()}`,
      dataHora: agoraIso,
      autorNome,
      status,
      resultadoDisciplinar: resultado,
      decisaoMulta,
      valorMulta: valorNum,
      statusMulta: statusMultaFinal,
      suspensaoDecisao: suspDecisao,
      suspensaoBabas: suspNum,
      decisaoComissao: defaultParecer || 'Atualização de status na Comissão.',
      dispositivoRegulamentar: processo?.dispositivoRegulamentar,
    };

    if (processo && onSaveProcesso) {
      const historicoAtual = Array.isArray(processo.historicoDecisoes)
        ? processo.historicoDecisoes
        : [];
      const patch: Partial<ProcessoDisciplinarAnual> = {
        status,
        resultadoDisciplinar: resultado,
        suspensaoDecisao: suspDecisao,
        suspensaoBabas: suspNum,
        suspensaoStatus: suspStatusFinal,
        decisaoMulta,
        geraMulta: multaAplicada,
        valorMulta: valorNum,
        statusMulta: statusMultaFinal,
        decisaoComissao: defaultParecer,
        decididoPor: isPendingSelected ? processo.decididoPor : autorNome,
        decididoEm: isPendingSelected ? processo.decididoEm : agoraIso,
        historicoDecisoes: [historicoItem, ...historicoAtual],
        ...(statusMultaFinal === 'pago' && !processo.dataPagamentoMulta
          ? {
              dataPagamentoMulta: getTodayIsoLocal(),
              formaPagamentoMulta: 'Pix' as const,
            }
          : {}),
      };
      onSaveProcesso(processo.id, patch);
      onClose();
      return;
    }

    if (draftOcorrencia && onCreateProcesso) {
      onCreateProcesso({
        ano: draftOcorrencia.ano,
        dataIso: draftOcorrencia.dataIso,
        associadoId: draftOcorrencia.associadoId,
        origem: draftOcorrencia.origem,
        jogoId: draftOcorrencia.jogoId,
        eventoId: draftOcorrencia.eventoId,
        tipoOcorrencia: draftOcorrencia.tipoOcorrencia,
        descricao: draftOcorrencia.descricao,
        status,
        resultadoDisciplinar: resultado,
        suspensaoDecisao: suspDecisao,
        suspensaoBabas: suspNum,
        suspensaoStatus: suspStatusFinal,
        decisaoMulta,
        geraMulta: multaAplicada,
        valorMulta: valorNum,
        statusMulta: statusMultaFinal,
        decisaoComissao: defaultParecer,
        decididoPor: isPendingSelected ? undefined : autorNome,
        decididoEm: isPendingSelected ? undefined : agoraIso,
        historicoDecisoes: [historicoItem],
      });
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                <Gavel className="w-3.5 h-3.5" />
                <span>Decisão da Comissão</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${currentMeta.cls}`}
              >
                {currentMeta.label}
              </span>
            </div>
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white truncate">
              {atletaNome}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>{formatDataBR(baseDataIso)}</span>
              <span>·</span>
              <span>{baseOrigem === 'baba' ? 'Baba de Sábado' : 'Campeonato'}</span>
              <span>·</span>
              <span className="text-red-600 dark:text-red-300 font-semibold">
                {TIPO_OCORRENCIA_LABEL[baseTipo]}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Relato da ocorrência */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Ocorrência registrada
          </p>
          <p className="text-xs text-slate-800 dark:text-slate-200">{baseDescricao}</p>
        </div>

        {/* Resumo atual (sempre visível para Associados/Visitantes e como referência antes de editar) */}
        {currentSummary && (
          <div
            className={`p-3.5 rounded-xl border space-y-1.5 ${
              currentSummary.isPending
                ? 'bg-amber-400/10 border-amber-400/40'
                : 'bg-emerald-500/10 border-emerald-500/30'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>
                  {currentSummary.isPending
                    ? 'Situação atual na Comissão'
                    : 'Deliberação registrada'}
                </span>
              </span>
              {processo?.decididoEm && (
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  {formatDataHoraBR(processo.decididoEm)}
                </span>
              )}
            </div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              {currentSummary.headline}
            </p>
            {currentSummary.details && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {currentSummary.details}
              </p>
            )}
            {processo?.dispositivoRegulamentar && (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-[#A3E635]">
                Regra aplicada: {processo.dispositivoRegulamentar}
              </p>
            )}
            {processo?.decididoPor && !currentSummary.isPending && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Registrado por {processo.decididoPor}
              </p>
            )}
          </div>
        )}

        {!currentSummary && (
          <div className="p-3.5 rounded-xl bg-amber-400/10 border border-amber-400/40 space-y-1">
            <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
              Sem decisão registrada
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Este cartão/ocorrência da súmula ainda está aguardando avaliação formal da Comissão.
            </p>
          </div>
        )}

        {/* Formulário de decisão (apenas Diretoria) */}
        {isDirecao ? (
          <div className="space-y-3.5 pt-1 border-t border-slate-200 dark:border-emerald-900/50">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Decisão rápida da Comissão
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'absolvido', label: 'Absolvido' },
                    { id: 'advertencia', label: 'Advertência' },
                    { id: 'suspensao', label: 'Suspensão' },
                    { id: 'multa', label: 'Multa' },
                    { id: 'suspensao_multa', label: 'Suspensão + Multa' },
                    { id: 'outra', label: 'Outra deliberação' },
                  ] as Array<{ id: QuickDecisionPreset; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyPreset(item.id)}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                      preset === item.id
                        ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                        : 'bg-slate-50 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60 hover:border-[#A3E635]/60'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Status na Comissão
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as StatusProcessoDisciplinar)
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="aguardando_comissao">
                    Na comissão · Aguardando decisão
                  </option>
                  <option value="em_analise">Em análise</option>
                  <option value="decidido">Decidido</option>
                  <option value="cumprido">Cumprido</option>
                  <option value="absolvido">Absolvido</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Resultado disciplinar
                </label>
                <select
                  value={resultado}
                  onChange={(e) => {
                    const next = e.target.value as ResultadoDisciplinarComissao;
                    setResultado(next);
                    if (next === 'absolvido' && isProcessoNaComissao({ status })) {
                      setStatus('absolvido');
                    } else if (isProcessoNaComissao({ status })) {
                      setStatus('decidido');
                    }
                  }}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="absolvido">Jogador absolvido</option>
                  <option value="advertencia">Advertência oficial</option>
                  <option value="responsavel">Responsável pela infração</option>
                </select>
              </div>
            </div>

            {/* Suspensão */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
                <span>Suspensão em sábados / jogos</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={suspDecisao}
                  onChange={(e) =>
                    setSuspDecisao(e.target.value as DecisaoSuspensaoComissao)
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value="nao_aplicada">Sem suspensão</option>
                  <option value="dispensada">Dispensada pela Comissão</option>
                  <option value="aplicada">Aplicar suspensão</option>
                </select>

                {suspDecisao === 'aplicada' && (
                  <>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={suspBabas}
                      onChange={(e) => setSuspBabas(e.target.value)}
                      placeholder="Qtd sábados/jogos"
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-900 dark:text-white"
                    />
                    <select
                      value={suspStatus === 'cumprida' ? 'cumprida' : 'pendente'}
                      onChange={(e) =>
                        setSuspStatus(
                          e.target.value as 'pendente' | 'cumprida'
                        )
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    >
                      <option value="pendente">Pendente (Ativa)</option>
                      <option value="cumprida">Cumprida</option>
                    </select>
                  </>
                )}
              </div>
            </div>

            {/* Multa (independente da absolvição) */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  <Wallet className="w-3.5 h-3.5 text-amber-500" />
                  <span>Multa financeira (independente)</span>
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  Sincroniza com o Financeiro
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={decisaoMulta}
                  onChange={(e) =>
                    setDecisaoMulta(e.target.value as DecisaoMultaComissao)
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value="nao_aplicada">Sem multa (isento)</option>
                  <option value="dispensada">Dispensada pela Comissão</option>
                  <option value="aplicada">Aplicar multa</option>
                </select>

                {decisaoMulta === 'aplicada' && (
                  <>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={valorMulta}
                      onChange={(e) => setValorMulta(e.target.value)}
                      placeholder="Valor R$"
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-bold text-slate-900 dark:text-white"
                    />
                    <select
                      value={statusMulta === 'pago' ? 'pago' : 'pendente'}
                      onChange={(e) =>
                        setStatusMulta(e.target.value as StatusMultaDisciplinar)
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    >
                      <option value="pendente">Pendente no Financeiro</option>
                      <option value="pago">Já paga</option>
                    </select>
                  </>
                )}
              </div>
            </div>

            {/* Justificativa / Parecer */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Detalhes / Justificativa da Comissão
              </label>
              <textarea
                rows={3}
                value={parecer}
                onChange={(e) => setParecer(e.target.value)}
                placeholder="Ex.: Após análise do lance e conversa entre as partes, aplicada advertência..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
            </div>

            {formError && (
              <p className="text-xs font-semibold text-red-500">{formError}</p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Salvar Decisão da Comissão</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-emerald-900/50">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Somente a Diretoria pode registrar ou alterar decisões da Comissão.
            </span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold cursor-pointer shrink-0"
            >
              Fechar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
