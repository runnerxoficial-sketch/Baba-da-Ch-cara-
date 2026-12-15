import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  RefreshCw,
  Save,
  Search,
  Shield,
  SlidersHorizontal,
  Trophy,
  Users,
} from 'lucide-react';
import { Associado, NivelAcesso, NotaBabaDoc, VotoCapitaoRodada } from '../types/club';
import {
  fetchNotasBabaPorAno,
  saveNotaBabaDoc,
  saveOrSyncNotaResumoParaAno,
  subscribeNotasBabaPorAnoRealtime,
} from '../services/firestoreSync';
import { DIRETORIA_IDS, isDiretoriaId } from '../utils/phoneAuth';
import {
  calcularMediasNotasBaba,
  formatNotaMediaPt,
  getJogadoresElegiveisNotasBaba,
  sanitizeNotasBabaMap,
} from '../utils/notasJogadores';

interface NotasBabaTabProps {
  nivelAcesso: NivelAcesso;
  loggedAssociado: Associado | null;
  associados: Associado[];
  votosCapitaes?: VotoCapitaoRodada[];
  campeonatoAno?: number;
  onSelectAssociado?: (associado: Associado) => void;
}

const NOTA_SCALE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

type SortOption = 'media_desc' | 'media_asc' | 'votos_desc' | 'minha_nota_desc' | 'nome_asc';
type PosicaoFiltro = 'todas' | 'Zagueiro' | 'Lateral' | 'Meio-campo' | 'Atacante' | 'Linha';

function formatDateTimeBr(iso?: string | null): string {
  if (!iso) return 'Ainda não salvo';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Ainda não salvo';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getNotaBadgeColor(nota: number | null): string {
  if (nota === null) {
    return 'bg-slate-100 dark:bg-[#071716] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-emerald-900/60';
  }
  if (nota >= 8) {
    return 'bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] border-[#A3E635]/50';
  }
  if (nota >= 6) {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40';
  }
  return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40';
}

