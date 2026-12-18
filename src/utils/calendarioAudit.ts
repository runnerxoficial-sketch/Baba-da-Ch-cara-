import {
  CalendarioAjusteRegistro,
  ClubStoreState,
  Jogo,
  TimeCampeonato,
} from '../types/club';
import { dataIsoEfetivaJogo, isValidIsoDateYmd } from './tournamentEngine';

export type CalendarioAuditTipo =
  | 'rotulo_divergente'
  | 'confronto_duplicado_fase'
  | 'returno_antes_turno'
  | 'sem_data'
  | 'nao_sabado';

export interface CalendarioAuditSnapshot {
  dataIso: string;
  rotuloData: string;
  fase: Jogo['fase'];
  rodada: number;
}

export interface CalendarioAuditItem {
  id: string;
  tipo: CalendarioAuditTipo;
  jogoId: string;
  confrontoLabel: string;
  statusJogo: Jogo['status'];
  isFinalizado: boolean;
  motivo: string;
  antes: CalendarioAuditSnapshot;
  depois: CalendarioAuditSnapshot & {
    acao: 'atualizar_rotulo' | 'atualizar_data' | 'mover_fase' | 'revisar_manual';
  };
  aplicavelAuto: boolean;
}

export interface CalendarioAuditReport {
  items: CalendarioAuditItem[];
  totalJogosAnalisados: number;
  temFinalizados: boolean;
}

function pairKey(j: Pick<Jogo, 'timeMandanteId' | 'timeVisitanteId'>): string {
  return [j.timeMandanteId || '', j.timeVisitanteId || ''].sort().join('::');
}

function formatBrFromIso(iso: string): string {
  if (!isValidIsoDateYmd(iso)) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function buildRotuloDataFromIso(iso: string, horario?: string): string {
  if (!isValidIsoDateYmd(iso)) return '';
  const [, m, d] = iso.slice(0, 10).split('-');
  const [yy, mm, dd] = iso.slice(0, 10).split('-').map(Number);
  const dow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
  const diaSemana =
    dow === 6
      ? 'Sáb'
      : dow === 0
      ? 'Dom'
      : dow === 1
      ? 'Seg'
      : dow === 2
      ? 'Ter'
      : dow === 3
      ? 'Qua'
      : dow === 4
      ? 'Qui'
      : 'Sex';
  const hora = (horario || '').trim();
  return hora ? `${d}/${m} (${diaSemana}) · ${hora}` : `${d}/${m} (${diaSemana})`;
}

function extractDateFromRotulo(rotulo?: string, defaultYear = '2026'): string | null {
  if (!rotulo) return null;
  const isoMatch = rotulo.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch && isValidIsoDateYmd(isoMatch[0])) {
    return isoMatch[0];
  }
  const brFull = rotulo.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  if (brFull) {
    const candidate = `${brFull[3]}-${brFull[2]}-${brFull[1]}`;
    return isValidIsoDateYmd(candidate) ? candidate : null;
  }
  const brShort = rotulo.match(/\b(\d{2})\/(\d{2})\b/);
  if (brShort) {
    const candidate = `${defaultYear}-${brShort[2]}-${brShort[1]}`;
    return isValidIsoDateYmd(candidate) ? candidate : null;
  }
  return null;
}

