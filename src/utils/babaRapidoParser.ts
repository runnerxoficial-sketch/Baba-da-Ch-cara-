import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Associado } from '../types/club';
import { normalizeNameKey } from './capasArtilharia';

export type TeamSlotKey = 'A' | 'B' | 'C' | 'D';

export const TEAM_SLOT_KEYS: TeamSlotKey[] = ['A', 'B', 'C', 'D'];

export const DEFAULT_SLOT_LABELS: Record<TeamSlotKey, string> = {
  A: 'Time A',
  B: 'Time B',
  C: 'Time C',
  D: 'Time D',
};

export type PlayerEntryResolution =
  | { kind: 'matched'; associadoId: string; matchReason: string }
  | { kind: 'pending'; sugestoesIds: string[] }
  | { kind: 'avulso'; avulsoId: string; nome: string };

export interface ParsedPlayerEntry {
  uid: string;
  rawLine: string;
  nomeExtraido: string;
  posicaoInformada?: string;
  teamSlot: TeamSlotKey;
  resolution: PlayerEntryResolution;
}

export interface ParsedBabaTeamsResult {
  entries: ParsedPlayerEntry[];
  teamNames: Record<TeamSlotKey, string>;
  detectedQuadrangular: boolean;
}

export async function extractTextFromPdfFile(file: File): Promise<string> {
  if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Agrupa fragmentos por coordenada Y (linha visual) e ordena por X dentro da linha
    const rows: Array<{ y: number; items: Array<{ x: number; str: string }> }> = [];

    for (const item of textContent.items) {
      if (!('str' in item) || typeof item.str !== 'string') continue;
      const str = item.str;
      if (!str.trim()) continue;
      const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
      const x = Number(transform[4]) || 0;
      const y = Number(transform[5]) || 0;

      const existingRow = rows.find((r) => Math.abs(r.y - y) <= 4);
      if (existingRow) {
        existingRow.items.push({ x, str });
      } else {
        rows.push({ y, items: [{ x, str }] });
      }
    }

    rows.sort((a, b) => b.y - a.y);
    const lines = rows
      .map((row) =>
        row.items
          .sort((a, b) => a.x - b.x)
          .map((i) => i.str.trim())
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean);

    if (lines.length > 0) {
      pageTexts.push(lines.join('\n'));
    }
  }

  return pageTexts.join('\n\n').trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

export function findClosestAssociados(
  rawName: string,
  associados: Associado[],
  limit = 4
): Associado[] {
  const q = normalizeNameKey(rawName);
  if (!q) return [];

  const scored: Array<{ a: Associado; score: number }> = [];
  const qTokens = q.split(' ').filter(Boolean);

  for (const a of associados) {
    if (a.status === 'inativo') continue;
    const nNome = normalizeNameKey(a.nome);
    const nApelido = normalizeNameKey(a.apelido || '');
    const candidates = [nApelido, nNome].filter(Boolean);

    let bestScore = 999;
    for (const cand of candidates) {
      if (cand === q) {
        bestScore = Math.min(bestScore, 0);
      } else if (cand.startsWith(q) || q.startsWith(cand)) {
        bestScore = Math.min(bestScore, 1);
      } else if (cand.includes(q) || q.includes(cand)) {
        bestScore = Math.min(bestScore, 2);
      } else {
        const candTokens = cand.split(' ').filter(Boolean);
        for (const qt of qTokens) {
          for (const ct of candTokens) {
            if (ct === qt) bestScore = Math.min(bestScore, 1.5);
            else if (qt.length >= 3 && ct.length >= 3) {
              const dist = levenshtein(qt, ct);
              if (dist <= 2) bestScore = Math.min(bestScore, 2 + dist * 0.5);
            }
          }
        }
        const fullDist = levenshtein(q, cand);
        if (fullDist <= 3) bestScore = Math.min(bestScore, 2.5 + fullDist * 0.4);
      }
    }

    if (bestScore < 10) {
      scored.push({ a, score: bestScore });
    }
  }

  return scored
    .sort((x, y) => x.score - y.score || x.a.nome.localeCompare(y.a.nome, 'pt-BR'))
    .slice(0, limit)
    .map((s) => s.a);
}

