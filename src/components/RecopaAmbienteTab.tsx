import { useMemo, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Associado,
  CampeaoElencoItem,
  CampeaoHistorico,
  NivelAcesso,
  RecopaEdicao,
} from '../types/club';
import { isPlaceholderTeamName } from '../utils/teamEscudos';
import {
  buildFirstNameTokenCounts,
  getRecopaEdicaoVencedora,
  isMarcacaoGoleiro,
  resolverAssociadoParaItemElenco,
  stripMarcacaoGoleiro,
} from '../utils/tournamentEngine';
import { TeamEscudo } from './TeamEscudo';

// Texto de preenchimento interno nunca aparece para o público.
function textoPublicoRecopa(valor?: string | null): string {
  const v = (valor || '').trim();
  if (!v || v.includes('[') || /preencher/i.test(v)) return 'A definir';
  return v;
}

interface RecopaAmbienteTabProps {
  nivelAcesso: NivelAcesso;
  recopas: RecopaEdicao[];
  campeoes: CampeaoHistorico[];
  associados: Associado[];
  onAddRecopa: (nova: Omit<RecopaEdicao, 'id'>) => void;
  onUpdateRecopa: (id: string, patch: Partial<RecopaEdicao>) => void;
  onAssignApelidoAssociado?: (associadoId: string, novoApelido: string) => void;
  onCreateAssociadoWithInvite?: (params: {
    nome: string;
    ehGoleiro?: boolean;
    apelido?: string;
  }) => Promise<{ associado: Associado; inviteUrl: string }>;
  onSelectAssociado?: (associado: Associado) => void;
  onOpenMaioresCampeoes?: () => void;
}

