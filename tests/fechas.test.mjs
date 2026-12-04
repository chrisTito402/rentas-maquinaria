import test from 'node:test';
import assert from 'node:assert/strict';
import { esPasada, hoyMx } from '../compartido/fechas.js';

test('HU-02b · hoy se calcula en la hora de Hermosillo, incluso en el cambio de día', () => {
  const antesDeMedianoche = new Date('2026-12-04T06:59:59Z');
  const despuesDeMedianoche = new Date('2026-12-04T07:00:00Z');
  assert.equal(hoyMx(antesDeMedianoche), '2026-12-03');
  assert.equal(hoyMx(despuesDeMedianoche), '2026-12-04');
  assert.equal(esPasada('2026-12-02', antesDeMedianoche), true);
  assert.equal(esPasada('2026-12-03', antesDeMedianoche), false);
  assert.equal(esPasada('2026-12-03', despuesDeMedianoche), true);
});
