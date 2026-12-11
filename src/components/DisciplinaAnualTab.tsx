import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Gavel,
  Plus,
  Scale,
  ScrollText,
  ShieldAlert,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Associado,
  CalendarioEvento,
  FinanceiroFormaPagamento,
  NivelAcesso,
  ProcessoDisciplinarAnual,
  StatusMultaDisciplinar,
  StatusProcessoDisciplinar,
  TipoOcorrenciaDisciplinar,
} from '../types/club';
import { formatBRL, formatDataBR, getTodayIsoLocal } from '../utils/financeiroHelpers';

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

const TIPO_LABEL: Record<TipoOcorrenciaDisciplinar, string> = {
  cartao_vermelho: 'Cartão vermelho',
  falta_grave: 'Falta grave / Agressão',
  desrespeito_arbitro: 'Desrespeito ao árbitro / Direção',
  conduta_antidesportiva: 'Conduta antidesportiva',
  outro: 'Outro motivo',
};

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

  // Julgamento da Comissão (edição inline por processo)
  const [editingProcId, setEditingProcId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<StatusProcessoDisciplinar>('decidido');
  const [editSuspBabas, setEditSuspBabas] = useState('1');
  const [editSuspStatus, setEditSuspStatus] = useState<'pendente' | 'cumprida' | 'isenta'>('pendente');
  const [editDecisao, setEditDecisao] = useState('');
  const [editGeraMulta, setEditGeraMulta] = useState(false);
  const [editValorMulta, setEditValorMulta] = useState('50');
  const [editStatusMulta, setEditStatusMulta] = useState<StatusMultaDisciplinar>('pendente');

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
      .sort((a, b) => (b.dataIso || '').localeCompare(a.dataIso || '') || b.criadoEm.localeCompare(a.criadoEm));
  }, [processosBaba, selectedYear, statusFilter]);

  const suspensosAtivos = useMemo(() => {
    return processosBaba
      .filter(
        (p) =>
          p.suspensaoStatus === 'pendente' &&
          p.suspensaoBabas > 0 &&
          p.status !== 'absolvido'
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
        .filter((p) => p.geraMulta && p.statusMulta === 'pendente' && (p.valorMulta || 0) > 0)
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

    // Garante os sábados do mês atual e dos próximos/anteriores 4 sábados
    const base = new Date();
    const dayOfWeek = base.getDay();
    const diffToSat = 6 - dayOfWeek;
    for (let offsetWeeks = -6; offsetWeeks <= 4; offsetWeeks++) {
      const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diffToSat + offsetWeeks * 7);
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
    const decidindoAgora = !newEnviarParaComissao;

    onAddProcesso({
      ano,
      dataIso,
      associadoId: newAssocId,
      origem: 'baba',
      tipoOcorrencia: newTipo,
      descricao: newDescricao.trim(),
      status: decidindoAgora ? 'decidido' : 'aguardando_comissao',
      suspensaoBabas: susp,
      suspensaoStatus: susp > 0 ? 'pendente' : 'isenta',
      decisaoComissao: decidindoAgora
        ? `${susp > 0 ? `${susp} baba(s) de suspensão` : 'Advertência'}${
            newGeraMulta && multaVal > 0 ? ` + Multa de ${formatBRL(multaVal)}` : ''
          }`
        : undefined,
      decididoPor: decidindoAgora
        ? loggedAssociado?.apelido || loggedAssociado?.nome || 'Comissão Disciplinar'
        : undefined,
      decididoEm: decidindoAgora ? new Date().toISOString() : undefined,
      geraMulta: newGeraMulta && multaVal > 0,
      valorMulta: newGeraMulta && multaVal > 0 ? Number(multaVal.toFixed(2)) : undefined,
      statusMulta: newGeraMulta && multaVal > 0 ? 'pendente' : undefined,
    });

    setNewAssocId('');
    setNewDescricao('');
    setNewSuspBabas('1');
    setNewGeraMulta(false);
    setNewValorMulta('50');
    setShowNewForm(false);
  };

  const openEditor = (p: ProcessoDisciplinarAnual) => {
    setEditingProcId(p.id);
    setEditStatus(p.status === 'aguardando_comissao' ? 'decidido' : p.status);
    setEditSuspBabas(String(p.suspensaoBabas ?? 1));
    setEditSuspStatus(p.suspensaoStatus || 'pendente');
    setEditDecisao(p.decisaoComissao || '');
    setEditGeraMulta(Boolean(p.geraMulta));
    setEditValorMulta(String(p.valorMulta ?? 50));
    setEditStatusMulta(p.statusMulta || 'pendente');
  };

  const handleSaveJulgamento = (p: ProcessoDisciplinarAnual) => {
    if (!isDirecao) return;
    const susp = editStatus === 'absolvido' ? 0 : Math.max(0, Number(editSuspBabas) || 0);
    const multaVal =
      editStatus !== 'absolvido' && editGeraMulta
        ? Math.max(0, Number(editValorMulta.replace(',', '.')) || 0)
        : 0;
    const hasMulta = multaVal > 0;
    const nextSuspStatus: ProcessoDisciplinarAnual['suspensaoStatus'] =
      editStatus === 'absolvido' || susp === 0
        ? 'isenta'
        : editStatus === 'cumprido'
        ? 'cumprida'
        : editSuspStatus === 'isenta'
        ? 'pendente'
        : editSuspStatus;

    onUpdateProcesso(p.id, {
      status: editStatus,
      suspensaoBabas: susp,
      suspensaoStatus: nextSuspStatus,
      decisaoComissao:
        editDecisao.trim() ||
        (editStatus === 'absolvido'
          ? 'Absolvido pela Comissão Disciplinar.'
          : `${susp > 0 ? `Suspensão de ${susp} baba(s)` : 'Advertência oficial'}${
              hasMulta ? ` + Multa de ${formatBRL(multaVal)}` : ''
            }.`),
      decididoPor: loggedAssociado?.apelido || loggedAssociado?.nome || 'Comissão Disciplinar',
      decididoEm: new Date().toISOString(),
      geraMulta: hasMulta,
      valorMulta: hasMulta ? Number(multaVal.toFixed(2)) : undefined,
      statusMulta: hasMulta ? editStatusMulta : undefined,
      dataPagamentoMulta:
        hasMulta && editStatusMulta === 'pago'
          ? p.dataPagamentoMulta || getTodayIsoLocal()
          : undefined,
    });
    setEditingProcId(null);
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
              Controle exclusivo dos Babas de Sábado e Quadrangulares: julgamentos da Comissão, suspensões de sábado e multas enviadas ao Financeiro. Cartões de Campeonato e Copa Vinícius Moreira seguem regras próprias na aba Campeonatos.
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
            <span>Registrar Ocorrência Disciplinar (Baba ou Campeonato)</span>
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
                {Object.entries(TIPO_LABEL).map(([k, v]) => (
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
                    <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                      Suspenso · {processo.suspensaoBabas} {processo.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {formatDataBR(processo.dataIso)} · {processo.origem === 'baba' ? 'Baba de Sábado' : 'Campeonato'} · {TIPO_LABEL[processo.tipoOcorrencia]}
                  </p>
                </div>

                {isDirecao && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProcesso(processo.id, {
                        suspensaoStatus: 'cumprida',
                        status:
                          !processo.geraMulta || processo.statusMulta !== 'pendente'
                            ? 'cumprido'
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
              onChange={(e) => setStatusFilter(e.target.value as 'todos' | StatusProcessoDisciplinar)}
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
              const meta = STATUS_META[p.status];
              const isEditing = editingProcId === p.id;
              return (
                <div
                  key={p.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.cls}`}>
                          {meta.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-[10px] font-bold">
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
                          · {TIPO_LABEL[p.tipoOcorrencia]}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300">{p.descricao}</p>

                      {p.decisaoComissao && (
                        <p className="text-xs font-semibold text-slate-800 dark:text-[#A3E635]">
                          Decisão da Comissão: {p.decisaoComissao}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                        {p.suspensaoBabas > 0 && (
                          <span
                            className={`px-2 py-0.5 rounded-lg font-bold ${
                              p.suspensaoStatus === 'pendente'
                                ? 'bg-red-500/15 text-red-600 dark:text-red-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635]'
                            }`}
                          >
                            Suspensão: {p.suspensaoBabas} {p.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'} (
                            {p.suspensaoStatus === 'pendente'
                              ? 'Pendente'
                              : p.suspensaoStatus === 'cumprida'
                              ? 'Cumprida'
                              : 'Isenta'}
                            )
                          </span>
                        )}

                        {p.geraMulta && (p.valorMulta || 0) > 0 && (
                          <span
                            className={`px-2 py-0.5 rounded-lg font-bold inline-flex items-center gap-1 ${
                              p.statusMulta === 'pago'
                                ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                                : p.statusMulta === 'isento'
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                : 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <Wallet className="w-3 h-3" />
                            <span>
                              Multa {formatBRL(p.valorMulta || 0)} ·{' '}
                              {p.statusMulta === 'pago'
                                ? `Pago ${p.dataPagamentoMulta ? `em ${formatDataBR(p.dataPagamentoMulta)}` : ''}`
                                : p.statusMulta === 'isento'
                                ? 'Isenta'
                                : 'Pendente no Financeiro'}
                            </span>
                          </span>
                        )}
                      </div>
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
                        {p.geraMulta && p.statusMulta === 'pendente' && (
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

                  {/* Painel de Julgamento da Comissão */}
                  {isEditing && isDirecao && (
                    <div className="p-3.5 rounded-xl bg-white dark:bg-[#0C2422] border border-[#A3E635]/50 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Status do processo
                          </label>
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as StatusProcessoDisciplinar)}
                            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                          >
                            <option value="aguardando_comissao">Aguardando Comissão</option>
                            <option value="em_analise">Em análise</option>
                            <option value="decidido">Decidido (Aplicar pena)</option>
                            <option value="cumprido">Cumprido</option>
                            <option value="absolvido">Absolvido</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Suspensão (Babas/Jogos)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={editSuspBabas}
                            onChange={(e) => setEditSuspBabas(e.target.value)}
                            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Situação da suspensão
                          </label>
                          <select
                            value={editSuspStatus}
                            onChange={(e) =>
                              setEditSuspStatus(
                                e.target.value as 'pendente' | 'cumprida' | 'isenta'
                              )
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                          >
                            <option value="pendente">Pendente (Ativa)</option>
                            <option value="cumprida">Cumprida</option>
                            <option value="isenta">Isenta / Sem suspensão</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Parecer / Decisão da Comissão
                        </label>
                        <input
                          type="text"
                          value={editDecisao}
                          onChange={(e) => setEditDecisao(e.target.value)}
                          placeholder="Ex.: 2 babas de suspensão e multa de R$ 50,00 pela gravidade da falta"
                          className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 min-h-[40px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editGeraMulta}
                            onChange={(e) => setEditGeraMulta(e.target.checked)}
                          />
                          <span>Gerar multa no Financeiro</span>
                        </label>
                        {editGeraMulta && (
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
                                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                Status da Multa
                              </label>
                              <select
                                value={editStatusMulta}
                                onChange={(e) =>
                                  setEditStatusMulta(e.target.value as StatusMultaDisciplinar)
                                }
                                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                              >
                                <option value="pendente">Pendente</option>
                                <option value="pago">Pago</option>
                                <option value="isento">Isento</option>
                              </select>
                            </div>
                          </>
                        )}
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
                          onClick={() => setEditingProcId(null)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
