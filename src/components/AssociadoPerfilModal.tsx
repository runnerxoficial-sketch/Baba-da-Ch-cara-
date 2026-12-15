import { ChangeEvent, useMemo, useState } from 'react';
import {
  Award,
  CalendarDays,
  Camera,
  CheckCircle2,
  KeyRound,
  Phone,
  RotateCcw,
  Scale,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import {
  Associado,
  CampeaoHistorico,
  CredencialAcessoRegistro,
  Jogo,
  JogoEvento,
  NivelAcesso,
  NotaResumoDoc,
  ProcessoDisciplinarAnual,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import {
  formatarCelular,
  isDefaultPasswordHash,
  isDiretoriaId,
  normalizarCelular,
  SENHA_PADRAO_UNICA,
} from '../utils/phoneAuth';
import { formatBRL, formatDataBR } from '../utils/financeiroHelpers';
import {
  formatNotaMediaPt,
  isJogadorLinhaElegivel,
  podeVerNotaDoJogador,
} from '../utils/notasJogadores';
import {
  calcularTitulosEParticipacoesJogador,
  EstatisticaJogador,
} from '../utils/tournamentEngine';
import { TeamEscudo } from './TeamEscudo';

interface AssociadoPerfilModalProps {
  associado: Associado | null;
  onClose: () => void;
  stats?: EstatisticaJogador;
  time?: TimeCampeonato;
  nivelAcesso: NivelAcesso;
  currentUserId?: string;
  campeonatoAtualRotulo: string;
  campeoesHistoricos?: CampeaoHistorico[];
  disciplinaProcessos?: ProcessoDisciplinarAnual[];
  jogos?: Jogo[];
  eventos?: JogoEvento[];
  sumulas?: SumulaJogo[];
  credenciaisAcesso?: Record<string, CredencialAcessoRegistro>;
  notasResumo?: NotaResumoDoc | null;
  notasResumoAno?: number;
  onUpdateAssociado: (id: string, patch: Partial<Associado>) => void;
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
        const maxSide = 220;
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
        resolve(canvas.toDataURL('image/jpeg', 0.78));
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
  campeonatoAtualRotulo,
  campeoesHistoricos = [],
  disciplinaProcessos = [],
  jogos = [],
  credenciaisAcesso = {},
  notasResumo,
  notasResumoAno,
  onUpdateAssociado,
  onResetOrSetUserPassword,
}: AssociadoPerfilModalProps) {
  const [apelido, setApelido] = useState(associado?.apelido || '');
  const [posicao, setPosicao] = useState<Associado['posicao']>(associado?.posicao || 'Linha');
  const [telefoneDraft, setTelefoneDraft] = useState(associado?.telefone || '');
  const [editOpen, setEditOpen] = useState(false);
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
    return calcularTitulosEParticipacoesJogador(associado, campeoesHistoricos, {
      rotuloEdicao: campeonatoAtualRotulo,
      tema: '',
      participou: Boolean(time),
    });
  }, [associado, campeoesHistoricos, campeonatoAtualRotulo, time]);

  const timelineEdicoes = useMemo(() => {
    if (!associado || !historicoAtleta) return [];
    const items: Array<{
      id: string;
      rotulo: string;
      detalhe: string;
      status: 'em_disputa' | 'campeao' | 'participou';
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
      items.push({
        id: t.campeaoId,
        rotulo: `${t.rotuloEdicao}${t.temaCampeonato ? ` · ${t.temaCampeonato}` : ''}`,
        detalhe: `Campeão pelo ${t.nomeTimeCampeao}${t.ehCapitao ? ' (Capitão)' : ''}${
          t.ehGoleiro ? ' (Goleiro)' : ''
        }`,
        status: 'campeao',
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
          p.status !== 'absolvido'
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

  const handleSaveEdit = () => {
    if (!canEditProfile) return;
    const patch: Partial<Associado> = {
      apelido: apelido.trim() || associado.nome,
      posicao,
      ehGoleiro: posicao === 'Goleiro',
    };
    if (isDirecao) {
      patch.telefone = normalizarCelular(telefoneDraft);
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
                {isDiretoriaId(associado.id) && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/25 text-[#A3E635] border border-[#A3E635]/40">
                    Diretoria / Súmula
                  </span>
                )}
                {associado.statusClinico === 'afastado_machucado' && (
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
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white">
                  Títulos &amp; Edições Disputadas
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-extrabold tabular-nums">
                {historicoAtleta?.totalTitulos ?? 0} título(s)
              </span>
            </div>

            {historicoAtleta && historicoAtleta.titulos.length > 0 ? (
              <div className="space-y-1.5">
                {historicoAtleta.titulos.map((t) => (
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
                          ev.status === 'campeao'
                            ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                            : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                        }`}
                      >
                        {ev.status === 'campeao' ? 'Campeão' : 'Em disputa'}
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
                {processosAtleta.slice(0, 4).map((proc) => (
                  <div
                    key={proc.id}
                    className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 space-y-0.5"
                  >
                    <p className="font-bold text-slate-900 dark:text-white">
                      {formatDataBR(proc.dataIso)} · {proc.origem === 'baba' ? 'Baba' : 'Campeonato'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {proc.decisaoComissao || proc.descricao}
                    </p>
                    {(isDirecao || currentUserId === associado.id) &&
                      proc.geraMulta &&
                      (proc.valorMulta || 0) > 0 && (
                        <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                          Multa {formatBRL(proc.valorMulta || 0)} ·{' '}
                          {proc.statusMulta === 'pago'
                            ? 'Pago'
                            : proc.statusMulta === 'isento'
                            ? 'Isenta'
                            : 'Pendente no Financeiro'}
                        </p>
                      )}
                  </div>
                ))}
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
                    setTelefoneDraft(associado.telefone || '');
                    setEditOpen(true);
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-[#112E2B] text-white text-xs font-semibold cursor-pointer"
                >
                  {isDirecao ? 'Editar Dados / Celular' : 'Editar Apelido / Posição'}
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
    </div>
  );
}
