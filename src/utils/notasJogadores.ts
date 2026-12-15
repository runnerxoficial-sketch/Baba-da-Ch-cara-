import { Associado, NivelAcesso, NotaBabaDoc, NotaResumoJogador, VotoCapitaoRodada } from '../types/club';
import { isAssociadoAprovado } from './phoneAuth';
import { RODADA_SELECAO_CAMPEONATO } from './tournamentEngine';

export interface NotaBabaMediaItem {
  associado: Associado;
  media: number | null;
  qtdVotos: number;
  somaNotas: number;
  notasPorVotante: Record<string, number>;
}

export interface NotaCapitaoRodadaMedia {
  rodada: number;
  rotulo: string;
  media: number;
  qtdCapitaes: number;
}

export interface NotaCapitaoCampeonatoItem {
  associado: Associado;
  mediaGeral: number;
  qtdCapitaes: number;
  totalAvaliacoes: number;
  porRodada: NotaCapitaoRodadaMedia[];
}

export function isJogadorLinhaElegivel(associado: Associado | null | undefined): boolean {
  if (!associado) return false;
  return !associado.ehGoleiro && associado.posicao !== 'Goleiro';
}

export function isJogadorVisitante(associado: Associado | null | undefined): boolean {
  if (!associado) return false;
  return !associado.ehAssociadoOficial || associado.perfil === 'visitante';
}

export function podeVerNotaDoJogador(params: {
  nivelAcesso: NivelAcesso;
  currentUserId?: string | null;
  alvo: Associado | null | undefined;
}): boolean {
  const { nivelAcesso, currentUserId, alvo } = params;
  if (!alvo) return false;
  if (nivelAcesso === 'visitante') return false;
  if (nivelAcesso === 'direcao') return true;
  if (currentUserId && alvo.id === currentUserId) return true;
  return isJogadorVisitante(alvo);
}

export function getJogadoresElegiveisNotasBaba(
  associados: Associado[],
  votanteId?: string | null
): Associado[] {
  return associados
    .filter((a) => {
      if (!isAssociadoAprovado(a)) return false;
      if (!isJogadorLinhaElegivel(a)) return false;
      if (votanteId && a.id === votanteId) return false;
      return true;
    })
    .sort((a, b) =>
      (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')
    );
}

export function sanitizeNotasBabaMap(
  raw: unknown,
  options?: {
    selfId?: string | null;
    allowedPlayerIds?: Set<string>;
    maxKeys?: number;
  }
): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const maxKeys = options?.maxKeys ?? 120;
  const out: Record<string, number> = {};
  let count = 0;

  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= maxKeys) break;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key)) continue;
    if (options?.selfId && key === options.selfId) continue;
    if (options?.allowedPlayerIds && !options.allowedPlayerIds.has(key)) continue;
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isInteger(num) || num < 0 || num > 10) continue;
    out[key] = num;
    count++;
  }
  return out;
}

export function sanitizeNotasCapitaoMap(
  raw: unknown,
  options?: {
    selfId?: string | null;
    allowedPlayerIds?: Set<string>;
    maxKeys?: number;
  }
): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const maxKeys = options?.maxKeys ?? 40;
  const out: Record<string, number> = {};
  let count = 0;

  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= maxKeys) break;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key)) continue;
    if (options?.selfId && key === options.selfId) continue;
    if (options?.allowedPlayerIds && !options.allowedPlayerIds.has(key)) continue;
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isInteger(num) || num < 0 || num > 5) continue;
    out[key] = num;
    count++;
  }
  return out;
}

