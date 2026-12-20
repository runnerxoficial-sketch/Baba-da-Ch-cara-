import { isPlaceholderTeamName } from './teamEscudos';

export interface ParsedCopaFacilJogo {
  numeroJogo?: number;
  rodada?: number;
  rodadaGlobal?: number;
  fase?: 'turno' | 'returno' | 'final';
  timeMandante: string;
  timeVisitante: string;
  placarMandante: number | null;
  placarVisitante: number | null;
  data?: string;
  horario?: string;
  status?: 'finalizado' | 'agendado' | 'em_andamento' | 'adiado';
}

export interface ParsedCopaFacilClassificacao {
  time: string;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  golsPro: number;
  golsContra: number;
}

export interface ParsedCopaFacilArtilharia {
  jogador: string;
  time: string;
  gols: number;
}

export interface ParsedCopaFacilCartao {
  jogador: string;
  time: string;
  amarelos: number;
  vermelhos: number;
}

export interface ParsedCopaFacilPenalidade {
  jogador: string;
  time: string;
  motivo: string;
  jogosSuspensao: number;
}

export interface ParsedCopaFacilTorneioInfo {
  nome?: string;
  ano?: number | null;
  campeao?: string;
  vice?: string;
  artilheiro?: string;
  placarFinal?: string;
}

export interface ParsedCopaFacilBundle {
  torneio?: ParsedCopaFacilTorneioInfo;
  jogos: ParsedCopaFacilJogo[];
  classificacao: ParsedCopaFacilClassificacao[];
  artilharia: ParsedCopaFacilArtilharia[];
  cartoes: ParsedCopaFacilCartao[];
  penalidades: ParsedCopaFacilPenalidade[];
}

export function normalizeCopaText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const KNOWN_TEAM_ALIASES: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: 'Peñarol', aliases: ['penarol', 'pen', 'peñarol'] },
  { canonical: 'River Plate', aliases: ['river plate', 'river', 'riv'] },
  { canonical: 'Boca Juniors', aliases: ['boca juniors', 'boca jr', 'boca', 'boc'] },
  { canonical: 'Cruzeiro', aliases: ['cruzeiro', 'cruz', 'cru'] },
  {
    canonical: 'Independiente del Valle',
    aliases: ['independiente del valle', 'independiente', 'del valle', 'idv', 'ind del valle'],
  },
];

export function resolveTeamDisplayName(rawName: string): string {
  const clean = rawName.trim();
  const norm = normalizeCopaText(clean);
  if (!norm) return clean;
  for (const entry of KNOWN_TEAM_ALIASES) {
    if (entry.aliases.some((a) => normalizeCopaText(a) === norm)) {
      return entry.canonical;
    }
  }
  return clean;
}

