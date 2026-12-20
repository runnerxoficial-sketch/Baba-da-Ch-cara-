import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCopaFacilText } from '../utils/copaFacilParser';

// Antes do lançamento da Grande Final, o Copa Fácil mostra o marcador
// "1º LUGAR x 2º LUGAR". Importar um resumo assim nunca pode gravar o
// marcador como campeão/vice do torneio.

test('campeão/vice marcador (1º/2º LUGAR) não são importados', () => {
  const parsed = parseCopaFacilText(
    ['Campeão: 1º LUGAR', 'Vice: 2º LUGAR'].join('\n'),
  );
  assert.equal(parsed.torneio?.campeao, undefined);
  assert.equal(parsed.torneio?.vice, undefined);
});

test('campeão/vice reais continuam sendo importados', () => {
  const parsed = parseCopaFacilText(
    ['Campeão: Cruzeiro', 'Vice-campeão: Boca Juniors'].join('\n'),
  );
  assert.equal(parsed.torneio?.campeao, 'Cruzeiro');
  assert.equal(parsed.torneio?.vice, 'Boca Juniors');
});