export function calcularMediasNotasBaba(params: {
  docs: NotaBabaDoc[];
  associados: Associado[];
  ano: number;
  excluirVotanteId?: string | null;
}): NotaBabaMediaItem[] {
  const { docs, associados, ano, excluirVotanteId } = params;
  const docsDoAno = docs.filter((d) => d.ano === ano);
  const elegiveis = getJogadoresElegiveisNotasBaba(associados, excluirVotanteId);
  const elegiveisSet = new Set(elegiveis.map((a) => a.id));

  const acc = new Map<
    string,
    { soma: number; qtd: number; notasPorVotante: Record<string, number> }
  >();

  for (const d of docsDoAno) {
    if (!d.votanteId || !d.notas) continue;
    for (const [playerId, rawNota] of Object.entries(d.notas)) {
      if (!elegiveisSet.has(playerId)) continue;
      if (playerId === d.votanteId) continue;
      const nota = Number(rawNota);
      if (!Number.isInteger(nota) || nota < 0 || nota > 10) continue;

      const cur = acc.get(playerId) || { soma: 0, qtd: 0, notasPorVotante: {} };
      // Garante no máximo 1 voto por votanteId em cada jogador
      if (Object.prototype.hasOwnProperty.call(cur.notasPorVotante, d.votanteId)) {
        cur.soma -= cur.notasPorVotante[d.votanteId];
        cur.qtd -= 1;
      }
      cur.notasPorVotante[d.votanteId] = nota;
      cur.soma += nota;
      cur.qtd += 1;
      acc.set(playerId, cur);
    }
  }

  return elegiveis.map((associado) => {
    const info = acc.get(associado.id);
    if (!info || info.qtd === 0) {
      return {
        associado,
        media: null,
        qtdVotos: 0,
        somaNotas: 0,
        notasPorVotante: {},
      };
    }
    return {
      associado,
      media: info.soma / info.qtd,
      qtdVotos: info.qtd,
      somaNotas: info.soma,
      notasPorVotante: info.notasPorVotante,
    };
  });
}

export function calcularNotasCapitaesCampeonato(params: {
  votosCapitaes: VotoCapitaoRodada[];
  associados: Associado[];
  diasDeVotacao?: Array<{ rodadaRef: number; tituloCompleto: string; ordinalLabel?: string }>;
}): NotaCapitaoCampeonatoItem[] {
  const { votosCapitaes, associados, diasDeVotacao = [] } = params;
  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const diaLabelMap = new Map<number, string>();
  for (const d of diasDeVotacao) {
    diaLabelMap.set(d.rodadaRef, d.ordinalLabel || d.tituloCompleto);
  }

  const normalizeDiaRodada = (r: number) =>
    r >= 3 && r < RODADA_SELECAO_CAMPEONATO ? 3 : r;

  const perPlayer = new Map<
    string,
    {
      somaTotal: number;
      qtdTotal: number;
      capitaesSet: Set<string>;
      porRodada: Map<number, { soma: number; qtd: number; capitaes: Set<string> }>;
    }
  >();

  for (const voto of votosCapitaes) {
    if (voto.eleitorTipo === 'convidado') continue;
    if (voto.rodada < 1 || voto.rodada >= RODADA_SELECAO_CAMPEONATO) continue;
    if (!voto.notas || typeof voto.notas !== 'object') continue;

    const voterKey = voto.capitaoAssociadoId || voto.eleitorId || voto.id;
    const diaRodada = normalizeDiaRodada(voto.rodada);

    for (const [playerId, rawNota] of Object.entries(voto.notas)) {
      if (playerId === voto.capitaoAssociadoId) continue;
      const assoc = assocMap.get(playerId);
      if (!assoc || !isJogadorLinhaElegivel(assoc)) continue;

      const nota = Number(rawNota);
      if (!Number.isInteger(nota) || nota < 0 || nota > 5) continue;

      let entry = perPlayer.get(playerId);
      if (!entry) {
        entry = {
          somaTotal: 0,
          qtdTotal: 0,
          capitaesSet: new Set<string>(),
          porRodada: new Map(),
        };
        perPlayer.set(playerId, entry);
      }

      entry.somaTotal += nota;
      entry.qtdTotal += 1;
      entry.capitaesSet.add(voterKey);

      let roundEntry = entry.porRodada.get(diaRodada);
      if (!roundEntry) {
        roundEntry = { soma: 0, qtd: 0, capitaes: new Set<string>() };
        entry.porRodada.set(diaRodada, roundEntry);
      }
      roundEntry.soma += nota;
      roundEntry.qtd += 1;
      roundEntry.capitaes.add(voterKey);
    }
  }

  const result: NotaCapitaoCampeonatoItem[] = [];
  for (const [playerId, entry] of perPlayer.entries()) {
    const associado = assocMap.get(playerId);
    if (!associado || entry.qtdTotal === 0) continue;

    const porRodada: NotaCapitaoRodadaMedia[] = Array.from(entry.porRodada.entries())
      .sort(([a], [b]) => a - b)
      .map(([rodada, rInfo]) => ({
        rodada,
        rotulo: diaLabelMap.get(rodada) || `${rodada}ª Rodada`,
        media: rInfo.soma / rInfo.qtd,
        qtdCapitaes: rInfo.capitaes.size,
      }));

    result.push({
      associado,
      mediaGeral: entry.somaTotal / entry.qtdTotal,
      qtdCapitaes: entry.capitaesSet.size,
      totalAvaliacoes: entry.qtdTotal,
      porRodada,
    });
  }

  return result.sort(
    (a, b) =>
      b.mediaGeral - a.mediaGeral ||
      b.qtdCapitaes - a.qtdCapitaes ||
      (a.associado.apelido || a.associado.nome).localeCompare(
        b.associado.apelido || b.associado.nome,
        'pt-BR'
      )
  );
}

