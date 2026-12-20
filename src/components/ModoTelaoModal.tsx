import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Sun,
  Moon,
  Trophy,
  X,
} from 'lucide-react';
import {
  Associado,
  Campeonato,
  ClassificacaoLinha,
  Jogo,
  JogoEvento,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import { calcularAproveitamentoPct, formatarAproveitamento } from '../utils/simuladorEngine';
import {
  calcularEstatisticasJogadores,
  calcularPlacarPorEventos,
  obterPlacarEfetivoJogo,
  ordenarJogos,
  VAGAS_CLASSIFICACAO,
} from '../utils/tournamentEngine';
import { TeamEscudo } from './TeamEscudo';

interface ModoTelaoModalProps {
  open: boolean;
  onClose: () => void;
  campeonato: Campeonato;
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  associados: Associado[];
  classificacao: ClassificacaoLinha[];
}

const SLIDE_TITLES = [
  'Partida ao Vivo / Destaque',
  'Classificação Oficial',
  'Jogos da Rodada',
  'Artilharia & Assistências',
] as const;

export function ModoTelaoModal({
  open,
  onClose,
  campeonato,
  times,
  jogos,
  eventos,
  sumulas,
  associados,
  classificacao,
}: ModoTelaoModalProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);
  const [darkTelao, setDarkTelao] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);
  const assocMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);
  const sumulaMap = useMemo(() => new Map(sumulas.map((s) => [s.jogoId, s])), [sumulas]);

  // Relógio de 1s para cronômetro ao vivo no telão
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  // Rotação automática a cada 12 segundos
  useEffect(() => {
    if (!open || !autoRotate) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SLIDE_TITLES.length);
    }, 12000);
    return () => window.clearInterval(id);
  }, [open, autoRotate]);

  // Fullscreen + Wake Lock API
  useEffect(() => {
    if (!open) return;

    let wakeLock: WakeLockSentinel | null = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && navigator.wakeLock) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Ignora se o navegador ou iframe não permitir Wake Lock
      }
    };

    const enterFullscreen = async () => {
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          setIsFullscreen(true);
        }
      } catch {
        // Ignora restrição de iframe / gesture
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void requestWakeLock();
      }
    };

    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    void requestWakeLock();
    void enterFullscreen();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFsChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFsChange);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [open]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch {
      // ignore
    }
  };

  const handleExit = async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
    onClose();
  };

  const jogosOrdenados = useMemo(() => ordenarJogos(jogos), [jogos]);

  const featuredJogo = useMemo(() => {
    const live = jogosOrdenados.find((j) => {
      const s = sumulaMap.get(j.id);
      return (
        j.status === 'em_andamento' ||
        Boolean(s && !s.encerrada && s.periodoAtual !== 'nao_iniciado' && s.periodoAtual !== 'encerrado')
      );
    });
    if (live) return live;
    const next = jogosOrdenados.find((j) => j.status === 'agendado' && !j.rotuloConfronto);
    if (next) return next;
    const finished = [...jogosOrdenados].reverse().find((j) => j.status === 'finalizado');
    return finished || jogosOrdenados[0] || null;
  }, [jogosOrdenados, sumulaMap]);

  const upcomingAndRecentGames = useMemo(() => {
    const active = jogosOrdenados.filter(
      (j) =>
        (j.status === 'em_andamento' || j.status === 'agendado') &&
        !j.rotuloConfronto
    );
    if (active.length > 0) return active.slice(0, 6);
    return jogosOrdenados.filter((j) => j.status === 'finalizado').slice(-6);
  }, [jogosOrdenados]);

  const statsMap = useMemo(
    () => calcularEstatisticasJogadores(associados, jogos, eventos, sumulas, []),
    [associados, jogos, eventos, sumulas]
  );

  const topArtilheiros = useMemo(
    () =>
      Object.values(statsMap)
        .filter((s) => s.gols > 0)
        .sort((a, b) => b.gols - a.gols || b.assistencias - a.assistencias)
        .slice(0, 6),
    [statsMap]
  );

  const topAssistencias = useMemo(
    () =>
      Object.values(statsMap)
        .filter((s) => s.assistencias > 0)
        .sort((a, b) => b.assistencias - a.assistencias || b.gols - a.gols)
        .slice(0, 6),
    [statsMap]
  );

  if (!open) return null;

  const featuredSumula = featuredJogo ? sumulaMap.get(featuredJogo.id) : undefined;
  const featuredMandante = featuredJogo ? teamMap.get(featuredJogo.timeMandanteId) : undefined;
  const featuredVisitante = featuredJogo ? teamMap.get(featuredJogo.timeVisitanteId) : undefined;
  const featuredPlacar = featuredJogo
    ? featuredSumula && featuredSumula.periodoAtual !== 'nao_iniciado'
      ? calcularPlacarPorEventos(featuredJogo, eventos)
      : obterPlacarEfetivoJogo(featuredJogo, eventos, sumulas) || { mandante: 0, visitante: 0 }
    : { mandante: 0, visitante: 0 };

  const elapsedSeconds = featuredSumula
    ? featuredSumula.cronometroIniciadoEm !== null && !featuredSumula.encerrada
      ? featuredSumula.segundosAcumulados +
        Math.max(0, Math.floor((nowMs - featuredSumula.cronometroIniciadoEm) / 1000))
      : featuredSumula.segundosAcumulados
    : 0;
  const clockStr = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(
    elapsedSeconds % 60
  ).padStart(2, '0')}`;

  const recentEvents = featuredJogo
    ? eventos
        .filter((e) => e.jogoId === featuredJogo.id && e.tipo !== 'substituicao')
        .sort((a, b) => b.minuto - a.minuto || b.criadoEm.localeCompare(a.criadoEm))
        .slice(0, 5)
    : [];

  return (
    <div
      className={`fixed inset-0 z-[95] flex flex-col justify-between overflow-y-auto transition-colors ${
        darkTelao
          ? 'bg-[#071716] text-white'
          : 'bg-[#F6F8F7] text-slate-900'
      }`}
      role="dialog"
      aria-modal="true"
    >
      {/* Barra superior discreta */}
      <header
        className={`shrink-0 px-4 sm:px-8 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${
          darkTelao
            ? 'bg-[#0C2422] border-emerald-900/60'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#A3E635] text-[#071716] flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm sm:text-base font-extrabold truncate">
              Modo Telão · Baba da Chácara ({campeonato.rotuloEdicao})
            </p>
            <p className="text-[11px] opacity-70 truncate">
              {SLIDE_TITLES[slideIdx]} · Rotação automática {autoRotate ? '12s' : 'pausada'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setSlideIdx((prev) => (prev - 1 + SLIDE_TITLES.length) % SLIDE_TITLES.length)
            }
            aria-label="Slide anterior"
            className={`min-h-[36px] min-w-[36px] rounded-xl border flex items-center justify-center cursor-pointer ${
              darkTelao
                ? 'bg-[#112E2B] border-emerald-800/60 text-white'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              darkTelao
                ? 'bg-[#112E2B] border-emerald-800/60 text-[#A3E635]'
                : 'bg-slate-100 border-slate-200 text-slate-800'
            }`}
          >
            {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{autoRotate ? 'Pausar' : 'Auto 12s'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((prev) => (prev + 1) % SLIDE_TITLES.length)}
            aria-label="Próximo slide"
            className={`min-h-[36px] min-w-[36px] rounded-xl border flex items-center justify-center cursor-pointer ${
              darkTelao
                ? 'bg-[#112E2B] border-emerald-800/60 text-white'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDarkTelao((v) => !v)}
            aria-label="Alternar tema do telão"
            className={`min-h-[36px] min-w-[36px] rounded-xl border flex items-center justify-center cursor-pointer ${
              darkTelao
                ? 'bg-[#112E2B] border-emerald-800/60 text-[#A3E635]'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            {darkTelao ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Tela cheia"
            className={`min-h-[36px] min-w-[36px] rounded-xl border hidden sm:flex items-center justify-center cursor-pointer ${
              darkTelao
                ? 'bg-[#112E2B] border-emerald-800/60 text-slate-200'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleExit}
            className="min-h-[36px] px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Sair do Telão</span>
          </button>
        </div>
      </header>

      {/* Conteúdo Central do Slide */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="w-full max-w-6xl mx-auto">
          {/* SLIDE 0: PARTIDA AO VIVO / DESTAQUE */}
          {slideIdx === 0 && featuredJogo && (
            <div
              className={`rounded-3xl border p-6 sm:p-10 space-y-8 shadow-2xl ${
                darkTelao
                  ? 'bg-[#0C2422] border-emerald-900/70'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#A3E635] text-[#071716] text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                  {featuredJogo.status === 'em_andamento' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
                  )}
                  <span>
                    {featuredJogo.status === 'em_andamento'
                      ? 'PARTIDA AO VIVO'
                      : featuredJogo.status === 'finalizado'
                      ? 'ÚLTIMO RESULTADO'
                      : 'PRÓXIMA PARTIDA'}
                  </span>
                </span>
                <span className="font-mono text-sm sm:text-base font-bold opacity-80">
                  {featuredJogo.fase === 'final'
                    ? 'GRANDE FINAL'
                    : `Jogo ${String(featuredJogo.numeroJogo ?? '').padStart(2, '0')} · ${featuredJogo.rodada}ª Rodada`}
                </span>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 sm:gap-10 py-4">
                <div className="flex flex-col items-center sm:items-end text-center sm:text-right gap-2 min-w-0">
                  <TeamEscudo team={featuredMandante} teamId={featuredJogo.timeMandanteId} size="xl" />
                  <h2 className="font-display text-2xl sm:text-4xl lg:text-5xl font-extrabold leading-tight truncate max-w-full">
                    {featuredMandante?.nomeTime ||
                      `Time não encontrado (${featuredJogo.timeMandanteId})`}
                  </h2>
                </div>

                <div className="flex flex-col items-center gap-3">
                  <div
                    className={`px-6 sm:px-10 py-4 sm:py-6 rounded-3xl border flex items-center gap-4 sm:gap-6 ${
                      darkTelao
                        ? 'bg-[#071716] border-[#A3E635]/40'
                        : 'bg-slate-900 text-white border-slate-800'
                    }`}
                  >
                    <span className="font-display text-5xl sm:text-7xl lg:text-8xl font-extrabold text-[#A3E635] tabular-nums">
                      {featuredPlacar.mandante}
                    </span>
                    <span className="text-3xl sm:text-5xl text-slate-500 font-bold">×</span>
                    <span className="font-display text-5xl sm:text-7xl lg:text-8xl font-extrabold text-[#A3E635] tabular-nums">
                      {featuredPlacar.visitante}
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#112E2B] text-[#A3E635] font-mono text-base sm:text-xl font-bold tabular-nums">
                    <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
                    <span>{clockStr}</span>
                    {featuredSumula && (
                      <span className="text-xs sm:text-sm text-slate-300 uppercase">
                        · {featuredSumula.periodoAtual}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-2 min-w-0">
                  <TeamEscudo team={featuredVisitante} teamId={featuredJogo.timeVisitanteId} size="xl" />
                  <h2 className="font-display text-2xl sm:text-4xl lg:text-5xl font-extrabold leading-tight truncate max-w-full">
                    {featuredVisitante?.nomeTime ||
                      `Time não encontrado (${featuredJogo.timeVisitanteId})`}
                  </h2>
                </div>
              </div>

              {recentEvents.length > 0 && (
                <div className="pt-4 border-t border-emerald-900/40 flex flex-wrap items-center justify-center gap-3">
                  {recentEvents.map((ev) => {
                    const p = assocMap.get(ev.associadoId);
                    const icon =
                      ev.tipo === 'gol' || ev.tipo === 'penalti_marcado'
                        ? '⚽'
                        : ev.tipo === 'vermelho'
                        ? '🟥'
                        : ev.tipo === 'amarelo'
                        ? '🟨'
                        : '🥅';
                    return (
                      <span
                        key={ev.id}
                        className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold ${
                          darkTelao ? 'bg-[#071716] text-slate-200' : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {icon}{!ev.minutoNaoInformado ? ` ${ev.minuto}'` : ''} {p?.apelido || p?.nome || 'Atleta'}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SLIDE 1: CLASSIFICAÇÃO OFICIAL */}
          {slideIdx === 1 && (
            <div
              className={`rounded-3xl border p-6 sm:p-8 space-y-5 shadow-2xl ${
                darkTelao
                  ? 'bg-[#0C2422] border-emerald-900/70'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold flex items-center gap-3">
                  <Trophy className="w-7 h-7 text-[#A3E635]" />
                  <span>Classificação Oficial · {campeonato.rotuloEdicao}</span>
                </h2>
                <span className="px-3 py-1 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-xs sm:text-sm font-bold">
                  Top {VAGAS_CLASSIFICACAO} vão à Final
                </span>
              </div>

              <div className="space-y-3">
                {classificacao.slice(0, 5).map((row, idx) => {
                  const isTop2 = idx < VAGAS_CLASSIFICACAO;
                  const aprov = formatarAproveitamento(
                    calcularAproveitamentoPct(row.pontos, row.jogos)
                  );
                  return (
                    <div
                      key={row.time.id}
                      className={`px-4 sm:px-6 py-4 rounded-2xl border grid grid-cols-[auto_1fr_auto] items-center gap-4 ${
                        isTop2
                          ? 'bg-[#A3E635]/12 border-[#A3E635]/50'
                          : darkTelao
                          ? 'bg-[#071716]/75 border-emerald-900/40'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-full font-mono text-base font-extrabold flex items-center justify-center ${
                          isTop2
                            ? 'bg-[#A3E635] text-[#071716]'
                            : 'bg-slate-200 dark:bg-[#112E2B] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}º
                      </span>
                      <div className="flex items-center gap-3 min-w-0">
                        <TeamEscudo team={row.time} size="md" />
                        <span className="font-display text-lg sm:text-2xl font-extrabold truncate">
                          {row.time.nomeTime}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 sm:gap-7 font-mono text-sm sm:text-lg tabular-nums">
                        <div className="text-center">
                          <span className="block text-[10px] opacity-60">PTS</span>
                          <strong className="text-xl sm:text-2xl text-[#65A30D] dark:text-[#A3E635]">
                            {row.pontos}
                          </strong>
                        </div>
                        <div className="text-center hidden sm:block">
                          <span className="block text-[10px] opacity-60">J / V</span>
                          <span>
                            {row.jogos} / {row.vitorias}
                          </span>
                        </div>
                        <div className="text-center">
                          <span className="block text-[10px] opacity-60">SG</span>
                          <span>{row.saldoGols >= 0 ? `+${row.saldoGols}` : row.saldoGols}</span>
                        </div>
                        <div className="text-center hidden md:block">
                          <span className="block text-[10px] opacity-60">APROV</span>
                          <span>{aprov}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SLIDE 2: PRÓXIMOS JOGOS DA RODADA */}
          {slideIdx === 2 && (
            <div
              className={`rounded-3xl border p-6 sm:p-8 space-y-5 shadow-2xl ${
                darkTelao
                  ? 'bg-[#0C2422] border-emerald-900/70'
                  : 'bg-white border-slate-200'
              }`}
            >
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold">
                Jogos da Rodada &amp; Agenda
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {upcomingAndRecentGames.map((j) => {
                  const m = teamMap.get(j.timeMandanteId);
                  const v = teamMap.get(j.timeVisitanteId);
                  const pl = obterPlacarEfetivoJogo(j, eventos, sumulas);
                  return (
                    <div
                      key={j.id}
                      className={`p-4 rounded-2xl border space-y-2 ${
                        darkTelao
                          ? 'bg-[#071716]/80 border-emerald-900/50'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs opacity-75 font-mono">
                        <span>
                          Jogo {String(j.numeroJogo ?? '').padStart(2, '0')} · {j.rodada}ª Rodada
                        </span>
                        <span>{j.horario || j.rotuloData}</span>
                      </div>
                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                        <div className="flex items-center justify-end gap-2 min-w-0">
                          <span className="font-display text-base sm:text-lg font-bold text-right truncate">
                            {m?.nomeTime || `Time não encontrado (${j.timeMandanteId})`}
                          </span>
                          <TeamEscudo team={m} teamId={j.timeMandanteId} size="sm" />
                        </div>
                        <span className="px-3 py-1 rounded-xl bg-[#112E2B] text-[#A3E635] font-mono text-lg font-extrabold tabular-nums">
                          {pl ? `${pl.mandante} × ${pl.visitante}` : '×'}
                        </span>
                        <div className="flex items-center gap-2 min-w-0">
                          <TeamEscudo team={v} teamId={j.timeVisitanteId} size="sm" />
                          <span className="font-display text-base sm:text-lg font-bold truncate">
                            {v?.nomeTime || `Time não encontrado (${j.timeVisitanteId})`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SLIDE 3: ARTILHARIA & ASSISTÊNCIAS */}
          {slideIdx === 3 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div
                className={`rounded-3xl border p-6 space-y-4 shadow-2xl ${
                  darkTelao
                    ? 'bg-[#0C2422] border-emerald-900/70'
                    : 'bg-white border-slate-200'
                }`}
              >
                <h2 className="font-display text-2xl font-extrabold text-[#65A30D] dark:text-[#A3E635]">
                  Artilharia do Campeonato
                </h2>
                {topArtilheiros.length === 0 ? (
                  <p className="text-sm opacity-70">Nenhum gol registrado ainda.</p>
                ) : (
                  <div className="space-y-2.5">
                    {topArtilheiros.map((st, idx) => (
                      <div
                        key={st.associado.id}
                        className={`px-4 py-3 rounded-2xl flex items-center justify-between ${
                          darkTelao ? 'bg-[#071716]/80' : 'bg-slate-50'
                        }`}
                      >
                        <span className="font-display text-base sm:text-lg font-bold">
                          {idx + 1}º {st.associado.apelido || st.associado.nome}
                        </span>
                        <span className="font-mono text-xl font-extrabold text-[#A3E635]">
                          {st.gols}G
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                className={`rounded-3xl border p-6 space-y-4 shadow-2xl ${
                  darkTelao
                    ? 'bg-[#0C2422] border-emerald-900/70'
                    : 'bg-white border-slate-200'
                }`}
              >
                <h2 className="font-display text-2xl font-extrabold text-sky-400">
                  Líderes em Assistências
                </h2>
                {topAssistencias.length === 0 ? (
                  <p className="text-sm opacity-70">Nenhuma assistência registrada ainda.</p>
                ) : (
                  <div className="space-y-2.5">
                    {topAssistencias.map((st, idx) => (
                      <div
                        key={st.associado.id}
                        className={`px-4 py-3 rounded-2xl flex items-center justify-between ${
                          darkTelao ? 'bg-[#071716]/80' : 'bg-slate-50'
                        }`}
                      >
                        <span className="font-display text-base sm:text-lg font-bold">
                          {idx + 1}º {st.associado.apelido || st.associado.nome}
                        </span>
                        <span className="font-mono text-xl font-extrabold text-sky-400">
                          {st.assistencias}A
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Indicadores dos Slides */}
      <footer className="shrink-0 py-4 flex items-center justify-center gap-2">
        {SLIDE_TITLES.map((title, idx) => (
          <button
            key={title}
            type="button"
            onClick={() => setSlideIdx(idx)}
            aria-label={title}
            className={`h-2.5 rounded-full transition-all cursor-pointer ${
              slideIdx === idx
                ? 'w-8 bg-[#A3E635]'
                : 'w-2.5 bg-slate-400/50 hover:bg-slate-400'
            }`}
          />
        ))}
      </footer>
    </div>
  );
}
