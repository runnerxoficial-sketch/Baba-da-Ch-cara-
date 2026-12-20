import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Associado,
  InscricaoCampeonatoConfig,
  InscricaoCampeonatoRegistro,
  NivelAcesso,
  PrevisaoMesCampeonato,
  StatusInscricaoCampeonato,
} from '../types/club';

type PosicaoJogador = Associado['posicao'];

interface Props {
  nivelAcesso: NivelAcesso;
  loggedAssociado?: Associado;
  isYuri: boolean;
  associados: Associado[];
  config: InscricaoCampeonatoConfig;
  inscricoes: InscricaoCampeonatoRegistro[];
  onUpdateConfig: (patch: Partial<InscricaoCampeonatoConfig>) => void;
  onSaveInscricao: (reg: InscricaoCampeonatoRegistro) => Promise<{ ok: boolean; error?: string }>;
  onDeleteInscricao: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onSelectAssociado: (a: Associado) => void;
}

const PREVISAO_LABEL: Record<PrevisaoMesCampeonato, string> = {
  junho_2027: 'Junho de 2027',
  julho_2027: 'Julho de 2027',
  ambos: 'Junho ou Julho de 2027',
};

const STATUS_LABEL: Record<StatusInscricaoCampeonato, string> = {
  confirmado: 'Confirmado',
  inscrito: 'Pré-inscrito',
  lista_espera: 'Lista de espera',
  desistiu: 'Desistiu',
};

