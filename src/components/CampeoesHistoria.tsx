import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Edit3,
  Plus,
  Search,
  Shield,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Associado,
  CampeaoElencoItem,
  CampeaoHistorico,
  Campeonato,
  ConfiguracoesAssociacao,
  Jogo,
  JogoEvento,
  NivelAcesso,
  RecopaEdicao,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { formatDataBR } from '../utils/financeiroHelpers';
import {
  compartilharImagemMaioresCampeoes,
  compartilharImagemVirgensDeTitulos,
} from '../utils/compartilharImagem';
import {
  calcularTitulos,
  ConquistaTituloItem,
} from '../utils/rankingTitulos';
import { isPlaceholderTeamName } from '../utils/teamEscudos';
import {
  buildFirstNameTokenCounts,
  getRecopaEdicaoVencedora,
  resolverAssociadoParaItemElenco,
} from '../utils/tournamentEngine';
import {
  buildTextoMaioresCampeoesWhatsApp,
  buildTextoVirgensDeTitulosWhatsApp,
  compartilharTextoWhatsApp,
  copiarTextoSeguro,
} from '../utils/whatsappShare';
import { ShareMenuButton } from './ShareMenuButton';
import { TeamEscudo } from './TeamEscudo';

interface CampeoesHistoriaProps {
  nivelAcesso: NivelAcesso;
  configuracoes: ConfiguracoesAssociacao;
  campeoes: CampeaoHistorico[];
  recopas: RecopaEdicao[];
  associados?: Associado[];
  times?: TimeCampeonato[];
  campeonatoAtual?: Campeonato;
  jogos?: Jogo[];
  eventos?: JogoEvento[];
  sumulas?: SumulaJogo[];
  onUpdateConfig: (patch: Partial<ConfiguracoesAssociacao>) => void;
  onAddCampeao: (novo: Omit<CampeaoHistorico, 'id'>) => void;
  onUpdateCampeao: (id: string, patch: Partial<CampeaoHistorico>) => void;
  onDeleteCampeao: (id: string) => void;
  onAddRecopa: (nova: Omit<RecopaEdicao, 'id'>) => void;
  onUpdateRecopa: (id: string, patch: Partial<RecopaEdicao>) => void;
  onOpenImportarCopaFacil?: (targetHistId?: string) => void;
  onOpenEscudoManager?: () => void;
}

function parseElencoTextoParaItens(raw: string): {
  jogadoresCampeoes: string[];
  elencoDetalhado: CampeaoElencoItem[];
} {
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const elencoDetalhado: CampeaoElencoItem[] = parts.map((item, idx) => {
    const low = item.toLowerCase();
    const ehGoleiro = /\(g\)|goleiro/.test(low);
    const ehCapitao = /\(c\)|capit[aã]o/.test(low);
    const confirmar = /confirmar/.test(low);
    const vagaPreencher = /preencher|vago/.test(low);
    const cleanName = item
      .replace(/\((?:g|c|goleiro|capit[aã]o|confirmar)\)/gi, '')
      .replace(/-\s*confirmar/gi, '')
      .trim();

    return {
      id: `el-${Date.now()}-${idx}`,
      nome: vagaPreencher ? 'A preencher' : cleanName || item,
      ehGoleiro: ehGoleiro || undefined,
      ehCapitao: ehCapitao || undefined,
      confirmar: confirmar || undefined,
      vagaPreencher: vagaPreencher || undefined,
    };
  });

  return {
    jogadoresCampeoes: parts,
    elencoDetalhado,
  };
}

