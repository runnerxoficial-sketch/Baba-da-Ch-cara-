import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  MapPin,
  Plus,
  UserX,
  Wallet,
} from 'lucide-react';
import {
  Associado,
  CompetenciaMensal,
  ConfiguracoesAssociacao,
  NivelAcesso,
  Pagamento,
  ParticipacaoMensal,
  StatusParticipacaoMensal,
} from '../types/club';

interface PagamentosTabProps {
  nivelAcesso: NivelAcesso;
  configuracoes: ConfiguracoesAssociacao;
  associados: Associado[];
  pagamentos: Pagamento[];
  competencias: CompetenciaMensal[];
  participacoesMensais: ParticipacaoMensal[];
  onUpdateConfig: (patch: Partial<ConfiguracoesAssociacao>) => void;
  onUpdateCompetencia: (id: string, patch: Partial<CompetenciaMensal>) => void;
  onUpdateParticipacao: (
    competenciaId: string,
    associadoId: string,
    patch: Partial<ParticipacaoMensal>
  ) => void;
  onAddPagamento: (novo: Omit<Pagamento, 'id'>) => void;
  onUpdatePagamento: (id: string, patch: Partial<Pagamento>) => void;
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

export function PagamentosTab({
  nivelAcesso,
  configuracoes,
  associados,
  competencias,
  participacoesMensais,
  onUpdateConfig,
  onUpdateCompetencia,
  onUpdateParticipacao,
  onSelectAssociado,
}: PagamentosTabProps) {
  const compAtiva = competencias.find((c) => c.ativa) || competencias[0];
  const [copiedPix, setCopiedPix] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState<
    'todos' | 'deixou_de_pagar' | StatusParticipacaoMensal
  >('todos');
  const [editingComp, setEditingComp] = useState(false);
  const [valorDraft, setValorDraft] = useState(String(compAtiva?.valorMensal ?? 80));
  const [sabadosDraft, setSabadosDraft] = useState(String(compAtiva?.qtdSabados ?? 4));
  const [campoDraft, setCampoDraft] = useState(compAtiva?.campoLocal || 'Chácara Alegria');
  const [pixDraft, setPixDraft] = useState(configuracoes.chavePix);
  const [obsDraft, setObsDraft] = useState(compAtiva?.observacoes || '');

  // Formulário rápido para o Associado avisar desistência do mês
  const [avisoAssocId, setAvisoAssocId] = useState('');
  const [motivoDesistencia, setMotivoDesistencia] = useState('');
  const [avisoMsg, setAvisoMsg] = useState('');

  const associadosOficiais = useMemo(
    () =>
      associados
        .filter((a) => a.ehAssociadoOficial)
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [associados]
  );

  const partMap = useMemo(() => {
    const map = new Map<string, ParticipacaoMensal>();
    if (!compAtiva) return map;
    participacoesMensais
      .filter((p) => p.competenciaId === compAtiva.id)
      .forEach((p) => map.set(p.associadoId, p));
    return map;
  }, [participacoesMensais, compAtiva]);

  const resumo = useMemo(() => {
    let pagos = 0;
    let pendentes = 0;
    let desistiram = 0;
    let cancelados = 0;
    associadosOficiais.forEach((a) => {
      const st = partMap.get(a.id)?.status ?? 'pendente';
      if (st === 'pago') pagos++;
      else if (st === 'desistiu_mes') desistiram++;
      else if (st === 'cancelado') cancelados++;
      else pendentes++;
    });
    const valor = compAtiva?.valorMensal ?? 80;
    return {
      pagos,
      pendentes,
      desistiram,
      cancelados,
      arrecadado: pagos * valor,
      previsto: (pagos + pendentes) * valor,
    };
  }, [associadosOficiais, partMap, compAtiva]);

  const inadimplentes = useMemo(() => {
    return associadosOficiais.filter((a) => {
      const st = partMap.get(a.id)?.status ?? 'pendente';
      return st === 'pendente' || st === 'participando';
    });
  }, [associadosOficiais, partMap]);

  const listaFiltrada = useMemo(() => {
    return associadosOficiais.filter((a) => {
      if (filtroStatus === 'todos') return true;
      const st = partMap.get(a.id)?.status ?? 'pendente';
      if (filtroStatus === 'deixou_de_pagar') {
        return st === 'pendente' || st === 'participando';
      }
      return st === filtroStatus;
    });
  }, [associadosOficiais, partMap, filtroStatus]);

  if (nivelAcesso !== 'direcao') {
    return null;
  }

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
      dataAviso: new Date().toISOString().slice(0, 10),
    });
    setAvisoMsg('Desistência do mês registrada! Você não entrará na cobrança desta competência.');
    setMotivoDesistencia('');
    setTimeout(() => setAvisoMsg(''), 4000);
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho Financeiro Variável + PIX */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Mensalidade Variável &amp; PIX — {compAtiva?.mesAno}</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Definida mensalmente por {configuracoes.presidente} conforme sábados e campo ({compAtiva?.campoLocal}).
            </p>
          </div>
          {nivelAcesso === 'direcao' && (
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
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{editingComp ? 'Fechar edição' : 'Configurar Mês & PIX'}</span>
            </button>
          )}
        </div>

        {editingComp && nivelAcesso === 'direcao' && compAtiva && (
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

        {/* Cards Resumo */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
            <div className="font-display text-2xl font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
              R$ {compAtiva?.valorMensal?.toFixed(2).replace('.', ',') ?? '80,00'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              {compAtiva?.qtdSabados ?? 4} sábados · {compAtiva?.campoLocal}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {resumo.pagos}/{resumo.pagos + resumo.pendentes}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Pagos ({resumo.desistiram} pausas)
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
            <div className="font-display text-2xl font-extrabold text-emerald-600 dark:text-[#A3E635] tabular-nums">
              R$ {resumo.arrecadado.toFixed(0)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Arrecadado (prev. R$ {resumo.previsto.toFixed(0)})
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/40">
            <div className="font-display text-2xl font-extrabold text-red-500 tabular-nums">
              {inadimplentes.length}
            </div>
            <div className="text-[11px] font-semibold text-red-600 dark:text-red-300 mt-0.5">
              Quem deixou de pagar
            </div>
          </div>
        </div>

        {/* Caixa PIX Rápido */}
        <div className="p-3.5 rounded-2xl bg-[#A3E635]/10 border border-[#A3E635]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
              {configuracoes.tipoChavePix}
            </p>
            <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              {configuracoes.chavePix}
            </p>
            {compAtiva?.observacoes && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {compAtiva.observacoes}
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

      {/* Aviso de Desistência / Pausa do Mês */}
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
            <option value="">Selecione seu nome (28 oficiais)...</option>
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

      {/* Controle Individual dos Associados Oficiais (Exclusivo Yuri Nogueira) */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Situação dos {associadosOficiais.length} Associados Oficiais
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'deixou_de_pagar', label: `Quem deixou de pagar (${inadimplentes.length})` },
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

        {/* Destaque exclusivo: Quem deixou de pagar */}
        {inadimplentes.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/35 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-red-600 dark:text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Quem deixou de pagar ({inadimplentes.length}) — Não pagaram {compAtiva?.mesAno}</span>
              </div>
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
          {listaFiltrada.map((a) => {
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
                    {naoPagou && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-600 dark:text-red-300">
                        Deixou de pagar
                      </span>
                    )}
                  </div>
                  {part?.motivoDesistencia && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Motivo: {part.motivoDesistencia}
                    </p>
                  )}
                </div>

                {nivelAcesso === 'direcao' && compAtiva && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateParticipacao(compAtiva.id, a.id, {
                          status: 'pago',
                          dataPagamento: new Date().toISOString().slice(0, 10),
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
  );
}
