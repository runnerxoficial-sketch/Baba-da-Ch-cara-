import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Dices,
  Lock,
  RotateCcw,
  Sparkles,
  Target,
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
  calcularCenarioExtremoTime,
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
  const [mostrarComparativo, setMostrarComparativo] = useState(false);
  const [mostrarMetodologia, setMostrarMetodologia] = useState(false);

  // Tabela manual/importada antiga é ignorada quando já há jogo
  // classificatório finalizado com placar (vale o cálculo dos jogos).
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
      votosCraque,
      golsLegacy,
    ]
  );

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);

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

  const handleCopyResumo = async () => {
    const text = gerarTextoResumoSimulacao({
      campeonatoRotulo,
      linhasSimuladas: snapshot.linhasSimuladas,
      monteCarlo,
      projecaoAnaliticaPorTime: snapshot.projecaoAnaliticaPorTime,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiadoResumo(true);
      window.setTimeout(() => setCopiadoResumo(false), 2600);
    } catch {
      // ignore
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
    ? Math.min(
        100,
        Math.round(
          (monteCarlo.iteracoes /
            (typeof navigator !== 'undefined' &&
            navigator.hardwareConcurrency &&
            navigator.hardwareConcurrency <= 4
              ? 3000
              : 10000)) *
            100
        )
      )
    : 0;

  const forcaFoco = snapshot.forcaPorTime[effectiveTimeFocoId] || null;
  const probFoco = monteCarlo?.porTime[effectiveTimeFocoId] || null;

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
            <span>Calculando probabilidades Monte Carlo (Poisson)…</span>
            <span className="font-mono tabular-nums">
              {monteCarlo.iteracoes.toLocaleString('pt-BR')} iterações
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#071716] overflow-hidden">
            <div
              className="h-full bg-[#A3E635] transition-all duration-150"
              style={{ width: `${Math.max(10, progressPct)}%` }}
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
              Top {VAGAS_CLASSIFICACAO} avançam à Grande Final · Toque em um time para detalhar cenários ·{' '}
              {monteCarlo
                ? `${monteCarlo.iteracoes.toLocaleString('pt-BR')} simulações Monte Carlo`
                : 'Iniciando simulações…'}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-[#071716]/70 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-emerald-900/50">
              <tr>
                <th className="py-3 pl-4 pr-2 w-10 text-center">#</th>
                <th className="py-3 px-2 min-w-[160px]">Time</th>
                <th className="py-3 px-1.5 w-11 text-center">Pts</th>
                <th className="py-3 px-1.5 w-9 text-center">J</th>
                <th className="py-3 px-1.5 w-9 text-center">V</th>
                <th className="py-3 px-1.5 w-9 text-center">E</th>
                <th className="py-3 px-1.5 w-9 text-center">D</th>
                <th className="py-3 px-1.5 w-10 text-center">GP</th>
                <th className="py-3 px-1.5 w-10 text-center">GC</th>
                <th className="py-3 px-1.5 w-11 text-center">SG</th>
                <th className="py-3 px-2 w-16 text-center">%</th>
                <th className="py-3 px-2 w-14 text-center" title="Pontuação máxima possível">
                  Máx.
                </th>
                <th className="py-3 px-2 w-16 text-center" title="Pontuação projetada estimada">
                  Proj.
                </th>
                <th className="py-3 px-2 w-36 text-left">% Chance</th>
                <th className="py-3 pl-2 pr-4 w-16 text-center">vs Ofic.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-emerald-900/40">
              {snapshot.linhasSimuladas.map((row, idx) => {
                const isFinalZone = idx < VAGAS_CLASSIFICACAO;
                const isCutoffLine = idx === VAGAS_CLASSIFICACAO - 1;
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
                    <td className="py-3 pl-4 pr-2 font-mono font-bold text-center tabular-nums">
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
                          {forcaInfo && (
                            <span className="block text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              Força {forcaInfo.indiceForca.toFixed(0)} · {forcaInfo.nivelRotulo}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-1.5 text-center font-display text-sm font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                      {row.pontos}
                    </td>
                    <td className="py-3 px-1.5 text-center tabular-nums">{row.jogos}</td>
                    <td className="py-3 px-1.5 text-center tabular-nums">{row.vitorias}</td>
                    <td className="py-3 px-1.5 text-center tabular-nums">{row.empates}</td>
                    <td className="py-3 px-1.5 text-center tabular-nums">{row.derrotas}</td>
                    <td className="py-3 px-1.5 text-center font-mono tabular-nums">
                      {row.golsPro}
                    </td>
                    <td className="py-3 px-1.5 text-center font-mono tabular-nums">
                      {row.golsContra}
                    </td>
                    <td className="py-3 px-1.5 text-center font-mono tabular-nums">
                      {row.saldoGols >= 0 ? `+${row.saldoGols}` : row.saldoGols}
                    </td>
                    <td className="py-3 px-2 text-center font-mono tabular-nums">
                      {formatarAproveitamento(row.aproveitamento)}
                    </td>
                    <td className="py-3 px-2 text-center font-mono tabular-nums">
                      {row.pontosMaxPossiveis}
                    </td>
                    <td className="py-3 px-2 text-center font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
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
                            {prob.matematicamenteGarantido ? (
                              <span className="text-[9px] uppercase text-[#65A30D] dark:text-[#A3E635]">
                                Garantido
                              </span>
                            ) : prob.matematicamenteEliminado ? (
                              <span className="text-[9px] uppercase text-red-500">Eliminado</span>
                            ) : (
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
                    <td className="py-3 pl-2 pr-4 text-center font-mono font-bold tabular-nums">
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
            Critérios de desempate: 1º Pontos · 2º Vitórias · 3º Confronto direto (2 times) · 4º Saldo de gols · 5º Gols pró · 6º Menos vermelhos · 7º Menos amarelos · 8º Sorteio.
          </p>
          {snapshot.explicacoesDesempate.length > 0 && (
            <p className="text-[#65A30D] dark:text-[#A3E635] font-medium">
              Desempates aplicados agora: {snapshot.explicacoesDesempate.join(' · ')}
            </p>
          )}
          <p>
            Estimativa estatística baseada na pontuação, força e desempenho de gols; não é garantia de resultado.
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
                                {siglaM} {probJogo.probMandantePct.toFixed(1)}% · Força{' '}
                                {probJogo.forcaMandante.toFixed(0)}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                Emp {probJogo.probEmpatePct.toFixed(1)}%
                              </span>
                              <span>
                                Força {probJogo.forcaVisitante.toFixed(0)} · {siglaV}{' '}
                                {probJogo.probVisitantePct.toFixed(1)}%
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
          <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-slate-200 dark:border-emerald-900/50 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                Força do time (0 a 100)
              </p>
              <p>
                Combina aproveitamento atual (45%), desempenho nos últimos 5 jogos (25%), saldo de gols por jogo (20%) e eficiência de ataque/defesa ajustada pela média do campeonato (10%).
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                Probabilidades por jogo (% Mandante / Empate / Visitante)
              </p>
              <p>
                Calculadas por matriz exata de Poisson (0 a 10 gols) usando média real de gols do campeonato, ataque/defesa relativos, diferença de força, urgência por vaga no G2 e mando (se marcado). Sempre somam 100%.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                Aproveitamento (%), Máx. e Proj.
              </p>
              <p>
                <strong>%</strong> = Pontos ÷ (Jogos × 3). <strong>Máx.</strong> = Pontos atuais + (Jogos abertos × 3). <strong>Proj.</strong> = Pontos atuais + pontuação esperada nos jogos abertos, refinada pelas simulações.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                % Chance de classificação (Top 2)
              </p>
              <p>
                Percentual de até 10.000 simulações Monte Carlo (Poisson) em que o time termina entre os 2 primeiros aplicando os 8 critérios oficiais de desempate. Mostra Garantido (100%) ou Eliminado (0%) quando já definido.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
