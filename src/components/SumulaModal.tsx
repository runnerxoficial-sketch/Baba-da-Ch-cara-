import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RotateCcw,
  Share2,
  ShieldAlert,
  Star,
  Trash2,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import {
  Associado,
  Campeonato,
  Jogo,
  JogoEvento,
  NivelAcesso,
  PenaltiCobranca,
  PeriodoEvento,
  SumulaJogo,
  TimeCampeonato,
  TipoEventoJogo,
  VotoCraque,
} from '../types/club';
import { calcularPlacarPorEventos, gerarImagemSumulaPNG } from '../utils/tournamentEngine';
import { CraqueVotacaoModal } from './CraqueVotacaoModal';
import { getStatusPrazoVotacao } from './VotacaoPrazoControls';

interface SumulaModalProps {
  open: boolean;
  onClose: () => void;
  nivelAcesso: NivelAcesso;
  campeonato: Campeonato;
  jogo: Jogo;
  mandante: TimeCampeonato;
  visitante: TimeCampeonato;
  sumula: SumulaJogo;
  eventosJogo: JogoEvento[];
  associados: Associado[];
  suspensosIds: Set<string>;
  votosJogo: VotoCraque[];
  onSaveSumula: (sumula: SumulaJogo) => void;
  onAddEvento: (evento: Omit<JogoEvento, 'id' | 'criadoEm'>) => void;
  onDeleteEvento: (eventoId: string) => void;
  onUndoLastEvento: (jogoId: string) => void;
  onEncerrarSumula: (
    jogoId: string,
    placarMandante: number,
    placarVisitante: number,
    sumulaFinal: SumulaJogo
  ) => void;
  onReabrirSumula: (jogoId: string) => void;
  onRegistrarVotoCraque: (jogoId: string, eleitorId: string, candidatoId: string) => void;
  onSelectAssociado?: (associado: Associado) => void;
}

const EVENTO_META: Record<
  TipoEventoJogo,
  { label: string; short: string; badgeClass: string; icon: string }
> = {
  gol: {
    label: 'Gol',
    short: 'GOL',
    badgeClass: 'bg-[#A3E635] text-[#071716]',
    icon: '⚽',
  },
  amarelo: {
    label: 'Amarelo',
    short: 'CA',
    badgeClass: 'bg-amber-400 text-slate-950',
    icon: '🟨',
  },
  vermelho: {
    label: 'Vermelho',
    short: 'CV',
    badgeClass: 'bg-red-600 text-white',
    icon: '🟥',
  },
  substituicao: {
    label: 'Substituição',
    short: 'SUB',
    badgeClass: 'bg-sky-500 text-white',
    icon: '🔄',
  },
  gol_contra: {
    label: 'Gol contra',
    short: 'GC',
    badgeClass: 'bg-rose-500 text-white',
    icon: '🥅',
  },
  penalti_marcado: {
    label: 'Pênalti marcado',
    short: 'PEN ✓',
    badgeClass: 'bg-emerald-500 text-white',
    icon: '🎯',
  },
  penalti_perdido: {
    label: 'Pênalti perdido',
    short: 'PEN ✗',
    badgeClass: 'bg-slate-600 text-white',
    icon: '✖',
  },
};

