import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Flame,
  LogIn,
  MapPin,
  MessageCircle,
  Radio,
  Share2,
  Shield,
  Star,
  Trophy,
  UserX,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  Associado,
  Campeonato,
  CampeonatoSubTab,
  CapasConfig,
  ClassificacaoLinha,
  CompetenciaMensal,
  ConfiguracoesAssociacao,
  EventoPontuacao,
  Jogo,
  JogoEvento,
  NivelAcesso,
  NotaResumoDoc,
  ParticipacaoMensal,
  PlanilhaAnualAtletaRegistro,
  SumulaJogo,
  TabId,
  TimeCampeonato,
} from '../types/club';
import {
  calcularArtilhariaDoAno,
  calcularRankingCapasDoAno,
} from '../utils/capasArtilharia';
import { formatNotaMediaPt, isJogadorLinhaElegivel } from '../utils/notasJogadores';
import {
  calcularEstatisticasJogadores,
  calcularPlacarPorEventos,
  obterPlacarEfetivoJogo,
  ordenarJogos,
} from '../utils/tournamentEngine';
import { FullRepairExecutionResult } from '../utils/rosterRepair';
import { PublicPublishResult } from '../services/firestoreSync';
import { TeamEscudo } from './TeamEscudo';

interface HubInicioProps {
  nivelAcesso: NivelAcesso;
  currentUser?: Associado | null;
  configuracoes: ConfiguracoesAssociacao;
  campeonato: Campeonato;
  times: TimeCampeonato[];
  jogos: Jogo[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  classificacao: ClassificacaoLinha[];
  associados: Associado[];
  competenciaAtiva?: CompetenciaMensal;
  participacoesMensais: ParticipacaoMensal[];
  eventosPontuacao?: EventoPontuacao[];
  capasConfig?: CapasConfig;
  planilhaRegistros?: PlanilhaAnualAtletaRegistro[];
  onNavigate: (tab: TabId, subTab?: CampeonatoSubTab) => void;
  onNavigateClubeAssociados?: () => void;
  onNavigateClubeCapas?: () => void;
  onOpenBabaRapido?: () => void;
  onApproveAssociado?: (id: string) => void;
  onUpdateParticipacao?: (
    competenciaId: string,
    associadoId: string,
    patch: Partial<ParticipacaoMensal>
  ) => void;
  onUpdateConfig: (patch: Partial<ConfiguracoesAssociacao>) => void;
  onOpenSumula: (jogoId: string) => void;
  onSelectAssociado: (associado: Associado) => void;
  annualSuspendedPlayers?: Array<{
    associado: Associado;
    suspensaoBabas: number;
    motivo: string;
  }>;
  onOpenDisciplinaAnual?: () => void;
  isPublicVisitor?: boolean;
  onOpenLogin?: () => void;
  notasResumo?: NotaResumoDoc | null;
  notasResumoAno?: number;
  onRepararTudo?: () => Promise<{
    repair: FullRepairExecutionResult;
    publishRes: PublicPublishResult;
  } | null>;
}

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed);
}

function formatCountdown(dataIso?: string, horario?: string): string {
  if (!dataIso) return 'Data a confirmar';
  const target = new Date(`${dataIso}T${horario || '15:50'}:00`);
  const diff = target.getTime() - Date.now();
  if (Number.isNaN(diff)) return dataIso;
  if (diff <= 0) return 'Dia de jogo!';
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  if (days > 0) return `Faltam ${days}d ${hours}h`;
  return `Faltam ${hours}h ${mins}min`;
}

