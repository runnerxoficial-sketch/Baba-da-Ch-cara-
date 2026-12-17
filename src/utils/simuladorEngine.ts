import {
  ClassificacaoImportadaItem,
  ClassificacaoLinha,
  GolRegistro,
  Jogo,
  JogoEvento,
  ResultadoCurto,
  StatusClassificacao,
  SumulaJogo,
  TimeCampeonato,
  VotoCraque,
} from '../types/club';
import { getTodayIsoLocal } from './financeiroHelpers';
import {
  calcularPlacarPorEventos,
  obterPlacarEfetivoJogo,
  ordenarJogos,
  VAGAS_CLASSIFICACAO,
} from './tournamentEngine';

// Tipos estritos do Modo Simulador (nenhum uso de any)
export interface PlacarSimulado {
  placarMandante: number | null;
  placarVisitante: number | null;
  travado: boolean;
}

export type SimulacaoEstadoMapa = Record<string, PlacarSimulado>;

export interface LinhaSimulada extends ClassificacaoLinha {
  aproveitamento: number | null;
  posicaoOficial: number;
  posicaoSimulada: number;
  diffPosicao: number;
  jogosRestantes: number;
  pontosMaxPossiveis: number;
}

export interface JogoEmAndamentoBaseInfo {
  jogo: Jogo;
  placarMandante: number;
  placarVisitante: number;
}

export interface ValidacaoBaseImportadaResultado {
  valida: boolean;
  expectedTotalJogos: number;
  detalhesPorTime: Array<{
    timeId: string;
    nomeTime: string;
    jogosImportados: number;
    jogosPendentes: number;
    soma: number;
    esperado: number;
  }>;
}

export interface ForcaTimeAnalise {
  timeId: string;
  indiceForca: number; // 0..100
  nivelRotulo: 'Muito forte' | 'Forte' | 'Equilibrado' | 'Em recuperação';
  aproveitamentoPct: number;
  formaRecentePct: number;
  saldoPorJogo: number;
  ataqueRelativo: number;
  defesaRelativa: number;
  urgenciaG2: number; // 0..100
  urgenciaRotulo: 'Garantido' | 'Decisiva' | 'Alta' | 'Moderada' | 'Remota';
}

export interface ProbabilidadeConfronto {
  jogoId: string;
  mandanteId: string;
  visitanteId: string;
  probMandantePct: number;
  probEmpatePct: number;
  probVisitantePct: number;
  lambdaMandante: number;
  lambdaVisitante: number;
  forcaMandante: number;
  forcaVisitante: number;
  dificuldadeIndice: number; // 0..100 (100 = equilíbrio máximo)
  dificuldadeRotulo: string;
  confrontoDiretoG2: boolean;
}

export interface SimulacaoSnapshot {
  linhasOficiais: LinhaSimulada[];
  linhasSimuladas: LinhaSimulada[];
  explicacoesDesempate: string[];
  usandoBaseImportada: boolean;
  jogosRestantes: Jogo[];
  jogosFinalizadosBase: Jogo[];
  jogosEmAndamentoBase: JogoEmAndamentoBaseInfo[];
  duplicadosIgnoradosCount: number;
  incluirEmAndamento: boolean;
  jogosPassadoSemResultadoIds: string[];
  mediaGolsLiga: number;
  forcaPorTime: Record<string, ForcaTimeAnalise>;
  probabilidadePorJogo: Record<string, ProbabilidadeConfronto>;
  projecaoAnaliticaPorTime: Record<string, number>;
}

export interface TimeProbabilidade {
  timeId: string;
  probClassificarRaw: number;
  displayClassificar: string;
  matematicamenteGarantido: boolean;
  matematicamenteEliminado: boolean;
  probPrimeiroPct: number;
  probSegundoPct: number;
  posicaoMedia: number;
  pontosEsperados: number;
  pontosMin: number;
  pontosMediana: number;
  pontosMax: number;
  distribuicaoPosicoes: number[];
}

export interface ChancePorPontosItem {
  pontos: number;
  amostras: number;
  classificou: number;
  taxaPct: number | null;
}

export interface MonteCarloResultado {
  iteracoes: number;
  concluido: boolean;
  porTime: Record<string, TimeProbabilidade>;
  chancePorPontos: ChancePorPontosItem[];
  notaCorte: {
    pct50: number | null;
    pct90: number | null;
    pct99: number | null;
  };
  maxPontosObservado: number;
}

export interface JogoDecisivoImpacto {
  jogo: Jogo;
  mandante: TimeCampeonato;
  visitante: TimeCampeonato;
  probSeMandanteVence: number;
  probSeEmpate: number;
  probSeVisitanteVence: number;
  swingMax: number;
}

export interface CenarioExtremoTime {
  timeId: string;
  melhorPosicao: number;
  melhorPontos: number;
  piorPosicao: number;
  piorPontos: number;
  resumoOQuePrecisa: string;
}

interface AcumuladoTime {
  time: TimeCampeonato;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  golsPro: number;
  golsContra: number;
  saldoGols: number;
  cartoesVermelhos: number;
  cartoesAmarelos: number;
  resultados: ResultadoCurto[];
}

interface PartidaPlacar {
  timeMandanteId: string;
  timeVisitanteId: string;
  gM: number;
  gV: number;
}

// Calcula aproveitamento percentual com proteção contra divisão por zero
export function calcularAproveitamentoPct(pontos: number, jogos: number): number | null {
  if (!Number.isFinite(jogos) || jogos <= 0) return null;
  const pct = (pontos / (jogos * 3)) * 100;
  if (!Number.isFinite(pct)) return null;
  return Math.round(pct * 10) / 10;
}

export function formatarAproveitamento(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  return `${pct.toFixed(1)}%`;
}

// Gerador determinístico mulberry32 para evitar oscilação aleatória na UI
export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeedString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Amostragem de Poisson pelo algoritmo de Knuth
export function samplePoisson(lambda: number, rand: () => number): number {
  const safeLambda = Math.max(0.05, Math.min(6.5, lambda));
  const limit = Math.exp(-safeLambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand();
  } while (p > limit && k < 20);
  return k - 1;
}

function clampNum(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function hasNumericScoreValue(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v);
}

function isStatusEncerradoOuCancelado(status: string | undefined): boolean {
  const norm = String(status || '')
    .trim()
    .toLowerCase();
  return (
    norm === 'finalizado' ||
    norm === 'encerrado' ||
    norm === 'realizado' ||
    norm === 'concluido' ||
    norm === 'cancelado'
  );
}

function isStatusPendentePermitido(status: string | undefined): boolean {
  const norm = String(status || '')
    .trim()
    .toLowerCase();
  return norm === 'agendado' || norm === 'adiado';
}

function isSumulaIniciadaOuEncerrada(sumula: SumulaJogo | undefined): boolean {
  if (!sumula) return false;
  return Boolean(
    sumula.encerrada ||
      sumula.periodoAtual !== 'nao_iniciado' ||
      (typeof sumula.segundosAcumulados === 'number' && sumula.segundosAcumulados > 0) ||
      sumula.cronometroIniciadoEm !== null ||
      (Array.isArray(sumula.historico) && sumula.historico.length > 0)
  );
}

