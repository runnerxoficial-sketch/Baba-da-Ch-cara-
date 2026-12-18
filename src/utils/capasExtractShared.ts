// Helpers puros compartilhados entre cliente, servidor e testes da leitura
// de fotos de Capas do Ano / Artilharia. Sem acesso a rede, DOM ou chaves.

export type CapasImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export class CapasJsonParseError extends Error {
  code = 'JSON_INVALIDO';
  status = 422;
  constructor() {
    super(
      'A IA respondeu, mas não foi possível interpretar os dados da foto. Tente recortar só a tabela, enviar menos fotos ou use "Colar texto da tabela".'
    );
    this.name = 'CapasJsonParseError';
  }
}

function extractFirstJsonObjectText(raw: string): string | null {
  const start = raw.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return raw.slice(start, i + 1);
    }
  }
  return null;
}

/** Parse tolerante: remove cercas markdown e texto ao redor do 1º objeto JSON. */
export function parseGeminiJsonObject(rawText: string): Record<string, unknown> {
  const withoutFences = (rawText || '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  const candidate = extractFirstJsonObjectText(withoutFences);
  if (!candidate) throw new CapasJsonParseError();
  try {
    const parsed = JSON.parse(candidate) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new CapasJsonParseError();
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof CapasJsonParseError) throw err;
    throw new CapasJsonParseError();
  }
}

export function getGeminiErrorStatus(err: unknown): number {
  if (!err || typeof err !== 'object') return 0;
  const obj = err as { status?: unknown; code?: unknown; statusCode?: unknown };
  for (const value of [obj.status, obj.statusCode, obj.code]) {
    const n = Number(value);
    if (Number.isInteger(n) && n >= 100 && n <= 599) return n;
  }
  const message = err instanceof Error ? err.message : '';
  const match = message.match(/\b(400|401|403|404|408|413|422|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : 0;
}

function errorMessageLower(err: unknown): string {
  return (err instanceof Error ? err.message : String(err || '')).toLowerCase();
}

/**
 * Só erro transitório merece tentar o modelo reserva. Erro de configuração
 * (chave, modelo inexistente, schema/pedido inválido) repetiria igual.
 */
export function isTransientGeminiError(err: unknown): boolean {
  const status = getGeminiErrorStatus(err);
  if ([400, 401, 403, 404, 413, 422].includes(status)) return false;
  if ([408, 429, 500, 502, 503, 504].includes(status)) return true;
  const lower = errorMessageLower(err);
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('not found') ||
    lower.includes('invalid argument')
  ) {
    return false;
  }
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('overloaded') ||
    lower.includes('unavailable') ||
    lower.includes('internal error')
  );
}

export interface ClassifiedGeminiCapasError {
  httpStatus: number;
  code: string;
  message: string;
  retryable: boolean;
}

export function classifyGeminiCapasError(err: unknown): ClassifiedGeminiCapasError {
  if (err instanceof CapasJsonParseError) {
    return { httpStatus: 422, code: err.code, message: err.message, retryable: false };
  }
  const status = getGeminiErrorStatus(err);
  const lower = errorMessageLower(err);

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('gemini_api_key')
  ) {
    return {
      httpStatus: 401,
      code: 'CHAVE_IA_INVALIDA',
      message:
        'Chave de IA ausente ou inválida no servidor. Verifique a configuração da GEMINI_API_KEY ou use "Colar texto da tabela".',
      retryable: false,
    };
  }

  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate limit')) {
    return {
      httpStatus: 429,
      code: 'COTA_IA_EXCEDIDA',
      message: 'Cota da IA excedida no momento (429). Aguarde um pouco ou use o botão "Colar texto da tabela".',
      retryable: false,
    };
  }

  if (status === 400 || status === 404 || lower.includes('invalid argument') || lower.includes('not found')) {
    return {
      httpStatus: 502,
      code: 'CONFIG_IA_INVALIDA',
      message:
        'A configuração/modelo de leitura de imagens está indisponível no servidor. Avise a direção para conferir o modelo configurado ou use "Colar texto da tabela".',
      retryable: false,
    };
  }

  if (status === 504 || status === 408 || lower.includes('deadline_exceeded') || lower.includes('timeout') || lower.includes('timed out')) {
    return {
      httpStatus: 504,
      code: 'TEMPO_ESGOTADO_IA',
      message:
        'Tempo esgotado no servidor ao ler a imagem (504). Envie menos fotos por vez, recorte a tabela ou use "Colar texto da tabela".',
      retryable: false,
    };
  }

  if (status === 413 || lower.includes('entity.too.large') || lower.includes('too large')) {
    return {
      httpStatus: 413,
      code: 'IMAGEM_MUITO_GRANDE',
      message: 'Imagem grande demais para o servidor (limite de 25 MB). Reduza ou envie menos fotos.',
      retryable: false,
    };
  }

  return {
    httpStatus: 502,
    code: 'FALHA_TEMPORARIA_IA',
    message:
      'O servidor de leitura de imagens falhou temporariamente. Tente novamente em instantes ou use "Colar texto da tabela".',
    retryable: true,
  };
}

export function buildCapasExtractRequestBody(params: {
  images: Array<{ previewDataUrl: string; mimeType: CapasImageMimeType }>;
  modo: 'ambos' | 'capas' | 'artilharia';
  anoSugerido: number;
  useFallbackModel: boolean;
}) {
  // Sem duplicar a primeira foto em imageBase64: o servidor lê `images`.
  return {
    images: params.images.map((img) => ({
      imageBase64: img.previewDataUrl,
      mimeType: img.mimeType,
    })),
    modo: params.modo,
    anoSugerido: params.anoSugerido,
    useFallbackModel: params.useFallbackModel,
  };
}

export function resolveDataUrlMimeType(
  dataUrl: string,
  fallback: string = 'image/jpeg'
): CapasImageMimeType {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec((dataUrl || '').trim());
  const raw = (match?.[1] || fallback || '').trim().toLowerCase();
  const normalized = raw === 'image/jpg' ? 'image/jpeg' : raw;
  if (normalized === 'image/png' || normalized === 'image/webp' || normalized === 'image/jpeg') {
    return normalized;
  }
  return 'image/jpeg';
}
