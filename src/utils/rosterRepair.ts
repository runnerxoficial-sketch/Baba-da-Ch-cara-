import {
  INITIAL_ASSOCIADOS,
  INITIAL_ELENCO_JOGADORES,
} from '../data/initialData';
import {
  Associado,
  ClubStoreState,
  ElencoJogador,
  JogoEvento,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';

export const APP_BUILD_TIME_ISO: string =
  typeof __APP_BUILD_TIME__ !== 'undefined' && __APP_BUILD_TIME__
    ? __APP_BUILD_TIME__
    : new Date().toISOString();

export function formatAppBuildVersion(iso: string = APP_BUILD_TIME_ISO): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

export const APP_BUILD_VERSION_LABEL = formatAppBuildVersion(APP_BUILD_TIME_ISO);

export function formatTimeHHMM(iso?: string | null): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function normalizeRosterName(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function downloadStoreBackupJson(
  state: ClubStoreState,
  prefix: string = 'baba_backup'
): void {
  if (typeof window === 'undefined') return;
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      appVersion: APP_BUILD_TIME_ISO,
      state,
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `${prefix}_${dateStamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export interface RosterTeamDiagnostic {
  timeId: string;
  nomeTime: string;
  countBefore: number;
  countAfter: number;
  expectedCount: number;
  isEmpty: boolean;
}

export interface RosterRepairedPlayerInfo {
  associadoId: string;
  nome: string;
  timeId: string;
  timeNome: string;
  fonte: 'elencoJogadores' | 'initialSeed' | 'sumulaEvento';
}

export interface RosterDiagnosisReport {
  totalAssociados: number;
  associadosComTimeValido: number;
  associadosSemTime: number;
  associadosTimeInvalido: number;
  expectedTeamPlayersCount: number;
  teams: RosterTeamDiagnostic[];
  emptyTeamIds: string[];
  recuperaveis: RosterRepairedPlayerInfo[];
  associadosFaltantesDoSeed: number;
  hasProblems: boolean;
  summaryLines: string[];
}

export interface RosterRepairResult {
  nextState: ClubStoreState;
  reportBefore: RosterDiagnosisReport;
  reportAfter: RosterDiagnosisReport;
  repairedPlayers: RosterRepairedPlayerInfo[];
  addedSeedAssociatesCount: number;
}

function buildSeedIndexes() {
  const byId = new Map<string, Associado>();
  const byNormName = new Map<string, Associado>();

  for (const seed of INITIAL_ASSOCIADOS) {
    byId.set(seed.id, seed);
    const n1 = normalizeRosterName(seed.nome);
    const n2 = normalizeRosterName(seed.apelido);
    if (n1 && !byNormName.has(n1)) byNormName.set(n1, seed);
    if (n2 && !byNormName.has(n2)) byNormName.set(n2, seed);
  }
  return { byId, byNormName };
}

export function diagnosticarElencos(
  associados: Associado[],
  times: TimeCampeonato[],
  elencoJogadores: ElencoJogador[] = [],
  sumulas: SumulaJogo[] = [],
  eventos: JogoEvento[] = [],
  jogos: ClubStoreState['jogos'] = []
): RosterDiagnosisReport {
  const validTeamIds = new Set(times.map((t) => t.id));
  const teamNameMap = new Map(times.map((t) => [t.id, t.nomeTime]));
  const countByTeam = new Map<string, number>();
  times.forEach((t) => countByTeam.set(t.id, 0));

  let associadosComTimeValido = 0;
  let associadosSemTime = 0;
  let associadosTimeInvalido = 0;

  for (const a of associados) {
    if (!a.timeId) {
      associadosSemTime += 1;
    } else if (validTeamIds.has(a.timeId)) {
      associadosComTimeValido += 1;
      countByTeam.set(a.timeId, (countByTeam.get(a.timeId) || 0) + 1);
    } else {
      associadosTimeInvalido += 1;
    }
  }

  // Expected per-team counts from INITIAL_ASSOCIADOS + elencoJogadores
  const expectedByTeam = new Map<string, number>();
  const seedExpectedIds = new Set<string>();
  for (const seed of INITIAL_ASSOCIADOS) {
    if (seed.timeId && validTeamIds.has(seed.timeId)) {
      seedExpectedIds.add(seed.id);
      expectedByTeam.set(seed.timeId, (expectedByTeam.get(seed.timeId) || 0) + 1);
    }
  }
  for (const el of elencoJogadores) {
    if (validTeamIds.has(el.timeId)) {
      seedExpectedIds.add(el.associadoId);
    }
  }

  // Build candidate recoveries without mutating inputs
  const elencoByAssoc = new Map<string, ElencoJogador>();
  for (const el of elencoJogadores) {
    if (el.associadoId && el.timeId && validTeamIds.has(el.timeId)) {
      elencoByAssoc.set(el.associadoId, el);
    }
  }
  // Also fallback to INITIAL_ELENCO_JOGADORES if elencoJogadores is empty/partial
  for (const el of INITIAL_ELENCO_JOGADORES) {
    if (!elencoByAssoc.has(el.associadoId) && validTeamIds.has(el.timeId)) {
      elencoByAssoc.set(el.associadoId, el);
    }
  }

  const { byId: seedById, byNormName: seedByName } = buildSeedIndexes();
  const jogoById = new Map(jogos.map((j) => [j.id, j]));

  const sumulaTeamCounts = new Map<string, Map<string, number>>();
  const addTeamVote = (assocId: string, timeId?: string) => {
    if (!assocId || !timeId || !validTeamIds.has(timeId)) return;
    const m = sumulaTeamCounts.get(assocId) || new Map<string, number>();
    m.set(timeId, (m.get(timeId) || 0) + 1);
    sumulaTeamCounts.set(assocId, m);
  };

  for (const s of sumulas) {
    const j = jogoById.get(s.jogoId);
    if (!j) continue;
    for (const id of s.escalacaoMandanteIds || []) addTeamVote(id, j.timeMandanteId);
    for (const id of s.escalacaoVisitanteIds || []) addTeamVote(id, j.timeVisitanteId);
  }
  for (const ev of eventos) {
    if (ev.associadoId && ev.timeId) addTeamVote(ev.associadoId, ev.timeId);
    if (ev.assistenciaId && ev.timeId) addTeamVote(ev.assistenciaId, ev.timeId);
  }

  const recuperaveis: RosterRepairedPlayerInfo[] = [];
  const afterByTeam = new Map(countByTeam);

  for (const a of associados) {
    const hasValidTime = Boolean(a.timeId && validTeamIds.has(a.timeId));
    if (hasValidTime) continue;

    // 1) elencoJogadores
    const fromElenco = elencoByAssoc.get(a.id);
    if (fromElenco && validTeamIds.has(fromElenco.timeId)) {
      const targetTeam = fromElenco.timeId;
      afterByTeam.set(targetTeam, (afterByTeam.get(targetTeam) || 0) + 1);
      recuperaveis.push({
        associadoId: a.id,
        nome: a.apelido || a.nome,
        timeId: targetTeam,
        timeNome: teamNameMap.get(targetTeam) || targetTeam,
        fonte: 'elencoJogadores',
      });
      continue;
    }

    // 2) INITIAL_ASSOCIADOS by id or normalized name
    const fromSeed =
      seedById.get(a.id) ||
      seedByName.get(normalizeRosterName(a.nome)) ||
      seedByName.get(normalizeRosterName(a.apelido));
    if (fromSeed?.timeId && validTeamIds.has(fromSeed.timeId)) {
      const targetTeam = fromSeed.timeId;
      afterByTeam.set(targetTeam, (afterByTeam.get(targetTeam) || 0) + 1);
      recuperaveis.push({
        associadoId: a.id,
        nome: a.apelido || a.nome,
        timeId: targetTeam,
        timeNome: teamNameMap.get(targetTeam) || targetTeam,
        fonte: 'initialSeed',
      });
      continue;
    }

    // 3) sumulas / eventos
    const votes = sumulaTeamCounts.get(a.id);
    if (votes && votes.size > 0) {
      let bestTeam = '';
      let bestCount = -1;
      for (const [tid, c] of votes.entries()) {
        if (c > bestCount) {
          bestTeam = tid;
          bestCount = c;
        }
      }
      if (bestTeam && validTeamIds.has(bestTeam)) {
        afterByTeam.set(bestTeam, (afterByTeam.get(bestTeam) || 0) + 1);
        recuperaveis.push({
          associadoId: a.id,
          nome: a.apelido || a.nome,
          timeId: bestTeam,
          timeNome: teamNameMap.get(bestTeam) || bestTeam,
          fonte: 'sumulaEvento',
        });
      }
    }
  }

  // Check missing seed players not present at all in associados
  const existingIds = new Set(associados.map((a) => a.id));
  const existingNames = new Set(
    associados.flatMap((a) => [normalizeRosterName(a.nome), normalizeRosterName(a.apelido)]).filter(Boolean)
  );
  let associadosFaltantesDoSeed = 0;
  for (const seed of INITIAL_ASSOCIADOS) {
    const present =
      existingIds.has(seed.id) ||
      existingNames.has(normalizeRosterName(seed.nome)) ||
      existingNames.has(normalizeRosterName(seed.apelido));
    if (!present) {
      associadosFaltantesDoSeed += 1;
      if (seed.timeId && validTeamIds.has(seed.timeId)) {
        afterByTeam.set(seed.timeId, (afterByTeam.get(seed.timeId) || 0) + 1);
      }
    }
  }

  const teamRows: RosterTeamDiagnostic[] = times.map((t) => {
    const countBefore = countByTeam.get(t.id) || 0;
    const countAfter = afterByTeam.get(t.id) || countBefore;
    const expectedCount = expectedByTeam.get(t.id) || countBefore;
    return {
      timeId: t.id,
      nomeTime: t.nomeTime,
      countBefore,
      countAfter,
      expectedCount,
      isEmpty: countBefore === 0,
    };
  });

  const emptyTeamIds = teamRows.filter((t) => t.isEmpty).map((t) => t.timeId);
  const expectedTeamPlayersCount = Math.max(
    seedExpectedIds.size,
    associadosComTimeValido
  );
  const hasProblems =
    emptyTeamIds.length > 0 ||
    associadosTimeInvalido > 0 ||
    recuperaveis.length > 0 ||
    associadosFaltantesDoSeed > 0;

  const summaryLines = [
    ...teamRows.map(
      (t) =>
        `${t.nomeTime}: ${t.countBefore} atleta(s) atual${t.countAfter !== t.countBefore ? ` -> ${t.countAfter} após reparo` : ''}`
    ),
  ];
  if (associadosTimeInvalido > 0) {
    summaryLines.push(`${associadosTimeInvalido} associado(s) com timeId inválido.`);
  }
  if (recuperaveis.length > 0) {
    summaryLines.push(`${recuperaveis.length} associado(s) com vínculo recuperável (elenco/seed/súmula).`);
  }
  if (associadosFaltantesDoSeed > 0) {
    summaryLines.push(`${associadosFaltantesDoSeed} atleta(s) do elenco inicial ausente(s) na lista.`);
  }

  return {
    totalAssociados: associados.length,
    associadosComTimeValido,
    associadosSemTime,
    associadosTimeInvalido,
    expectedTeamPlayersCount,
    teams: teamRows,
    emptyTeamIds,
    recuperaveis,
    associadosFaltantesDoSeed,
    hasProblems,
    summaryLines,
  };
}

export function repararElencosState(state: ClubStoreState): RosterRepairResult {
  const reportBefore = diagnosticarElencos(
    state.associados,
    state.times,
    state.elencoJogadores,
    state.sumulas,
    state.eventos,
    state.jogos
  );

  const validTeamIds = new Set(state.times.map((t) => t.id));
  const teamNameMap = new Map(state.times.map((t) => [t.id, t.nomeTime]));
  const elencoByAssoc = new Map<string, ElencoJogador>();
  for (const el of state.elencoJogadores || []) {
    if (el.associadoId && el.timeId && validTeamIds.has(el.timeId)) {
      elencoByAssoc.set(el.associadoId, el);
    }
  }
  for (const el of INITIAL_ELENCO_JOGADORES) {
    if (!elencoByAssoc.has(el.associadoId) && validTeamIds.has(el.timeId)) {
      elencoByAssoc.set(el.associadoId, el);
    }
  }

  const { byId: seedById, byNormName: seedByName } = buildSeedIndexes();
  const jogoById = new Map((state.jogos || []).map((j) => [j.id, j]));
  const sumulaTeamCounts = new Map<string, Map<string, number>>();
  const addTeamVote = (assocId: string, timeId?: string) => {
    if (!assocId || !timeId || !validTeamIds.has(timeId)) return;
    const m = sumulaTeamCounts.get(assocId) || new Map<string, number>();
    m.set(timeId, (m.get(timeId) || 0) + 1);
    sumulaTeamCounts.set(assocId, m);
  };

  for (const s of state.sumulas || []) {
    const j = jogoById.get(s.jogoId);
    if (!j) continue;
    for (const id of s.escalacaoMandanteIds || []) addTeamVote(id, j.timeMandanteId);
    for (const id of s.escalacaoVisitanteIds || []) addTeamVote(id, j.timeVisitanteId);
  }
  for (const ev of state.eventos || []) {
    if (ev.associadoId && ev.timeId) addTeamVote(ev.associadoId, ev.timeId);
    if (ev.assistenciaId && ev.timeId) addTeamVote(ev.assistenciaId, ev.timeId);
  }

  const repairedPlayers: RosterRepairedPlayerInfo[] = [];

  // Preserve ALL personal fields (telefone, email, senhaHash, fotoDataUrl, observacoes, statusClinico, etc.)
  const nextAssociados = state.associados.map((assoc) => {
    const hasValidTime = Boolean(assoc.timeId && validTeamIds.has(assoc.timeId));
    if (hasValidTime) {
      // Fill only missing numeroCamisa / ehGoleiro / ehCapitao if absent
      const fromElenco = elencoByAssoc.get(assoc.id);
      const fromSeed =
        seedById.get(assoc.id) ||
        seedByName.get(normalizeRosterName(assoc.nome)) ||
        seedByName.get(normalizeRosterName(assoc.apelido));
      return {
        ...assoc,
        numeroCamisa: assoc.numeroCamisa ?? fromElenco?.numeroCamisa ?? fromSeed?.numeroCamisa,
        ehGoleiro: assoc.ehGoleiro ?? fromElenco?.ehGoleiro ?? fromSeed?.ehGoleiro,
        ehCapitao: assoc.ehCapitao ?? fromElenco?.ehCapitao ?? fromSeed?.ehCapitao,
      };
    }

    const fromElenco = elencoByAssoc.get(assoc.id);
    if (fromElenco && validTeamIds.has(fromElenco.timeId)) {
      repairedPlayers.push({
        associadoId: assoc.id,
        nome: assoc.apelido || assoc.nome,
        timeId: fromElenco.timeId,
        timeNome: teamNameMap.get(fromElenco.timeId) || fromElenco.timeId,
        fonte: 'elencoJogadores',
      });
      return {
        ...assoc,
        timeId: fromElenco.timeId,
        numeroCamisa: assoc.numeroCamisa ?? fromElenco.numeroCamisa,
        ehGoleiro: assoc.ehGoleiro ?? fromElenco.ehGoleiro,
        ehCapitao: assoc.ehCapitao ?? fromElenco.ehCapitao,
      };
    }

    const fromSeed =
      seedById.get(assoc.id) ||
      seedByName.get(normalizeRosterName(assoc.nome)) ||
      seedByName.get(normalizeRosterName(assoc.apelido));
    if (fromSeed?.timeId && validTeamIds.has(fromSeed.timeId)) {
      repairedPlayers.push({
        associadoId: assoc.id,
        nome: assoc.apelido || assoc.nome,
        timeId: fromSeed.timeId,
        timeNome: teamNameMap.get(fromSeed.timeId) || fromSeed.timeId,
        fonte: 'initialSeed',
      });
      return {
        ...assoc,
        timeId: fromSeed.timeId,
        numeroCamisa: assoc.numeroCamisa ?? fromSeed.numeroCamisa,
        ehGoleiro: assoc.ehGoleiro ?? fromSeed.ehGoleiro,
        ehCapitao: assoc.ehCapitao ?? fromSeed.ehCapitao,
      };
    }

    const votes = sumulaTeamCounts.get(assoc.id);
    if (votes && votes.size > 0) {
      let bestTeam = '';
      let bestCount = -1;
      for (const [tid, c] of votes.entries()) {
        if (c > bestCount) {
          bestTeam = tid;
          bestCount = c;
        }
      }
      if (bestTeam && validTeamIds.has(bestTeam)) {
        repairedPlayers.push({
          associadoId: assoc.id,
          nome: assoc.apelido || assoc.nome,
          timeId: bestTeam,
          timeNome: teamNameMap.get(bestTeam) || bestTeam,
          fonte: 'sumulaEvento',
        });
        return {
          ...assoc,
          timeId: bestTeam,
        };
      }
    }

    return assoc;
  });

  // Also restore any completely missing seed associates without touching existing ones
  const existingIds = new Set(nextAssociados.map((a) => a.id));
  const existingNames = new Set(
    nextAssociados.flatMap((a) => [normalizeRosterName(a.nome), normalizeRosterName(a.apelido)]).filter(Boolean)
  );
  let addedSeedAssociatesCount = 0;
  for (const seed of INITIAL_ASSOCIADOS) {
    const present =
      existingIds.has(seed.id) ||
      existingNames.has(normalizeRosterName(seed.nome)) ||
      existingNames.has(normalizeRosterName(seed.apelido));
    if (!present) {
      nextAssociados.push({ ...seed });
      addedSeedAssociatesCount += 1;
      if (seed.timeId && validTeamIds.has(seed.timeId)) {
        repairedPlayers.push({
          associadoId: seed.id,
          nome: seed.apelido || seed.nome,
          timeId: seed.timeId,
          timeNome: teamNameMap.get(seed.timeId) || seed.timeId,
          fonte: 'initialSeed',
        });
      }
    }
  }

  // Rebuild missing elencoJogadores entries cleanly without dropping valid ones
  const existingElencoPairs = new Set(
    (state.elencoJogadores || []).map((e) => `${e.timeId}::${e.associadoId}`)
  );
  const nextElencoJogadores = [...(state.elencoJogadores || [])];
  nextAssociados.forEach((a) => {
    if (!a.timeId || !validTeamIds.has(a.timeId)) return;
    const key = `${a.timeId}::${a.id}`;
    if (!existingElencoPairs.has(key)) {
      existingElencoPairs.add(key);
      nextElencoJogadores.push({
        id: `elenco-${a.timeId}-${a.id}`,
        campeonatoId: state.campeonatoAtual.id,
        timeId: a.timeId,
        associadoId: a.id,
        numeroCamisa: a.numeroCamisa ?? 99,
        ehGoleiro: Boolean(a.ehGoleiro),
        ehCapitao: Boolean(a.ehCapitao),
      });
    }
  });

  const nextState: ClubStoreState = {
    ...state,
    associados: nextAssociados,
    elencoJogadores: nextElencoJogadores,
  };

  const reportAfter = diagnosticarElencos(
    nextState.associados,
    nextState.times,
    nextState.elencoJogadores,
    nextState.sumulas,
    nextState.eventos,
    nextState.jogos
  );

  return {
    nextState,
    reportBefore,
    reportAfter,
    repairedPlayers,
    addedSeedAssociatesCount,
  };
}

export function hasMinimumRosterIntegrity(state: Pick<ClubStoreState, 'associados' | 'times' | 'elencoJogadores'>): {
  ok: boolean;
  validCount: number;
  expectedCount: number;
  pct: number;
} {
  const validTeamIds = new Set((state.times || []).map((t) => t.id));
  if (validTeamIds.size === 0) {
    return { ok: true, validCount: 0, expectedCount: 0, pct: 100 };
  }
  const seedTeamPlayersCount = INITIAL_ASSOCIADOS.filter(
    (a) => Boolean(a.timeId && validTeamIds.has(a.timeId))
  ).length;
  const elencoCount = (state.elencoJogadores || []).filter((e) =>
    validTeamIds.has(e.timeId)
  ).length;
  const expectedCount = Math.max(seedTeamPlayersCount, elencoCount, 1);
  const validCount = (state.associados || []).filter(
    (a) => Boolean(a.timeId && validTeamIds.has(a.timeId))
  ).length;
  const pct = Math.round((validCount / expectedCount) * 100);
  // Refuse publishing when fewer than 50% of championship team associates have a valid timeId
  return {
    ok: validCount * 2 >= expectedCount,
    validCount,
    expectedCount,
    pct,
  };
}
