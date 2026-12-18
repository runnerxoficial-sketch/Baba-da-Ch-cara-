import { ChangeEvent, useMemo, useState } from 'react';
import {
  Award,
  CalendarDays,
  Camera,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Scale,
  Star,
  Tag,
  Trophy,
  X,
} from 'lucide-react';
import {
  Associado,
  CampeaoElencoItem,
  CampeaoHistorico,
  CredencialAcessoRegistro,
  DirecaoPermissao,
  Jogo,
  JogoEvento,
  NivelAcesso,
  NotaResumoDoc,
  ProcessoDisciplinarAnual,
  RecopaEdicao,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import {
  DIRETORIA_PERMISSOES_LABELS,
  DIRETORIA_PERMISSOES_PADRAO,
  formatarCelular,
  isDefaultPasswordHash,
  isDiretoriaPerfilAtivo,
  normalizarCelular,
  SENHA_PADRAO_UNICA,
} from '../utils/phoneAuth';
import { compartilharTextoWhatsApp, copiarTextoSeguro } from '../utils/whatsappShare';
import {
  formatBRL,
  formatDataBR,
  isMultaDisciplinarAtiva,
} from '../utils/financeiroHelpers';
import {
  formatNotaMediaPt,
  isJogadorLinhaElegivel,
  podeVerNotaDoJogador,
} from '../utils/notasJogadores';
import {
  calcularTitulosEParticipacoesJogador,
  EstatisticaJogador,
  getAssociadoApelidosList,
  getRecopaEdicaoVencedora,
  normalizePersonToken,
} from '../utils/tournamentEngine';
import {
  ComissaoDecisaoModal,
  ComissaoStatusBadge,
  getComissaoDecisaoSummary,
} from './ComissaoDecisaoModal';
import { TeamEscudo } from './TeamEscudo';

interface AssociadoPerfilModalProps {
  associado: Associado | null;
  onClose: () => void;
  stats?: EstatisticaJogador;
  time?: TimeCampeonato;
  nivelAcesso: NivelAcesso;
  currentUserId?: string;
  loggedAssociado?: Associado | null;
  campeonatoAtualRotulo: string;
  campeoesHistoricos?: CampeaoHistorico[];
  recopas?: RecopaEdicao[];
  associados?: Associado[];
  disciplinaProcessos?: ProcessoDisciplinarAnual[];
  jogos?: Jogo[];
  eventos?: JogoEvento[];
  sumulas?: SumulaJogo[];
  credenciaisAcesso?: Record<string, CredencialAcessoRegistro>;
  notasResumo?: NotaResumoDoc | null;
  notasResumoAno?: number;
  onUpdateAssociado: (id: string, patch: Partial<Associado>) => void;
  onUpdateProcesso?: (id: string, patch: Partial<ProcessoDisciplinarAnual>) => void;
  onAddCampeaoHistorico?: (novo: Omit<CampeaoHistorico, 'id'>) => void;
  onUpdateCampeaoHistorico?: (id: string, patch: Partial<CampeaoHistorico>) => void;
  onAddRecopa?: (nova: Omit<RecopaEdicao, 'id'>) => void;
  onUpdateRecopa?: (id: string, patch: Partial<RecopaEdicao>) => void;
  onGenerateInviteLink?: (associadoId: string) => Promise<string> | string;
  onResetOrSetUserPassword?: (params: {
    associadoId: string;
    novaSenha?: string;
    resetToDefault?: boolean;
    senhaAtual?: string;
  }) => Promise<{ ok: boolean; message: string }>;
}

function getAthleteInitials(nome: string): string {
  const parts = nome
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function comprimirFotoParaBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 180;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponível'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', 0.8);
        if (webp.startsWith('data:image/webp')) {
          resolve(webp);
          return;
        }
        resolve(canvas.toDataURL('image/jpeg', 0.76));
      };
      img.onerror = () => reject(new Error('Falha ao carregar imagem'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });
}