export function RecopaAmbienteTab({
  nivelAcesso,
  recopas,
  campeoes,
  associados,
  onAddRecopa,
  onUpdateRecopa,
  onAssignApelidoAssociado,
  onCreateAssociadoWithInvite,
  onSelectAssociado,
  onOpenMaioresCampeoes,
}: RecopaAmbienteTabProps) {
  const isDirecao = nivelAcesso === 'direcao';

  const [editingRecopaId, setEditingRecopaId] = useState<string | null>(null);
  const [recopaEdicao1Id, setRecopaEdicao1Id] = useState('');
  const [recopaEdicao2Id, setRecopaEdicao2Id] = useState('');
  const [recopaEdicaoVencedoraId, setRecopaEdicaoVencedoraId] = useState('');
  const [recopaCamp1, setRecopaCamp1] = useState('');
  const [recopaTema1, setRecopaTema1] = useState('');
  const [recopaCamp2, setRecopaCamp2] = useState('');
  const [recopaTema2, setRecopaTema2] = useState('');
  const [recopaPlacar1, setRecopaPlacar1] = useState('');
  const [recopaPlacar2, setRecopaPlacar2] = useState('');
  const [recopaVencedor, setRecopaVencedor] = useState('');
  const [recopaDataJogo, setRecopaDataJogo] = useState('');
  const [recopaLocal, setRecopaLocal] = useState('Chácara Alegria');

  const [pickerRecopaId, setPickerRecopaId] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSelected, setPickerSelected] = useState<
    Record<string, { ehGoleiro: boolean; ehCapitao: boolean }>
  >({});

  const [inviteCreatedInfo, setInviteCreatedInfo] = useState<{
    key: string;
    nome: string;
    inviteUrl: string;
    copied: boolean;
  } | null>(null);
  const [creatingKey, setCreatingKey] = useState<string | null>(null);

  const associadosOrdenados = useMemo(
    () =>
      [...associados].sort((a, b) =>
        (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')
      ),
    [associados]
  );

  const firstTokenCounts = useMemo(
    () => buildFirstNameTokenCounts(associados),
    [associados]
  );

  const getRawElencoCampeao = (c: CampeaoHistorico): CampeaoElencoItem[] =>
    c.elencoDetalhado && c.elencoDetalhado.length > 0
      ? c.elencoDetalhado
      : (c.jogadoresCampeoes || []).map((nome, idx) => ({
          id: `leg-${c.id}-${idx}`,
          nome,
          ehGoleiro: isMarcacaoGoleiro(nome) || undefined,
          ehCapitao: /\(c\)|capit[aã]o/i.test(nome) || undefined,
          confirmar: /confirmar/i.test(nome) || undefined,
          vagaPreencher: /preencher|vago/i.test(nome) || undefined,
        }));

  const getEffectiveRecopaRoster = (
    r: RecopaEdicao
  ): {
    items: CampeaoElencoItem[];
    sourceKind: 'recopa' | 'campeao';
    sourceId: string;
    sourceLabel?: string;
  } => {
    if (r.elencoDetalhado && r.elencoDetalhado.length > 0) {
      return { items: r.elencoDetalhado, sourceKind: 'recopa', sourceId: r.id };
    }
    const edVencedora = getRecopaEdicaoVencedora(r, campeoes);
    if (edVencedora) {
      return {
        items: getRawElencoCampeao(edVencedora),
        sourceKind: 'campeao',
        sourceId: edVencedora.id,
        sourceLabel: edVencedora.rotuloEdicao,
      };
    }
    return { items: [], sourceKind: 'recopa', sourceId: r.id };
  };

  const startEditRecopa = (r: RecopaEdicao) => {
    setEditingRecopaId(r.id);
    setRecopaEdicao1Id(r.edicaoCampeao1Id || '');
    setRecopaEdicao2Id(r.edicaoCampeao2Id || '');
    setRecopaEdicaoVencedoraId(r.edicaoVencedoraId || '');
    setRecopaCamp1(r.campeao1Semestre);
    setRecopaTema1(r.tema1Semestre);
    setRecopaCamp2(r.campeao2Semestre);
    setRecopaTema2(r.tema2Semestre);
    setRecopaPlacar1(r.placar1Semestre !== null ? String(r.placar1Semestre) : '');
    setRecopaPlacar2(r.placar2Semestre !== null ? String(r.placar2Semestre) : '');
    setRecopaVencedor(r.vencedorRecopa);
    setRecopaDataJogo(r.dataJogo || '');
    setRecopaLocal(r.local || 'Chácara Alegria');
  };

  const handlePickRecopaSemestre = (semestre: 1 | 2, edicaoId: string) => {
    const ed = campeoes.find((c) => c.id === edicaoId);
    if (semestre === 1) {
      setRecopaEdicao1Id(edicaoId);
      if (ed) {
        setRecopaCamp1(ed.nomeTimeCampeao);
        setRecopaTema1(
          ed.temaCampeonato && ed.temaCampeonato !== 'A preencher'
            ? `${ed.rotuloEdicao} · ${ed.temaCampeonato}`
            : ed.rotuloEdicao
        );
        if (recopaEdicaoVencedoraId === ed.id) {
          setRecopaVencedor(ed.nomeTimeCampeao);
        }
      }
    } else {
      setRecopaEdicao2Id(edicaoId);
      if (ed) {
        setRecopaCamp2(ed.nomeTimeCampeao);
        setRecopaTema2(
          ed.temaCampeonato && ed.temaCampeonato !== 'A preencher'
            ? `${ed.rotuloEdicao} · ${ed.temaCampeonato}`
            : ed.rotuloEdicao
        );
        if (recopaEdicaoVencedoraId === ed.id) {
          setRecopaVencedor(ed.nomeTimeCampeao);
        }
      }
    }
  };

  const handlePickRecopaVencedora = (edicaoId: string) => {
    setRecopaEdicaoVencedoraId(edicaoId);
    const ed = campeoes.find((c) => c.id === edicaoId);
    if (ed) {
      setRecopaVencedor(ed.nomeTimeCampeao);
    }
  };

  const handleBindRosterPlayer = (
    r: RecopaEdicao,
    itemIndex: number,
    associadoId: string
  ) => {
    if (!associadoId) return;
    const base =
      r.elencoDetalhado && r.elencoDetalhado.length > 0
        ? r.elencoDetalhado
        : getEffectiveRecopaRoster(r).items;
    const targetItem = base[itemIndex];
    const nextElenco = base.map((el, idx) =>
      idx === itemIndex
        ? {
            ...el,
            associadoId,
            vagaPreencher: undefined,
            confirmar: undefined,
          }
        : el
    );
    onUpdateRecopa(r.id, { elencoDetalhado: nextElenco });
    if (targetItem && onAssignApelidoAssociado) {
      const cleanAlias = stripMarcacaoGoleiro(targetItem.nome)
        .replace(/\((?:c|cap|capit[aã]o|confirmar)\)/gi, '')
        .replace(/-\s*confirmar/gi, '')
        .trim();
      if (cleanAlias && !/preencher|vago/i.test(cleanAlias)) {
        onAssignApelidoAssociado(associadoId, cleanAlias);
      }
    }
  };

  const handleCreateProfileForRosterItem = async (
    r: RecopaEdicao,
    itemIndex: number,
    item: CampeaoElencoItem
  ) => {
    if (!onCreateAssociadoWithInvite) return;
    const cleanName = stripMarcacaoGoleiro(item.nome)
      .replace(/\((?:c|cap|capit[aã]o|confirmar)\)/gi, '')
      .replace(/-\s*confirmar/gi, '')
      .trim();
    if (!cleanName || /preencher|vago/i.test(cleanName)) return;
    const rowKey = `${r.id}:${itemIndex}`;
    setCreatingKey(rowKey);
    try {
      const created = await onCreateAssociadoWithInvite({
        nome: cleanName,
        apelido: cleanName,
        ehGoleiro: Boolean(item.ehGoleiro || isMarcacaoGoleiro(item.nome)),
      });
      handleBindRosterPlayer(r, itemIndex, created.associado.id);
      setInviteCreatedInfo({
        key: rowKey,
        nome: created.associado.apelido || created.associado.nome,
        inviteUrl: created.inviteUrl,
        copied: true,
      });
    } finally {
      setCreatingKey(null);
    }
  };

  const openRecopaPicker = (r: RecopaEdicao) => {
    const initial: Record<string, { ehGoleiro: boolean; ehCapitao: boolean }> = {};
    const { items } = getEffectiveRecopaRoster(r);
    for (const item of items) {
      const res = resolverAssociadoParaItemElenco(item, associados, firstTokenCounts);
      if (res.status === 'vinculado' && res.associado) {
        initial[res.associado.id] = {
          ehGoleiro: Boolean(item.ehGoleiro || isMarcacaoGoleiro(item.nome)),
          ehCapitao: Boolean(item.ehCapitao),
        };
      }
    }
    setPickerSearch('');
    setPickerSelected(initial);
    setPickerRecopaId(r.id);
  };

  const saveRecopaPicker = () => {
    if (!pickerRecopaId) return;
    const r = recopas.find((x) => x.id === pickerRecopaId);
    if (!r) return;
    const pickedItems: CampeaoElencoItem[] = Object.keys(pickerSelected)
      .map((assocId, idx) => {
        const assoc = associados.find((a) => a.id === assocId);
        if (!assoc) return null;
        const flags = pickerSelected[assocId];
        return {
          id: `rec-pick-${Date.now()}-${idx}`,
          associadoId: assoc.id,
          nome: assoc.apelido || assoc.nome,
          ehGoleiro: flags.ehGoleiro || undefined,
          ehCapitao: flags.ehCapitao || undefined,
        } as CampeaoElencoItem;
      })
      .filter((x): x is CampeaoElencoItem => Boolean(x));

    onUpdateRecopa(r.id, { elencoDetalhado: pickedItems });
    setPickerRecopaId(null);
  };

  const filteredPickerAssociados = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return associadosOrdenados;
    return associadosOrdenados.filter(
      (a) =>
        a.nome.toLowerCase().includes(q) ||
        (a.apelido || '').toLowerCase().includes(q)
    );
  }, [associadosOrdenados, pickerSearch]);

  const sortedRecopas = useMemo(
    () => [...recopas].sort((a, b) => (b.ano || 0) - (a.ano || 0)),
    [recopas]
  );

  const pickerRecopa = pickerRecopaId
    ? recopas.find((r) => r.id === pickerRecopaId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Hero RECOPA */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#062115] via-[#0B3B24] to-[#071716] border-2 border-[#D4AF37]/55 p-5 sm:p-7 text-white shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#FDE047] text-[11px] font-extrabold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ambiente Oficial · RECOPA Baba da Chácara</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              RECOPA dos Campeões
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              Confronto anual em jogo único entre o Campeão do 1º Semestre e o Campeão do 2º Semestre.
              Ambiente separado dos campeonatos semestrais, mantendo{' '}
              <strong className="text-[#FDE047]">peso oficial de título</strong> em Maiores Campeões e no perfil de cada atleta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenMaioresCampeoes && (
              <button
                type="button"
                onClick={onOpenMaioresCampeoes}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Award className="w-4 h-4 text-[#FDE047]" />
                <span>Ver Maiores Campeões</span>
              </button>
            )}
            {isDirecao && (
              <button
                type="button"
                onClick={() =>
                  onAddRecopa({
                    ano: new Date().getFullYear(),
                    titulo: `RECOPA Baba da Chácara ${new Date().getFullYear()}`,
                    campeao1Semestre: 'Campeão 1º Semestre',
                    tema1Semestre: '1º Semestre',
                    campeao2Semestre: 'Campeão 2º Semestre',
                    tema2Semestre: '2º Semestre',
                    placar1Semestre: null,
                    placar2Semestre: null,
                    vencedorRecopa: 'A definir',
                    local: 'Chácara Alegria',
                  })
                }
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#EAB308] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar Recopa</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Banner de link de convite gerado */}
      {inviteCreatedInfo && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5 min-w-0">
            <p className="font-extrabold text-emerald-800 dark:text-[#A3E635] flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>Perfil &ldquo;{inviteCreatedInfo.nome}&rdquo; criado e vinculado à RECOPA!</span>
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              Link de convite pronto{inviteCreatedInfo.copied ? ' (já copiado!)' : ''}: {inviteCreatedInfo.inviteUrl}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(inviteCreatedInfo.inviteUrl);
                  setInviteCreatedInfo((prev) => (prev ? { ...prev, copied: true } : prev));
                } catch {
                  // ignore
                }
              }}
              className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-emerald-500/40 font-bold text-slate-800 dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Copiar link</span>
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `Olá ${inviteCreatedInfo.nome}! Seu perfil no app Baba da Chácara já está pronto. Acesse pelo link: ${inviteCreatedInfo.inviteUrl}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[34px] px-3 rounded-lg bg-[#25D366] text-[#071716] font-extrabold inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Enviar no WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => setInviteCreatedInfo(null)}
              className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 cursor-pointer"
              aria-label="Fechar aviso de convite"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Lista de Edições da RECOPA */}
      {sortedRecopas.length === 0 ? (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-8 text-center space-y-2">
          <Trophy className="w-8 h-8 text-[#D4AF37] mx-auto" />
          <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Nenhuma edição de RECOPA cadastrada ainda
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Quando houver confronto entre campeões dos dois semestres, a Diretoria pode cadastrar aqui.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {sortedRecopas.map((r) => {
            const rosterInfo = getEffectiveRecopaRoster(r);
            const resolvedRoster = rosterInfo.items.map((item, index) => ({
              index,
              item,
              ...resolverAssociadoParaItemElenco(item, associados, firstTokenCounts),
            }));

            return (
              <div
                key={r.id}
                className="rounded-3xl bg-white dark:bg-[#0C2422] border-2 border-[#D4AF37]/40 p-5 space-y-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#926B06] dark:text-[#FDE047] text-[10px] font-extrabold uppercase tracking-wider">
                      RECOPA {r.ano}
                    </span>
                    <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
                      {r.titulo}
                    </h2>
                  </div>
                  {isDirecao && (
                    <button
                      type="button"
                      onClick={() =>
                        editingRecopaId === r.id ? setEditingRecopaId(null) : startEditRecopa(r)
                      }
                      className="min-h-[32px] px-3 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-xs font-bold text-slate-700 dark:text-[#A3E635] cursor-pointer"
                    >
                      {editingRecopaId === r.id ? 'Fechar' : 'Editar'}
                    </button>
                  )}
                </div>

                {editingRecopaId === r.id ? (
                  <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#A3E635]">
                        Campeão 1º Semestre
                      </label>
                      <select
                        value={recopaEdicao1Id}
                        onChange={(e) => handlePickRecopaSemestre(1, e.target.value)}
                        className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      >
                        <option value="">Selecionar edição do 1º Semestre (opcional)...</option>
                        {campeoes.map((c) => (
                          <option key={`r1-${c.id}`} value={c.id}>
                            {c.rotuloEdicao} — {c.nomeTimeCampeao}
                            {c.ano ? ` (${c.ano})` : ''}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={recopaCamp1}
                        onChange={(e) => setRecopaCamp1(e.target.value)}
                        placeholder="Nome do Campeão 1º Semestre"
                        className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#A3E635]">
                        Campeão 2º Semestre
                      </label>
                      <select
                        value={recopaEdicao2Id}
                        onChange={(e) => handlePickRecopaSemestre(2, e.target.value)}
                        className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      >
                        <option value="">Selecionar edição do 2º Semestre (opcional)...</option>
                        {campeoes.map((c) => (
                          <option key={`r2-${c.id}`} value={c.id}>
                            {c.rotuloEdicao} — {c.nomeTimeCampeao}
                            {c.ano ? ` (${c.ano})` : ''}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={recopaCamp2}
                        onChange={(e) => setRecopaCamp2(e.target.value)}
                        placeholder="Nome do Campeão 2º Semestre"
                        className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={recopaPlacar1}
                        onChange={(e) => setRecopaPlacar1(e.target.value)}
                        placeholder="Gols 1º Sem"
                        className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        value={recopaPlacar2}
                        onChange={(e) => setRecopaPlacar2(e.target.value)}
                        placeholder="Gols 2º Sem"
                        className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                        Vencedor Oficial da RECOPA (soma 1 título oficial aos atletas)
                      </label>
                      <select
                        value={recopaEdicaoVencedoraId}
                        onChange={(e) => handlePickRecopaVencedora(e.target.value)}
                        className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      >
                        <option value="">Escolher edição vencedora...</option>
                        {campeoes.map((c) => (
                          <option key={`rw-${c.id}`} value={c.id}>
                            {c.nomeTimeCampeao} ({c.rotuloEdicao}
                            {c.id === recopaEdicao1Id
                              ? ' · 1º Sem'
                              : c.id === recopaEdicao2Id
                              ? ' · 2º Sem'
                              : ''}
                            )
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={recopaVencedor}
                        onChange={(e) => {
                          setRecopaVencedor(e.target.value);
                          const linked = campeoes.find((c) => c.id === recopaEdicaoVencedoraId);
                          if (linked && linked.nomeTimeCampeao !== e.target.value) {
                            setRecopaEdicaoVencedoraId('');
                          }
                        }}
                        placeholder="Campeão da RECOPA"
                        className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={recopaDataJogo}
                        onChange={(e) => setRecopaDataJogo(e.target.value)}
                        placeholder="Data do jogo (ex.: Dez/2025)"
                        className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={recopaLocal}
                        onChange={(e) => setRecopaLocal(e.target.value)}
                        placeholder="Local"
                        className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateRecopa(r.id, {
                            edicaoCampeao1Id: recopaEdicao1Id || undefined,
                            edicaoCampeao2Id: recopaEdicao2Id || undefined,
                            edicaoVencedoraId: recopaEdicaoVencedoraId || undefined,
                            campeao1Semestre: recopaCamp1,
                            tema1Semestre: recopaTema1 || r.tema1Semestre,
                            campeao2Semestre: recopaCamp2,
                            tema2Semestre: recopaTema2 || r.tema2Semestre,
                            placar1Semestre: recopaPlacar1 === '' ? null : Number(recopaPlacar1),
                            placar2Semestre: recopaPlacar2 === '' ? null : Number(recopaPlacar2),
                            vencedorRecopa: recopaVencedor,
                            dataJogo: recopaDataJogo.trim() || undefined,
                            local: recopaLocal.trim() || 'Chácara Alegria',
                          });
                          setEditingRecopaId(null);
                        }}
                        className="min-h-[36px] px-4 rounded-lg bg-[#A3E635] text-[#071716] font-extrabold cursor-pointer"
                      >
                        Salvar Recopa
                      </button>
                      <button
                        type="button"
                        onClick={() => openRecopaPicker(r)}
                        className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#112E2B] border border-slate-200 dark:border-emerald-700/60 text-slate-800 dark:text-[#A3E635] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Selecionar Elenco Campeão</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/50 text-xs">
                      <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 dark:text-white truncate">
                            {textoPublicoRecopa(r.campeao1Semestre)}
                          </p>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                            {textoPublicoRecopa(r.tema1Semestre)}
                          </span>
                        </div>
                        {!isPlaceholderTeamName(r.campeao1Semestre) && (
                          <TeamEscudo nomeTime={textoPublicoRecopa(r.campeao1Semestre)} size="md" />
                        )}
                      </div>
                      <div className="px-3 py-1.5 rounded-xl bg-[#0B3B24] text-[#FDE047] font-mono text-sm font-extrabold shrink-0 tabular-nums">
                        {r.placar1Semestre !== null && r.placar2Semestre !== null
                          ? `${r.placar1Semestre} × ${r.placar2Semestre}`
                          : 'VS'}
                      </div>
                      <div className="flex items-center gap-2 min-w-0 text-left">
                        {!isPlaceholderTeamName(r.campeao2Semestre) && (
                          <TeamEscudo nomeTime={textoPublicoRecopa(r.campeao2Semestre)} size="md" />
                        )}
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 dark:text-white truncate">
                            {textoPublicoRecopa(r.campeao2Semestre)}
                          </p>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                            {textoPublicoRecopa(r.tema2Semestre)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <Trophy className="w-4 h-4 text-[#D4AF37] shrink-0" />
                        <span>Campeão:</span>
                        {!isPlaceholderTeamName(r.vencedorRecopa) && (
                          <TeamEscudo nomeTime={r.vencedorRecopa} size="2xs" />
                        )}
                        <strong className="text-slate-900 dark:text-white">{textoPublicoRecopa(r.vencedorRecopa)}</strong>
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {r.dataJogo || r.local || 'Chácara Alegria'}
                      </span>
                    </div>

                    {/* Elenco Campeão da RECOPA + Vínculo Rápido */}
                    <div className="pt-3 border-t border-slate-100 dark:border-emerald-900/50 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Elenco Campeão ({resolvedRoster.length})
                          {rosterInfo.sourceLabel ? ` · via ${rosterInfo.sourceLabel}` : ''}
                        </span>
                        {isDirecao && (
                          <button
                            type="button"
                            onClick={() => openRecopaPicker(r)}
                            className="text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>Editar elenco</span>
                          </button>
                        )}
                      </div>

                      {resolvedRoster.length === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                          Elenco ainda não preenchido para esta RECOPA.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap gap-1.5">
                            {resolvedRoster.map(({ index, item, status, associado }) => {
                              const isGk = Boolean(item.ehGoleiro || isMarcacaoGoleiro(item.nome));
                              const cleanDisplay = stripMarcacaoGoleiro(item.nome);
                              if (status === 'vinculado' && associado) {
                                return (
                                  <button
                                    key={`${r.id}-el-${index}`}
                                    type="button"
                                    onClick={() => onSelectAssociado?.(associado)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold text-emerald-800 dark:text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <UserCheck className="w-3 h-3 shrink-0" />
                                    <span>
                                      {associado.apelido || associado.nome}
                                      {isGk ? ' (G)' : ''}
                                      {item.ehCapitao ? ' (C)' : ''}
                                    </span>
                                  </button>
                                );
                              }
                              return (
                                <span
                                  key={`${r.id}-el-${index}`}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/45 text-[11px] font-bold text-amber-800 dark:text-amber-300"
                                >
                                  {cleanDisplay}
                                  {isGk ? ' (G)' : ''}
                                  {item.ehCapitao ? ' (C)' : ''}
                                </span>
                              );
                            })}
                          </div>

                          {isDirecao &&
                            resolvedRoster.some((x) => x.status === 'sem_vinculo') && (
                              <div className="pt-2 space-y-1.5">
                                {resolvedRoster
                                  .filter((x) => x.status === 'sem_vinculo')
                                  .map(({ index, item }) => {
                                    const rowKey = `${r.id}:${index}`;
                                    return (
                                      <div
                                        key={`bind-rec-${rowKey}`}
                                        className="p-2 rounded-xl bg-amber-500/10 border border-amber-400/40 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                      >
                                        <span className="font-bold text-slate-800 dark:text-slate-100">
                                          Sem vínculo: {item.nome}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <select
                                            value=""
                                            onChange={(e) =>
                                              handleBindRosterPlayer(r, index, e.target.value)
                                            }
                                            className="min-h-[30px] px-2 rounded-lg border border-amber-400/50 bg-white dark:bg-[#071716] text-[11px] font-semibold text-slate-900 dark:text-white max-w-[180px]"
                                          >
                                            <option value="">Vincular perfil (+ apelido)...</option>
                                            {associadosOrdenados.map((a) => (
                                              <option key={`rec-opt-${a.id}`} value={a.id}>
                                                {a.apelido || a.nome} — {a.nome}
                                              </option>
                                            ))}
                                          </select>
                                          {onCreateAssociadoWithInvite && (
                                            <button
                                              type="button"
                                              disabled={creatingKey === rowKey}
                                              onClick={() =>
                                                void handleCreateProfileForRosterItem(
                                                  r,
                                                  index,
                                                  item
                                                )
                                              }
                                              className="min-h-[30px] px-2.5 rounded-lg bg-[#A3E635] text-[#071716] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                            >
                                              <UserPlus className="w-3 h-3" />
                                              <span>
                                                {creatingKey === rowKey
                                                  ? 'Criando...'
                                                  : 'Criar novo perfil'}
                                              </span>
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
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Picker de Elenco da RECOPA */}
      {isDirecao && pickerRecopa && (
        <div
          className="fixed inset-0 z-[82] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#071716] text-white border-b border-emerald-900/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-base font-extrabold truncate">
                  Elenco Campeão — RECOPA {pickerRecopa.ano}
                </h3>
                <p className="text-xs text-[#FDE047] truncate">{textoPublicoRecopa(pickerRecopa.vencedorRecopa)}</p>
              </div>
              <button
                type="button"
                onClick={() => setPickerRecopaId(null)}
                aria-label="Fechar seletor"
                className="min-h-[36px] min-w-[36px] rounded-xl bg-[#112E2B] text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 dark:border-emerald-900/50 space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Buscar associado por nome ou apelido..."
                  className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {Object.keys(pickerSelected).length} atleta(s) selecionado(s).
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
              {filteredPickerAssociados.map((a) => {
                const selected = pickerSelected[a.id];
                const isChecked = Boolean(selected);
                return (
                  <div
                    key={`rec-pick-assoc-${a.id}`}
                    className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                      isChecked
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/45'
                        : 'bg-slate-50 dark:bg-[#071716]/60 border-slate-200 dark:border-emerald-900/40'
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          setPickerSelected((prev) => {
                            if (e.target.checked) {
                              return {
                                ...prev,
                                [a.id]: {
                                  ehGoleiro: Boolean(a.ehGoleiro || a.posicao === 'Goleiro'),
                                  ehCapitao: false,
                                },
                              };
                            }
                            const next = { ...prev };
                            delete next[a.id];
                            return next;
                          });
                        }}
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white truncate">
                          {a.apelido || a.nome}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {a.nome} · {a.posicao}
                        </p>
                      </div>
                    </label>
                    {isChecked && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPickerSelected((prev) => ({
                              ...prev,
                              [a.id]: {
                                ...prev[a.id],
                                ehGoleiro: !prev[a.id]?.ehGoleiro,
                              },
                            }))
                          }
                          className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer ${
                            selected.ehGoleiro
                              ? 'bg-sky-500 text-white border-sky-500'
                              : 'bg-white dark:bg-[#0C2422] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-emerald-800'
                          }`}
                        >
                          Goleiro (G)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPickerSelected((prev) => ({
                              ...prev,
                              [a.id]: {
                                ...prev[a.id],
                                ehCapitao: !prev[a.id]?.ehCapitao,
                              },
                            }))
                          }
                          className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer ${
                            selected.ehCapitao
                              ? 'bg-amber-400 text-[#071716] border-amber-400'
                              : 'bg-white dark:bg-[#0C2422] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-emerald-800'
                          }`}
                        >
                          Capitão (C)
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-emerald-900/60 flex gap-2">
              <button
                type="button"
                onClick={() => setPickerRecopaId(null)}
                className="flex-1 min-h-[40px] rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveRecopaPicker}
                className="flex-1 min-h-[40px] rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                Salvar Elenco da RECOPA
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
