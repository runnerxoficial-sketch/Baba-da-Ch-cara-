import {
  Associado,
  CampeaoElencoItem,
  CampeaoHistorico,
  Campeonato,
  ClassificacaoImportadaItem,
  ClassificacaoLinha,
  ClubStoreState,
  DisciplinaConfig,
  ElencoJogador,
  GolRegistro,
  Jogo,
  JogoEvento,
  LinhaEscalacaoItem,
  RecopaEdicao,
  ResultadoCurto,
  RevelacaoRodada,
  StatusClassificacao,
  SumulaJogo,
  TimeCampeonato,
  VotoCapitaoRodada,
  VotoCraque,
  ZonaCampo,
} from '../types/club';

export const RODADA_SELECAO_CAMPEONATO = 50;

export function chaveCanonicaJogo(
  jogo: Pick<Jogo, 'fase' | 'rodada' | 'timeMandanteId' | 'timeVisitanteId'> & {
    id?: string;
    manualExtra?: boolean;
  }
): string {
  if (jogo.manualExtra && jogo.id) {
    return `manual::${jogo.id}`;
  }
  const fase = jogo.fase || 'turno';
  const rodada = Math.trunc(Number(jogo.rodada) || 1);
  if (fase === 'final') {
    return `final::${rodada}`;
  }
  const teams = [String(jogo.timeMandanteId || ''), String(jogo.timeVisitanteId || '')].sort();
  return `${fase}::${rodada}::${teams[0]}::${teams[1]}`;
}

export function resolveCanonicalJogoId(jogoId: string, jogos: Jogo[]): string {
  const direct = jogos.find((j) => j.id === jogoId);
  if (!direct) return jogoId;
  const canonicalKey = chaveCanonicaJogo(direct);
  const sameKey = jogos.filter((j) => chaveCanonicaJogo(j) === canonicalKey);
  if (sameKey.length <= 1) return direct.id;
  const rank = (j: Jogo) => {
    const scoreFilled = j.placarMandante !== null && j.placarVisitante !== null ? 1 : 0;
    const statusWeight = j.status === 'finalizado' ? 3 : j.status === 'em_andamento' ? 2 : 1;
    return statusWeight * 10 + scoreFilled;
  };
  const sorted = [...sameKey].sort(
    (a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id)
  );
  return sorted[0]?.id || direct.id;
}

export interface DuplicateMatchGroupInfo {
  canonicalKey: string;
  kept: Jogo;
  removed: Jogo[];
  remappedSumulas: number;
  remappedEventos: number;
}

export interface DuplicateMatchesCleanupResult {
  nextState: ClubStoreState;
  removedCount: number;
  groups: DuplicateMatchGroupInfo[];
}

export function limparJogosDuplicadosState(state: ClubStoreState): DuplicateMatchesCleanupResult {
  const jogos = state.jogos || [];
  if (jogos.length === 0) {
    return { nextState: state, removedCount: 0, groups: [] };
  }

  const byKey = new Map<string, Jogo[]>();
  for (const j of jogos) {
    const key = chaveCanonicaJogo(j);
    const list = byKey.get(key) || [];
    list.push(j);
    byKey.set(key, list);
  }

  const sumulaIds = new Set((state.sumulas || []).map((s) => s.jogoId));
  const eventCounts = new Map<string, number>();
  for (const ev of state.eventos || []) {
    eventCounts.set(ev.jogoId, (eventCounts.get(ev.jogoId) || 0) + 1);
  }

  const hasLinkedRecords = (jogoId: string) =>
    sumulaIds.has(jogoId) || (eventCounts.get(jogoId) || 0) > 0;

  const statusPriority = (status: Jogo['status']) => {
    if (status === 'finalizado') return 3;
    if (status === 'em_andamento') return 2;
    return 1;
  };

  const keptGames: Jogo[] = [];
  const idRemap = new Map<string, { targetId: string; swapped: boolean }>();
  const groups: DuplicateMatchGroupInfo[] = [];

  for (const [canonicalKey, group] of byKey.entries()) {
    if (group.length === 1) {
      keptGames.push(group[0]);
      continue;
    }

    // Priority: 1) has sumula or events > 2) status === 'finalizado' > 3) status === 'em_andamento' > 4) oldest/canonical id
    const sorted = [...group].sort((a, b) => {
      const aLinked = hasLinkedRecords(a.id) ? 1 : 0;
      const bLinked = hasLinkedRecords(b.id) ? 1 : 0;
      if (bLinked !== aLinked) return bLinked - aLinked;

      const sDiff = statusPriority(b.status) - statusPriority(a.status);
      if (sDiff !== 0) return sDiff;

      const aScore = a.placarMandante !== null && a.placarVisitante !== null ? 1 : 0;
      const bScore = b.placarMandante !== null && b.placarVisitante !== null ? 1 : 0;
      if (bScore !== aScore) return bScore - aScore;

      const numA = a.numeroJogo && a.numeroJogo > 0 ? a.numeroJogo : 9999;
      const numB = b.numeroJogo && b.numeroJogo > 0 ? b.numeroJogo : 9999;
      if (numA !== numB) return numA - numB;

      const officialA = /^jogo-\d{2}$/.test(a.id) ? 1 : 0;
      const officialB = /^jogo-\d{2}$/.test(b.id) ? 1 : 0;
      if (officialB !== officialA) return officialB - officialA;

      return a.id.localeCompare(b.id);
    });

    const winnerBase = sorted[0];
    const removed = sorted.slice(1);
    let mergedWinner: Jogo = { ...winnerBase };

    // Fill missing score/metadata on kept match from duplicates (respecting inverted orientation!)
    for (const dup of removed) {
      const swapped =
        Boolean(dup.timeMandanteId && dup.timeVisitanteId) &&
        dup.timeMandanteId === mergedWinner.timeVisitanteId &&
        dup.timeVisitanteId === mergedWinner.timeMandanteId;
      idRemap.set(dup.id, { targetId: mergedWinner.id, swapped });

      const dupPm = swapped ? dup.placarVisitante : dup.placarMandante;
      const dupPv = swapped ? dup.placarMandante : dup.placarVisitante;
      if (
        (mergedWinner.placarMandante === null || mergedWinner.placarVisitante === null) &&
        dupPm !== null &&
        dupPv !== null
      ) {
        mergedWinner = {
          ...mergedWinner,
          placarMandante: dupPm,
          placarVisitante: dupPv,
          status:
            mergedWinner.status === 'agendado' && dup.status !== 'agendado'
              ? dup.status
              : mergedWinner.status,
        };
      }
      if ((!mergedWinner.numeroJogo || mergedWinner.numeroJogo <= 0) && dup.numeroJogo && dup.numeroJogo > 0) {
        mergedWinner = { ...mergedWinner, numeroJogo: dup.numeroJogo };
      }
      if (!mergedWinner.dataIso && dup.dataIso) {
        mergedWinner = { ...mergedWinner, dataIso: dup.dataIso };
      }
      if (!mergedWinner.observacoes && dup.observacoes) {
        mergedWinner = { ...mergedWinner, observacoes: dup.observacoes };
      }
      if (dup.finalDefinidaManualmente && !mergedWinner.finalDefinidaManualmente) {
        mergedWinner = { ...mergedWinner, finalDefinidaManualmente: true };
      }
    }

    keptGames.push(mergedWinner);

    const remappedSumulas = (state.sumulas || []).filter((s) =>
      removed.some((r) => r.id === s.jogoId)
    ).length;
    const remappedEventos = (state.eventos || []).filter((e) =>
      removed.some((r) => r.id === e.jogoId)
    ).length;

    groups.push({
      canonicalKey,
      kept: mergedWinner,
      removed,
      remappedSumulas,
      remappedEventos,
    });
  }

  if (groups.length === 0) {
    return { nextState: state, removedCount: 0, groups: [] };
  }

  // Remap sumulas (merge/dedup by target jogoId)
  const sumulaByJogo = new Map<string, SumulaJogo>();
  for (const s of state.sumulas || []) {
    const remap = idRemap.get(s.jogoId);
    const targetJogoId = remap ? remap.targetId : s.jogoId;
    const normalizedSumula: SumulaJogo = remap
      ? {
          ...s,
          jogoId: targetJogoId,
          escalacaoMandanteIds: remap.swapped
            ? s.escalacaoVisitanteIds
            : s.escalacaoMandanteIds,
          escalacaoVisitanteIds: remap.swapped
            ? s.escalacaoMandanteIds
            : s.escalacaoVisitanteIds,
          ...(s.titularesMandanteIds || s.titularesVisitanteIds
            ? {
                titularesMandanteIds: remap.swapped
                  ? s.titularesVisitanteIds
                  : s.titularesMandanteIds,
                titularesVisitanteIds: remap.swapped
                  ? s.titularesMandanteIds
                  : s.titularesVisitanteIds,
              }
            : {}),
          ...(s.bancoMandanteIds || s.bancoVisitanteIds
            ? {
                bancoMandanteIds: remap.swapped
                  ? s.bancoVisitanteIds
                  : s.bancoMandanteIds,
                bancoVisitanteIds: remap.swapped
                  ? s.bancoMandanteIds
                  : s.bancoVisitanteIds,
              }
            : {}),
        }
      : s;

    const existing = sumulaByJogo.get(targetJogoId);
    if (!existing) {
      sumulaByJogo.set(targetJogoId, normalizedSumula);
    } else {
      const existingWeight =
        (existing.encerrada ? 10 : 0) +
        (existing.escalacaoMandanteIds?.length || 0) +
        (existing.escalacaoVisitanteIds?.length || 0);
      const nextWeight =
        (normalizedSumula.encerrada ? 10 : 0) +
        (normalizedSumula.escalacaoMandanteIds?.length || 0) +
        (normalizedSumula.escalacaoVisitanteIds?.length || 0);
      if (nextWeight > existingWeight) {
        sumulaByJogo.set(targetJogoId, normalizedSumula);
      }
    }
  }

  // Remap eventos (always preserving original evento.timeId)
  const nextEventos = (state.eventos || []).map((ev) => {
    const remap = idRemap.get(ev.jogoId);
    if (!remap) return ev;
    return {
      ...ev,
      jogoId: remap.targetId,
    };
  });

  // Remap legacy gols & votosCraque
  const nextGols = (state.gols || []).map((g) => {
    const remap = idRemap.get(g.jogoId);
    return remap ? { ...g, jogoId: remap.targetId } : g;
  });
  const nextVotosCraque = (state.votosCraque || []).map((v) => {
    const remap = idRemap.get(v.jogoId);
    return remap ? { ...v, jogoId: remap.targetId } : v;
  });

  const removedCount = gruposTotalRemoved(groups);

  return {
    nextState: {
      ...state,
      jogos: ordenarJogos(keptGames),
      sumulas: Array.from(sumulaByJogo.values()),
      eventos: nextEventos,
      gols: nextGols,
      votosCraque: nextVotosCraque,
    },
    removedCount,
    groups,
  };
}

function gruposTotalRemoved(groups: DuplicateMatchGroupInfo[]): number {
  return groups.reduce((acc, g) => acc + g.removed.length, 0);
}

export function ordenarJogos(jogos: Jogo[]): Jogo[] {
  return [...jogos].sort((a, b) => {
    const rA = Number(a.rodada) || 999;
    const rB = Number(b.rodada) || 999;
    if (rA !== rB) return rA - rB;

    const dA = a.dataIso || '';
    const dB = b.dataIso || '';
    if (dA !== dB) return dA.localeCompare(dB);

    if (typeof a.ordem === 'number' || typeof b.ordem === 'number') {
      const oA = typeof a.ordem === 'number' ? a.ordem : (a.numeroJogo ?? 999);
      const oB = typeof b.ordem === 'number' ? b.ordem : (b.numeroJogo ?? 999);
      if (oA !== oB) return oA - oB;
    }

    const hA = a.horario || '';
    const hB = b.horario || '';
    if (hA !== hB) return hA.localeCompare(hB);

    const nA = a.numeroJogo ?? 999;
    const nB = b.numeroJogo ?? 999;
    if (nA !== nB) return nA - nB;

    return a.id.localeCompare(b.id);
  });
}

export interface PlacarCalculado {
  mandante: number;
  visitante: number;
}

export function calcularPlacarPorEventos(
  jogo: Pick<Jogo, 'id' | 'timeMandanteId' | 'timeVisitanteId'>,
  eventos: JogoEvento[]
): PlacarCalculado {
  let mandante = 0;
  let visitante = 0;

  for (const ev of eventos) {
    if (ev.jogoId !== jogo.id) continue;
    if (ev.tipo === 'gol' || ev.tipo === 'penalti_marcado') {
      if (ev.timeId === jogo.timeMandanteId) mandante += 1;
      else if (ev.timeId === jogo.timeVisitanteId) visitante += 1;
    } else if (ev.tipo === 'gol_contra') {
      if (ev.timeId === jogo.timeMandanteId) visitante += 1;
      else if (ev.timeId === jogo.timeVisitanteId) mandante += 1;
    }
  }

  return { mandante, visitante };
}

export interface CompletarLancesPlacarValidation {
  hasOfficialScore: boolean;
  placarOficialMandante: number;
  placarOficialVisitante: number;
  golsLancadosMandante: number;
  golsLancadosVisitante: number;
  matchesOfficialScore: boolean;
  diffMandante: number;
  diffVisitante: number;
  diffMessage: string | null;
}

export function validateCompletarLancesPlacar(
  jogo: Pick<
    Jogo,
    'id' | 'timeMandanteId' | 'timeVisitanteId' | 'placarMandante' | 'placarVisitante'
  >,
  eventosJogo: JogoEvento[]
): CompletarLancesPlacarValidation {
  const hasOfficialScore =
    jogo.placarMandante !== null &&
    jogo.placarMandante !== undefined &&
    jogo.placarVisitante !== null &&
    jogo.placarVisitante !== undefined;
  const placarOficialMandante = hasOfficialScore
    ? Math.max(0, Number(jogo.placarMandante) || 0)
    : 0;
  const placarOficialVisitante = hasOfficialScore
    ? Math.max(0, Number(jogo.placarVisitante) || 0)
    : 0;

  const golsLancados = calcularPlacarPorEventos(jogo, eventosJogo);
  const diffMandante = placarOficialMandante - golsLancados.mandante;
  const diffVisitante = placarOficialVisitante - golsLancados.visitante;
  const matchesOfficialScore = hasOfficialScore && diffMandante === 0 && diffVisitante === 0;

  let diffMessage: string | null = null;
  if (!hasOfficialScore) {
    diffMessage = 'Este jogo ainda não possui placar oficial gravado.';
  } else if (!matchesOfficialScore) {
    diffMessage = `Os gols lançados (${golsLancados.mandante} × ${golsLancados.visitante}) diferem do placar oficial (${placarOficialMandante} × ${placarOficialVisitante}). Complete ou ajuste os gols antes de concluir.`;
  }

  return {
    hasOfficialScore,
    placarOficialMandante,
    placarOficialVisitante,
    golsLancadosMandante: golsLancados.mandante,
    golsLancadosVisitante: golsLancados.visitante,
    matchesOfficialScore,
    diffMandante,
    diffVisitante,
    diffMessage,
  };
}