export function matchPlayerToAssociado(
  rawName: string,
  associados: Associado[]
): { associado: Associado; reason: string } | { associado: null; sugestoes: Associado[] } {
  const q = normalizeNameKey(rawName);
  if (!q || q.length < 2) return { associado: null, sugestoes: [] };

  const activePool = associados.filter((a) => a.status !== 'inativo');
  const pool = activePool.length > 0 ? activePool : associados;

  // 1) Correspondência exata em apelido ou nome completo
  const exactApelido = pool.filter((a) => normalizeNameKey(a.apelido || '') === q);
  if (exactApelido.length === 1) {
    return { associado: exactApelido[0], reason: 'Apelido exato' };
  }
  const exactNome = pool.filter((a) => normalizeNameKey(a.nome) === q);
  if (exactNome.length === 1) {
    return { associado: exactNome[0], reason: 'Nome exato' };
  }
  if (exactApelido.length > 1) {
    return { associado: null, sugestoes: exactApelido.slice(0, 4) };
  }

  // 2) Primeiro nome único ou correspondência direta sem ambiguidade
  const qTokens = q.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 1) {
    const tok = qTokens[0];
    const tokenMatches = pool.filter((a) => {
      const nTokens = normalizeNameKey(a.nome).split(' ');
      const apTokens = normalizeNameKey(a.apelido || '').split(' ');
      return nTokens[0] === tok || apTokens[0] === tok || apTokens.includes(tok);
    });
    if (tokenMatches.length === 1) {
      return { associado: tokenMatches[0], reason: 'Correspondência única' };
    }
    if (tokenMatches.length > 1) {
      // Se um deles tiver apelido exato com prefixo único ou oficial único, verifica
      const onlyOficial = tokenMatches.filter((a) => a.ehAssociadoOficial);
      if (onlyOficial.length === 1 && tokenMatches.length === 2 && !tokenMatches[1].ehAssociadoOficial) {
        return { associado: onlyOficial[0], reason: 'Associado oficial' };
      }
      return { associado: null, sugestoes: tokenMatches.slice(0, 4) };
    }
  } else if (qTokens.length >= 2) {
    // Todos os tokens do texto existem no nome ou apelido do associado
    const multiMatches = pool.filter((a) => {
      const combined = `${normalizeNameKey(a.nome)} ${normalizeNameKey(a.apelido || '')}`;
      return qTokens.every((t) => combined.includes(t));
    });
    if (multiMatches.length === 1) {
      return { associado: multiMatches[0], reason: 'Nome completo/composto' };
    }
    if (multiMatches.length > 1) {
      return { associado: null, sugestoes: multiMatches.slice(0, 4) };
    }
  }

  // 3) Pequena tolerância (distância 1) apenas quando o nome tem >= 5 caracteres e candidato é único
  if (q.length >= 5) {
    const fuzzyMatches = pool.filter((a) => {
      const n = normalizeNameKey(a.nome);
      const ap = normalizeNameKey(a.apelido || '');
      return (
        (n.length >= 4 && levenshtein(q, n) <= 1) ||
        (ap.length >= 4 && levenshtein(q, ap) <= 1)
      );
    });
    if (fuzzyMatches.length === 1) {
      return { associado: fuzzyMatches[0], reason: 'Nome aproximado' };
    }
  }

  return {
    associado: null,
    sugestoes: findClosestAssociados(rawName, pool, 4),
  };
}

function detectTeamHeader(line: string): { slot: TeamSlotKey; label: string; inlineRest: string } | null {
  const cleaned = line
    .replace(/^[\s•*\-–—\d.)\]]*(?=(?:time|equipe|grupo|selecao|seleção))/i, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Exemplos: "Time A", "TIME B:", "Time A (Verde): Alan, Alex", "Time 1 - Preto", "Equipe C"
  const m = cleaned.match(
    /^(?:time|equipe|grupo|esquadrao|esquadrão)\s*([A-Da-d1-4])(?:\s*(?:\([^)]+\)|verde|preto|azul|branco|amarelo|vermelho|laranja))?(?:\s*[:\-–—]\s*(.*))?$/i
  );
  if (m) {
    const rawKey = m[1].toUpperCase();
    const slotMap: Record<string, TeamSlotKey> = {
      A: 'A',
      '1': 'A',
      B: 'B',
      '2': 'B',
      C: 'C',
      '3': 'C',
      D: 'D',
      '4': 'D',
    };
    const slot = slotMap[rawKey];
    if (slot) {
      const headerLabelPart = cleaned.split(/[:\-–—]/)[0].trim();
      return {
        slot,
        label: headerLabelPart || DEFAULT_SLOT_LABELS[slot],
        inlineRest: (m[2] || '').trim(),
      };
    }
  }

  // Formato curto no início da linha: "A: Alan, Alex" ou "Time Verde:"
  const shortM = cleaned.match(/^([A-Da-d])\s*:\s*(.+)$/);
  if (shortM) {
    const slot = shortM[1].toUpperCase() as TeamSlotKey;
    return {
      slot,
      label: DEFAULT_SLOT_LABELS[slot],
      inlineRest: shortM[2].trim(),
    };
  }

  return null;
}