function cleanMatchTeamToken(raw: string): string {
  return raw
    .replace(
      /^\s*(?:(?:jogo\s*#?|j|#)\s*\d{1,2}\s*[,:\-|.)]\s*)(?:(?:\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?\s*)?(?:\d{1,2}:\d{2}\s*[,:\-|.)]?\s*))?/i,
      ''
    )
    .replace(/^(?:jogo\s*)?\d{1,2}\s*[,:\-|.)]\s*/i, '')
    .replace(/^\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?\s*(?:\d{1,2}:\d{2})?\s*[,:\-|]?\s*/i, '')
    .replace(/^\d{1,2}:\d{2}\s*[,:\-|]?\s*/i, '')
    .replace(/^[•·\-–—]+\s*/, '')
    .replace(/\s*[•·\-–—]+$/, '')
    .trim();
}

function cleanRightTeamToken(raw: string): string {
  return raw
    .replace(/\.\s*(?:gols?|amarelos?|vermelhos?)\b.*$/i, '')
    .replace(/\(\s*(?:finalizado|encerrado|adiado|ao vivo|agendado|\d{2}\/\d{2}.*)\s*\)\s*$/i, '')
    .replace(/\s+(?:finalizado|encerrado|adiado|ao vivo|agendado)$/i, '')
    .replace(/\s+\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?(?:\s+\d{1,2}:\d{2})?$/i, '')
    .replace(/\s+\d{1,2}:\d{2}$/i, '')
    .replace(/\.+$/, '')
    .trim();
}

function extractNumeroJogoFromLine(line: string): number | undefined {
  const m = line.match(
    /^\s*(?:jogo\s*#?\s*(\d{1,2})|j\s*(\d{1,2})|#(\d{1,2}))(?=\s*[,:\-|.)]|\s|$)/i
  );
  if (!m) return undefined;
  const raw = m[1] || m[2] || m[3];
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

function inferFaseFromNumeroJogo(numeroJogo?: number): 'turno' | 'returno' | 'final' | undefined {
  if (numeroJogo === undefined) return undefined;
  if (numeroJogo >= 1 && numeroJogo <= 10) return 'turno';
  if (numeroJogo >= 11 && numeroJogo <= 20) return 'returno';
  if (numeroJogo === 21) return 'final';
  return undefined;
}

function inferRodadaFromDate(dateInLine?: string): number | undefined {
  if (!dateInLine) return undefined;
  if (/^0?5\/12(?:\/|$)/.test(dateInLine)) return 1;
  if (/^12\/12(?:\/|$)/.test(dateInLine)) return 2;
  if (/^19\/12(?:\/|$)/.test(dateInLine)) return 3;
  return undefined;
}

function toSafeInt(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.trunc(v));
  if (typeof v === 'string') {
    const n = Number(v.trim().replace(',', '.'));
    if (Number.isFinite(n)) return Math.max(0, Math.trunc(n));
  }
  return fallback;
}

function toNullableInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.trunc(v));
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed || trimmed === '-' || trimmed === '—') return null;
    const n = Number(trimmed);
    if (Number.isFinite(n)) return Math.max(0, Math.trunc(n));
  }
  return null;
}

/**
 * Parser determinístico local para texto ou tabelas copiadas do Copa Fácil, WhatsApp ou planilhas.
 * Funciona 100% offline/instantâneo mesmo sem Gemini no servidor.
 */
