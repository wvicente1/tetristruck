// Pruebas de js/pestanas/calendario-ayudantes.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limpiarEntero, leerNumero } from './calendario-ayudantes.js';

test('limpiarEntero: quita signos, letras y ceros al inicio', () => {
  assert.equal(limpiarEntero('-5'), '5');
  assert.equal(limpiarEntero('000222'), '222');
  assert.equal(limpiarEntero('2.800'), '2800');
  assert.equal(limpiarEntero('12abc'), '12');
  assert.equal(limpiarEntero('00'), '0');
  assert.equal(limpiarEntero('0'), '0');
  assert.equal(limpiarEntero(''), '');
});

test('leerNumero: lee montos con punto de miles', () => {
  assert.equal(leerNumero('9.800'), 9800);
  assert.ok(Number.isNaN(leerNumero('')));
});