export function CampeoesHistoria({
  nivelAcesso,
  configuracoes,
  campeoes,
  recopas,
  associados = [],
  times = [],
  campeonatoAtual,
  jogos = [],
  eventos = [],
  sumulas = [],
  onUpdateConfig,
  onAddCampeao,
  onUpdateCampeao,
  onDeleteCampeao,
  onAddRecopa,
  onUpdateRecopa,
  onOpenImportarCopaFacil,
  onOpenEscudoManager,
}: CampeoesHistoriaProps) {
  const isDirecao = nivelAcesso === 'direcao';

  const [editingHistId, setEditingHistId] = useState<string | null>(null);
  const [editingRecopaId, setEditingRecopaId] = useState<string | null>(null);
  const [editingHistoria, setEditingHistoria] = useState(false);
  const [expandedSnapshotId, setExpandedSnapshotId] = useState<string | null>(null);

  // Maiores Campeões & Virgens de Títulos
  const [rankingModo, setRankingModo] = useState<'jogador' | 'time'>('jogador');
  const [showAllRanking, setShowAllRanking] = useState(false);
  const [expandedRankKey, setExpandedRankKey] = useState<string | null>(null);
  const [virgensExpanded, setVirgensExpanded] = useState(false);

  const [historiaDraft, setHistoriaDraft] = useState(configuracoes.historiaResumo);
  const [anoCriacaoDraft, setAnoCriacaoDraft] = useState(configuracoes.rotuloCriacao);

  // Rascunhos edição histórica
  const [rotuloDraft, setRotuloDraft] = useState('');
  const [temaDraft, setTemaDraft] = useState('');
  const [nomeCopaDraft, setNomeCopaDraft] = useState('Copa Baba da Chácara');
  const [formatoDraft, setFormatoDraft] = useState('');
  const [dataInicioDraft, setDataInicioDraft] = useState('');
  const [semestreDraft, setSemestreDraft] = useState<string>('');
  const [anoDraft, setAnoDraft] = useState<string>('');
  const [campeaoDraft, setCampeaoDraft] = useState('');
  const [viceDraft, setViceDraft] = useState('');
  const [artilheiroDraft, setArtilheiroDraft] = useState('');
  const [timesParticipantesDraft, setTimesParticipantesDraft] = useState('');
  const [jogadoresCampeoesDraft, setJogadoresCampeoesDraft] = useState('');
  const [obsHistDraft, setObsHistDraft] = useState('');
  const [confirmarDraft, setConfirmarDraft] = useState(false);

  // Rascunhos Recopa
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

  // Auditoria de Títulos (só Direção)
  const [auditoriaOpen, setAuditoriaOpen] = useState(true);
  const [auditoriaFiltro, setAuditoriaFiltro] = useState<'pendencias' | 'todas'>('todas');
  const [pickerTarget, setPickerTarget] = useState<{
    kind: 'campeao' | 'recopa';
    id: string;
    label: string;
  } | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSelected, setPickerSelected] = useState<
    Record<string, { ehGoleiro: boolean; ehCapitao: boolean }>
  >({});

  const pendentesConfirmacao = useMemo(
    () => campeoes.filter((c) => c.confirmar),
    [campeoes]
  );

  const titulosCalc = useMemo(
    () =>
      calcularTitulos({
        campeoesHistoricos: campeoes,
        recopas,
        associados,
        times,
        campeonatoAtual,
        jogos,
        eventos,
        sumulas,
      }),
    [campeoes, recopas, associados, times, campeonatoAtual, jogos, eventos, sumulas]
  );

  const campeonatoShareMeta = useMemo<Campeonato>(
    () =>
      campeonatoAtual || {
        id: 'camp-historico',
        numeroEdicao: 12,
        rotuloEdicao: 'Acervo Histórico',
        tema: 'Galeria de Campeões',
        nomeCopa: 'Copa Baba da Chácara',
        localPadrao: 'Chácara Alegria',
        linkCopaFacil: '',
        semestre: 2,
        ano: 2026,
        dataInicio: '2026-12-05',
        descricaoInicio: '',
        regulamento: '',
        layoutTabelaUrl: '',
        layoutObservacoes: '',
        status: 'em_andamento',
      },
    [campeonatoAtual]
  );

  const rankingAtual = rankingModo === 'jogador' ? titulosCalc.porJogador : titulosCalc.porTime;
  const hasConfirmarAtual =
    rankingModo === 'jogador'
      ? titulosCalc.hasAnyConfirmarJogador
      : titulosCalc.hasAnyConfirmarTime;
  const rankingVisivel = showAllRanking ? rankingAtual : rankingAtual.slice(0, 10);

  const formatBreakdown = (c: { campeonatos: number; copas: number; recopas: number }) => {
    const parts: string[] = [];
    if (c.campeonatos > 0) parts.push(`Campeonatos ${c.campeonatos}`);
    if (c.copas > 0) parts.push(`Copas ${c.copas}`);
    if (c.recopas > 0) parts.push(`Recopas ${c.recopas}`);
    return parts.join(' · ');
  };

  const renderMedal = (pos: number) => {
    if (pos === 1) return '🥇';
    if (pos === 2) return '🥈';
    if (pos === 3) return '🥉';
    return `${pos}º`;
  };

  const startEditHist = (c: CampeaoHistorico) => {
    setEditingHistId(c.id);
    setRotuloDraft(c.rotuloEdicao);
    setTemaDraft(c.temaCampeonato);
    setNomeCopaDraft(c.nomeCopa || 'Copa Baba da Chácara');
    setFormatoDraft(c.formato || '');
    setDataInicioDraft(c.dataInicio || '');
    setSemestreDraft(c.semestre ? String(c.semestre) : '');
    setAnoDraft(c.ano ? String(c.ano) : '');
    setCampeaoDraft(c.nomeTimeCampeao);
    setViceDraft(c.nomeVice);
    setArtilheiroDraft(c.artilheiro);
    setTimesParticipantesDraft((c.timesParticipantes ?? []).join(', '));
    setJogadoresCampeoesDraft((c.jogadoresCampeoes ?? []).join(', '));
    setObsHistDraft(c.observacoes || '');
    setConfirmarDraft(Boolean(c.confirmar));
  };

  const saveEditHist = (id: string) => {
    const parsedElenco = parseElencoTextoParaItens(jogadoresCampeoesDraft);
    onUpdateCampeao(id, {
      rotuloEdicao: rotuloDraft.trim() || 'Edição',
      temaCampeonato: temaDraft.trim() || 'A preencher',
      nomeCopa: nomeCopaDraft.trim() || 'Copa Baba da Chácara',
      formato: formatoDraft.trim() || 'A preencher',
      dataInicio: dataInicioDraft.trim() || undefined,
      semestre:
        semestreDraft === '1' ? 1 : semestreDraft === '2' ? 2 : null,
      ano: anoDraft.trim() ? Number(anoDraft) || null : null,
      nomeTimeCampeao: campeaoDraft.trim() || 'A preencher',
      nomeVice: viceDraft.trim() || 'A preencher',
      artilheiro: artilheiroDraft.trim() || 'A preencher',
      timesParticipantes: timesParticipantesDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      jogadoresCampeoes: parsedElenco.jogadoresCampeoes,
      elencoDetalhado: parsedElenco.elencoDetalhado,
      observacoes: obsHistDraft.trim(),
      confirmar: confirmarDraft,
      confirmarMotivo: confirmarDraft ? undefined : undefined,
    });
    setEditingHistId(null);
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
          ehGoleiro: /\(g\)|goleiro/i.test(nome) || undefined,
          ehCapitao: /\(c\)|capit[aã]o/i.test(nome) || undefined,
          confirmar: /confirmar/i.test(nome) || undefined,
          vagaPreencher: /preencher|vago/i.test(nome) || undefined,
        }));

  const handleBindElencoAssociado = (
    kind: 'campeao' | 'recopa',
    targetId: string,
    itemIndex: number,
    associadoId: string
  ) => {
    if (!associadoId) return;
    if (kind === 'campeao') {
      const c = campeoes.find((x) => x.id === targetId);
      if (!c) return;
      const baseElenco = getRawElencoCampeao(c);
      const nextElenco = baseElenco.map((el, idx) =>
        idx === itemIndex
          ? {
              ...el,
              associadoId,
              vagaPreencher: undefined,
              confirmar: undefined,
            }
          : el
      );
      onUpdateCampeao(c.id, { elencoDetalhado: nextElenco });
    } else {
      const r = recopas.find((x) => x.id === targetId);
      if (!r) return;
      const baseElenco = r.elencoDetalhado || [];
      const nextElenco = baseElenco.map((el, idx) =>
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
    }
  };

  const openChampionPicker = (kind: 'campeao' | 'recopa', id: string, label: string) => {
    const initial: Record<string, { ehGoleiro: boolean; ehCapitao: boolean }> = {};
    const existingItems =
      kind === 'campeao'
        ? (() => {
            const c = campeoes.find((x) => x.id === id);
            return c ? getRawElencoCampeao(c) : [];
          })()
        : (() => {
            const r = recopas.find((x) => x.id === id);
            if (!r) return [];
            if (r.elencoDetalhado && r.elencoDetalhado.length > 0) return r.elencoDetalhado;
            const edV = getRecopaEdicaoVencedora(r, campeoes);
            return edV ? getRawElencoCampeao(edV) : [];
          })();

    for (const item of existingItems) {
      const res = resolverAssociadoParaItemElenco(item, associados, firstTokenCounts);
      if (res.status === 'vinculado' && res.associado) {
        initial[res.associado.id] = {
          ehGoleiro: Boolean(item.ehGoleiro),
          ehCapitao: Boolean(item.ehCapitao),
        };
      }
    }

    setPickerSearch('');
    setPickerSelected(initial);
    setPickerTarget({ kind, id, label });
  };

  const saveChampionPicker = () => {
    if (!pickerTarget) return;
    const selectedIds = Object.keys(pickerSelected);
    const pickedItems: CampeaoElencoItem[] = selectedIds
      .map((assocId, idx) => {
        const assoc = associados.find((a) => a.id === assocId);
        if (!assoc) return null;
        const flags = pickerSelected[assocId];
        return {
          id: `pick-${Date.now()}-${idx}`,
          associadoId: assoc.id,
          nome: assoc.apelido || assoc.nome,
          ehGoleiro: flags.ehGoleiro || undefined,
          ehCapitao: flags.ehCapitao || undefined,
        } as CampeaoElencoItem;
      })
      .filter((x): x is CampeaoElencoItem => Boolean(x));

    if (pickerTarget.kind === 'campeao') {
      const c = campeoes.find((x) => x.id === pickerTarget.id);
      if (!c) return;
      const existingRaw = getRawElencoCampeao(c);
      const preservedUnlinked = existingRaw.filter((item) => {
        const res = resolverAssociadoParaItemElenco(item, associados, firstTokenCounts);
        return res.status === 'sem_vinculo';
      });
      const finalElenco = [...pickedItems, ...preservedUnlinked];
      const finalNomes = finalElenco.map((el) => {
        const tags: string[] = [];
        if (el.ehGoleiro) tags.push('goleiro');
        if (el.ehCapitao) tags.push('capitão');
        return tags.length > 0 ? `${el.nome} (${tags.join(', ')})` : el.nome;
      });
      onUpdateCampeao(c.id, {
        elencoDetalhado: finalElenco,
        jogadoresCampeoes: finalNomes,
      });
    } else {
      const r = recopas.find((x) => x.id === pickerTarget.id);
      if (!r) return;
      const existingRaw = r.elencoDetalhado || [];
      const preservedUnlinked = existingRaw.filter((item) => {
        const res = resolverAssociadoParaItemElenco(item, associados, firstTokenCounts);
        return res.status === 'sem_vinculo';
      });
      const finalElenco = [...pickedItems, ...preservedUnlinked];
      onUpdateRecopa(r.id, { elencoDetalhado: finalElenco });
    }
    setPickerTarget(null);
  };

  const auditEntries = useMemo(() => {
    const list: Array<{
      key: string;
      kind: 'campeao' | 'recopa';
      id: string;
      titulo: string;
      subtitulo: string;
      timeNome: string;
      inheritedFromLabel?: string;
      inheritedTargetKind?: 'campeao';
      inheritedTargetId?: string;
      isEmpty: boolean;
      items: Array<{
        index: number;
        item: CampeaoElencoItem;
        status: 'vaga' | 'vinculado' | 'sem_vinculo';
        associado?: Associado;
        matchSource?: 'id' | 'nome';
      }>;
      counts: { vinculado: number; semVinculo: number; vaga: number };
    }> = [];

    for (const c of campeoes) {
      const raw = getRawElencoCampeao(c);
      const resolvedItems = raw.map((item, index) => {
        const res = resolverAssociadoParaItemElenco(item, associados, firstTokenCounts);
        return { index, item, ...res };
      });
      const counts = {
        vinculado: resolvedItems.filter((x) => x.status === 'vinculado').length,
        semVinculo: resolvedItems.filter((x) => x.status === 'sem_vinculo').length,
        vaga: resolvedItems.filter((x) => x.status === 'vaga').length,
      };
      list.push({
        key: `camp:${c.id}`,
        kind: 'campeao',
        id: c.id,
        titulo: `${c.rotuloEdicao}${
          c.temaCampeonato && c.temaCampeonato !== 'A preencher' ? ` · ${c.temaCampeonato}` : ''
        }`,
        subtitulo: c.nomeCopa || 'Copa Baba da Chácara',
        timeNome: c.nomeTimeCampeao,
        isEmpty: raw.length === 0,
        items: resolvedItems,
        counts,
      });
    }

    for (const r of recopas) {
      const hasCustomRoster = Boolean(r.elencoDetalhado && r.elencoDetalhado.length > 0);
      const edVencedora = !hasCustomRoster
        ? getRecopaEdicaoVencedora(r, campeoes)
        : undefined;
      const raw = hasCustomRoster
        ? r.elencoDetalhado || []
        : edVencedora
        ? getRawElencoCampeao(edVencedora)
        : [];
      const resolvedItems = raw.map((item, index) => {
        const res = resolverAssociadoParaItemElenco(item, associados, firstTokenCounts);
        return { index, item, ...res };
      });
      const counts = {
        vinculado: resolvedItems.filter((x) => x.status === 'vinculado').length,
        semVinculo: resolvedItems.filter((x) => x.status === 'sem_vinculo').length,
        vaga: resolvedItems.filter((x) => x.status === 'vaga').length,
      };
      list.push({
        key: `recopa:${r.id}`,
        kind: 'recopa',
        id: r.id,
        titulo: `RECOPA ${r.ano} — ${r.titulo}`,
        subtitulo: `${r.campeao1Semestre} × ${r.campeao2Semestre}`,
        timeNome: r.vencedorRecopa,
        inheritedFromLabel: edVencedora ? edVencedora.rotuloEdicao : undefined,
        inheritedTargetKind: edVencedora ? 'campeao' : undefined,
        inheritedTargetId: edVencedora ? edVencedora.id : undefined,
        isEmpty: raw.length === 0,
        items: resolvedItems,
        counts,
      });
    }

    return list;
  }, [campeoes, recopas, associados, firstTokenCounts]);

  const auditSummary = useMemo(() => {
    let vinculado = 0;
    let semVinculo = 0;
    let vaga = 0;
    let semElenco = 0;
    for (const e of auditEntries) {
      if (e.isEmpty) semElenco += 1;
      vinculado += e.counts.vinculado;
      semVinculo += e.counts.semVinculo;
      vaga += e.counts.vaga;
    }
    return { vinculado, semVinculo, vaga, semElenco };
  }, [auditEntries]);

  const filteredPickerAssociados = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return associadosOrdenados;
    return associadosOrdenados.filter(
      (a) =>
        a.nome.toLowerCase().includes(q) ||
        (a.apelido || '').toLowerCase().includes(q)
    );
  }, [associadosOrdenados, pickerSearch]);

  const formatAnoSemestre = (c: CampeaoHistorico): string => {
    if (c.semestre && c.ano) return `${c.semestre}º Semestre / ${c.ano}`;
    if (c.ano) return `Ano ${c.ano}`;
    if (c.dataInicio) return `Início ${formatDataBR(c.dataInicio)}`;
    return 'Ano/semestre a preencher';
  };

  return (
    <div className="space-y-6">
      {/* Banner História + Troféu */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0C2422] border border-emerald-900/70 text-white">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px]">
          <div className="p-5 sm:p-7 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[11px] font-bold">
                Tradição &amp; História
              </span>
              {isDirecao && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoriaDraft(configuracoes.historiaResumo);
                    setAnoCriacaoDraft(configuracoes.rotuloCriacao);
                    setEditingHistoria(!editingHistoria);
                  }}
                  className="text-xs font-semibold text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{editingHistoria ? 'Fechar' : 'Editar História'}</span>
                </button>
              )}
            </div>

            <h2 className="font-display text-2xl font-extrabold">
              História do Baba da Chácara
            </h2>
            <p className="text-xs text-[#A3E635] font-semibold">
              Fundação: {configuracoes.rotuloCriacao} · Presidente: {configuracoes.presidente}
            </p>

            {editingHistoria ? (
              <div className="space-y-2.5 pt-2">
                <input
                  type="text"
                  value={anoCriacaoDraft}
                  onChange={(e) => setAnoCriacaoDraft(e.target.value)}
                  placeholder="Ano oficial de criação"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#071716] border border-emerald-800 text-xs text-white"
                />
                <textarea
                  rows={3}
                  value={historiaDraft}
                  onChange={(e) => setHistoriaDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#071716] border border-emerald-800 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      rotuloCriacao: anoCriacaoDraft,
                      historiaResumo: historiaDraft,
                    });
                    setEditingHistoria(false);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                >
                  Salvar História
                </button>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {configuracoes.historiaResumo}
              </p>
            )}
          </div>

          <div className="hidden lg:block relative">
            <img
              src="/src/assets/images/trophy_libertadores_club_1796348328043.jpg"
              alt="Troféu Baba da Chácara"
              className="w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0C2422] to-transparent" />
          </div>
        </div>
      </section>

      {/* Checklist "Registros para Confirmar" para a Direção */}
      {isDirecao && pendentesConfirmacao.length > 0 && (
        <section className="rounded-2xl bg-amber-500/10 border border-amber-400/45 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h2 className="font-display text-sm font-extrabold uppercase tracking-wider">
              Registros Históricos para Confirmar ({pendentesConfirmacao.length})
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Estes pontos vieram com divergência ou dados parciais no levantamento inicial. Revise e edite ou confirme quando validar com a turma:
          </p>
          <div className="space-y-2">
            {pendentesConfirmacao.map((item) => (
              <div
                key={`conf-${item.id}`}
                className="p-3 rounded-xl bg-white dark:bg-[#0C2422] border border-amber-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {item.rotuloEdicao} — {item.temaCampeonato} ({item.nomeTimeCampeao})
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {item.confirmarMotivo || item.observacoes}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditHist(item)}
                    className="min-h-[34px] px-3 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-[11px] font-bold cursor-pointer"
                  >
                    Editar registro
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCampeao(item.id, {
                        confirmar: false,
                        confirmarMotivo: undefined,
                      })
                    }
                    className="min-h-[34px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmar assim</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* RECOPA BABA DA CHÁCARA */}
      <section className="bg-gradient-to-br from-[#0C2422] via-[#112E2B] to-[#071716] border-2 border-[#A3E635]/50 rounded-3xl p-5 sm:p-6 text-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#A3E635]">
              <Sparkles className="w-3.5 h-3.5" />
              Finalíssima Anual · Jogo Único
            </span>
            <h2 className="font-display text-xl font-extrabold mt-0.5">
              RECOPA Baba da Chácara
            </h2>
            <p className="text-xs text-slate-300">
              Confronto anual entre o Campeão do 1º Semestre e o Campeão do 2º Semestre.
            </p>
          </div>
          {isDirecao && (
            <button
              type="button"
              onClick={() =>
                onAddRecopa({
                  ano: 2024,
                  titulo: 'RECOPA Baba da Chácara 2024',
                  campeao1Semestre: 'A preencher (1º Sem 2024)',
                  tema1Semestre: '1º Semestre 2024',
                  campeao2Semestre: 'A preencher (2º Sem 2024)',
                  tema2Semestre: '2º Semestre 2024',
                  placar1Semestre: null,
                  placar2Semestre: null,
                  vencedorRecopa: 'A preencher',
                  local: 'Chácara Alegria',
                })
              }
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Recopa</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {recopas.map((r) => (
            <div
              key={r.id}
              className="p-4 rounded-2xl bg-[#071716]/80 border border-emerald-900/60 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-[#A3E635]">
                  {r.titulo}
                </span>
                {isDirecao && (
                  <button
                    type="button"
                    onClick={() =>
                      editingRecopaId === r.id ? setEditingRecopaId(null) : startEditRecopa(r)
                    }
                    className="text-xs text-slate-300 hover:text-[#A3E635] cursor-pointer"
                  >
                    {editingRecopaId === r.id ? 'Fechar' : 'Editar'}
                  </button>
                )}
              </div>

              {editingRecopaId === r.id ? (
                <div className="space-y-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#A3E635]">
                      Campeão 1º Semestre (lista de edições)
                    </label>
                    <select
                      value={recopaEdicao1Id}
                      onChange={(e) => handlePickRecopaSemestre(1, e.target.value)}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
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
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#A3E635]">
                      Campeão 2º Semestre (lista de edições)
                    </label>
                    <select
                      value={recopaEdicao2Id}
                      onChange={(e) => handlePickRecopaSemestre(2, e.target.value)}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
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
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={recopaPlacar1}
                      onChange={(e) => setRecopaPlacar1(e.target.value)}
                      placeholder="Gols 1º Sem"
                      className="min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                    />
                    <input
                      type="number"
                      value={recopaPlacar2}
                      onChange={(e) => setRecopaPlacar2(e.target.value)}
                      placeholder="Gols 2º Sem"
                      className="min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Vencedor da Recopa
                    </label>
                    <select
                      value={recopaEdicaoVencedoraId}
                      onChange={(e) => handlePickRecopaVencedora(e.target.value)}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                    >
                      <option value="">Escolher edição vencedora (ou preencher abaixo)...</option>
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
                      placeholder="Campeão da Recopa (preenchido automaticamente)"
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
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
                        });
                        setEditingRecopaId(null);
                      }}
                      className="min-h-[36px] px-4 rounded-lg bg-[#A3E635] text-[#071716] font-bold cursor-pointer"
                    >
                      Salvar Recopa
                    </button>
                    <button
                      type="button"
                      onClick={() => openChampionPicker('recopa', r.id, r.titulo)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#112E2B] border border-emerald-700/60 text-[#A3E635] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Elenco específico ({r.elencoDetalhado?.length || 0})</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
                    <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{r.campeao1Semestre}</p>
                        <span className="text-[10px] text-slate-400 block truncate">{r.tema1Semestre}</span>
                      </div>
                      {!isPlaceholderTeamName(r.campeao1Semestre) && (
                        <TeamEscudo nomeTime={r.campeao1Semestre} size="md" />
                      )}
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-[#112E2B] font-mono font-bold text-[#A3E635] shrink-0">
                      {r.placar1Semestre !== null && r.placar2Semestre !== null
                        ? `${r.placar1Semestre} × ${r.placar2Semestre}`
                        : 'VS'}
                    </div>
                    <div className="flex items-center gap-2 min-w-0 text-left">
                      {!isPlaceholderTeamName(r.campeao2Semestre) && (
                        <TeamEscudo nomeTime={r.campeao2Semestre} size="md" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{r.campeao2Semestre}</p>
                        <span className="text-[10px] text-slate-400 block truncate">{r.tema2Semestre}</span>
                      </div>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-emerald-900/50 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-300 inline-flex items-center gap-1.5 min-w-0">
                      <span>Troféu:</span>
                      {!isPlaceholderTeamName(r.vencedorRecopa) && (
                        <TeamEscudo nomeTime={r.vencedorRecopa} size="2xs" />
                      )}
                      <strong className="text-white truncate">{r.vencedorRecopa}</strong>
                    </span>
                    <span className="text-slate-400 shrink-0">{r.dataJogo || r.local}</span>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* MAIORES CAMPEÕES (POR JOGADOR / POR TIME) */}
      <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500 shrink-0" />
              <span>Maiores Campeões</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Soma histórica de campeonatos, Copas Vinícius Moreira e Recopas oficiais.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60">
              {(
                [
                  { id: 'jogador' as const, label: 'Por jogador' },
                  { id: 'time' as const, label: 'Por time' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setRankingModo(tab.id);
                    setShowAllRanking(false);
                    setExpandedRankKey(null);
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    rankingModo === tab.id
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <ShareMenuButton
              compact
              label="Compartilhar"
              disabledReason={
                rankingAtual.length === 0 ? 'Nenhum título registrado ainda' : undefined
              }
              onShareImage={() => {
                const texto = buildTextoMaioresCampeoesWhatsApp({
                  modo: rankingModo,
                  items: rankingAtual,
                });
                return compartilharImagemMaioresCampeoes({
                  campeonato: campeonatoShareMeta,
                  modo: rankingModo,
                  items: rankingAtual,
                  shareText: texto,
                });
              }}
              onShareText={() => {
                const texto = buildTextoMaioresCampeoesWhatsApp({
                  modo: rankingModo,
                  items: rankingAtual,
                });
                return compartilharTextoWhatsApp('Maiores Campeões — Baba da Chácara', texto);
              }}
              onCopyText={() => {
                const texto = buildTextoMaioresCampeoesWhatsApp({
                  modo: rankingModo,
                  items: rankingAtual,
                });
                return copiarTextoSeguro(texto);
              }}
            />
          </div>
        </div>

        {hasConfirmarAtual && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-400/35 rounded-xl px-3 py-2 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Itens marcados com <strong>⚠ a confirmar</strong> dependem de edição histórica ou vínculo em revisão pela Diretoria.
            </span>
          </p>
        )}

        {rankingVisivel.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            Nenhum título oficial registrado nesta categoria ainda.
          </p>
        ) : (
          <div className="space-y-2">
            {rankingVisivel.map((item) => {
              const isExpanded = expandedRankKey === `${rankingModo}:${item.chave}`;
              const breakdown = formatBreakdown(item);
              const isPodium = item.posicao <= 3;

              return (
                <div
                  key={`${rankingModo}:${item.chave}`}
                  className={`rounded-xl border transition-colors ${
                    isPodium
                      ? 'bg-amber-400/5 border-amber-400/40'
                      : 'bg-slate-50 dark:bg-[#071716]/75 border-slate-200 dark:border-emerald-900/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRankKey((prev) =>
                        prev === `${rankingModo}:${item.chave}`
                          ? null
                          : `${rankingModo}:${item.chave}`
                      )
                    }
                    className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 text-center font-mono text-sm font-extrabold text-slate-800 dark:text-white shrink-0">
                        {renderMedal(item.posicao)}
                      </span>
                      {rankingModo === 'time' ? (
                        <TeamEscudo
                          team={'team' in item ? item.team : undefined}
                          nomeTime={item.nomeDisplay}
                          size="xs"
                        />
                      ) : (
                        'team' in item &&
                        item.team && <TeamEscudo team={item.team} size="2xs" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                            {item.nomeDisplay}
                          </span>
                          {item.aConfirmar && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold shrink-0">
                              ⚠ a confirmar
                            </span>
                          )}
                        </div>
                        {breakdown && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {breakdown}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-lg bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] font-mono text-xs font-extrabold tabular-nums">
                        {item.total} {item.total === 1 ? 'taça' : 'taças'}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isExpanded && item.conquistas.length > 0 && (
                    <div className="px-3.5 pb-3 pt-1 border-t border-slate-200/70 dark:border-emerald-900/40 flex flex-wrap gap-1.5">
                      {item.conquistas.map((conq: ConquistaTituloItem) => (
                        <span
                          key={conq.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                            conq.confirmar
                              ? 'bg-amber-400/15 border-amber-400/40 text-amber-700 dark:text-amber-300'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span>{conq.rotulo}</span>
                          {conq.tema && <span className="opacity-75">· {conq.tema}</span>}
                          {rankingModo === 'jogador' && conq.timeNome && (
                            <span className="text-[#65A30D] dark:text-[#A3E635]">
                              ({conq.timeNome})
                            </span>
                          )}
                          {conq.confirmar && <span>⚠</span>}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {rankingAtual.length > 10 && (
          <button
            type="button"
            onClick={() => setShowAllRanking((p) => !p)}
            className="w-full min-h-[38px] rounded-xl bg-slate-100 dark:bg-[#071716] hover:bg-slate-200 dark:hover:bg-[#112E2B] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {showAllRanking
              ? 'Mostrar Top 10'
              : `Ver todos (${rankingAtual.length})`}
          </button>
        )}
      </section>

      {/* VIRGENS DE TÍTULOS (recolhida por padrão, sem PII) */}
      {associados.length > 0 && (
        <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setVirgensExpanded((p) => !p)}
              className="flex items-center gap-2.5 text-left cursor-pointer min-w-0 flex-1"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    Virgens de Títulos
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 font-mono text-xs font-extrabold text-[#65A30D] dark:text-[#A3E635]">
                    {titulosCalc.virgens.length}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Quem ainda sonha com a primeira taça
                </p>
              </div>
              {virgensExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            <ShareMenuButton
              compact
              label="Compartilhar"
              onShareImage={() => {
                const texto = buildTextoVirgensDeTitulosWhatsApp({
                  items: titulosCalc.virgens,
                });
                return compartilharImagemVirgensDeTitulos({
                  campeonato: campeonatoShareMeta,
                  items: titulosCalc.virgens,
                  shareText: texto,
                });
              }}
              onShareText={() => {
                const texto = buildTextoVirgensDeTitulosWhatsApp({
                  items: titulosCalc.virgens,
                });
                return compartilharTextoWhatsApp('Virgens de Títulos — Baba da Chácara', texto);
              }}
              onCopyText={() => {
                const texto = buildTextoVirgensDeTitulosWhatsApp({
                  items: titulosCalc.virgens,
                });
                return copiarTextoSeguro(texto);
              }}
            />
          </div>

          {virgensExpanded && (
            <div className="pt-2 border-t border-slate-100 dark:border-emerald-900/40">
              {titulosCalc.virgens.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  Todos os associados oficiais ativos já conquistaram pelo menos um título!
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {titulosCalc.virgens.map((v) => (
                    <div
                      key={v.associadoId}
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {v.team && <TeamEscudo team={v.team} size="2xs" />}
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {v.nomeDisplay}
                          {v.ehCapitao ? ' (C)' : ''}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                        {v.ehGoleiro ? 'Goleiro' : v.posicaoCampo}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* AUDITORIA DE TÍTULOS (só Direção) */}
      {isDirecao && (
        <section className="bg-white dark:bg-[#0C2422] border border-emerald-500/40 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setAuditoriaOpen((p) => !p)}
              className="flex items-center gap-2.5 text-left cursor-pointer min-w-0 flex-1"
            >
              <ClipboardCheck className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  Auditoria de Títulos (Só Direção)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Verifique vínculos do elenco de cada edição e Recopa para que todos os títulos apareçam no perfil dos atletas.
                </p>
              </div>
              {auditoriaOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60">
              <button
                type="button"
                onClick={() => setAuditoriaFiltro('todas')}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                  auditoriaFiltro === 'todas'
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Todas ({auditEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setAuditoriaFiltro('pendencias')}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                  auditoriaFiltro === 'pendencias'
                    ? 'bg-amber-400 text-[#071716]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Com pendências
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 block">
                Vinculado
              </span>
              <span className="font-mono text-base font-extrabold text-emerald-700 dark:text-[#A3E635]">
                {auditSummary.vinculado}
              </span>
            </div>
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/35">
              <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 block">
                Sem vínculo
              </span>
              <span className="font-mono text-base font-extrabold text-amber-700 dark:text-amber-300">
                {auditSummary.semVinculo}
              </span>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50">
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                Vaga a preencher
              </span>
              <span className="font-mono text-base font-extrabold text-slate-700 dark:text-slate-200">
                {auditSummary.vaga}
              </span>
            </div>
            <div className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30">
              <span className="text-[10px] font-bold uppercase text-red-600 dark:text-red-300 block">
                Elenco não preenchido
              </span>
              <span className="font-mono text-base font-extrabold text-red-600 dark:text-red-300">
                {auditSummary.semElenco}
              </span>
            </div>
          </div>

          {auditoriaOpen && (
            <div className="space-y-3">
              {auditEntries
                .filter((entry) =>
                  auditoriaFiltro === 'todas'
                    ? true
                    : entry.isEmpty || entry.counts.semVinculo > 0 || entry.counts.vaga > 0
                )
                .map((entry) => {
                  const targetKindForBind = entry.inheritedTargetKind || entry.kind;
                  const targetIdForBind = entry.inheritedTargetId || entry.id;

                  return (
                    <div
                      key={entry.key}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/50 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                entry.kind === 'recopa'
                                  ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                              }`}
                            >
                              {entry.kind === 'recopa' ? 'Recopa' : 'Edição'}
                            </span>
                            <h3 className="font-bold text-slate-900 dark:text-white truncate">
                              {entry.titulo}
                            </h3>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Campeão: <strong>{entry.timeNome}</strong>
                            {entry.inheritedFromLabel
                              ? ` · Usando elenco de ${entry.inheritedFromLabel}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {entry.counts.semVinculo > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                              {entry.counts.semVinculo} sem vínculo
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openChampionPicker(entry.kind, entry.id, entry.titulo)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#A3E635]/15 hover:bg-[#A3E635]/25 border border-[#A3E635]/40 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Escolher jogadores campeões</span>
                          </button>
                        </div>
                      </div>

                      {entry.isEmpty ? (
                        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/40 flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>Elenco não preenchido</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => openChampionPicker(entry.kind, entry.id, entry.titulo)}
                            className="min-h-[34px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>Escolher jogadores campeões</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {entry.items.map(({ index, item, status, associado }) => (
                            <div
                              key={`${entry.key}-${item.id}-${index}`}
                              className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                                    status === 'vinculado'
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635]'
                                      : status === 'vaga'
                                      ? 'bg-slate-200 dark:bg-[#112E2B] text-slate-500 dark:text-slate-400'
                                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {status === 'vinculado'
                                    ? 'Vinculado'
                                    : status === 'vaga'
                                    ? 'Vaga a preencher'
                                    : 'Sem vínculo'}
                                </span>
                                <span className="font-bold text-slate-900 dark:text-white truncate">
                                  {item.nome}
                                  {item.ehGoleiro ? ' (G)' : ''}
                                  {item.ehCapitao ? ' (C)' : ''}
                                </span>
                                {status === 'vinculado' && associado && (
                                  <span className="text-[11px] text-emerald-700 dark:text-emerald-300 truncate">
                                    → {associado.apelido || associado.nome} ({associado.nome})
                                  </span>
                                )}
                              </div>

                              {status === 'sem_vinculo' && (
                                <select
                                  value=""
                                  onChange={(e) =>
                                    handleBindElencoAssociado(
                                      targetKindForBind,
                                      targetIdForBind,
                                      index,
                                      e.target.value
                                    )
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg border border-amber-400/50 bg-slate-50 dark:bg-[#071716] text-[11px] font-semibold text-slate-900 dark:text-white sm:max-w-[230px]"
                                >
                                  <option value="">Vincular associado...</option>
                                  {associadosOrdenados.map((a) => (
                                    <option key={`bind-${a.id}`} value={a.id}>
                                      {a.apelido || a.nome} — {a.nome}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* Galeria de Edições */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Galeria de Campeões (1ª à 12ª Edição + Copa Vinícius Moreira)</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {configuracoes.frequenciaCampeonatos}
            </span>
          </div>

          {isDirecao && (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
              {onOpenEscudoManager && (
                <button
                  type="button"
                  onClick={onOpenEscudoManager}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Gerenciar Escudos</span>
                </button>
              )}
              {onOpenImportarCopaFacil && (
                <button
                  type="button"
                  onClick={() => onOpenImportarCopaFacil('__new_hist__')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] hover:bg-slate-200 dark:hover:bg-[#163A36] border border-slate-200 dark:border-emerald-800/60 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Importar Copa Fácil</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onAddCampeao({
                    numeroEdicao: null,
                    rotuloEdicao: 'Nova Edição',
                    semestre: null,
                    ano: null,
                    temaCampeonato: 'A preencher',
                    nomeCopa: 'Copa Baba da Chácara',
                    formato: 'A preencher',
                    nomeTimeCampeao: 'A preencher',
                    nomeVice: 'A preencher',
                    artilheiro: 'A preencher',
                    observacoes: 'Edição adicionada pela Direção.',
                    timesParticipantes: [],
                    jogadoresCampeoes: [],
                    elencoDetalhado: [],
                  })
                }
                className="min-h-[38px] px-3.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar Edição</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {campeoes.map((c) => {
            const isMemorialCopa = c.nomeCopa === 'Copa Vinícius Moreira';
            const elencoChips: CampeaoElencoItem[] =
              c.elencoDetalhado && c.elencoDetalhado.length > 0
                ? c.elencoDetalhado
                : (c.jogadoresCampeoes || []).map((nome, idx) => ({
                    id: `leg-${c.id}-${idx}`,
                    nome,
                    vagaPreencher: nome.toLowerCase().includes('preencher'),
                  }));

            return (
              <div
                key={c.id}
                className={`bg-white dark:bg-[#0C2422] border rounded-2xl p-4 space-y-3 ${
                  c.confirmar
                    ? 'border-amber-400/60'
                    : isMemorialCopa
                    ? 'border-[#C9A227]/60'
                    : 'border-slate-200 dark:border-emerald-900/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                        {c.rotuloEdicao}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatAnoSemestre(c)}
                      </span>
                      {c.confirmar && (
                        <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                          Confirmar
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
                      {c.temaCampeonato}
                    </h3>
                    {isMemorialCopa && (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-lg bg-[#10161B] border border-[#C9A227]/50 text-[#D4AF37] text-[10px] font-semibold">
                        <Star className="w-3 h-3" />
                        <span>Em homenagem a Vinícius &quot;Bolt&quot; Moreira</span>
                      </span>
                    )}
                  </div>

                  {isDirecao && (
                    <div className="flex items-center gap-1 shrink-0">
                      {onOpenImportarCopaFacil && c.id !== 'hist-12' && (
                        <button
                          type="button"
                          onClick={() => onOpenImportarCopaFacil(c.id)}
                          title="Importar dados do Copa Fácil para esta edição"
                          className="min-h-[34px] px-2.5 rounded-lg bg-[#A3E635]/15 border border-[#A3E635]/35 text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Importar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          editingHistId === c.id ? setEditingHistId(null) : startEditHist(c)
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {editingHistId === c.id ? 'Fechar' : 'Editar'}
                      </button>
                      {c.id !== 'hist-12' && (
                        <button
                          type="button"
                          onClick={() => onDeleteCampeao(c.id)}
                          aria-label="Excluir edição"
                          className="min-h-[34px] px-2 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {editingHistId === c.id ? (
                  <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={rotuloDraft}
                        onChange={(e) => setRotuloDraft(e.target.value)}
                        placeholder="Rótulo (ex.: 10ª Edição)"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={temaDraft}
                        onChange={(e) => setTemaDraft(e.target.value)}
                        placeholder="Tema da edição"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={nomeCopaDraft}
                        onChange={(e) => setNomeCopaDraft(e.target.value)}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      >
                        <option value="Copa Baba da Chácara">Copa Baba da Chácara</option>
                        <option value="Copa Vinícius Moreira">Copa Vinícius Moreira (Memorial Bolt)</option>
                      </select>
                      <input
                        type="text"
                        value={formatoDraft}
                        onChange={(e) => setFormatoDraft(e.target.value)}
                        placeholder="Formato (ex.: 5 times / coletes)"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={semestreDraft}
                        onChange={(e) => setSemestreDraft(e.target.value)}
                        className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      >
                        <option value="">Semestre a preencher</option>
                        <option value="1">1º Semestre</option>
                        <option value="2">2º Semestre</option>
                      </select>
                      <input
                        type="number"
                        value={anoDraft}
                        onChange={(e) => setAnoDraft(e.target.value)}
                        placeholder="Ano (opcional)"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                      <input
                        type="date"
                        value={dataInicioDraft}
                        onChange={(e) => setDataInicioDraft(e.target.value)}
                        className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={campeaoDraft}
                      onChange={(e) => setCampeaoDraft(e.target.value)}
                      placeholder="Time / Seleção Campeã"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={viceDraft}
                        onChange={(e) => setViceDraft(e.target.value)}
                        placeholder="Vice-campeão"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={artilheiroDraft}
                        onChange={(e) => setArtilheiroDraft(e.target.value)}
                        placeholder="Artilheiro"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={timesParticipantesDraft}
                      onChange={(e) => setTimesParticipantesDraft(e.target.value)}
                      placeholder="Times participantes (separados por vírgula)"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <textarea
                      rows={2}
                      value={jogadoresCampeoesDraft}
                      onChange={(e) => setJogadoresCampeoesDraft(e.target.value)}
                      placeholder="Elenco campeão separado por vírgula (ex.: Yuri (capitão), Railan (goleiro))"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={obsHistDraft}
                      onChange={(e) => setObsHistDraft(e.target.value)}
                      placeholder="Observações"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmarDraft}
                        onChange={(e) => setConfirmarDraft(e.target.checked)}
                      />
                      <span>Manter marcado como &quot;Confirmar&quot;</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => saveEditHist(c.id)}
                      className="w-full min-h-[38px] px-4 rounded-lg bg-[#A3E635] text-[#071716] font-bold cursor-pointer"
                    >
                      Salvar Edição Histórica
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    <p className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                      {!isPlaceholderTeamName(c.nomeTimeCampeao) ? (
                        <TeamEscudo nomeTime={c.nomeTimeCampeao} size="sm" />
                      ) : (
                        <Award className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                      )}
                      <span>Campeão: {c.nomeTimeCampeao}</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                      <span>Vice:</span>
                      {!isPlaceholderTeamName(c.nomeVice) && (
                        <TeamEscudo nomeTime={c.nomeVice} size="2xs" />
                      )}
                      <span>{c.nomeVice}</span>
                      <span>· Artilheiro: {c.artilheiro}</span>
                    </p>
                    {c.placarFinal && (
                      <p className="text-[11px] font-semibold text-[#65A30D] dark:text-[#A3E635]">
                        Final: {c.placarFinal}
                      </p>
                    )}
                    {c.formato && c.formato !== 'A preencher' && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Formato: {c.formato}
                      </p>
                    )}
                    {c.timesParticipantes && c.timesParticipantes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Shield className="w-3 h-3 shrink-0" />
                          <span>Participantes:</span>
                        </span>
                        {c.timesParticipantes.map((pName, pIdx) => (
                          <span
                            key={`${c.id}-part-${pIdx}`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-slate-700 dark:text-slate-200"
                          >
                            {!isPlaceholderTeamName(pName) && (
                              <TeamEscudo nomeTime={pName} size="2xs" />
                            )}
                            <span>{pName}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {elencoChips.length > 0 && (
                      <div className="pt-1 space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635] block">
                          Elenco Campeão
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {elencoChips.map((item) => (
                            <span
                              key={item.id}
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                                item.vagaPreencher
                                  ? 'bg-slate-100 dark:bg-[#071716]/50 border-dashed border-slate-300 dark:border-emerald-900/50 text-slate-400'
                                  : item.confirmar
                                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#A3E635]/10 border-[#A3E635]/30 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {item.nome}
                              {item.ehGoleiro ? ' (G)' : ''}
                              {item.ehCapitao ? ' (C)' : ''}
                              {item.confirmar ? ' · Confirmar' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {((c.classificacaoSnapshot?.length || 0) > 0 ||
                      (c.jogosSnapshot?.length || 0) > 0 ||
                      (c.artilhariaSnapshot?.length || 0) > 0) && (
                      <div className="pt-1.5 border-t border-slate-100 dark:border-emerald-900/40">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSnapshotId((prev) => (prev === c.id ? null : c.id))
                          }
                          className="w-full min-h-[34px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/80 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-between text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
                        >
                          <span>
                            Dados importados (
                            {[
                              c.classificacaoSnapshot?.length
                                ? `${c.classificacaoSnapshot.length} times`
                                : '',
                              c.jogosSnapshot?.length ? `${c.jogosSnapshot.length} jogos` : '',
                              c.artilhariaSnapshot?.length
                                ? `${c.artilhariaSnapshot.length} artilheiros`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                            )
                          </span>
                          {expandedSnapshotId === c.id ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {expandedSnapshotId === c.id && (
                          <div className="mt-2 space-y-3 text-[11px]">
                            {c.classificacaoSnapshot && c.classificacaoSnapshot.length > 0 && (
                              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-emerald-900/50">
                                <table className="w-full text-left border-collapse tabular-nums">
                                  <thead>
                                    <tr className="bg-slate-50 dark:bg-[#071716] text-[10px] uppercase text-slate-500 dark:text-slate-400">
                                      <th className="py-1.5 px-2">#</th>
                                      <th className="py-1.5 px-2">Time</th>
                                      <th className="py-1.5 px-1.5 text-center">PTS</th>
                                      <th className="py-1.5 px-1.5 text-center">J</th>
                                      <th className="py-1.5 px-1.5 text-center">V</th>
                                      <th className="py-1.5 px-1.5 text-center">SG</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40">
                                    {c.classificacaoSnapshot.map((row, idx) => (
                                      <tr key={`${c.id}-cls-${idx}`}>
                                        <td className="py-1.5 px-2 font-mono font-bold text-slate-400">
                                          {row.posicao ?? idx + 1}º
                                        </td>
                                        <td className="py-1.5 px-2 font-semibold text-slate-800 dark:text-white">
                                          <span className="inline-flex items-center gap-1.5">
                                            {!isPlaceholderTeamName(row.timeNome) && (
                                              <TeamEscudo nomeTime={row.timeNome} size="xs" />
                                            )}
                                            <span>{row.timeNome}</span>
                                          </span>
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono font-extrabold text-[#65A30D] dark:text-[#A3E635]">
                                          {row.pontos}
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono">
                                          {row.jogos}
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono">
                                          {row.vitorias}
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono">
                                          {row.golsPro - row.golsContra}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {c.jogosSnapshot && c.jogosSnapshot.length > 0 && (
                              <div className="space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                  Jogos Registrados
                                </span>
                                <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                                  {c.jogosSnapshot.map((jg, idx) => (
                                    <div
                                      key={`${c.id}-jg-${idx}`}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#071716]/70 border border-slate-200/70 dark:border-emerald-900/40 flex items-center justify-between gap-2 tabular-nums"
                                    >
                                      <span className="inline-flex items-center justify-end gap-1.5 flex-1 min-w-0 font-semibold text-slate-800 dark:text-slate-100 text-right">
                                        <span className="truncate">{jg.timeA}</span>
                                        {!isPlaceholderTeamName(jg.timeA) && (
                                          <TeamEscudo nomeTime={jg.timeA} size="xs" />
                                        )}
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-white dark:bg-[#0C2422] font-mono font-extrabold text-slate-900 dark:text-[#A3E635] shrink-0">
                                        {jg.placarA !== null && jg.placarB !== null
                                          ? `${jg.placarA} × ${jg.placarB}`
                                          : '×'}
                                      </span>
                                      <span className="inline-flex items-center gap-1.5 flex-1 min-w-0 font-semibold text-slate-800 dark:text-slate-100 text-left">
                                        {!isPlaceholderTeamName(jg.timeB) && (
                                          <TeamEscudo nomeTime={jg.timeB} size="xs" />
                                        )}
                                        <span className="truncate">{jg.timeB}</span>
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {c.artilhariaSnapshot && c.artilhariaSnapshot.length > 0 && (
                              <div className="space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                  Artilharia
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {c.artilhariaSnapshot.slice(0, 12).map((art, idx) => (
                                    <span
                                      key={`${c.id}-art-${idx}`}
                                      className="px-2 py-0.5 rounded-lg bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-slate-700 dark:text-slate-200 font-medium tabular-nums"
                                    >
                                      {art.jogador}
                                      {art.time ? ` (${art.time})` : ''} ·{' '}
                                      <strong className="text-[#65A30D] dark:text-[#A3E635]">
                                        {art.gols}
                                      </strong>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    {c.observacoes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                        {c.observacoes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Modal: Escolher jogadores campeões */}
      {isDirecao && pickerTarget && (
        <div
          className="fixed inset-0 z-[82] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#071716] text-white border-b border-emerald-900/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-base font-extrabold truncate">
                  Escolher jogadores campeões
                </h3>
                <p className="text-xs text-[#A3E635] truncate">{pickerTarget.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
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
                {Object.keys(pickerSelected).length} jogador(es) selecionado(s). Marque Goleiro ou Capitão quando aplicável.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
              {filteredPickerAssociados.map((a) => {
                const selected = pickerSelected[a.id];
                const isChecked = Boolean(selected);
                return (
                  <div
                    key={`pick-assoc-${a.id}`}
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
                onClick={() => setPickerTarget(null)}
                className="flex-1 min-h-[40px] rounded-xl bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveChampionPicker}
                className="flex-1 min-h-[40px] rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                Salvar Elenco Campeão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