function roundMedia2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function sanitizeNotasResumoMediasMap(
  raw: unknown,
  maxKeys = 300
): Record<string, NotaResumoJogador> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, NotaResumoJogador> = {};
  let count = 0;

  for (const [playerId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= maxKeys) break;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(playerId)) continue;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;

    const rawEntry = entry as Record<string, unknown>;
    const cleanEntry: NotaResumoJogador = {};

    if (typeof rawEntry.baba === 'number' && Number.isFinite(rawEntry.baba)) {
      if (rawEntry.baba >= 0 && rawEntry.baba <= 10) {
        cleanEntry.baba = roundMedia2(rawEntry.baba);
      }
    }
    if (typeof rawEntry.campeonato === 'number' && Number.isFinite(rawEntry.campeonato)) {
      if (rawEntry.campeonato >= 0 && rawEntry.campeonato <= 5) {
        cleanEntry.campeonato = roundMedia2(rawEntry.campeonato);
      }
    }

    if (cleanEntry.baba !== undefined || cleanEntry.campeonato !== undefined) {
      out[playerId] = cleanEntry;
      count++;
    }
  }
  return out;
}

export function buildNotasResumoMediasMap(params: {
  ano: number;
  associados: Associado[];
  notasBabaDocs?: NotaBabaDoc[];
  votosCapitaes?: VotoCapitaoRodada[];
  campeonatoAno?: number;
  existingMedias?: Record<string, NotaResumoJogador>;
}): Record<string, NotaResumoJogador> {
  const {
    ano,
    associados,
    notasBabaDocs,
    votosCapitaes,
    campeonatoAno,
    existingMedias = {},
  } = params;

  const assocMap = new Map(associados.map((a) => [a.id, a]));
  const next = new Map<string, NotaResumoJogador>();

  if (notasBabaDocs !== undefined) {
    const babaMedias = calcularMediasNotasBaba({
      docs: notasBabaDocs,
      associados,
      ano,
    });
    for (const item of babaMedias) {
      if (item.media === null) continue;
      next.set(item.associado.id, { baba: roundMedia2(item.media) });
    }
  } else {
    for (const [playerId, val] of Object.entries(existingMedias)) {
      if (typeof val?.baba === 'number' && Number.isFinite(val.baba)) {
        const assoc = assocMap.get(playerId);
        if (assoc && !isJogadorLinhaElegivel(assoc)) continue;
        next.set(playerId, { baba: roundMedia2(val.baba) });
      }
    }
  }

  const shouldRecalcCampeonato =
    votosCapitaes !== undefined &&
    (campeonatoAno === undefined || campeonatoAno === ano);

  if (shouldRecalcCampeonato) {
    const capMedias = calcularNotasCapitaesCampeonato({
      votosCapitaes: votosCapitaes!,
      associados,
    });
    for (const item of capMedias) {
      const cur = next.get(item.associado.id) || {};
      next.set(item.associado.id, {
        ...cur,
        campeonato: roundMedia2(item.mediaGeral),
      });
    }
  } else {
    for (const [playerId, val] of Object.entries(existingMedias)) {
      if (typeof val?.campeonato === 'number' && Number.isFinite(val.campeonato)) {
        const assoc = assocMap.get(playerId);
        if (assoc && !isJogadorLinhaElegivel(assoc)) continue;
        const cur = next.get(playerId) || {};
        next.set(playerId, {
          ...cur,
          campeonato: roundMedia2(val.campeonato),
        });
      }
    }
  }

  const rawOut: Record<string, NotaResumoJogador> = {};
  for (const [playerId, val] of next.entries()) {
    if (val.baba !== undefined || val.campeonato !== undefined) {
      rawOut[playerId] = val;
    }
  }
  return sanitizeNotasResumoMediasMap(rawOut, 300);
}

export function formatNotaMediaPt(media: number | null | undefined, decimals = 1): string {
  if (typeof media !== 'number' || Number.isNaN(media)) return '—';
  return media.toFixed(decimals).replace('.', ',');
}