export function obterPlacarEfetivoJogo(
  jogo: Jogo,
  eventos: JogoEvento[],
  sumulas: SumulaJogo[]
): PlacarCalculado | null {
  if (jogo.status === 'cancelado' || jogo.status === 'adiado') {
    return null;
  }

  // Jogos finalizados (por súmula encerrada, edição da Direção ou importação Copa Fácil) respeitam o placar oficial gravado no jogo
  if (
    jogo.status === 'finalizado' &&
    jogo.placarMandante !== null &&
    jogo.placarVisitante !== null
  ) {
    return { mandante: jogo.placarMandante, visitante: jogo.placarVisitante };
  }

  const sumula = sumulas.find((s) => s.jogoId === jogo.id);
  const jogoEventos = eventos.filter((e) => e.jogoId === jogo.id);

  if (sumula && (sumula.periodoAtual !== 'nao_iniciado' || jogoEventos.length > 0)) {
    return calcularPlacarPorEventos(jogo, jogoEventos);
  }
  if (jogo.placarMandante !== null && jogo.placarVisitante !== null) {
    return { mandante: jogo.placarMandante, visitante: jogo.placarVisitante };
  }
  return null;
}

export interface ClassificacaoResultado {
  linhas: ClassificacaoLinha[];
  explicacoesDesempate: string[];
}

export const VAGAS_CLASSIFICACAO = 2;

function hasNumericScoreValueClassif(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v);
}