function extractNameAndPosition(rawSegment: string): { nome: string; posicao?: string } | null {
  let text = rawSegment
    .replace(/[\u{1F9E4}]/gu, ' (Goleiro) ') // 🧤
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/^\s*(?:\d{1,2}\s*[.)\-–—]|\-|\*|•)+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return null;

  // Ignora linhas informativas / rodapés comuns
  const lower = text.toLowerCase();
  if (
    /^(?:total|sorteio|gerado|quadrangular|baba da chacara|baba da chácara|data|local|obs|observa|capit|jogadores|atletas|participantes|http|www\.)/i.test(
      lower
    ) &&
    text.length > 22
  ) {
    return null;
  }
  if (/^[\-=_.*]{3,}$/.test(text)) return null;

  let posicao: string | undefined;

  // Extrai posição de parênteses / colchetes / sufixos: "(Goleiro)", "(GOL)", "(G)", "- Goleiro", "- Linha"
  const posPatterns: Array<{ regex: RegExp; label: string }> = [
    { regex: /(?:\(|\[|\s-\s|\s\/\s|,|\b)(?:goleiro|goleira|gol|gk|g)(?:\)|\]|\b)/i, label: 'Goleiro' },
    { regex: /(?:\(|\[|\s-\s|\s\/\s|,|\b)(?:zagueiro|zag|defensor|def)(?:\)|\]|\b)/i, label: 'Zagueiro' },
    { regex: /(?:\(|\[|\s-\s|\s\/\s|,|\b)(?:lateral|lat)(?:\)|\]|\b)/i, label: 'Lateral' },
    { regex: /(?:\(|\[|\s-\s|\s\/\s|,|\b)(?:meio[- ]?campo|meia|mei)(?:\)|\]|\b)/i, label: 'Meio-campo' },
    { regex: /(?:\(|\[|\s-\s|\s\/\s|,|\b)(?:atacante|ata)(?:\)|\]|\b)/i, label: 'Atacante' },
    { regex: /(?:\(|\[|\s-\s|\s\/\s|,|\b)(?:linha)(?:\)|\]|\b)/i, label: 'Linha' },
  ];

  for (const p of posPatterns) {
    if (p.regex.test(text)) {
      posicao = p.label;
      text = text.replace(p.regex, ' ');
      break;
    }
  }

  // Remove marcadores de capitão ou numeração residual
  text = text
    .replace(/\((?:c|cap|capit[aã]o)\)/gi, ' ')
    .replace(/\[(?:c|cap|capit[aã]o)\]/gi, ' ')
    .replace(/\((?:\s*)\)/g, ' ')
    .replace(/\[\s*\]/g, ' ')
    .replace(/[:\-–—\/|,]+$/g, '')
    .replace(/^[:\-–—\/|,]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text || text.length < 2) return null;
  return { nome: text, ...(posicao ? { posicao } : {}) };
}

export function parseBabaTeamsInput(
  rawText: string,
  associados: Associado[]
): ParsedBabaTeamsResult {
  const lines = (rawText || '').split(/\r?\n/);
  const teamNames: Record<TeamSlotKey, string> = { ...DEFAULT_SLOT_LABELS };
  const entries: ParsedPlayerEntry[] = [];
  let currentSlot: TeamSlotKey = 'A';
  let sawExplicitHeader = false;

  const detectedQuadrangular = /quadrangular/i.test(rawText || '');

  const pushSegment = (segment: string, slot: TeamSlotKey) => {
    const parsed = extractNameAndPosition(segment);
    if (!parsed) return;
    const matchRes = matchPlayerToAssociado(parsed.nome, associados);
    const uid = `baba-ent-${Date.now().toString(36)}-${entries.length}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    if (matchRes.associado) {
      entries.push({
        uid,
        rawLine: segment.trim(),
        nomeExtraido: parsed.nome,
        posicaoInformada:
          parsed.posicao ||
          (matchRes.associado.ehGoleiro || matchRes.associado.posicao === 'Goleiro'
            ? 'Goleiro'
            : undefined),
        teamSlot: slot,
        resolution: {
          kind: 'matched',
          associadoId: matchRes.associado.id,
          matchReason: matchRes.reason,
        },
      });
    } else {
      entries.push({
        uid,
        rawLine: segment.trim(),
        nomeExtraido: parsed.nome,
        posicaoInformada: parsed.posicao,
        teamSlot: slot,
        resolution: {
          kind: 'pending',
          sugestoesIds: matchRes.sugestoes.map((s) => s.id),
        },
      });
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const header = detectTeamHeader(trimmed);
    if (header) {
      sawExplicitHeader = true;
      currentSlot = header.slot;
      if (header.label) {
        teamNames[header.slot] = header.label;
      }
      if (header.inlineRest) {
        const parts = header.inlineRest.split(/[;,|]+/).map((s) => s.trim()).filter(Boolean);
        for (const p of parts) {
          pushSegment(p, currentSlot);
        }
      }
      continue;
    }

    // Se a linha contém múltiplos nomes separados por vírgula / ponto e vírgula / pipe
    const splitParts = trimmed.split(/[;,|]+/).map((s) => s.trim()).filter(Boolean);
    if (splitParts.length > 1) {
      for (const p of splitParts) {
        pushSegment(p, currentSlot);
      }
    } else {
      pushSegment(trimmed, currentSlot);
    }
  }

  // Se não havia nenhum cabeçalho de time e vieram muitos nomes em bloco, mantém em Time A
  // (Yuri pode mover em 1 clique para B, C, D)
  if (!sawExplicitHeader && entries.length > 0) {
    teamNames.A = DEFAULT_SLOT_LABELS.A;
  }

  return {
    entries,
    teamNames,
    detectedQuadrangular,
  };
}
