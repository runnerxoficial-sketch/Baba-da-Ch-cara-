import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyCapasExtractError } from '../utils/capasArtilharia';
import {
  buildCapasExtractRequestBody,
  CapasJsonParseError,
  classifyGeminiCapasError,
  isTransientGeminiError,
  parseGeminiJsonObject,
  resolveDataUrlMimeType,
} from '../utils/capasExtractShared';

function geminiError(status: number, message: string): Error {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

test('parse tolerante remove cerca markdown e texto ao redor do JSON', () => {
  const parsed = parseGeminiJsonObject(
    'Segue o resultado:\n```json\n{"ano":2026,"jogadoresLinha":[{"nome":"Yuri {capitao}","capas":3}]}\n```\nObrigado!'
  );
  assert.equal(parsed.ano, 2026);
  assert.equal((parsed.jogadoresLinha as Array<{ nome: string }>)[0].nome, 'Yuri {capitao}');
});

test('erro de parse vira 422 com mensagem clara, nao 500', () => {
  assert.throws(
    () => parseGeminiJsonObject('nao consegui ler a tabela'),
    (err: unknown) => err instanceof CapasJsonParseError && err.status === 422
  );
  const classified = classifyGeminiCapasError(new CapasJsonParseError());
  assert.equal(classified.httpStatus, 422);
  assert.equal(classified.code, 'JSON_INVALIDO');
  assert.equal(classified.retryable, false);
});

test('fallback de modelo so em erro transitorio, nunca em configuracao', () => {
  assert.equal(isTransientGeminiError(geminiError(429, 'RESOURCE_EXHAUSTED')), true);
  assert.equal(isTransientGeminiError(geminiError(503, 'UNAVAILABLE')), true);
  assert.equal(isTransientGeminiError(geminiError(504, 'DEADLINE_EXCEEDED')), true);
  assert.equal(isTransientGeminiError(geminiError(400, 'INVALID_ARGUMENT schema')), false);
  assert.equal(isTransientGeminiError(geminiError(401, 'API_KEY_INVALID')), false);
  assert.equal(isTransientGeminiError(geminiError(403, 'PERMISSION_DENIED')), false);
  assert.equal(isTransientGeminiError(geminiError(404, 'model not found')), false);
});

test('classificacao servidor: chave, cota, timeout e modelo indisponivel', () => {
  assert.deepEqual(
    (({ httpStatus, code, retryable }) => ({ httpStatus, code, retryable }))(
      classifyGeminiCapasError(geminiError(403, 'PERMISSION_DENIED api key'))
    ),
    { httpStatus: 401, code: 'CHAVE_IA_INVALIDA', retryable: false }
  );
  assert.equal(classifyGeminiCapasError(geminiError(429, 'quota')).code, 'COTA_IA_EXCEDIDA');
  const timeout = classifyGeminiCapasError(geminiError(504, 'DEADLINE_EXCEEDED'));
  assert.equal(timeout.httpStatus, 504);
  assert.equal(timeout.retryable, false);
  const config = classifyGeminiCapasError(geminiError(404, 'model not found'));
  assert.equal(config.code, 'CONFIG_IA_INVALIDA');
  assert.equal(config.retryable, false);
  assert.match(config.message, /configuração\/modelo/i);
  assert.equal(classifyGeminiCapasError(geminiError(400, 'INVALID_ARGUMENT')).code, 'CONFIG_IA_INVALIDA');
});

test('classificacao cliente: HTML 200/404 e rota ausente; HTML 502/504 e temporario', () => {
  const html = '<!doctype html><html><body>erro</body></html>';
  assert.equal(
    classifyCapasExtractError({ httpStatus: 200, contentType: 'text/html', rawBody: html }).category,
    'route_missing'
  );
  assert.equal(classifyCapasExtractError({ httpStatus: 404, rawBody: html }).category, 'route_missing');

  const err502 = classifyCapasExtractError({ httpStatus: 502, contentType: 'text/html', rawBody: html });
  assert.equal(err502.category, 'server');
  assert.equal(err502.retryable, true);

  const err504 = classifyCapasExtractError({ httpStatus: 504, contentType: 'text/html', rawBody: html });
  assert.equal(err504.category, 'timeout');
  assert.equal(err504.retryable, false);

  const config = classifyCapasExtractError({
    httpStatus: 502,
    serverCode: 'CONFIG_IA_INVALIDA',
    serverMessage: 'Modelo indisponivel.',
  });
  assert.equal(config.category, 'config');
  assert.equal(config.retryable, false);

  assert.equal(classifyCapasExtractError({ httpStatus: 401 }).category, 'api_key');
  assert.equal(classifyCapasExtractError({ httpStatus: 429 }).category, 'quota');
  assert.equal(classifyCapasExtractError({ httpStatus: 422 }).category, 'unrecognized');
});

test('payload nao duplica a primeira foto e mime real e preservado sem canvas', () => {
  const body = buildCapasExtractRequestBody({
    images: [
      { previewDataUrl: 'data:image/png;base64,AAA', mimeType: 'image/png' },
      { previewDataUrl: 'data:image/webp;base64,BBB', mimeType: 'image/webp' },
    ],
    modo: 'artilharia',
    anoSugerido: 2026,
    useFallbackModel: false,
  });
  assert.equal('imageBase64' in body, false);
  assert.equal(body.images.length, 2);
  assert.equal(body.images[0].mimeType, 'image/png');
  assert.equal(resolveDataUrlMimeType('data:image/png;base64,AAA'), 'image/png');
  assert.equal(resolveDataUrlMimeType('data:image/jpg;base64,AAA'), 'image/jpeg');
  assert.equal(resolveDataUrlMimeType('', 'image/webp'), 'image/webp');
});
