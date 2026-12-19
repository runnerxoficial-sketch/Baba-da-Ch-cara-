import {
  INITIAL_ASSOCIADOS,
  INITIAL_ELENCO_JOGADORES,
  INITIAL_TIMES,
  JOGOS_OFICIAIS_12_EDICAO,
  RODADA_3_FINAL_SYNC_VERSION,
} from '../data/initialData';
import {
  Associado,
  ClassificacaoImportadaItem,
  ClubStoreState,
  ElencoJogador,
  EscalacaoTime,
  Jogo,
  JogoEvento,
  PresencaRegistro,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import {
  calcularClassificacaoCompleta,
  limparJogosDuplicadosState,
  ordenarJogos,
} from './tournamentEngine';

export const APP_BUILD_TIME_ISO: string =
  typeof __APP_BUILD_TIME__ !== 'undefined' && __APP_BUILD_TIME__
    ? __APP_BUILD_TIME__
    : new Date().toISOString();

export function formatAppBuildVersion(iso: string = APP_BUILD_TIME_ISO): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const yyyy = String(d.getFullYear());
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `v${yyyy}.${mm}.${dd} · ${dd}/${mm}/${yyyy} ${hh}:${min}`;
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
    if (a.substituidoPorLesao) continue;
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
    if (assoc.substituidoPorLesao) {
      return assoc;
    }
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
    if (a.substituidoPorLesao || !a.timeId || !validTeamIds.has(a.timeId)) return;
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

export const OFFICIAL_TEAM_NAME_TO_ID: Record<string, string> = {
  'boca juniors': 'time-boca',
  'cruzeiro': 'time-cruzeiro',
  'independiente del valle': 'time-del-valle',
  'penarol': 'time-penarol',
  'river plate': 'time-river',
};

const OFFICIAL_TEAM_ALIASES_TO_ID: Record<string, string> = {
  ...OFFICIAL_TEAM_NAME_TO_ID,
  'boca': 'time-boca',
  'cabj': 'time-boca',
  'cru': 'time-cruzeiro',
  'del valle': 'time-del-valle',
  'ind del valle': 'time-del-valle',
  'independiente del vale': 'time-del-valle',
  'idv': 'time-del-valle',
  'pen': 'time-penarol',
  'river': 'time-river',
  'carp': 'time-river',
};

export function resolveOfficialTeamIdByName(
  nomeTime?: string | null,
  sigla?: string | null
): string | null {
  const normName = normalizeRosterName(nomeTime);
  if (normName && OFFICIAL_TEAM_NAME_TO_ID[normName]) {
    return OFFICIAL_TEAM_NAME_TO_ID[normName];
  }
  if (normName && OFFICIAL_TEAM_ALIASES_TO_ID[normName]) {
    return OFFICIAL_TEAM_ALIASES_TO_ID[normName];
  }
  const normSigla = normalizeRosterName(sigla);
  if (normSigla && OFFICIAL_TEAM_ALIASES_TO_ID[normSigla]) {
    return OFFICIAL_TEAM_ALIASES_TO_ID[normSigla];
  }
  return null;
}

export interface TeamIdNormalizationResult {
  nextState: ClubStoreState;
  changed: boolean;
  idMap: Record<string, string>;
  normalizedTeamsCount: number;
  mergedDuplicateTeamsCount: number;
  updatedRefs: {
    jogos: number;
    eventos: number;
    sumulas: number;
    associados: number;
    elencoJogadores: number;
    votos: number;
    capasDoAno: number;
    classificacaoImportada: number;
    outros: number;
  };
  summaryLines: string[];
}

export function normalizarIdsDeTimes(state: ClubStoreState): TeamIdNormalizationResult {
  const rawTimes = Array.isArray(state.times) ? state.times : [];
  const seedById = new Map(INITIAL_TIMES.map((t) => [t.id, t]));
  const idRemap = new Map<string, string>();
  const grouped = new Map<string, TimeCampeonato[]>();

  for (const t of rawTimes) {
    if (!t) continue;
    const officialId = resolveOfficialTeamIdByName(t.nomeTime, t.sigla);
    const normName = normalizeRosterName(t.nomeTime);
    const groupKey = officialId || normName || t.id;
    const list = grouped.get(groupKey) || [];
    list.push(t);
    grouped.set(groupKey, list);
  }

  let normalizedTeamsCount = 0;
  let mergedDuplicateTeamsCount = 0;
  const mergedTimes: TimeCampeonato[] = [];

  for (const [groupKey, group] of grouped.entries()) {
    const officialId =
      resolveOfficialTeamIdByName(group[0]?.nomeTime, group[0]?.sigla) ||
      (seedById.has(groupKey) ? groupKey : null);
    const seed = officialId ? seedById.get(officialId) : undefined;
    const sortedGroup = [...group].sort((a, b) => {
      const aOfficial = officialId && a.id === officialId ? 1 : 0;
      const bOfficial = officialId && b.id === officialId ? 1 : 0;
      if (bOfficial !== aOfficial) return bOfficial - aOfficial;
      const aCap = a.capitaoAssociadoId ? 1 : 0;
      const bCap = b.capitaoAssociadoId ? 1 : 0;
      return bCap - aCap;
    });

    const primary = sortedGroup[0];
    const targetId = officialId || primary.id;
    if (sortedGroup.length > 1) {
      mergedDuplicateTeamsCount += sortedGroup.length - 1;
    }

    let mergedTeam: TimeCampeonato = {
      ...(seed || {}),
      ...primary,
      id: targetId,
      campeonatoId: primary.campeonatoId || seed?.campeonatoId || state.campeonatoAtual?.id || '',
      slotNumero: seed?.slotNumero ?? primary.slotNumero,
      nomeTime: seed?.nomeTime || primary.nomeTime,
      sigla: primary.sigla || seed?.sigla,
      definido: primary.definido ?? seed?.definido ?? true,
      corPrimaria: primary.corPrimaria || seed?.corPrimaria || '#1E3A8A',
      corSecundaria: primary.corSecundaria || seed?.corSecundaria || '#FFFFFF',
      escudoUrl:
        sortedGroup.find((g) => g.escudoUrl)?.escudoUrl ||
        primary.escudoUrl ||
        seed?.escudoUrl,
      capitaoAssociadoId:
        sortedGroup.find((g) => g.capitaoAssociadoId)?.capitaoAssociadoId ||
        seed?.capitaoAssociadoId,
    };

    for (const item of sortedGroup) {
      if (item.id && item.id !== targetId) {
        idRemap.set(item.id, targetId);
        normalizedTeamsCount += 1;
      }
      if (!mergedTeam.sigla && item.sigla) {
        mergedTeam = { ...mergedTeam, sigla: item.sigla };
      }
    }

    mergedTimes.push(mergedTeam);
  }

  // Garante presença dos 5 clubes oficiais caso algum tenha sido removido em sincronizações anteriores
  const presentIds = new Set(mergedTimes.map((t) => t.id));
  for (const seed of INITIAL_TIMES) {
    if (!presentIds.has(seed.id)) {
      mergedTimes.push({ ...seed });
      presentIds.add(seed.id);
    }
  }

  const finalTimes = mergedTimes
    .sort((a, b) => (a.slotNumero ?? 99) - (b.slotNumero ?? 99))
    .slice(0, Math.max(5, mergedTimes.length));

  const mapTeamId = (tid?: string): string => {
    if (!tid) return tid || '';
    const direct = idRemap.get(tid);
    if (direct) return direct;
    // Se um registro solto usou o próprio nome normalizado como timeId, resolve também
    const byName = resolveOfficialTeamIdByName(tid);
    if (byName && presentIds.has(byName)) return byName;
    return tid;
  };

  let jogosUpdated = 0;
  const nextJogos = (state.jogos || []).map((j) => {
    const m = mapTeamId(j.timeMandanteId);
    const v = mapTeamId(j.timeVisitanteId);
    if (m !== j.timeMandanteId || v !== j.timeVisitanteId) {
      jogosUpdated += 1;
      return { ...j, timeMandanteId: m, timeVisitanteId: v };
    }
    return j;
  });

  let eventosUpdated = 0;
  const nextEventos = (state.eventos || []).map((ev) => {
    const tid = mapTeamId(ev.timeId);
    if (tid !== ev.timeId) {
      eventosUpdated += 1;
      return { ...ev, timeId: tid };
    }
    return ev;
  });

  let sumulasUpdated = 0;
  const nextSumulas = (state.sumulas || []).map((s) => {
    if (!Array.isArray(s.penaltis) || s.penaltis.length === 0) return s;
    let changedPen = false;
    const nextPenaltis = s.penaltis.map((p) => {
      const tid = mapTeamId(p.timeId);
      if (tid !== p.timeId) {
        changedPen = true;
        return { ...p, timeId: tid };
      }
      return p;
    });
    if (changedPen) {
      sumulasUpdated += 1;
      return { ...s, penaltis: nextPenaltis };
    }
    return s;
  });

  let associadosUpdated = 0;
  const nextAssociados = (state.associados || []).map((a) => {
    if (!a.timeId) return a;
    const tid = mapTeamId(a.timeId);
    if (tid !== a.timeId) {
      associadosUpdated += 1;
      return { ...a, timeId: tid };
    }
    return a;
  });

  let elencoUpdated = 0;
  const elencoDedup = new Map<string, ElencoJogador>();
  for (const el of state.elencoJogadores || []) {
    const tid = mapTeamId(el.timeId);
    if (tid !== el.timeId) elencoUpdated += 1;
    const pairKey = `${tid}::${el.associadoId}`;
    const existing = elencoDedup.get(pairKey);
    const updatedId = tid !== el.timeId ? `elenco-${tid}-${el.associadoId}` : el.id;
    const candidate: ElencoJogador =
      tid !== el.timeId ? { ...el, id: updatedId, timeId: tid } : el;
    if (!existing) {
      elencoDedup.set(pairKey, candidate);
    } else {
      elencoUpdated += 1;
      elencoDedup.set(pairKey, {
        ...existing,
        ...candidate,
        ehGoleiro: existing.ehGoleiro || candidate.ehGoleiro,
        ehCapitao: existing.ehCapitao || candidate.ehCapitao,
      });
    }
  }
  const nextElencoJogadores = Array.from(elencoDedup.values());

  let votosUpdated = 0;
  const nextVotosCapitaes = Array.isArray(state.votosCapitaes)
    ? state.votosCapitaes.map((v) => {
        const tid = mapTeamId(v.timeId);
        if (tid !== v.timeId) {
          votosUpdated += 1;
          return { ...v, timeId: tid };
        }
        return v;
      })
    : state.votosCapitaes;

  let capasUpdated = 0;
  const nextEventosPontuacao = Array.isArray(state.eventosPontuacao)
    ? state.eventosPontuacao.map((ev) => {
        let evChanged = false;
        const nextCampId = ev.campeaoTimeId ? idRemap.get(ev.campeaoTimeId) || ev.campeaoTimeId : ev.campeaoTimeId;
        const nextViceId = ev.viceTimeId ? idRemap.get(ev.viceTimeId) || ev.viceTimeId : ev.viceTimeId;
        if (nextCampId !== ev.campeaoTimeId || nextViceId !== ev.viceTimeId) {
          evChanged = true;
        }
        const nextEvTimes = (ev.times || []).map((et) => {
          const mappedEtId = idRemap.get(et.id);
          if (mappedEtId && mappedEtId !== et.id) {
            evChanged = true;
            return { ...et, id: mappedEtId };
          }
          return et;
        });
        if (evChanged) {
          capasUpdated += 1;
          return {
            ...ev,
            times: nextEvTimes,
            campeaoTimeId: nextCampId,
            ...(ev.viceTimeId ? { viceTimeId: nextViceId } : {}),
          };
        }
        return ev;
      })
    : state.eventosPontuacao;

  let classificacaoUpdated = 0;
  let nextClassificacaoImportada = state.classificacaoImportada;
  if (Array.isArray(state.classificacaoImportada)) {
    const classMap = new Map<string, ClassificacaoImportadaItem>();
    for (const row of state.classificacaoImportada) {
      const tid = mapTeamId(row.timeId);
      if (tid !== row.timeId) classificacaoUpdated += 1;
      if (!classMap.has(tid)) {
        classMap.set(tid, tid !== row.timeId ? { ...row, timeId: tid } : row);
      } else {
        classificacaoUpdated += 1;
      }
    }
    nextClassificacaoImportada = Array.from(classMap.values());
  }

  let outrosUpdated = 0;
  const nextGols = (state.gols || []).map((g) => {
    const tid = mapTeamId(g.timeId);
    if (tid !== g.timeId) {
      outrosUpdated += 1;
      return { ...g, timeId: tid };
    }
    return g;
  });

  const escalacoesMap = new Map<string, EscalacaoTime>();
  for (const esc of state.escalacoes || []) {
    const tid = mapTeamId(esc.timeId);
    if (tid !== esc.timeId) outrosUpdated += 1;
    const prevEsc = escalacoesMap.get(tid);
    if (!prevEsc) {
      escalacoesMap.set(tid, tid !== esc.timeId ? { ...esc, timeId: tid } : esc);
    } else {
      outrosUpdated += 1;
      escalacoesMap.set(tid, {
        timeId: tid,
        associadoIds: Array.from(new Set([...prevEsc.associadoIds, ...esc.associadoIds])),
      });
    }
  }
  const nextEscalacoes = Array.from(escalacoesMap.values());

  const presencasMap = new Map<string, PresencaRegistro>();
  for (const p of state.presencas || []) {
    const tid = mapTeamId(p.timeId);
    if (tid !== p.timeId) outrosUpdated += 1;
    const k = `${p.rodada}::${tid}::${p.associadoId}`;
    if (!presencasMap.has(k)) {
      presencasMap.set(k, tid !== p.timeId ? { ...p, timeId: tid } : p);
    }
  }
  const nextPresencas = Array.from(presencasMap.values());

  const changed =
    normalizedTeamsCount > 0 ||
    mergedDuplicateTeamsCount > 0 ||
    jogosUpdated > 0 ||
    eventosUpdated > 0 ||
    sumulasUpdated > 0 ||
    associadosUpdated > 0 ||
    elencoUpdated > 0 ||
    votosUpdated > 0 ||
    capasUpdated > 0 ||
    classificacaoUpdated > 0 ||
    outrosUpdated > 0 ||
    finalTimes.length !== rawTimes.length;

  const idMapObj: Record<string, string> = {};
  idRemap.forEach((v, k) => {
    idMapObj[k] = v;
  });

  const summaryLines: string[] = [];
  if (normalizedTeamsCount > 0) {
    summaryLines.push(`${normalizedTeamsCount} time(s) corrigido(s) para ID oficial.`);
  }
  if (mergedDuplicateTeamsCount > 0) {
    summaryLines.push(`${mergedDuplicateTeamsCount} time(s) duplicado(s) mesclado(s).`);
  }
  if (jogosUpdated > 0) summaryLines.push(`${jogosUpdated} jogo(s) atualizados.`);
  if (eventosUpdated > 0) summaryLines.push(`${eventosUpdated} evento(s) atualizados.`);
  if (sumulasUpdated > 0) summaryLines.push(`${sumulasUpdated} súmula(s) atualizadas.`);
  if (associadosUpdated > 0) summaryLines.push(`${associadosUpdated} associado(s) atualizados.`);
  if (elencoUpdated > 0) summaryLines.push(`${elencoUpdated} registro(s) de elenco atualizados.`);
  if (summaryLines.length === 0) {
    summaryLines.push('Todos os IDs de times e referências já estão normalizados.');
  }

  const nextState: ClubStoreState = {
    ...state,
    times: finalTimes,
    jogos: nextJogos,
    eventos: nextEventos,
    sumulas: nextSumulas,
    associados: nextAssociados,
    elencoJogadores: nextElencoJogadores,
    gols: nextGols,
    escalacoes: nextEscalacoes,
    presencas: nextPresencas,
    ...(nextVotosCapitaes !== undefined ? { votosCapitaes: nextVotosCapitaes } : {}),
    ...(nextEventosPontuacao !== undefined ? { eventosPontuacao: nextEventosPontuacao } : {}),
    ...(nextClassificacaoImportada !== undefined
      ? { classificacaoImportada: nextClassificacaoImportada }
      : {}),
  };

  return {
    nextState,
    changed,
    idMap: idMapObj,
    normalizedTeamsCount,
    mergedDuplicateTeamsCount,
    updatedRefs: {
      jogos: jogosUpdated,
      eventos: eventosUpdated,
      sumulas: sumulasUpdated,
      associados: associadosUpdated,
      elencoJogadores: elencoUpdated,
      votos: votosUpdated,
      capasDoAno: capasUpdated,
      classificacaoImportada: classificacaoUpdated,
      outros: outrosUpdated,
    },
    summaryLines,
  };
}

export interface Rodada3FinalReconcileResult {
  nextState: ClubStoreState;
  changed: boolean;
  changedGamesCount: number;
  removedExtraRound3Count: number;
  finalUpdated: boolean;
}

const PROTECTED_R1_R2_IDS = new Set([
  'jogo-01',
  'jogo-02',
  'jogo-03',
  'jogo-04',
  'jogo-05',
  'jogo-06',
  'jogo-07',
  'jogo-08',
  'jogo-09',
  'jogo-10',
  'jogo-11',
  'jogo-12',
  'jogo-13',
  'jogo-14',
]);

export function reconciliarRodada3EFinal(state: ClubStoreState): Rodada3FinalReconcileResult {
  if (state.campeonatoAtual?.id && state.campeonatoAtual.id !== 'camp-12-libertadores-2026') {
    return {
      nextState: state,
      changed: false,
      changedGamesCount: 0,
      removedExtraRound3Count: 0,
      finalUpdated: false,
    };
  }

  const origJogos = Array.isArray(state.jogos) ? state.jogos : [];
  const sumulaById = new Set((state.sumulas || []).map((s) => s.jogoId));
  const eventCountById = new Map<string, number>();
  for (const ev of state.eventos || []) {
    eventCountById.set(ev.jogoId, (eventCountById.get(ev.jogoId) || 0) + 1);
  }

  const canonicalR3Seeds = JOGOS_OFICIAIS_12_EDICAO.filter((j) =>
    /^jogo-(1[5-9]|20)$/.test(j.id)
  );
  const canonicalFinalSeed = JOGOS_OFICIAIS_12_EDICAO.find((j) => j.id === 'jogo-21');

  const isProtectedR1R2 = (j: Jogo): boolean =>
    PROTECTED_R1_R2_IDS.has(j.id) ||
    ((Number(j.rodada) === 1 || Number(j.rodada) === 2) &&
      j.fase !== 'final' &&
      !/^jogo-(1[5-9]|2[01])$/.test(j.id));

  const protectedGames: Jogo[] = [];
  const otherGames: Jogo[] = [];
  const r3Pool: Jogo[] = [];
  const finalPool: Jogo[] = [];

  for (const j of origJogos) {
    if (isProtectedR1R2(j)) {
      protectedGames.push(j);
      continue;
    }
    if (j.manualExtra) {
      otherGames.push(j);
      continue;
    }
    if (j.fase === 'final' || j.id === 'jogo-21' || Number(j.rodada) === 4) {
      finalPool.push(j);
      continue;
    }
    if (
      /^jogo-(1[5-9]|20)$/.test(j.id) ||
      Number(j.rodada) === 3 ||
      j.fase === 'returno'
    ) {
      r3Pool.push(j);
      continue;
    }
    otherGames.push(j);
  }

  const pairKey = (a?: string, b?: string) => [a || '', b || ''].sort().join('::');
  const candidateRank = (j: Jogo, targetId: string) => {
    const linked = sumulaById.has(j.id) || (eventCountById.get(j.id) || 0) > 0 ? 1 : 0;
    const statusW = j.status === 'finalizado' ? 3 : j.status === 'em_andamento' ? 2 : 1;
    const hasScore = j.placarMandante !== null && j.placarVisitante !== null ? 1 : 0;
    const exactId = j.id === targetId ? 1 : 0;
    return linked * 100 + statusW * 20 + hasScore * 5 + exactId;
  };

  const usedR3Ids = new Set<string>();
  const idRemap = new Map<string, { targetId: string; swapped: boolean }>();
  const reconciledR3: Jogo[] = [];

  for (const seed of canonicalR3Seeds) {
    const seedPair = pairKey(seed.timeMandanteId, seed.timeVisitanteId);
    const matching = r3Pool.filter(
      (j) =>
        !usedR3Ids.has(j.id) &&
        (j.id === seed.id ||
          (j.timeMandanteId &&
            j.timeVisitanteId &&
            pairKey(j.timeMandanteId, j.timeVisitanteId) === seedPair))
    );
    matching.forEach((m) => usedR3Ids.add(m.id));

    const sorted = [...matching].sort(
      (a, b) => candidateRank(b, seed.id) - candidateRank(a, seed.id)
    );
    const best = sorted[0];
    const bestSwapped = Boolean(
      best &&
        best.timeMandanteId === seed.timeVisitanteId &&
        best.timeVisitanteId === seed.timeMandanteId
    );

    if (best && (best.id !== seed.id || bestSwapped)) {
      idRemap.set(best.id, { targetId: seed.id, swapped: bestSwapped });
    }
    for (const dup of sorted.slice(1)) {
      const dupSwapped =
        dup.timeMandanteId === seed.timeVisitanteId &&
        dup.timeVisitanteId === seed.timeMandanteId;
      idRemap.set(dup.id, { targetId: seed.id, swapped: dupSwapped });
    }

    const bestScoreM = best ? (bestSwapped ? best.placarVisitante : best.placarMandante) : null;
    const bestScoreV = best ? (bestSwapped ? best.placarMandante : best.placarVisitante) : null;

    reconciledR3.push({
      ...seed,
      ...(best?.motivoAdiamento ? { motivoAdiamento: best.motivoAdiamento } : {}),
      ...(best?.novaDataAdiamento ? { novaDataAdiamento: best.novaDataAdiamento } : {}),
      ...(best?.observacoes ? { observacoes: best.observacoes } : {}),
      placarMandante: best ? bestScoreM : seed.placarMandante,
      placarVisitante: best ? bestScoreV : seed.placarVisitante,
      status: best?.status || seed.status,
    });
  }

  let removedExtraRound3Count = Math.max(0, usedR3Ids.size - canonicalR3Seeds.length);
  const leftoverR3 = r3Pool.filter((j) => !usedR3Ids.has(j.id));
  for (const extra of leftoverR3) {
    const isUnplayedTrash =
      extra.status === 'agendado' &&
      extra.placarMandante === null &&
      extra.placarVisitante === null;
    if (isUnplayedTrash) {
      removedExtraRound3Count += 1;
    } else {
      otherGames.push(extra);
    }
  }

  // Deduplica eventuais múltiplas finais não-manuais
  const sortedFinalPool = [...finalPool].sort((a, b) => {
    const manDiff = (b.finalDefinidaManualmente ? 1 : 0) - (a.finalDefinidaManualmente ? 1 : 0);
    if (manDiff !== 0) return manDiff;
    return candidateRank(b, 'jogo-21') - candidateRank(a, 'jogo-21');
  });
  const bestFinal = sortedFinalPool[0];
  if (bestFinal && bestFinal.id !== 'jogo-21') {
    idRemap.set(bestFinal.id, { targetId: 'jogo-21', swapped: false });
  }
  for (const dupFinal of sortedFinalPool.slice(1)) {
    const dupSwapped = Boolean(
      bestFinal &&
        bestFinal.timeMandanteId &&
        bestFinal.timeVisitanteId &&
        dupFinal.timeMandanteId === bestFinal.timeVisitanteId &&
        dupFinal.timeVisitanteId === bestFinal.timeMandanteId
    );
    idRemap.set(dupFinal.id, { targetId: 'jogo-21', swapped: dupSwapped });
  }

  // Remapeia súmulas, eventos, gols e votos caso IDs tenham sido unificados
  let nextSumulas = state.sumulas || [];
  let nextEventos = state.eventos || [];
  let nextGols = state.gols || [];
  let nextVotosCraque = state.votosCraque || [];

  if (idRemap.size > 0) {
    const sumulaByJogo = new Map<string, SumulaJogo>();
    for (const s of nextSumulas) {
      const remap = idRemap.get(s.jogoId);
      const targetId = remap ? remap.targetId : s.jogoId;
      const mapped: SumulaJogo = remap
        ? {
            ...s,
            jogoId: targetId,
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
      const existing = sumulaByJogo.get(targetId);
      if (!existing || (!existing.encerrada && mapped.encerrada)) {
        sumulaByJogo.set(targetId, mapped);
      }
    }
    nextSumulas = Array.from(sumulaByJogo.values());
    nextEventos = nextEventos.map((ev) => {
      const remap = idRemap.get(ev.jogoId);
      return remap ? { ...ev, jogoId: remap.targetId } : ev;
    });
    nextGols = nextGols.map((g) => {
      const remap = idRemap.get(g.jogoId);
      return remap ? { ...g, jogoId: remap.targetId } : g;
    });
    nextVotosCraque = nextVotosCraque.map((v) => {
      const remap = idRemap.get(v.jogoId);
      return remap ? { ...v, jogoId: remap.targetId } : v;
    });
  }

  const groupGamesForStanding = [...protectedGames, ...reconciledR3, ...otherGames].filter(
    (j) => j.fase !== 'final' && /^jogo-(0[1-9]|1\d|20)$/.test(j.id)
  );
  const all20Finalized =
    groupGamesForStanding.length === 20 &&
    groupGamesForStanding.every((j) => j.status === 'finalizado');

  const baseFinal: Jogo = canonicalFinalSeed || {
    id: 'jogo-21',
    campeonatoId: state.campeonatoAtual?.id || 'camp-12-libertadores-2026',
    numeroJogo: 21,
    ordem: 21,
    fase: 'final',
    rodada: 4,
    timeMandanteId: '',
    timeVisitanteId: '',
    placarMandante: null,
    placarVisitante: null,
    horario: '18:00',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 18:00 · FINAL',
    rotuloConfronto: '1º Colocado × 2º Colocado',
    status: 'agendado',
  };

  let nextFinal: Jogo;
  const preserveManualOrStartedFinal = Boolean(
    bestFinal &&
      (bestFinal.finalDefinidaManualmente ||
        bestFinal.status === 'finalizado' ||
        bestFinal.status === 'em_andamento')
  );

  if (preserveManualOrStartedFinal && bestFinal) {
    nextFinal = {
      ...baseFinal,
      ...bestFinal,
      id: 'jogo-21',
      numeroJogo: 21,
      ordem: bestFinal.ordem ?? 21,
      fase: 'final',
      rodada: 4,
    };
  } else if (all20Finalized) {
    const standings = calcularClassificacaoCompleta(
      state.times || [],
      [...protectedGames, ...reconciledR3, ...otherGames],
      nextEventos,
      nextSumulas
    ).linhas;
    if (standings.length >= 2) {
      nextFinal = {
        ...baseFinal,
        ...(bestFinal?.observacoes ? { observacoes: bestFinal.observacoes } : {}),
        timeMandanteId: standings[0].time.id,
        timeVisitanteId: standings[1].time.id,
        rotuloConfronto: undefined,
        status: bestFinal?.status === 'adiado' || bestFinal?.status === 'cancelado' ? bestFinal.status : 'agendado',
        finalDefinidaManualmente: false,
      };
    } else {
      nextFinal = {
        ...baseFinal,
        timeMandanteId: '',
        timeVisitanteId: '',
        rotuloConfronto: '1º Colocado × 2º Colocado',
        status: 'agendado',
        finalDefinidaManualmente: false,
      };
    }
  } else {
    nextFinal = {
      ...baseFinal,
      ...(bestFinal?.observacoes ? { observacoes: bestFinal.observacoes } : {}),
      timeMandanteId: '',
      timeVisitanteId: '',
      placarMandante: null,
      placarVisitante: null,
      rotuloConfronto: '1º Colocado × 2º Colocado',
      status: 'agendado',
      finalDefinidaManualmente: false,
    };
  }

  const nextJogos = ordenarJogos([
    ...protectedGames,
    ...reconciledR3,
    ...otherGames,
    nextFinal,
  ]);

  const origById = new Map(origJogos.map((j) => [j.id, j]));
  let changedGamesCount = removedExtraRound3Count;
  for (const nj of nextJogos) {
    if (isProtectedR1R2(nj)) continue;
    const oj = origById.get(nj.id);
    if (!oj || JSON.stringify(oj) !== JSON.stringify(nj)) {
      changedGamesCount += 1;
    }
  }

  const finalOrig = origById.get('jogo-21') || finalPool[0];
  const finalUpdated = !finalOrig || JSON.stringify(finalOrig) !== JSON.stringify(nextFinal);
  const needsVersionBump = (state.rodada3FinalSyncVersion ?? 0) < RODADA_3_FINAL_SYNC_VERSION;
  const changed = changedGamesCount > 0 || idRemap.size > 0;

  if (!changed && !needsVersionBump) {
    return {
      nextState: state,
      changed: false,
      changedGamesCount: 0,
      removedExtraRound3Count: 0,
      finalUpdated: false,
    };
  }

  return {
    nextState: {
      ...state,
      jogos: nextJogos,
      sumulas: nextSumulas,
      eventos: nextEventos,
      gols: nextGols,
      votosCraque: nextVotosCraque,
      ...(changed ? { classificacaoImportada: null } : {}),
      rodada3FinalSyncVersion: RODADA_3_FINAL_SYNC_VERSION,
    },
    changed,
    changedGamesCount,
    removedExtraRound3Count,
    finalUpdated,
  };
}

export interface FullRepairSnapshotCounts {
  timesCount: number;
  jogosCount: number;
  jogadoresValidosCount: number;
  jogadoresPorTime: Array<{ timeId: string; nomeTime: string; count: number }>;
  sumulasCount: number;
  eventosCount: number;
}

export interface FullRepairExecutionResult {
  nextState: ClubStoreState;
  before: FullRepairSnapshotCounts;
  after: FullRepairSnapshotCounts;
  normReport: TeamIdNormalizationResult;
  dupRemovedCount: number;
  rosterReport: RosterRepairResult;
  rodada3FinalReport: Rodada3FinalReconcileResult;
}

function captureSnapshotCounts(state: ClubStoreState): FullRepairSnapshotCounts {
  const times = Array.isArray(state.times) ? state.times : [];
  const validIds = new Set(times.map((t) => t.id));
  const jogadoresPorTime = times.map((t) => ({
    timeId: t.id,
    nomeTime: t.nomeTime,
    count: (state.associados || []).filter((a) => a.timeId === t.id).length,
  }));
  const jogadoresValidosCount = (state.associados || []).filter(
    (a) => Boolean(a.timeId && validIds.has(a.timeId))
  ).length;
  return {
    timesCount: times.length,
    jogosCount: (state.jogos || []).length,
    jogadoresValidosCount,
    jogadoresPorTime,
    sumulasCount: (state.sumulas || []).length,
    eventosCount: (state.eventos || []).length,
  };
}

export function executarReparoCompletoState(state: ClubStoreState): FullRepairExecutionResult {
  const before = captureSnapshotCounts(state);
  const normReport = normalizarIdsDeTimes(state);
  const dupResult = limparJogosDuplicadosState(normReport.nextState);
  const rodada3FinalReport = reconciliarRodada3EFinal(dupResult.nextState);
  const rosterReport = repararElencosState(rodada3FinalReport.nextState);
  const nextState = rosterReport.nextState;
  const after = captureSnapshotCounts(nextState);
  return {
    nextState,
    before,
    after,
    normReport,
    dupRemovedCount: dupResult.removedCount,
    rosterReport,
    rodada3FinalReport,
  };
}

export function hasMinimumRosterIntegrity(state: Pick<ClubStoreState, 'associados' | 'times' | 'elencoJogadores'>): {
  ok: boolean;
  validCount: number;
  expectedCount: number;
  pct: number;
} {
  const times = state.times || [];
  const validTeamIds = new Set(times.map((t) => t.id));
  if (validTeamIds.size === 0) {
    return { ok: true, validCount: 0, expectedCount: 0, pct: 100 };
  }
  const teamNormNames = new Set(
    times.map((t) => normalizeRosterName(t.nomeTime)).filter(Boolean)
  );
  const seedTeamNormById = new Map(
    INITIAL_TIMES.map((t) => [t.id, normalizeRosterName(t.nomeTime)])
  );
  const seedTeamPlayersCount = INITIAL_ASSOCIADOS.filter((a) => {
    if (!a.timeId) return false;
    const seedNorm = seedTeamNormById.get(a.timeId);
    return Boolean(seedNorm && teamNormNames.has(seedNorm));
  }).length;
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

export interface CalendarioOficialMudancaSabado {
  jogoId: string;
  confrontoLabel: string;
  fase: Jogo['fase'];
  deLabel: string;
  paraLabel: string;
}

export interface CalendarioOficialDuplicadoUnido {
  canonicalKey: string;
  confrontoLabel: string;
  fase: Jogo['fase'];
  keptJogoId: string;
  removedJogoIds: string[];
  remappedSumulas: number;
  remappedEventos: number;
}

export interface CalendarioOficialJogoCriado {
  jogoId: string;
  numeroJogo: number;
  rodada: number;
  fase: Jogo['fase'];
  confrontoLabel: string;
  horario: string;
  dataIso: string;
}

export interface CalendarioOficialConflitoIdaVolta {
  conflictKey: string;
  jogoId: string;
  confrontoLabel: string;
  placarLabel: string;
  statusAtual: Jogo['status'];
  faseAtual: 'turno' | 'returno';
  sabadoAtualLabel: string;
  faseSugeridaPeloCalendario: 'turno' | 'returno';
  sabadoDestinoLabel: string;
  canSwapSafely: boolean;
  blockedReason?: string;
}

export interface CalendarioOficialProtegidoNaoMovido {
  jogoId: string;
  confrontoLabel: string;
  placarLabel: string;
  statusAtual: Jogo['status'];
  faseAtual: Jogo['fase'];
  sabadoAtualLabel: string;
  sabadoCalendarioLabel: string;
  motivo: string;
}

export interface CalendarioOficialApplyResult {
  nextState: ClubStoreState;
  changed: boolean;
  mudancasSabado: CalendarioOficialMudancaSabado[];
  duplicadosUnidos: CalendarioOficialDuplicadoUnido[];
  jogosCriados: CalendarioOficialJogoCriado[];
  conflitosIdaVolta: CalendarioOficialConflitoIdaVolta[];
  jaRealizadosNaoMovidos: CalendarioOficialProtegidoNaoMovido[];
  confirmedConflictKeys: string[];
}

function isSumulaIniciadaStrict(sumula?: SumulaJogo): boolean {
  if (!sumula) return false;
  return Boolean(
    sumula.encerrada ||
      (sumula.periodoAtual && sumula.periodoAtual !== 'nao_iniciado') ||
      (sumula.segundosAcumulados || 0) > 0 ||
      sumula.cronometroIniciadoEm ||
      (sumula.historico && sumula.historico.length > 0) ||
      (sumula.penaltis && sumula.penaltis.length > 0)
  );
}

function isJogoScheduleProtected(
  jogo: Jogo,
  sumula: SumulaJogo | undefined,
  eventCount: number
): boolean {
  return (
    jogo.status === 'finalizado' ||
    jogo.status === 'em_andamento' ||
    jogo.status === 'adiado' ||
    jogo.status === 'cancelado' ||
    isSumulaIniciadaStrict(sumula) ||
    eventCount > 0 ||
    jogo.placarMandante !== null ||
    jogo.placarVisitante !== null
  );
}

function formatSabadoHorarioLabel(jogo: Pick<Jogo, 'rodada' | 'dataIso' | 'horario' | 'rotuloData'>): string {
  const iso = (jogo.dataIso || '').slice(0, 10);
  const br = /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
    : jogo.rotuloData || 'Sem data';
  const hora = jogo.horario ? ` · ${jogo.horario}` : '';
  const r = Number(jogo.rodada) || 0;
  const prefix = r === 4 ? 'Final' : r > 0 ? `${r}º Sábado` : 'Sem rodada';
  return `${prefix} (${br}${hora})`;
}

export function previewAplicarCalendarioOficialState(
  state: ClubStoreState,
  confirmedConflictKeys: string[] = []
): CalendarioOficialApplyResult {
  const times = Array.isArray(state.times) ? state.times : [];
  const origJogos = Array.isArray(state.jogos) ? state.jogos : [];
  const origSumulas = Array.isArray(state.sumulas) ? state.sumulas : [];
  const origEventos = Array.isArray(state.eventos) ? state.eventos : [];
  const origGols = Array.isArray(state.gols) ? state.gols : [];
  const origVotosCraque = Array.isArray(state.votosCraque) ? state.votosCraque : [];

  const teamMap = new Map(times.map((t) => [t.id, t]));
  const seedTeamById = new Map(INITIAL_TIMES.map((t) => [t.id, t]));
  const officialIdsSet = new Set(INITIAL_TIMES.map((t) => t.id));

  const resolveTeamCanon = (teamId?: string): string => {
    if (!teamId) return '';
    const t = teamMap.get(teamId);
    const resolved = resolveOfficialTeamIdByName(t?.nomeTime, t?.sigla);
    if (resolved) return resolved;
    if (officialIdsSet.has(teamId)) return teamId;
    if (t?.nomeTime) return normalizeRosterName(t.nomeTime);
    return teamId;
  };

  const resolveTargetTeamIdInState = (officialId: string): string => {
    if (!officialId) return '';
    if (teamMap.has(officialId)) return officialId;
    const found = times.find((t) => resolveTeamCanon(t.id) === officialId);
    return found ? found.id : officialId;
  };

  const pairKeyFor = (idA?: string, idB?: string): string => {
    const ca = resolveTeamCanon(idA);
    const cb = resolveTeamCanon(idB);
    if (!ca || !cb) return '';
    return [ca, cb].sort().join('::');
  };

  const teamNameFor = (id?: string): string => {
    if (!id) return 'A definir';
    const direct = teamMap.get(id) || seedTeamById.get(id);
    if (direct?.nomeTime) return direct.nomeTime;
    const canon = resolveTeamCanon(id);
    return seedTeamById.get(canon)?.nomeTime || id;
  };

  const formatConfronto = (j: Pick<Jogo, 'timeMandanteId' | 'timeVisitanteId' | 'rotuloConfronto'>): string => {
    if (!j.timeMandanteId || !j.timeVisitanteId) {
      return j.rotuloConfronto || '1º Colocado × 2º Colocado';
    }
    return `${teamNameFor(j.timeMandanteId)} × ${teamNameFor(j.timeVisitanteId)}`;
  };

  const sumulaByJogo = new Map<string, SumulaJogo>();
  for (const s of origSumulas) {
    if (!sumulaByJogo.has(s.jogoId)) sumulaByJogo.set(s.jogoId, s);
  }
  const eventCountByJogo = new Map<string, number>();
  for (const ev of origEventos) {
    eventCountByJogo.set(ev.jogoId, (eventCountByJogo.get(ev.jogoId) || 0) + 1);
  }

  const formatPlacarLabel = (j: Jogo): string => {
    let pm = j.placarMandante;
    let pv = j.placarVisitante;
    if ((pm === null || pv === null) && (eventCountByJogo.get(j.id) || 0) > 0) {
      let gm = 0;
      let gv = 0;
      for (const ev of origEventos) {
        if (ev.jogoId !== j.id) continue;
        if (ev.tipo === 'gol' || ev.tipo === 'penalti_marcado') {
          if (ev.timeId === j.timeMandanteId) gm += 1;
          else if (ev.timeId === j.timeVisitanteId) gv += 1;
        } else if (ev.tipo === 'gol_contra') {
          if (ev.timeId === j.timeMandanteId) gv += 1;
          else if (ev.timeId === j.timeVisitanteId) gm += 1;
        }
      }
      pm = gm;
      pv = gv;
    }
    const placarStr = pm !== null && pv !== null ? `${pm} × ${pv}` : 'sem placar';
    return `${teamNameFor(j.timeMandanteId)} ${placarStr} ${teamNameFor(j.timeVisitanteId)}`;
  };

  const matchPriorityScore = (j: Jogo): number => {
    const s = sumulaByJogo.get(j.id);
    const evCount = eventCountByJogo.get(j.id) || 0;
    const hasLinked = s || evCount > 0 ? 1 : 0;
    const started = isSumulaIniciadaStrict(s) ? 1 : 0;
    const statusW =
      j.status === 'finalizado'
        ? 4
        : j.status === 'em_andamento'
        ? 3
        : j.status === 'adiado' || j.status === 'cancelado'
        ? 2
        : 1;
    const hasScore = j.placarMandante !== null && j.placarVisitante !== null ? 1 : 0;
    const validNum = j.numeroJogo && j.numeroJogo > 0 ? 1 : 0;
    return hasLinked * 1000 + started * 500 + statusW * 100 + hasScore * 20 + validNum;
  };

  // 1) Group games by normalized pair + fase (or final) and merge duplicates
  const grouped = new Map<string, Jogo[]>();
  const unmatchedGames: Jogo[] = [];
  for (const j of origJogos) {
    if (j.fase === 'final' || j.id === 'jogo-21') {
      const list = grouped.get('final::jogo-21') || [];
      list.push(j);
      grouped.set('final::jogo-21', list);
      continue;
    }
    const pk = pairKeyFor(j.timeMandanteId, j.timeVisitanteId);
    if (pk && (j.fase === 'turno' || j.fase === 'returno')) {
      const key = `${pk}::${j.fase}`;
      const list = grouped.get(key) || [];
      list.push(j);
      grouped.set(key, list);
      continue;
    }
    unmatchedGames.push(j);
  }

  const duplicadosUnidos: CalendarioOficialDuplicadoUnido[] = [];
  const idRemap = new Map<string, { targetId: string; swapped: boolean }>();
  const slotByKey = new Map<string, Jogo>();
  const extraProtectedFromSameGroup: Jogo[] = [];

  for (const [groupKey, group] of grouped.entries()) {
    if (group.length === 1) {
      slotByKey.set(groupKey, group[0]);
      continue;
    }

    const sorted = [...group].sort((a, b) => {
      const diff = matchPriorityScore(b) - matchPriorityScore(a);
      if (diff !== 0) return diff;
      const numA = a.numeroJogo && a.numeroJogo > 0 ? a.numeroJogo : 9999;
      const numB = b.numeroJogo && b.numeroJogo > 0 ? b.numeroJogo : 9999;
      if (numA !== numB) return numA - numB;
      return a.id.localeCompare(b.id);
    });

    const primary = sorted[0];
    let merged: Jogo = { ...primary };
    const removable: Jogo[] = [];

    for (const candidate of sorted.slice(1)) {
      const candProtected = isJogoScheduleProtected(
        candidate,
        sumulaByJogo.get(candidate.id),
        eventCountByJogo.get(candidate.id) || 0
      );
      const primProtected = isJogoScheduleProtected(
        merged,
        sumulaByJogo.get(merged.id),
        eventCountByJogo.get(merged.id) || 0
      );
      // Safety: never auto-delete a second realized game
      if (candProtected && primProtected) {
        extraProtectedFromSameGroup.push(candidate);
        continue;
      }

      removable.push(candidate);
      const swapped =
        Boolean(candidate.timeMandanteId && candidate.timeVisitanteId) &&
        resolveTeamCanon(candidate.timeMandanteId) === resolveTeamCanon(merged.timeVisitanteId) &&
        resolveTeamCanon(candidate.timeVisitanteId) === resolveTeamCanon(merged.timeMandanteId);

      idRemap.set(candidate.id, { targetId: merged.id, swapped });

      const candPm = swapped ? candidate.placarVisitante : candidate.placarMandante;
      const candPv = swapped ? candidate.placarMandante : candidate.placarVisitante;
      if (
        (merged.placarMandante === null || merged.placarVisitante === null) &&
        candPm !== null &&
        candPv !== null
      ) {
        merged = {
          ...merged,
          placarMandante: candPm,
          placarVisitante: candPv,
          status:
            merged.status === 'agendado' && candidate.status !== 'agendado'
              ? candidate.status
              : merged.status,
        };
      }
      if ((!merged.numeroJogo || merged.numeroJogo <= 0) && candidate.numeroJogo && candidate.numeroJogo > 0) {
        merged = { ...merged, numeroJogo: candidate.numeroJogo };
      }
      if (!merged.observacoes && candidate.observacoes) {
        merged = { ...merged, observacoes: candidate.observacoes };
      }
      if (candidate.finalDefinidaManualmente && !merged.finalDefinidaManualmente) {
        merged = { ...merged, finalDefinidaManualmente: true };
      }
    }

    slotByKey.set(groupKey, merged);
    if (removable.length > 0) {
      const remappedSumulas = origSumulas.filter((s) => removable.some((r) => r.id === s.jogoId)).length;
      const remappedEventos = origEventos.filter((e) => removable.some((r) => r.id === e.jogoId)).length;
      duplicadosUnidos.push({
        canonicalKey: groupKey,
        confrontoLabel: formatConfronto(merged),
        fase: merged.fase,
        keptJogoId: merged.id,
        removedJogoIds: removable.map((r) => r.id),
        remappedSumulas,
        remappedEventos,
      });
    }
  }

  // Remap linked collections after duplicate merging
  let nextSumulas = [...origSumulas];
  let nextEventos = [...origEventos];
  let nextGols = [...origGols];
  let nextVotosCraque = [...origVotosCraque];

  if (idRemap.size > 0) {
    const mergedSumulaMap = new Map<string, SumulaJogo>();
    for (const s of nextSumulas) {
      const remap = idRemap.get(s.jogoId);
      const targetId = remap ? remap.targetId : s.jogoId;
      const normalizedS: SumulaJogo = remap
        ? {
            ...s,
            jogoId: targetId,
            escalacaoMandanteIds: remap.swapped ? s.escalacaoVisitanteIds : s.escalacaoMandanteIds,
            escalacaoVisitanteIds: remap.swapped ? s.escalacaoMandanteIds : s.escalacaoVisitanteIds,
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
                  bancoMandanteIds: remap.swapped ? s.bancoVisitanteIds : s.bancoMandanteIds,
                  bancoVisitanteIds: remap.swapped ? s.bancoMandanteIds : s.bancoVisitanteIds,
                }
              : {}),
          }
        : s;
      const existingS = mergedSumulaMap.get(targetId);
      if (!existingS || (!isSumulaIniciadaStrict(existingS) && isSumulaIniciadaStrict(normalizedS))) {
        mergedSumulaMap.set(targetId, normalizedS);
      }
    }
    nextSumulas = Array.from(mergedSumulaMap.values());
    nextEventos = nextEventos.map((ev) => {
      const remap = idRemap.get(ev.jogoId);
      return remap ? { ...ev, jogoId: remap.targetId } : ev;
    });
    nextGols = nextGols.map((g) => {
      const remap = idRemap.get(g.jogoId);
      return remap ? { ...g, jogoId: remap.targetId } : g;
    });
    nextVotosCraque = nextVotosCraque.map((v) => {
      const remap = idRemap.get(v.jogoId);
      return remap ? { ...v, jogoId: remap.targetId } : v;
    });
  }

  // Refresh linked lookup maps after duplicate remapping
  const nextSumulaByJogo = new Map<string, SumulaJogo>();
  for (const s of nextSumulas) nextSumulaByJogo.set(s.jogoId, s);
  const nextEventCountByJogo = new Map<string, number>();
  for (const ev of nextEventos) {
    nextEventCountByJogo.set(ev.jogoId, (nextEventCountByJogo.get(ev.jogoId) || 0) + 1);
  }

  // 2) Index official group seeds and detect Ida/Volta conflicts
  const officialGroupSeeds = JOGOS_OFICIAIS_12_EDICAO.filter((j) => j.fase !== 'final');
  const officialFinalSeed = JOGOS_OFICIAIS_12_EDICAO.find((j) => j.fase === 'final');
  const officialByPairPhase = new Map<string, Jogo>();
  const allPairKeys: string[] = [];

  for (const seed of officialGroupSeeds) {
    const pk = pairKeyFor(seed.timeMandanteId, seed.timeVisitanteId);
    if (!pk) continue;
    officialByPairPhase.set(`${pk}::${seed.fase}`, seed);
    if (!allPairKeys.includes(pk)) allPairKeys.push(pk);
  }

  const confirmedSet = new Set(confirmedConflictKeys);
  const activeConfirmedKeys: string[] = [];
  const conflitosIdaVolta: CalendarioOficialConflitoIdaVolta[] = [];
  const swappedProtectedIds = new Set<string>();

  for (const pk of allPairKeys) {
    const seedTurno = officialByPairPhase.get(`${pk}::turno`);
    const seedReturno = officialByPairPhase.get(`${pk}::returno`);
    if (!seedTurno || !seedReturno) continue;

    for (const currentPhase of ['turno', 'returno'] as const) {
      const key = `${pk}::${currentPhase}`;
      const existing = slotByKey.get(key);
      if (!existing) continue;
      const isProt = isJogoScheduleProtected(
        existing,
        nextSumulaByJogo.get(existing.id),
        nextEventCountByJogo.get(existing.id) || 0
      );
      if (!isProt) continue;

      const sameSeed = currentPhase === 'turno' ? seedTurno : seedReturno;
      const otherPhase: 'turno' | 'returno' = currentPhase === 'turno' ? 'returno' : 'turno';
      const otherSeed = currentPhase === 'turno' ? seedReturno : seedTurno;

      const curIso = (existing.dataIso || '').slice(0, 10);
      const matchesSame =
        existing.rodada === sameSeed.rodada || (Boolean(curIso) && curIso === sameSeed.dataIso);
      const matchesOther =
        existing.rodada === otherSeed.rodada || (Boolean(curIso) && curIso === otherSeed.dataIso);

      if (!matchesSame && matchesOther) {
        const otherKey = `${pk}::${otherPhase}`;
        const otherExisting = slotByKey.get(otherKey);
        const otherProtected = otherExisting
          ? isJogoScheduleProtected(
              otherExisting,
              nextSumulaByJogo.get(otherExisting.id),
              nextEventCountByJogo.get(otherExisting.id) || 0
            )
          : false;
        const canSwapSafely = !otherProtected;
        const conflictKey = `${pk}::${existing.id}`;

        conflitosIdaVolta.push({
          conflictKey,
          jogoId: existing.id,
          confrontoLabel: formatConfronto(existing),
          placarLabel: formatPlacarLabel(existing),
          statusAtual: existing.status,
          faseAtual: currentPhase,
          sabadoAtualLabel: formatSabadoHorarioLabel(existing),
          faseSugeridaPeloCalendario: otherPhase,
          sabadoDestinoLabel: formatSabadoHorarioLabel(otherSeed),
          canSwapSafely,
          blockedReason: canSwapSafely
            ? undefined
            : 'O jogo da outra fase também já possui placar, súmula iniciada ou eventos.',
        });

        if (canSwapSafely && confirmedSet.has(conflictKey)) {
          activeConfirmedKeys.push(conflictKey);
          const swappedExisting: Jogo = {
            ...existing,
            fase: otherPhase,
            rodada: otherSeed.rodada,
            dataIso: otherSeed.dataIso,
            rotuloData: otherSeed.rotuloData,
            horario: otherSeed.horario,
            numeroJogo: otherSeed.numeroJogo,
            ordem: otherSeed.ordem,
          };
          slotByKey.set(otherKey, swappedExisting);
          swappedProtectedIds.add(swappedExisting.id);

          if (otherExisting) {
            slotByKey.set(key, {
              ...otherExisting,
              fase: currentPhase,
              rodada: sameSeed.rodada,
              dataIso: sameSeed.dataIso,
              rotuloData: sameSeed.rotuloData,
              horario: sameSeed.horario,
              numeroJogo: sameSeed.numeroJogo,
              ordem: sameSeed.ordem,
            });
          } else {
            slotByKey.delete(key);
          }
        }
      }
    }
  }

  // 3) Apply Official Calendar to each of the 20 group slots + create missing ones
  const usedIds = new Set<string>();
  for (const j of slotByKey.values()) usedIds.add(j.id);
  for (const j of extraProtectedFromSameGroup) usedIds.add(j.id);
  for (const j of unmatchedGames) usedIds.add(j.id);

  const mudancasSabado: CalendarioOficialMudancaSabado[] = [];
  const jogosCriados: CalendarioOficialJogoCriado[] = [];
  const jaRealizadosNaoMovidos: CalendarioOficialProtegidoNaoMovido[] = [];
  const nextGroupGames: Jogo[] = [];

  for (const seed of officialGroupSeeds) {
    const pk = pairKeyFor(seed.timeMandanteId, seed.timeVisitanteId);
    const key = `${pk}::${seed.fase}`;
    const existing = slotByKey.get(key);

    if (!existing) {
      const targetId = usedIds.has(seed.id) ? `cal-${seed.id}` : seed.id;
      usedIds.add(targetId);
      const mandanteId = resolveTargetTeamIdInState(seed.timeMandanteId);
      const visitanteId = resolveTargetTeamIdInState(seed.timeVisitanteId);
      const created: Jogo = {
        ...seed,
        id: targetId,
        campeonatoId: state.campeonatoAtual?.id || seed.campeonatoId,
        timeMandanteId: mandanteId,
        timeVisitanteId: visitanteId,
        placarMandante: null,
        placarVisitante: null,
        status: 'agendado',
      };
      nextGroupGames.push(created);
      jogosCriados.push({
        jogoId: created.id,
        numeroJogo: created.numeroJogo || seed.numeroJogo || 1,
        rodada: created.rodada,
        fase: created.fase,
        confrontoLabel: formatConfronto(created),
        horario: created.horario || seed.horario || '',
        dataIso: created.dataIso || seed.dataIso || '',
      });
      continue;
    }

    const isProt = isJogoScheduleProtected(
      existing,
      nextSumulaByJogo.get(existing.id),
      nextEventCountByJogo.get(existing.id) || 0
    );

    if (isProt) {
      const scheduleDiffers =
        existing.rodada !== seed.rodada ||
        (existing.dataIso || '').slice(0, 10) !== (seed.dataIso || '').slice(0, 10) ||
        (existing.horario || '') !== (seed.horario || '');

      const unconfirmedConflict = conflitosIdaVolta.some(
        (c) => c.jogoId === existing.id && !activeConfirmedKeys.includes(c.conflictKey)
      );

      if (scheduleDiffers && !unconfirmedConflict) {
        jaRealizadosNaoMovidos.push({
          jogoId: existing.id,
          confrontoLabel: formatConfronto(existing),
          placarLabel: formatPlacarLabel(existing),
          statusAtual: existing.status,
          faseAtual: existing.fase,
          sabadoAtualLabel: formatSabadoHorarioLabel(existing),
          sabadoCalendarioLabel: formatSabadoHorarioLabel(seed),
          motivo: 'Já realizado: não será movido',
        });
      }

      // Never change rodada, dataIso, horario or rotuloData on protected games.
      // Only fix invalid numeroJogo === 0 if missing so "Jogo 00" never appears.
      const safeNum =
        existing.numeroJogo && existing.numeroJogo > 0 ? existing.numeroJogo : seed.numeroJogo;
      const safeOrdem =
        typeof existing.ordem === 'number' && existing.ordem > 0 ? existing.ordem : seed.ordem;
      nextGroupGames.push(
        safeNum !== existing.numeroJogo || safeOrdem !== existing.ordem
          ? { ...existing, numeroJogo: safeNum, ordem: safeOrdem }
          : existing
      );
      continue;
    }

    // Unplayed & unprotected ('agendado', no started súmula, no events, no score): apply official calendar
    const deLabel = formatSabadoHorarioLabel(existing);
    const paraLabel = formatSabadoHorarioLabel(seed);
    const sabadoOrHorarioChanged =
      existing.rodada !== seed.rodada ||
      (existing.dataIso || '').slice(0, 10) !== (seed.dataIso || '').slice(0, 10) ||
      (existing.horario || '') !== (seed.horario || '');

    if (sabadoOrHorarioChanged) {
      mudancasSabado.push({
        jogoId: existing.id,
        confrontoLabel: formatConfronto(existing),
        fase: seed.fase,
        deLabel,
        paraLabel,
      });
    }

    nextGroupGames.push({
      ...existing,
      rodada: seed.rodada,
      dataIso: seed.dataIso,
      rotuloData: seed.rotuloData,
      horario: seed.horario,
      numeroJogo: seed.numeroJogo,
      ordem: seed.ordem,
      fase: seed.fase,
      local: existing.local || seed.local,
    });
  }

  // 4) Handle Final (jogo-21)
  const existingFinal = slotByKey.get('final::jogo-21');
  const finalSeed: Jogo = officialFinalSeed || {
    id: 'jogo-21',
    campeonatoId: state.campeonatoAtual?.id || 'camp-12-libertadores-2026',
    numeroJogo: 21,
    ordem: 21,
    fase: 'final',
    rodada: 4,
    timeMandanteId: '',
    timeVisitanteId: '',
    placarMandante: null,
    placarVisitante: null,
    horario: '18:00',
    dataIso: '2026-12-19',
    local: 'Chácara Alegria',
    rotuloData: '19/12 (Sáb) · 18:00 · FINAL',
    rotuloConfronto: '1º Colocado × 2º Colocado',
    status: 'agendado',
  };

  let nextFinalGame: Jogo;
  if (!existingFinal) {
    const all20Finalized =
      nextGroupGames.length === 20 && nextGroupGames.every((g) => g.status === 'finalizado');
    let mandanteId = '';
    let visitanteId = '';
    let rotuloConfronto: string | undefined = '1º Colocado × 2º Colocado';
    if (all20Finalized) {
      const standings = calcularClassificacaoCompleta(
        times,
        nextGroupGames,
        nextEventos,
        nextSumulas
      ).linhas;
      if (standings.length >= 2) {
        mandanteId = standings[0].time.id;
        visitanteId = standings[1].time.id;
        rotuloConfronto = undefined;
      }
    }
    const targetFinalId = usedIds.has('jogo-21') ? 'cal-jogo-21' : 'jogo-21';
    usedIds.add(targetFinalId);
    nextFinalGame = {
      ...finalSeed,
      id: targetFinalId,
      campeonatoId: state.campeonatoAtual?.id || finalSeed.campeonatoId,
      timeMandanteId: mandanteId,
      timeVisitanteId: visitanteId,
      rotuloConfronto,
      status: 'agendado',
    };
    jogosCriados.push({
      jogoId: nextFinalGame.id,
      numeroJogo: 21,
      rodada: 4,
      fase: 'final',
      confrontoLabel: formatConfronto(nextFinalGame),
      horario: nextFinalGame.horario || '18:00',
      dataIso: nextFinalGame.dataIso || '2026-12-19',
    });
  } else {
    const isFinalProt = isJogoScheduleProtected(
      existingFinal,
      nextSumulaByJogo.get(existingFinal.id),
      nextEventCountByJogo.get(existingFinal.id) || 0
    );
    if (isFinalProt) {
      const scheduleDiffers =
        existingFinal.rodada !== 4 ||
        (existingFinal.dataIso || '').slice(0, 10) !== '2026-12-19' ||
        (existingFinal.horario || '') !== '18:00';
      if (scheduleDiffers) {
        jaRealizadosNaoMovidos.push({
          jogoId: existingFinal.id,
          confrontoLabel: formatConfronto(existingFinal),
          placarLabel: formatPlacarLabel(existingFinal),
          statusAtual: existingFinal.status,
          faseAtual: 'final',
          sabadoAtualLabel: formatSabadoHorarioLabel(existingFinal),
          sabadoCalendarioLabel: formatSabadoHorarioLabel(finalSeed),
          motivo: 'Já realizado: não será movido',
        });
      }
      nextFinalGame =
        !existingFinal.numeroJogo || existingFinal.numeroJogo <= 0
          ? { ...existingFinal, numeroJogo: 21, ordem: existingFinal.ordem ?? 21 }
          : existingFinal;
    } else {
      const scheduleDiffers =
        existingFinal.rodada !== 4 ||
        (existingFinal.dataIso || '').slice(0, 10) !== '2026-12-19' ||
        (existingFinal.horario || '') !== '18:00';
      if (scheduleDiffers) {
        mudancasSabado.push({
          jogoId: existingFinal.id,
          confrontoLabel: formatConfronto(existingFinal),
          fase: 'final',
          deLabel: formatSabadoHorarioLabel(existingFinal),
          paraLabel: formatSabadoHorarioLabel(finalSeed),
        });
      }
      nextFinalGame = {
        ...existingFinal,
        rodada: 4,
        dataIso: '2026-12-19',
        rotuloData: '19/12 (Sáb) · 18:00 · FINAL',
        horario: '18:00',
        numeroJogo: 21,
        ordem: 21,
        fase: 'final',
        local: existingFinal.local || finalSeed.local,
      };
    }
  }

  // Ensure no remaining extra games display "Jogo 00"
  let maxNum = 21;
  const combinedJogosRaw = [
    ...nextGroupGames,
    nextFinalGame,
    ...extraProtectedFromSameGroup,
    ...unmatchedGames,
  ].map((j) => {
    if (j.numeroJogo && j.numeroJogo > 0) {
      maxNum = Math.max(maxNum, j.numeroJogo);
      return j;
    }
    maxNum += 1;
    return { ...j, numeroJogo: maxNum, ordem: j.ordem ?? maxNum };
  });

  const nextJogos = ordenarJogos(combinedJogosRaw);
  const changed =
    JSON.stringify(origJogos) !== JSON.stringify(nextJogos) ||
    idRemap.size > 0 ||
    duplicadosUnidos.length > 0 ||
    jogosCriados.length > 0 ||
    mudancasSabado.length > 0 ||
    swappedProtectedIds.size > 0;

  if (!changed) {
    return {
      nextState: state,
      changed: false,
      mudancasSabado: [],
      duplicadosUnidos: [],
      jogosCriados: [],
      conflitosIdaVolta,
      jaRealizadosNaoMovidos,
      confirmedConflictKeys: activeConfirmedKeys,
    };
  }

  return {
    nextState: {
      ...state,
      jogos: nextJogos,
      sumulas: nextSumulas,
      eventos: nextEventos,
      gols: nextGols,
      votosCraque: nextVotosCraque,
    },
    changed: true,
    mudancasSabado,
    duplicadosUnidos,
    jogosCriados,
    conflitosIdaVolta,
    jaRealizadosNaoMovidos,
    confirmedConflictKeys: activeConfirmedKeys,
  };
}

export function aplicarCalendarioOficialState(
  state: ClubStoreState,
  confirmedConflictKeys: string[] = []
): CalendarioOficialApplyResult {
  return previewAplicarCalendarioOficialState(state, confirmedConflictKeys);
}

export function atualizarConfrontoFinalSeGruposEncerrados(
  state: ClubStoreState
): ClubStoreState {
  const jogos = Array.isArray(state.jogos) ? state.jogos : [];
  const finalJogo = jogos.find((j) => j.id === 'jogo-21' || j.fase === 'final');
  if (!finalJogo) return state;
  if (
    finalJogo.finalDefinidaManualmente ||
    finalJogo.status === 'finalizado' ||
    finalJogo.status === 'em_andamento'
  ) {
    return state;
  }

  // Somente os 20 jogos classificatórios oficiais (numeroJogo 1–20, ou id
  // jogo-01..jogo-20 em dados antigos sem numeroJogo) decidem a final.
  // Jogo extra/manual ou duplicado antigo agendado não pode travar o
  // preenchimento 1º x 2º, nem entrar na classificação que define a final.
  const porNumero = new Map<number, Jogo>();
  for (const j of jogos) {
    if (j.fase === 'final' || j.manualExtra) continue;
    const numero =
      Number(j.numeroJogo) ||
      Number(/^jogo-(\d{1,2})$/.exec(j.id)?.[1] || 0);
    if (numero < 1 || numero > 20) continue;
    const atual = porNumero.get(numero);
    if (
      !atual ||
      (j.status === 'finalizado' && atual.status !== 'finalizado')
    ) {
      porNumero.set(numero, j);
    }
  }
  const groupGames = [...porNumero.values()];
  const allGroupFinished =
    groupGames.length === 20 &&
    groupGames.every((j) => j.status === 'finalizado');

  if (!allGroupFinished) {
    if (!finalJogo.timeMandanteId && !finalJogo.timeVisitanteId) {
      return state;
    }
    // Se algum jogo classificatório foi reaberto e a final ainda não foi definida manualmente nem iniciada, volta para placeholder
    return {
      ...state,
      jogos: jogos.map((j) =>
        j.id === finalJogo.id
          ? {
              ...j,
              timeMandanteId: '',
              timeVisitanteId: '',
              rotuloConfronto: '1º Colocado × 2º Colocado',
            }
          : j
      ),
    };
  }

  const standings = calcularClassificacaoCompleta(
    state.times || [],
    groupGames,
    state.eventos || [],
    state.sumulas || []
  ).linhas;

  if (standings.length < 2) return state;
  const firstId = standings[0].time.id;
  const secondId = standings[1].time.id;
  if (
    finalJogo.timeMandanteId === firstId &&
    finalJogo.timeVisitanteId === secondId &&
    !finalJogo.rotuloConfronto
  ) {
    return state;
  }

  return {
    ...state,
    jogos: jogos.map((j) =>
      j.id === finalJogo.id
        ? {
            ...j,
            timeMandanteId: firstId,
            timeVisitanteId: secondId,
            rotuloConfronto: '',
          }
        : j
    ),
  };
}