export function parseCopaFacilText(rawText: string): ParsedCopaFacilBundle {
  const result: ParsedCopaFacilBundle = {
    torneio: {},
    jogos: [],
    classificacao: [],
    artilharia: [],
    cartoes: [],
    penalidades: [],
  };

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00A0/g, ' ').trim())
    .filter(Boolean);

  let currentSection: 'auto' | 'classificacao' | 'jogos' | 'artilharia' | 'cartoes' | 'penalidades' = 'auto';
  let currentRodada: number | undefined;
  let currentFase: 'turno' | 'returno' | 'final' = 'turno';
  let hasExplicitFase = false;
  let hasExplicitRodada = false;
  let maxTurnoRodada = 0;
  let lastReturnoRodada = 0;
  let returnoRestarted = false;

  for (const line of lines) {
    const norm = normalizeCopaText(line);

    // Metadados de torneio histórico / resumo
    const champMatch = line.match(/^(?:campe[aã]o|vencedor)\s*[:\-]\s*(.+)$/i);
    if (champMatch) {
      // Marcador do Copa Fácil antes do lançamento da final ("1º LUGAR")
      // nunca vira campeão importado.
      if (!isPlaceholderTeamName(champMatch[1])) {
        result.torneio = { ...(result.torneio || {}), campeao: champMatch[1].trim() };
      }
      continue;
    }
    const viceMatch = line.match(/^(?:vice(?:-campe[aã]o)?|2º colocado)\s*[:\-]\s*(.+)$/i);
    if (viceMatch) {
      if (!isPlaceholderTeamName(viceMatch[1])) {
        result.torneio = { ...(result.torneio || {}), vice: viceMatch[1].trim() };
      }
      continue;
    }
    const artResumoMatch = line.match(/^artilheiro\s*[:\-]\s*(.+)$/i);
    if (artResumoMatch) {
      result.torneio = { ...(result.torneio || {}), artilheiro: artResumoMatch[1].trim() };
      continue;
    }
    const nomeTorneioMatch = line.match(/^(?:torneio|campeonato|edi[cç][aã]o|copa)\s*[:\-]\s*(.+)$/i);
    if (nomeTorneioMatch) {
      const val = nomeTorneioMatch[1].trim();
      const anoInLine = val.match(/\b(20\d{2})\b/);
      result.torneio = {
        ...(result.torneio || {}),
        nome: val,
        ano: anoInLine ? Number(anoInLine[1]) : result.torneio?.ano ?? null,
      };
      continue;
    }

    // Detecta cabeçalhos de seção
    if (/^(classificacao|tabela de classificacao|classificacao geral)\b/.test(norm)) {
      currentSection = 'classificacao';
      continue;
    }
    if (/^(jogos|tabela de jogos|partidas|confrontos|resultados)\b/.test(norm)) {
      currentSection = 'jogos';
      continue;
    }
    if (/^(artilharia|artilheiros|goleadores)\b/.test(norm)) {
      currentSection = 'artilharia';
      continue;
    }
    if (/^(cartoes|cartoes disciplinares|disciplina)\b/.test(norm)) {
      currentSection = 'cartoes';
      continue;
    }
    if (/^(penalidades|suspensoes|suspensos)\b/.test(norm)) {
      currentSection = 'penalidades';
      continue;
    }

    // Detecta cabeçalho explícito de fase mesmo sem número de rodada
    if (/^\s*(?:2[º°ª]?\s*turno|returno)\b/i.test(line) && !/\d+\s*[xX×]\s*\d+/.test(line)) {
      currentFase = 'returno';
      hasExplicitFase = true;
      currentSection = 'jogos';
    } else if (/^\s*(?:1[º°ª]?\s*turno|turno)\b/i.test(line) && !/\d+\s*[xX×]\s*\d+/.test(line)) {
      currentFase = 'turno';
      hasExplicitFase = true;
      currentSection = 'jogos';
    }

    // Detecta mudança de rodada / fase usando exclusivamente a fase explícita no texto
    const rodadaMatch = line.match(/(\d{1,2})\s*[ªa°º]?\s*rodada/i);
    if (rodadaMatch && line.length < 72 && !/\d+\s*[xX×]\s*\d+/.test(line)) {
      const nextRodada = Number(rodadaMatch[1]);
      if (/\breturno\b|2[º°ª]?\s*turno/i.test(line)) {
        currentFase = 'returno';
        hasExplicitFase = true;
      } else if (/\bfinal\b/i.test(line)) {
        currentFase = 'final';
        hasExplicitFase = true;
      } else if (/\bturno\b/i.test(line)) {
        currentFase = 'turno';
        hasExplicitFase = true;
      } else if (currentFase === 'final') {
        currentFase = 'turno';
      }
      if (currentFase === 'turno') {
        if (nextRodada > maxTurnoRodada) maxTurnoRodada = nextRodada;
      } else if (currentFase === 'returno') {
        if (maxTurnoRodada > 0 && nextRodada <= maxTurnoRodada && nextRodada >= 1) {
          if (lastReturnoRodada === 0 || nextRodada <= lastReturnoRodada || returnoRestarted) {
            returnoRestarted = true;
          }
        }
        lastReturnoRodada = nextRodada;
      }
      currentRodada = nextRodada;
      hasExplicitRodada = true;
      currentSection = 'jogos';
      continue;
    }
    if (/\b(?:grande\s+final|final[ií]ssima)\b/i.test(line) && !/\d+\s*[xX×]\s*\d+/.test(line)) {
      currentFase = 'final';
      hasExplicitFase = true;
      currentRodada = currentRodada ?? 4;
      currentSection = 'jogos';
      continue;
    }

    const computeRodadaGlobal = (
      rodadaVal: number | undefined,
      faseVal: 'turno' | 'returno' | 'final'
    ): number | undefined => {
      if (rodadaVal === undefined) return undefined;
      if (faseVal === 'returno' && returnoRestarted && maxTurnoRodada > 0) {
        return maxTurnoRodada + rodadaVal;
      }
      if (faseVal === 'final' && maxTurnoRodada > 0) {
        const baseReturno = returnoRestarted
          ? maxTurnoRodada + lastReturnoRodada
          : Math.max(maxTurnoRodada, lastReturnoRodada);
        return Math.max(rodadaVal, baseReturno + 1);
      }
      return rodadaVal;
    };

    // Ignora linhas de cabeçalho de tabela
    if (
      /\bpts\b.*\bj\b/i.test(norm) ||
      (/^pos\b|^#\b/.test(norm) && /\bpontos\b|\bpts\b|\bsg\b/.test(norm))
    ) {
      currentSection = 'classificacao';
      continue;
    }

    // 1. Tenta linha de Jogo com placar: "Time A 2 x 1 Time B" (ou com prefixo "Jogo 01:", datas, etc.)
    const scoreRegex = /(.+?)\s+(\d{1,2})\s*[xX×]\s*(\d{1,2})\s+(.+)/;
    const scoreMatch = line.match(scoreRegex);
    if (scoreMatch && !/\bpts\b/i.test(norm)) {
      const leftRaw = cleanMatchTeamToken(scoreMatch[1]);
      const gm = Number(scoreMatch[2]);
      const gv = Number(scoreMatch[3]);
      const rightRaw = cleanRightTeamToken(scoreMatch[4]);
      if (leftRaw.length >= 2 && rightRaw.length >= 2 && !/^\d+$/.test(leftRaw)) {
        const dateInLine = line.match(/\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/)?.[1];
        const timeInLine = line.match(/\b(\d{1,2}:\d{2})\b/)?.[1];
        const numeroJogo = extractNumeroJogoFromLine(line);
        const faseJogo: 'turno' | 'returno' | 'final' = hasExplicitFase
          ? currentFase
          : inferFaseFromNumeroJogo(numeroJogo) ?? currentFase;
        const rodadaJogo = hasExplicitRodada
          ? currentRodada
          : inferRodadaFromDate(dateInLine) ?? currentRodada;
        const rGlobal = computeRodadaGlobal(rodadaJogo, faseJogo);
        result.jogos.push({
          ...(numeroJogo !== undefined ? { numeroJogo } : {}),
          rodada: rodadaJogo,
          ...(rGlobal !== undefined && rGlobal !== rodadaJogo ? { rodadaGlobal: rGlobal } : {}),
          fase: faseJogo,
          timeMandante: resolveTeamDisplayName(leftRaw),
          timeVisitante: resolveTeamDisplayName(rightRaw),
          placarMandante: gm,
          placarVisitante: gv,
          data: dateInLine,
          horario: timeInLine,
          status: /adiad/i.test(line) ? 'adiado' : 'finalizado',
        });
        continue;
      }
    }

    // 2. Jogo ainda sem placar: "Time A x Time B" ou "Time A vs Time B"
    const vsMatch = line.match(/(.+?)\s+(?:[xX×]|vs\.?)\s+(.+)/);
    const numeroJogoVs = extractNumeroJogoFromLine(line);
    if (
      vsMatch &&
      (currentSection === 'jogos' ||
        /jogo\s*\d+/i.test(line) ||
        numeroJogoVs !== undefined ||
        /\d{1,2}:\d{2}/.test(line))
    ) {
      const leftRaw = cleanMatchTeamToken(vsMatch[1]);
      const rightRaw = cleanRightTeamToken(vsMatch[2]);
      if (leftRaw.length >= 2 && rightRaw.length >= 2 && !/^\d+$/.test(leftRaw) && !/^\d+$/.test(rightRaw)) {
        const dateInLine = line.match(/\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/)?.[1];
        const timeInLine = line.match(/\b(\d{1,2}:\d{2})\b/)?.[1];
        const numeroJogo = numeroJogoVs;
        const faseJogo: 'turno' | 'returno' | 'final' = hasExplicitFase
          ? currentFase
          : inferFaseFromNumeroJogo(numeroJogo) ?? currentFase;
        const rodadaJogo = hasExplicitRodada
          ? currentRodada
          : inferRodadaFromDate(dateInLine) ?? currentRodada;
        const rGlobal = computeRodadaGlobal(rodadaJogo, faseJogo);
        result.jogos.push({
          ...(numeroJogo !== undefined ? { numeroJogo } : {}),
          rodada: rodadaJogo,
          ...(rGlobal !== undefined && rGlobal !== rodadaJogo ? { rodadaGlobal: rGlobal } : {}),
          fase: faseJogo,
          timeMandante: resolveTeamDisplayName(leftRaw),
          timeVisitante: resolveTeamDisplayName(rightRaw),
          placarMandante: null,
          placarVisitante: null,
          data: dateInLine,
          horario: timeInLine,
          status: /adiad/i.test(line) ? 'adiado' : 'agendado',
        });
        continue;
      }
    }

    // 3. Linha de Classificação (separada por TAB, pipe |, ponto-e-vírgula ou múltiplos espaços)
    // Ex.: "1º Boca Juniors   10   4   3   1   0   8   3   +5" ou "Boca Juniors | 10 | 4 | 3 | 1 | 0 | 8 | 3"
    const cols = line
      .split(/\t|\s*\|\s*|;|\s{2,}/)
      .map((c) => c.trim())
      .filter(Boolean);

    let teamColName = '';
    let numericCols: number[] = [];

    if (cols.length >= 3) {
      // Remove coluna inicial de posição se for "1", "1º", "1."
      const startIdx = /^\d{1,2}[º°.]?$/.test(cols[0]) ? 1 : 0;
      if (cols[startIdx] && !/^-?\d+$/.test(cols[startIdx])) {
        teamColName = cols[startIdx].replace(/^\d{1,2}[º°.]\s*/, '').trim();
        numericCols = cols
          .slice(startIdx + 1)
          .map((c) => c.replace(/%$/, '').replace(/^\+/, '').trim())
          .filter((c) => /^-?\d+(?:[.,]\d+)?$/.test(c))
          .map((c) => Math.trunc(Number(c.replace(',', '.'))));
      }
    } else {
      // Fallback para espaços simples no fim da linha: "1º Boca Juniors 10 4 3 1 0 8 3 +5"
      const trailingNums = line.match(/^(?:\d{1,2}[º°.]\s*)?([A-Za-zÀ-ÿ0-9 ._-]+?)\s+((?:-?\+?\d+(?:\s+|$)){2,})$/);
      if (trailingNums) {
        teamColName = trailingNums[1].trim();
        numericCols = trailingNums[2]
          .trim()
          .split(/\s+/)
          .map((c) => Math.trunc(Number(c.replace(/^\+/, ''))));
      }
    }

    if (teamColName && numericCols.length >= 2 && currentSection !== 'artilharia' && currentSection !== 'cartoes') {
      const pts = Math.max(0, numericCols[0] ?? 0);
      const j = Math.max(0, numericCols[1] ?? 0);
      const v = Math.max(0, numericCols[2] ?? 0);
      const e = Math.max(0, numericCols[3] ?? 0);
      const d = Math.max(0, numericCols[4] ?? Math.max(0, j - v - e));
      const gp = Math.max(0, numericCols[5] ?? 0);
      const gc = Math.max(0, numericCols[6] ?? 0);

      result.classificacao.push({
        time: resolveTeamDisplayName(teamColName),
        pontos: pts,
        jogos: j,
        vitorias: v,
        empates: e,
        derrotas: d,
        golsPro: gp,
        golsContra: gc,
      });
      continue;
    }

    // 4. Artilharia: "1º Felipe (Boca Juniors) - 4 gols" ou "Pedro - Boca Juniors - 3"
    if (currentSection === 'artilharia' || /\bgol(?:s)?\b/i.test(line)) {
      const artMatch = line.match(
        /^(?:\d{1,2}[º°.]\s*)?([^(:\-–\d]+?)(?:\s*\(([^)]+)\)|\s*[-–]\s*([^-–\d]+))?\s*[-–:]?\s*(\d{1,2})\s*(?:gol(?:s)?)?$/i
      );
      if (artMatch) {
        const jogador = artMatch[1].trim();
        const time = (artMatch[2] || artMatch[3] || '').trim();
        const gols = Number(artMatch[4]);
        if (jogador.length >= 2 && gols >= 0) {
          result.artilharia.push({
            jogador,
            time: time ? resolveTeamDisplayName(time) : '',
            gols,
          });
          continue;
        }
      }
    }

    // 5. Cartões: "Tatyuri (IDV) - 2A 1V" ou "Alex - Vermelho"
    if (currentSection === 'cartoes' || /\b\d+\s*[av]\b|amarelo|vermelho/i.test(norm)) {
      const cardMatch = line.match(
        /^(?:\d{1,2}[º°.]\s*)?([^(:\-–\d]+?)(?:\s*\(([^)]+)\))?\s*[-–:]\s*(.+)$/i
      );
      if (cardMatch) {
        const jogador = cardMatch[1].trim();
        const time = (cardMatch[2] || '').trim();
        const rest = cardMatch[3];
        const aMatch = rest.match(/(\d+)\s*(?:a\b|amarelo)/i);
        const vMatch = rest.match(/(\d+)\s*(?:v\b|vermelho)/i);
        const amarelos = aMatch ? Number(aMatch[1]) : /amarelo/i.test(rest) ? 1 : 0;
        const vermelhos = vMatch ? Number(vMatch[1]) : /vermelho/i.test(rest) ? 1 : 0;
        if (jogador.length >= 2 && (amarelos > 0 || vermelhos > 0)) {
          result.cartoes.push({
            jogador,
            time: time ? resolveTeamDisplayName(time) : '',
            amarelos,
            vermelhos,
          });
          continue;
        }
      }
    }
  }

  return result;
}

