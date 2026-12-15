import { useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
  Vote,
} from 'lucide-react';
import {
  Associado,
  EleicaoCapitaesConfig,
  NivelAcesso,
  TimeCampeonato,
  VotoEleicaoCapitao,
} from '../types/club';
import { TeamEscudo } from './TeamEscudo';

interface Props {
  nivelAcesso: NivelAcesso;
  loggedAssociado?: Associado;
  isYuri: boolean;
  associados: Associado[];
  times: TimeCampeonato[];
  config: EleicaoCapitaesConfig;
  votos: VotoEleicaoCapitao[];
  onUpdateConfig: (patch: Partial<EleicaoCapitaesConfig>) => void;
  onSubmitVoto: (voto: VotoEleicaoCapitao) => Promise<{ ok: boolean; error?: string }>;
  onDeleteVoto: (votoId: string) => Promise<{ ok: boolean; error?: string }>;
  onSelectAssociado: (a: Associado) => void;
}

export function EleicaoCapitaesTab({
  nivelAcesso,
  loggedAssociado,
  isYuri,
  associados,
  times,
  config,
  votos,
  onUpdateConfig,
  onSubmitVoto,
  onDeleteVoto,
  onSelectAssociado,
}: Props) {
  const isDiretoria = nivelAcesso === 'direcao' || isYuri;

  // Apenas associados oficiais ativos podem votar e ser votados como capitães
  const associadosOficiais = useMemo(
    () =>
      associados
        .filter((a) => a.ehAssociadoOficial && a.status === 'ativo' && a.aprovado !== false)
        .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')),
    [associados]
  );

  const oficialIds = useMemo(
    () => new Set(associadosOficiais.map((a) => a.id)),
    [associadosOficiais]
  );

  const loggedIsOficial = Boolean(loggedAssociado && oficialIds.has(loggedAssociado.id));

  const [selectedEleitorId, setSelectedEleitorId] = useState<string>(
    loggedIsOficial && loggedAssociado ? loggedAssociado.id : ''
  );
  const [selectedCandidatos, setSelectedCandidatos] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [editingCfg, setEditingCfg] = useState(false);
  const [tituloDraft, setTituloDraft] = useState(config.titulo);
  const [edicaoAlvoDraft, setEdicaoAlvoDraft] = useState(config.edicaoAlvo);
  const [vagasDraft, setVagasDraft] = useState(String(config.vagasCapitaes || 5));
  const [observacaoDraft, setObservacaoDraft] = useState(config.observacao || '');
  const [encerraDraft, setEncerraDraft] = useState(
    config.encerraEm ? config.encerraEm.slice(0, 16) : ''
  );

  const effectiveEleitorId =
    loggedIsOficial && loggedAssociado ? loggedAssociado.id : selectedEleitorId;
  const eleitorAtual = associadosOficiais.find((a) => a.id === effectiveEleitorId) || null;

  const votosEdicao = useMemo(
    () => votos.filter((v) => v.edicaoKey === config.edicaoKey && oficialIds.has(v.eleitorAssociadoId)),
    [votos, config.edicaoKey, oficialIds]
  );

  const meuVotoExistente = useMemo(
    () =>
      effectiveEleitorId
        ? votosEdicao.find((v) => v.eleitorAssociadoId === effectiveEleitorId) || null
        : null,
    [votosEdicao, effectiveEleitorId]
  );

  const prazoEncerrado = useMemo(() => {
    if (!config.aberta) return true;
    if (!config.encerraEm) return false;
    const ms = Date.parse(config.encerraEm);
    return Number.isFinite(ms) && Date.now() > ms;
  }, [config.aberta, config.encerraEm]);

  const maxVagas = Math.max(1, Math.min(10, Number(config.vagasCapitaes) || 5));

  const ranking = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of votosEdicao) {
      for (const cid of v.candidatoIds) {
        if (!oficialIds.has(cid)) continue;
        counts.set(cid, (counts.get(cid) || 0) + 1);
      }
    }
    return associadosOficiais
      .map((a) => ({
        associado: a,
        votos: counts.get(a.id) || 0,
      }))
      .sort((a, b) => {
        if (b.votos !== a.votos) return b.votos - a.votos;
        return (a.associado.apelido || a.associado.nome).localeCompare(
          b.associado.apelido || b.associado.nome,
          'pt-BR'
        );
      });
  }, [votosEdicao, associadosOficiais, oficialIds]);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return associadosOficiais;
    return associadosOficiais.filter((a) => {
      const label = `${a.apelido || ''} ${a.nome} ${a.posicao}`.toLowerCase();
      return label.includes(q);
    });
  }, [associadosOficiais, searchQuery]);

  const handleToggleCandidate = (candId: string) => {
    setFeedback(null);
    setSelectedCandidatos((prev) => {
      if (prev.includes(candId)) {
        return prev.filter((id) => id !== candId);
      }
      if (prev.length >= maxVagas) {
        return prev;
      }
      return [...prev, candId];
    });
  };

  const handleVoteSubmit = async () => {
    if (!eleitorAtual) {
      setFeedback({
        type: 'err',
        text: 'Selecione seu nome na lista de Associados Oficiais antes de votar.',
      });
      return;
    }
    if (prazoEncerrado) {
      setFeedback({ type: 'err', text: 'A votação de capitães está encerrada no momento.' });
      return;
    }
    if (meuVotoExistente) {
      setFeedback({ type: 'err', text: 'Este associado já registrou seu voto nesta edição.' });
      return;
    }
    if (selectedCandidatos.length === 0) {
      setFeedback({
        type: 'err',
        text: `Escolha pelo menos 1 e no máximo ${maxVagas} associados para capitães.`,
      });
      return;
    }
    const cleanIds = selectedCandidatos.filter((id) => oficialIds.has(id)).slice(0, maxVagas);
    if (cleanIds.length === 0) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const nowIso = new Date().toISOString();
      const voto: VotoEleicaoCapitao = {
        id: `cap_${config.edicaoKey}_${eleitorAtual.id}`,
        edicaoKey: config.edicaoKey,
        eleitorAssociadoId: eleitorAtual.id,
        eleitorNome: eleitorAtual.apelido || eleitorAtual.nome,
        candidatoIds: cleanIds,
        criadoEm: nowIso,
        atualizadoEm: nowIso,
      };
      const res = await onSubmitVoto(voto);
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Voto confirmado em tempo real para ${eleitorAtual.apelido || eleitorAtual.nome}!`,
        });
        setSelectedCandidatos([]);
      } else {
        setFeedback({ type: 'err', text: res.error || 'Falha ao gravar voto.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const showPublicRanking = config.resultadoPublicado || isDiretoria;

  return (
    <div className="space-y-4">
      {/* Cabeçalho e Regra Estrita de Associados */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#A3E635]/15 border border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-extrabold">
                <Crown className="w-3.5 h-3.5" />
                <span>Somente Associados Oficiais</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  prazoEncerrado
                    ? 'bg-red-500/12 border-red-500/40 text-red-600 dark:text-red-300'
                    : 'bg-emerald-500/12 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {prazoEncerrado ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{prazoEncerrado ? 'Votação Encerrada' : 'Votação Aberta'}</span>
              </span>
            </div>
            <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              {config.titulo}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {config.edicaoAlvo}
              {config.observacao ? ` · ${config.observacao}` : ''}
            </p>
          </div>

          {isDiretoria && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateConfig({ aberta: !config.aberta })}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  config.aberta
                    ? 'bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-300'
                    : 'bg-[#A3E635] text-[#071716]'
                }`}
              >
                {config.aberta ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>{config.aberta ? 'Encerrar Votação' : 'Reabrir Votação'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({ resultadoPublicado: !config.resultadoPublicado })
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {config.resultadoPublicado ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span>{config.resultadoPublicado ? 'Ocultar Ranking' : 'Publicar Ranking'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTituloDraft(config.titulo);
                  setEdicaoAlvoDraft(config.edicaoAlvo);
                  setVagasDraft(String(config.vagasCapitaes || 5));
                  setObservacaoDraft(config.observacao || '');
                  setEncerraDraft(config.encerraEm ? config.encerraEm.slice(0, 16) : '');
                  setEditingCfg(!editingCfg);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Configurar</span>
              </button>
            </div>
          )}
        </div>

        {/* KPIs rápidos */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Associados Aptos</p>
            <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
              {associadosOficiais.length}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Vagas de Capitão</p>
            <p className="font-mono text-lg font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
              {maxVagas}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Votos Registrados</p>
            <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
              {votosEdicao.length}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Visitantes</p>
            <p className="text-xs font-bold text-amber-600 dark:text-amber-300 mt-1">
              Não participam
            </p>
          </div>
        </div>

        {/* Formulário de Configuração Diretoria */}
        {editingCfg && isDiretoria && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-emerald-900/50 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Título da Eleição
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
                  Campeonato Alvo
                </label>
                <input
                  type="text"
                  value={edicaoAlvoDraft}
                  onChange={(e) => setEdicaoAlvoDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Qtd. de Capitães Eleitos
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={vagasDraft}
                  onChange={(e) => setVagasDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Descrição / Orientação
                </label>
                <input
                  type="text"
                  value={observacaoDraft}
                  onChange={(e) => setObservacaoDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Prazo Limite (opcional)
                </label>
                <input
                  type="datetime-local"
                  value={encerraDraft}
                  onChange={(e) => setEncerraDraft(e.target.value)}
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
                    edicaoAlvo: edicaoAlvoDraft.trim() || config.edicaoAlvo,
                    vagasCapitaes: Math.max(1, Math.min(10, Number(vagasDraft) || 5)),
                    observacao: observacaoDraft.trim() || config.observacao || '',
                    encerraEm: encerraDraft ? new Date(encerraDraft).toISOString() : null,
                  });
                  setEditingCfg(false);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                Salvar Configurações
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
      </div>

      {/* Aviso explícito caso visitante ou não oficial tente acessar */}
      {nivelAcesso === 'visitante' ? (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-800 dark:text-amber-200 font-semibold flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Perfil Visitante: esta votação de capitães é exclusiva para Associados Oficiais do Baba da Chácara.
          </span>
        </div>
      ) : nivelAcesso === 'associado' && !loggedIsOficial ? (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-800 dark:text-amber-200 font-semibold flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Seu cadastro está marcado como Visitante do Campeonato. Apenas Associados Oficiais ativos podem votar nesta eleição.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Coluna Esquerda: Cédula de Votação (Somente Associados) */}
          <div className="lg:col-span-7 bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Vote className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Cédula Oficial dos Associados</span>
              </h4>
              <span className="text-[11px] font-mono font-bold text-[#65A30D] dark:text-[#A3E635]">
                {selectedCandidatos.length}/{maxVagas} escolhidos
              </span>
            </div>

            {!loggedIsOficial && isDiretoria && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Identifique-se (somente Associados Oficiais ativos):
                </label>
                <select
                  value={selectedEleitorId}
                  onChange={(e) => {
                    setSelectedEleitorId(e.target.value);
                    setFeedback(null);
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="">Selecionar seu nome de associado...</option>
                  {associadosOficiais.map((a) => {
                    const voted = votosEdicao.some((v) => v.eleitorAssociadoId === a.id);
                    return (
                      <option key={a.id} value={a.id}>
                        {a.apelido || a.nome} ({a.nome}) {voted ? '✓ Já votou' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {eleitorAtual && meuVotoExistente ? (
              <div className="p-4 rounded-2xl bg-[#A3E635]/12 border border-[#A3E635]/40 space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900 dark:text-[#A3E635]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Voto já registrado por {eleitorAtual.apelido || eleitorAtual.nome} em{' '}
                    {new Date(meuVotoExistente.criadoEm).toLocaleDateString('pt-BR')}!
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {meuVotoExistente.candidatoIds.map((cid) => {
                    const cand = associados.find((a) => a.id === cid);
                    return (
                      <span
                        key={cid}
                        className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#071716] border border-emerald-900/40 text-xs font-bold"
                      >
                        {cand?.apelido || cand?.nome || cid}
                      </span>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar associado por nome ou posição..."
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] overflow-y-auto pr-1">
                  {filteredCandidates.map((cand) => {
                    const checked = selectedCandidatos.includes(cand.id);
                    const disabled = !checked && selectedCandidatos.length >= maxVagas;
                    const team = cand.timeId ? times.find((t) => t.id === cand.timeId) : null;
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        disabled={disabled || prazoEncerrado}
                        onClick={() => handleToggleCandidate(cand.id)}
                        className={`min-h-[48px] p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                          checked
                            ? 'bg-[#A3E635]/18 border-[#A3E635] text-slate-900 dark:text-white'
                            : 'bg-slate-50 dark:bg-[#071716]/70 border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">
                            {cand.apelido || cand.nome}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate inline-flex items-center gap-1 max-w-full">
                            {team && <TeamEscudo team={team} size="2xs" />}
                            <span className="truncate">
                              {cand.posicao}
                              {team ? ` · ${team.nomeTime}` : ''}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                            checked
                              ? 'bg-[#A3E635] border-[#A3E635] text-[#071716]'
                              : 'border-slate-300 dark:border-emerald-800'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {feedback && (
                  <div
                    className={`p-3 rounded-xl text-xs font-bold ${
                      feedback.type === 'ok'
                        ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                <button
                  type="button"
                  disabled={submitting || prazoEncerrado || !eleitorAtual || selectedCandidatos.length === 0}
                  onClick={handleVoteSubmit}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Vote className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Registrando voto...'
                      : `Confirmar Voto (${selectedCandidatos.length}/${maxVagas} capitães)`}
                  </span>
                </button>
              </>
            )}
          </div>

          {/* Coluna Direita: Apuração / Ranking & Auditoria Diretoria */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#C9A227]" />
                  <span>Ranking dos Capitães Mais Votados</span>
                </h4>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Top {maxVagas}
                </span>
              </div>

              {!showPublicRanking ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-xs text-slate-500 dark:text-slate-400">
                  A apuração parcial fica oculta até a Diretoria publicar o resultado oficial.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                  {ranking
                    .filter((r) => r.votos > 0)
                    .slice(0, 15)
                    .map((item, idx) => {
                      const isEleito = idx < maxVagas;
                      return (
                        <div
                          key={item.associado.id}
                          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                            isEleito
                              ? 'bg-[#A3E635]/12 border-[#A3E635]/50'
                              : 'bg-slate-50 dark:bg-[#071716]/70 border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0 ${
                                isEleito
                                  ? 'bg-[#A3E635] text-[#071716]'
                                  : 'bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {idx + 1}º
                            </span>
                            <button
                              type="button"
                              onClick={() => onSelectAssociado(item.associado)}
                              className="text-xs font-bold text-slate-900 dark:text-white hover:underline truncate cursor-pointer text-left"
                            >
                              {item.associado.apelido || item.associado.nome}
                            </button>
                          </div>
                          <span className="font-mono text-xs font-extrabold text-[#65A30D] dark:text-[#A3E635] shrink-0 tabular-nums">
                            {item.votos} {item.votos === 1 ? 'voto' : 'votos'}
                          </span>
                        </div>
                      );
                    })}
                  {ranking.every((r) => r.votos === 0) && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Nenhum voto computado ainda nesta edição.
                    </p>
                  )}
                </div>
              )}
            </div>

            {isDiretoria && votosEdicao.length > 0 && (
              <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 space-y-2.5">
                <h4 className="font-display text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#A3E635]" />
                  <span>Controle de Votos ({votosEdicao.length})</span>
                </h4>
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {votosEdicao.map((v) => (
                    <div
                      key={v.id}
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white truncate">
                          {v.eleitorNome}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {v.candidatoIds.length} escolha(s) ·{' '}
                          {new Date(v.criadoEm).toLocaleDateString('pt-BR')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteVoto(v.id)}
                        title="Excluir / liberar novo voto"
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
