import { Jogo, TimeCampeonato } from '../types/club';

export const CAMP_ID_12_EDICAO = 'camp-12-libertadores-2026';

export const DATAS_OFICIAIS_12_EDICAO = {
  SABADO_1: '2026-12-05',
  SABADO_2: '2026-12-12',
  SABADO_3: '2026-12-19',
} as const;

export const JOGOS_ENCERRADOS_ULTIMO_SABADO_EDICAO_12 = new Set([
  'jogo-08',
  'jogo-10',
]);

export function isEdicao12Campeonato(campeonatoId?: string | null): boolean {
  return !campeonatoId || campeonatoId === CAMP_ID_12_EDICAO;
}

function normalizeTeamMatchKey12(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function resolvePairAliasKeyEdicao12(
  idA: string,
  idB: string,
  times?: TimeCampeonato[]
): string {
  const teamMap = times ? new Map(times.map((t) => [t.id, t])) : null;
  const detectRole = (id: string): string => {
    const t = teamMap?.get(id);
    const hay = `${normalizeTeamMatchKey12(id)} ${normalizeTeamMatchKey12(t?.nomeTime)}`;
    if (hay.includes('cruzeiro')) return 'cruzeiro';
    if (hay.includes('river')) return 'river';
    if (hay.includes('boca')) return 'boca';
    if (hay.includes('penarol')) return 'penarol';
    if (hay.includes('valle') || hay.includes('del-valle')) return 'del-valle';
    return id;
  };
  return [detectRole(idA), detectRole(idB)].sort().join('::');
}

/**
 * Regras exclusivas da 12ª Edição (Libertadores 2026):
 * Jogos de 12/12/2026 (último sábado — 2ª Rodada, turno) já realizados:
 * River x Cruzeiro (jogo-08) e Boca Juniors x Cruzeiro (jogo-10).
 * Preserva os confrontos de volta do 3º Sábado (19/12/2026, returno: jogo-18 e jogo-20).
 * Ignorado automaticamente em qualquer outro campeonato (campeonatoId !== 'camp-12-libertadores-2026').
 */
export function isConfrontoJaRealizadoUltimoSabadoEdicao12(
  jogo: Jogo,
  times?: TimeCampeonato[],
  campeonatoId?: string | null
): boolean {
  const effectiveCampId = campeonatoId ?? jogo.campeonatoId;
  if (effectiveCampId && effectiveCampId !== CAMP_ID_12_EDICAO) {
    return false;
  }

  if (JOGOS_ENCERRADOS_ULTIMO_SABADO_EDICAO_12.has(jogo.id)) {
    return true;
  }

  const pairKey = resolvePairAliasKeyEdicao12(jogo.timeMandanteId, jogo.timeVisitanteId, times);
  const isRiverCruzeiro = pairKey === 'cruzeiro::river';
  const isBocaCruzeiro = pairKey === 'boca::cruzeiro';
  if (!isRiverCruzeiro && !isBocaCruzeiro) {
    return false;
  }

  const dataDia = jogo.dataIso ? jogo.dataIso.slice(0, 10) : '';
  const rotulo = jogo.rotuloData || '';
  const isUltimoSabadoData =
    dataDia === DATAS_OFICIAIS_12_EDICAO.SABADO_2 || rotulo.includes('12/12');
  if (isUltimoSabadoData) {
    return true;
  }

  const rodadaNum = Math.trunc(Number(jogo.rodada) || 0);
  if (
    rodadaNum > 0 &&
    rodadaNum <= 2 &&
    jogo.fase !== 'returno' &&
    dataDia !== DATAS_OFICIAIS_12_EDICAO.SABADO_3
  ) {
    return true;
  }
  if (jogo.fase === 'turno' && dataDia !== DATAS_OFICIAIS_12_EDICAO.SABADO_3) {
    return true;
  }

  return false;
}