export function HubInicio({
  nivelAcesso,
  currentUser,
  configuracoes,
  campeonato,
  times,
  jogos,
  sumulas,
  eventos,
  classificacao,
  associados,
  competenciaAtiva,
  participacoesMensais,
  eventosPontuacao = [],
  capasConfig = {
    baba: 1,
    quadrangularCampeao: 2,
    campeonatoCampeao: 4,
    campeonatoVice: 2,
  },
  planilhaRegistros = [],
  onNavigate,
  onNavigateClubeAssociados,
  onNavigateClubeCapas,
  onOpenBabaRapido,
  onApproveAssociado,
  onUpdateParticipacao,
  onUpdateConfig,
  onOpenSumula,
  onSelectAssociado,
  annualSuspendedPlayers = [],
  onOpenDisciplinaAnual,
  isPublicVisitor = false,
  onOpenLogin,
  notasResumo,
  notasResumoAno,
  onRepararTudo,
}: HubInicioProps) {
  const [copiedPix, setCopiedPix] = useState(false);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [editingAviso, setEditingAviso] = useState(false);
  const [avisoDraft, setAvisoDraft] = useState(configuracoes.avisoDirecao);
  const [editingCanais, setEditingCanais] = useState(false);
  const [whatsDraft, setWhatsDraft] = useState(configuracoes.whatsappGrupoLink);
  const [socialNomeDraft, setSocialNomeDraft] = useState(configuracoes.redeSocialNome);
  const [socialUrlDraft, setSocialUrlDraft] = useState(configuracoes.redeSocialUrl);
  const [motivoDesistencia, setMotivoDesistencia] = useState('');
  const [showDesistenciaForm, setShowDesistenciaForm] = useState(false);
  const [desistenciaOk, setDesistenciaOk] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [repairingHub, setRepairingHub] = useState(false);
  const [hubRepairFeedback, setHubRepairFeedback] = useState<string | null>(null);

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);
  const assocMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);

  // Jogo ao vivo (prioriza súmula ativa com período iniciado e não encerrada, excluindo adiados/cancelados)
  const liveMatchData = useMemo(() => {
    const validLiveGameIds = new Set(
      jogos
        .filter((j) => j.status !== 'adiado' && j.status !== 'cancelado' && j.status !== 'finalizado')
        .map((j) => j.id)
    );
    const activeSumula = sumulas.find(
      (s) =>
        validLiveGameIds.has(s.jogoId) &&
        s.periodoAtual !== 'nao_iniciado' &&
        s.periodoAtual !== 'encerrado' &&
        !s.encerrada
    );
    const liveJogo = activeSumula
      ? jogos.find((j) => j.id === activeSumula.jogoId)
      : jogos.find((j) => j.status === 'em_andamento');
    if (!liveJogo || liveJogo.status === 'adiado' || liveJogo.status === 'cancelado') return null;
    const sumula = activeSumula || sumulas.find((s) => s.jogoId === liveJogo.id);
    const evs = eventos
      .filter((e) => e.jogoId === liveJogo.id)
      .sort((a, b) => b.minuto - a.minuto || b.criadoEm.localeCompare(a.criadoEm));
    const placar = calcularPlacarPorEventos(liveJogo, evs);
    return { jogo: liveJogo, sumula, eventos: evs, placar };
  }, [sumulas, jogos, eventos]);

  useEffect(() => {
    if (!liveMatchData) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [liveMatchData]);

  const liveClock = useMemo(() => {
    if (!liveMatchData?.sumula) return '00:00';
    const s = liveMatchData.sumula;
    const total =
      s.cronometroIniciadoEm !== null
        ? s.segundosAcumulados + Math.max(0, Math.floor((nowMs - s.cronometroIniciadoEm) / 1000))
        : s.segundosAcumulados;
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [liveMatchData, nowMs]);

  const jogosOrdenados = useMemo(() => ordenarJogos(jogos), [jogos]);

  const nextJogo = useMemo(
    () => jogosOrdenados.find((j) => j.status === 'agendado') || jogosOrdenados[0],
    [jogosOrdenados]
  );

  const lastResult = useMemo(() => {
    const finished = jogosOrdenados.filter((j) => j.status === 'finalizado');
    return finished.length > 0 ? finished[finished.length - 1] : null;
  }, [jogosOrdenados]);

  const top3Artilheiros = useMemo(() => {
    const stats = calcularEstatisticasJogadores(associados, jogos, eventos, sumulas);
    return Object.values(stats)
      .filter((s) => s.gols > 0)
      .sort((a, b) => b.gols - a.gols || b.assistencias - a.assistencias)
      .slice(0, 3);
  }, [associados, jogos, eventos, sumulas]);

  const currentYear = new Date().getFullYear();

  const top3CapasAno = useMemo(() => {
    if (eventosPontuacao.length === 0 && planilhaRegistros.length === 0) return [];
    return calcularRankingCapasDoAno({
      associados,
      eventosPontuacao,
      capasConfig,
      ano: currentYear,
      apenasLinha: true,
      planilhaRegistros,
    })
      .filter((item) => item.totalCapas > 0)
      .slice(0, 3);
  }, [associados, eventosPontuacao, capasConfig, currentYear, planilhaRegistros]);

  const top3ArtilhariaAno = useMemo(() => {
    if (eventosPontuacao.length === 0 && planilhaRegistros.length === 0) return [];
    return calcularArtilhariaDoAno({
      associados,
      eventosPontuacao,
      campeonatoAtual: campeonato,
      jogos,
      eventos,
      sumulas,
      ano: currentYear,
      filtroCompeticao: 'todas',
      apenasLinha: true,
      planilhaRegistros,
    })
      .filter((item) => item.totalGols > 0)
      .slice(0, 3);
  }, [associados, eventosPontuacao, campeonato, jogos, eventos, sumulas, currentYear, planilhaRegistros]);

  const oficiaisCount = useMemo(
    () =>
      associados.filter(
        (a) => a.ehAssociadoOficial && a.status === 'ativo' && a.aprovado !== false
      ).length,
    [associados]
  );

  const pendentesAprovacao = useMemo(
    () => associados.filter((a) => a.status === 'pendente' || a.aprovado === false),
    [associados]
  );

  const desistenciasMes = useMemo(() => {
    if (!competenciaAtiva) return 0;
    return participacoesMensais.filter(
      (p) => p.competenciaId === competenciaAtiva.id && p.status === 'desistiu_mes'
    ).length;
  }, [participacoesMensais, competenciaAtiva]);

  const minhaParticipacao = useMemo(() => {
    if (!competenciaAtiva || !currentUser) return undefined;
    return participacoesMensais.find(
      (p) => p.competenciaId === competenciaAtiva.id && p.associadoId === currentUser.id
    );
  }, [participacoesMensais, competenciaAtiva, currentUser]);

  const handleCopyPix = async () => {
    try {
      await navigator.clipboard.writeText(configuracoes.chavePix);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2000);
    } catch {
      setCopiedPix(false);
    }
  };

  const handleShareLiveLink = async (jogoId: string) => {
    const url = `${window.location.origin}/?aoVivo=${encodeURIComponent(jogoId)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLiveLink(true);
      setTimeout(() => setCopiedLiveLink(false), 2500);
    } catch {
      // ignore
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Baba da Chácara — Ao Vivo!',
          text: 'Acompanhe o placar e os lances ao vivo do Baba da Chácara:',
          url,
        });
      } catch {
        // user dismissed share
      }
    }
  };

  const hasValidWhats =
    configuracoes.whatsappGrupoLink.trim().length > 0 &&
    configuracoes.whatsappGrupoLink.trim().toLowerCase() !== 'link vazio' &&
    isSafeHttpUrl(configuracoes.whatsappGrupoLink);

  const hasValidSocial = isSafeHttpUrl(configuracoes.redeSocialUrl);

  return (
    <div className="space-y-5">
      {isPublicVisitor && nivelAcesso !== 'direcao' && (
        <div className="rounded-2xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Eye className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
            <span>
              <strong>Visualização livre ao vivo</strong> · Consulta de resultados, classificação, jogos e regras (somente leitura).
            </span>
          </div>
          {onOpenLogin && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="min-h-[32px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#112E2B] hover:bg-[#A3E635]/20 border border-slate-200 dark:border-emerald-800/60 text-[11px] font-bold text-slate-800 dark:text-[#A3E635] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Entrar (Direção / Súmula)</span>
            </button>
          )}
        </div>
      )}

      {/* Seleção rápida entre os 3 Ambientes Independentes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-extrabold uppercase tracking-wider">
              Ambiente 1 · Anual
            </span>
            <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Baba da Chácara (Sábados &amp; Quadrangulares)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Calendário, Capas do Ano, Associados, Financeiro e Disciplina Anual exclusiva do Baba.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onNavigateClubeCapas && (
              <button
                type="button"
                onClick={onNavigateClubeCapas}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                Capas do Ano
              </button>
            )}
            {onOpenDisciplinaAnual && (
              <button
                type="button"
                onClick={onOpenDisciplinaAnual}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold cursor-pointer"
              >
                Disciplina &amp; Regras do Baba
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#C9A227]/15 text-[#9A740C] dark:text-[#D4AF37] text-[10px] font-extrabold uppercase tracking-wider">
              Ambiente 2 · Torneios
            </span>
            <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Campeonatos &amp; Copa Vinícius Moreira
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              12º Campeonato ao vivo, Votação por Dia, Capitães 2027 (Associados) e Inscrição Jun/Jul 2027.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('campeonato', 'votacao')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold cursor-pointer"
            >
              Votação por Dia
            </button>
            <button
              type="button"
              onClick={() => onNavigate('campeonato', 'capitaes')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold cursor-pointer"
            >
              Capitães
            </button>
            <button
              type="button"
              onClick={() => onNavigate('campeonato', 'inscricao2027')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold cursor-pointer"
            >
              Inscrição 2027
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#0B2219] to-[#123526] border border-[#D4AF37]/45 p-4 flex flex-col justify-between gap-3 text-white">
          <div className="space-y-1">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#D4AF37]/20 text-[#F3D26A] text-[10px] font-extrabold uppercase tracking-wider">
              Ambiente 3 · Finalíssima Anual
            </span>
            <h2 className="font-display text-sm sm:text-base font-extrabold text-white">
              RECOPA Baba da Chácara
            </h2>
            <p className="text-[11px] text-emerald-100/80">
              Confronto anual entre os campeões dos 2 semestres, com elencos oficiais e peso de título oficial no ranking.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('recopa')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#D4AF37] text-[#071716] text-xs font-extrabold cursor-pointer"
            >
              Abrir Ambiente RECOPA
            </button>
          </div>
        </div>
      </div>

      {/* Alerta exclusivo para Yuri Nogueira: novos cadastros aguardando liberação */}
      {nivelAcesso === 'direcao' && pendentesAprovacao.length > 0 && (
        <section className="rounded-2xl bg-amber-500/15 border-2 border-amber-400/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-extrabold text-amber-600 dark:text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              <span>{pendentesAprovacao.length} Cadastro(s) Aguardando Sua Liberação</span>
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-200">
              {pendentesAprovacao.map((p) => p.nome).join(', ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {pendentesAprovacao.length === 1 && onApproveAssociado && (
              <button
                type="button"
                onClick={() => onApproveAssociado(pendentesAprovacao[0].id)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Liberar agora</span>
              </button>
            )}
            {onNavigateClubeAssociados && (
              <button
                type="button"
                onClick={onNavigateClubeAssociados}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-amber-400/50 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                Gerenciar liberações →
              </button>
            )}
          </div>
        </section>
      )}

      {/* Aviso de jogadores suspensos pela Comissão Disciplinar Anual */}
      {annualSuspendedPlayers.length > 0 && (() => {
        const mySuspension = currentUser
          ? annualSuspendedPlayers.find((s) => s.associado.id === currentUser.id)
          : undefined;
        return (
          <section className="rounded-2xl bg-red-500/10 border border-red-500/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold text-red-600 dark:text-red-300 uppercase tracking-wider flex items-center gap-1.5">
                <Shield className="w-4 h-4" />
                <span>Suspensos para o Próximo Baba ({annualSuspendedPlayers.length})</span>
              </p>
              {mySuspension && (
                <p className="text-xs font-bold text-red-700 dark:text-red-200">
                  Você está suspenso para o próximo Baba ({mySuspension.suspensaoBabas}{' '}
                  {mySuspension.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'} —{' '}
                  {mySuspension.motivo}).
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {annualSuspendedPlayers.map((item) => (
                  <button
                    key={item.associado.id}
                    type="button"
                    onClick={() => onSelectAssociado(item.associado)}
                    className="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-500/35 text-[11px] font-bold text-red-700 dark:text-red-200 hover:bg-red-500/25 cursor-pointer"
                  >
                    {item.associado.apelido || item.associado.nome} ({item.suspensaoBabas}{' '}
                    {item.suspensaoBabas === 1 ? 'Baba/Jogo' : 'Babas/Jogos'})
                  </button>
                ))}
              </div>
            </div>
            {onOpenDisciplinaAnual && (
              <button
                type="button"
                onClick={onOpenDisciplinaAnual}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#0C2422] border border-red-500/40 text-xs font-bold text-red-700 dark:text-red-200 shrink-0 cursor-pointer"
              >
                Ver Disciplina Anual →
              </button>
            )}
          </section>
        );
      })()}

      {/* SEÇÃO AO VIVO (Exibida no topo sempre que houver partida em andamento) */}
      {liveMatchData && (
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B2B26] via-[#0F352E] to-[#071716] border-2 border-[#A3E635]/70 p-4 sm:p-6 shadow-xl text-white">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              {liveMatchData.sumula?.parada ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-400/60 text-orange-300 text-xs font-bold uppercase tracking-wider">
                  PARTIDA PARADA
                </span>
              ) : liveMatchData.sumula?.periodoAtual === 'intervalo' ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 border border-sky-400/60 text-sky-300 text-xs font-bold uppercase tracking-wider">
                  INTERVALO
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/20 border border-red-500/60 text-red-300 text-xs font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  AO VIVO AGORA
                </span>
              )}
              <span className="text-xs text-slate-300 font-medium">
                {liveMatchData.jogo.fase === 'final'
                  ? 'GRANDE FINAL'
                  : `Jogo ${String(liveMatchData.jogo.numeroJogo ?? '').padStart(2, '0')} · ${liveMatchData.jogo.rodada}ª Rodada`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-[#071716] border border-[#A3E635]/40 text-[#A3E635] tabular-nums">
                ⏱ {liveClock} · {liveMatchData.sumula?.periodoAtual || '1T'}
              </span>
            </div>
          </div>

          {(() => {
            const liveMandante = teamMap.get(liveMatchData.jogo.timeMandanteId);
            const liveVisitante = teamMap.get(liveMatchData.jogo.timeVisitanteId);
            const liveInvalidTeams =
              !liveMandante || !liveVisitante || liveMandante.id === liveVisitante.id;
            return (
              <>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 bg-[#071716]/70 border border-emerald-900/60 rounded-2xl px-4 py-4 mb-4">
                  <div className="flex items-center justify-end gap-2 min-w-0">
                    <p className="font-display text-sm sm:text-xl font-bold truncate text-right">
                      {liveMandante?.nomeTime ||
                        `Time não encontrado (${liveMatchData.jogo.timeMandanteId})`}
                    </p>
                    <TeamEscudo
                      team={liveMandante}
                      teamId={liveMatchData.jogo.timeMandanteId}
                      size="md"
                    />
                  </div>
                  <div className="font-display text-4xl sm:text-5xl font-extrabold text-[#A3E635] tabular-nums px-2">
                    {liveMatchData.placar.mandante} × {liveMatchData.placar.visitante}
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamEscudo
                      team={liveVisitante}
                      teamId={liveMatchData.jogo.timeVisitanteId}
                      size="md"
                    />
                    <p className="font-display text-sm sm:text-xl font-bold truncate text-left">
                      {liveVisitante?.nomeTime ||
                        `Time não encontrado (${liveMatchData.jogo.timeVisitanteId})`}
                    </p>
                  </div>
                </div>

                {liveInvalidTeams && (
                  <div className="mb-4 p-3 rounded-xl bg-red-600/20 border border-red-400/60 text-xs text-red-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      ⚠️ Times não encontrados ou duplicados neste confronto. Súmula bloqueada até reparar IDs.
                    </span>
                    {nivelAcesso === 'direcao' && onRepararTudo && (
                      <button
                        type="button"
                        disabled={repairingHub}
                        onClick={async () => {
                          setRepairingHub(true);
                          try {
                            const res = await onRepararTudo();
                            if (res) {
                              setHubRepairFeedback(
                                res.publishRes.ok
                                  ? `✅ Tudo reparado (${res.repair.after.timesCount} times, ${res.repair.after.jogosCount} jogos, ${res.repair.after.jogadoresValidosCount} atletas).`
                                  : `❌ Reparo local aplicado, falha ao publicar: ${res.publishRes.message}`
                              );
                            }
                          } finally {
                            setRepairingHub(false);
                          }
                        }}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-white text-red-700 font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        {repairingHub ? 'Reparando…' : 'Reparar tudo'}
                      </button>
                    )}
                  </div>
                )}

                {hubRepairFeedback && (
                  <p className="mb-3 text-xs font-bold text-[#A3E635]">{hubRepairFeedback}</p>
                )}

                {liveMatchData.eventos.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-4">
                    {liveMatchData.eventos.slice(0, 4).map((ev) => {
                      const p = assocMap.get(ev.associadoId);
                      return (
                        <span
                          key={ev.id}
                          className="px-2.5 py-1 rounded-lg bg-[#112E2B] border border-emerald-800/70 text-[11px] text-slate-200"
                        >
                          {!ev.minutoNaoInformado && (
                            <>
                              <strong className="text-[#A3E635]">{ev.minuto}&apos;</strong>{' '}
                            </>
                          )}
                          {ev.tipo === 'gol' || ev.tipo === 'penalti_marcado'
                            ? '⚽'
                            : ev.tipo === 'amarelo'
                            ? '🟨'
                            : ev.tipo === 'vermelho'
                            ? '🟥'
                            : '•'}{' '}
                          {p?.apelido || p?.nome}
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={liveInvalidTeams && nivelAcesso !== 'direcao'}
                    onClick={() => onOpenSumula(liveMatchData.jogo.id)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Radio className="w-4 h-4" />
                    <span>
                      {liveInvalidTeams
                        ? 'Times inválidos (ver diagnóstico)'
                        : nivelAcesso === 'direcao'
                        ? 'Operar Súmula Ao Vivo'
                        : 'Acompanhar Súmula'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareLiveLink(liveMatchData.jogo.id)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#112E2B] hover:bg-emerald-900/70 border border-emerald-700/60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {copiedLiveLink ? (
                      <Check className="w-4 h-4 text-[#A3E635]" />
                    ) : (
                      <Share2 className="w-4 h-4 text-[#A3E635]" />
                    )}
                    <span>
                      {copiedLiveLink ? 'Link ao vivo copiado!' : 'Compartilhar link do jogo ao vivo'}
                    </span>
                  </button>
                </div>
              </>
            );
          })()}
        </section>
      )}

      {/* Hero Editorial do Baba da Chácara */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0C2422] border border-emerald-900/70 text-white shadow-lg">
        <div className="absolute inset-0">
          <img
            src="/src/assets/images/hero_baba_pitch_1796348327809.jpg"
            alt="Campo do Baba da Chácara na Chácara Alegria"
            className="w-full h-full object-cover opacity-25"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#071716] via-[#071716]/90 to-[#0C2422]/75" />
        </div>

        <div className="relative z-10 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#A3E635]">
              <Flame className="w-4 h-4" />
              <span>{campeonato.rotuloEdicao} · {campeonato.tema}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Baba da Chácara
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Gestão oficial sob presidência de <strong className="text-white">{configuracoes.presidente}</strong> na{' '}
              <strong className="text-white">{campeonato.localPadrao}</strong>. 5 equipes em 3 sábados (20 jogos) + Grande Final.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('campeonato', 'tabela')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                <span>Tabela &amp; Súmulas</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('calendario')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#112E2B]/90 hover:bg-emerald-900/70 border border-emerald-700/60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-[#A3E635]" />
                <span>Calendário &amp; Presença</span>
              </button>
              {onOpenBabaRapido && (
                <button
                  type="button"
                  onClick={onOpenBabaRapido}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Zap className="w-4 h-4" />
                  <span>Baba Rápido (4 Times)</span>
                </button>
              )}
            </div>
          </div>

          {/* Métricas rápidas */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 shrink-0">
            <div className="px-3.5 py-3 rounded-2xl bg-[#071716]/85 border border-emerald-900/70">
              <div className="font-display text-2xl font-extrabold text-[#A3E635] tabular-nums">
                {oficiaisCount}
              </div>
              <div className="text-[11px] text-slate-300">Associados Oficiais</div>
            </div>
            <div className="px-3.5 py-3 rounded-2xl bg-[#071716]/85 border border-emerald-900/70">
              <div className="font-display text-2xl font-extrabold text-white tabular-nums">
                {times.length}
              </div>
              <div className="text-[11px] text-slate-300">Clubes na Edição</div>
            </div>
            <div className="px-3.5 py-3 rounded-2xl bg-[#071716]/85 border border-emerald-900/70">
              <div className="font-display text-2xl font-extrabold text-white tabular-nums">
                {jogos.filter((j) => j.status === 'finalizado').length}/{jogos.length}
              </div>
              <div className="text-[11px] text-slate-300">Jogos Encerrados</div>
            </div>
            {nivelAcesso === 'direcao' ? (
              <div className="px-3.5 py-3 rounded-2xl bg-[#071716]/85 border border-emerald-900/70">
                <div className="font-display text-2xl font-extrabold text-amber-300 tabular-nums">
                  R$ {competenciaAtiva?.valorMensal?.toFixed(0) ?? '80'}
                </div>
                <div className="text-[11px] text-slate-300">Mensalidade ({desistenciasMes} pausas)</div>
              </div>
            ) : (
              <div className="px-3.5 py-3 rounded-2xl bg-[#071716]/85 border border-emerald-900/70">
                <div className="font-display text-2xl font-extrabold text-[#A3E635] tabular-nums">
                  {campeonato.semestre}º Sem
                </div>
                <div className="text-[11px] text-slate-300">Libertadores {campeonato.ano}</div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Próximo Jogo & Último Resultado (quando não estiver ao vivo, ou sempre como resumo) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {nextJogo && (
          <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
                <Clock className="w-3.5 h-3.5" />
                Próximo Jogo
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/15 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                {formatCountdown(nextJogo.dataIso, nextJogo.horario)}
              </span>
            </div>

            {nextJogo.rotuloConfronto || (!nextJogo.timeMandanteId && !nextJogo.timeVisitanteId) ? (
              <div className="py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-center font-display text-sm font-bold text-[#65A30D] dark:text-[#A3E635]">
                {nextJogo.rotuloConfronto || '1º Colocado × 2º Colocado'}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                <div className="flex items-center gap-2 min-w-0">
                  <TeamEscudo
                    team={teamMap.get(nextJogo.timeMandanteId)}
                    teamId={nextJogo.timeMandanteId}
                    size="sm"
                  />
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                    {teamMap.get(nextJogo.timeMandanteId)?.nomeTime ||
                      `Time não encontrado (${nextJogo.timeMandanteId})`}
                  </span>
                </div>
                <span className="text-xs font-mono font-bold text-slate-400">VS</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                    {teamMap.get(nextJogo.timeVisitanteId)?.nomeTime ||
                      `Time não encontrado (${nextJogo.timeVisitanteId})`}
                  </span>
                  <TeamEscudo
                    team={teamMap.get(nextJogo.timeVisitanteId)}
                    teamId={nextJogo.timeVisitanteId}
                    size="sm"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {nextJogo.rotuloData}
              </span>
              {nextJogo.fase === 'final' && (!nextJogo.timeMandanteId || !nextJogo.timeVisitanteId) ? (
                <span className="font-semibold text-slate-400">Aguardando 1º e 2º</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenSumula(nextJogo.id)}
                  className="font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
                >
                  Abrir súmula →
                </button>
              )}
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Shield className="w-3.5 h-3.5" />
              Último Resultado Oficial
            </span>
            <button
              type="button"
              onClick={() => onNavigate('campeonato', 'tabela')}
              className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
            >
              Ver todos
            </button>
          </div>

          {lastResult ? (
            (() => {
              const placar = obterPlacarEfetivoJogo(lastResult, eventos, sumulas);
              const sum = sumulas.find((s) => s.jogoId === lastResult.id);
              const lastMandante = teamMap.get(lastResult.timeMandanteId);
              const lastVisitante = teamMap.get(lastResult.timeVisitanteId);
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamEscudo
                        team={lastMandante}
                        teamId={lastResult.timeMandanteId}
                        size="sm"
                      />
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                        {lastMandante?.nomeTime ||
                          `Time não encontrado (${lastResult.timeMandanteId})`}
                      </span>
                    </div>
                    <span className="font-display text-xl font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums shrink-0">
                      {placar ? `${placar.mandante} × ${placar.visitante}` : '0 × 0'}
                    </span>
                    <div className="flex items-center justify-end gap-2 min-w-0">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white truncate text-right">
                        {lastVisitante?.nomeTime ||
                          `Time não encontrado (${lastResult.timeVisitanteId})`}
                      </span>
                      <TeamEscudo
                        team={lastVisitante}
                        teamId={lastResult.timeVisitanteId}
                        size="sm"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {sum?.craqueVencedorId
                        ? `★ Craque: ${assocMap.get(sum.craqueVencedorId)?.apelido || assocMap.get(sum.craqueVencedorId)?.nome}`
                        : lastResult.rotuloData}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenSumula(lastResult.id)}
                      className="font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
                    >
                      Ver súmula →
                    </button>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-xl border border-dashed border-slate-200 dark:border-emerald-900/60">
              A 1ª rodada abre sábado (05/12) às 15:50 na Chácara Alegria. Os placares aparecerão aqui assim que a primeira súmula for iniciada.
            </div>
          )}
        </div>
      </div>

      {/* Top 3 Classificação + Top 3 Artilheiros */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              G-3 da Classificação
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('campeonato', 'classificacao')}
              className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
            >
              Tabela completa →
            </button>
          </div>
          <div className="space-y-2">
            {classificacao.slice(0, 3).map((row, idx) => (
              <div
                key={row.time.id}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl border ${
                  idx < 2
                    ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                    : 'bg-slate-50 dark:bg-[#071716]/70 border-slate-200 dark:border-emerald-900/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400 w-5">
                    {idx + 1}º
                  </span>
                  <TeamEscudo team={row.time} size="sm" />
                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    {row.time.nomeTime}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
                  <span className="text-slate-500 dark:text-slate-400">{row.jogos}J</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    SG {row.saldoGols >= 0 ? `+${row.saldoGols}` : row.saldoGols}
                  </span>
                  <span className="font-display text-base font-extrabold text-[#65A30D] dark:text-[#A3E635]">
                    {row.pontos} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Top 3 Artilheiros
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('campeonato', 'elencos')}
              className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
            >
              Ver rankings →
            </button>
          </div>
          {top3Artilheiros.length === 0 ? (
            <div className="py-7 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-xl border border-dashed border-slate-200 dark:border-emerald-900/60">
              A artilharia é alimentada automaticamente pelos gols registrados na súmula oficial.
            </div>
          ) : (
            <div className="space-y-2">
              {top3Artilheiros.map((item, idx) => (
                <button
                  key={item.associado.id}
                  type="button"
                  onClick={() => onSelectAssociado(item.associado)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-xs font-bold text-[#65A30D] dark:text-[#A3E635] w-5">
                      {idx + 1}º
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                        {item.associado.nome}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {teamMap.get(item.associado.timeId || '')?.nomeTime || 'Baba'}
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-lg font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                    {item.gols} gol{item.gols === 1 ? '' : 's'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Resumo Capas & Artilharia do Ano (Babas + Quadrangulares + Campeonato) */}
      {(top3CapasAno.length > 0 || top3ArtilhariaAno.length > 0 || onOpenBabaRapido) && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Capas &amp; Artilharia do Ano ({currentYear})</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenBabaRapido && (
                <button
                  type="button"
                  onClick={onOpenBabaRapido}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A3E635]/20 border border-[#A3E635]/50 text-[#3F6212] dark:text-[#A3E635] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Lançar 4 Times</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (onNavigateClubeCapas) onNavigateClubeCapas();
                  else onNavigate('clube');
                }}
                className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
              >
                Ver ranking completo →
              </button>
            </div>
          </div>

          {top3CapasAno.length === 0 && top3ArtilhariaAno.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#071716]/60 rounded-xl border border-dashed border-slate-200 dark:border-emerald-900/60">
              Nenhum Baba ou Quadrangular lançado em {currentYear}. Importe os 4 times por texto ou PDF para pontuar o grupo do dia.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Top 3 Capas do Ano
                </p>
                {top3CapasAno.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    Sem pontuação de capas ainda.
                  </p>
                ) : (
                  top3CapasAno.map((item, idx) => (
                    <button
                      key={item.associado.id}
                      type="button"
                      onClick={() => onSelectAssociado(item.associado)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 hover:border-[#A3E635]/60 text-left cursor-pointer"
                    >
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {idx + 1}º {item.associado.apelido || item.associado.nome}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-[#65A30D] dark:text-[#A3E635] shrink-0">
                        {item.totalCapas} pt(s)
                      </span>
                    </button>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Top 3 Gols no Ano (Babas + Camp.)
                </p>
                {top3ArtilhariaAno.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    Sem gols lançados no ano ainda.
                  </p>
                ) : (
                  top3ArtilhariaAno.map((item, idx) => (
                    <button
                      key={item.associado.id}
                      type="button"
                      onClick={() => onSelectAssociado(item.associado)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 hover:border-amber-400/60 text-left cursor-pointer"
                    >
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {idx + 1}º {item.associado.apelido || item.associado.nome}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-amber-600 dark:text-amber-300 shrink-0">
                        {item.totalGols} gol(s)
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Minha Nota (visível somente para associado ou direção logados; nunca para visitante) */}
      {nivelAcesso !== 'visitante' && currentUser && (() => {
        const isLinha = isJogadorLinhaElegivel(currentUser);
        const minhaNotaResumo = notasResumo?.medias?.[currentUser.id];
        const anoExibido = notasResumo?.ano || notasResumoAno || currentYear;
        return (
          <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Star className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Minha nota ({anoExibido})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectAssociado(currentUser)}
                className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
              >
                Ver meu perfil →
              </button>
            </div>

            {!isLinha ? (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 text-xs text-slate-600 dark:text-slate-300">
                Goleiros não são avaliados.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Média no Baba
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Escala de 0 a 10
                    </p>
                  </div>
                  <span className="font-display text-xl sm:text-2xl font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                    {typeof minhaNotaResumo?.baba === 'number'
                      ? formatNotaMediaPt(minhaNotaResumo.baba, 1)
                      : 'Sem nota ainda'}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Média no Campeonato
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Escala de 0 a 5
                    </p>
                  </div>
                  <span className="font-display text-xl sm:text-2xl font-extrabold text-amber-500 tabular-nums">
                    {typeof minhaNotaResumo?.campeonato === 'number'
                      ? formatNotaMediaPt(minhaNotaResumo.campeonato, 1)
                      : 'Sem nota ainda'}
                  </span>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Média das notas da Diretoria no Baba; média das notas dos capitães no campeonato.
            </p>
          </section>
        );
      })()}

      {/* Aviso da Direção + Mensalidade/PIX + Canais Oficiais */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Aviso */}
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Aviso da Direção</span>
            </h3>
            {nivelAcesso === 'direcao' && (
              <button
                type="button"
                onClick={() => {
                  setAvisoDraft(configuracoes.avisoDirecao);
                  setEditingAviso(!editingAviso);
                }}
                className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{editingAviso ? 'Cancelar' : 'Editar'}</span>
              </button>
            )}
          </div>
          {editingAviso ? (
            <div className="space-y-2">
              <textarea
                rows={4}
                value={avisoDraft}
                onChange={(e) => setAvisoDraft(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  onUpdateConfig({ avisoDirecao: avisoDraft });
                  setEditingAviso(false);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
              >
                Salvar aviso
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {configuracoes.avisoDirecao}
            </p>
          )}
        </div>

        {/* PIX & Desistência Mensal (Lista de pagamentos restrita exclusivamente a Yuri Nogueira) */}
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>PIX &amp; Mensalidade ({competenciaAtiva?.mesAno || 'Mês Atual'})</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('pagamentos')}
              className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] hover:underline cursor-pointer"
            >
              Financeiro &amp; Caixa →
            </button>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              R$ {competenciaAtiva?.valorMensal?.toFixed(2).replace('.', ',') ?? '80,00'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              {competenciaAtiva?.campoLocal || 'Chácara Alegria'} ({competenciaAtiva?.qtdSabados ?? 4} sáb.)
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-700 dark:text-slate-300 truncate">
              PIX: {configuracoes.chavePix}
            </span>
            <button
              type="button"
              onClick={handleCopyPix}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {copiedPix ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedPix ? 'Copiado' : 'Copiar PIX'}</span>
            </button>
          </div>

          {currentUser && competenciaAtiva && onUpdateParticipacao && (
            <div className="pt-1 space-y-2">
              {minhaParticipacao?.status === 'desistiu_mes' ? (
                <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
                  <span>Você avisou desistência para {competenciaAtiva.mesAno}.</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateParticipacao(competenciaAtiva.id, currentUser.id, {
                        status: 'pendente',
                        motivoDesistencia: undefined,
                      })
                    }
                    className="font-bold underline cursor-pointer shrink-0"
                  >
                    Voltar a jogar
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowDesistenciaForm(!showDesistenciaForm)}
                    className="text-[11px] font-semibold text-amber-600 dark:text-amber-300 inline-flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    <span>
                      {showDesistenciaForm ? 'Cancelar aviso' : 'Não vou jogar este mês (avisar desistência)'}
                    </span>
                  </button>
                  {showDesistenciaForm && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={motivoDesistencia}
                        onChange={(e) => setMotivoDesistencia(e.target.value)}
                        placeholder="Motivo (opcional)"
                        className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateParticipacao(competenciaAtiva.id, currentUser.id, {
                            status: 'desistiu_mes',
                            motivoDesistencia: motivoDesistencia.trim() || 'Pausa informada pelo associado',
                            dataAviso: new Date().toISOString().slice(0, 10),
                          });
                          setMotivoDesistencia('');
                          setShowDesistenciaForm(false);
                          setDesistenciaOk('Desistência do mês registrada!');
                          setTimeout(() => setDesistenciaOk(''), 3500);
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                      >
                        Confirmar pausa
                      </button>
                    </div>
                  )}
                  {desistenciaOk && (
                    <p className="text-[11px] font-semibold text-[#65A30D] dark:text-[#A3E635]">
                      {desistenciaOk}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Canais & Comunidade */}
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Canais &amp; Comunidade</span>
            </h3>
            {nivelAcesso === 'direcao' && (
              <button
                type="button"
                onClick={() => {
                  setWhatsDraft(configuracoes.whatsappGrupoLink);
                  setSocialNomeDraft(configuracoes.redeSocialNome);
                  setSocialUrlDraft(configuracoes.redeSocialUrl);
                  setEditingCanais(!editingCanais);
                }}
                className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
              >
                {editingCanais ? 'Fechar' : 'Editar'}
              </button>
            )}
          </div>

          {editingCanais ? (
            <div className="space-y-2">
              <input
                type="text"
                value={whatsDraft}
                onChange={(e) => setWhatsDraft(e.target.value)}
                placeholder="Link do Grupo WhatsApp"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={socialNomeDraft}
                onChange={(e) => setSocialNomeDraft(e.target.value)}
                placeholder="Nome rede social"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
              <input
                type="url"
                value={socialUrlDraft}
                onChange={(e) => setSocialUrlDraft(e.target.value)}
                placeholder="https://instagram.com/..."
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  onUpdateConfig({
                    whatsappGrupoLink: whatsDraft.trim() || 'Link vazio',
                    redeSocialNome: socialNomeDraft.trim() || 'Rede social',
                    redeSocialUrl: socialUrlDraft.trim(),
                  });
                  setEditingCanais(false);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
              >
                Salvar canais
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {isSafeHttpUrl(configuracoes.linkCopaFacil) && (
                <a
                  href={configuracoes.linkCopaFacil}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#A3E635]"
                >
                  <span>Tabela Copa Fácil (12º Camp.)</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                </a>
              )}

              {hasValidWhats ? (
                <a
                  href={configuracoes.whatsappGrupoLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#A3E635] text-[#071716] flex items-center justify-between text-xs font-bold"
                >
                  <span>Grupo do WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <div className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#071716]/50 border border-dashed border-slate-300 dark:border-emerald-900/50 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Grupo do WhatsApp</span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-200 dark:bg-[#112E2B]">
                    Link vazio
                  </span>
                </div>
              )}

              {hasValidSocial ? (
                <a
                  href={configuracoes.redeSocialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <span>{configuracoes.redeSocialNome}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <div className="min-h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/40 border border-slate-200 dark:border-emerald-900/40 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{configuracoes.redeSocialNome}</span>
                  <span className="text-[11px]">URL pendente</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