function snapToClosestSaturday(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay();
  if (dow === 6) return iso.slice(0, 10);
  // Próximo sábado ou sábado anterior mais próximo (para domingo -1, outros +/6-dow)
  const diff = dow === 0 ? -1 : 6 - dow;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

function formatConfronto(j: Jogo, teamMap: Map<string, TimeCampeonato>): string {
  const m = teamMap.get(j.timeMandanteId)?.nomeTime || j.rotuloConfronto || j.timeMandanteId || 'Time A';
  const v = teamMap.get(j.timeVisitanteId)?.nomeTime || j.timeVisitanteId || 'Time B';
  return j.timeMandanteId && j.timeVisitanteId ? `${m} × ${v}` : m;
}

export function auditarCalendarioState(
  jogos: Jogo[],
  times: TimeCampeonato[]
): CalendarioAuditReport {
  const teamMap = new Map(times.map((t) => [t.id, t]));
  const items: CalendarioAuditItem[] = [];

  const jogosAtivos = jogos.filter((j) => j.status !== 'cancelado');

  // Index turno & returno por confronto para checar duplicidades e returno anterior ao turno
  const turnoByPair = new Map<string, Jogo[]>();
  const returnoByPair = new Map<string, Jogo[]>();

  for (const j of jogosAtivos) {
    if (j.fase === 'final' || !j.timeMandanteId || !j.timeVisitanteId) continue;
    const key = pairKey(j);
    if (j.fase === 'returno') {
      const arr = returnoByPair.get(key) || [];
      arr.push(j);
      returnoByPair.set(key, arr);
    } else {
      const arr = turnoByPair.get(key) || [];
      arr.push(j);
      turnoByPair.set(key, arr);
    }
  }

  for (const j of jogosAtivos) {
    const confrontoLabel = formatConfronto(j, teamMap);
    const hasValidIso = isValidIsoDateYmd(j.dataIso);
    const iso = hasValidIso ? j.dataIso!.trim().slice(0, 10) : '';
    const isFinalizado = j.status === 'finalizado';
    const antes: CalendarioAuditSnapshot = {
      dataIso: iso,
      rotuloData: j.rotuloData || '',
      fase: j.fase,
      rodada: j.rodada,
    };

    // 1. Jogo SEM DATA (dataIso ausente/inválido)
    if (!hasValidIso) {
      const inferredFromRotulo = extractDateFromRotulo(j.rotuloData);
      const proposedIso = inferredFromRotulo || '';
      const proposedRotulo = proposedIso
        ? buildRotuloDataFromIso(proposedIso, j.horario)
        : j.rotuloData || '';
      items.push({
        id: `audit-sem-data-${j.id}`,
        tipo: 'sem_data',
        jogoId: j.id,
        confrontoLabel,
        statusJogo: j.status,
        isFinalizado,
        motivo: inferredFromRotulo
          ? `Jogo sem dataIso válido; rótulo sugere ${formatBrFromIso(inferredFromRotulo)}.`
          : 'Jogo SEM DATA (dataIso vazio ou inválido). Informe a data manualmente.',
        antes,
        depois: {
          dataIso: proposedIso,
          rotuloData: proposedRotulo,
          fase: j.fase,
          rodada: j.rodada,
          acao: inferredFromRotulo ? 'atualizar_data' : 'revisar_manual',
        },
        aplicavelAuto: Boolean(proposedIso),
      });
      continue;
    }

    // 2. Data fora de sábado
    const [yy, mm, dd] = iso.split('-').map(Number);
    const dow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
    if (dow !== 6) {
      const saturdayIso = snapToClosestSaturday(iso);
      items.push({
        id: `audit-nao-sabado-${j.id}`,
        tipo: 'nao_sabado',
        jogoId: j.id,
        confrontoLabel,
        statusJogo: j.status,
        isFinalizado,
        motivo: `Data ${formatBrFromIso(iso)} não cai em sábado. Sábado mais próximo: ${formatBrFromIso(saturdayIso)}.`,
        antes,
        depois: {
          dataIso: saturdayIso,
          rotuloData: buildRotuloDataFromIso(saturdayIso, j.horario),
          fase: j.fase,
          rodada: j.rodada,
          acao: 'atualizar_data',
        },
        aplicavelAuto: true,
      });
    }

    // 3. Rótulo de data (rotuloData) divergindo do dataIso
    const yearRef = iso.slice(0, 4);
    const rotuloDate = extractDateFromRotulo(j.rotuloData, yearRef);
    if (rotuloDate && rotuloDate !== iso) {
      const nextRotulo = buildRotuloDataFromIso(iso, j.horario);
      items.push({
        id: `audit-rotulo-${j.id}`,
        tipo: 'rotulo_divergente',
        jogoId: j.id,
        confrontoLabel,
        statusJogo: j.status,
        isFinalizado,
        motivo: `Rótulo "${j.rotuloData}" aponta ${formatBrFromIso(rotuloDate)}, diferente do dataIso real (${formatBrFromIso(iso)}).`,
        antes,
        depois: {
          dataIso: iso,
          rotuloData: nextRotulo,
          fase: j.fase,
          rodada: j.rodada,
          acao: 'atualizar_rotulo',
        },
        aplicavelAuto: true,
      });
    }
  }

  // 4. Mesmo confronto repetido na mesma fase
  for (const [faseName, map] of [
    ['turno', turnoByPair],
    ['returno', returnoByPair],
  ] as const) {
    for (const [, group] of map.entries()) {
      if (group.length <= 1) continue;
      const ordered = [...group].sort((a, b) =>
        (a.dataIso || '9999-99-99').localeCompare(b.dataIso || '9999-99-99')
      );
      const laterMatch = ordered[ordered.length - 1];
      const earlierMatch = ordered[0];
      const isoLater = isValidIsoDateYmd(laterMatch.dataIso)
        ? laterMatch.dataIso!.slice(0, 10)
        : '';
      const isoEarlier = isValidIsoDateYmd(earlierMatch.dataIso)
        ? earlierMatch.dataIso!.slice(0, 10)
        : '';
      const suggestedFase: Jogo['fase'] = faseName === 'turno' ? 'returno' : laterMatch.fase;
      const hasReturnoAlready = returnoByPair.has(pairKey(laterMatch));
      const canMoveToReturno =
        faseName === 'turno' &&
        !hasReturnoAlready &&
        (!isoLater || !isoEarlier || isoLater >= isoEarlier);

      items.push({
        id: `audit-dup-fase-${faseName}-${laterMatch.id}`,
        tipo: 'confronto_duplicado_fase',
        jogoId: laterMatch.id,
        confrontoLabel: formatConfronto(laterMatch, teamMap),
        statusJogo: laterMatch.status,
        isFinalizado: laterMatch.status === 'finalizado',
        motivo: `Confronto repetido na fase "${faseName}" (${ordered.length} jogos com os mesmos times).`,
        antes: {
          dataIso: isoLater,
          rotuloData: laterMatch.rotuloData || '',
          fase: laterMatch.fase,
          rodada: laterMatch.rodada,
        },
        depois: {
          dataIso: isoLater,
          rotuloData: laterMatch.rotuloData || '',
          fase: canMoveToReturno ? suggestedFase : laterMatch.fase,
          rodada: laterMatch.rodada,
          acao: canMoveToReturno ? 'mover_fase' : 'revisar_manual',
        },
        aplicavelAuto: canMoveToReturno,
      });
    }
  }

  // 5. Jogo de returno com data anterior ao turno do mesmo confronto
  for (const [key, returnoGames] of returnoByPair.entries()) {
    const turnoGames = turnoByPair.get(key) || [];
    if (turnoGames.length === 0) continue;
    const earliestTurnoIso = turnoGames
      .map((t) => (isValidIsoDateYmd(t.dataIso) ? t.dataIso!.slice(0, 10) : ''))
      .filter(Boolean)
      .sort()[0];
    if (!earliestTurnoIso) continue;

    for (const rGame of returnoGames) {
      if (!isValidIsoDateYmd(rGame.dataIso)) continue;
      const rIso = rGame.dataIso!.slice(0, 10);
      if (rIso < earliestTurnoIso) {
        items.push({
          id: `audit-returno-antes-${rGame.id}`,
          tipo: 'returno_antes_turno',
          jogoId: rGame.id,
          confrontoLabel: formatConfronto(rGame, teamMap),
          statusJogo: rGame.status,
          isFinalizado: rGame.status === 'finalizado',
          motivo: `Returno marcado em ${formatBrFromIso(rIso)}, anterior ao turno (${formatBrFromIso(earliestTurnoIso)}).`,
          antes: {
            dataIso: rIso,
            rotuloData: rGame.rotuloData || '',
            fase: rGame.fase,
            rodada: rGame.rodada,
          },
          depois: {
            dataIso: rIso,
            rotuloData: rGame.rotuloData || '',
            fase: 'returno',
            rodada: rGame.rodada,
            acao: 'revisar_manual',
          },
          aplicavelAuto: false,
        });
      }
    }
  }

  return {
    items,
    totalJogosAnalisados: jogosAtivos.length,
    temFinalizados: items.some((i) => i.isFinalizado),
  };
}

export interface ApplyCalendarioAuditSelection {
  item: CalendarioAuditItem;
  customDataIso?: string;
}

export function aplicarAuditoriaCalendario(params: {
  store: ClubStoreState;
  selections: ApplyCalendarioAuditSelection[];
  autor: string;
  confirmarJogosFinalizados: boolean;
}): {
  nextStore: ClubStoreState;
  appliedCount: number;
  skippedFinalizadosCount: number;
} {
  const { store, selections, autor, confirmarJogosFinalizados } = params;
  const nowIso = new Date().toISOString();
  const byJogoId = new Map<string, ApplyCalendarioAuditSelection[]>();

  for (const sel of selections) {
    const arr = byJogoId.get(sel.item.jogoId) || [];
    arr.push(sel);
    byJogoId.set(sel.item.jogoId, arr);
  }

  let appliedCount = 0;
  let skippedFinalizadosCount = 0;

  const nextJogos = store.jogos.map((jogo) => {
    const gameSelections = byJogoId.get(jogo.id);
    if (!gameSelections || gameSelections.length === 0) return jogo;

    const isFinalizado = jogo.status === 'finalizado';
    let updated: Jogo = { ...jogo };
    const newLogs: CalendarioAjusteRegistro[] = [...(jogo.historicoAjusteCalendario || [])];
    let changed = false;

    for (const sel of gameSelections) {
      const { item, customDataIso } = sel;
      const targetIso =
        customDataIso && isValidIsoDateYmd(customDataIso)
          ? customDataIso.slice(0, 10)
          : item.depois.dataIso;
      const altersDateOrPhase =
        targetIso !== (updated.dataIso || '').slice(0, 10) || item.depois.fase !== updated.fase;

      if (isFinalizado && altersDateOrPhase && !confirmarJogosFinalizados) {
        skippedFinalizadosCount += 1;
        continue;
      }

      if (!item.aplicavelAuto && !(customDataIso && isValidIsoDateYmd(customDataIso))) {
        continue;
      }

      const antesSnap = {
        dataIso: updated.dataIso,
        rotuloData: updated.rotuloData,
        fase: updated.fase,
        rodada: updated.rodada,
      };

      let finalRotulo = updated.rotuloData;
      if (targetIso && isValidIsoDateYmd(targetIso)) {
        if (item.depois.acao === 'atualizar_rotulo' || item.depois.acao === 'atualizar_data' || customDataIso) {
          finalRotulo = buildRotuloDataFromIso(targetIso, updated.horario);
        }
        updated = {
          ...updated,
          dataIso: targetIso,
          rotuloData: finalRotulo,
        };
      }
      if (item.depois.acao === 'mover_fase') {
        updated = {
          ...updated,
          fase: item.depois.fase,
        };
      }

      const depoisSnap = {
        dataIso: updated.dataIso,
        rotuloData: updated.rotuloData,
        fase: updated.fase,
        rodada: updated.rodada,
      };

      newLogs.push({
        id: `cal-aj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ajustadoEm: nowIso,
        autor: autor || 'Diretoria',
        motivo: item.motivo,
        antes: antesSnap,
        depois: depoisSnap,
      });

      changed = true;
      appliedCount += 1;
    }

    if (!changed) return jogo;
    return {
      ...updated,
      historicoAjusteCalendario: newLogs,
    };
  });

  return {
    nextStore: {
      ...store,
      jogos: nextJogos,
    },
    appliedCount,
    skippedFinalizadosCount,
  };
}

export interface GrupoDiaTabela {
  key: string;
  dataIso: string;
  rodadaFallback?: number;
  label: string;
  titulo: string;
  jogos: Jogo[];
}

export function agruparJogosPorData(
  jogosOrdenados: Jogo[],
  localPadrao = 'Chácara Alegria'
): GrupoDiaTabela[] {
  const byDateIso = new Map<string, Jogo[]>();
  const undatedByRodada = new Map<number, Jogo[]>();

  for (const j of jogosOrdenados) {
    // A Grande Final pertence ao grupo do seu dia (19/12 com 7 jogos, sendo
    // ela o jogo 21). dataIso válido manda; se faltar, resgata a data do
    // rotuloData gravado (proteção extra — a correção definitiva dos dados é
    // a normalização pelo numeroJogo).
    const iso = dataIsoEfetivaJogo(j);
    if (iso) {
      const arr = byDateIso.get(iso) || [];
      arr.push(j);
      byDateIso.set(iso, arr);
    } else {
      const r = Math.max(1, Math.trunc(Number(j.rodada) || 1));
      const arr = undatedByRodada.get(r) || [];
      arr.push(j);
      undatedByRodada.set(r, arr);
    }
  }

  const sortedDates = Array.from(byDateIso.keys()).sort((a, b) => a.localeCompare(b));
  const sortedUndated = Array.from(undatedByRodada.keys()).sort((a, b) => a - b);

  const grupos: GrupoDiaTabela[] = [];

  const MESES_PT = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];

  // Dentro de cada dia, a sequência é cronológica: numeroJogo, depois horário.
  const ordenarGrupo = (list: Jogo[]): Jogo[] =>
    [...list].sort((a, b) => {
      const nA = a.numeroJogo ?? 999;
      const nB = b.numeroJogo ?? 999;
      if (nA !== nB) return nA - nB;
      const hA = a.horario || '';
      const hB = b.horario || '';
      if (hA !== hB) return hA.localeCompare(hB);
      return (a.ordem ?? 999) - (b.ordem ?? 999);
    });

  sortedDates.forEach((iso, idx) => {
    const list = ordenarGrupo(byDateIso.get(iso) || []);
    if (list.length === 0) return;
    const [yy, mm, dd] = iso.split('-').map(Number);
    const dow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
    const diaSemanaLabel = dow === 6 ? 'Sábado' : dow === 0 ? 'Domingo' : 'Dia';
    const shortDiaSemana = dow === 6 ? 'Sáb' : dow === 0 ? 'Dom' : 'Dia';
    const ddStr = String(dd).padStart(2, '0');
    const mmStr = String(mm).padStart(2, '0');
    const mesNome = MESES_PT[Math.max(0, Math.min(11, (mm || 1) - 1))];
    const dataExtenso = `${dd} de ${mesNome}`;
    const localStr = list.find((g) => g.local)?.local || localPadrao;
    const faseSuffix = list.some((g) => g.fase === 'final')
      ? ' · Inclui Grande Final'
      : '';

    grupos.push({
      key: `date:${iso}`,
      dataIso: iso,
      label: `${shortDiaSemana} ${ddStr}/${mmStr}`,
      titulo: `${idx + 1}º ${diaSemanaLabel} — ${dataExtenso} de ${yy}${faseSuffix} · ${localStr}`,
      jogos: list,
    });
  });

  sortedUndated.forEach((r) => {
    const list = ordenarGrupo(undatedByRodada.get(r) || []);
    if (list.length === 0) return;
    const localStr = list.find((g) => g.local)?.local || localPadrao;
    grupos.push({
      key: `rodada:${r}`,
      dataIso: '',
      rodadaFallback: r,
      label: `${r}ª Rodada (SEM DATA)`,
      titulo: `${r}ª Rodada — SEM DATA · ${localStr}`,
      jogos: list,
    });
  });

  return grupos;
}

export function getDefaultTabelaGroupKey(
  grupos: GrupoDiaTabela[],
  todayIso?: string
): string {
  if (!grupos || grupos.length === 0) return '';
  const now = new Date();
  const resolvedToday =
    todayIso && isValidIsoDateYmd(todayIso)
      ? todayIso
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
          now.getDate()
        ).padStart(2, '0')}`;

  const exactToday = grupos.find(
    (g) => g.key.startsWith('date:') && g.dataIso === resolvedToday && g.jogos.length > 0
  );
  if (exactToday) return exactToday.key;

  const pastOrCurrentDated = grupos.filter(
    (g) =>
      g.key.startsWith('date:') &&
      isValidIsoDateYmd(g.dataIso) &&
      g.dataIso <= resolvedToday &&
      g.jogos.length > 0
  );
  if (pastOrCurrentDated.length > 0) {
    return pastOrCurrentDated[pastOrCurrentDated.length - 1].key;
  }

  const upcomingDated = grupos.find(
    (g) => g.key.startsWith('date:') && isValidIsoDateYmd(g.dataIso) && g.jogos.length > 0
  );
  if (upcomingDated) return upcomingDated.key;

  return grupos[0].key;
}