export function AssociadoPerfilModal({
  associado,
  onClose,
  stats,
  time,
  nivelAcesso,
  currentUserId,
  loggedAssociado = null,
  campeonatoAtualRotulo,
  campeoesHistoricos = [],
  recopas = [],
  associados = [],
  disciplinaProcessos = [],
  jogos = [],
  credenciaisAcesso = {},
  notasResumo,
  notasResumoAno,
  onUpdateAssociado,
  onUpdateProcesso,
  onAddCampeaoHistorico,
  onUpdateCampeaoHistorico,
  onAddRecopa,
  onUpdateRecopa,
  onGenerateInviteLink,
  onResetOrSetUserPassword,
}: AssociadoPerfilModalProps) {
  const [apelido, setApelido] = useState(associado?.apelido || '');
  const [posicao, setPosicao] = useState<Associado['posicao']>(associado?.posicao || 'Linha');
  const [jogaLinhaEGolDraft, setJogaLinhaEGolDraft] = useState(
    Boolean(associado?.jogaLinhaEGol)
  );
  const [ehDirecaoDraft, setEhDirecaoDraft] = useState(
    Boolean(associado && isDiretoriaPerfilAtivo(associado))
  );
  const [cargoDirecaoDraft, setCargoDirecaoDraft] = useState(
    associado?.cargoDirecao || 'Diretoria / Súmula'
  );
  const [permissoesDirecaoDraft, setPermissoesDirecaoDraft] = useState<DirecaoPermissao[]>(
    associado?.permissoesDirecao?.length
      ? [...associado.permissoesDirecao]
      : [...DIRETORIA_PERMISSOES_PADRAO]
  );
  const [substituidoPorLesaoDraft, setSubstituidoPorLesaoDraft] = useState(
    Boolean(associado?.substituidoPorLesao)
  );
  const [inviteUrlCopied, setInviteUrlCopied] = useState<string>('');
  const [inviteCopyNotice, setInviteCopyNotice] = useState<string>('');
  const [telefoneDraft, setTelefoneDraft] = useState(associado?.telefone || '');
  const [apelidosDraftList, setApelidosDraftList] = useState<string[]>(() =>
    getAssociadoApelidosList(associado)
  );
  const [novoApelidoInput, setNovoApelidoInput] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [comissaoModalProcId, setComissaoModalProcId] = useState<string | null>(null);
  const [assignTitleOpen, setAssignTitleOpen] = useState(false);
  const [assignMode, setAssignMode] = useState<'recopa' | 'campeonato'>('recopa');
  const [assignRecopaTarget, setAssignRecopaTarget] = useState<string>(
    recopas[0]?.id || '__nova__'
  );
  const [assignRecopaAno, setAssignRecopaAno] = useState<string>('2025');
  const [assignRecopaTitulo, setAssignRecopaTitulo] = useState<string>('Recopa dos Campeões');
  const [assignRecopaTime, setAssignRecopaTime] = useState<string>('');
  const [assignCampId, setAssignCampId] = useState<string>(
    campeoesHistoricos[0]?.id || ''
  );
  const [assignEhCapitao, setAssignEhCapitao] = useState(false);
  const [assignEhGoleiro, setAssignEhGoleiro] = useState(false);
  const [assignMsg, setAssignMsg] = useState<string | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [senhaAtualDraft, setSenhaAtualDraft] = useState('');
  const [novaSenhaDraft, setNovaSenhaDraft] = useState('');
  const [confirmaSenhaDraft, setConfirmaSenhaDraft] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [photoMsg, setPhotoMsg] = useState('');

  const historicoAtleta = useMemo(() => {
    if (!associado) return null;
    return calcularTitulosEParticipacoesJogador(
      associado,
      campeoesHistoricos,
      {
        rotuloEdicao: campeonatoAtualRotulo,
        tema: '',
        participou: Boolean(time),
      },
      recopas,
      associados
    );
  }, [associado, campeoesHistoricos, recopas, associados, campeonatoAtualRotulo, time]);

  const titulosCampeonatos = useMemo(
    () => (historicoAtleta?.titulos || []).filter((t) => t.tipo !== 'recopa'),
    [historicoAtleta]
  );

  const titulosRecopas = useMemo(
    () => (historicoAtleta?.titulos || []).filter((t) => t.tipo === 'recopa'),
    [historicoAtleta]
  );

  const timelineEdicoes = useMemo(() => {
    if (!associado || !historicoAtleta) return [];
    const items: Array<{
      id: string;
      rotulo: string;
      detalhe: string;
      status: 'em_disputa' | 'campeao' | 'recopa' | 'participou';
    }> = [];

    if (time || (stats?.jogos ?? 0) > 0) {
      const jogosCamp = jogos.filter((j) => j.status === 'finalizado').length;
      items.push({
        id: 'edicao-atual',
        rotulo: campeonatoAtualRotulo,
        detalhe: `${time ? time.nomeTime : 'Participante'} · ${stats?.jogos ?? 0}J, ${
          stats?.gols ?? 0
        }G, ${stats?.assistencias ?? 0}A (${jogosCamp} jogos oficiais até aqui)`,
        status: 'em_disputa',
      });
    }

    for (const t of historicoAtleta.titulos) {
      const isRecopa = t.tipo === 'recopa';
      items.push({
        id: t.campeaoId,
        rotulo: isRecopa
          ? t.rotuloEdicao
          : `${t.rotuloEdicao}${t.temaCampeonato ? ` · ${t.temaCampeonato}` : ''}`,
        detalhe: `${isRecopa ? 'Campeão da Recopa' : 'Campeão'} pelo ${t.nomeTimeCampeao}${
          t.ehCapitao ? ' (Capitão)' : ''
        }${t.ehGoleiro ? ' (Goleiro)' : ''}`,
        status: isRecopa ? 'recopa' : 'campeao',
      });
    }

    return items;
  }, [associado, historicoAtleta, time, stats, jogos, campeonatoAtualRotulo]);

  const processosAtleta = useMemo(() => {
    if (!associado) return [];
    return disciplinaProcessos
      .filter((p) => p.associadoId === associado.id)
      .sort((a, b) => (b.dataIso || '').localeCompare(a.dataIso || ''));
  }, [associado, disciplinaProcessos]);

  const suspensaoAtiva = useMemo(
    () =>
      processosAtleta.find(
        (p) =>
          p.suspensaoStatus === 'pendente' &&
          p.suspensaoBabas > 0 &&
          (p.status !== 'absolvido' || p.suspensaoDecisao === 'aplicada')
      ),
    [processosAtleta]
  );

  if (!associado) return null;

  const isDirecao = nivelAcesso === 'direcao';
  const canEditProfile = isDirecao || (Boolean(currentUserId) && currentUserId === associado.id);
  const canSeeNota = podeVerNotaDoJogador({
    nivelAcesso,
    currentUserId,
    alvo: associado,
  });
  const ehJogadorLinha = isJogadorLinhaElegivel(associado);
  const resumoJogador = canSeeNota ? notasResumo?.medias?.[associado.id] : undefined;
  const anoResumoExibido = notasResumo?.ano || notasResumoAno || new Date().getFullYear();
  const credencialRegistro = credenciaisAcesso[associado.id];
  const usesDefaultPassword = credencialRegistro
    ? credencialRegistro.usaPadrao
    : isDefaultPasswordHash(associado.senhaHash);

  const handleDefinePassword = async () => {
    if (!onResetOrSetUserPassword) return;
    setPasswordFeedback(null);
    if (novaSenhaDraft.trim().length < 4) {
      setPasswordFeedback({ ok: false, text: 'A nova senha deve ter pelo menos 4 caracteres.' });
      return;
    }
    if (novaSenhaDraft.trim() !== confirmaSenhaDraft.trim()) {
      setPasswordFeedback({ ok: false, text: 'As senhas digitadas não coincidem.' });
      return;
    }
    if (!isDirecao && !senhaAtualDraft.trim()) {
      setPasswordFeedback({
        ok: false,
        text: `Informe a senha atual (padrão ${SENHA_PADRAO_UNICA}).`,
      });
      return;
    }
    setPasswordLoading(true);
    try {
      const res = await onResetOrSetUserPassword({
        associadoId: associado.id,
        novaSenha: novaSenhaDraft.trim(),
        senhaAtual: senhaAtualDraft.trim() || undefined,
      });
      setPasswordFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setSenhaAtualDraft('');
        setNovaSenhaDraft('');
        setConfirmaSenhaDraft('');
      }
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleResetDefaultPassword = async () => {
    if (!onResetOrSetUserPassword) return;
    setPasswordFeedback(null);
    if (!isDirecao && !senhaAtualDraft.trim()) {
      setPasswordFeedback({
        ok: false,
        text: 'Informe a senha atual para resetar para o padrão.',
      });
      return;
    }
    setPasswordLoading(true);
    try {
      const res = await onResetOrSetUserPassword({
        associadoId: associado.id,
        resetToDefault: true,
        senhaAtual: senhaAtualDraft.trim() || undefined,
      });
      setPasswordFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setSenhaAtualDraft('');
        setNovaSenhaDraft('');
        setConfirmaSenhaDraft('');
      }
    } finally {
      setPasswordLoading(false);
    }
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!canEditProfile) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await comprimirFotoParaBase64(file);
      onUpdateAssociado(associado.id, { fotoDataUrl: dataUrl });
      setPhotoMsg('Foto atualizada com sucesso.');
      setTimeout(() => setPhotoMsg(''), 2500);
    } catch {
      setPhotoMsg('Não foi possível processar esta imagem.');
    }
  };

  const apelidosExibidos = useMemo(
    () => getAssociadoApelidosList(associado),
    [associado]
  );

  const handleAddApelidoTag = () => {
    const raw = novoApelidoInput.trim();
    if (!raw) return;
    const normNew = normalizePersonToken(raw);
    const exists = apelidosDraftList.some(
      (item) => normalizePersonToken(item) === normNew || item.toLowerCase() === raw.toLowerCase()
    );
    if (!exists) {
      setApelidosDraftList((prev) => [...prev, raw]);
    }
    setNovoApelidoInput('');
  };

  const handleRemoveApelidoTag = (index: number) => {
    setApelidosDraftList((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAssignTitleToProfile = () => {
    if (!isDirecao || !associado) return;
    setAssignMsg(null);
    const playerName = associado.apelido || associado.nome;
    const newElencoEntry: CampeaoElencoItem = {
      id: `el-prof-${associado.id}-${Date.now()}`,
      nome: playerName,
      associadoId: associado.id,
      ehCapitao: assignEhCapitao || undefined,
      ehGoleiro: assignEhGoleiro || undefined,
    };

    const mergeIntoRoster = (base: CampeaoElencoItem[]): CampeaoElencoItem[] => {
      const exists = base.some(
        (item) =>
          item.associadoId === associado.id ||
          normalizePersonToken(item.nome) === normalizePersonToken(playerName)
      );
      if (exists) {
        return base.map((item) =>
          item.associadoId === associado.id ||
          normalizePersonToken(item.nome) === normalizePersonToken(playerName)
            ? {
                ...item,
                associadoId: associado.id,
                ehCapitao: assignEhCapitao || item.ehCapitao,
                ehGoleiro: assignEhGoleiro || item.ehGoleiro,
              }
            : item
        );
      }
      return [...base, newElencoEntry];
    };

    if (assignMode === 'recopa') {
      if (assignRecopaTarget === '__nova__') {
        if (!onAddRecopa) return;
        const anoNum = Math.max(2015, Number(assignRecopaAno) || new Date().getFullYear());
        const winnerName = assignRecopaTime.trim() || 'Time Campeão';
        onAddRecopa({
          ano: anoNum,
          titulo: assignRecopaTitulo.trim() || `Recopa ${anoNum}`,
          campeao1Semestre: winnerName,
          tema1Semestre: `${anoNum}/1`,
          campeao2Semestre: 'Adversário',
          tema2Semestre: `${anoNum}/2`,
          placar1Semestre: null,
          placar2Semestre: null,
          vencedorRecopa: winnerName,
          elencoDetalhado: [newElencoEntry],
        });
        setAssignMsg(`Recopa ${anoNum} cadastrada e vinculada a ${playerName} ✔`);
        setAssignTitleOpen(false);
        return;
      }

      const targetRecopa = recopas.find((r) => r.id === assignRecopaTarget);
      if (!targetRecopa || !onUpdateRecopa) return;
      const baseRoster: CampeaoElencoItem[] =
        targetRecopa.elencoDetalhado && targetRecopa.elencoDetalhado.length > 0
          ? targetRecopa.elencoDetalhado
          : (() => {
              const edVencedora = getRecopaEdicaoVencedora(targetRecopa, campeoesHistoricos);
              if (!edVencedora) return [];
              if (edVencedora.elencoDetalhado && edVencedora.elencoDetalhado.length > 0) {
                return edVencedora.elencoDetalhado;
              }
              return (edVencedora.jogadoresCampeoes || []).map((n, idx) => ({
                id: `el-rec-${targetRecopa.id}-${idx}`,
                nome: n,
              }));
            })();
      const winnerFixed =
        targetRecopa.vencedorRecopa &&
        !targetRecopa.vencedorRecopa.toLowerCase().includes('preencher') &&
        !targetRecopa.vencedorRecopa.toLowerCase().includes('definir')
          ? targetRecopa.vencedorRecopa
          : assignRecopaTime.trim() || targetRecopa.campeao1Semestre || 'Campeão';
      onUpdateRecopa(targetRecopa.id, {
        vencedorRecopa: winnerFixed,
        elencoDetalhado: mergeIntoRoster(baseRoster),
      });
      setAssignMsg(`RECOPA ${targetRecopa.ano} atribuída ao perfil ✔`);
      setAssignTitleOpen(false);
      return;
    }

    const targetCamp = campeoesHistoricos.find((c) => c.id === assignCampId);
    if (!targetCamp || !onUpdateCampeaoHistorico) return;
    const baseCampRoster: CampeaoElencoItem[] =
      targetCamp.elencoDetalhado && targetCamp.elencoDetalhado.length > 0
        ? targetCamp.elencoDetalhado
        : (targetCamp.jogadoresCampeoes || []).map((n, idx) => ({
            id: `el-camp-${targetCamp.id}-${idx}`,
            nome: n,
          }));
    const updatedRoster = mergeIntoRoster(baseCampRoster);
    const updatedNames = Array.from(
      new Set([...(targetCamp.jogadoresCampeoes || []), playerName])
    );
    onUpdateCampeaoHistorico(targetCamp.id, {
      elencoDetalhado: updatedRoster,
      jogadoresCampeoes: updatedNames,
    });
    setAssignMsg(`${targetCamp.rotuloEdicao} atribuído ao perfil ✔`);
    setAssignTitleOpen(false);
  };

  const handleSaveEdit = () => {
    if (!canEditProfile) return;
    const patch: Partial<Associado> = {
      apelido: apelido.trim() || associado.nome,
      posicao,
      ehGoleiro: posicao === 'Goleiro',
    };
    if (isDirecao) {
      patch.jogaLinhaEGol = jogaLinhaEGolDraft;
      patch.telefone = normalizarCelular(telefoneDraft);
      patch.ehDirecao = ehDirecaoDraft;
      patch.perfil = ehDirecaoDraft
        ? 'direcao'
        : associado.ehAssociadoOficial
        ? 'associado'
        : 'visitante';
      patch.cargoDirecao = ehDirecaoDraft
        ? cargoDirecaoDraft.trim() || 'Diretoria / Súmula'
        : associado.ehAssociadoOficial
        ? undefined
        : 'Visitante Campeonato';
      patch.permissoesDirecao = ehDirecaoDraft
        ? permissoesDirecaoDraft.length > 0
          ? [...permissoesDirecaoDraft]
          : [...DIRETORIA_PERMISSOES_PADRAO]
        : [];
      patch.substituidoPorLesao = substituidoPorLesaoDraft;
      patch.statusClinico = substituidoPorLesaoDraft ? 'afastado_machucado' : 'ativo';
      const pendingTyped = novoApelidoInput.trim();
      const combined = pendingTyped
        ? [...apelidosDraftList, pendingTyped]
        : [...apelidosDraftList];
      const deduped: string[] = [];
      const seen = new Set<string>();
      for (const item of combined) {
        const clean = item.trim();
        if (!clean) continue;
        const norm = normalizePersonToken(clean) || clean.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        deduped.push(clean);
      }
      patch.apelidos = deduped;
      patch.apelidosHistoricos = deduped;
      setNovoApelidoInput('');
    }
    onUpdateAssociado(associado.id, patch);
    setEditOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="relative px-5 pt-5 pb-4 bg-gradient-to-b from-[#071716] to-[#0C2422] text-white border-b border-emerald-900/60">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar perfil"
            className="absolute top-4 right-4 min-h-[38px] min-w-[38px] rounded-xl bg-[#112E2B] text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 rounded-2xl bg-[#112E2B] border-2 border-[#A3E635] overflow-hidden flex items-center justify-center shrink-0">
              {associado.fotoDataUrl ? (
                <img
                  src={associado.fotoDataUrl}
                  alt={associado.nome}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display text-2xl font-extrabold text-[#A3E635] tracking-tight">
                  {getAthleteInitials(associado.apelido || associado.nome)}
                </span>
              )}
              {canEditProfile && (
                <label
                  title="Enviar foto do atleta"
                  className="absolute bottom-1 right-1 w-7 h-7 rounded-lg bg-[#A3E635] text-[#071716] flex items-center justify-center shadow cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="min-w-0 pr-8">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    associado.ehAssociadoOficial
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                  }`}
                >
                  {associado.ehAssociadoOficial ? 'Associado Oficial' : 'Visitante Campeonato'}
                </span>
                {isDiretoriaPerfilAtivo(associado) && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/25 text-[#A3E635] border border-[#A3E635]/40">
                    {associado.cargoDirecao || 'Diretoria / Súmula'}
                  </span>
                )}
                {associado.jogaLinhaEGol && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-200 border border-amber-400/45">
                    Linha + Gol
                  </span>
                )}
                {associado.substituidoPorLesao && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50">
                    Substituído por lesão
                  </span>
                )}
                {associado.substituiuAssociadoId && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/25 text-sky-200 border border-sky-400/50">
                    Entrou por lesão
                  </span>
                )}
                {associado.statusClinico === 'afastado_machucado' && !associado.substituidoPorLesao && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/25 text-amber-300 border border-amber-400/40">
                    Afastado / Machucado
                  </span>
                )}
                {suspensaoAtiva && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                    Suspenso ({suspensaoAtiva.suspensaoBabas}{' '}
                    {suspensaoAtiva.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'})
                  </span>
                )}
              </div>
              <h3 className="font-display text-lg font-bold text-white truncate">
                {associado.nome}
              </h3>
              <p className="text-xs text-slate-300">
                Apelido: {associado.apelido || associado.nome} · {associado.posicao}
              </p>
              {apelidosExibidos.length > 0 && (
                <p className="text-[11px] text-slate-300/90 mt-0.5 flex flex-wrap items-center gap-1">
                  <Tag className="w-3 h-3 text-[#A3E635] shrink-0" />
                  <span>Também chamado de: {apelidosExibidos.join(', ')}</span>
                </p>
              )}
              {isDirecao && associado.telefone && (
                <p className="text-xs text-slate-300 font-mono flex items-center gap-1 mt-0.5">
                  <Phone className="w-3 h-3 text-[#A3E635]" />
                  <span>{formatarCelular(associado.telefone) || associado.telefone}</span>
                </p>
              )}
              {time && (
                <p className="text-xs text-[#A3E635] font-semibold mt-0.5 flex items-center gap-1.5">
                  <TeamEscudo team={time} size="xs" />
                  <span>
                    {time.nomeTime} · Camisa #{associado.numeroCamisa ?? '-'}
                  </span>
                </p>
              )}
            </div>
          </div>
          {photoMsg && <p className="text-[11px] text-[#A3E635] mt-2">{photoMsg}</p>}
        </div>

        <div className="p-5 space-y-4">
          {/* Estatísticas do atleta */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Estatísticas em Súmulas Oficiais
            </h4>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-center">
                <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats?.jogos ?? 0}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Jogos</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-center">
                <div className="font-display text-2xl font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                  {stats?.gols ?? 0}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Gols</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-center">
                <div className="font-display text-2xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                  {stats?.assistencias ?? 0}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Assistências</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-center">
                <div className="font-display text-xl font-bold text-amber-500 tabular-nums">
                  {stats?.amarelos ?? 0}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Amarelos</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-center">
                <div className="font-display text-xl font-bold text-red-500 tabular-nums">
                  {stats?.vermelhos ?? 0}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Vermelhos</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-center">
                <div className="font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {stats?.mediaGols?.toFixed(2) ?? '0.00'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Média G/J</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#A3E635]/10 border border-[#A3E635]/35">
              <div className="flex items-center gap-2.5 min-w-0">
                <Star className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Craque do Jogo
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Eleito após partidas
                  </p>
                </div>
              </div>
              <span className="font-display text-xl font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                {stats?.craquesDoJogo ?? 0}
              </span>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-amber-400/10 border border-amber-400/35">
              <div className="flex items-center gap-2.5 min-w-0">
                <Award className="w-5 h-5 text-amber-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Melhor da Rodada
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Seleção dos capitães
                  </p>
                </div>
              </div>
              <span className="font-display text-xl font-extrabold text-amber-500 tabular-nums">
                {stats?.melhoresDaRodada ?? 0}
              </span>
            </div>
          </div>

          {canSeeNota && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Star className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                  <span className="font-bold text-slate-900 dark:text-white">
                    Nota ({anoResumoExibido})
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-[#112E2B] text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                  {currentUserId === associado.id
                    ? 'Sua avaliação'
                    : associado.ehAssociadoOficial
                    ? 'Visão Diretoria'
                    : 'Visitante'}
                </span>
              </div>

              {!ehJogadorLinha ? (
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Goleiros não são avaliados.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Baba (0 a 10)
                    </p>
                    <p className="mt-1 font-display text-lg font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                      {typeof resumoJogador?.baba === 'number'
                        ? formatNotaMediaPt(resumoJogador.baba, 1)
                        : 'Sem nota ainda'}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Campeonato (0 a 5)
                    </p>
                    <p className="mt-1 font-display text-lg font-extrabold text-amber-500 tabular-nums">
                      {typeof resumoJogador?.campeonato === 'number'
                        ? formatNotaMediaPt(resumoJogador.campeonato, 1)
                        : 'Sem nota ainda'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white">
                  Títulos &amp; Edições Disputadas
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {(historicoAtleta?.totalRecopas ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/45 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold tabular-nums">
                    {historicoAtleta?.totalRecopas} Recopa(s)
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-extrabold tabular-nums">
                  {historicoAtleta?.totalTitulos ?? 0} título(s)
                </span>
                {isDirecao && (onUpdateRecopa || onAddRecopa || onUpdateCampeaoHistorico) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAssignMsg(null);
                      setAssignRecopaTarget(recopas[0]?.id || '__nova__');
                      setAssignCampId(campeoesHistoricos[0]?.id || '');
                      setAssignTitleOpen((v) => !v);
                    }}
                    className="px-2 py-0.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-[#A3E635] text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Atribuir Título / Recopa</span>
                  </button>
                )}
              </div>
            </div>

            {assignMsg && (
              <p className="text-[11px] font-bold text-emerald-700 dark:text-[#A3E635]">
                {assignMsg}
              </p>
            )}

            {isDirecao && assignTitleOpen && (
              <div className="p-3 rounded-xl bg-white dark:bg-[#0C2422] border border-[#A3E635]/50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                    Atribuir título diretamente ao perfil
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAssignMode('recopa')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                        assignMode === 'recopa'
                          ? 'bg-amber-400 text-[#071716]'
                          : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Recopa
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignMode('campeonato')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                        assignMode === 'campeonato'
                          ? 'bg-[#A3E635] text-[#071716]'
                          : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Campeonato / Copa
                    </button>
                  </div>
                </div>

                {assignMode === 'recopa' ? (
                  <div className="space-y-2">
                    <select
                      value={assignRecopaTarget}
                      onChange={(e) => setAssignRecopaTarget(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      {recopas.map((r) => (
                        <option key={r.id} value={r.id}>
                          RECOPA {r.ano} — {r.vencedorRecopa || 'Vencedor a definir'}
                        </option>
                      ))}
                      {onAddRecopa && (
                        <option value="__nova__">+ Cadastrar nova Recopa</option>
                      )}
                    </select>

                    {assignRecopaTarget === '__nova__' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="number"
                          value={assignRecopaAno}
                          onChange={(e) => setAssignRecopaAno(e.target.value)}
                          placeholder="Ano"
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={assignRecopaTitulo}
                          onChange={(e) => setAssignRecopaTitulo(e.target.value)}
                          placeholder="Título (ex.: Recopa 2025)"
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={assignRecopaTime}
                          onChange={(e) => setAssignRecopaTime(e.target.value)}
                          placeholder="Time vencedor"
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <select
                    value={assignCampId}
                    onChange={(e) => setAssignCampId(e.target.value)}
                    className="w-full min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {campeoesHistoricos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.rotuloEdicao} — {c.nomeTimeCampeao} ({c.ano || 's/ ano'})
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-3 text-slate-700 dark:text-slate-200">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={assignEhCapitao}
                        onChange={(e) => setAssignEhCapitao(e.target.checked)}
                      />
                      <span>Capitão</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={assignEhGoleiro}
                        onChange={(e) => setAssignEhGoleiro(e.target.checked)}
                      />
                      <span>Goleiro</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAssignTitleOpen(false)}
                      className="min-h-[34px] px-3 rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      onClick={handleAssignTitleToProfile}
                      className="min-h-[34px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
                    >
                      Vincular ao Perfil
                    </button>
                  </div>
                </div>
              </div>
            )}

            {historicoAtleta && historicoAtleta.titulos.length > 0 ? (
              <div className="space-y-2.5">
                {titulosCampeonatos.length > 0 && (
                  <div className="space-y-1.5">
                    {titulosRecopas.length > 0 && (
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Campeonatos &amp; Copas ({titulosCampeonatos.length})
                      </p>
                    )}
                    {titulosCampeonatos.map((t) => (
                      <div
                        key={t.campeaoId}
                        className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {t.rotuloEdicao} — {t.nomeTimeCampeao}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {t.temaCampeonato}
                            {t.ehCapitao ? ' · Capitão' : ''}
                            {t.ehGoleiro ? ' · Goleiro' : ''}
                          </p>
                        </div>
                        {t.confirmar && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold shrink-0">
                            Confirmar
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {titulosRecopas.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-200/70 dark:border-emerald-900/40">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                      Recopas ({titulosRecopas.length})
                    </p>
                    {titulosRecopas.map((t) => (
                      <div
                        key={t.campeaoId}
                        className="px-2.5 py-2 rounded-lg bg-amber-400/10 border border-amber-400/40 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#071716] text-[9px] font-extrabold uppercase shrink-0">
                              Recopa
                            </span>
                            <p className="font-bold text-slate-900 dark:text-white truncate">
                              {t.rotuloEdicao} — {t.nomeTimeCampeao}
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                            {t.temaCampeonato}
                            {t.ehCapitao ? ' · Capitão' : ''}
                            {t.ehGoleiro ? ' · Goleiro' : ''}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Nenhum título histórico cadastrado para este atleta até o momento.
              </p>
            )}

            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Campeonato atual: <strong>{time ? campeonatoAtualRotulo : 'Baba Semanal'}</strong>
              {historicoAtleta && historicoAtleta.edicoesDisputadas.length > 0
                ? ` · Edições registradas: ${historicoAtleta.edicoesDisputadas.join(', ')}`
                : ''}
            </p>
          </div>

          {timelineEdicoes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5 text-xs">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-sky-500 shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white">
                  Linha do Tempo por Campeonato
                </span>
              </div>
              <div className="space-y-2 pl-2 border-l-2 border-[#A3E635]/50">
                {timelineEdicoes.map((ev) => (
                  <div key={ev.id} className="pl-2.5 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {ev.rotulo}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                          ev.status === 'recopa'
                            ? 'bg-amber-400/25 text-amber-700 dark:text-amber-300'
                            : ev.status === 'campeao'
                            ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                            : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                        }`}
                      >
                        {ev.status === 'recopa'
                          ? 'Recopa'
                          : ev.status === 'campeao'
                          ? 'Campeão'
                          : 'Em disputa'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{ev.detalhe}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {nivelAcesso !== 'visitante' && (suspensaoAtiva || processosAtleta.length > 0) && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Disciplina Anual &amp; Comissão</span>
                </span>
                {suspensaoAtiva && (
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                    Suspenso · {suspensaoAtiva.suspensaoBabas}x
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {processosAtleta.slice(0, 6).map((proc) => {
                  const summary = getComissaoDecisaoSummary(proc);
                  return (
                    <div
                      key={proc.id}
                      className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {formatDataBR(proc.dataIso)} · {proc.origem === 'baba' ? 'Baba' : 'Campeonato'}
                        </p>
                        <ComissaoStatusBadge
                          status={proc.status}
                          compact
                          canDecide={isDirecao}
                          onClick={() => setComissaoModalProcId(proc.id)}
                        />
                      </div>
                      <p
                        className={`text-[11px] font-semibold ${
                          summary.isPending && summary.headline === 'Sem decisão registrada'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {summary.headline}
                      </p>
                      {(isDirecao || currentUserId === associado.id) &&
                        (isMultaDisciplinarAtiva(proc) ||
                          proc.decisaoMulta === 'dispensada' ||
                          proc.statusMulta === 'dispensada') && (
                          <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                            {proc.decisaoMulta === 'dispensada' || proc.statusMulta === 'dispensada'
                              ? 'Multa dispensada pela Comissão'
                              : `Multa ${formatBRL(proc.valorMulta || 0)} · ${
                                  proc.statusMulta === 'pago'
                                    ? 'Pago'
                                    : proc.statusMulta === 'isento'
                                    ? 'Isenta'
                                    : 'Pendente no Financeiro'
                                }`}
                          </p>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isDirecao && (associado.status === 'pendente' || associado.aprovado === false) && (
            <button
              type="button"
              onClick={() =>
                onUpdateAssociado(associado.id, {
                  status: 'ativo',
                  aprovado: true,
                  perfil: 'associado',
                })
              }
              className="w-full min-h-[42px] rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Aprovar e Liberar Acesso</span>
            </button>
          )}

          {canEditProfile && (
            <div className="pt-1">
              {!editOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setApelido(associado.apelido || associado.nome);
                    setPosicao(associado.posicao);
                    setJogaLinhaEGolDraft(Boolean(associado.jogaLinhaEGol));
                    setEhDirecaoDraft(isDiretoriaPerfilAtivo(associado));
                    setCargoDirecaoDraft(associado.cargoDirecao || 'Diretoria / Súmula');
                    setPermissoesDirecaoDraft(
                      associado.permissoesDirecao?.length
                        ? [...associado.permissoesDirecao]
                        : [...DIRETORIA_PERMISSOES_PADRAO]
                    );
                    setSubstituidoPorLesaoDraft(Boolean(associado.substituidoPorLesao));
                    setTelefoneDraft(associado.telefone || '');
                    setApelidosDraftList(getAssociadoApelidosList(associado));
                    setNovoApelidoInput('');
                    setEditOpen(true);
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-[#112E2B] text-white text-xs font-semibold cursor-pointer"
                >
                  {isDirecao ? 'Editar Dados / Celular / Direção' : 'Editar Apelido / Posição'}
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Apelido
                    </label>
                    <input
                      type="text"
                      value={apelido}
                      onChange={(e) => setApelido(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Posição
                    </label>
                    <select
                      value={posicao}
                      onChange={(e) => setPosicao(e.target.value as Associado['posicao'])}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    >
                      <option value="Goleiro">Goleiro</option>
                      <option value="Zagueiro">Zagueiro</option>
                      <option value="Lateral">Lateral</option>
                      <option value="Meio-campo">Meio-campo</option>
                      <option value="Atacante">Atacante</option>
                      <option value="Linha">Linha</option>
                    </select>
                  </div>
                  {isDirecao && (
                    <>
                      <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-amber-400/40 bg-amber-400/10 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={jogaLinhaEGolDraft}
                          onChange={(e) => setJogaLinhaEGolDraft(e.target.checked)}
                          className="mt-0.5 accent-[#A3E635]"
                        />
                        <span className="text-[11px] text-slate-800 dark:text-slate-100 leading-snug">
                          <strong>Atua também na linha e no gol (Linha + Gol)</strong>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Permite aparecer em ambos os quadros (Linha e Goleiros) separadamente, sem somar em duplicidade.
                          </span>
                        </span>
                      </label>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Celular de Acesso (somente dígitos)
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          value={telefoneDraft}
                          onChange={(e) => setTelefoneDraft(e.target.value)}
                          placeholder="Ex.: 75999998888"
                          className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Apelidos &amp; Variações de Nome (unificação de títulos)
                        </label>
                        {apelidosDraftList.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {apelidosDraftList.map((tag, idx) => (
                              <span
                                key={`${tag}-${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#A3E635]/20 border border-[#A3E635]/45 text-xs font-bold text-slate-900 dark:text-[#A3E635]"
                              >
                                <span>{tag}</span>
                                <button
                                  type="button"
                                  aria-label={`Remover apelido ${tag}`}
                                  onClick={() => handleRemoveApelidoTag(idx)}
                                  className="hover:text-red-500 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={novoApelidoInput}
                            onChange={(e) => setNovoApelidoInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddApelidoTag();
                              }
                            }}
                            placeholder="Ex.: Graumman, Matheus G."
                            className="flex-1 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={handleAddApelidoTag}
                            className="min-h-[38px] px-3 rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar apelido</span>
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Cada variação conta títulos de Campeonatos, Copas e Recopas sem duplicar a mesma edição.
                        </p>
                      </div>

                      <div className="p-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 space-y-2">
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ehDirecaoDraft}
                            onChange={(e) => setEhDirecaoDraft(e.target.checked)}
                            className="mt-0.5 accent-[#A3E635]"
                          />
                          <span className="text-[11px] text-slate-800 dark:text-slate-100 leading-snug">
                            <strong>Perfil da Direção / Acesso Administrativo</strong>
                            <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Permite que este integrante acesse funções da Diretoria e opere súmulas conforme as permissões marcadas abaixo.
                            </span>
                          </span>
                        </label>
                        {ehDirecaoDraft && (
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              value={cargoDirecaoDraft}
                              onChange={(e) => setCargoDirecaoDraft(e.target.value)}
                              placeholder="Cargo / Função na Direção"
                              className="w-full min-h-[36px] px-2.5 rounded-lg border border-emerald-500/35 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              {(Object.keys(DIRETORIA_PERMISSOES_LABELS) as DirecaoPermissao[]).map(
                                (perm) => {
                                  const checked = permissoesDirecaoDraft.includes(perm);
                                  return (
                                    <label
                                      key={perm}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer ${
                                        checked
                                          ? 'bg-[#A3E635]/20 border-[#A3E635]/60 text-slate-900 dark:text-[#A3E635]'
                                          : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-500 dark:text-slate-300'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) =>
                                          setPermissoesDirecaoDraft((prev) =>
                                            e.target.checked
                                              ? [...prev, perm]
                                              : prev.filter((item) => item !== perm)
                                          )
                                        }
                                        className="accent-[#A3E635]"
                                      />
                                      <span>{DIRETORIA_PERMISSOES_LABELS[perm]}</span>
                                    </label>
                                  );
                                }
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={substituidoPorLesaoDraft}
                          onChange={(e) => setSubstituidoPorLesaoDraft(e.target.checked)}
                          className="mt-0.5 accent-amber-400"
                        />
                        <span className="text-[11px] text-slate-800 dark:text-slate-100 leading-snug">
                          <strong>Substituído por lesão no campeonato</strong>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Mantém súmulas anteriores intactas e impede reentrada automática nos próximos jogos.
                          </span>
                        </span>
                      </label>
                    </>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditOpen(false)}
                      className="flex-1 min-h-[38px] rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="flex-1 min-h-[38px] rounded-lg bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {isDirecao && (associado.substituiuAssociadoId || associado.substituidoPorId || associado.motivoAfastamento) && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2.5 text-xs space-y-1">
              <p className="font-bold text-amber-700 dark:text-amber-300">
                Registro de substituição por lesão
              </p>
              {associado.substituiuAssociadoId && (
                <p className="text-[11px] text-slate-700 dark:text-slate-200">
                  Assumiu a vaga de{' '}
                  <strong>
                    {associados.find((a) => a.id === associado.substituiuAssociadoId)?.apelido ||
                      associados.find((a) => a.id === associado.substituiuAssociadoId)?.nome ||
                      associado.substituiuAssociadoId}
                  </strong>
                  .
                </p>
              )}
              {associado.substituidoPorId && (
                <p className="text-[11px] text-slate-700 dark:text-slate-200">
                  Substituído no elenco por{' '}
                  <strong>
                    {associados.find((a) => a.id === associado.substituidoPorId)?.apelido ||
                      associados.find((a) => a.id === associado.substituidoPorId)?.nome ||
                      associado.substituidoPorId}
                  </strong>
                  .
                </p>
              )}
              {associado.motivoAfastamento && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {associado.motivoAfastamento}
                </p>
              )}
            </div>
          )}

          {isDirecao && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-[#A3E635]">
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Convite automático do perfil</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const url = onGenerateInviteLink
                      ? await onGenerateInviteLink(associado.id)
                      : `${window.location.origin}/?convitePerfil=${encodeURIComponent(associado.id)}`;
                    setInviteUrlCopied(url);
                    await copiarTextoSeguro(url);
                    setInviteCopyNotice('Link de convite copiado!');
                    setTimeout(() => setInviteCopyNotice(''), 3000);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Gerar &amp; copiar link</span>
                </button>
              </div>
              {inviteCopyNotice && (
                <p className="text-[11px] font-bold text-emerald-700 dark:text-[#A3E635]">
                  {inviteCopyNotice}
                </p>
              )}
              {inviteUrlCopied && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate flex-1">
                    {inviteUrlCopied}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      compartilharTextoWhatsApp(
                        'Convite Baba da Chácara',
                        `Olá ${associado.apelido || associado.nome}! Acesse seu perfil no app do Baba da Chácara:\n${inviteUrlCopied}`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#25D366] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {canEditProfile && onResetOrSetUserPassword && (
            <div className="pt-1">
              {!passwordOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setPasswordFeedback(null);
                    setPasswordOpen(true);
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Resetar / Definir Senha</span>
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>Senha de Acesso</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        usesDefaultPassword
                          ? 'bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-300'
                          : 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                      }`}
                    >
                      {usesDefaultPassword ? `Padrão (${SENHA_PADRAO_UNICA})` : 'Personalizada'}
                    </span>
                  </div>

                  {!isDirecao && (
                    <input
                      type="password"
                      value={senhaAtualDraft}
                      onChange={(e) => setSenhaAtualDraft(e.target.value)}
                      placeholder={`Senha atual (padrão ${SENHA_PADRAO_UNICA})`}
                      className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                    />
                  )}
                  <input
                    type="password"
                    value={novaSenhaDraft}
                    onChange={(e) => setNovaSenhaDraft(e.target.value)}
                    placeholder="Nova senha (mín. 4 caracteres)"
                    className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    value={confirmaSenhaDraft}
                    onChange={(e) => setConfirmaSenhaDraft(e.target.value)}
                    placeholder="Confirmar nova senha"
                    className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={passwordLoading}
                      onClick={handleDefinePassword}
                      className="min-h-[38px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {passwordLoading ? 'Salvando...' : 'Definir nova senha'}
                    </button>
                    <button
                      type="button"
                      disabled={passwordLoading}
                      onClick={handleResetDefaultPassword}
                      className="min-h-[38px] px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Resetar ({SENHA_PADRAO_UNICA})</span>
                    </button>
                  </div>

                  {passwordFeedback && (
                    <p
                      className={`text-[11px] font-medium p-2.5 rounded-lg border ${
                        passwordFeedback.ok
                          ? 'bg-[#A3E635]/10 border-[#A3E635]/35 text-emerald-700 dark:text-[#A3E635]'
                          : 'bg-red-500/10 border-red-500/35 text-red-500'
                      }`}
                    >
                      {passwordFeedback.text}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => setPasswordOpen(false)}
                    className="w-full min-h-[34px] rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Fechar painel de senha
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {(() => {
        const modalProc = comissaoModalProcId
          ? processosAtleta.find((p) => p.id === comissaoModalProcId) || null
          : null;
        return (
          <ComissaoDecisaoModal
            open={Boolean(modalProc)}
            onClose={() => setComissaoModalProcId(null)}
            processo={modalProc}
            atleta={associado}
            nivelAcesso={nivelAcesso}
            loggedAssociado={loggedAssociado}
            onSaveProcesso={onUpdateProcesso}
          />
        );
      })()}
    </div>
  );
}