function isStatusEncerradoOuCanceladoClassif(status: string | undefined): boolean {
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

function isSumulaIniciadaOuEncerradaClassif(sumula: SumulaJogo | undefined): boolean {
  if (!sumula) return false;
  return Boolean(
    sumula.encerrada ||
      sumula.periodoAtual !== 'nao_iniciado' ||
      (Number(sumula.segundosAcumulados) || 0) > 0 ||
      sumula.cronometroIniciadoEm !== null
  );
}

function isJogoFinalizadoEfetivoClassif(
  j: Jogo,
  sumulaByJogo: Map<string, SumulaJogo>
): boolean {
  const normStatus = String(j.status || '').trim().toLowerCase();
  if (isStatusEncerradoOuCanceladoClassif(j.status) && normStatus !== 'cancelado') return true;
  const sum = sumulaByJogo.get(j.id);
  if (sum?.encerrada) return true;
  if (
    normStatus !== 'em_andamento' &&
    hasNumericScoreValueClassif(j.placarMandante) &&
    hasNumericScoreValueClassif(j.placarVisitante)
  ) {
    return true;
  }
  return false;
}

export function deduplicarJogosClassificatorios(
  jogos: Jogo[],
  eventos: JogoEvento[] = [],
  sumulas: SumulaJogo[] = []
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
    const sumulaIniciada = isSumulaIniciadaOuEncerradaClassif(sumula);
    const temNumeroValido = (Number(j.numeroJogo) || 0) > 0;
    const temPlacar =
      hasNumericScoreValueClassif(j.placarMandante) && hasNumericScoreValueClassif(j.placarVisitante);

    return (
      (isStatusEncerradoOuCanceladoClassif(j.status) ? 100000 : 0) +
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
    const dateKey =
      j.dataIso && /^\d{4}-\d{2}-\d{2}/.test(j.dataIso) ? j.dataIso.slice(0, 10) : '';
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
    const fase = j.fase || 'turno';
    const pair = [String(j.timeMandanteId || ''), String(j.timeVisitanteId || '')].sort();
    const key = `${fase}::${pair[0]}::${pair[1]}`;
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

export function hasJogoFinalizadoComPlacarReal(
  jogos: Jogo[],
  eventos: JogoEvento[] = [],
  sumulas: SumulaJogo[] = []
): boolean {
  const { jogosUnicos } = deduplicarJogosClassificatorios(jogos, eventos, sumulas);
  const sumulaByJogo = new Map(sumulas.map((s) => [s.jogoId, s]));
  return jogosUnicos.some((j) => {
    if (!isJogoFinalizadoEfetivoClassif(j, sumulaByJogo)) return false;
    const p = obterPlacarEfetivoJogo(j, eventos, sumulas);
    return Boolean(
      p ||
        (hasNumericScoreValueClassif(j.placarMandante) &&
          hasNumericScoreValueClassif(j.placarVisitante))
    );
  });
}

export function calcularClassificacaoCompleta(
  times: TimeCampeonato[],
  jogos: Jogo[],
  eventos: JogoEvento[] = [],
  sumulas: SumulaJogo[] = []
): ClassificacaoResultado {
  const statsMap = new Map<
    string,
    {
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
      ultimos5: ResultadoCurto[];
    }
  >();

  times.forEach((time) => {
    statsMap.set(time.id, {
      time,
      pontos: 0,
      jogos: 0,
      vitorias: 0,
      empates: 0,
      derrotas: 0,
      golsPro: 0,
      golsContra: 0,
      saldoGols: 0,
      cartoesVermelhos: 0,
      cartoesAmarelos: 0,
      ultimos5: [],
    });
  });

  // Remove jogos duplicados (mesma regra do Simulador) e considera somente classificatórios encerrados
  const { jogosUnicos } = deduplicarJogosClassificatorios(jogos, eventos, sumulas);
  const sumulaByJogo = new Map(sumulas.map((s) => [s.jogoId, s]));
  const jogosClassificatorios = jogosUnicos
    .filter((j) => isJogoFinalizadoEfetivoClassif(j, sumulaByJogo))
    .sort((a, b) => {
      const da = a.dataIso || '';
      const db = b.dataIso || '';
      if (da !== db) return da.localeCompare(db);
      return (a.numeroJogo ?? 0) - (b.numeroJogo ?? 0);
    });

  const jogoIdsClassificatorios = new Set(jogosClassificatorios.map((j) => j.id));

  jogosClassificatorios.forEach((j) => {
    const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);
    if (!placar) return;
    const m = statsMap.get(j.timeMandanteId);
    const v = statsMap.get(j.timeVisitanteId);
    if (!m || !v) return;

    const gm = placar.mandante;
    const gv = placar.visitante;

    m.jogos += 1;
    v.jogos += 1;
    m.golsPro += gm;
    m.golsContra += gv;
    v.golsPro += gv;
    v.golsContra += gm;

    if (gm > gv) {
      m.vitorias += 1;
      m.pontos += 3;
      v.derrotas += 1;
      m.ultimos5.push('V');
      v.ultimos5.push('D');
    } else if (gm < gv) {
      v.vitorias += 1;
      v.pontos += 3;
      m.derrotas += 1;
      v.ultimos5.push('V');
      m.ultimos5.push('D');
    } else {
      m.empates += 1;
      v.empates += 1;
      m.pontos += 1;
      v.pontos += 1;
      m.ultimos5.push('E');
      v.ultimos5.push('E');
    }

    m.saldoGols = m.golsPro - m.golsContra;
    v.saldoGols = v.golsPro - v.golsContra;
  });

  // Contabiliza cartões disciplinares dos jogos classificatórios encerrados
  eventos.forEach((ev) => {
    if (!jogoIdsClassificatorios.has(ev.jogoId)) return;
    const t = statsMap.get(ev.timeId);
    if (!t) return;
    if (ev.tipo === 'vermelho') t.cartoesVermelhos += 1;
    if (ev.tipo === 'amarelo') t.cartoesAmarelos += 1;
  });

  const baseList = Array.from(statsMap.values()).map((row) => ({
    ...row,
    ultimos5: row.ultimos5.slice(-5),
  }));

  // Helper para confronto direto entre exatamente 2 times
  const compararConfrontoDireto = (idA: string, idB: string): number => {
    let ptsA = 0;
    let ptsB = 0;
    let sgA = 0;
    let gpA = 0;
    let gpB = 0;

    for (const j of jogosClassificatorios) {
      const involves =
        (j.timeMandanteId === idA && j.timeVisitanteId === idB) ||
        (j.timeMandanteId === idB && j.timeVisitanteId === idA);
      if (!involves) continue;
      const placar = obterPlacarEfetivoJogo(j, eventos, sumulas);
      if (!placar) continue;
      const gA = j.timeMandanteId === idA ? placar.mandante : placar.visitante;
      const gB = j.timeMandanteId === idB ? placar.mandante : placar.visitante;
      gpA += gA;
      gpB += gB;
      sgA += gA - gB;
      if (gA > gB) ptsA += 3;
      else if (gB > gA) ptsB += 3;
      else {
        ptsA += 1;
        ptsB += 1;
      }
    }

    if (ptsB !== ptsA) return ptsB - ptsA;
    if (sgA !== 0) return -sgA;
    if (gpB !== gpA) return gpB - gpA;
    return 0;
  };

  // Conta quantos times estão empatados em Pontos + Vitórias para aplicar Confronto Direto apenas se forem 2
  const countTiedOnPtsAndWins = (pts: number, wins: number) =>
    baseList.filter((r) => r.pontos === pts && r.vitorias === wins).length;

  const explicacoesDesempate: string[] = [];

  const sorted = [...baseList].sort((a, b) => {
    if (b.pontos !== a.pontos) return b.pontos - a.pontos;
    if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;

    const tiedCount = countTiedOnPtsAndWins(a.pontos, a.vitorias);
    if (tiedCount === 2) {
      const h2h = compararConfrontoDireto(a.time.id, b.time.id);
      if (h2h !== 0) return h2h;
    }

    if (b.saldoGols !== a.saldoGols) return b.saldoGols - a.saldoGols;
    if (b.golsPro !== a.golsPro) return b.golsPro - a.golsPro;
    if (a.cartoesVermelhos !== b.cartoesVermelhos) {
      return a.cartoesVermelhos - b.cartoesVermelhos;
    }
    if (a.cartoesAmarelos !== b.cartoesAmarelos) {
      return a.cartoesAmarelos - b.cartoesAmarelos;
    }
    return a.time.slotNumero - b.time.slotNumero;
  });

  // Gera explicação legível dos critérios que definiram cada empate
  const criterioPorTime = new Map<string, string>();
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (a.pontos !== b.pontos || (a.jogos === 0 && b.jogos === 0)) continue;

    let motivo = 'Sorteio / Ordem do grupo';
    if (a.vitorias !== b.vitorias) {
      motivo = `Vitórias (${a.vitorias} × ${b.vitorias})`;
    } else if (
      countTiedOnPtsAndWins(a.pontos, a.vitorias) === 2 &&
      compararConfrontoDireto(a.time.id, b.time.id) !== 0
    ) {
      motivo = 'Confronto direto';
    } else if (a.saldoGols !== b.saldoGols) {
      motivo = `Saldo de gols (${a.saldoGols >= 0 ? `+${a.saldoGols}` : a.saldoGols} × ${b.saldoGols >= 0 ? `+${b.saldoGols}` : b.saldoGols})`;
    } else if (a.golsPro !== b.golsPro) {
      motivo = `Gols pró (${a.golsPro} × ${b.golsPro})`;
    } else if (a.cartoesVermelhos !== b.cartoesVermelhos) {
      motivo = `Menos vermelhos (${a.cartoesVermelhos} × ${b.cartoesVermelhos})`;
    } else if (a.cartoesAmarelos !== b.cartoesAmarelos) {
      motivo = `Menos amarelos (${a.cartoesAmarelos} × ${b.cartoesAmarelos})`;
    }

    criterioPorTime.set(a.time.id, motivo);
    explicacoesDesempate.push(
      `${i + 1}º ${a.time.nomeTime} à frente de ${i + 2}º ${b.time.nomeTime} (${a.pontos} pts) por ${motivo}.`
    );
  }

  const totalJogosPorTime = Math.max(0, (times.length - 1) * 2);
  const segundoColocado = sorted[1];

  const linhas: ClassificacaoLinha[] = sorted.map((row, idx) => {
    const jogosRestantes = Math.max(0, totalJogosPorTime - row.jogos);
    const maxPts = row.pontos + jogosRestantes * 3;
    let statusVaga: StatusClassificacao = 'na_briga';

    if (totalJogosPorTime > 0 && jogosClassificatorios.length > 0) {
      const todosEncerrados = sorted.every((s) => s.jogos >= totalJogosPorTime);
      if (todosEncerrados) {
        statusVaga = idx < VAGAS_CLASSIFICACAO ? 'classificado' : 'eliminado';
      } else {
        // Quantos times ainda podem terminar estritamente acima ou empatar com row.pontos?
        const timesQuePodemPassar = sorted.filter((other) => {
          if (other.time.id === row.time.id) return false;
          const restOther = Math.max(0, totalJogosPorTime - other.jogos);
          return other.pontos + restOther * 3 >= row.pontos;
        }).length;

        if (idx < VAGAS_CLASSIFICACAO && timesQuePodemPassar < VAGAS_CLASSIFICACAO) {
          statusVaga = 'classificado';
        } else if (segundoColocado && maxPts < segundoColocado.pontos) {
          statusVaga = 'eliminado';
        }
      }
    }

    return {
      ...row,
      statusVaga,
      criterioDesempateUsado: criterioPorTime.get(row.time.id),
    };
  });

  return { linhas, explicacoesDesempate };
}

export interface EstatisticaJogador {
  associado: Associado;
  jogos: number;
  gols: number;
  golsContra: number;
  assistencias: number;
  amarelos: number;
  vermelhos: number;
  craquesDoJogo: number;
  melhoresDaRodada: number;
  mediaGols: number;
}

export function calcularEstatisticasJogadores(
  associados: Associado[],
  jogos: Jogo[],
  eventos: JogoEvento[],
  sumulas: SumulaJogo[],
  golsLegacy: GolRegistro[] = [],
  melhoresPorJogador: Record<string, number> = {}
): Record<string, EstatisticaJogador> {
  const map: Record<string, EstatisticaJogador> = {};
  const jogosCountedPerPlayer: Record<string, Set<string>> = {};

  associados.forEach((a) => {
    map[a.id] = {
      associado: a,
      jogos: 0,
      gols: 0,
      golsContra: 0,
      assistencias: 0,
      amarelos: 0,
      vermelhos: 0,
      craquesDoJogo: 0,
      melhoresDaRodada: melhoresPorJogador[a.id] ?? 0,
      mediaGols: 0,
    };
    jogosCountedPerPlayer[a.id] = new Set();
  });

  const jogosMap = new Map(jogos.map((j) => [j.id, j]));
  const finishedGameIds = new Set(
    jogos.filter((j) => j.status === 'finalizado').map((j) => j.id)
  );
  const gamesWithEvents = new Set(eventos.map((e) => e.jogoId));

  sumulas.forEach((s) => {
    const jogo = jogosMap.get(s.jogoId);
    const isCancelledOrPostponed =
      jogo?.status === 'adiado' || jogo?.status === 'cancelado' || jogo?.status === 'agendado';
    if (isCancelledOrPostponed) return;
    if (!s.encerrada && !finishedGameIds.has(s.jogoId)) return;
    [...s.escalacaoMandanteIds, ...s.escalacaoVisitanteIds].forEach((id) => {
      jogosCountedPerPlayer[id]?.add(s.jogoId);
    });
    if (s.craqueVencedorId && map[s.craqueVencedorId]) {
      map[s.craqueVencedorId].craquesDoJogo += 1;
    }
  });

  eventos.forEach((ev) => {
    const jogo = jogosMap.get(ev.jogoId);
    if (jogo && (jogo.status === 'adiado' || jogo.status === 'cancelado' || jogo.status === 'agendado')) {
      return;
    }
    const sumula = sumulas.find((s) => s.jogoId === ev.jogoId);
    const isCountable = finishedGameIds.has(ev.jogoId) || Boolean(sumula?.encerrada);
    if (!isCountable) return;

    jogosCountedPerPlayer[ev.associadoId]?.add(ev.jogoId);
    if (ev.assistenciaId) jogosCountedPerPlayer[ev.assistenciaId]?.add(ev.jogoId);

    const st = map[ev.associadoId];
    if (st) {
      if (ev.tipo === 'gol' || ev.tipo === 'penalti_marcado') {
        st.gols += 1;
      } else if (ev.tipo === 'gol_contra') {
        st.golsContra += 1;
      } else if (ev.tipo === 'amarelo') {
        st.amarelos += 1;
      } else if (ev.tipo === 'vermelho') {
        st.vermelhos += 1;
      }
    }

    if (ev.assistenciaId && map[ev.assistenciaId]) {
      map[ev.assistenciaId].assistencias += 1;
    }
  });

  // Compatibilidade com registros antigos de gols que não tenham eventos de súmula
  golsLegacy.forEach((g) => {
    if (gamesWithEvents.has(g.jogoId)) return;
    const jogo = jogosMap.get(g.jogoId);
    if (jogo && jogo.status !== 'finalizado') return;
    const st = map[g.associadoId];
    if (st) {
      st.gols += g.quantidade;
      jogosCountedPerPlayer[g.associadoId]?.add(g.jogoId);
    }
  });

  Object.keys(map).forEach((id) => {
    const gamesCount = jogosCountedPerPlayer[id]?.size ?? 0;
    map[id].jogos = gamesCount;
    map[id].mediaGols = gamesCount > 0 ? Number((map[id].gols / gamesCount).toFixed(2)) : 0;
  });

  return map;
}

export interface DisciplinaJogadorResumo {
  associado: Associado;
  amarelosAtivos: number;
  vermelhos: number;
  suspenso: boolean;
  pendurado: boolean;
  motivoSuspensao?: string;
}

export function calcularDisciplina(
  associados: Associado[],
  jogos: Jogo[],
  eventos: JogoEvento[],
  config: DisciplinaConfig
): {
  suspensos: DisciplinaJogadorResumo[];
  pendurados: DisciplinaJogadorResumo[];
  todosComCartao: DisciplinaJogadorResumo[];
} {
  const cutoffMs = config.zeradoParaMataMata && config.zeradoEm ? Date.parse(config.zeradoEm) : 0;
  const jogosPorId = new Map(jogos.map((j) => [j.id, j]));

  const maxFinishedRound = jogos
    .filter((j) => j.status === 'finalizado')
    .reduce((acc, j) => Math.max(acc, j.rodada), 0);

  const summaryMap = new Map<
    string,
    {
      associado: Associado;
      amarelosAtivos: number;
      vermelhos: number;
      ultimoCartaoRodada: number;
      ultimoVermelhoRodada: number;
    }
  >();

  associados.forEach((a) => {
    summaryMap.set(a.id, {
      associado: a,
      amarelosAtivos: 0,
      vermelhos: 0,
      ultimoCartaoRodada: 0,
      ultimoVermelhoRodada: 0,
    });
  });

  const sortedEvents = [...eventos].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

  sortedEvents.forEach((ev) => {
    const rec = summaryMap.get(ev.associadoId);
    if (!rec) return;
    const jogo = jogosPorId.get(ev.jogoId);
    const rodada = jogo?.rodada ?? 1;
    const evMs = Date.parse(ev.criadoEm) || 0;

    if (ev.tipo === 'amarelo') {
      if (!cutoffMs || evMs > cutoffMs) {
        rec.amarelosAtivos += 1;
        rec.ultimoCartaoRodada = Math.max(rec.ultimoCartaoRodada, rodada);
      }
    } else if (ev.tipo === 'vermelho') {
      rec.vermelhos += 1;
      rec.ultimoVermelhoRodada = Math.max(rec.ultimoVermelhoRodada, rodada);
    }
  });

  const suspensos: DisciplinaJogadorResumo[] = [];
  const pendurados: DisciplinaJogadorResumo[] = [];
  const todosComCartao: DisciplinaJogadorResumo[] = [];

  const limite = Math.max(1, config.amarelosParaSuspensao || 3);

  summaryMap.forEach((rec) => {
    const extraSusp = config.suspensoesExtrasPorJogador?.[rec.associado.id] ?? 0;
    const suspensoPorVermelho =
      rec.vermelhos > 0 &&
      maxFinishedRound > 0 &&
      rec.ultimoVermelhoRodada >= maxFinishedRound - Math.max(0, config.jogosSuspensaoVermelho - 1);

    const ciclosAmarelos = Math.floor(rec.amarelosAtivos / limite);
    const restoAmarelos = rec.amarelosAtivos % limite;
    const suspensoPorAmarelos =
      ciclosAmarelos > 0 && restoAmarelos === 0 && rec.ultimoCartaoRodada >= maxFinishedRound;

    const suspenso = extraSusp > 0 || suspensoPorVermelho || suspensoPorAmarelos;
    const pendurado = !suspenso && restoAmarelos === limite - 1 && rec.amarelosAtivos > 0;

    const motivoSuspensao =
      extraSusp > 0
        ? `Suspensão manual da Direção (${extraSusp} jogo(s))`
        : suspensoPorVermelho
        ? 'Cartão vermelho na última rodada'
        : suspensoPorAmarelos
        ? `Acumulou ${limite} cartões amarelos`
        : undefined;

    if (rec.amarelosAtivos > 0 || rec.vermelhos > 0 || extraSusp > 0) {
      const item: DisciplinaJogadorResumo = {
        associado: rec.associado,
        amarelosAtivos: rec.amarelosAtivos,
        vermelhos: rec.vermelhos,
        suspenso,
        pendurado,
        motivoSuspensao,
      };
      todosComCartao.push(item);
      if (suspenso) suspensos.push(item);
      else if (pendurado) pendurados.push(item);
    }
  });

  todosComCartao.sort((a, b) => b.vermelhos - a.vermelhos || b.amarelosAtivos - a.amarelosAtivos);

  return { suspensos, pendurados, todosComCartao };
}

export interface SelecaoJogadorSlot {
  setor: 'GOL' | 'ZAG' | 'MEI' | 'ATA';
  associado: Associado;
  timeNome: string;
  timeCor: string;
  pontos: number;
  gols: number;
  assistencias: number;
  votosCraque: number;
}

export function calcularSelecaoRodada(
  rodada: number,
  times: TimeCampeonato[],
  associados: Associado[],
  jogos: Jogo[],
  eventos: JogoEvento[],
  sumulas: SumulaJogo[],
  votosCraque: VotoCraque[]
): SelecaoJogadorSlot[] {
  const jogosRodada = jogos.filter((j) => j.rodada === rodada && j.status === 'finalizado');
  if (jogosRodada.length === 0) return [];

  const jogosIds = new Set(jogosRodada.map((j) => j.id));
  const timeMap = new Map(times.map((t) => [t.id, t]));
  const assocMap = new Map(associados.map((a) => [a.id, a]));

  const scores = new Map<
    string,
    { gols: number; assistencias: number; votos: number; pontos: number; timeId?: string }
  >();

  const ensure = (id: string, timeId?: string) => {
    if (!scores.has(id)) {
      scores.set(id, { gols: 0, assistencias: 0, votos: 0, pontos: 1, timeId });
    }
    return scores.get(id)!;
  };

  sumulas.forEach((s) => {
    if (!jogosIds.has(s.jogoId)) return;
    const jogo = jogosRodada.find((j) => j.id === s.jogoId);
    if (!jogo) return;
    s.escalacaoMandanteIds.forEach((id) => ensure(id, jogo.timeMandanteId));
    s.escalacaoVisitanteIds.forEach((id) => ensure(id, jogo.timeVisitanteId));

    // Bônus de clean sheet para goleiro do time que não sofreu gol
    const placar = obterPlacarEfetivoJogo(jogo, eventos, sumulas);
    if (placar) {
      if (placar.visitante === 0) {
        s.escalacaoMandanteIds.forEach((id) => {
          if (assocMap.get(id)?.ehGoleiro) ensure(id, jogo.timeMandanteId).pontos += 3;
        });
      }
      if (placar.mandante === 0) {
        s.escalacaoVisitanteIds.forEach((id) => {
          if (assocMap.get(id)?.ehGoleiro) ensure(id, jogo.timeVisitanteId).pontos += 3;
        });
      }
    }
  });

  eventos.forEach((ev) => {
    if (!jogosIds.has(ev.jogoId)) return;
    const st = ensure(ev.associadoId, ev.timeId);
    if (ev.tipo === 'gol' || ev.tipo === 'penalti_marcado') {
      st.gols += 1;
      st.pontos += 4;
    } else if (ev.tipo === 'amarelo') {
      st.pontos -= 1;
    } else if (ev.tipo === 'vermelho') {
      st.pontos -= 3;
    }
    if (ev.assistenciaId) {
      const ast = ensure(ev.assistenciaId, ev.timeId);
      ast.assistencias += 1;
      ast.pontos += 3;
    }
  });

  votosCraque.forEach((v) => {
    if (!jogosIds.has(v.jogoId)) return;
    const st = ensure(v.candidatoAssociadoId);
    st.votos += 1;
    st.pontos += 2;
  });

  const candidatos = Array.from(scores.entries())
    .map(([id, st]) => {
      const assoc = assocMap.get(id);
      if (!assoc) return null;
      const t = timeMap.get(st.timeId || assoc.timeId || '');
      return {
        associado: assoc,
        timeNome: t?.nomeTime || 'Baba',
        timeCor: t?.corPrimaria || '#84CC16',
        ...st,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.pontos - a.pontos || b.gols - a.gols || b.assistencias - a.assistencias);

  const goleiro = candidatos.find((c) => c.associado.ehGoleiro || c.associado.posicao === 'Goleiro');
  const linha = candidatos.filter((c) => c.associado.id !== goleiro?.associado.id).slice(0, 6);

  const result: SelecaoJogadorSlot[] = [];
  if (goleiro) {
    result.push({
      setor: 'GOL',
      associado: goleiro.associado,
      timeNome: goleiro.timeNome,
      timeCor: goleiro.timeCor,
      pontos: goleiro.pontos,
      gols: goleiro.gols,
      assistencias: goleiro.assistencias,
      votosCraque: goleiro.votos,
    });
  }

  linha.forEach((item, idx) => {
    const setor: SelecaoJogadorSlot['setor'] = idx < 2 ? 'ATA' : idx < 4 ? 'MEI' : 'ZAG';
    result.push({
      setor,
      associado: item.associado,
      timeNome: item.timeNome,
      timeCor: item.timeCor,
      pontos: item.pontos,
      gols: item.gols,
      assistencias: item.assistencias,
      votosCraque: item.votos,
    });
  });

  return result;
}

/**
 * A tabela manual/importada antiga nunca pode ficar por cima do cálculo dos
 * jogos: havendo qualquer jogo classificatório finalizado com placar, a
 * classificação é sempre calculada automaticamente dos jogos encerrados
 * (excluindo a Grande Final) e a importada é ignorada.
 */
export function classificacaoImportadaDeveSerIgnorada(jogos: Jogo[] = []): boolean {
  return jogos.some(
    (j) =>
      j.fase !== 'final' &&
      j.status === 'finalizado' &&
      j.placarMandante !== null &&
      j.placarVisitante !== null
  );
}

export function resolverClassificacaoImportadaEfetiva(
  jogos: Jogo[] = [],
  classificacaoImportada?: ClassificacaoImportadaItem[] | null
): ClassificacaoImportadaItem[] | null {
  if (!classificacaoImportada || classificacaoImportada.length === 0) return null;
  if (classificacaoImportadaDeveSerIgnorada(jogos)) return null;
  return classificacaoImportada;
}

export function calcularClassificacaoComImportada(
  times: TimeCampeonato[],
  jogos: Jogo[],
  eventos: JogoEvento[] = [],
  sumulas: SumulaJogo[] = [],
  classificacaoImportada?: ClassificacaoImportadaItem[] | null
): ClassificacaoResultado {
  // Mesma regra do Simulador: remove jogos duplicados e, se existir qualquer jogo finalizado
  // com placar real, IGNORA classificacaoImportada e calcula 100% pelos jogos/súmulas/eventos.
  const { jogosUnicos } = deduplicarJogosClassificatorios(jogos, eventos, sumulas);
  const temJogoRealComPlacar = hasJogoFinalizadoComPlacarReal(jogosUnicos, eventos, sumulas);

  if (
    temJogoRealComPlacar ||
    !classificacaoImportada ||
    classificacaoImportada.length === 0
  ) {
    return calcularClassificacaoCompleta(times, jogosUnicos, eventos, sumulas);
  }
  const autoRes = calcularClassificacaoCompleta(times, jogosUnicos, eventos, sumulas);
  const autoMap = new Map(autoRes.linhas.map((l) => [l.time.id, l]));
  const importMap = new Map((classificacaoImportada || []).map((c) => [c.timeId, c]));
  const linhas: ClassificacaoLinha[] = times
    .map((time) => {
      const imp = importMap.get(time.id);
      const auto = autoMap.get(time.id);
      const pts = imp?.pontos ?? 0;
      const gp = imp?.golsPro ?? 0;
      const gc = imp?.golsContra ?? 0;
      return {
        time,
        pontos: pts,
        jogos: imp?.jogos ?? 0,
        vitorias: imp?.vitorias ?? 0,
        empates: imp?.empates ?? 0,
        derrotas: imp?.derrotas ?? 0,
        golsPro: gp,
        golsContra: gc,
        saldoGols: gp - gc,
        cartoesVermelhos: auto?.cartoesVermelhos ?? 0,
        cartoesAmarelos: auto?.cartoesAmarelos ?? 0,
        ultimos5: auto?.ultimos5 ?? [],
        statusVaga: 'na_briga' as StatusClassificacao,
      };
    })
    .sort(
      (a, b) =>
        b.pontos - a.pontos ||
        b.vitorias - a.vitorias ||
        b.saldoGols - a.saldoGols ||
        b.golsPro - a.golsPro ||
        a.time.slotNumero - b.time.slotNumero
    )
    .map((row, idx, arr) => {
      const totalJogosPorTime = Math.max(0, (times.length - 1) * 2);
      const todosEncerrados = arr.every((r) => r.jogos >= totalJogosPorTime && totalJogosPorTime > 0);
      return {
        ...row,
        statusVaga: todosEncerrados
          ? idx < VAGAS_CLASSIFICACAO
            ? 'classificado'
            : 'eliminado'
          : 'na_briga',
      };
    });

  return {
    linhas,
    explicacoesDesempate: [
      'Tabela Oficial definida manualmente pela Diretoria (clique em "Recalcular pelas Súmulas" no Modo Diretoria para voltar ao cálculo automático).',
    ],
  };
}

export type LinhaZona = LinhaEscalacaoItem['zona'];

export interface RankingVotoItem {
  associado: Associado;
  votos: number;
  votosCapitaes?: number;
  golsAssistRodada: number;
  selecaoVotos: number;
  zonaPreferida: LinhaZona;
}

export interface JogadoresRodadaResumo {
  jogadores: Associado[];
  ids: string[];
  usouEscalacaoRegistrada: boolean;
  roundStats: Record<string, EstatisticaJogador>;
}

export interface DiaDeVotacaoInfo {
  rodadaRef: number;
  dataIso: string;
  dataFormatada: string;
  ordinalLabel: string;
  tituloCompleto: string;
  jogosDoDia: Jogo[];
}

const ORDINAL_ESCOLHA_FEM = [
  'Primeira',
  'Segunda',
  'Terceira',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sétima',
  'Oitava',
  'Nona',
  'Décima',
];

export function formatDataBrShort(dataIso?: string, fallbackLabel?: string): string {
  if (dataIso && /^\d{4}-\d{2}-\d{2}/.test(dataIso)) {
    const [y, m, d] = dataIso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  if (fallbackLabel) {
    const m = fallbackLabel.match(/(\d{2}\/\d{2}(?:\/\d{4})?)/);
    if (m) return m[1];
  }
  return '';
}

export function getOrdinalRodadaEscolhaLabel(index1Based: number): string {
  if (index1Based >= 1 && index1Based <= ORDINAL_ESCOLHA_FEM.length) {
    return `${ORDINAL_ESCOLHA_FEM[index1Based - 1]} rodada de escolha`;
  }
  return `${index1Based}ª rodada de escolha`;
}

function escolherMelhorJogoParaDiaVotacao(a: Jogo, b: Jogo): Jogo {
  const rank = (j: Jogo) =>
    (j.status === 'finalizado' ? 1000 : j.status === 'em_andamento' ? 500 : 0) +
    (j.placarMandante !== null && j.placarVisitante !== null ? 200 : 0) +
    (j.numeroJogo && j.numeroJogo > 0 ? 50 : 0) +
    (/^jogo-\d{2}$/.test(j.id) ? 10 : 0);
  const diff = rank(b) - rank(a);
  if (diff !== 0) return diff > 0 ? b : a;
  const numA = a.numeroJogo && a.numeroJogo > 0 ? a.numeroJogo : 9999;
  const numB = b.numeroJogo && b.numeroJogo > 0 ? b.numeroJogo : 9999;
  if (numA !== numB) return numA < numB ? a : b;
  return a.id.localeCompare(b.id) <= 0 ? a : b;
}

export function isValidIsoDateYmd(raw?: string | null): boolean {
  if (!raw || !/^\d{4}-\d{2}-\d{2}/.test(raw.trim())) return false;
  const iso = raw.trim().slice(0, 10);
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Resgata a data de um `rotuloData` gravado (ex.: "12/12 (Sáb) · 15:50",
 * "12/12/2026", "2026-12-12") quando o `dataIso` está faltando/inválido.
 * Proteção extra de exibição/agrupamento; a correção definitiva dos dados é
 * a normalização pelo numeroJogo (normalizacao12Edicao.ts).
 */
export function extrairDataIsoDeRotulo(
  rotulo?: string | null,
  anoPadrao = 2026
): string | null {
  if (!rotulo) return null;
  const isoMatch = rotulo.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch && isValidIsoDateYmd(isoMatch[0])) return isoMatch[0];
  const brFull = rotulo.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  if (brFull) {
    const candidate = `${brFull[3]}-${brFull[2]}-${brFull[1]}`;
    return isValidIsoDateYmd(candidate) ? candidate : null;
  }
  const brShort = rotulo.match(/\b(\d{2})\/(\d{2})\b/);
  if (brShort) {
    const candidate = `${anoPadrao}-${brShort[2]}-${brShort[1]}`;
    return isValidIsoDateYmd(candidate) ? candidate : null;
  }
  return null;
}

export function dataIsoEfetivaJogo(
  jogo: Pick<Jogo, 'dataIso' | 'rotuloData'>,
  anoPadrao = 2026
): string | null {
  if (isValidIsoDateYmd(jogo.dataIso)) return jogo.dataIso!.trim().slice(0, 10);
  return extrairDataIsoDeRotulo(jogo.rotuloData, anoPadrao);
}

export function getDiasDeVotacao(jogos: Jogo[] = []): DiaDeVotacaoInfo[] {
  const validGames = jogos.filter((j) => {
    const r = Number(j.rodada) || 0;
    if (j.status === 'cancelado') return false;
    return (r >= 1 && r < RODADA_SELECAO_CAMPEONATO) || j.fase === 'final';
  });

  if (validGames.length === 0) {
    return [
      {
        rodadaRef: 1,
        dataIso: '',
        dataFormatada: 'Data a definir',
        ordinalLabel: '1º Dia de Escolha',
        tituloCompleto: '1º Dia de Escolha',
        jogosDoDia: [],
      },
    ];
  }

  // Remove duplicidades canônicas mantendo jogos manuais extras e partidas válidas distintas
  const dedupMap = new Map<string, Jogo>();
  for (const j of ordenarJogos(validGames)) {
    const key = j.manualExtra
      ? `manual::${j.id}`
      : j.fase === 'final'
      ? 'final::unica'
      : `${j.fase || 'turno'}::${[
          String(j.timeMandanteId || ''),
          String(j.timeVisitanteId || ''),
        ]
          .sort()
          .join('::')}`;
    const existing = dedupMap.get(key);
    dedupMap.set(key, existing ? escolherMelhorJogoParaDiaVotacao(existing, j) : j);
  }
  const cleanGames = ordenarJogos(Array.from(dedupMap.values()));

  // DATA É A FONTE DA VERDADE: agrupa primeiro por dataIso válida (YYYY-MM-DD).
  // Um jogo NUNCA entra em um dia cuja data seja diferente do seu dataIso.
  const gamesByDateIso = new Map<string, Jogo[]>();
  const undatedGames: Jogo[] = [];

  for (const j of cleanGames) {
    // dataIso válido manda; se faltar, resgata a data do rotuloData gravado.
    const iso = dataIsoEfetivaJogo(j);
    if (iso) {
      const arr = gamesByDateIso.get(iso) || [];
      arr.push(j);
      gamesByDateIso.set(iso, arr);
    } else {
      undatedGames.push(j);
    }
  }

  const sortedDateIsos = Array.from(gamesByDateIso.keys()).sort((a, b) => a.localeCompare(b));

  // Último recurso: jogos SEM data válida são agrupados pelo número da rodada (nunca misturados em outra dataIso)
  const undatedByRodada = new Map<number, Jogo[]>();
  for (const j of undatedGames) {
    const fallbackRodada =
      j.fase === 'final'
        ? Math.max(4, Math.trunc(Number(j.rodadaGlobal ?? j.rodada) || 4))
        : Math.max(1, Math.trunc(Number(j.rodada) || 1));
    const arr = undatedByRodada.get(fallbackRodada) || [];
    arr.push(j);
    undatedByRodada.set(fallbackRodada, arr);
  }
  const sortedUndatedRodadas = Array.from(undatedByRodada.keys()).sort((a, b) => a - b);

  type GroupEntry = {
    primaryIso: string;
    list: Jogo[];
    fallbackRodada?: number;
  };

  const orderedEntries: GroupEntry[] = [
    ...sortedDateIsos.map((iso) => ({
      primaryIso: iso,
      list: gamesByDateIso.get(iso) || [],
    })),
    ...sortedUndatedRodadas.map((r) => ({
      primaryIso: '',
      list: undatedByRodada.get(r) || [],
      fallbackRodada: r,
    })),
  ];

  const result: DiaDeVotacaoInfo[] = [];

  orderedEntries.forEach((entry, idx) => {
    const { primaryIso, list, fallbackRodada } = entry;
    if (list.length === 0) return;

    const diaNum = idx + 1;
    const hasFinal = list.some((g) => g.fase === 'final');
    const firstWithRotulo = list.find((g) => g.rotuloData) || list[0];
    const dataFormatada = primaryIso
      ? formatDataBrShort(primaryIso)
      : formatDataBrShort(undefined, firstWithRotulo?.rotuloData) ||
        `${fallbackRodada ?? diaNum}º Sábado (sem data)`;

    const baseOrdinal = `${diaNum}º Dia de Escolha`;
    const ordinalLabel = hasFinal ? `${baseOrdinal} (com Final)` : baseOrdinal;

    let tituloCompleto = ordinalLabel;
    if (primaryIso) {
      const [y, m, d] = primaryIso.split('-').map(Number);
      const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const dayName = dayOfWeek === 6 ? 'Sábado' : '';
      tituloCompleto = dayName
        ? `${ordinalLabel} — ${dayName} ${dataFormatada}`
        : `${ordinalLabel} — ${dataFormatada}`;
    } else if (dataFormatada) {
      tituloCompleto = `${ordinalLabel} — ${dataFormatada}`;
    }

    result.push({
      rodadaRef: diaNum,
      dataIso: primaryIso,
      dataFormatada,
      ordinalLabel,
      tituloCompleto,
      jogosDoDia: ordenarJogos(list),
    });
  });

  return result.length > 0
    ? result
    : [
        {
          rodadaRef: 1,
          dataIso: '',
          dataFormatada: 'Data a definir',
          ordinalLabel: '1º Dia de Escolha',
          tituloCompleto: '1º Dia de Escolha',
          jogosDoDia: [],
        },
      ];
}

export function getRodadasCampeonato(jogos: Jogo[] = []): number[] {
  const dias = getDiasDeVotacao(jogos);
  const refs = Array.from(
    new Set(
      dias
        .map((d) => d.rodadaRef)
        .filter((r) => Number.isInteger(r) && r >= 1 && r < RODADA_SELECAO_CAMPEONATO)
    )
  ).sort((a, b) => a - b);
  return refs.length > 0 ? refs : [1];
}

export function getJogosDoDiaDeVotacao(
  jogos: Jogo[],
  rodada: number,
  dataIsoFilter?: string
): Jogo[] {
  if (rodada === RODADA_SELECAO_CAMPEONATO) {
    return jogos.filter(
      (j) =>
        j.rodada < RODADA_SELECAO_CAMPEONATO &&
        j.status !== 'cancelado' &&
        j.status !== 'adiado'
    );
  }
  if (dataIsoFilter && isValidIsoDateYmd(dataIsoFilter)) {
    const targetIso = dataIsoFilter.trim().slice(0, 10);
    return jogos.filter(
      (j) =>
        isValidIsoDateYmd(j.dataIso) &&
        j.dataIso!.trim().slice(0, 10) === targetIso &&
        j.rodada < RODADA_SELECAO_CAMPEONATO &&
        j.status !== 'cancelado' &&
        j.status !== 'adiado'
    );
  }
  const dias = getDiasDeVotacao(jogos);
  const diaMatch = dias.find((d) => d.rodadaRef === rodada);
  if (diaMatch && diaMatch.jogosDoDia.length > 0) {
    return diaMatch.jogosDoDia.filter(
      (j) => j.status !== 'cancelado' && j.status !== 'adiado'
    );
  }
  // Último recurso somente quando não há agrupamento correspondente por data
  return jogos.filter((j) => {
    if (j.status === 'cancelado' || j.status === 'adiado') return false;
    if (isValidIsoDateYmd(j.dataIso)) return false;
    return j.rodada === rodada;
  });
}

export function getJogadoresQueAtuaramNaRodada(params: {
  rodada: number;
  dataIsoFilter?: string;
  jogos: Jogo[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  associados: Associado[];
  times?: TimeCampeonato[];
}): JogadoresRodadaResumo {
  const { rodada, dataIsoFilter, jogos, sumulas, eventos, associados, times = [] } = params;
  const roundGames = getJogosDoDiaDeVotacao(jogos, rodada, dataIsoFilter);
  const roundGameIds = new Set(roundGames.map((j) => j.id));
  const roundEvents = eventos.filter((e) => roundGameIds.has(e.jogoId));
  const roundStats = calcularEstatisticasJogadores(
    associados,
    roundGames,
    roundEvents,
    sumulas,
    []
  );

  const actedIds = new Set<string>();
  for (const s of sumulas) {
    if (!roundGameIds.has(s.jogoId)) continue;
    for (const id of s.escalacaoMandanteIds || []) actedIds.add(id);
    for (const id of s.escalacaoVisitanteIds || []) actedIds.add(id);
  }
  for (const ev of roundEvents) {
    if (ev.associadoId) actedIds.add(ev.associadoId);
    if (ev.assistenciaId) actedIds.add(ev.assistenciaId);
    if (ev.jogadorSaiId) actedIds.add(ev.jogadorSaiId);
  }

  const usouEscalacaoRegistrada = actedIds.size > 0;
  let candidatos: Associado[];
  if (usouEscalacaoRegistrada) {
    candidatos = associados.filter((a) => actedIds.has(a.id));
  } else {
    const teamIdsRodada = new Set<string>();
    for (const g of roundGames) {
      if (g.timeMandanteId) teamIdsRodada.add(g.timeMandanteId);
      if (g.timeVisitanteId) teamIdsRodada.add(g.timeVisitanteId);
    }
    if (teamIdsRodada.size === 0) {
      for (const t of times.slice(0, 5)) teamIdsRodada.add(t.id);
    }
    candidatos = associados.filter((a) => a.timeId && teamIdsRodada.has(a.timeId));
  }

  candidatos.sort((a, b) => {
    const tA = a.timeId || '';
    const tB = b.timeId || '';
    if (tA !== tB) return tA.localeCompare(tB);
    return (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR');
  });

  return {
    jogadores: candidatos,
    ids: candidatos.map((a) => a.id),
    usouEscalacaoRegistrada,
    roundStats,
  };
}

export interface ResultadoSelecaoLivre {
  goleiroId: string;
  linhaIds: string[];
  linhaEscalacao: LinhaEscalacaoItem[];
  melhorJogadorId: string;
  melhorJogadorVotos: number;
  desempateMelhorPorYuri?: boolean;
  votosPorJogador: Record<string, number>;
  rankingMelhor: RankingVotoItem[];
  rankingGoleiro: RankingVotoItem[];
  rankingLinha: RankingVotoItem[];
}

export function calcularResultadoSelecaoLivre(params: {
  rodada: number;
  dataIsoFilter?: string;
  votos: VotoCapitaoRodada[];
  associados: Associado[];
  jogos: Jogo[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
}): ResultadoSelecaoLivre {
  const { rodada, dataIsoFilter, votos, associados, jogos, eventos, sumulas } = params;
  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const roundGames = getJogosDoDiaDeVotacao(jogos, rodada, dataIsoFilter);
  const roundEvents = eventos.filter((e) => roundGames.some((g) => g.id === e.jogoId));
  const roundStats = calcularEstatisticasJogadores(
    associados,
    roundGames,
    roundEvents,
    sumulas,
    []
  );

  // Também contabiliza gols/assistências de eventos da rodada mesmo se a súmula ainda estiver em fechamento
  const directGoalsAssists = new Map<string, number>();
  for (const ev of roundEvents) {
    if (ev.tipo === 'gol' || ev.tipo === 'penalti_marcado') {
      directGoalsAssists.set(ev.associadoId, (directGoalsAssists.get(ev.associadoId) || 0) + 1);
    }
    if (ev.assistenciaId) {
      directGoalsAssists.set(
        ev.assistenciaId,
        (directGoalsAssists.get(ev.assistenciaId) || 0) + 1
      );
    }
  }

  const melhorCounts = new Map<string, number>();
  const melhorCapitaoCounts = new Map<string, number>();
  const goleiroCounts = new Map<string, number>();
  const linhaCounts = new Map<string, number>();
  const selecaoTotalCounts = new Map<string, number>();
  const zoneCounts = new Map<string, Record<LinhaZona, number>>();

  const addZoneVote = (playerId: string, zona: LinhaZona) => {
    const cur = zoneCounts.get(playerId) || { ZAG: 0, MEI: 0, ATA: 0 };
    cur[zona] = (cur[zona] || 0) + 1;
    zoneCounts.set(playerId, cur);
  };

  for (const voto of votos) {
    const rawTipo = voto.eleitorTipo as string | undefined;
    const isGuestVote =
      rawTipo === 'convidado' ||
      rawTipo === 'associado' ||
      (!rawTipo && Boolean(voto.eleitorId?.startsWith('extra-')));
    const isCaptainVote =
      rawTipo === 'capitao' || (!rawTipo && Boolean(voto.eleitorId?.startsWith('cap_')));

    if (voto.melhorJogadorId) {
      melhorCounts.set(voto.melhorJogadorId, (melhorCounts.get(voto.melhorJogadorId) || 0) + 1);
      if (isCaptainVote) {
        melhorCapitaoCounts.set(
          voto.melhorJogadorId,
          (melhorCapitaoCounts.get(voto.melhorJogadorId) || 0) + 1
        );
      }
    }

    // Time do Dia contabiliza APENAS votos de Capitães e Presidente
    if (isGuestVote) {
      continue;
    }

    if (voto.goleiroId) {
      goleiroCounts.set(voto.goleiroId, (goleiroCounts.get(voto.goleiroId) || 0) + 1);
      selecaoTotalCounts.set(voto.goleiroId, (selecaoTotalCounts.get(voto.goleiroId) || 0) + 1);
    }

    const votoLinhaIds = Array.isArray(voto.linhaIds) ? voto.linhaIds : [];
    const lineItems: LinhaEscalacaoItem[] =
      voto.linhaEscalacao && voto.linhaEscalacao.length > 0
        ? voto.linhaEscalacao
        : votoLinhaIds.map((id, idx) => ({
            associadoId: id,
            zona: idx < 2 ? 'ZAG' : idx < 4 ? 'MEI' : 'ATA',
          }));

    const seenInVote = new Set<string>();
    for (const item of lineItems) {
      if (!item.associadoId || seenInVote.has(item.associadoId)) continue;
      seenInVote.add(item.associadoId);
      linhaCounts.set(item.associadoId, (linhaCounts.get(item.associadoId) || 0) + 1);
      selecaoTotalCounts.set(
        item.associadoId,
        (selecaoTotalCounts.get(item.associadoId) || 0) + 1
      );
      addZoneVote(item.associadoId, item.zona);
    }
  }

  const getPreferredZone = (playerId: string): LinhaZona => {
    const counts = zoneCounts.get(playerId);
    if (!counts) return 'MEI';
    const order: LinhaZona[] = ['ATA', 'MEI', 'ZAG'];
    return order.reduce((best, z) => (counts[z] > counts[best] ? z : best), 'MEI' as LinhaZona);
  };

  const yuriVote = votos.find((v) => {
    const rawTipo = v.eleitorTipo as string | undefined;
    const isGuest =
      rawTipo === 'convidado' ||
      rawTipo === 'associado' ||
      (!rawTipo && Boolean(v.eleitorId?.startsWith('extra-')));
    if (isGuest) return false;
    return (
      rawTipo === 'presidente' ||
      v.eleitorId === 'assoc-of-01' ||
      v.capitaoAssociadoId === 'assoc-of-01'
    );
  });
  const yuriMelhorId = yuriVote?.melhorJogadorId || '';

  const buildRanked = (
    map: Map<string, number>,
    mode: 'melhor' | 'selecao'
  ): RankingVotoItem[] =>
    Array.from(map.entries())
      .map(([id, count]): RankingVotoItem | null => {
        const assoc = assocMap.get(id);
        if (!assoc) return null;
        const st = roundStats[id];
        const statsGA = (st?.gols || 0) + (st?.assistencias || 0);
        const directGA = directGoalsAssists.get(id) || 0;
        return {
          associado: assoc,
          votos: count,
          votosCapitaes: melhorCapitaoCounts.get(id) || 0,
          golsAssistRodada: Math.max(statsGA, directGA),
          selecaoVotos: selecaoTotalCounts.get(id) || 0,
          zonaPreferida: getPreferredZone(id),
        };
      })
      .filter((x): x is RankingVotoItem => x !== null)
      .sort((a, b) => {
        if (b.votos !== a.votos) return b.votos - a.votos;
        if (mode === 'melhor') {
          // Desempate Melhor Jogador: 1) voto do Yuri -> 2) mais votos de capitães -> 3) gols+assist no dia -> 4) ordem alfabética
          if (yuriMelhorId) {
            const aIsYuri = a.associado.id === yuriMelhorId ? 1 : 0;
            const bIsYuri = b.associado.id === yuriMelhorId ? 1 : 0;
            if (bIsYuri !== aIsYuri) return bIsYuri - aIsYuri;
          }
          const capDiff = (b.votosCapitaes || 0) - (a.votosCapitaes || 0);
          if (capDiff !== 0) return capDiff;
        }
        if (b.golsAssistRodada !== a.golsAssistRodada) {
          return b.golsAssistRodada - a.golsAssistRodada;
        }
        return (a.associado.apelido || a.associado.nome).localeCompare(
          b.associado.apelido || b.associado.nome,
          'pt-BR'
        );
      });

  const rankingGoleiro = buildRanked(goleiroCounts, 'selecao');
  const rankingLinha = buildRanked(linhaCounts, 'selecao');
  const rankingMelhor = buildRanked(melhorCounts, 'melhor');

  const goleiroId = rankingGoleiro[0]?.associado.id || '';
  const selectedLinha = rankingLinha
    .filter((item) => item.associado.id !== goleiroId)
    .slice(0, 6);
  const linhaIds = selectedLinha.map((item) => item.associado.id);
  const linhaEscalacao: LinhaEscalacaoItem[] = selectedLinha.map((item) => ({
    associadoId: item.associado.id,
    zona: item.zonaPreferida,
  }));

  const melhorTop = rankingMelhor[0];
  const melhorJogadorId =
    melhorTop?.associado.id || linhaIds[0] || goleiroId || '';
  const melhorJogadorVotos = melhorTop?.votos || 0;
  const tiedTopMelhor = melhorTop
    ? rankingMelhor.filter((r) => r.votos === melhorTop.votos)
    : [];
  const desempateMelhorPorYuri = Boolean(
    melhorTop &&
      tiedTopMelhor.length > 1 &&
      yuriMelhorId &&
      melhorTop.associado.id === yuriMelhorId
  );

  const votosPorJogador: Record<string, number> = {};
  if (goleiroId) {
    votosPorJogador[goleiroId] = goleiroCounts.get(goleiroId) || 0;
  }
  for (const lid of linhaIds) {
    votosPorJogador[lid] = linhaCounts.get(lid) || 0;
  }

  return {
    goleiroId,
    linhaIds,
    linhaEscalacao,
    melhorJogadorId,
    melhorJogadorVotos,
    desempateMelhorPorYuri,
    votosPorJogador,
    rankingMelhor,
    rankingGoleiro,
    rankingLinha,
  };
}

export async function gerarImagemSumulaPNG(params: {
  campeonato: Campeonato;
  jogo: Jogo;
  mandante?: TimeCampeonato;
  visitante?: TimeCampeonato;
  placarMandante: number;
  placarVisitante: number;
  eventos: JogoEvento[];
  associados: Associado[];
  sumula?: SumulaJogo;
}): Promise<{ shared: boolean; downloaded: boolean }> {
  const {
    campeonato,
    jogo,
    mandante,
    visitante,
    placarMandante,
    placarVisitante,
    eventos,
    associados,
    sumula,
  } = params;

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { shared: false, downloaded: false };

  const assocMap = new Map(associados.map((a) => [a.id, a]));

  // Background Dark Teal Gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 1350);
  grad.addColorStop(0, '#071716');
  grad.addColorStop(1, '#0C2422');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  // Subtle decorative glow
  ctx.fillStyle = 'rgba(163, 230, 53, 0.08)';
  ctx.beginPath();
  ctx.arc(540, 220, 340, 0, Math.PI * 2);
  ctx.fill();

  // Header Badge
  ctx.fillStyle = '#A3E635';
  ctx.fillRect(72, 72, 10, 88);

  ctx.fillStyle = '#A3E635';
  ctx.font = '700 26px "Outfit", sans-serif';
  ctx.fillText('BABA DA CHÁCARA · SÚMULA OFICIAL', 102, 108);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  const subTitle = `${campeonato.rotuloEdicao} — ${campeonato.tema}`;
  ctx.fillText(subTitle, 102, 148);

  // Match card container
  ctx.fillStyle = '#112E2B';
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.32)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(72, 200, 936, 300, 32);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const metaText = `${jogo.fase === 'final' ? 'GRANDE FINAL' : `${jogo.rodada}ª RODADA · JOGO ${String(jogo.numeroJogo ?? '').padStart(2, '0')}`} · ${jogo.local || campeonato.localPadrao}`;
  ctx.fillText(metaText.toUpperCase(), 540, 255);

  const mandanteNome = mandante?.nomeTime || `Time não encontrado (${jogo.timeMandanteId})`;
  const visitanteNome = visitante?.nomeTime || `Time não encontrado (${jogo.timeVisitanteId})`;

  // Team dots
  ctx.fillStyle = mandante?.corPrimaria || '#64748B';
  ctx.beginPath();
  ctx.arc(240, 340, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = visitante?.corPrimaria || '#64748B';
  ctx.beginPath();
  ctx.arc(840, 340, 24, 0, Math.PI * 2);
  ctx.fill();

  // Team names
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 34px "Outfit", sans-serif';
  ctx.fillText(mandanteNome.slice(0, 18), 240, 415);
  ctx.fillText(visitanteNome.slice(0, 18), 840, 415);

  // Score
  ctx.fillStyle = '#A3E635';
  ctx.font = '800 108px "Outfit", sans-serif';
  ctx.fillText(`${placarMandante} × ${placarVisitante}`, 540, 405);

  // Penaltis summary if Final tied
  if (sumula?.penaltis && sumula.penaltis.length > 0) {
    const pM = sumula.penaltis.filter((p) => p.timeId === jogo.timeMandanteId && p.convertido).length;
    const pV = sumula.penaltis.filter((p) => p.timeId === jogo.timeVisitanteId && p.convertido).length;
    ctx.fillStyle = '#FACC15';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillText(`PÊNALTIS: ${pM} × ${pV}`, 540, 468);
  }

  // Events Section (Gols & Cartões)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#A3E635';
  ctx.font = '700 24px "Outfit", sans-serif';
  ctx.fillText('GOLS E PRINCIPAIS LANCES', 72, 570);

  const golsEv = eventos.filter(
    (e) => e.jogoId === jogo.id && (e.tipo === 'gol' || e.tipo === 'penalti_marcado' || e.tipo === 'gol_contra')
  );
  const cartoesEv = eventos.filter(
    (e) => e.jogoId === jogo.id && (e.tipo === 'amarelo' || e.tipo === 'vermelho')
  );

  let y = 620;
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  if (golsEv.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Sem gols registrados na súmula.', 72, y);
    y += 42;
  } else {
    golsEv.slice(0, 10).forEach((ev) => {
      const player = assocMap.get(ev.associadoId);
      const time =
        ev.timeId === jogo.timeMandanteId
          ? mandanteNome
          : ev.timeId === jogo.timeVisitanteId
          ? visitanteNome
          : `Time não encontrado (${ev.timeId})`;
      const assist = ev.assistenciaId ? assocMap.get(ev.assistenciaId)?.apelido : undefined;
      const tag =
        ev.tipo === 'gol_contra' ? ' (GC)' : ev.tipo === 'penalti_marcado' ? ' (P)' : '';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(
        `⚽ ${ev.minutoNaoInformado ? '' : `${ev.minuto}' — `}${player?.apelido || player?.nome || 'Atleta'}${tag} (${time})${assist ? ` · Assist: ${assist}` : ''}`,
        72,
        y
      );
      y += 42;
    });
  }

  y += 24;
  ctx.fillStyle = '#FACC15';
  ctx.font = '700 24px "Outfit", sans-serif';
  ctx.fillText('CARTÕES DISCIPLINARES', 72, y);
  y += 44;

  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  if (cartoesEv.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Jogo limpo · nenhum cartão aplicado.', 72, y);
    y += 38;
  } else {
    cartoesEv.slice(0, 6).forEach((ev) => {
      const player = assocMap.get(ev.associadoId);
      const badge = ev.tipo === 'vermelho' ? '🟥' : '🟨';
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(
        `${badge} ${ev.minutoNaoInformado ? '' : `${ev.minuto}' — `}${player?.apelido || player?.nome || 'Atleta'}`,
        72,
        y
      );
      y += 38;
    });
  }

  // Craque do Jogo highlight box
  if (sumula?.craqueVencedorId && assocMap.get(sumula.craqueVencedorId)) {
    const craque = assocMap.get(sumula.craqueVencedorId)!;
    ctx.fillStyle = 'rgba(163, 230, 53, 0.14)';
    ctx.strokeStyle = '#A3E635';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(72, 1110, 936, 110, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#A3E635';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText('★ CRAQUE DO JOGO (ELEITO PELA TURMA)', 106, 1152);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 34px "Outfit", sans-serif';
    ctx.fillText(craque.nome, 106, 1196);
  }

  // Footer
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Baba da Chácara · ${jogo.rotuloData} · Árbitro: ${sumula?.arbitro || 'Direção'}`,
    72,
    1290
  );

  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return { shared: false, downloaded: false };

  const filename = `sumula_jogo_${jogo.numeroJogo ?? jogo.id}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `${mandanteNome} ${placarMandante} × ${placarVisitante} ${visitanteNome}`,
        text: `Súmula Oficial — Baba da Chácara (${campeonato.rotuloEdicao})`,
        files: [file],
      });
      return { shared: true, downloaded: false };
    } catch {
      // Fallback para download direto
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return { shared: false, downloaded: true };
}

export interface TituloAtletaResumo {
  campeaoId: string;
  tipo?: 'campeonato' | 'recopa';
  rotuloEdicao: string;
  temaCampeonato: string;
  nomeTimeCampeao: string;
  nomeCopa?: string;
  ano: number | null;
  semestre: 1 | 2 | null;
  ehGoleiro?: boolean;
  ehCapitao?: boolean;
  confirmar?: boolean;
}

export interface HistoricoAtletaResumo {
  totalTitulos: number;
  totalRecopas: number;
  titulos: TituloAtletaResumo[];
  edicoesDisputadas: string[];
}

const GOLEIRO_MARKER_PATTERNS: RegExp[] = [
  /(?:\(|\[)\s*(?:g|gol|gk|goleiro|goleira)(?:\s*\/\s*[^)\]]+|\s+[^)\]]*)?\s*(?:\)|\])/i,
  /(?:^|[\s\-/,])(?:goleiro|goleira|gk)(?:$|[\s\-/,])/i,
  /(?:[\s\-/]+)(?:g|gol)\s*$/i,
];

export function isMarcacaoGoleiro(
  texto?: string | null,
  flags?: {
    ehGoleiro?: boolean | null;
    posicao?: string | null;
    observacao?: string | null;
  }
): boolean {
  if (flags?.ehGoleiro === true) return true;
  if (flags?.posicao) {
    const posNorm = flags.posicao
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    if (posNorm === 'goleiro' || posNorm === 'goleira' || posNorm === 'gol' || posNorm === 'gk' || posNorm === 'g') {
      return true;
    }
  }
  if (flags?.observacao) {
    const obs = flags.observacao;
    if (GOLEIRO_MARKER_PATTERNS.some((rx) => rx.test(obs))) return true;
  }
  const raw = String(texto || '').trim();
  if (!raw) return false;
  return GOLEIRO_MARKER_PATTERNS.some((rx) => rx.test(raw));
}

export function stripMarcacaoGoleiro(texto?: string | null): string {
  return String(texto || '')
    .replace(/\(\s*(?:g|gol|gk|goleiro|goleira)\s*\)/gi, ' ')
    .replace(/\[\s*(?:g|gol|gk|goleiro|goleira)\s*\]/gi, ' ')
    .replace(/(?:^|\s)[-/]\s*(?:g|gol|gk|goleiro|goleira)\s*$/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePersonToken(txt: string): string {
  return txt
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/(?:^|\s)[-/]\s*(?:g|gol|gk|goleiro|goleira)\s*$/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const KNOWN_HISTORICAL_ALIASES: Record<string, string[]> = {
  'assoc-of-01': ['yuri', 'yuri nogueira'],
  'assoc-of-08': ['grauman', 'graumman', 'matheus grauman', 'matheus graumman'],
  'assoc-of-21': ['tayuri', 'taiuri'],
  'assoc-conv-05': ['ederson', 'ederson paz'],
  'assoc-conv-02': ['junior prof'],
  'assoc-of-22': ['mbappe'],
};

function isVencedorPlaceholder(raw?: string | null): boolean {
  const low = (raw || '').trim().toLowerCase();
  if (!low) return true;
  return (
    low.startsWith('a definir') ||
    low.startsWith('a preencher') ||
    low.startsWith('em disputa') ||
    low.startsWith('vago')
  );
}

function normalizeTeamTokenLocal(raw?: string | null): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildFirstNameTokenCounts(associados: Associado[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const a of associados) {
    const tokens = new Set<string>();
    const firstNome = normalizePersonToken(a.nome).split(' ')[0] || '';
    const firstApelido = normalizePersonToken(a.apelido || '').split(' ')[0] || '';
    if (firstNome.length >= 3) tokens.add(firstNome);
    if (firstApelido.length >= 3) tokens.add(firstApelido);
    for (const tok of tokens) {
      counts.set(tok, (counts.get(tok) || 0) + 1);
    }
  }
  return counts;
}

export function getAssociadoApelidosList(
  associado?: Pick<Associado, 'apelidos' | 'apelidosHistoricos'> | null
): string[] {
  if (!associado) return [];
  const raw = [...(associado.apelidos || []), ...(associado.apelidosHistoricos || [])];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const norm = normalizePersonToken(trimmed);
    const dedupKey = norm || trimmed.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push(trimmed);
  }
  return out;
}

export function buildAssociadoCandidateTokens(
  associado: Associado,
  firstTokenCounts?: Map<string, number>
): Set<string> {
  const normNome = normalizePersonToken(associado.nome);
  const normApelido = normalizePersonToken(associado.apelido || '');
  const extraAliases = (KNOWN_HISTORICAL_ALIASES[associado.id] || []).map((al) =>
    normalizePersonToken(al)
  );
  const customAliases = getAssociadoApelidosList(associado).map((al) =>
    normalizePersonToken(al)
  );

  const tokens = new Set(
    [normNome, normApelido, ...extraAliases, ...customAliases].filter((t) => t.length >= 3)
  );

  // Primeiro nome completo do apelido (e do nome) só casa isoladamente se não houver ambiguidade entre associados
  const firstApelido = normApelido.split(' ')[0] || '';
  const firstNome = normNome.split(' ')[0] || '';
  if (firstApelido.length >= 3) {
    const count = firstTokenCounts ? firstTokenCounts.get(firstApelido) ?? 0 : 1;
    if (count === 1) tokens.add(firstApelido);
  }
  if (firstNome.length >= 3) {
    const count = firstTokenCounts ? firstTokenCounts.get(firstNome) ?? 0 : 1;
    if (count === 1) tokens.add(firstNome);
  }

  return tokens;
}

export function resolverAssociadoParaItemElenco(
  item: CampeaoElencoItem,
  associados: Associado[],
  firstTokenCounts?: Map<string, number>
): {
  status: 'vaga' | 'vinculado' | 'sem_vinculo';
  associado?: Associado;
  matchSource?: 'id' | 'nome';
} {
  const normItem = normalizePersonToken(item.nome || '');
  if (
    item.vagaPreencher ||
    !normItem ||
    normItem.startsWith('a preencher') ||
    normItem.startsWith('a definir') ||
    normItem.startsWith('vago')
  ) {
    return { status: 'vaga' };
  }

  if (item.associadoId) {
    const direct = associados.find((a) => a.id === item.associadoId);
    if (direct) {
      return { status: 'vinculado', associado: direct, matchSource: 'id' };
    }
    return { status: 'sem_vinculo' };
  }

  const counts = firstTokenCounts || buildFirstNameTokenCounts(associados);
  const matches: Associado[] = [];
  for (const a of associados) {
    const cand = buildAssociadoCandidateTokens(a, counts);
    if (cand.has(normItem)) {
      matches.push(a);
    }
  }

  if (matches.length === 1) {
    return { status: 'vinculado', associado: matches[0], matchSource: 'nome' };
  }
  return { status: 'sem_vinculo' };
}

export function getRecopaEdicaoVencedora(
  recopa: RecopaEdicao,
  campeoesHistoricos: CampeaoHistorico[]
): CampeaoHistorico | undefined {
  if (recopa.edicaoVencedoraId) {
    const byId = campeoesHistoricos.find((c) => c.id === recopa.edicaoVencedoraId);
    if (byId) return byId;
  }

  const normVencedor = normalizeTeamTokenLocal(recopa.vencedorRecopa);
  if (!normVencedor) return undefined;

  const candidatosSemestre = [recopa.edicaoCampeao1Id, recopa.edicaoCampeao2Id]
    .filter((id): id is string => Boolean(id))
    .map((id) => campeoesHistoricos.find((c) => c.id === id))
    .filter((c): c is CampeaoHistorico => Boolean(c));

  const matchCand = candidatosSemestre.find(
    (c) => normalizeTeamTokenLocal(c.nomeTimeCampeao) === normVencedor
  );
  if (matchCand) return matchCand;

  return campeoesHistoricos.find(
    (c) =>
      c.ano === recopa.ano &&
      normalizeTeamTokenLocal(c.nomeTimeCampeao) === normVencedor
  );
}

export function calcularTitulosEParticipacoesJogador(
  associado: Associado,
  campeoesHistoricos: CampeaoHistorico[],
  edicaoAtual?: {
    rotuloEdicao: string;
    tema: string;
    participou?: boolean;
  },
  recopas: RecopaEdicao[] = [],
  todosAssociados: Associado[] = []
): HistoricoAtletaResumo {
  const firstTokenCounts =
    todosAssociados.length > 0 ? buildFirstNameTokenCounts(todosAssociados) : undefined;
  const candidateTokens = buildAssociadoCandidateTokens(associado, firstTokenCounts);

  const matchElencoItem = (item: CampeaoElencoItem): boolean => {
    if (item.vagaPreencher) return false;
    if (item.associadoId) return item.associadoId === associado.id;
    const tok = normalizePersonToken(item.nome);
    if (!tok || tok.includes('preencher') || tok.includes('vago')) return false;
    return candidateTokens.has(tok);
  };

  const titulos: TituloAtletaResumo[] = [];
  const edicoesSet = new Set<string>();

  if (edicaoAtual?.participou) {
    edicoesSet.add(`${edicaoAtual.rotuloEdicao} (${edicaoAtual.tema})`);
  }

  for (const camp of campeoesHistoricos) {
    const matchedElenco = camp.elencoDetalhado?.find(matchElencoItem);

    let matchedLegacyName = false;
    if (
      (!camp.elencoDetalhado || camp.elencoDetalhado.length === 0) &&
      Array.isArray(camp.jogadoresCampeoes)
    ) {
      matchedLegacyName = camp.jogadoresCampeoes.some((raw) => {
        const tok = normalizePersonToken(raw);
        return Boolean(tok) && !tok.includes('preencher') && candidateTokens.has(tok);
      });
    }

    if (matchedElenco || matchedLegacyName) {
      const labelEd =
        camp.temaCampeonato && camp.temaCampeonato !== 'A preencher'
          ? `${camp.rotuloEdicao} (${camp.temaCampeonato})`
          : camp.rotuloEdicao;
      edicoesSet.add(labelEd);

      const isEmDisputa = (camp.nomeTimeCampeao || '')
        .trim()
        .toLowerCase()
        .startsWith('em disputa');
      if (!isEmDisputa) {
        titulos.push({
          campeaoId: camp.id,
          tipo: 'campeonato',
          rotuloEdicao: camp.rotuloEdicao,
          temaCampeonato: camp.temaCampeonato,
          nomeTimeCampeao: camp.nomeTimeCampeao || 'A definir',
          nomeCopa: camp.nomeCopa,
          ano: camp.ano,
          semestre: camp.semestre,
          ehGoleiro: matchedElenco?.ehGoleiro,
          ehCapitao: matchedElenco?.ehCapitao,
          confirmar:
            camp.confirmar ||
            matchedElenco?.confirmar ||
            isVencedorPlaceholder(camp.nomeTimeCampeao) ||
            undefined,
        });
      }
    }
  }

  // Recopas com vencedor definido
  for (const recopa of recopas) {
    if (isVencedorPlaceholder(recopa.vencedorRecopa)) continue;

    let matchedRecopaElenco: CampeaoElencoItem | undefined;
    let matchedLegacyRecopa = false;

    if (recopa.elencoDetalhado && recopa.elencoDetalhado.length > 0) {
      matchedRecopaElenco = recopa.elencoDetalhado.find(matchElencoItem);
    } else {
      const edicaoVencedora = getRecopaEdicaoVencedora(recopa, campeoesHistoricos);
      if (edicaoVencedora) {
        if (edicaoVencedora.elencoDetalhado && edicaoVencedora.elencoDetalhado.length > 0) {
          matchedRecopaElenco = edicaoVencedora.elencoDetalhado.find(matchElencoItem);
        } else if (Array.isArray(edicaoVencedora.jogadoresCampeoes)) {
          matchedLegacyRecopa = edicaoVencedora.jogadoresCampeoes.some((raw) => {
            const tok = normalizePersonToken(raw);
            return Boolean(tok) && !tok.includes('preencher') && candidateTokens.has(tok);
          });
        }
      }
    }

    if (matchedRecopaElenco || matchedLegacyRecopa) {
      const rotuloRecopa = `RECOPA ${recopa.ano}`;
      edicoesSet.add(rotuloRecopa);
      titulos.push({
        campeaoId: recopa.id,
        tipo: 'recopa',
        rotuloEdicao: rotuloRecopa,
        temaCampeonato: recopa.titulo || rotuloRecopa,
        nomeTimeCampeao: recopa.vencedorRecopa,
        ano: recopa.ano,
        semestre: null,
        ehGoleiro: matchedRecopaElenco?.ehGoleiro,
        ehCapitao: matchedRecopaElenco?.ehCapitao,
        confirmar: matchedRecopaElenco?.confirmar,
      });
    }
  }

  const totalRecopas = titulos.filter((t) => t.tipo === 'recopa').length;

  return {
    totalTitulos: titulos.length,
    totalRecopas,
    titulos,
    edicoesDisputadas: Array.from(edicoesSet),
  };
}

// ============================================================================
// PUXADA DE ELENCO E CONTROLE DE MINUTAGEM (META MÍNIMA DE 15 MIN NO DIA)
// ============================================================================

export const META_MINUTAGEM_DIA_SEGUNDOS = 15 * 60; // 900s = 15 minutos no dia

export function formatDurationMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getRosterPlayersForTeam(
  timeId: string,
  associados: Associado[],
  elencoJogadores: ElencoJogador[] = []
): Associado[] {
  if (!timeId) return [];
  const elencoByAssoc = new Map<string, ElencoJogador>();
  for (const el of elencoJogadores) {
    if (el.timeId === timeId && el.associadoId) {
      elencoByAssoc.set(el.associadoId, el);
    }
  }
  const assocById = new Map(associados.map((a) => [a.id, a]));
  const resultMap = new Map<string, Associado>();

  for (const a of associados) {
    if (a.timeId === timeId) {
      const el = elencoByAssoc.get(a.id);
      resultMap.set(a.id, {
        ...a,
        numeroCamisa: a.numeroCamisa ?? el?.numeroCamisa,
        ehGoleiro: a.ehGoleiro ?? el?.ehGoleiro,
        ehCapitao: a.ehCapitao ?? el?.ehCapitao,
      });
    }
  }

  for (const [assocId, el] of elencoByAssoc.entries()) {
    if (resultMap.has(assocId)) continue;
    const assoc = assocById.get(assocId);
    if (assoc) {
      resultMap.set(assocId, {
        ...assoc,
        timeId: assoc.timeId || timeId,
        numeroCamisa: assoc.numeroCamisa ?? el.numeroCamisa,
        ehGoleiro: assoc.ehGoleiro ?? el.ehGoleiro,
        ehCapitao: assoc.ehCapitao ?? el.ehCapitao,
      });
    }
  }

  return Array.from(resultMap.values()).sort((a, b) => {
    const gkA = a.ehGoleiro || a.posicao === 'Goleiro' ? 0 : 1;
    const gkB = b.ehGoleiro || b.posicao === 'Goleiro' ? 0 : 1;
    if (gkA !== gkB) return gkA - gkB;
    const numA = a.numeroCamisa ?? 999;
    const numB = b.numeroCamisa ?? 999;
    if (numA !== numB) return numA - numB;
    return (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR');
  });
}

export function buildInitialLineupForSumula(
  roster: Associado[],
  preferredPresentIds: string[] = [],
  maxTitulares = 7
): {
  escalacaoIds: string[];
  titularesIds: string[];
  bancoIds: string[];
} {
  const escalacaoIds = roster.map((p) => p.id);
  const available = roster.filter((p) => p.statusClinico !== 'afastado_machucado');
  const preferredSet = new Set(preferredPresentIds);
  const pool =
    preferredSet.size > 0 && available.some((p) => preferredSet.has(p.id))
      ? [
          ...available.filter((p) => preferredSet.has(p.id)),
          ...available.filter((p) => !preferredSet.has(p.id)),
        ]
      : available;

  const titulares: Associado[] = [];
  const gk = pool.find((p) => p.ehGoleiro || p.posicao === 'Goleiro');
  if (gk) titulares.push(gk);
  for (const p of pool) {
    if (titulares.length >= maxTitulares) break;
    if (!titulares.some((t) => t.id === p.id)) {
      titulares.push(p);
    }
  }

  const titularesSet = new Set(titulares.map((t) => t.id));
  const titularesIds = escalacaoIds.filter((id) => titularesSet.has(id));
  const bancoIds = escalacaoIds.filter((id) => !titularesSet.has(id));
  return { escalacaoIds, titularesIds, bancoIds };
}

export function getDiaChaveJogo(
  jogo: Pick<Jogo, 'dataIso' | 'rotuloData' | 'rodada'>
): string {
  if (jogo.dataIso && /^\d{4}-\d{2}-\d{2}/.test(jogo.dataIso)) {
    return jogo.dataIso.slice(0, 10);
  }
  const rotulo = jogo.rotuloData || '';
  const fullMatch = rotulo.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (fullMatch) {
    return `${fullMatch[3]}-${fullMatch[2]}-${fullMatch[1]}`;
  }
  const shortMatch = rotulo.match(/(\d{2})\/(\d{2})/);
  if (shortMatch) {
    return `dia-${shortMatch[2]}-${shortMatch[1]}`;
  }
  return `rodada-${Math.trunc(Number(jogo.rodada) || 1)}`;
}

export function getEventoSegundos(ev: Pick<JogoEvento, 'minuto' | 'segundo'>): number {
  if (typeof ev.segundo === 'number' && Number.isFinite(ev.segundo) && ev.segundo >= 0) {
    return Math.floor(ev.segundo);
  }
  return Math.max(0, Math.floor((Number(ev.minuto) || 0) * 60));
}

export function getMatchElapsedSeconds(
  jogo: Pick<Jogo, 'status'>,
  sumula: SumulaJogo | undefined,
  eventosJogo: JogoEvento[],
  nowMs = Date.now()
): number {
  let maxEventSec = 0;
  for (const ev of eventosJogo) {
    const sec = getEventoSegundos(ev);
    if (sec > maxEventSec) maxEventSec = sec;
  }

  if (!sumula) {
    return maxEventSec;
  }

  const baseSec = Math.max(0, Math.floor(Number(sumula.segundosAcumulados) || 0));
  if (
    sumula.cronometroIniciadoEm !== null &&
    !sumula.encerrada &&
    jogo.status !== 'finalizado' &&
    jogo.status !== 'cancelado' &&
    jogo.status !== 'adiado'
  ) {
    const delta = Math.max(0, Math.floor((nowMs - sumula.cronometroIniciadoEm) / 1000));
    return Math.max(baseSec + delta, maxEventSec);
  }

  return Math.max(baseSec, maxEventSec);
}

export interface MinutagemJogadorPartida {
  associadoId: string;
  segundosJogados: number;
  foiTitular: boolean;
  entrouNoJogo: boolean;
  saiuDoJogo: boolean;
  emCampoAgora: boolean;
  expulso: boolean;
}

export function calcularMinutagemJogo(params: {
  jogo: Jogo;
  timeId: string;
  sumula?: SumulaJogo;
  eventosJogo: JogoEvento[];
  nowMs?: number;
}): Record<string, MinutagemJogadorPartida> {
  const { jogo, timeId, sumula, eventosJogo, nowMs = Date.now() } = params;
  const isMandante = jogo.timeMandanteId === timeId;
  const isVisitante = jogo.timeVisitanteId === timeId;
  if (!isMandante && !isVisitante) return {};

  const teamEvents = eventosJogo
    .filter((ev) => ev.jogoId === jogo.id && ev.timeId === timeId)
    .slice()
    .sort(
      (a, b) =>
        getEventoSegundos(a) - getEventoSegundos(b) || a.criadoEm.localeCompare(b.criadoEm)
    );

  const matchEndSec = getMatchElapsedSeconds(jogo, sumula, eventosJogo, nowMs);
  const rawTitulares = isMandante
    ? sumula?.titularesMandanteIds
    : sumula?.titularesVisitanteIds;
  const rawEscalacao = isMandante
    ? sumula?.escalacaoMandanteIds || []
    : sumula?.escalacaoVisitanteIds || [];

  // Identifica jogadores que entraram pela primeira vez via substituição (para fallback legado)
  const firstEnteredBySub = new Set<string>();
  const exitedExplicitly = new Set<string>();
  for (const ev of teamEvents) {
    if (ev.tipo === 'substituicao') {
      if (ev.jogadorSaiId) exitedExplicitly.add(ev.jogadorSaiId);
      if (ev.associadoId && !exitedExplicitly.has(ev.associadoId)) {
        firstEnteredBySub.add(ev.associadoId);
      }
    }
  }

  let starterIds: string[] = [];
  if (Array.isArray(rawTitulares)) {
    starterIds = rawTitulares;
  } else if (
    rawEscalacao.length > 0 &&
    (matchEndSec > 0 || teamEvents.some((ev) => ev.tipo === 'substituicao'))
  ) {
    starterIds = rawEscalacao.filter((id) => !firstEnteredBySub.has(id));
  }

  const starterSet = new Set(starterIds);
  const secondsByPlayer = new Map<string, number>();
  const onFieldStart = new Map<string, number>();
  const enteredSet = new Set<string>();
  const exitedSet = new Set<string>();
  const expelledSet = new Set<string>();

  for (const id of starterSet) {
    onFieldStart.set(id, 0);
    enteredSet.add(id);
    secondsByPlayer.set(id, 0);
  }

  const closeStint = (playerId: string, atSec: number) => {
    const startSec = onFieldStart.get(playerId);
    if (startSec === undefined) return;
    const endClamped = Math.max(startSec, Math.min(atSec, Math.max(matchEndSec, atSec)));
    secondsByPlayer.set(
      playerId,
      (secondsByPlayer.get(playerId) || 0) + Math.max(0, endClamped - startSec)
    );
    onFieldStart.delete(playerId);
  };

  for (const ev of teamEvents) {
    const evSec = Math.max(0, getEventoSegundos(ev));
    if (ev.tipo === 'substituicao') {
      if (ev.jogadorSaiId) {
        closeStint(ev.jogadorSaiId, evSec);
        exitedSet.add(ev.jogadorSaiId);
      }
      if (ev.associadoId && !expelledSet.has(ev.associadoId)) {
        if (!onFieldStart.has(ev.associadoId)) {
          onFieldStart.set(ev.associadoId, evSec);
        }
        enteredSet.add(ev.associadoId);
      }
    } else if (ev.tipo === 'vermelho') {
      closeStint(ev.associadoId, evSec);
      expelledSet.add(ev.associadoId);
      exitedSet.add(ev.associadoId);
    }
  }

  const isMatchActiveNow =
    !sumula?.encerrada &&
    jogo.status !== 'finalizado' &&
    jogo.status !== 'cancelado' &&
    jogo.status !== 'adiado';

  const currentlyOnFieldIds = new Set(onFieldStart.keys());

  for (const playerId of Array.from(onFieldStart.keys())) {
    closeStint(playerId, matchEndSec);
  }

  const allInvolved = new Set<string>([
    ...rawEscalacao,
    ...starterSet,
    ...secondsByPlayer.keys(),
    ...enteredSet,
    ...exitedSet,
    ...expelledSet,
  ]);

  const out: Record<string, MinutagemJogadorPartida> = {};
  for (const id of allInvolved) {
    out[id] = {
      associadoId: id,
      segundosJogados: secondsByPlayer.get(id) || 0,
      foiTitular: starterSet.has(id),
      entrouNoJogo: enteredSet.has(id),
      saiuDoJogo: exitedSet.has(id),
      emCampoAgora: isMatchActiveNow && currentlyOnFieldIds.has(id),
      expulso: expelledSet.has(id),
    };
  }
  return out;
}

export interface MinutagemDiaJogoDetalhe {
  jogoId: string;
  numeroJogo?: number;
  adversarioId: string;
  segundosJogados: number;
  foiTitular: boolean;
  entrouNoJogo: boolean;
  emCampoAgora: boolean;
}

export function getLocalTodayIso(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function isDiaHistoricoEncerrado(params: {
  diaChave: string;
  jogos: Jogo[];
  sumulas: SumulaJogo[];
  eventos?: JogoEvento[];
  nowMs?: number;
}): boolean {
  const { diaChave, jogos, sumulas, eventos = [], nowMs = Date.now() } = params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(diaChave)) return false;
  const todayIso = getLocalTodayIso(nowMs);
  if (diaChave >= todayIso) return false;

  const jogosDoDia = jogos.filter(
    (j) =>
      j.status !== 'cancelado' &&
      j.status !== 'adiado' &&
      getDiaChaveJogo(j) === diaChave
  );
  if (jogosDoDia.length === 0) return false;

  const sumulaMap = new Map(sumulas.map((s) => [s.jogoId, s]));
  const todosEncerrados = jogosDoDia.every(
    (j) => j.status === 'finalizado' || Boolean(sumulaMap.get(j.id)?.encerrada)
  );
  if (!todosEncerrados) return false;

  const jogoIds = new Set(jogosDoDia.map((j) => j.id));
  const hasLiveTimerTracking = jogosDoDia.some((j) => {
    const s = sumulaMap.get(j.id);
    return typeof s?.cronometroAtualizadoEm === 'number' && s.cronometroAtualizadoEm > 0;
  });
  const hasSubEvents = eventos.some(
    (ev) => jogoIds.has(ev.jogoId) && ev.tipo === 'substituicao'
  );

  // Dias passados com jogos finalizados que não tiveram controle ao vivo de cronômetro/substituição
  return !hasLiveTimerTracking && !hasSubEvents;
}

export interface MinutagemAcumuladaDiaItem {
  associado: Associado;
  segundosTotal: number;
  minutosTotalDecimal: number;
  faltaSegundosPara15: number;
  meta15Cumprida: boolean;
  ausenteNoDia: boolean;
  historicoDispensado?: boolean;
  jogosNoDiaCount: number;
  jogosComMinutoCount: number;
  atualmenteEmCampo: boolean;
  ehTitularNoJogoAtual: boolean;
  expulsoNoJogoAtual: boolean;
  statusMeta: 'cumprida' | 'em_campo_pendente' | 'alerta_banco' | 'ausente';
  detalhesPorJogo: MinutagemDiaJogoDetalhe[];
}

export function calcularMinutagemAcumuladaDia(params: {
  diaChave: string;
  timeId: string;
  jogos: Jogo[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  associados: Associado[];
  elencoJogadores?: ElencoJogador[];
  ausentesDiaIds?: string[];
  jogoAtualId?: string;
  nowMs?: number;
  ignorarModoHistorico?: boolean;
}): MinutagemAcumuladaDiaItem[] {
  const {
    diaChave,
    timeId,
    jogos,
    sumulas,
    eventos,
    associados,
    elencoJogadores = [],
    ausentesDiaIds = [],
    jogoAtualId,
    nowMs = Date.now(),
    ignorarModoHistorico = false,
  } = params;

  const ausentesSet = new Set(ausentesDiaIds);

  const jogosDoTimeNoDia = ordenarJogos(
    jogos.filter(
      (j) =>
        j.status !== 'cancelado' &&
        j.status !== 'adiado' &&
        (j.timeMandanteId === timeId || j.timeVisitanteId === timeId) &&
        getDiaChaveJogo(j) === diaChave
    )
  );

  const diaHistoricoSemTimer =
    !ignorarModoHistorico &&
    isDiaHistoricoEncerrado({ diaChave, jogos, sumulas, eventos, nowMs });

  const sumulaMap = new Map(sumulas.map((s) => [s.jogoId, s]));
  const roster = getRosterPlayersForTeam(timeId, associados, elencoJogadores);
  const assocById = new Map(associados.map((a) => [a.id, a]));
  const playerMap = new Map<string, Associado>(roster.map((a) => [a.id, a]));

  const perGameStats = jogosDoTimeNoDia.map((jogo) => ({
    jogo,
    stats: calcularMinutagemJogo({
      jogo,
      timeId,
      sumula: sumulaMap.get(jogo.id),
      eventosJogo: eventos.filter((e) => e.jogoId === jogo.id),
      nowMs,
    }),
  }));

  // Garante qualquer atleta que entrou em campo mesmo se não estiver no timeId atual
  for (const { stats } of perGameStats) {
    for (const playerId of Object.keys(stats)) {
      if (!playerMap.has(playerId)) {
        const assoc = assocById.get(playerId);
        if (assoc) playerMap.set(playerId, assoc);
      }
    }
  }

  const items: MinutagemAcumuladaDiaItem[] = [];

  for (const associado of playerMap.values()) {
    let segundosTotal = 0;
    let jogosComMinutoCount = 0;
    let atualmenteEmCampo = false;
    let ehTitularNoJogoAtual = false;
    let expulsoNoJogoAtual = false;
    const detalhesPorJogo: MinutagemDiaJogoDetalhe[] = [];

    for (const { jogo, stats } of perGameStats) {
      const st = stats[associado.id];
      const seg = st?.segundosJogados ?? 0;
      segundosTotal += seg;
      if (seg > 0 || st?.entrouNoJogo) {
        jogosComMinutoCount += 1;
      }
      if (jogoAtualId ? jogo.id === jogoAtualId : Boolean(st?.emCampoAgora)) {
        if (st?.emCampoAgora) atualmenteEmCampo = true;
        if (st?.foiTitular) ehTitularNoJogoAtual = true;
        if (st?.expulso) expulsoNoJogoAtual = true;
      }
      detalhesPorJogo.push({
        jogoId: jogo.id,
        numeroJogo: jogo.numeroJogo,
        adversarioId:
          jogo.timeMandanteId === timeId ? jogo.timeVisitanteId : jogo.timeMandanteId,
        segundosJogados: seg,
        foiTitular: Boolean(st?.foiTitular),
        entrouNoJogo: Boolean(st?.entrouNoJogo),
        emCampoAgora: Boolean(st?.emCampoAgora),
      });
    }

    const ausenteNoDia = ausentesSet.has(associado.id);
    const cumpridaPorHistorico = !ausenteNoDia && diaHistoricoSemTimer;
    const faltaSegundosPara15 =
      ausenteNoDia || cumpridaPorHistorico
        ? 0
        : Math.max(0, META_MINUTAGEM_DIA_SEGUNDOS - segundosTotal);
    const meta15Cumprida =
      !ausenteNoDia &&
      (cumpridaPorHistorico || segundosTotal >= META_MINUTAGEM_DIA_SEGUNDOS);
    const statusMeta: MinutagemAcumuladaDiaItem['statusMeta'] = ausenteNoDia
      ? 'ausente'
      : meta15Cumprida
      ? 'cumprida'
      : atualmenteEmCampo
      ? 'em_campo_pendente'
      : 'alerta_banco';

    items.push({
      associado,
      segundosTotal,
      minutosTotalDecimal: Number((segundosTotal / 60).toFixed(1)),
      faltaSegundosPara15,
      meta15Cumprida,
      ausenteNoDia,
      ...(cumpridaPorHistorico ? { historicoDispensado: true } : {}),
      jogosNoDiaCount: jogosDoTimeNoDia.length,
      jogosComMinutoCount,
      atualmenteEmCampo,
      ehTitularNoJogoAtual,
      expulsoNoJogoAtual,
      statusMeta,
      detalhesPorJogo,
    });
  }

  // Prioriza alertas do banco (< 15m fora de campo) e em campo pendente, depois meta cumprida, e ausentes por último
  const priority = (st: MinutagemAcumuladaDiaItem['statusMeta']) =>
    st === 'alerta_banco' ? 0 : st === 'em_campo_pendente' ? 1 : st === 'cumprida' ? 2 : 3;

  return items.sort(
    (a, b) =>
      priority(a.statusMeta) - priority(b.statusMeta) ||
      a.segundosTotal - b.segundosTotal ||
      (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      )
  );
}

export interface AlertaFinalDia15MinItem {
  time: TimeCampeonato;
  associado: Associado;
  segundosTotal: number;
  faltaSegundosPara15: number;
  detalhesPorJogo: MinutagemDiaJogoDetalhe[];
  dispensadoHistorico?: boolean;
}

export interface AlertaFinalDia15MinResult {
  diaChave: string;
  jogosDoDiaCount: number;
  jogosFinalizadosCount: number;
  todosJogosEncerrados: boolean;
  presentesTotal: number;
  cumpriram: AlertaFinalDia15MinItem[];
  abaixoDe15: AlertaFinalDia15MinItem[];
  ausentesNoDia: Array<{ time: TimeCampeonato; associado: Associado }>;
  regraCumprida: boolean;
  isHistoricoEncerrado?: boolean;
}

export function calcularAlertaFinalDia15Min(params: {
  diaChave: string;
  times: TimeCampeonato[];
  jogos: Jogo[];
  sumulas: SumulaJogo[];
  eventos: JogoEvento[];
  associados: Associado[];
  elencoJogadores?: ElencoJogador[];
  ausentesDiaIds?: string[];
  nowMs?: number;
  ignorarModoHistorico?: boolean;
}): AlertaFinalDia15MinResult {
  const {
    diaChave,
    times,
    jogos,
    sumulas,
    eventos,
    associados,
    elencoJogadores = [],
    ausentesDiaIds = [],
    nowMs = Date.now(),
    ignorarModoHistorico = false,
  } = params;

  const jogosDoDia = ordenarJogos(
    jogos.filter(
      (j) =>
        j.status !== 'cancelado' &&
        j.status !== 'adiado' &&
        getDiaChaveJogo(j) === diaChave
    )
  );

  // Fallback seguro: dia sem jogos visíveis não dispara alerta global nem quebra
  if (jogosDoDia.length === 0) {
    return {
      diaChave,
      jogosDoDiaCount: 0,
      jogosFinalizadosCount: 0,
      todosJogosEncerrados: false,
      presentesTotal: 0,
      cumpriram: [],
      abaixoDe15: [],
      ausentesNoDia: [],
      regraCumprida: false,
      isHistoricoEncerrado:
        !ignorarModoHistorico &&
        /^\d{4}-\d{2}-\d{2}$/.test(diaChave) &&
        diaChave < getLocalTodayIso(nowMs),
    };
  }

  const sumulaMap = new Map(sumulas.map((s) => [s.jogoId, s]));
  const jogosFinalizadosCount = jogosDoDia.filter(
    (j) => j.status === 'finalizado' || Boolean(sumulaMap.get(j.id)?.encerrada)
  ).length;
  const todosJogosEncerrados =
    jogosDoDia.length > 0 && jogosFinalizadosCount === jogosDoDia.length;

  const isHistoricoEncerrado =
    !ignorarModoHistorico &&
    isDiaHistoricoEncerrado({ diaChave, jogos, sumulas, eventos, nowMs });

  const teamMap = new Map(times.map((t) => [t.id, t]));
  const teamIdsNoDia: string[] = [];
  const seenTeamIds = new Set<string>();
  for (const j of jogosDoDia) {
    for (const tid of [j.timeMandanteId, j.timeVisitanteId]) {
      if (tid && !seenTeamIds.has(tid) && teamMap.has(tid)) {
        seenTeamIds.add(tid);
        teamIdsNoDia.push(tid);
      }
    }
  }

  const cumpriram: AlertaFinalDia15MinItem[] = [];
  const abaixoDe15: AlertaFinalDia15MinItem[] = [];
  const ausentesNoDia: Array<{ time: TimeCampeonato; associado: Associado }> = [];
  let presentesTotal = 0;

  for (const timeId of teamIdsNoDia) {
    const time = teamMap.get(timeId);
    if (!time) continue;
    const minutagem = calcularMinutagemAcumuladaDia({
      diaChave,
      timeId,
      jogos,
      sumulas,
      eventos,
      associados,
      elencoJogadores,
      ausentesDiaIds,
      nowMs,
      ignorarModoHistorico,
    });

    for (const item of minutagem) {
      if (item.ausenteNoDia) {
        ausentesNoDia.push({ time, associado: item.associado });
        continue;
      }
      presentesTotal += 1;
      if (item.meta15Cumprida) {
        cumpriram.push({
          time,
          associado: item.associado,
          segundosTotal: item.segundosTotal,
          faltaSegundosPara15: item.faltaSegundosPara15,
          detalhesPorJogo: item.detalhesPorJogo,
          ...(item.historicoDispensado ? { dispensadoHistorico: true } : {}),
        });
      }
      if (!item.meta15Cumprida && item.segundosTotal < META_MINUTAGEM_DIA_SEGUNDOS) {
        abaixoDe15.push({
          time,
          associado: item.associado,
          segundosTotal: item.segundosTotal,
          faltaSegundosPara15: item.faltaSegundosPara15,
          detalhesPorJogo: item.detalhesPorJogo,
        });
      }
    }
  }

  cumpriram.sort(
    (a, b) =>
      a.time.nomeTime.localeCompare(b.time.nomeTime, 'pt-BR') ||
      (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      )
  );

  abaixoDe15.sort(
    (a, b) =>
      a.segundosTotal - b.segundosTotal ||
      a.time.nomeTime.localeCompare(b.time.nomeTime, 'pt-BR') ||
      (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      )
  );

  ausentesNoDia.sort(
    (a, b) =>
      a.time.nomeTime.localeCompare(b.time.nomeTime, 'pt-BR') ||
      (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      )
  );

  return {
    diaChave,
    jogosDoDiaCount: jogosDoDia.length,
    jogosFinalizadosCount,
    todosJogosEncerrados,
    presentesTotal,
    cumpriram,
    abaixoDe15,
    ausentesNoDia,
    regraCumprida: todosJogosEncerrados && (isHistoricoEncerrado || abaixoDe15.length === 0),
    isHistoricoEncerrado,
  };
}

function isPrazoEncerradoLocal(
  prazo: { encerraEm?: string | null; encerrada?: boolean } | undefined,
  nowMs: number
): boolean {
  if (!prazo) return false;
  if (prazo.encerrada) return true;
  if (!prazo.encerraEm) return false;
  const targetMs = Date.parse(prazo.encerraEm);
  return !Number.isNaN(targetMs) && targetMs <= nowMs;
}

export function computeMelhoresDaRodadaPorJogador(params: {
  jogos: Jogo[];
  revelacoesRodada?: RevelacaoRodada[];
  votosCapitaes?: VotoCapitaoRodada[];
  selecaoPrazos?: Record<number, { encerraEm?: string | null; encerrada?: boolean }>;
  associados: Associado[];
  eventos: JogoEvento[];
  sumulas: SumulaJogo[];
  nowMs?: number;
}): Record<string, number> {
  const counts: Record<string, number> = {};
  const now = params.nowMs ?? Date.now();
  const dynamicRounds = Array.from(
    new Set([
      ...getRodadasCampeonato(params.jogos),
      ...(params.revelacoesRodada || []).map((r) => r.rodada),
      ...(params.votosCapitaes || []).map((v) => v.rodada),
    ])
  )
    .filter((r) => Number.isInteger(r) && r >= 1 && r < RODADA_SELECAO_CAMPEONATO)
    .map((r) => (r >= 3 ? 3 : r));
  const uniqueDays = Array.from(new Set(dynamicRounds)).sort((a, b) => a - b);

  for (const r of uniqueDays) {
    const matchesDia = (rod: number) =>
      r === 3 ? rod >= 3 && rod < RODADA_SELECAO_CAMPEONATO : rod === r;
    const rev =
      (params.revelacoesRodada || []).find((x) => x.rodada === r && x.revelada) ||
      (r === 3
        ? (params.revelacoesRodada || []).find(
            (x) => x.rodada > 3 && x.rodada < RODADA_SELECAO_CAMPEONATO && x.revelada
          )
        : undefined);
    let winnerId = rev?.melhorJogadorId;
    if (!winnerId) {
      const closed = isPrazoEncerradoLocal(params.selecaoPrazos?.[r], now);
      const rVotes = (params.votosCapitaes || []).filter((v) => matchesDia(v.rodada));
      if (closed && rVotes.length > 0) {
        winnerId = calcularResultadoSelecaoLivre({
          rodada: r,
          votos: rVotes,
          associados: params.associados,
          jogos: params.jogos,
          eventos: params.eventos,
          sumulas: params.sumulas,
        }).melhorJogadorId;
      }
    }
    if (winnerId) {
      counts[winnerId] = (counts[winnerId] || 0) + 1;
    }
  }
  return counts;
}