export function InscricaoCampeonatosTab({
  nivelAcesso,
  loggedAssociado,
  isYuri,
  associados,
  config,
  inscricoes,
  onUpdateConfig,
  onSaveInscricao,
  onDeleteInscricao,
  onSelectAssociado,
}: Props) {
  const isDiretoria = nivelAcesso === 'direcao' || isYuri;

  const associadosAtivos = useMemo(
    () =>
      associados
        .filter((a) => a.status === 'ativo' && a.aprovado !== false)
        .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')),
    [associados]
  );

  const [selectedAssociadoId, setSelectedAssociadoId] = useState<string>(
    loggedAssociado?.id || ''
  );
  const selectedAssocObj = useMemo(
    () => associadosAtivos.find((a) => a.id === (loggedAssociado?.id || selectedAssociadoId)),
    [associadosAtivos, loggedAssociado, selectedAssociadoId]
  );

  const [previsaoMes, setPrevisaoMes] = useState<PrevisaoMesCampeonato>('ambos');
  const [posicaoPrincipal, setPosicaoPrincipal] = useState<PosicaoJogador>(
    selectedAssocObj?.posicao || 'Meio-campo'
  );
  const [observacao, setObservacao] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<'todos' | StatusInscricaoCampeonato>('todos');

  const [editingCfg, setEditingCfg] = useState(false);
  const [tituloDraft, setTituloDraft] = useState(config.titulo);
  const [periodoDraft, setPeriodoDraft] = useState(config.previsaoPeriodo);
  const [taxaDraft, setTaxaDraft] = useState(config.taxaPrevista || '');
  const [observacoesDraft, setObservacoesDraft] = useState(config.observacoes || '');

  const inscricoesEdicao = useMemo(
    () =>
      inscricoes
        .filter((i) => i.edicaoKey === config.edicaoKey)
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
    [inscricoes, config.edicaoKey]
  );

  const filteredList = useMemo(() => {
    if (statusFilter === 'todos') return inscricoesEdicao;
    return inscricoesEdicao.filter((i) => i.status === statusFilter);
  }, [inscricoesEdicao, statusFilter]);

  const counts = useMemo(() => {
    const ativos = inscricoesEdicao.filter((i) => i.status !== 'desistiu');
    return {
      total: ativos.length,
      confirmados: inscricoesEdicao.filter((i) => i.status === 'confirmado').length,
      junho: ativos.filter((i) => i.previsaoMes === 'junho_2027').length,
      julho: ativos.filter((i) => i.previsaoMes === 'julho_2027').length,
      ambos: ativos.filter((i) => i.previsaoMes === 'ambos').length,
    };
  }, [inscricoesEdicao]);

  const liberadaPelaDiretoria = config.liberadaPelaDiretoria === true;
  const prazoEncerrado = !liberadaPelaDiretoria || !config.aberta;

  const handleSubmit = async () => {
    const assocId = loggedAssociado?.id || selectedAssociadoId;
    const assoc = associados.find((a) => a.id === assocId);
    if (!assoc) {
      setFeedback({ type: 'err', text: 'Selecione seu nome para registrar a inscrição.' });
      return;
    }
    if (prazoEncerrado && !isDiretoria) {
      setFeedback({ type: 'err', text: 'As inscrições para 2027 estão fechadas no momento.' });
      return;
    }

    const existing = inscricoesEdicao.find((i) => i.associadoId === assoc.id);
    const nowIso = new Date().toISOString();
    const reg: InscricaoCampeonatoRegistro = {
      id: existing?.id || `insc_${config.edicaoKey}_${assoc.id}`,
      edicaoKey: config.edicaoKey,
      associadoId: assoc.id,
      associadoNome: assoc.apelido || assoc.nome,
      posicaoPrincipal,
      previsaoMes,
      status: existing?.status && existing.status !== 'desistiu' ? existing.status : 'inscrito',
      ...(observacao.trim() ? { observacao: observacao.trim().slice(0, 200) } : {}),
      criadoEm: existing?.criadoEm || nowIso,
      atualizadoEm: nowIso,
    };

    setSaving(true);
    setFeedback(null);
    try {
      const res = await onSaveInscricao(reg);
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Inscrição para ${config.previsaoPeriodo} registrada para ${reg.associadoNome}!`,
        });
        setObservacao('');
      } else {
        setFeedback({ type: 'err', text: res.error || 'Falha ao salvar inscrição.' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Banner de isolamento e período 2027 */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/12 border border-sky-500/40 text-sky-700 dark:text-sky-300 text-[11px] font-extrabold">
                <Calendar className="w-3.5 h-3.5" />
                <span>{config.previsaoPeriodo}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  prazoEncerrado
                    ? 'bg-red-500/12 border-red-500/40 text-red-600 dark:text-red-300'
                    : 'bg-emerald-500/12 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {prazoEncerrado ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{!liberadaPelaDiretoria ? 'Inscrições em breve — aguardando liberação da diretoria' : prazoEncerrado ? 'Inscrições Fechadas' : 'Inscrições Abertas'}</span>
              </span>
            </div>
            <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              {config.titulo}
            </h3>
            {config.taxaPrevista && (
              <p className="text-xs text-slate-600 dark:text-slate-300">{config.taxaPrevista}</p>
            )}
            {config.observacoes && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{config.observacoes}</p>
            )}
          </div>

          {isDiretoria && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateConfig(liberadaPelaDiretoria && config.aberta ? { aberta: false, liberadaPelaDiretoria: false } : { aberta: true, liberadaPelaDiretoria: true })}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  config.aberta
                    ? 'bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-300'
                    : 'bg-[#A3E635] text-[#071716]'
                }`}
              >
                {liberadaPelaDiretoria && config.aberta ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>{liberadaPelaDiretoria && config.aberta ? 'Fechar Inscrições' : 'Liberar Inscrições'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTituloDraft(config.titulo);
                  setPeriodoDraft(config.previsaoPeriodo);
                  setTaxaDraft(config.taxaPrevista || '');
                  setObservacoesDraft(config.observacoes || '');
                  setEditingCfg(!editingCfg);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar Edital</span>
              </button>
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl bg-[#A3E635]/10 border border-[#A3E635]/35 text-[11px] font-semibold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Este módulo prepara exclusivamente os próximos campeonatos de 2027 — não altera tabela, súmulas ou dados do 12º Campeonato em andamento.
          </span>
        </div>

        {editingCfg && isDiretoria && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-emerald-900/50 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Título da Inscrição
                </label>
                <input
                  type="text"
                  value={tituloDraft}
                  onChange={(e) => setTituloDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Previsão do Campeonato
                </label>
                <input
                  type="text"
                  value={periodoDraft}
                  onChange={(e) => setPeriodoDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Taxa Prevista (opcional)
                </label>
                <input
                  type="text"
                  value={taxaDraft}
                  onChange={(e) => setTaxaDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Orientações / Regras de Vaga
                </label>
                <input
                  type="text"
                  value={observacoesDraft}
                  onChange={(e) => setObservacoesDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateConfig({
                    titulo: tituloDraft.trim() || config.titulo,
                    previsaoPeriodo: periodoDraft.trim() || config.previsaoPeriodo,
                    taxaPrevista: taxaDraft.trim(),
                    observacoes: observacoesDraft.trim(),
                  });
                  setEditingCfg(false);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                Salvar Edital 2027
              </button>
              <button
                type="button"
                onClick={() => setEditingCfg(false)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#112E2B] text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">Inscritos Ativos</p>
            <p className="font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
              {counts.total}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">Confirmados</p>
            <p className="font-mono text-base font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
              {counts.confirmados}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">Junho/2027</p>
            <p className="font-mono text-base font-extrabold text-sky-500 tabular-nums">
              {counts.junho}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">Julho/2027</p>
            <p className="font-mono text-base font-extrabold text-sky-500 tabular-nums">
              {counts.julho}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">Junho ou Julho</p>
            <p className="font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
              {counts.ambos}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Formulário de Inscrição */}
        {!liberadaPelaDiretoria && !isDiretoria ? (
          <div className="lg:col-span-5 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-2">
            <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">Inscrições em breve</h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">Aguardando liberação da diretoria. Quando a diretoria liberar, o formulário de inscrição aparece aqui.</p>
          </div>
        ) : (
        <div className="lg:col-span-5 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
            <span>Confirmar Interesse / Inscrição 2027</span>
          </h4>

          {!loggedAssociado && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Atleta / Associado
              </label>
              <select
                value={selectedAssociadoId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedAssociadoId(nextId);
                  const found = associadosAtivos.find((a) => a.id === nextId);
                  if (found) setPosicaoPrincipal(found.posicao);
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold"
              >
                <option value="">Selecionar atleta...</option>
                {associadosAtivos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.apelido || a.nome} ({a.ehAssociadoOficial ? 'Associado' : 'Visitante'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Preferência de Mês (2027)
              </label>
              <select
                value={previsaoMes}
                onChange={(e) => setPrevisaoMes(e.target.value as PrevisaoMesCampeonato)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold"
              >
                <option value="ambos">Tanto faz (Junho ou Julho)</option>
                <option value="junho_2027">Prefiro Junho de 2027</option>
                <option value="julho_2027">Prefiro Julho de 2027</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Posição Principal
              </label>
              <select
                value={posicaoPrincipal}
                onChange={(e) => setPosicaoPrincipal(e.target.value as PosicaoJogador)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold"
              >
                <option value="Goleiro">Goleiro</option>
                <option value="Zagueiro">Zagueiro</option>
                <option value="Lateral">Lateral</option>
                <option value="Meio-campo">Meio-campo</option>
                <option value="Atacante">Atacante</option>
                <option value="Linha">Linha</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Observação (opcional)
            </label>
            <input
              type="text"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: disponibilidade de horários, camisa preferida..."
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs"
            />
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          <button
            type="button"
            disabled={saving || (prazoEncerrado && !isDiretoria)}
            onClick={handleSubmit}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <UserCheck className="w-4 h-4" />
            <span>{saving ? 'Salvando inscrição...' : 'Enviar / Atualizar Inscrição 2027'}</span>
          </button>
        </div>

        )}
        {/* Lista de Inscritos */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#A3E635]" />
              <span>Inscritos ({filteredList.length})</span>
            </h4>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'confirmado', label: 'Confirmados' },
                  { id: 'inscrito', label: 'Pré-inscritos' },
                  { id: 'lista_espera', label: 'Espera' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredList.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Nenhuma inscrição registrada nesta visão ainda.
            </p>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {filteredList.map((item) => {
                const assoc = associados.find((a) => a.id === item.associadoId);
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {assoc ? (
                          <button
                            type="button"
                            onClick={() => onSelectAssociado(assoc)}
                            className="text-xs font-extrabold text-slate-900 dark:text-white hover:underline cursor-pointer"
                          >
                            {item.associadoNome}
                          </button>
                        ) : (
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {item.associadoNome}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            item.status === 'confirmado'
                              ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                              : item.status === 'desistiu'
                              ? 'bg-red-500/15 text-red-500'
                              : 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                          }`}
                        >
                          {STATUS_LABEL[item.status]}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.posicaoPrincipal} · {PREVISAO_LABEL[item.previsaoMes]}
                        {item.observacao ? ` · "${item.observacao}"` : ''}
                      </p>
                    </div>

                    {isDiretoria && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={item.status}
                          onChange={(e) =>
                            void onSaveInscricao({
                              ...item,
                              status: e.target.value as StatusInscricaoCampeonato,
                              atualizadoEm: new Date().toISOString(),
                            })
                          }
                          aria-label={`Status de ${item.associadoNome}`}
                          className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-[11px] font-bold"
                        >
                          <option value="confirmado">Confirmado</option>
                          <option value="inscrito">Pré-inscrito</option>
                          <option value="lista_espera">Lista espera</option>
                          <option value="desistiu">Desistiu</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void onDeleteInscricao(item.id)}
                          title="Excluir inscrição"
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