export function SumulaModal({
  open,
  onClose,
  nivelAcesso,
  campeonato,
  jogo,
  mandante,
  visitante,
  sumula,
  eventosJogo,
  associados,
  suspensosIds,
  votosJogo,
  onSaveSumula,
  onAddEvento,
  onDeleteEvento,
  onUndoLastEvento,
  onEncerrarSumula,
  onReabrirSumula,
  onRegistrarVotoCraque,
  onSelectAssociado,
}: SumulaModalProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeSheet, setActiveSheet] = useState<'none' | 'evento' | 'escalacao' | 'encerrar'>('none');
  const [eventoTipoPicker, setEventoTipoPicker] = useState<TipoEventoJogo>('gol');
  const [penaltiMode, setPenaltiMode] = useState<'penalti_marcado' | 'penalti_perdido'>('penalti_marcado');
  const [selectedTeamId, setSelectedTeamId] = useState<string>(mandante.id);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [assistenciaId, setAssistenciaId] = useState<string>('');
  const [jogadorSaiId, setJogadorSaiId] = useState<string>('');
  const [minutoCustom, setMinutoCustom] = useState<string>('1');
  const [alertaRegra, setAlertaRegra] = useState<string>('');
  const [craqueOpen, setCraqueOpen] = useState(false);
  const [shareMsg, setShareMsg] = useState<string>('');

  const isReadOnly = nivelAcesso !== 'direcao' || sumula.encerrada;
  const isRunning = sumula.cronometroIniciadoEm !== null && !sumula.encerrada;
  const isAoVivo =
    sumula.periodoAtual !== 'nao_iniciado' &&
    sumula.periodoAtual !== 'encerrado' &&
    !sumula.encerrada;

  useEffect(() => {
    if (!open || !isRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, isRunning]);

  const elapsedSeconds = useMemo(() => {
    if (sumula.cronometroIniciadoEm === null) return sumula.segundosAcumulados;
    const delta = Math.max(0, Math.floor((nowMs - sumula.cronometroIniciadoEm) / 1000));
    return sumula.segundosAcumulados + delta;
  }, [sumula.cronometroIniciadoEm, sumula.segundosAcumulados, nowMs]);

  const formattedClock = useMemo(() => {
    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [elapsedSeconds]);

  const currentMinute = Math.max(1, Math.ceil(elapsedSeconds / 60) || 1);

  const placar = useMemo(
    () => calcularPlacarPorEventos(jogo, eventosJogo),
    [jogo, eventosJogo]
  );

  const assocMap = useMemo(() => new Map(associados.map((a) => [a.id, a])), [associados]);

  const mandanteRoster = useMemo(
    () => associados.filter((a) => a.timeId === mandante.id),
    [associados, mandante.id]
  );
  const visitanteRoster = useMemo(
    () => associados.filter((a) => a.timeId === visitante.id),
    [associados, visitante.id]
  );

  const expelledIds = useMemo(() => {
    const set = new Set<string>();
    eventosJogo.forEach((ev) => {
      if (ev.tipo === 'vermelho') set.add(ev.associadoId);
    });
    return set;
  }, [eventosJogo]);

  const yellowCountsInMatch = useMemo(() => {
    const map = new Map<string, number>();
    eventosJogo.forEach((ev) => {
      if (ev.tipo === 'amarelo') map.set(ev.associadoId, (map.get(ev.associadoId) ?? 0) + 1);
    });
    return map;
  }, [eventosJogo]);

  const orderedEvents = useMemo(
    () => [...eventosJogo].sort((a, b) => b.minuto - a.minuto || b.criadoEm.localeCompare(a.criadoEm)),
    [eventosJogo]
  );

  const penaltisMandante = useMemo(
    () => (sumula.penaltis ?? []).filter((p) => p.timeId === mandante.id),
    [sumula.penaltis, mandante.id]
  );
  const penaltisVisitante = useMemo(
    () => (sumula.penaltis ?? []).filter((p) => p.timeId === visitante.id),
    [sumula.penaltis, visitante.id]
  );

  const isFinalTied = jogo.fase === 'final' && placar.mandante === placar.visitante;

  if (!open) return null;

  const handleTimerStart = () => {
    if (isReadOnly) return;
    onSaveSumula({
      ...sumula,
      periodoAtual: sumula.periodoAtual === 'nao_iniciado' ? '1T' : sumula.periodoAtual === 'intervalo' ? '2T' : sumula.periodoAtual,
      cronometroIniciadoEm: Date.now(),
    });
  };

  const handleTimerPause = () => {
    if (isReadOnly || sumula.cronometroIniciadoEm === null) return;
    onSaveSumula({
      ...sumula,
      segundosAcumulados: elapsedSeconds,
      cronometroIniciadoEm: null,
    });
  };

  const handleSetPeriodo = (periodo: SumulaJogo['periodoAtual']) => {
    if (isReadOnly) return;
    if (periodo === 'intervalo') {
      onSaveSumula({
        ...sumula,
        periodoAtual: 'intervalo',
        segundosAcumulados: elapsedSeconds,
        cronometroIniciadoEm: null,
      });
    } else if (periodo === '2T') {
      const targetStartSecs = Math.max(elapsedSeconds, sumula.duracaoTempoMin * 60);
      onSaveSumula({
        ...sumula,
        periodoAtual: '2T',
        segundosAcumulados: targetStartSecs,
        cronometroIniciadoEm: Date.now(),
      });
    } else if (periodo === '1T') {
      onSaveSumula({
        ...sumula,
        periodoAtual: '1T',
        cronometroIniciadoEm: Date.now(),
      });
    }
  };

  const openEventSheet = (tipo: TipoEventoJogo) => {
    if (isReadOnly) return;
    setAlertaRegra('');
    setEventoTipoPicker(tipo);
    setSelectedTeamId(mandante.id);
    setSelectedPlayerId('');
    setAssistenciaId('');
    setJogadorSaiId('');
    setMinutoCustom(String(currentMinute));
    setActiveSheet('evento');
  };

  const handleConfirmEvent = () => {
    if (!selectedPlayerId) {
      setAlertaRegra('Selecione o atleta para registrar o lance.');
      return;
    }

    if (expelledIds.has(selectedPlayerId)) {
      setAlertaRegra('Este atleta já foi expulso nesta partida e não pode receber novos eventos.');
      return;
    }

    const effectiveTipo: TipoEventoJogo =
      eventoTipoPicker === 'penalti_marcado' || eventoTipoPicker === 'penalti_perdido'
        ? penaltiMode
        : eventoTipoPicker;

    const periodoEv: PeriodoEvento =
      sumula.periodoAtual === '2T' ? '2T' : '1T';
    const min = Math.max(0, Number(minutoCustom) || currentMinute);

    onAddEvento({
      jogoId: jogo.id,
      minuto: min,
      periodo: periodoEv,
      tipo: effectiveTipo,
      timeId: selectedTeamId,
      associadoId: selectedPlayerId,
      assistenciaId:
        (effectiveTipo === 'gol' || effectiveTipo === 'penalti_marcado') && assistenciaId
          ? assistenciaId
          : undefined,
      jogadorSaiId: effectiveTipo === 'substituicao' && jogadorSaiId ? jogadorSaiId : undefined,
    });

    // Regra automática: 2º cartão amarelo na mesma partida gera cartão vermelho automático
    if (effectiveTipo === 'amarelo' && (yellowCountsInMatch.get(selectedPlayerId) ?? 0) >= 1) {
      onAddEvento({
        jogoId: jogo.id,
        minuto: min,
        periodo: periodoEv,
        tipo: 'vermelho',
        timeId: selectedTeamId,
        associadoId: selectedPlayerId,
        observacao: 'Expulsão automática por 2º cartão amarelo.',
      });
    }

    setActiveSheet('none');
  };

  const handleAddPenalti = (timeId: string, convertido: boolean) => {
    if (isReadOnly) return;
    const current = sumula.penaltis ?? [];
    const teamCount = current.filter((p) => p.timeId === timeId).length;
    const next: PenaltiCobranca = {
      id: `pen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timeId,
      ordem: teamCount + 1,
      convertido,
    };
    onSaveSumula({
      ...sumula,
      penaltis: [...current, next],
    });
  };

  const handleRemoverUltimoPenalti = (timeId: string) => {
    if (isReadOnly) return;
    const current = sumula.penaltis ?? [];
    const idx = [...current].reverse().findIndex((p) => p.timeId === timeId);
    if (idx === -1) return;
    const realIdx = current.length - 1 - idx;
    onSaveSumula({
      ...sumula,
      penaltis: current.filter((_, i) => i !== realIdx),
    });
  };

  const handleShareSumula = async () => {
    const res = await gerarImagemSumulaPNG({
      campeonato,
      jogo,
      mandante,
      visitante,
      placarMandante: placar.mandante,
      placarVisitante: placar.visitante,
      eventos: eventosJogo,
      associados,
      sumula,
    });
    if (res.shared) setShareMsg('Card compartilhado!');
    else if (res.downloaded) setShareMsg('Imagem PNG salva no dispositivo!');
    setTimeout(() => setShareMsg(''), 3000);
  };

  const teamPlayersForSheet = (selectedTeamId === mandante.id ? mandanteRoster : visitanteRoster)
    .slice()
    .sort((a, b) => (a.numeroCamisa ?? 99) - (b.numeroCamisa ?? 99));

  const toggleLineupPlayer = (side: 'mandante' | 'visitante', playerId: string) => {
    if (isReadOnly) return;
    if (side === 'mandante') {
      const has = sumula.escalacaoMandanteIds.includes(playerId);
      onSaveSumula({
        ...sumula,
        escalacaoMandanteIds: has
          ? sumula.escalacaoMandanteIds.filter((id) => id !== playerId)
          : [...sumula.escalacaoMandanteIds, playerId],
      });
    } else {
      const has = sumula.escalacaoVisitanteIds.includes(playerId);
      onSaveSumula({
        ...sumula,
        escalacaoVisitanteIds: has
          ? sumula.escalacaoVisitanteIds.filter((id) => id !== playerId)
          : [...sumula.escalacaoVisitanteIds, playerId],
      });
    }
  };

  const suspendedSelectedMandante = sumula.escalacaoMandanteIds.filter((id) => suspensosIds.has(id));
  const suspendedSelectedVisitante = sumula.escalacaoVisitanteIds.filter((id) => suspensosIds.has(id));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#071716] text-slate-100 flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
    >
      {/* Barra superior fixa: Placar ao vivo + Cronômetro */}
      <header className="shrink-0 bg-[#0C2422] border-b border-emerald-900/70 px-3 sm:px-6 pt-3 pb-3.5 shadow-lg">
        <div className="max-w-4xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isAoVivo ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-500/50 text-red-400 text-[11px] font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  AO VIVO
                </span>
              ) : sumula.encerrada ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#A3E635]/20 border border-[#A3E635]/40 text-[#A3E635] text-[11px] font-bold uppercase">
                  Súmula Encerrada
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 text-[11px] font-semibold uppercase">
                  {sumula.periodoAtual === 'intervalo' ? 'Intervalo' : 'Pré-Jogo'}
                </span>
              )}
              <span className="text-xs text-slate-400 truncate">
                {jogo.fase === 'final' ? 'GRANDE FINAL' : `Jogo ${String(jogo.numeroJogo ?? '').padStart(2, '0')} · ${jogo.rodada}ª Rodada`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {sumula.encerrada && (
                <button
                  type="button"
                  onClick={handleShareSumula}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Compartilhar súmula</span>
                  <span className="sm:hidden">Card</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar súmula"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {shareMsg && (
            <p className="text-center text-xs font-semibold text-[#A3E635]">{shareMsg}</p>
          )}

          {/* Placar Central Grande */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-5 bg-[#071716]/80 border border-emerald-900/60 rounded-2xl px-3 sm:px-6 py-3">
            <div className="flex flex-col items-center sm:items-end text-center sm:text-right min-w-0">
              <span
                className="w-4 h-4 rounded-full mb-1 border border-white/30"
                style={{ backgroundColor: mandante.corPrimaria }}
              />
              <span className="font-display text-sm sm:text-lg font-bold text-white leading-tight truncate max-w-full">
                {mandante.nomeTime}
              </span>
              <span className="text-[10px] text-slate-400">Mandante</span>
            </div>

            <div className="flex flex-col items-center">
              <div className="flex items-center gap-2.5 sm:gap-4">
                <span className="font-display text-4xl sm:text-5xl font-extrabold text-[#A3E635] tabular-nums">
                  {placar.mandante}
                </span>
                <span className="text-xl text-slate-500 font-bold">×</span>
                <span className="font-display text-4xl sm:text-5xl font-extrabold text-[#A3E635] tabular-nums">
                  {placar.visitante}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-mono font-bold text-white bg-[#112E2B] px-2.5 py-0.5 rounded-full border border-emerald-800/60 tabular-nums">
                <Clock className="w-3 h-3 text-[#A3E635]" />
                <span>{formattedClock}</span>
                <span className="text-slate-400">·</span>
                <span className="text-[#A3E635]">
                  {sumula.periodoAtual === 'nao_iniciado'
                    ? '0T'
                    : sumula.periodoAtual === 'intervalo'
                    ? 'INT'
                    : sumula.periodoAtual === 'encerrado'
                    ? 'FIM'
                    : sumula.periodoAtual}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center sm:items-start text-center sm:text-left min-w-0">
              <span
                className="w-4 h-4 rounded-full mb-1 border border-white/30"
                style={{ backgroundColor: visitante.corPrimaria }}
              />
              <span className="font-display text-sm sm:text-lg font-bold text-white leading-tight truncate max-w-full">
                {visitante.nomeTime}
              </span>
              <span className="text-[10px] text-slate-400">Visitante</span>
            </div>
          </div>

          {/* Controles do Cronômetro (apenas Direção e não encerrada) */}
          {nivelAcesso === 'direcao' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!sumula.encerrada ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isRunning ? (
                    <button
                      type="button"
                      onClick={handleTimerStart}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Iniciar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleTimerPause}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pausar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSetPeriodo('intervalo')}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Intervalo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetPeriodo('2T')}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    2º Tempo
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onReabrirSumula(jogo.id)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reabrir súmula</span>
                </button>
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSheet('escalacao')}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#A3E635]" />
                  <span>Escalações</span>
                </button>
                {!sumula.encerrada && (
                  <button
                    type="button"
                    onClick={() => setActiveSheet('encerrar')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Encerrar</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Conteúdo Principal da Súmula */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-5">
        <div className="max-w-4xl mx-auto space-y-5 pb-10">
          {/* Alertas de jogadores suspensos escalados */}
          {(suspendedSelectedMandante.length > 0 || suspendedSelectedVisitante.length > 0) && (
            <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-500/40 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs text-red-200 space-y-1">
                <p className="font-bold">Atenção: Atleta suspenso na escalação!</p>
                <p>
                  {[...suspendedSelectedMandante, ...suspendedSelectedVisitante]
                    .map((id) => assocMap.get(id)?.nome)
                    .filter(Boolean)
                    .join(', ')}{' '}
                  consta como suspenso no controle disciplinar desta rodada.
                </p>
              </div>
            </div>
          )}

          {/* Grade de Botões 1-Toque (Registro Rápido à Beira do Campo) */}
          {!isReadOnly && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#A3E635]">
                  Registrar Lance (1 Toque)
                </h3>
                {orderedEvents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onUndoLastEvento(jogo.id)}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#112E2B] hover:bg-emerald-900/60 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>Desfazer último</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => openEventSheet('gol')}
                  className="min-h-[54px] px-3 py-2.5 rounded-2xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <span>⚽</span>
                  <span>Gol</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEventSheet('amarelo')}
                  className="min-h-[54px] px-3 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <span>🟨</span>
                  <span>Amarelo</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEventSheet('vermelho')}
                  className="min-h-[54px] px-3 py-2.5 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <span>🟥</span>
                  <span>Vermelho</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEventSheet('substituicao')}
                  className="min-h-[52px] px-3 py-2.5 rounded-2xl bg-[#112E2B] hover:bg-emerald-900/70 border border-emerald-800/70 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>🔄</span>
                  <span>Substituição</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEventSheet('gol_contra')}
                  className="min-h-[52px] px-3 py-2.5 rounded-2xl bg-[#112E2B] hover:bg-emerald-900/70 border border-emerald-800/70 text-rose-300 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>🥅</span>
                  <span>Gol contra</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEventSheet('penalti_marcado')}
                  className="min-h-[52px] px-3 py-2.5 rounded-2xl bg-[#112E2B] hover:bg-emerald-900/70 border border-emerald-800/70 text-[#A3E635] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>🎯</span>
                  <span>Pênalti</span>
                </button>
              </div>
            </section>
          )}

          {/* Disputa de Pênaltis Automática quando a Grande Final está empatada */}
          {isFinalTied && (
            <section className="bg-[#0C2422] border border-amber-400/50 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-amber-300">
                    Disputa de Pênaltis — Grande Final
                  </h3>
                  <p className="text-xs text-slate-300">
                    Empate no tempo normal! Registre a série de cobranças para definir o campeão.
                  </p>
                </div>
                <div className="font-mono text-lg font-bold text-amber-300 tabular-nums">
                  {penaltisMandante.filter((p) => p.convertido).length} ×{' '}
                  {penaltisVisitante.filter((p) => p.convertido).length}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { team: mandante, cobrancas: penaltisMandante },
                  { team: visitante, cobrancas: penaltisVisitante },
                ].map(({ team, cobrancas }) => (
                  <div
                    key={team.id}
                    className="p-3 rounded-xl bg-[#071716]/80 border border-emerald-900/60 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{team.nomeTime}</span>
                      <span className="text-xs font-mono text-[#A3E635]">
                        {cobrancas.filter((c) => c.convertido).length}/{cobrancas.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 min-h-[28px]">
                      {cobrancas.map((c) => (
                        <span
                          key={c.id}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                            c.convertido
                              ? 'bg-[#A3E635] text-[#071716]'
                              : 'bg-red-500/25 text-red-300 border border-red-500/50'
                          }`}
                        >
                          {c.convertido ? '✓' : '✗'}
                        </span>
                      ))}
                    </div>
                    {!isReadOnly && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleAddPenalti(team.id, true)}
                          className="flex-1 min-h-[38px] rounded-lg bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                        >
                          ✓ Gol
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddPenalti(team.id, false)}
                          className="flex-1 min-h-[38px] rounded-lg bg-red-600/30 border border-red-500/40 text-red-200 text-xs font-bold cursor-pointer"
                        >
                          ✗ Perdeu
                        </button>
                        {cobrancas.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleRemoverUltimoPenalti(team.id)}
                            className="min-h-[38px] px-2.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Votação Craque do Jogo (Disponível ao encerrar súmula) */}
          {(sumula.encerrada || votosJogo.length > 0) && (() => {
            const craqueStatus = getStatusPrazoVotacao(
              {
                encerraEm: sumula.craqueEncerraEm ?? null,
                encerrada: Boolean(sumula.votacaoCraqueEncerrada),
              },
              nowMs
            );
            return (
              <section className="bg-[#0C2422] border border-[#A3E635]/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#A3E635]/20 text-[#A3E635] flex items-center justify-center shrink-0">
                    <Star className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-bold text-white">
                      Votação: Craque do Jogo
                    </h4>
                    <p className="text-xs text-slate-300">
                      {!craqueStatus.aberta && sumula.craqueVencedorId
                        ? `Eleito: ${assocMap.get(sumula.craqueVencedorId)?.nome}`
                        : craqueStatus.texto}
                      {nivelAcesso === 'direcao' ? ` · ${votosJogo.length} voto(s)` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCraqueOpen(true)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold cursor-pointer"
                >
                  {!craqueStatus.aberta ? 'Ver Resultado' : 'Votar no Craque'}
                </button>
              </section>
            );
          })()}

          {/* Timeline de Eventos */}
          <section className="bg-[#0C2422] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">
                Linha do Tempo da Partida ({orderedEvents.length})
              </h3>
              <span className="text-[11px] text-slate-400">
                Placar calculado automaticamente pelos eventos
              </span>
            </div>

            {orderedEvents.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nenhum evento registrado ainda. Use os botões acima para lançar gols, cartões e substituições.
              </div>
            ) : (
              <div className="space-y-2">
                {orderedEvents.map((ev) => {
                  const meta = EVENTO_META[ev.tipo];
                  const player = assocMap.get(ev.associadoId);
                  const assist = ev.assistenciaId ? assocMap.get(ev.assistenciaId) : undefined;
                  const subOut = ev.jogadorSaiId ? assocMap.get(ev.jogadorSaiId) : undefined;
                  const isMandante = ev.timeId === mandante.id;
                  const teamName = isMandante ? mandante.nomeTime : visitante.nomeTime;

                  return (
                    <div
                      key={ev.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl bg-[#071716]/80 border border-emerald-900/50 ${
                        isMandante ? 'border-l-4 border-l-[#A3E635]' : 'border-r-4 border-r-sky-400'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs font-bold text-[#A3E635] tabular-nums w-9 shrink-0">
                          {ev.minuto}&apos;
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.icon} {meta.short}
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => player && onSelectAssociado?.(player)}
                            className="text-xs sm:text-sm font-bold text-white hover:text-[#A3E635] truncate block text-left cursor-pointer"
                          >
                            {player?.apelido || player?.nome || 'Atleta'}
                          </button>
                          <p className="text-[11px] text-slate-400 truncate">
                            {teamName}
                            {assist ? ` · Assist: ${assist.apelido || assist.nome}` : ''}
                            {subOut ? ` · Saiu: ${subOut.apelido || subOut.nome}` : ''}
                            {ev.observacao ? ` · ${ev.observacao}` : ''}
                          </p>
                        </div>
                      </div>

                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => onDeleteEvento(ev.id)}
                          aria-label="Excluir evento"
                          className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Cabeçalho Editável da Súmula (Árbitro, Local, Duração, Observações) */}
          <section className="bg-[#0C2422] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              Dados Oficiais &amp; Observações do Árbitro
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Árbitro
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={sumula.arbitro}
                  onChange={(e) => onSaveSumula({ ...sumula, arbitro: e.target.value })}
                  placeholder="Nome do árbitro"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Local / Campo
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={sumula.local}
                  onChange={(e) => onSaveSumula({ ...sumula, local: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Duração cada tempo (min)
                </label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  disabled={isReadOnly}
                  value={sumula.duracaoTempoMin}
                  onChange={(e) =>
                    onSaveSumula({
                      ...sumula,
                      duracaoTempoMin: Math.max(5, Number(e.target.value) || 20),
                    })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white tabular-nums disabled:opacity-70"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Observações / Ocorrências da Partida
              </label>
              <textarea
                rows={2}
                disabled={isReadOnly}
                value={sumula.observacoesArbitro}
                onChange={(e) => onSaveSumula({ ...sumula, observacoesArbitro: e.target.value })}
                placeholder="Anote ocorrências disciplinares, lesões ou observações gerais..."
                className="w-full px-3 py-2 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white disabled:opacity-70"
              />
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Sheet: Lançar Evento */}
      {activeSheet === 'evento' && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#0C2422] border border-emerald-800/70 rounded-t-3xl sm:rounded-2xl w-full max-w-lg p-5 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-base font-bold text-white">
                {EVENTO_META[eventoTipoPicker].icon} Registrar{' '}
                {eventoTipoPicker === 'penalti_marcado'
                  ? 'Pênalti'
                  : EVENTO_META[eventoTipoPicker].label}
              </h4>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[#112E2B] text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(eventoTipoPicker === 'penalti_marcado' || eventoTipoPicker === 'penalti_perdido') && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPenaltiMode('penalti_marcado')}
                  className={`min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                    penaltiMode === 'penalti_marcado'
                      ? 'bg-[#A3E635] text-[#071716]'
                      : 'bg-[#071716] text-slate-300 border border-emerald-900/60'
                  }`}
                >
                  🎯 Pênalti Marcado
                </button>
                <button
                  type="button"
                  onClick={() => setPenaltiMode('penalti_perdido')}
                  className={`min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                    penaltiMode === 'penalti_perdido'
                      ? 'bg-red-500 text-white'
                      : 'bg-[#071716] text-slate-300 border border-emerald-900/60'
                  }`}
                >
                  ✖ Pênalti Perdido
                </button>
              </div>
            )}

            {/* Passo 1: Escolher Time */}
            <div className="grid grid-cols-2 gap-2">
              {[mandante, visitante].map((t) => {
                const active = selectedTeamId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTeamId(t.id);
                      setSelectedPlayerId('');
                      setAssistenciaId('');
                      setJogadorSaiId('');
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border cursor-pointer ${
                      active
                        ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                        : 'bg-[#071716] text-slate-200 border-emerald-900/60'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/40"
                      style={{ backgroundColor: t.corPrimaria }}
                    />
                    <span className="truncate">{t.nomeTime}</span>
                  </button>
                );
              })}
            </div>

            {/* Passo 2: Escolher Jogador */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {eventoTipoPicker === 'substituicao'
                  ? 'Jogador que ENTRA'
                  : 'Selecione o jogador'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                {teamPlayersForSheet.map((p) => {
                  const isExpelled = expelledIds.has(p.id);
                  const isSuspended = suspensosIds.has(p.id);
                  const active = selectedPlayerId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlayerId(p.id)}
                      className={`min-h-[46px] px-2.5 py-2 rounded-xl text-left text-xs font-semibold border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                          : isExpelled
                          ? 'bg-red-950/50 text-red-300 border-red-700/60 opacity-70'
                          : 'bg-[#071716] text-slate-100 border-emerald-900/60 hover:border-[#A3E635]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{p.apelido || p.nome}</span>
                        {isExpelled && <span>🟥</span>}
                        {isSuspended && !isExpelled && <span title="Suspenso">⚠️</span>}
                      </div>
                      <div className={`text-[10px] ${active ? 'text-[#071716]/75' : 'text-slate-400'}`}>
                        #{p.numeroCamisa ?? '-'} · {p.ehGoleiro ? 'GOL' : p.posicao}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Passo 3 Opcional: Assistência ou Jogador que Sai */}
            {(eventoTipoPicker === 'gol' ||
              (eventoTipoPicker === 'penalti_marcado' && penaltiMode === 'penalti_marcado')) && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Assistência (opcional)
                </label>
                <select
                  value={assistenciaId}
                  onChange={(e) => setAssistenciaId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white"
                >
                  <option value="">Sem assistência</option>
                  {teamPlayersForSheet
                    .filter((p) => p.id !== selectedPlayerId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        #{p.numeroCamisa ?? '-'} {p.apelido || p.nome}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {eventoTipoPicker === 'substituicao' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Jogador que SAI (opcional)
                </label>
                <select
                  value={jogadorSaiId}
                  onChange={(e) => setJogadorSaiId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white"
                >
                  <option value="">Selecionar quem saiu...</option>
                  {teamPlayersForSheet
                    .filter((p) => p.id !== selectedPlayerId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        #{p.numeroCamisa ?? '-'} {p.apelido || p.nome}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="flex items-end gap-3">
              <div className="w-28">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Minuto
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={minutoCustom}
                  onChange={(e) => setMinutoCustom(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-sm font-mono font-bold text-white tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleConfirmEvent}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-bold text-sm cursor-pointer"
              >
                Confirmar Lance
              </button>
            </div>

            {alertaRegra && (
              <p className="text-xs font-semibold text-red-400 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{alertaRegra}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Bottom Sheet: Escalações com alerta de suspensos */}
      {activeSheet === 'escalacao' && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#0C2422] border border-emerald-800/70 rounded-t-3xl sm:rounded-2xl w-full max-w-2xl p-5 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-base font-bold text-white">
                Escalações da Partida
              </h4>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[#112E2B] text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { side: 'mandante' as const, team: mandante, roster: mandanteRoster, selected: sumula.escalacaoMandanteIds },
                { side: 'visitante' as const, team: visitante, roster: visitanteRoster, selected: sumula.escalacaoVisitanteIds },
              ].map(({ side, team, roster, selected }) => (
                <div key={team.id} className="space-y-2 bg-[#071716]/70 p-3 rounded-2xl border border-emerald-900/50">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{team.nomeTime}</span>
                    <span className="text-xs font-mono text-[#A3E635]">{selected.length} escalados</span>
                  </div>
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {roster.map((p) => {
                      const checked = selected.includes(p.id);
                      const isSusp = suspensosIds.has(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleLineupPlayer(side, p.id)}
                          className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl text-left text-xs flex items-center justify-between border cursor-pointer ${
                            checked
                              ? 'bg-[#A3E635]/20 border-[#A3E635] text-white'
                              : 'bg-[#0C2422] border-emerald-900/50 text-slate-300'
                          }`}
                        >
                          <span className="truncate">
                            #{p.numeroCamisa ?? '-'} {p.nome}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSusp && (
                              <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px] font-bold">
                                SUSPENSO
                              </span>
                            )}
                            <span>{checked ? '✓' : '+'}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação: Encerrar Súmula */}
      {activeSheet === 'encerrar' && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#0C2422] border border-emerald-800/70 rounded-2xl w-full max-w-md p-5 space-y-4">
            <h4 className="font-display text-lg font-bold text-white">
              Encerrar Súmula Oficial?
            </h4>
            <p className="text-xs text-slate-300 leading-relaxed">
              O placar final{' '}
              <strong className="text-[#A3E635]">
                {mandante.nomeTime} {placar.mandante} × {placar.visitante} {visitante.nomeTime}
              </strong>{' '}
              será gravado na tabela, atualizando automaticamente a classificação, artilharia e
              disciplina. Em seguida, a votação de Craque do Jogo será aberta!
            </p>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                className="flex-1 min-h-[44px] rounded-xl bg-[#112E2B] text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalSumula: SumulaJogo = {
                    ...sumula,
                    periodoAtual: 'encerrado',
                    segundosAcumulados: elapsedSeconds,
                    cronometroIniciadoEm: null,
                    encerrada: true,
                  };
                  onEncerrarSumula(jogo.id, placar.mandante, placar.visitante, finalSumula);
                  setActiveSheet('none');
                  setCraqueOpen(true);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold cursor-pointer"
              >
                Confirmar e Encerrar
              </button>
            </div>
          </div>
        </div>
      )}

      <CraqueVotacaoModal
        open={craqueOpen}
        onClose={() => setCraqueOpen(false)}
        jogo={jogo}
        mandante={mandante}
        visitante={visitante}
        sumula={sumula}
        associados={associados}
        votosJogo={votosJogo}
        nivelAcesso={nivelAcesso}
        onRegistrarVoto={(eleitorId, candidatoId) =>
          onRegistrarVotoCraque(jogo.id, eleitorId, candidatoId)
        }
        onEncerrarVotacao={(vencedorId) => {
          onSaveSumula({
            ...sumula,
            votacaoCraqueEncerrada: true,
            craqueVencedorId: vencedorId,
          });
          setCraqueOpen(false);
        }}
        onUpdatePrazo={(next, vencedorSugeridoId) => {
          onSaveSumula({
            ...sumula,
            craqueEncerraEm: next.encerraEm,
            votacaoCraqueEncerrada: next.encerrada,
            craqueVencedorId: next.encerrada
              ? vencedorSugeridoId || sumula.craqueVencedorId
              : undefined,
          });
        }}
      />
    </div>
  );
}
