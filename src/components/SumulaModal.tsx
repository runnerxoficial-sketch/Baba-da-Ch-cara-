import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  History,
  LogIn,
  Pause,
  Play,
  RotateCcw,
  Save,
  Share2,
  ShieldAlert,
  Square,
  Star,
  Trash2,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import {
  AcaoHistoricoSumula,
  Associado,
  Campeonato,
  Jogo,
  JogoEvento,
  NivelAcesso,
  PenaltiCobranca,
  PeriodoEvento,
  SumulaHistoricoEntry,
  SumulaJogo,
  TimeCampeonato,
  TipoEventoJogo,
  VotoCraque,
} from '../types/club';
import { calcularPlacarPorEventos, gerarImagemSumulaPNG } from '../utils/tournamentEngine';
import { buildTextoSumulaWhatsApp } from '../utils/whatsappShare';
import { CraqueVotacaoModal } from './CraqueVotacaoModal';
import { getStatusPrazoVotacao } from './VotacaoPrazoControls';

interface SumulaModalProps {
  open: boolean;
  onClose: () => void;
  nivelAcesso: NivelAcesso;
  operadorNome: string;
  operadorId?: string;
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
  onGravarESair: (sumula: SumulaJogo) => void;
  onDesfazerInicio: (jogoId: string, sumulaResetada: SumulaJogo) => void;
  onCancelarPartidaZero: (jogoId: string, sumulaZerada: SumulaJogo) => void;
  onAdiarJogo: (
    jogoId: string,
    motivo: string,
    novaData: string,
    sumulaAtualizada: SumulaJogo
  ) => void;
  onRestoreBaseline: (
    jogoId: string,
    sumulaSnapshot: SumulaJogo,
    eventosSnapshot: JogoEvento[],
    jogoStatusSnapshot: Jogo['status']
  ) => void;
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
  onRegistrarVotoCraque: (
    jogoId: string,
    eleitorId: string,
    candidatoId: string
  ) => Promise<{ ok: boolean; error?: string }> | void;
  onSelectAssociado?: (associado: Associado) => void;
  onOpenLogin?: () => void;
  syncStatus?: {
    status: 'idle' | 'saving' | 'saved' | 'error';
    timeLabel?: string;
    errorMessage?: string;
  };
  onRetrySync?: () => Promise<unknown> | void;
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
  operadorNome,
  operadorId,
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
  onGravarESair,
  onDesfazerInicio,
  onCancelarPartidaZero,
  onAdiarJogo,
  onRestoreBaseline,
  onAddEvento,
  onDeleteEvento,
  onUndoLastEvento,
  onEncerrarSumula,
  onReabrirSumula,
  onRegistrarVotoCraque,
  onSelectAssociado,
  onOpenLogin,
  syncStatus,
  onRetrySync,
}: SumulaModalProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeSheet, setActiveSheet] = useState<
    'none' | 'evento' | 'escalacao' | 'encerrar' | 'cancelar' | 'confirmar_saida'
  >('none');
  const [cancelStep, setCancelStep] = useState<'choose' | 'confirm_zero' | 'postpone_form'>(
    'choose'
  );
  const [adiamentoMotivo, setAdiamentoMotivo] = useState(jogo.motivoAdiamento || '');
  const [adiamentoNovaData, setAdiamentoNovaData] = useState(jogo.novaDataAdiamento || '');

  const [eventoTipoPicker, setEventoTipoPicker] = useState<TipoEventoJogo>('gol');
  const [penaltiMode, setPenaltiMode] = useState<'penalti_marcado' | 'penalti_perdido'>(
    'penalti_marcado'
  );
  const [selectedTeamId, setSelectedTeamId] = useState<string>(mandante.id);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [assistenciaId, setAssistenciaId] = useState<string>('');
  const [jogadorSaiId, setJogadorSaiId] = useState<string>('');
  const [minutoCustom, setMinutoCustom] = useState<string>('1');
  const [alertaRegra, setAlertaRegra] = useState<string>('');
  const [planBSearch, setPlanBSearch] = useState<string>('');
  const [craqueOpen, setCraqueOpen] = useState(false);
  const [shareMsg, setShareMsg] = useState<string>('');

  // Campos locais editáveis da súmula e snapshot inicial para "Sair sem gravar"
  const [arbitroDraft, setArbitroDraft] = useState(sumula.arbitro);
  const [localDraft, setLocalDraft] = useState(sumula.local);
  const [duracaoDraft, setDuracaoDraft] = useState(sumula.duracaoTempoMin);
  const [obsDraft, setObsDraft] = useState(sumula.observacoesArbitro);
  const [isDirty, setIsDirty] = useState(false);

  const baselineRef = useRef<{
    jogoId: string;
    sumula: SumulaJogo;
    eventos: JogoEvento[];
    jogoStatus: Jogo['status'];
  } | null>(null);

  useEffect(() => {
    if (!open) {
      baselineRef.current = null;
      return;
    }
    if (!baselineRef.current || baselineRef.current.jogoId !== jogo.id) {
      baselineRef.current = {
        jogoId: jogo.id,
        sumula: {
          ...sumula,
          escalacaoMandanteIds: [...sumula.escalacaoMandanteIds],
          escalacaoVisitanteIds: [...sumula.escalacaoVisitanteIds],
          penaltis: sumula.penaltis ? [...sumula.penaltis] : undefined,
          historico: sumula.historico ? [...sumula.historico] : undefined,
        },
        eventos: [...eventosJogo],
        jogoStatus: jogo.status,
      };
      setArbitroDraft(sumula.arbitro);
      setLocalDraft(sumula.local);
      setDuracaoDraft(sumula.duracaoTempoMin);
      setObsDraft(sumula.observacoesArbitro);
      setAdiamentoMotivo(jogo.motivoAdiamento || '');
      setAdiamentoNovaData(jogo.novaDataAdiamento || '');
      setIsDirty(false);
      setActiveSheet('none');
      setCancelStep('choose');
    }
  }, [open, jogo.id]);

  // Sincroniza campos caso súmula seja zerada ou atualizada remotamente quando não suja
  useEffect(() => {
    if (!isDirty) {
      setArbitroDraft(sumula.arbitro);
      setLocalDraft(sumula.local);
      setDuracaoDraft(sumula.duracaoTempoMin);
      setObsDraft(sumula.observacoesArbitro);
    }
  }, [
    sumula.arbitro,
    sumula.local,
    sumula.duracaoTempoMin,
    sumula.observacoesArbitro,
    isDirty,
  ]);

  const isReadOnly = nivelAcesso !== 'direcao' || sumula.encerrada;
  const isRunning = sumula.cronometroIniciadoEm !== null && !sumula.encerrada;
  const undoStartRemainingSec = useMemo(() => {
    if (
      !sumula.ultimoInicioEm ||
      sumula.encerrada ||
      sumula.periodoAtual === 'nao_iniciado'
    ) {
      return 0;
    }
    const remainingMs = 120_000 - (nowMs - sumula.ultimoInicioEm);
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  }, [sumula.ultimoInicioEm, sumula.encerrada, sumula.periodoAtual, nowMs]);
  const isWithinUndoStartWindow = undoStartRemainingSec > 0;

  useEffect(() => {
    if (!open || (!isRunning && !isWithinUndoStartWindow)) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, isRunning, isWithinUndoStartWindow]);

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

  const placar = useMemo(() => {
    if (
      (jogo.status === 'finalizado' || sumula.encerrada) &&
      jogo.placarMandante !== null &&
      jogo.placarVisitante !== null
    ) {
      return { mandante: jogo.placarMandante, visitante: jogo.placarVisitante };
    }
    return calcularPlacarPorEventos(jogo, eventosJogo);
  }, [jogo, eventosJogo, sumula.encerrada]);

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

  const appendHistorico = (
    base: SumulaHistoricoEntry[] | undefined,
    acao: AcaoHistoricoSumula,
    descricao: string
  ): SumulaHistoricoEntry[] => {
    const entry: SumulaHistoricoEntry = {
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      acao,
      descricao,
      autorNome: operadorNome,
      autorId: operadorId,
      dataHora: new Date().toISOString(),
    };
    return [...(base ?? []), entry].slice(-60);
  };

  const buildDraftSumula = (overrides?: Partial<SumulaJogo>): SumulaJogo => ({
    ...sumula,
    arbitro: arbitroDraft,
    local: localDraft,
    duracaoTempoMin: duracaoDraft,
    observacoesArbitro: obsDraft,
    ...overrides,
  });

  const handleTimerStart = () => {
    if (isReadOnly) return;
    const now = Date.now();
    const isFirstStart = sumula.periodoAtual === 'nao_iniciado';
    setIsDirty(true);
    onSaveSumula(
      buildDraftSumula({
        periodoAtual: isFirstStart
          ? '1T'
          : sumula.periodoAtual === 'intervalo'
          ? '2T'
          : sumula.periodoAtual,
        cronometroIniciadoEm: now,
        parada: false,
        ultimoInicioEm: isFirstStart ? now : sumula.ultimoInicioEm ?? now,
        historico: appendHistorico(
          sumula.historico,
          isFirstStart ? 'iniciou' : 'retomou',
          isFirstStart
            ? 'Iniciou a partida (1º tempo)'
            : `Retomou o cronômetro (${formattedClock})`
        ),
      })
    );
  };

  const handleTimerPause = () => {
    if (isReadOnly || sumula.cronometroIniciadoEm === null) return;
    setIsDirty(true);
    onSaveSumula(
      buildDraftSumula({
        segundosAcumulados: elapsedSeconds,
        cronometroIniciadoEm: null,
        historico: appendHistorico(
          sumula.historico,
          'pausou',
          `Pausou o cronômetro em ${formattedClock}`
        ),
      })
    );
  };

  const handleTimerStop = () => {
    if (isReadOnly || sumula.periodoAtual === 'nao_iniciado') return;
    setIsDirty(true);
    onSaveSumula(
      buildDraftSumula({
        segundosAcumulados: elapsedSeconds,
        cronometroIniciadoEm: null,
        parada: true,
        historico: appendHistorico(
          sumula.historico,
          'parou',
          `Parou a partida em ${formattedClock} (súmula mantida editável)`
        ),
      })
    );
  };

  const handleTimerResume = () => {
    if (isReadOnly) return;
    const now = Date.now();
    setIsDirty(true);
    onSaveSumula(
      buildDraftSumula({
        periodoAtual:
          sumula.periodoAtual === 'intervalo'
            ? '2T'
            : sumula.periodoAtual === 'nao_iniciado'
            ? '1T'
            : sumula.periodoAtual,
        cronometroIniciadoEm: now,
        parada: false,
        historico: appendHistorico(
          sumula.historico,
          'retomou',
          `Retomou a partida a partir de ${formattedClock}`
        ),
      })
    );
  };

  const handleUndoStart = () => {
    if (isReadOnly || !isWithinUndoStartWindow) return;
    const resetSumula = buildDraftSumula({
      periodoAtual: 'nao_iniciado',
      cronometroIniciadoEm: null,
      segundosAcumulados: 0,
      parada: false,
      ultimoInicioEm: null,
      historico: appendHistorico(
        sumula.historico,
        'desfez_inicio',
        'Desfez o início da partida (eventos preservados)'
      ),
    });
    setIsDirty(false);
    onDesfazerInicio(jogo.id, resetSumula);
    if (baselineRef.current) {
      baselineRef.current.sumula = resetSumula;
      baselineRef.current.jogoStatus = 'agendado';
    }
  };

  const handleSetPeriodo = (periodo: SumulaJogo['periodoAtual']) => {
    if (isReadOnly) return;
    setIsDirty(true);
    if (periodo === 'intervalo') {
      onSaveSumula(
        buildDraftSumula({
          periodoAtual: 'intervalo',
          segundosAcumulados: elapsedSeconds,
          cronometroIniciadoEm: null,
          parada: false,
          historico: appendHistorico(
            sumula.historico,
            'intervalo',
            `Marcou Intervalo em ${formattedClock}`
          ),
        })
      );
    } else if (periodo === '2T') {
      const targetStartSecs = Math.max(elapsedSeconds, duracaoDraft * 60);
      onSaveSumula(
        buildDraftSumula({
          periodoAtual: '2T',
          segundosAcumulados: targetStartSecs,
          cronometroIniciadoEm: Date.now(),
          parada: false,
          historico: appendHistorico(
            sumula.historico,
            'segundo_tempo',
            'Iniciou o 2º tempo'
          ),
        })
      );
    } else if (periodo === '1T') {
      const now = Date.now();
      onSaveSumula(
        buildDraftSumula({
          periodoAtual: '1T',
          cronometroIniciadoEm: now,
          parada: false,
          ultimoInicioEm: sumula.ultimoInicioEm ?? now,
        })
      );
    }
  };

  const handleGravarESairClick = () => {
    const payload = buildDraftSumula({
      segundosAcumulados: elapsedSeconds,
      cronometroIniciadoEm: sumula.cronometroIniciadoEm,
      historico: appendHistorico(
        sumula.historico,
        'gravou',
        `Gravou e saiu (${placar.mandante} × ${placar.visitante} · ${formattedClock})`
      ),
    });
    setIsDirty(false);
    onGravarESair(payload);
  };

  const handleAttemptTopClose = () => {
    if (nivelAcesso === 'direcao' && !sumula.encerrada && isDirty) {
      setActiveSheet('confirmar_saida');
      return;
    }
    onClose();
  };

  const matchStatusInfo = (() => {
    if (jogo.status === 'cancelado') {
      return {
        label: 'Cancelada',
        badgeClass: 'bg-red-500/20 border border-red-500/50 text-red-300',
        dot: false,
      };
    }
    if (jogo.status === 'adiado') {
      return {
        label: 'Adiada',
        badgeClass: 'bg-amber-500/20 border border-amber-400/50 text-amber-300',
        dot: false,
      };
    }
    if (sumula.encerrada || jogo.status === 'finalizado') {
      return {
        label: 'Finalizada',
        badgeClass: 'bg-[#A3E635]/20 border border-[#A3E635]/50 text-[#A3E635]',
        dot: false,
      };
    }
    if (sumula.periodoAtual === 'intervalo') {
      return {
        label: 'Intervalo',
        badgeClass: 'bg-sky-500/20 border border-sky-400/50 text-sky-300',
        dot: false,
      };
    }
    if (
      sumula.parada ||
      (!isRunning && (sumula.periodoAtual === '1T' || sumula.periodoAtual === '2T'))
    ) {
      return {
        label: 'Parada',
        badgeClass: 'bg-orange-500/20 border border-orange-400/50 text-orange-300',
        dot: false,
      };
    }
    if (sumula.periodoAtual === '1T' && isRunning) {
      return {
        label: '1º tempo',
        badgeClass: 'bg-red-500/20 border border-red-500/50 text-red-400',
        dot: true,
      };
    }
    if (sumula.periodoAtual === '2T' && isRunning) {
      return {
        label: '2º tempo',
        badgeClass: 'bg-red-500/20 border border-red-500/50 text-red-400',
        dot: true,
      };
    }
    return {
      label: 'Não iniciada',
      badgeClass: 'bg-slate-800 border border-slate-700 text-slate-300',
      dot: false,
    };
  })();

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

    setIsDirty(true);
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
    setIsDirty(true);
    const current = sumula.penaltis ?? [];
    const teamCount = current.filter((p) => p.timeId === timeId).length;
    const next: PenaltiCobranca = {
      id: `pen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timeId,
      ordem: teamCount + 1,
      convertido,
    };
    onSaveSumula(
      buildDraftSumula({
        penaltis: [...current, next],
      })
    );
  };

  const handleRemoverUltimoPenalti = (timeId: string) => {
    if (isReadOnly) return;
    setIsDirty(true);
    const current = sumula.penaltis ?? [];
    const idx = [...current].reverse().findIndex((p) => p.timeId === timeId);
    if (idx === -1) return;
    const realIdx = current.length - 1 - idx;
    onSaveSumula(
      buildDraftSumula({
        penaltis: current.filter((_, i) => i !== realIdx),
      })
    );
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

  const handleCopySumulaWhatsApp = async () => {
    const texto = buildTextoSumulaWhatsApp({
      campeonato,
      jogo,
      mandante,
      visitante,
      placarMandante: placar.mandante,
      placarVisitante: placar.visitante,
      eventos: eventosJogo,
      associados,
    });
    try {
      await navigator.clipboard.writeText(texto);
      setShareMsg('Resumo copiado para colar no WhatsApp!');
      setTimeout(() => setShareMsg(''), 3000);
    } catch {
      setShareMsg('Não foi possível copiar o resumo.');
      setTimeout(() => setShareMsg(''), 3000);
    }
  };

  const baseTeamPlayersForSheet = (
    selectedTeamId === mandante.id ? mandanteRoster : visitanteRoster
  )
    .slice()
    .sort((a, b) => (a.numeroCamisa ?? 99) - (b.numeroCamisa ?? 99));

  const isSelectedTeamRosterEmpty = baseTeamPlayersForSheet.length === 0;

  const fallbackActivePlayers = useMemo(() => {
    const q = planBSearch.trim().toLowerCase();
    return associados
      .filter((a) => a.status === 'ativo')
      .filter((a) => {
        if (!q) return true;
        return (
          a.nome.toLowerCase().includes(q) ||
          (a.apelido || '').toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) =>
        (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')
      );
  }, [associados, planBSearch]);

  const teamPlayersForSheet = isSelectedTeamRosterEmpty
    ? fallbackActivePlayers
    : baseTeamPlayersForSheet;

  const toggleLineupPlayer = (side: 'mandante' | 'visitante', playerId: string) => {
    if (isReadOnly) return;
    setIsDirty(true);
    if (side === 'mandante') {
      const has = sumula.escalacaoMandanteIds.includes(playerId);
      onSaveSumula(
        buildDraftSumula({
          escalacaoMandanteIds: has
            ? sumula.escalacaoMandanteIds.filter((id) => id !== playerId)
            : [...sumula.escalacaoMandanteIds, playerId],
        })
      );
    } else {
      const has = sumula.escalacaoVisitanteIds.includes(playerId);
      onSaveSumula(
        buildDraftSumula({
          escalacaoVisitanteIds: has
            ? sumula.escalacaoVisitanteIds.filter((id) => id !== playerId)
            : [...sumula.escalacaoVisitanteIds, playerId],
        })
      );
    }
  };

  const suspendedSelectedMandante = sumula.escalacaoMandanteIds.filter(
    (id) => suspensosIds.has(id) && !expelledIds.has(id)
  );
  const suspendedSelectedVisitante = sumula.escalacaoVisitanteIds.filter(
    (id) => suspensosIds.has(id) && !expelledIds.has(id)
  );

  return (
    <div
      className="fixed inset-0 h-[100dvh] z-50 bg-[#071716] text-slate-100 flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
    >
      {/* Barra superior fixa: Status, Placar ao vivo e Cronômetro */}
      <header className="shrink-0 bg-[#0C2422] border-b border-emerald-900/70 px-3 sm:px-6 pt-3 pb-3 shadow-lg">
        <div className="max-w-4xl mx-auto space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider shrink-0 ${matchStatusInfo.badgeClass}`}
              >
                {matchStatusInfo.dot && (
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                )}
                <span>{matchStatusInfo.label}</span>
              </span>
              <span className="text-xs text-slate-400 truncate">
                {jogo.fase === 'final' ? 'GRANDE FINAL' : `Jogo ${String(jogo.numeroJogo ?? '').padStart(2, '0')} · ${jogo.rodada}ª Rodada`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleShareSumula}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Compartilhar Card</span>
                <span className="sm:hidden">Card</span>
              </button>
              <button
                type="button"
                onClick={handleCopySumulaWhatsApp}
                title="Copiar resumo para WhatsApp"
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 border border-emerald-800/70 text-[#A3E635] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={handleAttemptTopClose}
                aria-label="Fechar súmula"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {syncStatus && syncStatus.status !== 'idle' && (
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                syncStatus.status === 'saving'
                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
                  : syncStatus.status === 'saved'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-600/25 border-red-500/60 text-red-200'
              }`}
            >
              <span className="truncate">
                {syncStatus.status === 'saving'
                  ? 'Salvando…'
                  : syncStatus.status === 'saved'
                  ? `✅ Salvo às ${syncStatus.timeLabel || '--:--'}`
                  : `❌ Falhou: ${syncStatus.errorMessage || 'erro ao publicar no servidor'}`}
              </span>
              {syncStatus.status === 'error' && onRetrySync && (
                <button
                  type="button"
                  onClick={() => void onRetrySync()}
                  className="px-2.5 py-1 rounded-lg bg-white text-red-700 text-[11px] font-extrabold shrink-0 cursor-pointer"
                >
                  Tentar de novo
                </button>
              )}
            </div>
          )}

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
            </div>
          </div>

          {/* Controles do Cronômetro (apenas Direção) */}
          {nivelAcesso === 'direcao' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!sumula.encerrada ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {sumula.periodoAtual === 'nao_iniciado' ? (
                    <button
                      type="button"
                      onClick={handleTimerStart}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Iniciar</span>
                    </button>
                  ) : isRunning ? (
                    <>
                      <button
                        type="button"
                        onClick={handleTimerPause}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pausar</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleTimerStop}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-orange-500/20 border border-orange-400/60 hover:bg-orange-500/30 text-orange-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Parar</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleTimerResume}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Retomar</span>
                    </button>
                  )}

                  {isWithinUndoStartWindow && (
                    <button
                      type="button"
                      onClick={handleUndoStart}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/50 hover:bg-sky-500/30 text-sky-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Desfazer início ({undoStartRemainingSec}s)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSetPeriodo('intervalo')}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Intervalo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetPeriodo('2T')}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    2º Tempo
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onReabrirSumula(jogo.id);
                    if (baselineRef.current) {
                      baselineRef.current = {
                        ...baselineRef.current,
                        jogoStatus: 'em_andamento',
                        sumula: {
                          ...baselineRef.current.sumula,
                          encerrada: false,
                          parada: true,
                          cronometroIniciadoEm: null,
                          periodoAtual:
                            baselineRef.current.sumula.periodoAtual === 'encerrado'
                              ? '2T'
                              : baselineRef.current.sumula.periodoAtual,
                        },
                      };
                    }
                    setIsDirty(false);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reabrir súmula</span>
                </button>
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSheet('escalacao')}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#A3E635]" />
                  <span>Escalações</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Conteúdo Principal da Súmula */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-5">
        <div className="max-w-4xl mx-auto space-y-5 pb-6">
          {isReadOnly && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-[#0C2422] border border-emerald-900/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#A3E635] shrink-0" />
                <span>
                  <strong>Modo visualização ao vivo</strong> · Alterações e lances são exclusivos da Direção / Súmula.
                </span>
              </div>
              {onOpenLogin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLogin();
                  }}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#112E2B] hover:bg-emerald-900/60 border border-emerald-700/60 text-[11px] font-bold text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogIn className="w-3 h-3" />
                  <span>Entrar (Direção / Súmula)</span>
                </button>
              )}
            </div>
          )}

          {jogo.status === 'adiado' && (jogo.motivoAdiamento || jogo.novaDataAdiamento) && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/50 flex items-start gap-3">
              <CalendarClock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-100 space-y-0.5">
                <p className="font-bold">Partida Adiada</p>
                {jogo.motivoAdiamento && <p>Motivo: {jogo.motivoAdiamento}</p>}
                {jogo.novaDataAdiamento && <p>Nova data prevista: {jogo.novaDataAdiamento}</p>}
              </div>
            </div>
          )}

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
                    onClick={() => {
                      setIsDirty(true);
                      onUndoLastEvento(jogo.id);
                    }}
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
                          onClick={() => {
                            setIsDirty(true);
                            onDeleteEvento(ev.id);
                          }}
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
                  value={arbitroDraft}
                  onFocus={(e) =>
                    e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                  }
                  onChange={(e) => {
                    setArbitroDraft(e.target.value);
                    setIsDirty(true);
                  }}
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
                  value={localDraft}
                  onFocus={(e) =>
                    e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                  }
                  onChange={(e) => {
                    setLocalDraft(e.target.value);
                    setIsDirty(true);
                  }}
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
                  value={duracaoDraft}
                  onFocus={(e) =>
                    e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                  }
                  onChange={(e) => {
                    setDuracaoDraft(Math.max(5, Number(e.target.value) || 20));
                    setIsDirty(true);
                  }}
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
                value={obsDraft}
                onFocus={(e) =>
                  e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                }
                onChange={(e) => {
                  setObsDraft(e.target.value);
                  setIsDirty(true);
                }}
                placeholder="Anote ocorrências disciplinares, lesões ou observações gerais..."
                className="w-full px-3 py-2 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white disabled:opacity-70"
              />
            </div>
          </section>

          {/* Histórico de Ações da Súmula (Visível apenas para a Direção) */}
          {nivelAcesso === 'direcao' && (
            <section className="bg-[#0C2422] border border-emerald-900/60 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#A3E635]" />
                  <span>Histórico de Ações da Súmula (Direção)</span>
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {(sumula.historico ?? []).length} registro(s)
                </span>
              </div>
              {!sumula.historico || sumula.historico.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Nenhuma ação registrada ainda. Inícios, paradas, gravações, cancelamentos e finalizações ficam gravados aqui.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {[...sumula.historico].reverse().map((h) => (
                    <div
                      key={h.id}
                      className="px-3 py-2 rounded-xl bg-[#071716]/80 border border-emerald-900/40 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-100 truncate">{h.descricao}</p>
                        <p className="text-[10px] text-slate-400">Por: {h.autorNome}</p>
                      </div>
                      <span className="text-[10px] font-mono text-[#A3E635] shrink-0">
                        {new Date(h.dataHora).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Barra de Ações Fixa no Rodapé da Súmula (Só Direção, com súmula aberta) */}
      {nivelAcesso === 'direcao' && !sumula.encerrada && (
        <footer className="shrink-0 bg-[#0C2422] border-t border-emerald-900/80 px-3 sm:px-6 py-2.5 shadow-[0_-8px_24px_rgba(0,0,0,0.35)]">
          <div className="max-w-4xl mx-auto grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setCancelStep('choose');
                setActiveSheet('cancelar');
              }}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/60 text-red-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4 shrink-0" />
              <span>Cancelar partida</span>
            </button>

            <button
              type="button"
              onClick={handleGravarESairClick}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-[#112E2B] hover:bg-emerald-900/70 border border-emerald-700/70 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4 text-[#A3E635] shrink-0" />
              <span>Gravar e sair</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet('encerrar')}
              className="col-span-2 sm:col-span-1 min-h-[48px] px-3 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Finalizar partida</span>
            </button>
          </div>
        </footer>
      )}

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
              {isSelectedTeamRosterEmpty && (
                <div className="mb-2.5 p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/45 text-[11px] text-amber-200 space-y-2">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Elenco do time não encontrado — Plano B ativo com todos os associados ativos (sem alterar vínculos).
                    </span>
                  </p>
                  <input
                    type="search"
                    value={planBSearch}
                    onChange={(e) => setPlanBSearch(e.target.value)}
                    placeholder="Buscar atleta pelo nome ou apelido..."
                    className="w-full min-h-[36px] px-3 rounded-lg bg-[#071716] border border-amber-400/40 text-xs text-white placeholder:text-slate-400"
                  />
                </div>
              )}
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

            {eventoTipoPicker === 'vermelho' && (
              <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200">
                Cartão vermelho registra automaticamente uma ocorrência em <strong>Clube → Disciplina Anual</strong> para julgamento e eventual multa pela Comissão Disciplinar.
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

      {/* Modal de Confirmação: Finalizar Partida (Encerrar Súmula) */}
      {activeSheet === 'encerrar' && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#0C2422] border border-emerald-800/70 rounded-2xl w-full max-w-md p-5 space-y-4">
            <h4 className="font-display text-lg font-bold text-white">
              Finalizar Partida e Encerrar Súmula?
            </h4>
            <div className="p-3.5 rounded-xl bg-[#071716] border border-emerald-900/60 text-center space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Placar Final Calculado pelos Eventos
              </p>
              <p className="font-display text-xl font-extrabold text-[#A3E635]">
                {mandante.nomeTime} {placar.mandante} × {placar.visitante} {visitante.nomeTime}
              </p>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ao confirmar, o placar será gravado na tabela, marcando o jogo como finalizado e atualizando automaticamente a classificação, artilharia e cartões. Em seguida, a votação de Craque do Jogo será aberta!
            </p>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                className="flex-1 min-h-[48px] rounded-xl bg-[#112E2B] text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalSumula = buildDraftSumula({
                    periodoAtual: 'encerrado',
                    segundosAcumulados: elapsedSeconds,
                    cronometroIniciadoEm: null,
                    parada: false,
                    encerrada: true,
                    historico: appendHistorico(
                      sumula.historico,
                      'finalizou',
                      `Finalizou partida (${mandante.nomeTime} ${placar.mandante} × ${placar.visitante} ${visitante.nomeTime})`
                    ),
                  });
                  setIsDirty(false);
                  onEncerrarSumula(jogo.id, placar.mandante, placar.visitante, finalSumula);
                  setActiveSheet('none');
                  setCraqueOpen(true);
                }}
                className="flex-1 min-h-[48px] rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                Confirmar e Finalizar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Gravar antes de sair? (quando clica no X com alterações não gravadas) */}
      {activeSheet === 'confirmar_saida' && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#0C2422] border border-emerald-800/70 rounded-2xl w-full max-w-md p-5 space-y-4">
            <h4 className="font-display text-lg font-bold text-white">
              Gravar antes de sair?
            </h4>
            <p className="text-xs text-slate-300 leading-relaxed">
              Existem alterações abertas nesta súmula. Deseja gravar os dados antes de fechar ou sair sem gravar?
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setActiveSheet('none');
                  handleGravarESairClick();
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold cursor-pointer"
              >
                Gravar
              </button>
              <button
                type="button"
                onClick={() => {
                  const base = baselineRef.current;
                  setIsDirty(false);
                  setActiveSheet('none');
                  if (base) {
                    onRestoreBaseline(jogo.id, base.sumula, base.eventos, base.jogoStatus);
                  } else {
                    onClose();
                  }
                }}
                className="w-full min-h-[48px] rounded-xl bg-red-600/20 hover:bg-red-600/30 border border-red-500/50 text-red-200 text-xs font-bold cursor-pointer"
              >
                Sair sem gravar
              </button>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                className="w-full min-h-[48px] rounded-xl bg-[#112E2B] text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Continuar editando
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal em Duas Etapas: Cancelar Partida */}
      {activeSheet === 'cancelar' && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#0C2422] border border-emerald-800/70 rounded-t-3xl sm:rounded-2xl w-full max-w-md p-5 space-y-4 max-h-[88dvh] overflow-y-auto">
            {cancelStep === 'choose' && (
              <>
                <div>
                  <h4 className="font-display text-lg font-bold text-white">
                    Cancelar partida — o que fazer?
                  </h4>
                  <p className="text-xs text-slate-300 mt-1">
                    Cancelar nunca altera a classificação nem a artilharia. Escolha como proceder:
                  </p>
                </div>

                <div className="space-y-2.5">
                  {!sumula.encerrada ? (
                    <button
                      type="button"
                      onClick={() => setCancelStep('confirm_zero')}
                      className="w-full min-h-[56px] p-3.5 rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/50 text-left space-y-1 cursor-pointer"
                    >
                      <p className="text-xs font-extrabold text-red-200">
                        a) Zerar a súmula e voltar ao agendado
                      </p>
                      <p className="text-[11px] text-slate-300">
                        Apaga eventos (gols, cartões, substituições), zera cronômetro e período, mantém árbitro e escalação e devolve o jogo para agendado.
                      </p>
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-700 text-xs text-slate-300">
                      Este jogo já foi finalizado. Para zerar a súmula, toque primeiro em &quot;Reabrir súmula&quot;.
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setCancelStep('postpone_form')}
                    className="w-full min-h-[56px] p-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-left space-y-1 cursor-pointer"
                  >
                    <p className="text-xs font-extrabold text-amber-200">
                      b) Adiar o jogo
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Mantém os dados já lançados, muda o status para adiado e registra o motivo e nova data opcional.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSheet('none')}
                    className="w-full min-h-[48px] rounded-xl bg-[#112E2B] hover:bg-emerald-900/60 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    c) Voltar
                  </button>
                </div>
              </>
            )}

            {cancelStep === 'confirm_zero' && (
              <>
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-display text-lg font-bold text-white">
                      Confirmar cancelamento e zerar súmula?
                    </h4>
                    <p className="text-xs font-bold text-red-300 mt-1">
                      {eventosJogo.length} eventos serão apagados
                    </p>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Todos os gols, cartões e substituições lançados nesta partida serão removidos e o cronômetro voltará para 00:00 (Não iniciada), mantendo árbitro e escalação.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setCancelStep('choose')}
                    className="flex-1 min-h-[48px] rounded-xl bg-[#112E2B] text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const zerada = buildDraftSumula({
                        periodoAtual: 'nao_iniciado',
                        cronometroIniciadoEm: null,
                        segundosAcumulados: 0,
                        parada: false,
                        ultimoInicioEm: null,
                        encerrada: false,
                        votacaoCraqueEncerrada: false,
                        craqueVencedorId: undefined,
                        penaltis: [],
                        motivoAdiamento: undefined,
                        novaDataAdiamento: undefined,
                        historico: appendHistorico(
                          sumula.historico,
                          'cancelou_zerou',
                          `Cancelou partida e zerou súmula (${eventosJogo.length} evento(s) apagado(s))`
                        ),
                      });
                      setIsDirty(false);
                      setActiveSheet('none');
                      onCancelarPartidaZero(jogo.id, zerada);
                    }}
                    className="flex-1 min-h-[48px] rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Confirmar cancelamento
                  </button>
                </div>
              </>
            )}

            {cancelStep === 'postpone_form' && (
              <>
                <div>
                  <h4 className="font-display text-lg font-bold text-white">
                    Adiar o jogo
                  </h4>
                  <p className="text-xs text-slate-300 mt-1">
                    Os dados lançados serão preservados e o status passará para Adiada (sem contar na classificação/artilharia).
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Motivo do adiamento
                    </label>
                    <input
                      type="text"
                      value={adiamentoMotivo}
                      onFocus={(e) =>
                        e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                      }
                      onChange={(e) => setAdiamentoMotivo(e.target.value)}
                      placeholder="Ex.: Chuva forte / Campo sem condições"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Nova data (opcional)
                    </label>
                    <input
                      type="text"
                      value={adiamentoNovaData}
                      onFocus={(e) =>
                        e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                      }
                      onChange={(e) => setAdiamentoNovaData(e.target.value)}
                      placeholder="Ex.: Sáb · 20/06 · 08:30"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#071716] border border-emerald-900/60 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setCancelStep('choose')}
                    className="flex-1 min-h-[48px] rounded-xl bg-[#112E2B] text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const adiadaSumula = buildDraftSumula({
                        segundosAcumulados: elapsedSeconds,
                        cronometroIniciadoEm: null,
                        parada: false,
                        encerrada: false,
                        motivoAdiamento: adiamentoMotivo.trim() || undefined,
                        novaDataAdiamento: adiamentoNovaData.trim() || undefined,
                        historico: appendHistorico(
                          sumula.historico,
                          'adiou',
                          `Adiou o jogo${
                            adiamentoMotivo.trim() ? ` (${adiamentoMotivo.trim()})` : ''
                          }${
                            adiamentoNovaData.trim() ? ` · Nova data: ${adiamentoNovaData.trim()}` : ''
                          }`
                        ),
                      });
                      setIsDirty(false);
                      setActiveSheet('none');
                      onAdiarJogo(
                        jogo.id,
                        adiamentoMotivo,
                        adiamentoNovaData,
                        adiadaSumula
                      );
                    }}
                    className="flex-1 min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    Confirmar adiamento
                  </button>
                </div>
              </>
            )}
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
