import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Dices,
  Download,
  Lock,
  RotateCcw,
  Share2,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  ClassificacaoImportadaItem,
  GolRegistro,
  Jogo,
  JogoEvento,
  SumulaJogo,
  TimeCampeonato,
  VotoCraque,
} from '../types/club';
import {
  formatDataBrShort,
  resolverClassificacaoImportadaEfetiva,
  VAGAS_CLASSIFICACAO,
} from '../utils/tournamentEngine';
import {
  buildSimulacaoSnapshot,
  calcularAvaliacaoModelo,
  calcularCenarioExtremoTime,
  calcularEvolucaoPorRodada,
  calcularJogosDecisivosParaTime,
  formatarAproveitamento,
  gerarTextoResumoSimulacao,
  getJogosPendentesSimulacao,
  JogoDecisivoImpacto,
  MonteCarloResultado,
  runMonteCarloSimulacaoAsync,
  SimulacaoEstadoMapa,
  sortearJogosRestantesSimulados,
  validarClassificacaoImportadaSimulacao,
} from '../utils/simuladorEngine';
import { TeamEscudo } from './TeamEscudo';

interface SimuladorCampeonatoProps {
  campeonatoRotulo: string;
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  votosCraque?: VotoCraque[];
  golsLegacy?: GolRegistro[];
  vagasClassificacao?: number;
}

function clampPlacar(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(20, Math.trunc(num)));
}