function splitCsvRow(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parser determinístico local para JSON ou CSV colado/enviado.
 */
export function parseCopaFacilJsonOrCsv(rawInput: string): ParsedCopaFacilBundle {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Cole um conteúdo JSON ou CSV válido antes de carregar a prévia.');
  }

  // Tenta JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const obj = Array.isArray(parsed)
      ? ({ classificacao: parsed } as Record<string, unknown>)
      : (parsed as Record<string, unknown>);

    const rawTorneio =
      obj.torneio && typeof obj.torneio === 'object'
        ? (obj.torneio as Record<string, unknown>)
        : {};

    const jogosRaw = Array.isArray(obj.jogos) ? obj.jogos : [];
    const classRaw = Array.isArray(obj.classificacao) ? obj.classificacao : [];
    const artRaw = Array.isArray(obj.artilharia) ? obj.artilharia : [];
    const cartRaw = Array.isArray(obj.cartoes) ? obj.cartoes : [];
    const penRaw = Array.isArray(obj.penalidades) ? obj.penalidades : [];

    return {
      torneio: {
        nome: typeof rawTorneio.nome === 'string' ? rawTorneio.nome : undefined,
        ano: typeof rawTorneio.ano === 'number' ? rawTorneio.ano : null,
        campeao: typeof rawTorneio.campeao === 'string' ? rawTorneio.campeao : undefined,
        vice: typeof rawTorneio.vice === 'string' ? rawTorneio.vice : undefined,
        artilheiro: typeof rawTorneio.artilheiro === 'string' ? rawTorneio.artilheiro : undefined,
        placarFinal: typeof rawTorneio.placarFinal === 'string' ? rawTorneio.placarFinal : undefined,
      },
      jogos: jogosRaw
        .filter((j): j is Record<string, unknown> => Boolean(j && typeof j === 'object'))
        .map((j) => {
          const teamA = String(j.timeA || j.timeMandante || j.equipeA || '').trim();
          const teamB = String(j.timeB || j.timeVisitante || j.equipeB || '').trim();
          const pA = toNullableInt(j.placarA ?? j.placarMandante ?? j.golsA);
          const pB = toNullableInt(j.placarB ?? j.placarVisitante ?? j.golsB);
          const faseRaw = String(j.fase || '').toLowerCase();
          const fase: ParsedCopaFacilJogo['fase'] =
            faseRaw === 'final' ? 'final' : faseRaw === 'returno' ? 'returno' : 'turno';
          const status: ParsedCopaFacilJogo['status'] =
            j.status === 'adiado'
              ? 'adiado'
              : j.status === 'em_andamento'
              ? 'em_andamento'
              : pA !== null && pB !== null
              ? 'finalizado'
              : 'agendado';
          return {
            rodada: j.rodada !== undefined ? toSafeInt(j.rodada, 1) : undefined,
            rodadaGlobal:
              j.rodadaGlobal !== undefined ? toSafeInt(j.rodadaGlobal, 1) : undefined,
            fase,
            timeMandante: resolveTeamDisplayName(teamA),
            timeVisitante: resolveTeamDisplayName(teamB),
            placarMandante: pA,
            placarVisitante: pB,
            data: typeof j.data === 'string' ? j.data : undefined,
            horario: typeof j.horario === 'string' ? j.horario : undefined,
            status,
          };
        })
        .filter((j) => j.timeMandante && j.timeVisitante),
      classificacao: classRaw
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          time: resolveTeamDisplayName(String(c.time || c.timeNome || c.equipe || '').trim()),
          pontos: toSafeInt(c.pontos ?? c.pts),
          jogos: toSafeInt(c.jogos ?? c.j),
          vitorias: toSafeInt(c.vitorias ?? c.v),
          empates: toSafeInt(c.empates ?? c.e),
          derrotas: toSafeInt(c.derrotas ?? c.d),
          golsPro: toSafeInt(c.golsPro ?? c.gp),
          golsContra: toSafeInt(c.golsContra ?? c.gc),
        }))
        .filter((c) => c.time),
      artilharia: artRaw
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a) => ({
          jogador: String(a.jogador || a.nome || '').trim(),
          time: resolveTeamDisplayName(String(a.time || '').trim()),
          gols: toSafeInt(a.gols),
        }))
        .filter((a) => a.jogador),
      cartoes: cartRaw
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          jogador: String(c.jogador || c.nome || '').trim(),
          time: resolveTeamDisplayName(String(c.time || '').trim()),
          amarelos: toSafeInt(c.amarelos),
          vermelhos: toSafeInt(c.vermelhos),
        }))
        .filter((c) => c.jogador),
      penalidades: penRaw
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p) => ({
          jogador: String(p.jogador || p.nome || '').trim(),
          time: resolveTeamDisplayName(String(p.time || '').trim()),
          motivo: String(p.motivo || 'Infração').trim(),
          jogosSuspensao: Math.max(1, toSafeInt(p.jogosSuspensao, 1)),
        }))
        .filter((p) => p.jogador),
    };
  }

  // CSV
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    throw new Error('CSV vazio.');
  }

  const firstLine = lines[0];
  const delimiter = firstLine.includes(';') ? ';' : firstLine.includes('\t') ? '\t' : ',';
  const rows = lines.map((l) => splitCsvRow(l, delimiter));
  const headers = rows[0].map((h) => normalizeCopaText(h));
  const hasHeader =
    headers.some((h) =>
      ['time', 'timea', 'mandante', 'equipe', 'jogador', 'pontos', 'pts', 'gols'].includes(h)
    );
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const bundle: ParsedCopaFacilBundle = {
    jogos: [],
    classificacao: [],
    artilharia: [],
    cartoes: [],
    penalidades: [],
  };

  if (hasHeader) {
    const idxOf = (...names: string[]) => headers.findIndex((h) => names.includes(h));
    const iTimeA = idxOf('timea', 'mandante', 'timemandante', 'equipea', 'time1');
    const iTimeB = idxOf('timeb', 'visitante', 'timevisitante', 'equipeb', 'time2');
    const iGolsA = idxOf('golsa', 'placarmandante', 'gm', 'placara', 'ga');
    const iGolsB = idxOf('golsb', 'placarvisitante', 'gv', 'placarb', 'gb');
    const iTime = idxOf('time', 'timenome', 'clube', 'equipe');
    const iPts = idxOf('pts', 'pontos', 'p');
    const iJogos = idxOf('j', 'jogos');
    const iVit = idxOf('v', 'vitorias');
    const iEmp = idxOf('e', 'empates');
    const iDer = idxOf('d', 'derrotas');
    const iGp = idxOf('gp', 'golspro');
    const iGc = idxOf('gc', 'golscontra');
    const iJog = idxOf('jogador', 'atleta', 'nome');
    const iGols = idxOf('gols', 'gol');
    const iRodada = idxOf('rodada', 'r');
    const iData = idxOf('data');
    const iHora = idxOf('horario', 'hora');

    if (iTimeA >= 0 && iTimeB >= 0) {
      for (const r of dataRows) {
        const tA = r[iTimeA] || '';
        const tB = r[iTimeB] || '';
        if (!tA || !tB) continue;
        const pA = iGolsA >= 0 ? toNullableInt(r[iGolsA]) : null;
        const pB = iGolsB >= 0 ? toNullableInt(r[iGolsB]) : null;
        bundle.jogos.push({
          rodada: iRodada >= 0 ? toSafeInt(r[iRodada], 1) : undefined,
          fase: 'turno',
          timeMandante: resolveTeamDisplayName(tA),
          timeVisitante: resolveTeamDisplayName(tB),
          placarMandante: pA,
          placarVisitante: pB,
          data: iData >= 0 ? r[iData] : undefined,
          horario: iHora >= 0 ? r[iHora] : undefined,
          status: pA !== null && pB !== null ? 'finalizado' : 'agendado',
        });
      }
      return bundle;
    }

    if (iTime >= 0 && iPts >= 0) {
      for (const r of dataRows) {
        const nome = r[iTime] || '';
        if (!nome) continue;
        bundle.classificacao.push({
          time: resolveTeamDisplayName(nome),
          pontos: toSafeInt(r[iPts]),
          jogos: iJogos >= 0 ? toSafeInt(r[iJogos]) : 0,
          vitorias: iVit >= 0 ? toSafeInt(r[iVit]) : 0,
          empates: iEmp >= 0 ? toSafeInt(r[iEmp]) : 0,
          derrotas: iDer >= 0 ? toSafeInt(r[iDer]) : 0,
          golsPro: iGp >= 0 ? toSafeInt(r[iGp]) : 0,
          golsContra: iGc >= 0 ? toSafeInt(r[iGc]) : 0,
        });
      }
      return bundle;
    }

    if (iJog >= 0 && iGols >= 0) {
      for (const r of dataRows) {
        const jogador = r[iJog] || '';
        if (!jogador) continue;
        bundle.artilharia.push({
          jogador,
          time: iTime >= 0 ? resolveTeamDisplayName(r[iTime] || '') : '',
          gols: toSafeInt(r[iGols]),
        });
      }
      return bundle;
    }
  }

  // Sem cabeçalho reconhecido -> delega ao parser de texto
  return parseCopaFacilText(trimmed);
}