export function NotasBabaTab({
  nivelAcesso,
  loggedAssociado,
  associados,
  votosCapitaes = [],
  campeonatoAno,
  onSelectAssociado,
}: NotasBabaTabProps) {
  const currentYear = new Date().getFullYear();
  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear]);

  const [anoSelecionado, setAnoSelecionado] = useState<number>(currentYear);
  const [modoVisao, setModoVisao] = useState<'avaliar' | 'ranking'>('avaliar');
  const [busca, setBusca] = useState('');
  const [filtroPosicao, setFiltroPosicao] = useState<PosicaoFiltro>('todas');
  const [ordenacao, setOrdenacao] = useState<SortOption>('media_desc');

  const [docsAno, setDocsAno] = useState<NotaBabaDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [draftNotas, setDraftNotas] = useState<Record<string, number>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const canAccess =
    nivelAcesso === 'direcao' &&
    Boolean(loggedAssociado && isDiretoriaId(loggedAssociado.id));

  const votanteId = loggedAssociado?.id || '';

  useEffect(() => {
    if (!canAccess) return;
    setLoading(true);
    setSyncError(null);
    setDirty(false);
    setSaveFeedback(null);

    const unsub = subscribeNotasBabaPorAnoRealtime(anoSelecionado, {
      onDocs: (docs) => {
        setDocsAno(docs);
        setLoading(false);
        setSyncError(null);
      },
      onError: ({ message }) => {
        setLoading(false);
        setSyncError(message);
      },
    });
    return () => unsub();
  }, [canAccess, anoSelecionado]);

  const mySavedDoc = useMemo(
    () => docsAno.find((d) => d.votanteId === votanteId) ?? null,
    [docsAno, votanteId]
  );

  // Sincroniza rascunho quando troca de ano/votante ou quando documento remoto é carregado sem edição local pendente
  useEffect(() => {
    if (dirty) return;
    if (mySavedDoc) {
      setDraftNotas(
        sanitizeNotasBabaMap(mySavedDoc.notas, {
          selfId: votanteId,
          maxKeys: 120,
        })
      );
    } else {
      setDraftNotas({});
    }
  }, [mySavedDoc, votanteId, anoSelecionado, dirty]);

  const handleRefresh = useCallback(async () => {
    if (!canAccess) return;
    setLoading(true);
    setSyncError(null);
    const res = await fetchNotasBabaPorAno(anoSelecionado);
    setLoading(false);
    if (res.ok && res.docs) {
      setDocsAno(res.docs);
    } else if (!res.ok) {
      setSyncError(res.message || 'Não foi possível atualizar as notas.');
    }
  }, [canAccess, anoSelecionado]);

  const handleSelectNota = (playerId: string, nota: number) => {
    if (playerId === votanteId) return;
    setSaveFeedback(null);
    setDirty(true);
    setDraftNotas((prev) => {
      const next = { ...prev };
      if (next[playerId] === nota) {
        delete next[playerId];
      } else {
        next[playerId] = nota;
      }
      return next;
    });
  };

  const handleClearPlayerNota = (playerId: string) => {
    setSaveFeedback(null);
    setDirty(true);
    setDraftNotas((prev) => {
      const next = { ...prev };
      delete next[playerId];
      return next;
    });
  };

  const handleSaveAll = async () => {
    if (!canAccess || !votanteId || saving) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      const elegiveisIds = new Set(
        getJogadoresElegiveisNotasBaba(associados, votanteId).map((a) => a.id)
      );
      const cleanNotas = sanitizeNotasBabaMap(draftNotas, {
        selfId: votanteId,
        allowedPlayerIds: elegiveisIds,
        maxKeys: 120,
      });

      const res = await saveNotaBabaDoc({
        ano: anoSelecionado,
        votanteId,
        notas: cleanNotas,
      });

      if (res.ok && res.doc) {
        setDraftNotas(res.doc.notas);
        setDirty(false);
        const nextDocsAno = [...docsAno.filter((d) => d.votanteId !== votanteId), res.doc];
        setDocsAno(nextDocsAno);
        const resumoRes = await saveOrSyncNotaResumoParaAno({
          ano: anoSelecionado,
          associados,
          notasBabaDocs: nextDocsAno,
          votosCapitaes,
          campeonatoAno,
        });
        setSaveFeedback({
          ok: true,
          message: resumoRes.ok
            ? `Notas salvas com sucesso! (${Object.keys(res.doc.notas).length} jogador(es) avaliado(s) em ${anoSelecionado})`
            : `Notas salvas, mas o resumo público não sincronizou (${resumoRes.error || 'tente novamente'}).`,
        });
      } else {
        setSaveFeedback({
          ok: false,
          message: res.error || 'Falha ao salvar notas no Firestore.',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const mediasAvaliar = useMemo(
    () =>
      calcularMediasNotasBaba({
        docs: docsAno,
        associados,
        ano: anoSelecionado,
        excluirVotanteId: votanteId,
      }),
    [docsAno, associados, anoSelecionado, votanteId]
  );

  const mediasRanking = useMemo(
    () =>
      calcularMediasNotasBaba({
        docs: docsAno,
        associados,
        ano: anoSelecionado,
      }),
    [docsAno, associados, anoSelecionado]
  );

  const baseItems = modoVisao === 'avaliar' ? mediasAvaliar : mediasRanking;

  const filteredAndSorted = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const list = baseItems.filter((item) => {
      const a = item.associado;
      if (filtroPosicao !== 'todas' && a.posicao !== filtroPosicao) return false;
      if (!q) return true;
      return (
        a.nome.toLowerCase().includes(q) ||
        a.apelido.toLowerCase().includes(q) ||
        String(a.numeroCamisa ?? '').includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (ordenacao === 'media_desc') {
        const ma = a.media ?? -1;
        const mb = b.media ?? -1;
        return (
          mb - ma ||
          b.qtdVotos - a.qtdVotos ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
        );
      }
      if (ordenacao === 'media_asc') {
        const ma = a.media ?? 999;
        const mb = b.media ?? 999;
        return (
          ma - mb ||
          b.qtdVotos - a.qtdVotos ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
        );
      }
      if (ordenacao === 'votos_desc') {
        return (
          b.qtdVotos - a.qtdVotos ||
          (b.media ?? -1) - (a.media ?? -1) ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
        );
      }
      if (ordenacao === 'minha_nota_desc') {
        const na = draftNotas[a.associado.id] ?? -1;
        const nb = draftNotas[b.associado.id] ?? -1;
        return (
          nb - na ||
          (b.media ?? -1) - (a.media ?? -1) ||
          (a.associado.apelido || a.associado.nome).localeCompare(
            b.associado.apelido || b.associado.nome,
            'pt-BR'
          )
        );
      }
      return (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      );
    });
  }, [baseItems, busca, filtroPosicao, ordenacao, draftNotas]);

  const diretoriaStatus = useMemo(() => {
    const assocMap = new Map(associados.map((a) => [a.id, a]));
    const docMap = new Map(docsAno.map((d) => [d.votanteId, d]));
    return DIRETORIA_IDS.map((id) => {
      const assoc = assocMap.get(id);
      const doc = docMap.get(id);
      const qtd = doc ? Object.keys(doc.notas || {}).length : 0;
      return {
        id,
        nome: assoc?.apelido || assoc?.nome || id,
        votou: qtd > 0,
        qtd,
        atualizadoEm: doc?.atualizadoEm,
      };
    });
  }, [associados, docsAno]);

  const totalAvaliadosPorMim = Object.keys(draftNotas).length;

  if (!canAccess) {
    return (
      <div className="bg-white dark:bg-[#0C2422] border border-amber-500/40 rounded-2xl p-6 text-center space-y-2">
        <Shield className="w-7 h-7 text-amber-500 mx-auto" />
        <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
          Acesso restrito à Direção
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          As notas dos jogadores no Baba anual são visíveis e editáveis apenas para integrantes autorizados da Diretoria.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho Direção */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Award className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                Notas dos Jogadores · Baba {anoSelecionado}
              </h2>
              <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold uppercase">
                Só Direção
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Avalie os jogadores de linha (0 a 10) como{' '}
              <strong className="text-slate-900 dark:text-white">
                {loggedAssociado?.apelido || loggedAssociado?.nome}
              </strong>
              . Goleiros e você mesmo não entram na sua lista. A média simples considera todos os diretores que votaram (mesmo apenas 1 voto).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Ano das notas do Baba"
              value={anoSelecionado}
              onChange={(e) => setAnoSelecionado(Number(e.target.value))}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-extrabold text-slate-900 dark:text-white"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Ano {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={loading}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSaveAll()}
              disabled={saving}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                dirty
                  ? 'bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] shadow-sm'
                  : 'bg-[#A3E635]/85 hover:bg-[#A3E635] text-[#071716]'
              }`}
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Salvando...' : dirty ? 'Salvar notas *' : 'Salvar notas'}</span>
            </button>
          </div>
        </div>

        {/* Status do votante + resumo dos diretores */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-emerald-900/50 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Clock className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              Atualizado em:{' '}
              <strong className="text-slate-900 dark:text-white">
                {formatDateTimeBr(mySavedDoc?.atualizadoEm)}
              </strong>
            </span>
            <span className="opacity-50">·</span>
            <span>
              Suas notas:{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {totalAvaliadosPorMim}/{mediasAvaliar.length}
              </strong>{' '}
              jogador(es)
            </span>
            {dirty && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                Alterações não salvas
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {diretoriaStatus.map((d) => (
              <span
                key={d.id}
                title={
                  d.votou
                    ? `${d.nome}: ${d.qtd} jogador(es) · atualizado em ${formatDateTimeBr(d.atualizadoEm)}`
                    : `${d.nome}: ainda sem notas em ${anoSelecionado}`
                }
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                  d.votou
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-[#071716] border-slate-200 dark:border-emerald-900/50 text-slate-500 dark:text-slate-400'
                }`}
              >
                {d.nome} {d.votou ? `(${d.qtd})` : '—'}
              </span>
            ))}
          </div>
        </div>

        {syncError && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
            {syncError}
          </div>
        )}

        {saveFeedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 ${
              saveFeedback.ok
                ? 'bg-[#A3E635]/15 border-[#A3E635]/50 text-emerald-900 dark:text-[#A3E635]'
                : 'bg-red-500/10 border-red-500/40 text-red-700 dark:text-red-300'
            }`}
          >
            {saveFeedback.ok && <Check className="w-4 h-4 shrink-0" />}
            <span>{saveFeedback.message}</span>
          </div>
        )}
      </div>

      {/* Controles: Modo (Avaliar vs Ranking), Busca, Posição, Ordenação */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 gap-1">
            <button
              type="button"
              onClick={() => setModoVisao('avaliar')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                modoVisao === 'avaliar'
                  ? 'bg-[#A3E635] text-[#071716]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Dar Minhas Notas</span>
            </button>
            <button
              type="button"
              onClick={() => setModoVisao('ranking')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                modoVisao === 'ranking'
                  ? 'bg-[#A3E635] text-[#071716]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Ranking por Média</span>
            </button>
          </div>

          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Exibindo {filteredAndSorted.length} jogador(es) de linha
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar jogador pelo nome, apelido ou camisa..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
            />
          </div>

          <select
            aria-label="Filtrar por posição"
            value={filtroPosicao}
            onChange={(e) => setFiltroPosicao(e.target.value as PosicaoFiltro)}
            className="sm:col-span-3 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="todas">Todas posições</option>
            <option value="Zagueiro">Zagueiro</option>
            <option value="Lateral">Lateral</option>
            <option value="Meio-campo">Meio-campo</option>
            <option value="Atacante">Atacante</option>
            <option value="Linha">Linha</option>
          </select>

          <select
            aria-label="Ordenar jogadores"
            value={ordenacao}
            onChange={(e) => setOrdenacao(e.target.value as SortOption)}
            className="sm:col-span-4 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="media_desc">Ordenar: Maior média</option>
            <option value="media_asc">Ordenar: Menor média</option>
            <option value="votos_desc">Ordenar: Mais votos</option>
            <option value="minha_nota_desc">Ordenar: Minha maior nota</option>
            <option value="nome_asc">Ordenar: Nome (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Lista / Ranking */}
      {loading && docsAno.length === 0 ? (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Carregando notas de {anoSelecionado}...
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-8 text-center space-y-1.5">
          <Users className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Nenhum jogador encontrado com os filtros atuais.
          </p>
        </div>
      ) : modoVisao === 'ranking' ? (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
          <div className="divide-y divide-slate-200/80 dark:divide-emerald-900/50">
            {filteredAndSorted.map((item, idx) => {
              const a = item.associado;
              const isSelf = a.id === votanteId;
              const minhaNota =
                !isSelf && Object.prototype.hasOwnProperty.call(draftNotas, a.id)
                  ? draftNotas[a.id]
                  : null;
              const isVisitante = !a.ehAssociadoOficial || a.perfil === 'visitante';
              return (
                <div
                  key={a.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#112E2B]/40"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0 ${
                        idx === 0 && item.media !== null
                          ? 'bg-amber-400 text-slate-950'
                          : idx === 1 && item.media !== null
                          ? 'bg-slate-300 text-slate-900'
                          : idx === 2 && item.media !== null
                          ? 'bg-amber-700 text-white'
                          : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onSelectAssociado ? (
                          <button
                            type="button"
                            onClick={() => onSelectAssociado(a)}
                            className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white hover:underline cursor-pointer text-left truncate"
                          >
                            {a.apelido || a.nome}
                          </button>
                        ) : (
                          <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {a.apelido || a.nome}
                          </span>
                        )}
                        {isVisitante && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#071716] text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            Visitante
                          </span>
                        )}
                        {isSelf && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            Você
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {a.nome} · {a.posicao}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {minhaNota !== null && (
                      <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
                        Sua: {minhaNota}
                      </span>
                    )}
                    <span
                      className={`px-3 py-1 rounded-xl border text-xs font-extrabold font-mono ${getNotaBadgeColor(
                        item.media
                      )}`}
                    >
                      {item.media !== null
                        ? `média ${formatNotaMediaPt(item.media)} · ${item.qtdVotos} ${
                            item.qtdVotos === 1 ? 'voto' : 'votos'
                          }`
                        : 'Sem votos'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredAndSorted.map((item) => {
            const a = item.associado;
            const hasNota = Object.prototype.hasOwnProperty.call(draftNotas, a.id);
            const minhaNota = hasNota ? draftNotas[a.id] : null;
            const isVisitante = !a.ehAssociadoOficial || a.perfil === 'visitante';

            return (
              <div
                key={a.id}
                className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-3.5 sm:p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {onSelectAssociado ? (
                        <button
                          type="button"
                          onClick={() => onSelectAssociado(a)}
                          className="text-sm font-extrabold text-slate-900 dark:text-white hover:underline cursor-pointer text-left truncate"
                        >
                          {a.apelido || a.nome}
                        </button>
                      ) : (
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {a.apelido || a.nome}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#071716] text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        {a.posicao}
                      </span>
                      {isVisitante && (
                        <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          Visitante
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {a.nome}
                      {a.numeroCamisa ? ` · Camisa #${a.numeroCamisa}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-xl border text-[11px] font-extrabold font-mono ${getNotaBadgeColor(
                        item.media
                      )}`}
                    >
                      {item.media !== null
                        ? `média ${formatNotaMediaPt(item.media)} · ${item.qtdVotos} ${
                            item.qtdVotos === 1 ? 'voto' : 'votos'
                          }`
                        : 'Sem votos ainda'}
                    </span>
                    {hasNota && (
                      <button
                        type="button"
                        onClick={() => handleClearPlayerNota(a.id)}
                        className="min-h-[30px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#071716] text-[10px] font-bold text-slate-500 dark:text-slate-300 hover:text-red-500 cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                {/* Botões 0 a 10 fáceis no celular */}
                <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
                  {NOTA_SCALE.map((n) => {
                    const selected = minhaNota === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectNota(a.id, n)}
                        className={`min-h-[38px] rounded-xl font-mono text-xs font-extrabold border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#A3E635] text-[#071716] border-[#65A30D] shadow-sm'
                            : 'bg-slate-50 dark:bg-[#071716] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60 hover:border-[#A3E635]/60'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Barra fixa/inferior de salvamento quando há alterações */}
      {dirty && (
        <div className="sticky bottom-3 z-20 rounded-2xl bg-[#0C2422] dark:bg-[#112E2B] border border-[#A3E635]/60 p-3.5 shadow-xl flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-white">
            <p className="font-extrabold">
              Você alterou suas notas ({totalAvaliadosPorMim} jogador(es) com nota em {anoSelecionado})
            </p>
            <p className="text-[11px] text-emerald-200/80">
              Clique em &quot;Salvar notas&quot; para gravar tudo de uma vez.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveAll()}
            disabled={saving}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Salvando...' : 'Salvar notas'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