export function SimuladorCampeonato({
  campeonatoRotulo,
  times,
  jogos,
  eventos,
  sumulas,
  classificacaoImportada,
  votosCraque,
  golsLegacy,
  vagasClassificacao,
}: SimuladorCampeonatoProps) {
  const [simulados, setSimulados] = useState<SimulacaoEstadoMapa>({});
  const [considerarMando, setConsiderarMando] = useState(false);
  const [incluirEmAndamento, setIncluirEmAndamento] = useState(true);
  const [ignorarBaseImportada, setIgnorarBaseImportada] = useState(false);
  const [monteCarlo, setMonteCarlo] = useState<MonteCarloResultado | null>(null);
  const [timeFocoId, setTimeFocoId] = useState<string>(() => times[0]?.id || '');
  const [sliderPontos, setSliderPontos] = useState<number>(12);
  const [jogosDecisivos, setJogosDecisivos] = useState<JogoDecisivoImpacto[] | null>(null);
  const [calculandoDecisivos, setCalculandoDecisivos] = useState(false);
  const [copiadoResumo, setCopiadoResumo] = useState(false);
  const [gerandoPng, setGerandoPng] = useState(false);
  const [mostrarComparativo, setMostrarComparativo] = useState(false);
  const [mostrarMetodologia, setMostrarMetodologia] = useState(false);

  // Tabela manual/importada antiga é ignorada quando já há jogo
  // classificatório finalizado com placar (vale o cálculo dos jogos).
  const vagas = useMemo(() => {
    const raw = Math.trunc(Number(vagasClassificacao ?? VAGAS_CLASSIFICACAO));
    const maxVagas = Math.max(1, times.length - 1);
    if (!Number.isFinite(raw) || raw < 1) return Math.min(VAGAS_CLASSIFICACAO, maxVagas);
    return Math.min(raw, maxVagas);
  }, [vagasClassificacao, times.length]);

  const effectiveClassificacaoImportada = ignorarBaseImportada
    ? null
    : resolverClassificacaoImportadaEfetiva(jogos, classificacaoImportada);

  const jogosPendentesOficiais = useMemo(
    () =>
      getJogosPendentesSimulacao(jogos, eventos, sumulas, {
        times,
        votosCraque,
        golsLegacy,
        classificacaoImportada: effectiveClassificacaoImportada,
      }),
    [jogos, eventos, sumulas, times, votosCraque, golsLegacy, effectiveClassificacaoImportada]
  );

  const validacaoImportada = useMemo(
    () =>
      validarClassificacaoImportadaSimulacao({
        times,
        classificacaoImportada: effectiveClassificacaoImportada,
        jogosPendentes: jogosPendentesOficiais,
      }),
    [times, effectiveClassificacaoImportada, jogosPendentesOficiais]
  );

  const snapshot = useMemo(
    () =>
      buildSimulacaoSnapshot({
        times,
        jogos,
        eventos,
        sumulas,
        classificacaoImportada: effectiveClassificacaoImportada,
        simulados,
        incluirEmAndamento,
        considerarMando,
        vagasClassificacao: vagas,
        votosCraque,
        golsLegacy,
      }),
    [
      times,
      jogos,
      eventos,
      sumulas,
      effectiveClassificacaoImportada,
      simulados,
      incluirEmAndamento,
      considerarMando,
      vagas,
      votosCraque,
      golsLegacy,
    ]
  );

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);

  const evolucaoRodadas = useMemo(
    () =>
      calcularEvolucaoPorRodada({
        times,
        jogos,
        eventos,
        sumulas,
        considerarMando,
        vagasClassificacao: vagas,
        iteracoesPorEtapa: 1200,
      }),
    [times, jogos, eventos, sumulas, considerarMando, vagas]
  );

  const avaliacaoModelo = useMemo(
    () =>
      calcularAvaliacaoModelo({
        times,
        jogos,
        eventos,
        sumulas,
        considerarMando,
        vagasClassificacao: vagas,
      }),
    [times, jogos, eventos, sumulas, considerarMando, vagas]
  );

  const pendingGroupedBySaturday = useMemo(() => {
    const map = new Map<number, Jogo[]>();
    for (const j of snapshot.jogosRestantes) {
      const r = Math.trunc(Number(j.rodada) || 1);
      const list = map.get(r) || [];
      list.push(j);
      map.set(r, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([rodada, list]) => {
        const firstIso = list.find((g) => g.dataIso)?.dataIso;
        const firstRotulo = list.find((g) => g.rotuloData)?.rotuloData;
        const dataBr = formatDataBrShort(firstIso, firstRotulo);
        const titulo =
          rodada >= 1 && rodada <= 3
            ? `${rodada}º Sábado${dataBr ? ` · ${dataBr}` : ''}`
            : `${rodada}ª Rodada${dataBr ? ` · ${dataBr}` : ''}`;
        return { rodada, titulo, jogos: list };
      });
  }, [snapshot.jogosRestantes]);

  // Mantém time foco válido
  const effectiveTimeFocoId = useMemo(() => {
    if (times.some((t) => t.id === timeFocoId)) return timeFocoId;
    return snapshot.linhasSimuladas[0]?.time.id || times[0]?.id || '';
  }, [times, timeFocoId, snapshot.linhasSimuladas]);

  // Dispara Monte Carlo assíncrono em lotes sempre que o cenário muda
  useEffect(() => {
    const cancel = runMonteCarloSimulacaoAsync({
      times,
      jogos,
      eventos,
      sumulas,
      classificacaoImportada: effectiveClassificacaoImportada,
      simulados,
      considerarMando,
      incluirEmAndamento,
      vagasClassificacao: vagas,
      votosCraque,
      golsLegacy,
      onProgress: (res) => {
        setMonteCarlo(res);
      },
    });
    setJogosDecisivos(null);
    return cancel;
  }, [
    times,
    jogos,
    eventos,
    sumulas,
    effectiveClassificacaoImportada,
    simulados,
    considerarMando,
    incluirEmAndamento,
    vagas,
    votosCraque,
    golsLegacy,
  ]);

  // Atualiza valor inicial do slider para o intervalo plausível do time foco
  const linhaFoco = useMemo(
    () => snapshot.linhasSimuladas.find((l) => l.time.id === effectiveTimeFocoId) || null,
    [snapshot.linhasSimuladas, effectiveTimeFocoId]
  );

  useEffect(() => {
    if (linhaFoco) {
      setSliderPontos(
        Math.min(
          linhaFoco.pontosMaxPossiveis,
          Math.max(
            linhaFoco.pontos,
            Math.round((linhaFoco.pontos + linhaFoco.pontosMaxPossiveis) / 2)
          )
        )
      );
    }
  }, [effectiveTimeFocoId, linhaFoco]);

  const cenarioExtremoFoco = useMemo(() => {
    if (!effectiveTimeFocoId) return null;
    return calcularCenarioExtremoTime({
      timeId: effectiveTimeFocoId,
      times,
      jogos,
      eventos,
      sumulas,
      classificacaoImportada: effectiveClassificacaoImportada,
      simulados,
      notaCorte90: monteCarlo?.notaCorte.pct90,
      incluirEmAndamento,
      vagasClassificacao: vagas,
      votosCraque,
      golsLegacy,
    });
  }, [
    effectiveTimeFocoId,
    times,
    jogos,
    eventos,
    sumulas,
    effectiveClassificacaoImportada,
    simulados,
    monteCarlo?.notaCorte.pct90,
    incluirEmAndamento,
    vagas,
    votosCraque,
    golsLegacy,
  ]);

  const handleSetPlacarJogo = (
    jogoId: string,
    gM: number | null,
    gV: number | null,
    travado = true
  ) => {
    setSimulados((prev) => {
      if (gM === null && gV === null) {
        const next = { ...prev };
        delete next[jogoId];
        return next;
      }
      return {
        ...prev,
        [jogoId]: {
          placarMandante: gM,
          placarVisitante: gV,
          travado,
        },
      };
    });
  };

  const handleQuickOutcome = (jogoId: string, outcome: 'M' | 'E' | 'V') => {
    if (outcome === 'M') handleSetPlacarJogo(jogoId, 2, 0, true);
    else if (outcome === 'E') handleSetPlacarJogo(jogoId, 1, 1, true);
    else handleSetPlacarJogo(jogoId, 0, 2, true);
  };

  const handleResetAll = () => {
    setSimulados({});
    setJogosDecisivos(null);
  };

  const handleSortearRestantes = () => {
    setSimulados((prev) =>
      sortearJogosRestantesSimulados({
        snapshot,
        simuladosAtuais: prev,
        considerarMando,
      })
    );
  };

  const resumoTexto = useMemo(
    () =>
      gerarTextoResumoSimulacao({
        campeonatoRotulo,
        linhasSimuladas: snapshot.linhasSimuladas,
        monteCarlo,
        times,
        projecaoAnaliticaPorTime: snapshot.projecaoAnaliticaPorTime,
      }),
    [campeonatoRotulo, snapshot.linhasSimuladas, snapshot.projecaoAnaliticaPorTime, monteCarlo, times]
  );

  const whatsappShareUrl = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(resumoTexto)}`,
    [resumoTexto]
  );

  const handleCopyResumo = async () => {
    try {
      await navigator.clipboard.writeText(resumoTexto);
      setCopiadoResumo(true);
      window.setTimeout(() => setCopiadoResumo(false), 2600);
    } catch {
      // ignore
    }
  };

  const handleDownloadPngCard = () => {
    setGerandoPng(true);
    try {
      const width = 1080;
      const rowH = 62;
      const headerH = 190;
      const footerH = 140;
      const height = headerH + snapshot.linhasSimuladas.length * rowH + footerH;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#071716';
      ctx.fillRect(0, 0, width, height);

      // Faixa superior de aviso SIMULAÇÃO
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(0, 0, width, 54);
      ctx.fillStyle = '#071716';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('SIMULAÇÃO — NÃO ALTERA A CLASSIFICAÇÃO OFICIAL', 40, 36);

      // Título
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(`Baba da Chácara · ${campeonatoRotulo}`, 40, 108);
      ctx.fillStyle = '#A3E635';
      ctx.font = '18px monospace';
      const ts = new Date().toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      ctx.fillText(
        `Gerado em ${ts} · ${monteCarlo ? `${monteCarlo.iteracoes.toLocaleString('pt-BR')} simulações` : 'Calculando'} · Top ${vagas} na Final`,
        40,
        142
      );

      // Cabeçalho da tabela (ordem exata PTS | J | V | E | D | GP | GC | SG | % | % Final)
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 16px monospace';
      const cols = [
        { label: '#', x: 40 },
        { label: 'TIME', x: 84 },
        { label: 'PTS', x: 400 },
        { label: 'J', x: 460 },
        { label: 'V', x: 505 },
        { label: 'E', x: 550 },
        { label: 'D', x: 595 },
        { label: 'GP', x: 640 },
        { label: 'GC', x: 695 },
        { label: 'SG', x: 750 },
        { label: '%', x: 820 },
        { label: '% FINAL', x: 920 },
      ];
      for (const c of cols) ctx.fillText(c.label, c.x, 178);

      snapshot.linhasSimuladas.forEach((row, idx) => {
        const y = headerH + idx * rowH;
        ctx.fillStyle = idx < vagas ? 'rgba(163, 230, 53, 0.12)' : 'rgba(255,255,255,0.03)';
        ctx.fillRect(30, y + 6, width - 60, rowH - 8);

        ctx.fillStyle = idx < vagas ? '#A3E635' : '#E2E8F0';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(String(idx + 1), 40, y + 42);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(row.time.nomeTime.slice(0, 22), 84, y + 42);

        ctx.font = 'bold 18px monospace';
        ctx.fillStyle = '#A3E635';
        ctx.fillText(String(row.pontos), 400, y + 42);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(String(row.jogos), 460, y + 42);
        ctx.fillText(String(row.vitorias), 505, y + 42);
        ctx.fillText(String(row.empates), 550, y + 42);
        ctx.fillText(String(row.derrotas), 595, y + 42);
        ctx.fillText(String(row.golsPro), 640, y + 42);
        ctx.fillText(String(row.golsContra), 695, y + 42);
        ctx.fillText(row.saldoGols >= 0 ? `+${row.saldoGols}` : String(row.saldoGols), 750, y + 42);
        ctx.fillText(formatarAproveitamento(row.aproveitamento), 820, y + 42);

        const prob = monteCarlo?.porTime[row.time.id];
        ctx.fillStyle = prob?.matematicamenteGarantido
          ? '#A3E635'
          : prob?.matematicamenteEliminado
          ? '#F87171'
          : '#38BDF8';
        ctx.fillText(prob ? prob.displayClassificar : '—', 920, y + 42);
      });

      // Rodapé
      const fy = headerH + snapshot.linhasSimuladas.length * rowH + 40;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '16px monospace';
      if (monteCarlo?.duplasFinalistas.length) {
        const d = monteCarlo.duplasFinalistas[0];
        ctx.fillText(
          `Final mais provável: ${teamMap.get(d.timeAId)?.nomeTime || d.timeAId} x ${teamMap.get(d.timeBId)?.nomeTime || d.timeBId} (${d.pct.toFixed(1)}%)`,
          40,
          fy
        );
      }
      ctx.fillText(
        `Corte estimado: 50% ${monteCarlo?.notaCorte.pct50 ?? '—'} pts · 90% ${monteCarlo?.notaCorte.pct90 ?? '—'} pts · 99% ${monteCarlo?.notaCorte.pct99 ?? '—'} pts`,
        40,
        fy + 32
      );
      ctx.fillStyle = '#F59E0B';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('Estimativa estatística (SIMULAÇÃO) — não substitui a tabela oficial.', 40, fy + 68);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `simulacao-baba-${Date.now()}.png`;
      a.click();
    } finally {
      setGerandoPng(false);
    }
  };

  const handleCalcularJogosDecisivos = () => {
    if (!effectiveTimeFocoId) return;
    setCalculandoDecisivos(true);
    window.setTimeout(() => {
      try {
        const res = calcularJogosDecisivosParaTime({
          timeId: effectiveTimeFocoId,
          times,
          jogos,
          eventos,
          sumulas,
          classificacaoImportada: effectiveClassificacaoImportada,
          simulados,
          considerarMando,
          incluirEmAndamento,
          vagasClassificacao: vagas,
          votosCraque,
          golsLegacy,
        });
        setJogosDecisivos(res);
      } finally {
        setCalculandoDecisivos(false);
      }
    }, 10);
  };

  const simuladosCount = Object.values(simulados).filter(
    (s) => s.placarMandante !== null && s.placarVisitante !== null
  ).length;

  const chanceNoSlider = useMemo(() => {
    if (!monteCarlo || !linhaFoco) return null;
    if (sliderPontos < linhaFoco.pontos || sliderPontos > linhaFoco.pontosMaxPossiveis) {
      return null;
    }
    const found = monteCarlo.chancePorPontos.find((c) => c.pontos === sliderPontos);
    return found ?? null;
  }, [monteCarlo, linhaFoco, sliderPontos]);

  const progressPct = monteCarlo
    ? Math.min(100, Math.round((monteCarlo.iteracoes / Math.max(1, monteCarlo.iteracoesAlvo)) * 100))
    : 0;

  const forcaFoco = snapshot.forcaPorTime[effectiveTimeFocoId] || null;
  const probFoco = monteCarlo?.porTime[effectiveTimeFocoId] || null;

  const corteResumoFrase = useMemo(() => {
    if (!monteCarlo) return '';
    const { pct50, pct90, pct99 } = monteCarlo.notaCorte;
    if (pct90 !== null && pct99 !== null) {
      return `Com ${pct90} pontos, um time chega à Grande Final em cerca de 9 a cada 10 cenários; com ${pct99} pontos, fica praticamente garantido.`;
    }
    if (pct50 !== null) {
      return `A linha de corte para disputar vaga em metade dos cenários gira em torno de ${pct50} pontos.`;
    }
    return 'A amostra atual ainda não atingiu volume suficiente para estimar a nota de corte.';
  }, [monteCarlo]);

  return (
    <div className="space-y-4">
      {/* Banner Fixo de Aviso de Simulação */}
      <div className="sticky top-[58px] z-10 rounded-2xl px-4 py-3 bg-amber-500/15 border border-amber-500/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
            SIMULAÇÃO — não altera a classificação oficial
            {simuladosCount > 0 ? ` (${simuladosCount} jogo(s) simulado(s))` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetAll}
          className="min-h-[34px] px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Resetar</span>
        </button>
      </div>

      {effectiveClassificacaoImportada && effectiveClassificacaoImportada.length > 0 && !validacaoImportada.valida && (
        <div className="rounded-xl px-4 py-3 bg-amber-500/15 border border-amber-500/50 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-extrabold">
                {ignorarBaseImportada
                  ? 'Usando classificação calculada pelos jogos (base importada ignorada nesta simulação)'
                  : 'A classificação importada e a tabela de jogos não coincidem'}
              </p>
              <p className="text-[11px] opacity-90">
                {validacaoImportada.detalhesPorTime
                  .filter((d) => d.soma !== d.esperado)
                  .slice(0, 3)
                  .map(
                    (d) =>
                      `${d.nomeTime}: ${d.jogosImportados} importado(s) + ${d.jogosPendentes} pendente(s) ≠ ${d.esperado}`
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>
          {!ignorarBaseImportada ? (
            <button
              type="button"
              onClick={() => setIgnorarBaseImportada(true)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
            >
              Usar classificação calculada pelos jogos
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIgnorarBaseImportada(false)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-amber-500/40 text-xs font-bold cursor-pointer shrink-0"
            >
              Voltar à base importada
            </button>
          )}
        </div>
      )}

      {snapshot.baseImportadaIgnoradaPorJogosReais && (
        <div className="rounded-xl px-4 py-3 bg-emerald-500/10 border border-emerald-500/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#65A30D] dark:text-[#A3E635]" />
          <span>
            A tabela importada antiga foi ignorada automaticamente porque já existem jogos finalizados com placar real. Os cálculos usam 100% os jogos oficiais.
          </span>
        </div>
      )}

      {snapshot.usandoBaseImportada && validacaoImportada.valida && (
        <div className="rounded-xl px-3.5 py-2.5 bg-sky-500/10 border border-sky-500/40 text-xs text-sky-700 dark:text-sky-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Usando pontuação inicial importada do Copa Fácil (base importada: confronto direto indisponível para jogos anteriores).
          </span>
        </div>
      )}

      {/* Barra de Ações + Resumo dos Jogos do Simulador */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/50 text-xs">
          <p className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
            Finalizados: {snapshot.jogosFinalizadosBase.length} · Em andamento:{' '}
            {snapshot.jogosEmAndamentoBase.length} · Pendentes (simuláveis):{' '}
            {snapshot.jogosRestantes.length}
            {snapshot.duplicadosIgnoradosCount > 0 && (
              <span className="ml-2 text-amber-600 dark:text-amber-300">
                · {snapshot.duplicadosIgnoradosCount} duplicado(s) ignorado(s)
              </span>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Jogos em andamento:
            </span>
            <button
              type="button"
              onClick={() => setIncluirEmAndamento(true)}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                incluirEmAndamento
                  ? 'bg-[#A3E635] text-[#071716]'
                  : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
              }`}
            >
              Usar placar atual
            </button>
            <button
              type="button"
              onClick={() => setIncluirEmAndamento(false)}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                !incluirEmAndamento
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
              }`}
            >
              Ignorar
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSortearRestantes}
              disabled={snapshot.jogosRestantes.length === 0}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5" />
              <span>Sortear restantes</span>
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              disabled={simuladosCount === 0}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resetar simulação</span>
            </button>
            <button
              type="button"
              onClick={handleCopyResumo}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiadoResumo ? (
                <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiadoResumo ? 'Resumo copiado!' : 'Copiar resumo'}</span>
            </button>
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-[#A3E635] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={handleDownloadPngCard}
              disabled={gerandoPng}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{gerandoPng ? 'Gerando…' : 'Baixar PNG'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300 font-semibold min-h-[34px]">
              <input
                type="checkbox"
                checked={considerarMando}
                onChange={(e) => setConsiderarMando(e.target.checked)}
                className="rounded border-emerald-700 accent-[#A3E635]"
              />
              <span>Considerar mando</span>
            </label>
            <button
              type="button"
              onClick={() => setMostrarComparativo((v) => !v)}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border cursor-pointer ${
                mostrarComparativo
                  ? 'bg-sky-500/15 border-sky-500/50 text-sky-600 dark:text-sky-300'
                  : 'bg-slate-50 dark:bg-[#071716] border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
              }`}
            >
              {mostrarComparativo ? 'Ocultar Oficial × Simulado' : 'Comparar Oficial × Simulado'}
            </button>
          </div>
        </div>
      </div>

      {/* Progresso da Simulação Monte Carlo */}
      {monteCarlo && !monteCarlo.concluido && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-xl px-4 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>
              Calculando probabilidades Monte Carlo (Poisson)
              {monteCarlo.usandoFallbackHardware ? ' · modo econômico para este aparelho' : ''}…
            </span>
            <span className="font-mono tabular-nums">
              {monteCarlo.iteracoes.toLocaleString('pt-BR')} /{' '}
              {monteCarlo.iteracoesAlvo.toLocaleString('pt-BR')}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#071716] overflow-hidden">
            <div
              className="h-full bg-[#A3E635] transition-all duration-150"
              style={{ width: `${Math.max(8, progressPct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Tabela Principal Simulada + Probabilidades */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Classificação Simulada &amp; Probabilidades ({campeonatoRotulo})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Top {vagas} avançam à Grande Final · Toque em um time para detalhar ·{' '}
              {monteCarlo
                ? `${monteCarlo.iteracoes.toLocaleString('pt-BR')} simulações${
                    monteCarlo.usandoFallbackHardware ? ' (modo aparelho econômico)' : ''
                  }`
                : 'Iniciando simulações…'}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-[#071716]/70 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-emerald-900/50">
              <tr>
                <th className="py-3 pl-3 pr-1.5 w-9 text-center">#</th>
                <th className="py-3 px-2 min-w-[140px]">Time</th>
                <th className="py-3 px-1.5 w-11 text-center">PTS</th>
                <th className="hidden md:table-cell py-3 px-1.5 w-9 text-center">J</th>
                <th className="py-3 px-1.5 w-9 text-center">V</th>
                <th className="hidden md:table-cell py-3 px-1.5 w-9 text-center">E</th>
                <th className="hidden md:table-cell py-3 px-1.5 w-9 text-center">D</th>
                <th className="hidden md:table-cell py-3 px-1.5 w-10 text-center">GP</th>
                <th className="hidden md:table-cell py-3 px-1.5 w-10 text-center">GC</th>
                <th className="py-3 px-1.5 w-11 text-center">SG</th>
                <th className="hidden md:table-cell py-3 px-2 w-14 text-center">%</th>
                <th className="py-3 px-1.5 w-12 text-center" title="Pontuação máxima possível">
                  Máx.
                </th>
                <th className="py-3 px-1.5 w-13 text-center" title="Pontuação projetada estimada">
                  Proj.
                </th>
                <th className="py-3 px-2 min-w-[128px] text-left">% Final</th>
                <th className="py-3 pl-1.5 pr-3 w-14 text-center">vs Ofic.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
              {snapshot.linhasSimuladas.map((row, idx) => {
                const isFinalZone = idx < vagas;
                const isCutoffLine = idx === vagas - 1;
                const isFocused = row.time.id === effectiveTimeFocoId;
                const prob = monteCarlo?.porTime[row.time.id];
                const barWidth = prob
                  ? Math.min(100, Math.max(0, prob.probClassificarRaw))
                  : 0;
                const projVal = prob
                  ? prob.pontosEsperados
                  : snapshot.projecaoAnaliticaPorTime[row.time.id];
                const forcaInfo = snapshot.forcaPorTime[row.time.id];

                return (
                  <tr
                    key={row.time.id}
                    onClick={() => {
                      setTimeFocoId(row.time.id);
                      setJogosDecisivos(null);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isFocused
                        ? 'bg-sky-500/8 dark:bg-sky-500/12'
                        : isFinalZone
                        ? 'bg-[#A3E635]/6 dark:bg-[#A3E635]/10'
                        : 'hover:bg-slate-50/70 dark:hover:bg-[#112E2B]/40'
                    } ${
                      isCutoffLine
                        ? 'border-b-2 border-b-[#65A30D] dark:border-b-[#A3E635]'
                        : ''
                    }`}
                  >
                    <td className="py-3 pl-3 pr-1.5 font-mono font-bold text-center tabular-nums">
                      <span
                        className={`inline-flex w-6 h-6 rounded-full items-center justify-center text-[11px] ${
                          isFinalZone
                            ? 'bg-[#A3E635] text-[#071716]'
                            : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <TeamEscudo team={row.time} size="sm" />
                        <div className="min-w-0">
                          <span className="block font-display font-bold text-slate-900 dark:text-white truncate">
                            {row.time.nomeTime}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {forcaInfo && (
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                Força {forcaInfo.indiceForca.toFixed(0)}
                              </span>
                            )}
                            {prob?.matematicamenteGarantido ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-[#65A30D] dark:text-[#A3E635] text-[9px] font-extrabold uppercase">
                                Garantido na final
                              </span>
                            ) : prob?.matematicamenteEliminado ? (
                              <span className="px-1.5 py-0.2 rounded bg-red-500/15 text-red-500 text-[9px] font-extrabold uppercase">
                                Eliminado
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 text-[9px] font-bold uppercase">
                                Na briga
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-1.5 text-center font-display text-sm font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                      {row.pontos}
                    </td>
                    <td className="hidden md:table-cell py-3 px-1.5 text-center tabular-nums">
                      {row.jogos}
                    </td>
                    <td className="py-3 px-1.5 text-center tabular-nums">{row.vitorias}</td>
                    <td className="hidden md:table-cell py-3 px-1.5 text-center tabular-nums">
                      {row.empates}
                    </td>
                    <td className="hidden md:table-cell py-3 px-1.5 text-center tabular-nums">
                      {row.derrotas}
                    </td>
                    <td className="hidden md:table-cell py-3 px-1.5 text-center font-mono tabular-nums">
                      {row.golsPro}
                    </td>
                    <td className="hidden md:table-cell py-3 px-1.5 text-center font-mono tabular-nums">
                      {row.golsContra}
                    </td>
                    <td className="py-3 px-1.5 text-center font-mono tabular-nums">
                      {row.saldoGols >= 0 ? `+${row.saldoGols}` : row.saldoGols}
                    </td>
                    <td className="hidden md:table-cell py-3 px-2 text-center font-mono tabular-nums">
                      {formatarAproveitamento(row.aproveitamento)}
                    </td>
                    <td className="py-3 px-1.5 text-center font-mono tabular-nums">
                      {row.pontosMaxPossiveis}
                    </td>
                    <td className="py-3 px-1.5 text-center font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      {projVal !== undefined ? projVal.toFixed(1) : '—'}
                    </td>
                    <td className="py-3 px-2">
                      {prob ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1 text-[11px] font-mono font-bold tabular-nums">
                            <span
                              className={
                                prob.matematicamenteGarantido
                                  ? 'text-[#65A30D] dark:text-[#A3E635]'
                                  : prob.matematicamenteEliminado
                                  ? 'text-red-500'
                                  : 'text-slate-900 dark:text-white'
                              }
                            >
                              {prob.displayClassificar}
                            </span>
                            {!prob.matematicamenteGarantido && !prob.matematicamenteEliminado && (
                              <span className="text-[9px] text-slate-400">
                                1º {prob.probPrimeiroPct.toFixed(0)}%
                              </span>
                            )}
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#071716] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isFinalZone ? 'bg-[#A3E635]' : 'bg-sky-500'
                              }`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 pl-1.5 pr-3 text-center font-mono font-bold tabular-nums">
                      {row.diffPosicao > 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-[#65A30D] dark:text-[#A3E635]">
                          <ArrowUp className="w-3 h-3" />
                          {row.diffPosicao}
                        </span>
                      ) : row.diffPosicao < 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-red-500">
                          <ArrowDown className="w-3 h-3" />
                          {Math.abs(row.diffPosicao)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Critérios de desempate visíveis e desempates ativos */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-[#071716]/70 border-t border-slate-200 dark:border-emerald-900/50 space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <p className="font-semibold text-slate-700 dark:text-slate-300">
            Critérios de desempate: 1º PTS · 2º V · 3º SG · 4º GP · 5º menor GC · 6º maior % · 7º Confronto direto (apenas 2 times) · 8º menos vermelhos · 9º menos amarelos · 10º sorteio / ordem do grupo.
          </p>
          {snapshot.explicacoesDesempate.length > 0 && (
            <p className="text-[#65A30D] dark:text-[#A3E635] font-medium">
              Desempates aplicados agora: {snapshot.explicacoesDesempate.join(' · ')}
            </p>
          )}
          <p>
            Estimativa estatística baseada nos jogos oficiais (sem contar a Final); não é garantia de resultado.
          </p>
        </div>
      </div>

      {/* Comparativo Lado a Lado Oficial × Simulado */}
      {mostrarComparativo && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Comparativo Lado a Lado: Oficial × Simulado
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2">
              <p className="font-bold text-slate-700 dark:text-slate-200">Tabela Oficial Atual</p>
              {snapshot.linhasOficiais.map((l, i) => (
                <div
                  key={l.time.id}
                  className="flex items-center justify-between py-1 border-b border-slate-200/60 dark:border-emerald-900/30 last:border-0"
                >
                  <span className="font-semibold inline-flex items-center gap-1.5 min-w-0">
                    <span className="tabular-nums">{i + 1}º</span>
                    <TeamEscudo team={l.time} size="2xs" />
                    <span className="truncate">{l.time.nomeTime}</span>
                  </span>
                  <span className="font-mono shrink-0 tabular-nums">
                    {l.pontos} pts · SG {l.saldoGols >= 0 ? `+${l.saldoGols}` : l.saldoGols} ·{' '}
                    {formatarAproveitamento(l.aproveitamento)}
                  </span>
                </div>
              ))}
            </div>
            <div className="p-3 rounded-xl bg-amber-500/8 border border-amber-500/35 space-y-2">
              <p className="font-bold text-amber-800 dark:text-amber-200">Cenário Simulado</p>
              {snapshot.linhasSimuladas.map((l, i) => (
                <div
                  key={l.time.id}
                  className="flex items-center justify-between py-1 border-b border-amber-500/20 last:border-0"
                >
                  <span className="font-semibold inline-flex items-center gap-1.5 min-w-0">
                    <span className="tabular-nums">{i + 1}º</span>
                    <TeamEscudo team={l.time} size="2xs" />
                    <span className="truncate">
                      {l.time.nomeTime}{' '}
                      {l.diffPosicao > 0
                        ? `(↑${l.diffPosicao})`
                        : l.diffPosicao < 0
                        ? `(↓${Math.abs(l.diffPosicao)})`
                        : ''}
                    </span>
                  </span>
                  <span className="font-mono font-bold shrink-0 tabular-nums">
                    {l.pontos} pts · SG {l.saldoGols >= 0 ? `+${l.saldoGols}` : l.saldoGols} ·{' '}
                    {formatarAproveitamento(l.aproveitamento)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Jogos em Andamento ou Súmula Iniciada (não simuláveis, base automática por eventos) */}
      {snapshot.jogosEmAndamentoBase.length > 0 && (
        <div className="bg-white dark:bg-[#0C2422] border border-emerald-500/40 rounded-2xl p-4 sm:p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Jogos em andamento / súmula iniciada ({snapshot.jogosEmAndamentoBase.length})
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {incluirEmAndamento
                  ? 'Não são editáveis nem entram como pendentes; o placar atual calculado pelos eventos já entra na base da tabela.'
                  : 'Opção "Ignorar" ativa: estes jogos estão fora da simulação e não entram na base até serem finalizados.'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {snapshot.jogosEmAndamentoBase.map(({ jogo: j, placarMandante, placarVisitante }) => {
              const mandante = teamMap.get(j.timeMandanteId);
              const visitante = teamMap.get(j.timeVisitanteId);
              return (
                <div
                  key={j.id}
                  className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      JOGO {String(j.numeroJogo ?? '').padStart(2, '0')} · {j.rodada}ª RODADA
                      {j.dataIso ? ` · ${formatDataBrShort(j.dataIso, j.rotuloData)}` : ''}
                    </p>
                    <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                      <TeamEscudo team={mandante} teamId={j.timeMandanteId} size="xs" />
                      <span>{mandante?.nomeTime || 'Mandante'}</span>
                      <span className="text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                        {placarMandante} × {placarVisitante}
                      </span>
                      <TeamEscudo team={visitante} teamId={j.timeVisitanteId} size="xs" />
                      <span>{visitante?.nomeTime || 'Visitante'}</span>
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-[#A3E635] text-[10px] font-extrabold shrink-0 tabular-nums">
                    Em andamento ({placarMandante}×{placarVisitante})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Simulador Manual "E se..." apenas para jogos pendentes agrupados por Sábado */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Jogos Restantes Pendentes (&quot;E se...&quot;)
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Apenas confrontos ainda não disputados (agendados/adiados sem placar, eventos ou súmula iniciada). As probabilidades reagem ao cenário atual.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            {snapshot.jogosRestantes.length} pendente(s)
          </span>
        </div>

        {snapshot.jogosRestantes.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            {snapshot.jogosEmAndamentoBase.length > 0
              ? `Nenhum jogo pendente simulável no momento (${snapshot.jogosEmAndamentoBase.length} em andamento).`
              : 'Todos os jogos da fase classificatória já estão finalizados.'}
          </p>
        ) : (
          <div className="space-y-4">
            {pendingGroupedBySaturday.map((grupo) => (
              <div key={grupo.rodada} className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-emerald-900/50 pb-1.5">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-[#A3E635]">
                    {grupo.titulo}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {grupo.jogos.length} jogo(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {grupo.jogos.map((j) => {
                    const mandante = teamMap.get(j.timeMandanteId);
                    const visitante = teamMap.get(j.timeVisitanteId);
                    const sim = simulados[j.id];
                    const gM = sim?.placarMandante ?? null;
                    const gV = sim?.placarVisitante ?? null;
                    const hasScore = gM !== null && gV !== null;
                    const probJogo = snapshot.probabilidadePorJogo[j.id];
                    const siglaM = mandante?.sigla || 'Mand.';
                    const siglaV = visitante?.sigla || 'Visit.';

                    return (
                      <div
                        key={j.id}
                        className={`p-3 rounded-xl border space-y-2.5 ${
                          hasScore
                            ? 'bg-amber-500/8 border-amber-500/45'
                            : 'bg-slate-50 dark:bg-[#071716]/70 border-slate-200 dark:border-emerald-900/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          <span className="tabular-nums">
                            JOGO {String(j.numeroJogo ?? '').padStart(2, '0')} · {j.rodada}ª RODADA
                            {j.dataIso ? ` · ${formatDataBrShort(j.dataIso, j.rotuloData)}` : ''}
                            {j.horario ? ` · ${j.horario}` : ''}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {probJogo?.confrontoDiretoG2 && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold">
                                Direto G2
                              </span>
                            )}
                            {probJogo && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#0C2422] text-slate-700 dark:text-slate-300 font-semibold">
                                {probJogo.dificuldadeRotulo}
                              </span>
                            )}
                            {sim?.travado && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/25 text-amber-700 dark:text-amber-300 font-bold">
                                <Lock className="w-2.5 h-2.5" />
                                Travado
                              </span>
                            )}
                            {hasScore && (
                              <button
                                type="button"
                                onClick={() => handleSetPlacarJogo(j.id, null, null, false)}
                                className="text-red-500 hover:underline font-bold cursor-pointer"
                              >
                                Limpar
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <div className="flex items-center justify-end gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-slate-900 dark:text-white text-right truncate">
                              {mandante?.nomeTime || 'Mandante'}
                            </span>
                            <TeamEscudo team={mandante} teamId={j.timeMandanteId} size="xs" />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={20}
                              aria-label={`Gols simulados ${mandante?.nomeTime || 'Mandante'}`}
                              value={gM === null ? '' : gM}
                              onChange={(e) => {
                                const val = clampPlacar(e.target.value);
                                handleSetPlacarJogo(
                                  j.id,
                                  val,
                                  val !== null && gV === null ? 0 : gV,
                                  true
                                );
                              }}
                              className="w-11 min-h-[36px] rounded-lg border border-slate-300 dark:border-emerald-900/70 bg-white dark:bg-[#0C2422] text-center font-mono font-bold text-xs tabular-nums"
                            />
                            <span className="text-slate-400 font-bold">×</span>
                            <input
                              type="number"
                              min={0}
                              max={20}
                              aria-label={`Gols simulados ${visitante?.nomeTime || 'Visitante'}`}
                              value={gV === null ? '' : gV}
                              onChange={(e) => {
                                const val = clampPlacar(e.target.value);
                                handleSetPlacarJogo(
                                  j.id,
                                  val !== null && gM === null ? 0 : gM,
                                  val,
                                  true
                                );
                              }}
                              className="w-11 min-h-[36px] rounded-lg border border-slate-300 dark:border-emerald-900/70 bg-white dark:bg-[#0C2422] text-center font-mono font-bold text-xs tabular-nums"
                            />
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <TeamEscudo team={visitante} teamId={j.timeVisitanteId} size="xs" />
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {visitante?.nomeTime || 'Visitante'}
                            </span>
                          </div>
                        </div>

                        {probJogo && (
                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                              <span>
                                {siglaM} {probJogo.probMandantePct.toFixed(1)}%
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                Emp {probJogo.probEmpatePct.toFixed(1)}%
                              </span>
                              <span>
                                {siglaV} {probJogo.probVisitantePct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-slate-200 dark:bg-[#0C2422]">
                              <div
                                className="h-full bg-[#A3E635]"
                                style={{ width: `${probJogo.probMandantePct}%` }}
                              />
                              <div
                                className="h-full bg-amber-400"
                                style={{ width: `${probJogo.probEmpatePct}%` }}
                              />
                              <div
                                className="h-full bg-sky-500"
                                style={{ width: `${probJogo.probVisitantePct}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>
                                {siglaM}: {probJogo.pontosEsperadosMandante.toFixed(2)} pts esp. · Dific.{' '}
                                {probJogo.dificuldadeMandante.toFixed(0)}/100
                              </span>
                              <span>
                                {siglaV}: {probJogo.pontosEsperadosVisitante.toFixed(2)} pts esp. · Dific.{' '}
                                {probJogo.dificuldadeVisitante.toFixed(0)}/100
                              </span>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleQuickOutcome(j.id, 'M')}
                            className={`min-h-[34px] px-2 rounded-lg font-bold cursor-pointer ${
                              hasScore && gM! > gV!
                                ? 'bg-[#A3E635] text-[#071716]'
                                : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            V {siglaM}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickOutcome(j.id, 'E')}
                            className={`min-h-[34px] px-2 rounded-lg font-bold cursor-pointer ${
                              hasScore && gM === gV
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Empate
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickOutcome(j.id, 'V')}
                            className={`min-h-[34px] px-2 rounded-lg font-bold cursor-pointer ${
                              hasScore && gV! > gM!
                                ? 'bg-sky-500 text-white'
                                : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            V {siglaV}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Análise Detalhada por Time: Cenários, O que precisa, Distribuição e Jogos Decisivos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Target className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Análise do Time &amp; Cenários</span>
            </h4>
            <select
              value={effectiveTimeFocoId}
              onChange={(e) => {
                setTimeFocoId(e.target.value);
                setJogosDecisivos(null);
              }}
              className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold"
            >
              {times.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nomeTime}
                </option>
              ))}
            </select>
          </div>

          {forcaFoco && (
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  Índice de Força
                </span>
                <strong className="font-display text-base text-slate-900 dark:text-white tabular-nums">
                  {forcaFoco.indiceForca.toFixed(1)}
                </strong>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  {forcaFoco.nivelRotulo}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  Chance de 1º
                </span>
                <strong className="font-display text-base text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                  {probFoco ? `${probFoco.probPrimeiroPct.toFixed(1)}%` : '—'}
                </strong>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                  2º: {probFoco ? `${probFoco.probSegundoPct.toFixed(1)}%` : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  Pressão G2
                </span>
                <strong className="font-display text-base text-slate-900 dark:text-white">
                  {forcaFoco.urgenciaRotulo}
                </strong>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Forma {forcaFoco.formaRecentePct.toFixed(0)}%
                </span>
              </div>
            </div>
          )}

          {cenarioExtremoFoco && (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#A3E635]/10 border border-[#A3E635]/40">
                <p className="font-bold text-slate-900 dark:text-[#A3E635] mb-0.5">
                  O que preciso para me classificar:
                </p>
                <p className="text-slate-700 dark:text-slate-200">
                  {cenarioExtremoFoco.resumoOQuePrecisa}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35">
                  <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                    Melhor cenário
                  </p>
                  <p className="font-display text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {cenarioExtremoFoco.melhorPosicao}º ({cenarioExtremoFoco.melhorPontos} pts)
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35">
                  <p className="text-[10px] font-bold uppercase text-red-500">Pior cenário</p>
                  <p className="font-display text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {cenarioExtremoFoco.piorPosicao}º ({cenarioExtremoFoco.piorPontos} pts)
                  </p>
                </div>
              </div>

              {/* Distribuição por Posição */}
              {monteCarlo?.porTime[effectiveTimeFocoId] && (
                <div className="space-y-2 pt-1">
                  <p className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>Distribuição por Posição Final</span>
                  </p>
                  <div className="space-y-1.5">
                    {monteCarlo.porTime[effectiveTimeFocoId].distribuicaoPosicoes.map(
                      (pct, posIdx) => (
                        <div key={posIdx} className="flex items-center gap-2 text-[11px]">
                          <span className="w-8 font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                            {posIdx + 1}º
                          </span>
                          <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-[#071716] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                posIdx < VAGAS_CLASSIFICACAO ? 'bg-[#A3E635]' : 'bg-slate-400'
                              }`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          <span className="w-12 text-right font-mono font-bold tabular-nums">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Jogos Decisivos sob demanda */}
              <div className="pt-2 border-t border-slate-200 dark:border-emerald-900/50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    Jogos decisivos para este time
                  </span>
                  <button
                    type="button"
                    disabled={calculandoDecisivos || snapshot.jogosRestantes.length === 0}
                    onClick={handleCalcularJogosDecisivos}
                    className="min-h-[34px] px-3 py-1 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {calculandoDecisivos ? 'Calculando…' : 'Calcular Jogos Decisivos'}
                  </button>
                </div>
                {jogosDecisivos && (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {jogosDecisivos.slice(0, 5).map((item) => (
                      <div
                        key={item.jogo.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1 text-[11px]"
                      >
                        <div className="flex items-center justify-between font-bold gap-2">
                          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                            <TeamEscudo team={item.mandante} size="2xs" />
                            <span className="truncate">{item.mandante.nomeTime}</span>
                            <span>×</span>
                            <TeamEscudo team={item.visitante} size="2xs" />
                            <span className="truncate">{item.visitante.nomeTime}</span>
                          </span>
                          <span className="font-mono text-sky-500 tabular-nums shrink-0">
                            Impacto ±{item.swingMax.toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>V Mand.: {item.probSeMandanteVence.toFixed(1)}%</span>
                          <span>Empate: {item.probSeEmpate.toFixed(1)}%</span>
                          <span>V Visit.: {item.probSeVisitanteVence.toFixed(1)}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Chance por Pontuação Final + Nota de Corte + Slider */}
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Chance por Pontuação Final &amp; Nota de Corte
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Estimativa de classificação para cada pontuação final (exibe &quot;—&quot; quando há menos de 30 amostras).
            </p>
          </div>

          {monteCarlo && (
            <>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Corte ≥50%
                  </span>
                  <strong className="font-display text-base text-slate-900 dark:text-white tabular-nums">
                    {monteCarlo.notaCorte.pct50 !== null
                      ? `${monteCarlo.notaCorte.pct50} pts`
                      : '—'}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Corte ≥90%
                  </span>
                  <strong className="font-display text-base text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                    {monteCarlo.notaCorte.pct90 !== null
                      ? `${monteCarlo.notaCorte.pct90} pts`
                      : '—'}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Corte ≥99%
                  </span>
                  <strong className="font-display text-base text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                    {monteCarlo.notaCorte.pct99 !== null
                      ? `${monteCarlo.notaCorte.pct99} pts`
                      : '—'}
                  </strong>
                </div>
              </div>

              {corteResumoFrase && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-[#A3E635]/8 border border-[#A3E635]/30 rounded-xl px-3 py-2">
                  {corteResumoFrase}
                </p>
              )}

              {/* Faixa de pontuação por time (mín / mediana / máx / proj) */}
              <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-emerald-900/50">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-[#071716] text-slate-500 dark:text-slate-400 sticky top-0">
                    <tr>
                      <th className="py-1.5 px-2.5">Time</th>
                      <th className="py-1.5 px-2 text-center">Mín</th>
                      <th className="py-1.5 px-2 text-center">Med.</th>
                      <th className="py-1.5 px-2 text-center">Máx</th>
                      <th className="py-1.5 px-2 text-right">Proj.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                    {snapshot.linhasSimuladas.map((l) => {
                      const p = monteCarlo.porTime[l.time.id];
                      if (!p) return null;
                      return (
                        <tr key={l.time.id}>
                          <td className="py-1.5 px-2.5 font-semibold truncate max-w-[120px]">
                            {l.time.nomeTime}
                          </td>
                          <td className="py-1.5 px-2 text-center font-mono tabular-nums">{p.pontosMin}</td>
                          <td className="py-1.5 px-2 text-center font-mono tabular-nums">{p.pontosMediana}</td>
                          <td className="py-1.5 px-2 text-center font-mono tabular-nums">{p.pontosMax}</td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                            {p.pontosEsperados.toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Slider Interativo */}
              {linhaFoco && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-2 text-xs">
                  <p className="font-bold text-slate-800 dark:text-slate-200">
                    Se{' '}
                    <span className="text-[#65A30D] dark:text-[#A3E635]">
                      {linhaFoco.time.nomeTime}
                    </span>{' '}
                    terminar com <span className="font-mono tabular-nums">{sliderPontos}</span>{' '}
                    ponto(s) → chance de classificar ={' '}
                    <span className="font-mono font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                      {chanceNoSlider?.taxaPct !== null && chanceNoSlider?.taxaPct !== undefined
                        ? `${chanceNoSlider.taxaPct.toFixed(1)}%`
                        : '—'}
                    </span>
                  </p>
                  <input
                    type="range"
                    min={linhaFoco.pontos}
                    max={Math.max(linhaFoco.pontos, linhaFoco.pontosMaxPossiveis)}
                    value={Math.min(
                      Math.max(sliderPontos, linhaFoco.pontos),
                      Math.max(linhaFoco.pontos, linhaFoco.pontosMaxPossiveis)
                    )}
                    onChange={(e) => setSliderPontos(Number(e.target.value))}
                    className="w-full accent-[#A3E635] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                    <span>Mín atual: {linhaFoco.pontos} pts</span>
                    <span>Máx possível: {linhaFoco.pontosMaxPossiveis} pts</span>
                  </div>
                </div>
              )}

              {/* Tabela k = 0..maxPts */}
              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-emerald-900/50">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-[#071716] text-slate-500 dark:text-slate-400 sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Pontos finais</th>
                      <th className="py-2 px-3 text-center">Amostras</th>
                      <th className="py-2 px-3 text-right">Chance de classificar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                    {monteCarlo.chancePorPontos
                      .filter((c) => c.amostras > 0 || c.pontos <= 24)
                      .map((item) => (
                        <tr key={item.pontos}>
                          <td className="py-1.5 px-3 font-mono font-bold tabular-nums">
                            {item.pontos} pts
                          </td>
                          <td className="py-1.5 px-3 text-center font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.amostras}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-bold tabular-nums">
                            {item.taxaPct !== null ? `${item.taxaPct.toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Combinações da Grande Final */}
      {monteCarlo && monteCarlo.duplasFinalistas.length > 0 && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Combinações da Grande Final</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Quem pode fazer a final com quem (todas as combinações somam 100% nas simulações).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {monteCarlo.duplasFinalistas.slice(0, 8).map((dupla) => {
              const tA = teamMap.get(dupla.timeAId);
              const tB = teamMap.get(dupla.timeBId);
              return (
                <div
                  key={`${dupla.timeAId}-${dupla.timeBId}`}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                      <TeamEscudo team={tA} teamId={dupla.timeAId} size="2xs" />
                      <span className="truncate">{tA?.nomeTime || dupla.timeAId}</span>
                      <span className="text-slate-400">×</span>
                      <TeamEscudo team={tB} teamId={dupla.timeBId} size="2xs" />
                      <span className="truncate">{tB?.nomeTime || dupla.timeBId}</span>
                    </span>
                    <span className="font-mono text-[#65A30D] dark:text-[#A3E635] tabular-nums shrink-0">
                      {dupla.pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#0C2422] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#A3E635]"
                      style={{ width: `${Math.min(100, dupla.pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {Object.keys(monteCarlo.adversariosPorGarantido).length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-emerald-900/50 space-y-2 text-xs">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Possíveis adversários dos times já garantidos na final:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {Object.entries(monteCarlo.adversariosPorGarantido).map(([garId, lista]) => (
                  <div
                    key={garId}
                    className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-1"
                  >
                    <p className="font-bold text-emerald-800 dark:text-[#A3E635]">
                      {teamMap.get(garId)?.nomeTime || garId}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {lista.map((item) => (
                        <span
                          key={item.timeId}
                          className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-[#071716] border border-emerald-500/30 font-mono text-[11px] tabular-nums"
                        >
                          {teamMap.get(item.timeId)?.nomeTime || item.timeId}: {item.pct.toFixed(1)}%
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Evolução sábado a sábado / rodada a rodada */}
      {evolucaoRodadas.length > 0 && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-emerald-900/50">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Evolução sábado a sábado (chance de ir à Final)</span>
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Cada coluna usa somente os jogos encerrados até aquela data, com variação em pontos percentuais (pp).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-[#071716]/70 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-emerald-900/50">
                <tr>
                  <th className="py-2.5 px-4">Time</th>
                  {evolucaoRodadas.map((col) => (
                    <th key={col.chave} className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span className="block font-bold text-slate-700 dark:text-slate-200">
                        {col.rotulo}
                      </span>
                      <span className="text-[10px] font-mono font-normal">
                        {col.jogosAcumulados} jogo(s)
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                {snapshot.linhasOficiais.map((linha) => (
                  <tr key={linha.time.id}>
                    <td className="py-2.5 px-4 font-bold whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <TeamEscudo team={linha.time} size="2xs" />
                        <span>{linha.time.nomeTime}</span>
                      </span>
                    </td>
                    {evolucaoRodadas.map((col) => {
                      const val = col.chancesPorTime[linha.time.id] ?? 0;
                      const delta = col.deltasPpPorTime[linha.time.id];
                      return (
                        <td
                          key={col.chave}
                          className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap"
                        >
                          <span className="font-bold text-slate-900 dark:text-white">
                            {val.toFixed(1)}%
                          </span>
                          {delta !== null && delta !== undefined && (
                            <span
                              className={`ml-1 text-[10px] font-bold ${
                                delta > 0
                                  ? 'text-[#65A30D] dark:text-[#A3E635]'
                                  : delta < 0
                                  ? 'text-red-500'
                                  : 'text-slate-400'
                              }`}
                            >
                              {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)} pp
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Índice da Reta Final por Time */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-emerald-900/50">
          <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
            <span>Índice da Reta Final por Time</span>
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Dificuldade média (0–100) dos adversários que restam, forma recente e ataque/defesa relativos à média da liga.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 dark:bg-[#071716]/70 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-emerald-900/50">
              <tr>
                <th className="py-2.5 px-4">Time</th>
                <th className="py-2.5 px-2 text-center">Restam</th>
                <th className="py-2.5 px-2 text-center">Dific. Média</th>
                <th className="hidden sm:table-cell py-2.5 px-2 text-center">Forma</th>
                <th className="hidden sm:table-cell py-2.5 px-2 text-center">Ataque</th>
                <th className="hidden sm:table-cell py-2.5 px-2 text-center">Defesa</th>
                <th className="py-2.5 px-4 text-right">Proj. Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
              {snapshot.linhasSimuladas.map((linha) => {
                const resumo = snapshot.resumoRetaFinalPorTime[linha.time.id];
                if (!resumo) return null;
                return (
                  <tr key={linha.time.id}>
                    <td className="py-2.5 px-4 font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <TeamEscudo team={linha.time} size="2xs" />
                        <span>{linha.time.nomeTime}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                      {resumo.jogosRestantes}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold tabular-nums">
                      {resumo.dificuldadeMediaRestante !== null
                        ? `${resumo.dificuldadeMediaRestante.toFixed(0)}/100`
                        : '—'}
                    </td>
                    <td className="hidden sm:table-cell py-2.5 px-2 text-center font-mono tabular-nums">
                      {resumo.formaRecentePct.toFixed(0)}%
                    </td>
                    <td className="hidden sm:table-cell py-2.5 px-2 text-center font-mono tabular-nums">
                      {resumo.ataqueRelativo.toFixed(2)}×
                    </td>
                    <td className="hidden sm:table-cell py-2.5 px-2 text-center font-mono tabular-nums">
                      {resumo.defesaRelativa.toFixed(2)}×
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                      {resumo.projecaoPontos.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* O modelo está acertando? (Backtest walk-forward) */}
      {avaliacaoModelo.totalJogos > 0 && (
        <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
          <div>
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              O modelo está acertando? (Backtest dos {avaliacaoModelo.totalJogos} jogos encerrados)
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Cada jogo já realizado foi previsto usando apenas os jogos anteriores, comparando contra palpite aleatório (33,3%) e frequência histórica M/E/V.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Prob. média no real
              </span>
              <strong className="font-display text-base text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                {avaliacaoModelo.pontuacaoMediaModeloPct?.toFixed(1) ?? '—'}%
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Aleatório (1/3)
              </span>
              <strong className="font-display text-base text-slate-700 dark:text-slate-200 tabular-nums">
                {avaliacaoModelo.baselineUniformePct.toFixed(1)}%
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Histórico M/E/V
              </span>
              <strong className="font-display text-base text-slate-700 dark:text-slate-200 tabular-nums">
                {avaliacaoModelo.baselineHistoricaPct?.toFixed(1) ?? '—'}%
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50">
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                Acertos de palpite
              </span>
              <strong className="font-display text-base text-slate-900 dark:text-white tabular-nums">
                {avaliacaoModelo.acertosPalpite}/{avaliacaoModelo.totalJogos} (
                {avaliacaoModelo.taxaAcertoPalpitePct?.toFixed(0) ?? 0}%)
              </strong>
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-emerald-900/50">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-[#071716] text-slate-500 dark:text-slate-400 sticky top-0">
                <tr>
                  <th className="py-2 px-3">Confronto</th>
                  <th className="py-2 px-2 text-center">Placar</th>
                  <th className="py-2 px-2 text-center">Palpite</th>
                  <th className="hidden sm:table-cell py-2 px-2 text-center">M / E / V</th>
                  <th className="py-2 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
                {avaliacaoModelo.jogosAvaliados.map((it) => {
                  const mName = teamMap.get(it.mandanteId)?.sigla || teamMap.get(it.mandanteId)?.nomeTime || it.mandanteId;
                  const vName = teamMap.get(it.visitanteId)?.sigla || teamMap.get(it.visitanteId)?.nomeTime || it.visitanteId;
                  return (
                    <tr key={it.jogoId}>
                      <td className="py-1.5 px-3 font-semibold whitespace-nowrap">
                        {mName} × {vName}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono font-bold tabular-nums">
                        {it.placarMandante}–{it.placarVisitante}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono">
                        {it.palpiteModelo === 'M' ? mName : it.palpiteModelo === 'V' ? vName : 'Emp'}
                      </td>
                      <td className="hidden sm:table-cell py-1.5 px-2 text-center font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {it.probMandantePct.toFixed(0)}/{it.probEmpatePct.toFixed(0)}/
                        {it.probVisitantePct.toFixed(0)}%
                      </td>
                      <td className="py-1.5 px-3 text-right font-bold">
                        <span
                          className={
                            it.acertouPalpite
                              ? 'text-[#65A30D] dark:text-[#A3E635]'
                              : 'text-slate-400'
                          }
                        >
                          {it.acertouPalpite ? 'Acertou' : 'Errou'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Como os números foram feitos */}
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setMostrarMetodologia((v) => !v)}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#112E2B]/40 transition-colors"
        >
          <span className="font-display text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
            <span>Como os números foram feitos</span>
          </span>
          {mostrarMetodologia ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {mostrarMetodologia && (
          <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-slate-200 dark:border-emerald-900/50 space-y-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  Força do time e Poisson
                </p>
                <p>
                  Força (0–100): aproveitamento atual (45%), forma dos últimos 5 jogos (25%), saldo por jogo (20%) e ataque/defesa relativos (10%). Os gols são modelados via matriz de Poisson (0 a 10 gols) com ajuste moderado de necessidade (0,94× se um time não disputa mais nada contra 1,04× de quem precisa vencer).
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  Simulação Monte Carlo e cartões futuros
                </p>
                <p>
                  Roda até 50.000 simulações em lotes (20.000 em aparelhos com menos núcleos). Em cada simulação, os jogos futuros sorteiam placares e cartões amarelos/vermelhos conforme a média histórica de cada time.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  Critérios oficiais de desempate (ordem exata)
                </p>
                <p>
                  1º PTS · 2º V · 3º SG · 4º GP · 5º menor GC · 6º maior % · 7º confronto direto (somente quando exatamente 2 times seguem empatados) · 8º menos vermelhos · 9º menos amarelos · 10º sorteio / ordem do grupo.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  Base e exclusões
                </p>
                <p>
                  Jogos da Grande Final e duplicados são excluídos da classificação. Nenhuma simulação é gravada no Firestore. Base atual: {snapshot.jogosFinalizadosBase.length} jogo(s) finalizado(s), {snapshot.jogosRestantes.length} pendente(s), {vagas} vaga(s) na final. Atualizado em{' '}
                  {new Date(snapshot.atualizadoEmIso).toLocaleString('pt-BR')}.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