function normalizeTeamMatchKey(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function resolvePairAliasKey(idA: string, idB: string, times?: TimeCampeonato[]): string {
  const teamMap = times ? new Map(times.map((t) => [t.id, t])) : null;
  const detectRole = (id: string): string => {
    const t = teamMap?.get(id);
    const hay = `${normalizeTeamMatchKey(id)} ${normalizeTeamMatchKey(t?.nomeTime)}`;
    if (hay.includes('cruzeiro')) return 'cruzeiro';
    if (hay.includes('river')) return 'river';
    if (hay.includes('boca')) return 'boca';
    if (hay.includes('penarol')) return 'penarol';
    if (hay.includes('valle') || hay.includes('del-valle')) return 'del-valle';
    return id;
  };
  return [detectRole(idA), detectRole(idB)].sort().join('::');
}

// Jogos de 12/12/2026 (último sábado — 2ª Rodada, turno) já realizados:
// River x Cruzeiro (jogo-08) e Boca Juniors x Cruzeiro (jogo-10).
// Preserva os confrontos de volta do 3º Sábado (19/12/2026, returno: jogo-18 e jogo-20).
export function isConfrontoJaRealizadoUltimoSabado(
  jogo: Jogo,
  times?: TimeCampeonato[]
): boolean {
  if (jogo.id === 'jogo-08' || jogo.id === 'jogo-10') {
    return true;
  }
  const pairKey = resolvePairAliasKey(jogo.timeMandanteId, jogo.timeVisitanteId, times);
  const isRiverCruzeiro = pairKey === 'cruzeiro::river';
  const isBocaCruzeiro = pairKey === 'boca::cruzeiro';
  if (!isRiverCruzeiro && !isBocaCruzeiro) {
    return false;
  }

  const dataDia = jogo.dataIso ? jogo.dataIso.slice(0, 10) : '';
  const rotulo = jogo.rotuloData || '';
  const isUltimoSabadoData = dataDia === '2026-12-12' || rotulo.includes('12/12');
  if (isUltimoSabadoData) {
    return true;
  }

  const rodadaNum = Math.trunc(Number(jogo.rodada) || 0);
  if (rodadaNum > 0 && rodadaNum <= 2 && jogo.fase !== 'returno' && dataDia !== '2026-12-19') {
    return true;
  }
  if (jogo.fase === 'turno' && dataDia !== '2026-12-19') {
    return true;
  }

  return false;
}

function buildParGrupoChaveSimulacao(
  jogo: Pick<Jogo, 'fase' | 'timeMandanteId' | 'timeVisitanteId'>
): string {
  const fase = jogo.fase || 'turno';
  const pair = [String(jogo.timeMandanteId || ''), String(jogo.timeVisitanteId || '')].sort();
  return `${fase}::${pair[0]}::${pair[1]}`;
}

export function deduplicarJogosClassificatoriosSimulacao(
  jogos: Jogo[],
  eventos: JogoEvento[],
  sumulas: SumulaJogo[]
): { jogosUnicos: Jogo[]; duplicadosIgnoradosCount: number } {
  const sumulaByJogo = new Map(sumulas.map((s) => [s.jogoId, s]));
  const jogosComEventos = new Set(eventos.map((e) => e.jogoId));

  const classificatorios = jogos.filter(
    (j) =>
      j.fase !== 'final' &&
      String(j.status || '').toLowerCase() !== 'cancelado' &&
      Boolean(j.timeMandanteId) &&
      Boolean(j.timeVisitanteId) &&
      j.timeMandanteId !== j.timeVisitanteId
  );

  const scorePrioridade = (j: Jogo): number => {
    const sumula = sumulaByJogo.get(j.id);
    const temEventos = jogosComEventos.has(j.id);
    const sumulaIniciada = isSumulaIniciadaOuEncerrada(sumula);
    const temNumeroValido = (Number(j.numeroJogo) || 0) > 0;
    const temPlacar =
      hasNumericScoreValue(j.placarMandante) && hasNumericScoreValue(j.placarVisitante);

    return (
      (isStatusEncerradoOuCancelado(j.status) ? 100000 : 0) +
      (temEventos || sumulaIniciada ? 10000 : 0) +
      (j.status === 'em_andamento' ? 5000 : 0) +
      (temPlacar ? 1000 : 0) +
      (temNumeroValido ? 500 : 0) +
      (/^jogo-\d{2}$/.test(j.id) ? 50 : 0)
    );
  };

  const pickWinner = (group: Jogo[]): Jogo =>
    [...group].sort((a, b) => {
      const pDiff = scorePrioridade(b) - scorePrioridade(a);
      if (pDiff !== 0) return pDiff;
      const numA = Number(a.numeroJogo) > 0 ? Number(a.numeroJogo) : 9999;
      const numB = Number(b.numeroJogo) > 0 ? Number(b.numeroJogo) : 9999;
      if (numA !== numB) return numA - numB;
      return a.id.localeCompare(b.id);
    })[0];

  // Passo 1: remove eventuais duplicados no mesmo dia + mesmo confronto mesmo se a fase divergir
  const byDatePair = new Map<string, Jogo[]>();
  const withoutDate: Jogo[] = [];
  for (const j of classificatorios) {
    const dateKey = j.dataIso && /^\d{4}-\d{2}-\d{2}/.test(j.dataIso) ? j.dataIso.slice(0, 10) : '';
    if (!dateKey) {
      withoutDate.push(j);
      continue;
    }
    const pair = [String(j.timeMandanteId), String(j.timeVisitanteId)].sort();
    const key = `${dateKey}::${pair[0]}::${pair[1]}`;
    const list = byDatePair.get(key) || [];
    list.push(j);
    byDatePair.set(key, list);
  }

  let duplicadosIgnoradosCount = 0;
  const stage1: Jogo[] = [...withoutDate];
  for (const group of byDatePair.values()) {
    if (group.length === 1) {
      stage1.push(group[0]);
    } else {
      stage1.push(pickWinner(group));
      duplicadosIgnoradosCount += group.length - 1;
    }
  }

  // Passo 2: deduplicação canônica por fase + par de times
  const byGroup = new Map<string, Jogo[]>();
  for (const j of stage1) {
    const key = buildParGrupoChaveSimulacao(j);
    const list = byGroup.get(key) || [];
    list.push(j);
    byGroup.set(key, list);
  }

  const stage2: Jogo[] = [];
  for (const group of byGroup.values()) {
    if (group.length === 1) {
      stage2.push(group[0]);
    } else {
      stage2.push(pickWinner(group));
      duplicadosIgnoradosCount += group.length - 1;
    }
  }

  // Passo 3: garantia máxima de 2 jogos por confronto (turno + returno)
  const byPairAll = new Map<string, Jogo[]>();
  for (const j of stage2) {
    const pair = [String(j.timeMandanteId), String(j.timeVisitanteId)].sort();
    const key = `${pair[0]}::${pair[1]}`;
    const list = byPairAll.get(key) || [];
    list.push(j);
    byPairAll.set(key, list);
  }

  const kept: Jogo[] = [];
  for (const group of byPairAll.values()) {
    if (group.length <= 2) {
      kept.push(...group);
    } else {
      const sorted = [...group].sort((a, b) => scorePrioridade(b) - scorePrioridade(a));
      kept.push(sorted[0], sorted[1]);
      duplicadosIgnoradosCount += sorted.length - 2;
    }
  }

  return {
    jogosUnicos: ordenarJogos(kept),
    duplicadosIgnoradosCount,
  };
}

export function isJogoPendenteSimulacao(
  jogo: Jogo,
  eventos: JogoEvento[],
  sumulas: SumulaJogo[],
  options?: {
    times?: TimeCampeonato[];
    votosCraque?: VotoCraque[];
    golsLegacy?: GolRegistro[];
  }
): boolean {
  if (jogo.fase === 'final') return false;
  if (isStatusEncerradoOuCancelado(jogo.status)) return false;
  if (!isStatusPendentePermitido(jogo.status)) return false;
  if (hasNumericScoreValue(jogo.placarMandante) || hasNumericScoreValue(jogo.placarVisitante)) {
    return false;
  }
  if (eventos.some((ev) => ev.jogoId === jogo.id)) return false;
  const sumula = sumulas.find((s) => s.jogoId === jogo.id);
  if (isSumulaIniciadaOuEncerrada(sumula)) return false;
  if (options?.votosCraque?.some((v) => v.jogoId === jogo.id)) return false;
  if (options?.golsLegacy?.some((g) => g.jogoId === jogo.id)) return false;
  if (isConfrontoJaRealizadoUltimoSabado(jogo, options?.times)) return false;
  return true;
}

export function getJogosPendentesSimulacao(
  jogos: Jogo[],
  eventos: JogoEvento[],
  sumulas: SumulaJogo[],
  options?: {
    times?: TimeCampeonato[];
    votosCraque?: VotoCraque[];
    golsLegacy?: GolRegistro[];
    classificacaoImportada?: ClassificacaoImportadaItem[] | null;
    todayIso?: string;
  }
): Jogo[] {
  const { jogosUnicos } = deduplicarJogosClassificatoriosSimulacao(jogos, eventos, sumulas);
  let pendentes = jogosUnicos.filter((j) => isJogoPendenteSimulacao(j, eventos, sumulas, options));

  // Se houver base importada com número de jogos disputados já preenchido, evita manter
  // jogos passados sem placar que excedam o saldo real de partidas restantes das equipes.
  if (
    options?.classificacaoImportada &&
    options.classificacaoImportada.length > 0 &&
    options.times &&
    options.times.length > 1
  ) {
    const todayIso = options.todayIso || getTodayIsoLocal();
    const totalJogosPorTime = Math.max(0, (options.times.length - 1) * 2);
    const importMap = new Map(options.classificacaoImportada.map((c) => [c.timeId, c]));
    const countPendentes = (list: Jogo[]) => {
      const m = new Map<string, number>();
      for (const j of list) {
        m.set(j.timeMandanteId, (m.get(j.timeMandanteId) || 0) + 1);
        m.set(j.timeVisitanteId, (m.get(j.timeVisitanteId) || 0) + 1);
      }
      return m;
    };

    const pendentesByTeam = countPendentes(pendentes);
    const pastUnscoredToDrop = new Set<string>();
    const pastCandidates = pendentes.filter(
      (j) =>
        Boolean(j.dataIso && /^\d{4}-\d{2}-\d{2}/.test(j.dataIso)) &&
        j.dataIso!.slice(0, 10) < todayIso
    );

    for (const cand of pastCandidates) {
      const impM = importMap.get(cand.timeMandanteId);
      const impV = importMap.get(cand.timeVisitanteId);
      if (!impM || !impV) continue;
      const pendM = pendentesByTeam.get(cand.timeMandanteId) || 0;
      const pendV = pendentesByTeam.get(cand.timeVisitanteId) || 0;
      if (
        (Number(impM.jogos) || 0) + pendM > totalJogosPorTime &&
        (Number(impV.jogos) || 0) + pendV > totalJogosPorTime
      ) {
        pastUnscoredToDrop.add(cand.id);
        pendentesByTeam.set(cand.timeMandanteId, Math.max(0, pendM - 1));
        pendentesByTeam.set(cand.timeVisitanteId, Math.max(0, pendV - 1));
      }
    }

    if (pastUnscoredToDrop.size > 0) {
      pendentes = pendentes.filter((j) => !pastUnscoredToDrop.has(j.id));
    }
  }

  return pendentes;
}

export function validarClassificacaoImportadaSimulacao(params: {
  times: TimeCampeonato[];
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  jogosPendentes: Jogo[];
}): ValidacaoBaseImportadaResultado {
  const { times, classificacaoImportada, jogosPendentes } = params;
  const expectedTotalJogos = Math.max(0, (times.length - 1) * 2);

  if (!classificacaoImportada || classificacaoImportada.length === 0) {
    return { valida: true, expectedTotalJogos, detalhesPorTime: [] };
  }

  const importMap = new Map(classificacaoImportada.map((c) => [c.timeId, c]));
  const pendentesPorTime = new Map<string, number>();
  for (const j of jogosPendentes) {
    pendentesPorTime.set(j.timeMandanteId, (pendentesPorTime.get(j.timeMandanteId) || 0) + 1);
    pendentesPorTime.set(j.timeVisitanteId, (pendentesPorTime.get(j.timeVisitanteId) || 0) + 1);
  }

  let valida = true;
  const detalhesPorTime = times.map((t) => {
    const imp = importMap.get(t.id);
    const jogosImportados = imp ? Number(imp.jogos) || 0 : 0;
    const jogosPendentesTime = pendentesPorTime.get(t.id) || 0;
    const soma = jogosImportados + jogosPendentesTime;
    if (!imp || soma !== expectedTotalJogos) {
      valida = false;
    }
    return {
      timeId: t.id,
      nomeTime: t.nomeTime,
      jogosImportados,
      jogosPendentes: jogosPendentesTime,
      soma,
      esperado: expectedTotalJogos,
    };
  });

  return { valida, expectedTotalJogos, detalhesPorTime };
}

function obterPlacarJogoEmAndamentoBase(
  jogo: Jogo,
  eventos: JogoEvento[],
  sumulas: SumulaJogo[]
): { mandante: number; visitante: number } {
  const jogoEventos = eventos.filter((ev) => ev.jogoId === jogo.id);
  const sumula = sumulas.find((s) => s.jogoId === jogo.id);
  const sumulaIniciada = isSumulaIniciadaOuEncerrada(sumula);
  if (
    hasNumericScoreValue(jogo.placarMandante) &&
    hasNumericScoreValue(jogo.placarVisitante) &&
    jogoEventos.length === 0
  ) {
    return { mandante: jogo.placarMandante!, visitante: jogo.placarVisitante! };
  }
  if (jogoEventos.length > 0 || sumulaIniciada) {
    return calcularPlacarPorEventos(jogo, jogoEventos);
  }
  if (hasNumericScoreValue(jogo.placarMandante) && hasNumericScoreValue(jogo.placarVisitante)) {
    return { mandante: jogo.placarMandante!, visitante: jogo.placarVisitante! };
  }
  return calcularPlacarPorEventos(jogo, jogoEventos);
}

function extrairCartoesPorTime(
  times: TimeCampeonato[],
  jogos: Jogo[],
  eventos: JogoEvento[]
): Record<string, { vermelhos: number; amarelos: number }> {
  const validJogoIds = new Set(
    jogos
      .filter((j) => j.fase !== 'final' && String(j.status || '').toLowerCase() !== 'cancelado')
      .map((j) => j.id)
  );
  const map: Record<string, { vermelhos: number; amarelos: number }> = {};
  for (const t of times) {
    map[t.id] = { vermelhos: 0, amarelos: 0 };
  }
  for (const ev of eventos) {
    if (!validJogoIds.has(ev.jogoId)) continue;
    const entry = map[ev.timeId];
    if (!entry) continue;
    if (ev.tipo === 'vermelho') entry.vermelhos += 1;
    if (ev.tipo === 'amarelo') entry.amarelos += 1;
  }
  return map;
}

// Ordenação com os mesmos 8 critérios oficiais do campeonato
export function rankearSimulado(params: {
  times: TimeCampeonato[];
  partidasComPlacar: PartidaPlacar[];
  cartoesPorTime: Record<string, { vermelhos: number; amarelos: number }>;
  baseImportada?: ClassificacaoImportadaItem[] | null;
}): {
  sorted: AcumuladoTime[];
  explicacoesDesempate: string[];
} {
  const { times, partidasComPlacar, cartoesPorTime, baseImportada } = params;
  const importMap = baseImportada
    ? new Map(baseImportada.map((item) => [item.timeId, item]))
    : null;

  const statsMap = new Map<string, AcumuladoTime>();
  for (const t of times) {
    const imp = importMap?.get(t.id);
    const cards = cartoesPorTime[t.id] || { vermelhos: 0, amarelos: 0 };
    const gp = imp?.golsPro ?? 0;
    const gc = imp?.golsContra ?? 0;
    statsMap.set(t.id, {
      time: t,
      pontos: imp?.pontos ?? 0,
      jogos: imp?.jogos ?? 0,
      vitorias: imp?.vitorias ?? 0,
      empates: imp?.empates ?? 0,
      derrotas: imp?.derrotas ?? 0,
      golsPro: gp,
      golsContra: gc,
      saldoGols: gp - gc,
      cartoesVermelhos: cards.vermelhos,
      cartoesAmarelos: cards.amarelos,
      resultados: [],
    });
  }

  for (const p of partidasComPlacar) {
    const m = statsMap.get(p.timeMandanteId);
    const v = statsMap.get(p.timeVisitanteId);
    if (!m || !v) continue;

    m.jogos += 1;
    v.jogos += 1;
    m.golsPro += p.gM;
    m.golsContra += p.gV;
    v.golsPro += p.gV;
    v.golsContra += p.gM;
    m.saldoGols = m.golsPro - m.golsContra;
    v.saldoGols = v.golsPro - v.golsContra;

    if (p.gM > p.gV) {
      m.pontos += 3;
      m.vitorias += 1;
      v.derrotas += 1;
      m.resultados.push('V');
      v.resultados.push('D');
    } else if (p.gM < p.gV) {
      v.pontos += 3;
      v.vitorias += 1;
      m.derrotas += 1;
      v.resultados.push('V');
      m.resultados.push('D');
    } else {
      m.pontos += 1;
      v.pontos += 1;
      m.empates += 1;
      v.empates += 1;
      m.resultados.push('E');
      v.resultados.push('E');
    }
  }

  const compararConfrontoDireto = (idA: string, idB: string): number => {
    let ptsA = 0;
    let ptsB = 0;
    let sgA = 0;
    let sgB = 0;
    let gpA = 0;
    let gpB = 0;

    for (const p of partidasComPlacar) {
      const aMand = p.timeMandanteId === idA && p.timeVisitanteId === idB;
      const bMand = p.timeMandanteId === idB && p.timeVisitanteId === idA;
      if (!aMand && !bMand) continue;
      const gA = aMand ? p.gM : p.gV;
      const gB = aMand ? p.gV : p.gM;
      gpA += gA;
      gpB += gB;
      sgA += gA - gB;
      sgB += gB - gA;
      if (gA > gB) ptsA += 3;
      else if (gB > gA) ptsB += 3;
      else {
        ptsA += 1;
        ptsB += 1;
      }
    }

    if (ptsA !== ptsB) return ptsB - ptsA;
    if (sgA !== sgB) return sgB - sgA;
    if (gpA !== gpB) return gpB - gpA;
    return 0;
  };

  const lista = Array.from(statsMap.values());
  const contarEmpatados = (pontos: number, vitorias: number) =>
    lista.filter((item) => item.pontos === pontos && item.vitorias === vitorias).length;

  const sorted = [...lista].sort((a, b) => {
    if (a.pontos !== b.pontos) return b.pontos - a.pontos;
    if (a.vitorias !== b.vitorias) return b.vitorias - a.vitorias;

    if (contarEmpatados(a.pontos, a.vitorias) === 2) {
      const cd = compararConfrontoDireto(a.time.id, b.time.id);
      if (cd !== 0) return cd;
    }

    if (a.saldoGols !== b.saldoGols) return b.saldoGols - a.saldoGols;
    if (a.golsPro !== b.golsPro) return b.golsPro - a.golsPro;
    if (a.cartoesVermelhos !== b.cartoesVermelhos) {
      return a.cartoesVermelhos - b.cartoesVermelhos;
    }
    if (a.cartoesAmarelos !== b.cartoesAmarelos) {
      return a.cartoesAmarelos - b.cartoesAmarelos;
    }
    return a.time.slotNumero - b.time.slotNumero;
  });

  const explicacoesDesempate: string[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (a.pontos !== b.pontos) continue;

    let motivo = 'Sorteio / Ordem do grupo';
    if (a.vitorias !== b.vitorias) {
      motivo = `Vitórias (${a.vitorias} × ${b.vitorias})`;
    } else if (
      contarEmpatados(a.pontos, a.vitorias) === 2 &&
      compararConfrontoDireto(a.time.id, b.time.id) !== 0
    ) {
      motivo = 'Confronto direto';
    } else if (a.saldoGols !== b.saldoGols) {
      motivo = `Saldo de gols (${a.saldoGols >= 0 ? `+${a.saldoGols}` : a.saldoGols} × ${
        b.saldoGols >= 0 ? `+${b.saldoGols}` : b.saldoGols
      })`;
    } else if (a.golsPro !== b.golsPro) {
      motivo = `Gols pró (${a.golsPro} × ${b.golsPro})`;
    } else if (a.cartoesVermelhos !== b.cartoesVermelhos) {
      motivo = `Menos vermelhos (${a.cartoesVermelhos} × ${b.cartoesVermelhos})`;
    } else if (a.cartoesAmarelos !== b.cartoesAmarelos) {
      motivo = `Menos amarelos (${a.cartoesAmarelos} × ${b.cartoesAmarelos})`;
    }

    explicacoesDesempate.push(
      `${i + 1}º ${a.time.nomeTime} à frente de ${i + 2}º ${b.time.nomeTime} (${a.pontos} pts) por ${motivo}.`
    );
  }

  return { sorted, explicacoesDesempate };
}

function contarPendentesPorTime(jogosPendentes: Jogo[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const j of jogosPendentes) {
    map.set(j.timeMandanteId, (map.get(j.timeMandanteId) || 0) + 1);
    map.set(j.timeVisitanteId, (map.get(j.timeVisitanteId) || 0) + 1);
  }
  return map;
}

function montarLinhasSimuladas(params: {
  sorted: AcumuladoTime[];
  timesCount: number;
  oficialPosByTimeId?: Map<string, number>;
  pendingOpenByTeam?: Map<string, number>;
}): LinhaSimulada[] {
  const { sorted, timesCount, oficialPosByTimeId, pendingOpenByTeam } = params;
  const totalJogosPorTime = Math.max(0, (timesCount - 1) * 2);
  const segundo = sorted[VAGAS_CLASSIFICACAO - 1];
  const todosEncerrados =
    totalJogosPorTime > 0 &&
    (pendingOpenByTeam
      ? sorted.every((s) => (pendingOpenByTeam.get(s.time.id) ?? 0) === 0)
      : sorted.every((s) => s.jogos >= totalJogosPorTime));

  return sorted.map((row, idx) => {
    const jogosRestantes = pendingOpenByTeam
      ? pendingOpenByTeam.get(row.time.id) ?? 0
      : Math.max(0, totalJogosPorTime - row.jogos);
    const pontosMaxPossiveis = row.pontos + jogosRestantes * 3;
    let statusVaga: StatusClassificacao = 'na_briga';

    if (totalJogosPorTime > 0) {
      if (todosEncerrados) {
        statusVaga = idx < VAGAS_CLASSIFICACAO ? 'classificado' : 'eliminado';
      } else {
        const podemPassar = sorted.filter((other) => {
          if (other.time.id === row.time.id) return false;
          const restOther = pendingOpenByTeam
            ? pendingOpenByTeam.get(other.time.id) ?? 0
            : Math.max(0, totalJogosPorTime - other.jogos);
          return other.pontos + restOther * 3 >= row.pontos;
        }).length;

        if (idx < VAGAS_CLASSIFICACAO && podemPassar < VAGAS_CLASSIFICACAO) {
          statusVaga = 'classificado';
        } else if (segundo && pontosMaxPossiveis < segundo.pontos) {
          statusVaga = 'eliminado';
        }
      }
    }

    const posSim = idx + 1;
    const posOf = oficialPosByTimeId?.get(row.time.id) ?? posSim;

    return {
      time: row.time,
      pontos: row.pontos,
      jogos: row.jogos,
      vitorias: row.vitorias,
      empates: row.empates,
      derrotas: row.derrotas,
      golsPro: row.golsPro,
      golsContra: row.golsContra,
      saldoGols: row.saldoGols,
      cartoesVermelhos: row.cartoesVermelhos,
      cartoesAmarelos: row.cartoesAmarelos,
      ultimos5: row.resultados.slice(-5),
      statusVaga,
      aproveitamento: calcularAproveitamentoPct(row.pontos, row.jogos),
      posicaoOficial: posOf,
      posicaoSimulada: posSim,
      diffPosicao: posOf - posSim,
      jogosRestantes,
      pontosMaxPossiveis,
    };
  });
}

interface ModeloForcaPoisson {
  mediaGolsPorTime: number;
  ataque: Record<string, number>;
  defesa: Record<string, number>;
  forca: Record<string, ForcaTimeAnalise>;
  considerarMando: boolean;
}

function buildModeloForcaPoisson(
  linhasBase: LinhaSimulada[],
  mediaGolsLiga: number,
  considerarMando: boolean
): ModeloForcaPoisson {
  const mediaGolsPorTime = Math.max(0.4, mediaGolsLiga / 2);
  const priorJogos = 3;
  const ataque: Record<string, number> = {};
  const defesa: Record<string, number> = {};
  const forca: Record<string, ForcaTimeAnalise> = {};

  const corteG2 = linhasBase[VAGAS_CLASSIFICACAO - 1]?.pontos ?? 0;

  for (const l of linhasBase) {
    const atk =
      l.jogos <= 0
        ? 1
        : (l.golsPro + priorJogos * mediaGolsPorTime) /
          (l.jogos * mediaGolsPorTime + priorJogos * mediaGolsPorTime);
    const def =
      l.jogos <= 0
        ? 1
        : (l.golsContra + priorJogos * mediaGolsPorTime) /
          (l.jogos * mediaGolsPorTime + priorJogos * mediaGolsPorTime);

    ataque[l.time.id] = atk;
    defesa[l.time.id] = def;

    const aprov = l.aproveitamento ?? 50;
    const formaBruta =
      l.ultimos5.length > 0
        ? (l.ultimos5.reduce((acc, r) => acc + (r === 'V' ? 3 : r === 'E' ? 1 : 0), 0) /
            (l.ultimos5.length * 3)) *
          100
        : aprov;
    const formaRecentePct = Math.round((formaBruta * 0.75 + aprov * 0.25) * 10) / 10;

    const saldoPorJogo = l.jogos > 0 ? l.saldoGols / l.jogos : 0;
    const saldoNorm = clampNum(50 + saldoPorJogo * 15, 10, 95);
    const netPoissonNorm = clampNum(50 + (atk - def) * 35, 10, 95);

    const rawForca =
      0.45 * aprov + 0.25 * formaRecentePct + 0.2 * saldoNorm + 0.1 * netPoissonNorm;
    const pesoAmostra = Math.min(1, l.jogos / 3);
    const indiceForca = Math.round((50 * (1 - pesoAmostra) + rawForca * pesoAmostra) * 10) / 10;

    const nivelRotulo: ForcaTimeAnalise['nivelRotulo'] =
      indiceForca >= 68
        ? 'Muito forte'
        : indiceForca >= 54
        ? 'Forte'
        : indiceForca >= 42
        ? 'Equilibrado'
        : 'Em recuperação';

    const outrosPodemPassar = linhasBase.filter(
      (o) => o.time.id !== l.time.id && o.pontosMaxPossiveis >= l.pontos
    ).length;
    const outrosJaAcima = linhasBase.filter(
      (o) => o.time.id !== l.time.id && o.pontos > l.pontosMaxPossiveis
    ).length;

    let urgenciaG2 = 50;
    let urgenciaRotulo: ForcaTimeAnalise['urgenciaRotulo'] = 'Moderada';
    if (outrosPodemPassar < VAGAS_CLASSIFICACAO) {
      urgenciaG2 = 15;
      urgenciaRotulo = 'Garantido';
    } else if (outrosJaAcima >= VAGAS_CLASSIFICACAO) {
      urgenciaG2 = 10;
      urgenciaRotulo = 'Remota';
    } else {
      const distanciaCorte = Math.abs(l.pontos - corteG2);
      const escassezBonus = l.jogosRestantes <= 1 ? 18 : l.jogosRestantes === 2 ? 12 : 6;
      urgenciaG2 = Math.round(clampNum(78 - distanciaCorte * 7 + escassezBonus, 30, 98));
      urgenciaRotulo =
        urgenciaG2 >= 78 ? 'Decisiva' : urgenciaG2 >= 55 ? 'Alta' : 'Moderada';
    }

    forca[l.time.id] = {
      timeId: l.time.id,
      indiceForca,
      nivelRotulo,
      aproveitamentoPct: Math.round(aprov * 10) / 10,
      formaRecentePct,
      saldoPorJogo: Math.round(saldoPorJogo * 100) / 100,
      ataqueRelativo: Math.round(atk * 100) / 100,
      defesaRelativa: Math.round(def * 100) / 100,
      urgenciaG2,
      urgenciaRotulo,
    };
  }

  return { mediaGolsPorTime, ataque, defesa, forca, considerarMando };
}

function getLambdasJogo(
  modelo: ModeloForcaPoisson,
  mandanteId: string,
  visitanteId: string
): { lambdaM: number; lambdaV: number } {
  const atkM = modelo.ataque[mandanteId] ?? 1;
  const defV = modelo.defesa[visitanteId] ?? 1;
  const atkV = modelo.ataque[visitanteId] ?? 1;
  const defM = modelo.defesa[mandanteId] ?? 1;

  const forcaM = modelo.forca[mandanteId]?.indiceForca ?? 50;
  const forcaV = modelo.forca[visitanteId]?.indiceForca ?? 50;
  const urgM = modelo.forca[mandanteId]?.urgenciaG2 ?? 50;
  const urgV = modelo.forca[visitanteId]?.urgenciaG2 ?? 50;

  // Ajuste moderado pelo índice composto de força e pressão por classificação
  const adjForcaM = clampNum(Math.exp((forcaM - forcaV) / 160), 0.78, 1.28);
  const adjForcaV = clampNum(Math.exp((forcaV - forcaM) / 160), 0.78, 1.28);
  const adjUrgM = 1 + (urgM - 50) * 0.001;
  const adjUrgV = 1 + (urgV - 50) * 0.001;

  const fatorM = modelo.considerarMando ? 1.07 : 1.0;
  const fatorV = modelo.considerarMando ? 0.93 : 1.0;

  return {
    lambdaM: clampNum(
      modelo.mediaGolsPorTime * atkM * defV * adjForcaM * adjUrgM * fatorM,
      0.22,
      5.2
    ),
    lambdaV: clampNum(
      modelo.mediaGolsPorTime * atkV * defM * adjForcaV * adjUrgV * fatorV,
      0.22,
      5.2
    ),
  };
}

function poissonPmfArray(lambda: number, maxGoals = 10): number[] {
  const probs: number[] = [];
  let term = Math.exp(-lambda);
  probs.push(term);
  for (let k = 1; k <= maxGoals; k++) {
    term = (term * lambda) / k;
    probs.push(term);
  }
  const sum = probs.reduce((a, b) => a + b, 0);
  if (sum > 0) {
    for (let k = 0; k < probs.length; k++) {
      probs[k] /= sum;
    }
  }
  return probs;
}

export function calcularProbabilidadeConfronto(params: {
  jogo: Jogo;
  modelo: ModeloForcaPoisson;
  teamMap: Map<string, TimeCampeonato>;
}): ProbabilidadeConfronto {
  const { jogo, modelo, teamMap } = params;
  const { lambdaM, lambdaV } = getLambdasJogo(
    modelo,
    jogo.timeMandanteId,
    jogo.timeVisitanteId
  );

  const pmfM = poissonPmfArray(lambdaM, 10);
  const pmfV = poissonPmfArray(lambdaV, 10);

  let pM = 0;
  let pE = 0;
  let pV = 0;
  for (let i = 0; i < pmfM.length; i++) {
    for (let j = 0; j < pmfV.length; j++) {
      const joint = pmfM[i] * pmfV[j];
      if (i > j) pM += joint;
      else if (i === j) pE += joint;
      else pV += joint;
    }
  }

  const total = pM + pE + pV || 1;
  let pctM = Math.round(((pM / total) * 100) * 10) / 10;
  let pctE = Math.round(((pE / total) * 100) * 10) / 10;
  let pctV = Math.round(((pV / total) * 100) * 10) / 10;

  // Garante soma exata 100.0% ajustando o maior componente
  const diff = Math.round((100 - (pctM + pctE + pctV)) * 10) / 10;
  if (diff !== 0) {
    if (pctM >= pctE && pctM >= pctV) pctM = Math.round((pctM + diff) * 10) / 10;
    else if (pctV >= pctE && pctV >= pctM) pctV = Math.round((pctV + diff) * 10) / 10;
    else pctE = Math.round((pctE + diff) * 10) / 10;
  }

  const forcaM = modelo.forca[jogo.timeMandanteId]?.indiceForca ?? 50;
  const forcaV = modelo.forca[jogo.timeVisitanteId]?.indiceForca ?? 50;
  const urgM = modelo.forca[jogo.timeMandanteId]?.urgenciaG2 ?? 50;
  const urgV = modelo.forca[jogo.timeVisitanteId]?.urgenciaG2 ?? 50;

  const spread = Math.abs(pctM - pctV);
  const dificuldadeIndice = Math.round(clampNum(100 - spread, 15, 100));
  const favNome =
    pctM >= pctV
      ? teamMap.get(jogo.timeMandanteId)?.sigla ||
        teamMap.get(jogo.timeMandanteId)?.nomeTime ||
        'Mandante'
      : teamMap.get(jogo.timeVisitanteId)?.sigla ||
        teamMap.get(jogo.timeVisitanteId)?.nomeTime ||
        'Visitante';

  let dificuldadeRotulo = 'Muito equilibrado';
  if (spread <= 10) dificuldadeRotulo = 'Muito equilibrado';
  else if (spread <= 22) dificuldadeRotulo = `Equilibrado · leve ${favNome}`;
  else if (spread <= 38) dificuldadeRotulo = `Favorito: ${favNome}`;
  else dificuldadeRotulo = `Forte favorito: ${favNome}`;

  const confrontoDiretoG2 = urgM >= 45 && urgV >= 45;

  return {
    jogoId: jogo.id,
    mandanteId: jogo.timeMandanteId,
    visitanteId: jogo.timeVisitanteId,
    probMandantePct: pctM,
    probEmpatePct: pctE,
    probVisitantePct: pctV,
    lambdaMandante: Math.round(lambdaM * 100) / 100,
    lambdaVisitante: Math.round(lambdaV * 100) / 100,
    forcaMandante: forcaM,
    forcaVisitante: forcaV,
    dificuldadeIndice,
    dificuldadeRotulo,
    confrontoDiretoG2,
  };
}

// Constrói o cenário base oficial + jogos simulados manualmente pelo usuário
export function buildSimulacaoSnapshot(params: {
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  simulados: SimulacaoEstadoMapa;
  incluirEmAndamento?: boolean;
  considerarMando?: boolean;
  todayIso?: string;
  votosCraque?: VotoCraque[];
  golsLegacy?: GolRegistro[];
}): SimulacaoSnapshot {
  const {
    times,
    jogos,
    eventos,
    sumulas,
    classificacaoImportada,
    simulados,
    incluirEmAndamento = true,
    considerarMando = false,
    todayIso = getTodayIsoLocal(),
    votosCraque,
    golsLegacy,
  } = params;
  const usandoBaseImportada = Boolean(classificacaoImportada && classificacaoImportada.length > 0);

  const { jogosUnicos, duplicadosIgnoradosCount } =
    deduplicarJogosClassificatoriosSimulacao(jogos, eventos, sumulas);

  const sumulaByJogo = new Map(sumulas.map((s) => [s.jogoId, s]));

  const jogosRestantes = getJogosPendentesSimulacao(jogos, eventos, sumulas, {
    times,
    votosCraque,
    golsLegacy,
    classificacaoImportada,
    todayIso,
  });
  const pendentesSet = new Set(jogosRestantes.map((j) => j.id));

  const isJogoFinalizadoEfetivo = (j: Jogo): boolean => {
    if (isStatusEncerradoOuCancelado(j.status) && j.status !== 'cancelado') return true;
    const sum = sumulaByJogo.get(j.id);
    if (sum?.encerrada) return true;
    if (
      j.status !== 'em_andamento' &&
      hasNumericScoreValue(j.placarMandante) &&
      hasNumericScoreValue(j.placarVisitante)
    ) {
      return true;
    }
    return false;
  };

  const jogosFinalizadosBase = jogosUnicos.filter((j) => isJogoFinalizadoEfetivo(j));
  const finalizadosSet = new Set(jogosFinalizadosBase.map((j) => j.id));

  const jogosEmAndamentoBase: JogoEmAndamentoBaseInfo[] = jogosUnicos
    .filter(
      (j) =>
        !finalizadosSet.has(j.id) &&
        !pendentesSet.has(j.id) &&
        !isConfrontoJaRealizadoUltimoSabado(j, times) &&
        (j.status === 'em_andamento' ||
          eventos.some((ev) => ev.jogoId === j.id) ||
          isSumulaIniciadaOuEncerrada(sumulaByJogo.get(j.id)))
    )
    .map((j) => {
      const placar = obterPlacarJogoEmAndamentoBase(j, eventos, sumulas);
      return {
        jogo: j,
        placarMandante: placar.mandante,
        placarVisitante: placar.visitante,
      };
    });

  const jogosBaseParaCartoes = incluirEmAndamento
    ? [...jogosFinalizadosBase, ...jogosEmAndamentoBase.map((e) => e.jogo)]
    : jogosFinalizadosBase;
  const cartoesPorTime = extrairCartoesPorTime(times, jogosBaseParaCartoes, eventos);

  const partidasBase: PartidaPlacar[] = [];
  if (!usandoBaseImportada) {
    for (const j of jogosFinalizadosBase) {
      const placar =
        obterPlacarEfetivoJogo(j, eventos, sumulas) ||
        (hasNumericScoreValue(j.placarMandante) && hasNumericScoreValue(j.placarVisitante)
          ? { mandante: j.placarMandante!, visitante: j.placarVisitante! }
          : null);
      if (placar) {
        partidasBase.push({
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: placar.mandante,
          gV: placar.visitante,
        });
      }
    }
    if (incluirEmAndamento) {
      for (const em of jogosEmAndamentoBase) {
        partidasBase.push({
          timeMandanteId: em.jogo.timeMandanteId,
          timeVisitanteId: em.jogo.timeVisitanteId,
          gM: em.placarMandante,
          gV: em.placarVisitante,
        });
      }
    }
  }

  const pendingTotalByTeam = contarPendentesPorTime(jogosRestantes);
  const jogosAbertos = jogosRestantes.filter((j) => {
    const s = simulados[j.id];
    return !(
      s &&
      s.placarMandante !== null &&
      s.placarVisitante !== null &&
      Number.isFinite(s.placarMandante) &&
      Number.isFinite(s.placarVisitante)
    );
  });
  const pendingOpenByTeam = contarPendentesPorTime(jogosAbertos);

  const oficialRanked = rankearSimulado({
    times,
    partidasComPlacar: partidasBase,
    cartoesPorTime,
    baseImportada: usandoBaseImportada ? classificacaoImportada : null,
  });
  const linhasOficiais = montarLinhasSimuladas({
    sorted: oficialRanked.sorted,
    timesCount: times.length,
    pendingOpenByTeam: pendingTotalByTeam,
  });
  const oficialPosMap = new Map(linhasOficiais.map((l) => [l.time.id, l.posicaoOficial]));

  const partidasSimuladas: PartidaPlacar[] = [...partidasBase];
  for (const j of jogosRestantes) {
    const sim = simulados[j.id];
    if (
      sim &&
      sim.placarMandante !== null &&
      sim.placarVisitante !== null &&
      Number.isFinite(sim.placarMandante) &&
      Number.isFinite(sim.placarVisitante)
    ) {
      partidasSimuladas.push({
        timeMandanteId: j.timeMandanteId,
        timeVisitanteId: j.timeVisitanteId,
        gM: Math.max(0, Math.min(20, Math.trunc(sim.placarMandante))),
        gV: Math.max(0, Math.min(20, Math.trunc(sim.placarVisitante))),
      });
    }
  }

  const simRanked = rankearSimulado({
    times,
    partidasComPlacar: partidasSimuladas,
    cartoesPorTime,
    baseImportada: usandoBaseImportada ? classificacaoImportada : null,
  });
  const linhasSimuladas = montarLinhasSimuladas({
    sorted: simRanked.sorted,
    timesCount: times.length,
    oficialPosByTimeId: oficialPosMap,
    pendingOpenByTeam,
  });

  // Calcula média real de gols por partida (padrão 2.5 gols/jogo caso não haja jogos)
  const totalGolsLiga = linhasOficiais.reduce((acc, l) => acc + l.golsPro, 0);
  const totalJogosTimes = linhasOficiais.reduce((acc, l) => acc + l.jogos, 0);
  const totalPartidasRealizadas = totalJogosTimes / 2;
  const mediaGolsLiga =
    totalPartidasRealizadas >= 1
      ? Math.max(0.8, Math.min(8, totalGolsLiga / totalPartidasRealizadas))
      : 2.5;

  // Modelo de força & probabilidades por jogo reagindo ao cenário simulado atual
  const modeloSim = buildModeloForcaPoisson(linhasSimuladas, mediaGolsLiga, considerarMando);
  const teamMap = new Map(times.map((t) => [t.id, t]));
  const probabilidadePorJogo: Record<string, ProbabilidadeConfronto> = {};
  for (const j of jogosRestantes) {
    probabilidadePorJogo[j.id] = calcularProbabilidadeConfronto({
      jogo: j,
      modelo: modeloSim,
      teamMap,
    });
  }

  const projecaoAnaliticaPorTime: Record<string, number> = {};
  for (const l of linhasSimuladas) {
    projecaoAnaliticaPorTime[l.time.id] = l.pontos;
  }
  for (const j of jogosAbertos) {
    const prob = probabilidadePorJogo[j.id];
    if (!prob) continue;
    const expM = (prob.probMandantePct / 100) * 3 + (prob.probEmpatePct / 100) * 1;
    const expV = (prob.probVisitantePct / 100) * 3 + (prob.probEmpatePct / 100) * 1;
    projecaoAnaliticaPorTime[j.timeMandanteId] =
      (projecaoAnaliticaPorTime[j.timeMandanteId] ?? 0) + expM;
    projecaoAnaliticaPorTime[j.timeVisitanteId] =
      (projecaoAnaliticaPorTime[j.timeVisitanteId] ?? 0) + expV;
  }
  for (const tid of Object.keys(projecaoAnaliticaPorTime)) {
    projecaoAnaliticaPorTime[tid] = Math.round(projecaoAnaliticaPorTime[tid] * 10) / 10;
  }

  return {
    linhasOficiais,
    linhasSimuladas,
    explicacoesDesempate: simRanked.explicacoesDesempate,
    usandoBaseImportada,
    jogosRestantes,
    jogosFinalizadosBase,
    jogosEmAndamentoBase,
    duplicadosIgnoradosCount,
    incluirEmAndamento,
    jogosPassadoSemResultadoIds: [],
    mediaGolsLiga,
    forcaPorTime: modeloSim.forca,
    probabilidadePorJogo,
    projecaoAnaliticaPorTime,
  };
}

function createScenarioSeed(
  linhasSimuladas: LinhaSimulada[],
  jogosAbertos: Jogo[],
  considerarMando: boolean
): number {
  const key = [
    linhasSimuladas.map((l) => `${l.time.id}:${l.pontos}:${l.golsPro}:${l.golsContra}`).join('|'),
    jogosAbertos.map((j) => j.id).join(','),
    considerarMando ? 'm1' : 'm0',
  ].join('#');
  return hashSeedString(key);
}

function summarizeMonteCarlo(params: {
  times: TimeCampeonato[];
  linhasAtuais: LinhaSimulada[];
  jogosAbertosCount: number;
  iteracoesFeitas: number;
  concluido: boolean;
  posCounts: Record<string, number[]>;
  classCounts: Record<string, number>;
  firstCounts: Record<string, number>;
  secondCounts: Record<string, number>;
  posSum: Record<string, number>;
  ptsSamples: Record<string, number[]>;
  ptsGlobalSamples: Record<number, { total: number; classificou: number }>;
  maxPontosObservado: number;
}): MonteCarloResultado {
  const {
    times,
    linhasAtuais,
    jogosAbertosCount,
    iteracoesFeitas,
    concluido,
    posCounts,
    classCounts,
    firstCounts,
    secondCounts,
    posSum,
    ptsSamples,
    ptsGlobalSamples,
    maxPontosObservado,
  } = params;

  const n = Math.max(1, iteracoesFeitas);
  const porTime: Record<string, TimeProbabilidade> = {};

  for (const linha of linhasAtuais) {
    const tid = linha.time.id;
    const outrosPodemPassar = linhasAtuais.filter(
      (o) => o.time.id !== tid && o.pontosMaxPossiveis >= linha.pontos
    ).length;
    const outrosJaAcima = linhasAtuais.filter(
      (o) => o.time.id !== tid && o.pontos > linha.pontosMaxPossiveis
    ).length;

    const rawClassPct = (classCounts[tid] / n) * 100;
    const deterministico = jogosAbertosCount === 0;

    const matematicamenteGarantido =
      outrosPodemPassar < VAGAS_CLASSIFICACAO || (deterministico && rawClassPct >= 99.99);
    const matematicamenteEliminado =
      outrosJaAcima >= VAGAS_CLASSIFICACAO || (deterministico && rawClassPct <= 0.01);

    let displayClassificar: string;
    let probClassificarRaw: number;
    if (matematicamenteGarantido) {
      displayClassificar = '100%';
      probClassificarRaw = 100;
    } else if (matematicamenteEliminado) {
      displayClassificar = '0%';
      probClassificarRaw = 0;
    } else if (rawClassPct <= 0) {
      displayClassificar = '< 0.1%';
      probClassificarRaw = 0.1;
    } else if (rawClassPct >= 100) {
      displayClassificar = '99.9%';
      probClassificarRaw = 99.9;
    } else {
      const clamped = Math.min(99.9, Math.max(0.1, rawClassPct));
      displayClassificar = `${clamped.toFixed(1)}%`;
      probClassificarRaw = Math.round(clamped * 10) / 10;
    }

    const samples = [...ptsSamples[tid]].sort((a, b) => a - b);
    const ptsSum = samples.reduce((acc, v) => acc + v, 0);
    const mid = Math.floor(samples.length / 2);
    const mediana =
      samples.length === 0
        ? linha.pontos
        : samples.length % 2 === 1
        ? samples[mid]
        : (samples[mid - 1] + samples[mid]) / 2;

    porTime[tid] = {
      timeId: tid,
      probClassificarRaw,
      displayClassificar,
      matematicamenteGarantido,
      matematicamenteEliminado,
      probPrimeiroPct: Math.round(((firstCounts[tid] / n) * 100) * 10) / 10,
      probSegundoPct: Math.round(((secondCounts[tid] / n) * 100) * 10) / 10,
      posicaoMedia: Math.round((posSum[tid] / n) * 100) / 100,
      pontosEsperados: Math.round((ptsSum / n) * 10) / 10,
      pontosMin: samples[0] ?? linha.pontos,
      pontosMediana: Math.round(mediana * 10) / 10,
      pontosMax: samples[samples.length - 1] ?? linha.pontos,
      distribuicaoPosicoes: (posCounts[tid] || Array(times.length).fill(0)).map(
        (c) => Math.round(((c / n) * 100) * 10) / 10
      ),
    };
  }

  const chancePorPontos: ChancePorPontosItem[] = [];
  for (let pts = 0; pts <= maxPontosObservado; pts++) {
    const entry = ptsGlobalSamples[pts];
    if (!entry) {
      chancePorPontos.push({ pontos: pts, amostras: 0, classificou: 0, taxaPct: null });
    } else {
      chancePorPontos.push({
        pontos: pts,
        amostras: entry.total,
        classificou: entry.classificou,
        taxaPct:
          entry.total >= 30
            ? Math.round(((entry.classificou / entry.total) * 100) * 10) / 10
            : null,
      });
    }
  }

  const findCorte = (minTaxa: number): number | null => {
    for (const item of chancePorPontos) {
      if (item.taxaPct !== null && item.taxaPct >= minTaxa) {
        return item.pontos;
      }
    }
    return null;
  };

  return {
    iteracoes: iteracoesFeitas,
    concluido,
    porTime,
    chancePorPontos,
    notaCorte: {
      pct50: findCorte(50),
      pct90: findCorte(90),
      pct99: findCorte(99),
    },
    maxPontosObservado,
  };
}

function buildPartidasPreSimuladasSnapshot(params: {
  snapshot: SimulacaoSnapshot;
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  simulados: SimulacaoEstadoMapa;
}): PartidaPlacar[] {
  const { snapshot, eventos, sumulas, simulados } = params;
  const out: PartidaPlacar[] = [];
  if (!snapshot.usandoBaseImportada) {
    for (const j of snapshot.jogosFinalizadosBase) {
      const p =
        obterPlacarEfetivoJogo(j, eventos, sumulas) ||
        (hasNumericScoreValue(j.placarMandante) && hasNumericScoreValue(j.placarVisitante)
          ? { mandante: j.placarMandante!, visitante: j.placarVisitante! }
          : null);
      if (p) {
        out.push({
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: p.mandante,
          gV: p.visitante,
        });
      }
    }
    if (snapshot.incluirEmAndamento) {
      for (const em of snapshot.jogosEmAndamentoBase) {
        out.push({
          timeMandanteId: em.jogo.timeMandanteId,
          timeVisitanteId: em.jogo.timeVisitanteId,
          gM: em.placarMandante,
          gV: em.placarVisitante,
        });
      }
    }
  }
  for (const j of snapshot.jogosRestantes) {
    const s = simulados[j.id];
    if (
      s &&
      s.placarMandante !== null &&
      s.placarVisitante !== null &&
      Number.isFinite(s.placarMandante) &&
      Number.isFinite(s.placarVisitante)
    ) {
      out.push({
        timeMandanteId: j.timeMandanteId,
        timeVisitanteId: j.timeVisitanteId,
        gM: Math.max(0, Math.min(20, Math.trunc(s.placarMandante))),
        gV: Math.max(0, Math.min(20, Math.trunc(s.placarVisitante))),
      });
    }
  }
  return out;
}

// Executa Monte Carlo Poisson em lotes assíncronos para não travar a interface
export function runMonteCarloSimulacaoAsync(params: {
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  simulados: SimulacaoEstadoMapa;
  considerarMando: boolean;
  incluirEmAndamento?: boolean;
  votosCraque?: VotoCraque[];
  golsLegacy?: GolRegistro[];
  onProgress: (resultado: MonteCarloResultado) => void;
}): () => void {
  const {
    times,
    jogos,
    eventos,
    sumulas,
    classificacaoImportada,
    simulados,
    considerarMando,
    incluirEmAndamento = true,
    votosCraque,
    golsLegacy,
    onProgress,
  } = params;

  const snapshot = buildSimulacaoSnapshot({
    times,
    jogos,
    eventos,
    sumulas,
    classificacaoImportada,
    simulados,
    incluirEmAndamento,
    considerarMando,
    votosCraque,
    golsLegacy,
  });

  const jogosAbertos = snapshot.jogosRestantes.filter((j) => {
    const s = simulados[j.id];
    return !(s && s.placarMandante !== null && s.placarVisitante !== null);
  });

  const basePreSimulada = buildPartidasPreSimuladasSnapshot({
    snapshot,
    eventos,
    sumulas,
    simulados,
  });

  const jogosBaseParaCartoes = incluirEmAndamento
    ? [
        ...snapshot.jogosFinalizadosBase,
        ...snapshot.jogosEmAndamentoBase.map((e) => e.jogo),
      ]
    : snapshot.jogosFinalizadosBase;
  const cartoesPorTime = extrairCartoesPorTime(times, jogosBaseParaCartoes, eventos);
  const hw =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 8;
  const totalIteracoes = jogosAbertos.length === 0 ? 1 : hw <= 4 ? 3000 : 10000;
  const batchSize = 500;

  const modelo = buildModeloForcaPoisson(
    snapshot.linhasSimuladas,
    snapshot.mediaGolsLiga,
    considerarMando
  );
  const rand = mulberry32(
    createScenarioSeed(snapshot.linhasSimuladas, jogosAbertos, considerarMando)
  );

  const posCounts: Record<string, number[]> = {};
  const classCounts: Record<string, number> = {};
  const firstCounts: Record<string, number> = {};
  const secondCounts: Record<string, number> = {};
  const posSum: Record<string, number> = {};
  const ptsSamples: Record<string, number[]> = {};
  const ptsGlobalSamples: Record<number, { total: number; classificou: number }> = {};

  for (const t of times) {
    posCounts[t.id] = Array(times.length).fill(0);
    classCounts[t.id] = 0;
    firstCounts[t.id] = 0;
    secondCounts[t.id] = 0;
    posSum[t.id] = 0;
    ptsSamples[t.id] = [];
  }

  let maxPontosObservado = Math.max(24, ...snapshot.linhasSimuladas.map((l) => l.pontosMaxPossiveis));
  let iteracoesFeitas = 0;
  let cancelled = false;
  let timerId: number | null = null;

  const stepBatch = () => {
    if (cancelled) return;
    const end = Math.min(totalIteracoes, iteracoesFeitas + batchSize);

    for (; iteracoesFeitas < end; iteracoesFeitas++) {
      const partidasIteracao = [...basePreSimulada];
      for (const j of jogosAbertos) {
        const { lambdaM, lambdaV } = getLambdasJogo(modelo, j.timeMandanteId, j.timeVisitanteId);
        partidasIteracao.push({
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: samplePoisson(lambdaM, rand),
          gV: samplePoisson(lambdaV, rand),
        });
      }

      const { sorted } = rankearSimulado({
        times,
        partidasComPlacar: partidasIteracao,
        cartoesPorTime,
        baseImportada: snapshot.usandoBaseImportada ? classificacaoImportada : null,
      });

      for (let posIdx = 0; posIdx < sorted.length; posIdx++) {
        const row = sorted[posIdx];
        const tid = row.time.id;
        posCounts[tid][posIdx] += 1;
        posSum[tid] += posIdx + 1;
        if (posIdx < VAGAS_CLASSIFICACAO) classCounts[tid] += 1;
        if (posIdx === 0) firstCounts[tid] += 1;
        if (posIdx === 1) secondCounts[tid] += 1;
        ptsSamples[tid].push(row.pontos);
        if (row.pontos > maxPontosObservado) maxPontosObservado = row.pontos;

        const bucket = ptsGlobalSamples[row.pontos] || { total: 0, classificou: 0 };
        bucket.total += 1;
        if (posIdx < VAGAS_CLASSIFICACAO) bucket.classificou += 1;
        ptsGlobalSamples[row.pontos] = bucket;
      }
    }

    const concluido = iteracoesFeitas >= totalIteracoes;
    onProgress(
      summarizeMonteCarlo({
        times,
        linhasAtuais: snapshot.linhasSimuladas,
        jogosAbertosCount: jogosAbertos.length,
        iteracoesFeitas,
        concluido,
        posCounts,
        classCounts,
        firstCounts,
        secondCounts,
        posSum,
        ptsSamples,
        ptsGlobalSamples,
        maxPontosObservado,
      })
    );

    if (!concluido && !cancelled) {
      timerId = window.setTimeout(stepBatch, 0);
    }
  };

  timerId = window.setTimeout(stepBatch, 0);

  return () => {
    cancelled = true;
    if (timerId !== null) window.clearTimeout(timerId);
  };
}

// Calcula impacto dos jogos restantes na probabilidade de um time (sob demanda)
export function calcularJogosDecisivosParaTime(params: {
  timeId: string;
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  simulados: SimulacaoEstadoMapa;
  considerarMando: boolean;
  incluirEmAndamento?: boolean;
  votosCraque?: VotoCraque[];
  golsLegacy?: GolRegistro[];
}): JogoDecisivoImpacto[] {
  const {
    timeId,
    times,
    jogos,
    eventos,
    sumulas,
    classificacaoImportada,
    simulados,
    considerarMando,
    incluirEmAndamento = true,
    votosCraque,
    golsLegacy,
  } = params;

  const snapshot = buildSimulacaoSnapshot({
    times,
    jogos,
    eventos,
    sumulas,
    classificacaoImportada,
    simulados,
    incluirEmAndamento,
    considerarMando,
    votosCraque,
    golsLegacy,
  });

  const jogosAbertos = snapshot.jogosRestantes.filter((j) => {
    const s = simulados[j.id];
    return !(s && s.placarMandante !== null && s.placarVisitante !== null);
  });
  if (jogosAbertos.length === 0) return [];

  const jogosBaseParaCartoes = incluirEmAndamento
    ? [
        ...snapshot.jogosFinalizadosBase,
        ...snapshot.jogosEmAndamentoBase.map((e) => e.jogo),
      ]
    : snapshot.jogosFinalizadosBase;
  const cartoesPorTime = extrairCartoesPorTime(times, jogosBaseParaCartoes, eventos);
  const teamMap = new Map(times.map((t) => [t.id, t]));
  const basePartidas = buildPartidasPreSimuladasSnapshot({
    snapshot,
    eventos,
    sumulas,
    simulados,
  });

  const modelo = buildModeloForcaPoisson(
    snapshot.linhasSimuladas,
    snapshot.mediaGolsLiga,
    considerarMando
  );
  const itersPorDesfecho = 1500;

  const simularComDesfechoFixo = (
    targetJogo: Jogo,
    gM: number,
    gV: number,
    salt: string
  ): number => {
    const rand = mulberry32(hashSeedString(`${timeId}:${targetJogo.id}:${salt}`));
    let classificou = 0;
    const outrosAbertos = jogosAbertos.filter((j) => j.id !== targetJogo.id);

    for (let i = 0; i < itersPorDesfecho; i++) {
      const partidas = [
        ...basePartidas,
        {
          timeMandanteId: targetJogo.timeMandanteId,
          timeVisitanteId: targetJogo.timeVisitanteId,
          gM,
          gV,
        },
      ];
      for (const j of outrosAbertos) {
        const { lambdaM, lambdaV } = getLambdasJogo(modelo, j.timeMandanteId, j.timeVisitanteId);
        partidas.push({
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: samplePoisson(lambdaM, rand),
          gV: samplePoisson(lambdaV, rand),
        });
      }
      const { sorted } = rankearSimulado({
        times,
        partidasComPlacar: partidas,
        cartoesPorTime,
        baseImportada: snapshot.usandoBaseImportada ? classificacaoImportada : null,
      });
      const pos = sorted.findIndex((r) => r.time.id === timeId);
      if (pos >= 0 && pos < VAGAS_CLASSIFICACAO) {
        classificou += 1;
      }
    }
    return Math.round(((classificou / itersPorDesfecho) * 100) * 10) / 10;
  };

  const impactos: JogoDecisivoImpacto[] = [];
  for (const j of jogosAbertos) {
    const mandante = teamMap.get(j.timeMandanteId);
    const visitante = teamMap.get(j.timeVisitanteId);
    if (!mandante || !visitante) continue;
    const probSeMandanteVence = simularComDesfechoFixo(j, 2, 0, 'M');
    const probSeEmpate = simularComDesfechoFixo(j, 1, 1, 'E');
    const probSeVisitanteVence = simularComDesfechoFixo(j, 0, 2, 'V');
    const swingMax =
      Math.round(
        (Math.max(probSeMandanteVence, probSeEmpate, probSeVisitanteVence) -
          Math.min(probSeMandanteVence, probSeEmpate, probSeVisitanteVence)) *
          10
      ) / 10;
    impactos.push({
      jogo: j,
      mandante,
      visitante,
      probSeMandanteVence,
      probSeEmpate,
      probSeVisitanteVence,
      swingMax,
    });
  }

  return impactos.sort((a, b) => b.swingMax - a.swingMax);
}

// Calcula melhor e pior cenário plausível + mensagem direta em português
export function calcularCenarioExtremoTime(params: {
  timeId: string;
  times: TimeCampeonato[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  classificacaoImportada?: ClassificacaoImportadaItem[] | null;
  simulados: SimulacaoEstadoMapa;
  notaCorte90?: number | null;
  incluirEmAndamento?: boolean;
  votosCraque?: VotoCraque[];
  golsLegacy?: GolRegistro[];
}): CenarioExtremoTime | null {
  const {
    timeId,
    times,
    jogos,
    eventos,
    sumulas,
    classificacaoImportada,
    simulados,
    notaCorte90,
    incluirEmAndamento = true,
    votosCraque,
    golsLegacy,
  } = params;

  const snapshot = buildSimulacaoSnapshot({
    times,
    jogos,
    eventos,
    sumulas,
    classificacaoImportada,
    simulados,
    incluirEmAndamento,
    votosCraque,
    golsLegacy,
  });

  const linha = snapshot.linhasSimuladas.find((l) => l.time.id === timeId);
  if (!linha) return null;

  const jogosBaseParaCartoes = incluirEmAndamento
    ? [
        ...snapshot.jogosFinalizadosBase,
        ...snapshot.jogosEmAndamentoBase.map((e) => e.jogo),
      ]
    : snapshot.jogosFinalizadosBase;
  const cartoesPorTime = extrairCartoesPorTime(times, jogosBaseParaCartoes, eventos);
  const jogosAbertos = snapshot.jogosRestantes.filter((j) => {
    const s = simulados[j.id];
    return !(s && s.placarMandante !== null && s.placarVisitante !== null);
  });

  const basePartidas = buildPartidasPreSimuladasSnapshot({
    snapshot,
    eventos,
    sumulas,
    simulados,
  });

  // Melhor cenário: time selecionado vence todos (2x0); demais jogos empatam (1x1)
  const melhorPartidas: PartidaPlacar[] = [
    ...basePartidas,
    ...jogosAbertos.map((j) => {
      if (j.timeMandanteId === timeId) {
        return {
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: 2,
          gV: 0,
        };
      }
      if (j.timeVisitanteId === timeId) {
        return {
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: 0,
          gV: 2,
        };
      }
      return {
        timeMandanteId: j.timeMandanteId,
        timeVisitanteId: j.timeVisitanteId,
        gM: 1,
        gV: 1,
      };
    }),
  ];
  const melhorRank = rankearSimulado({
    times,
    partidasComPlacar: melhorPartidas,
    cartoesPorTime,
    baseImportada: snapshot.usandoBaseImportada ? classificacaoImportada : null,
  });
  const melhorIdx = melhorRank.sorted.findIndex((r) => r.time.id === timeId);
  const melhorPosicao = melhorIdx >= 0 ? melhorIdx + 1 : times.length;
  const melhorPontos = melhorRank.sorted[melhorIdx]?.pontos ?? linha.pontos;

  // Pior cenário: time selecionado perde todos (0x2); entre os demais, o melhor colocado atual vence
  const posAtualMap = new Map(snapshot.linhasSimuladas.map((l, i) => [l.time.id, i]));
  const piorPartidas: PartidaPlacar[] = [
    ...basePartidas,
    ...jogosAbertos.map((j) => {
      if (j.timeMandanteId === timeId) {
        return {
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: 0,
          gV: 2,
        };
      }
      if (j.timeVisitanteId === timeId) {
        return {
          timeMandanteId: j.timeMandanteId,
          timeVisitanteId: j.timeVisitanteId,
          gM: 2,
          gV: 0,
        };
      }
      const pM = posAtualMap.get(j.timeMandanteId) ?? 99;
      const pV = posAtualMap.get(j.timeVisitanteId) ?? 99;
      return {
        timeMandanteId: j.timeMandanteId,
        timeVisitanteId: j.timeVisitanteId,
        gM: pM <= pV ? 2 : 0,
        gV: pM <= pV ? 0 : 2,
      };
    }),
  ];
  const piorRank = rankearSimulado({
    times,
    partidasComPlacar: piorPartidas,
    cartoesPorTime,
    baseImportada: snapshot.usandoBaseImportada ? classificacaoImportada : null,
  });
  const piorIdx = piorRank.sorted.findIndex((r) => r.time.id === timeId);
  const piorPosicao = piorIdx >= 0 ? piorIdx + 1 : times.length;
  const piorPontos = piorRank.sorted[piorIdx]?.pontos ?? linha.pontos;

  // Texto simples "O que preciso para me classificar"
  const jogosPropriosAbertos = jogosAbertos.filter(
    (j) => j.timeMandanteId === timeId || j.timeVisitanteId === timeId
  ).length;
  const outrosPodemPassar = snapshot.linhasSimuladas.filter(
    (o) => o.time.id !== timeId && o.pontosMaxPossiveis >= linha.pontos
  ).length;
  const outrosJaAcima = snapshot.linhasSimuladas.filter(
    (o) => o.time.id !== timeId && o.pontos > linha.pontosMaxPossiveis
  ).length;

  let resumoOQuePrecisa: string;
  if (outrosPodemPassar < VAGAS_CLASSIFICACAO) {
    resumoOQuePrecisa = 'Já garantido matematicamente entre os 2 primeiros para a Grande Final!';
  } else if (outrosJaAcima >= VAGAS_CLASSIFICACAO) {
    resumoOQuePrecisa = 'Sem chance matemática de alcançar a zona de classificação (Top 2).';
  } else if (jogosPropriosAbertos === 0) {
    resumoOQuePrecisa =
      'Não tem mais jogos a disputar: depende dos resultados dos concorrentes diretos.';
  } else {
    const alvoPontos =
      notaCorte90 ??
      Math.max(linha.pontos + 3, (snapshot.linhasSimuladas[1]?.pontos ?? 0) + 1);
    const faltaPontos = Math.max(0, alvoPontos - linha.pontos);
    if (faltaPontos === 0) {
      resumoOQuePrecisa = `Com ${linha.pontos} pts já atinge a linha de corte provável; 1 empate nos ${jogosPropriosAbertos} jogo(s) restante(s) consolida a vaga.`;
    } else if (faltaPontos > jogosPropriosAbertos * 3) {
      resumoOQuePrecisa = `Precisa vencer os ${jogosPropriosAbertos} jogo(s) restante(s) e torcer por tropeço de quem está no Top 2.`;
    } else {
      const vitoriasMin = Math.ceil(faltaPontos / 3);
      resumoOQuePrecisa = `Precisa somar cerca de ${faltaPontos} pt(s) (aprox. ${vitoriasMin} vitória(s)) nos próximos ${jogosPropriosAbertos} jogo(s).`;
    }
  }

  return {
    timeId,
    melhorPosicao,
    melhorPontos,
    piorPosicao,
    piorPontos,
    resumoOQuePrecisa,
  };
}

// Gera placares aleatórios coerentes via Poisson para os jogos ainda não travados
export function sortearJogosRestantesSimulados(params: {
  snapshot: SimulacaoSnapshot;
  simuladosAtuais: SimulacaoEstadoMapa;
  considerarMando: boolean;
}): SimulacaoEstadoMapa {
  const { snapshot, simuladosAtuais, considerarMando } = params;
  const modelo = buildModeloForcaPoisson(
    snapshot.linhasOficiais,
    snapshot.mediaGolsLiga,
    considerarMando
  );
  const rand = mulberry32(Date.now() >>> 0);
  const next: SimulacaoEstadoMapa = { ...simuladosAtuais };

  for (const j of snapshot.jogosRestantes) {
    const atual = next[j.id];
    if (atual?.travado) continue;
    const { lambdaM, lambdaV } = getLambdasJogo(modelo, j.timeMandanteId, j.timeVisitanteId);
    next[j.id] = {
      placarMandante: samplePoisson(lambdaM, rand),
      placarVisitante: samplePoisson(lambdaV, rand),
      travado: false,
    };
  }
  return next;
}

export function gerarTextoResumoSimulacao(params: {
  campeonatoRotulo: string;
  linhasSimuladas: LinhaSimulada[];
  monteCarlo: MonteCarloResultado | null;
  projecaoAnaliticaPorTime?: Record<string, number>;
}): string {
  const { campeonatoRotulo, linhasSimuladas, monteCarlo, projecaoAnaliticaPorTime } = params;
  const header = `SIMULAÇÃO · BABA DA CHÁCARA (${campeonatoRotulo})\nEsta é uma simulação — não altera a tabela oficial.\n`;
  const linhas = linhasSimuladas.map((l, idx) => {
    const prob = monteCarlo?.porTime[l.time.id];
    const projVal = prob?.pontosEsperados ?? projecaoAnaliticaPorTime?.[l.time.id];
    const probStr = prob ? ` · Chance G2: ${prob.displayClassificar}` : '';
    const projStr = projVal !== undefined ? ` · Proj: ${projVal.toFixed(1)}` : '';
    const sgStr = l.saldoGols >= 0 ? `+${l.saldoGols}` : String(l.saldoGols);
    return `${idx + 1}º ${l.time.nomeTime} — ${l.pontos} pts (${l.jogos}J, ${l.vitorias}V, GP ${l.golsPro}, GC ${l.golsContra}, SG ${sgStr}, Aprov ${formatarAproveitamento(l.aproveitamento)}, Máx ${l.pontosMaxPossiveis}${projStr})${probStr}`;
  });
  return `${header}\n${linhas.join('\n')}`;
}
