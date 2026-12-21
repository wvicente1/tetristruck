// Pruebas de js/pestanas/bodega-prueba.js. Se corren con: node --test
// Node no tiene localStorage (es del navegador), así que se usa uno falso que guarda en memoria.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { bodega as bodegaInicial } from '../../datos-simulados/bodega.js';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => (guardado.has(clave) ? guardado.get(clave) : null),
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
};

const { leerBodega, agregarStock } = await import('./bodega-prueba.js');

beforeEach(() => guardado.clear());

test('sin cambios, la bodega es la simulada', async () => {
  assert.deepEqual(await leerBodega(), bodegaInicial);
});

test('agregarStock suma a lo que había y queda guardado', async () => {
  await agregarStock('papas', 5000);
  await agregarStock('panCompleto', 70);
  const bodega = await leerBodega();
  assert.equal(bodega.papas, bodegaInicial.papas + 5000);
  assert.equal(bodega.panCompleto, 70);
});

test('una cantidad negativa resta, sin bajar de 0', async () => {
  await agregarStock('panCompleto', 70);
  await agregarStock('panCompleto', -70);
  await agregarStock('vaso', -1000);
  const bodega = await leerBodega();
  assert.equal(bodega.panCompleto, 0);
  assert.equal(bodega.vaso, 0);
});

test('la bodega simulada no se modifica', async () => {
  await agregarStock('papas', 5000);
  assert.equal(bodegaInicial.papas, 2000);
});

test('un dato dañado vuelve a la bodega simulada', async () => {
  guardado.set('tetristruck-bodega-prueba', '{no es json');
  assert.deepEqual(await leerBodega(), bodegaInicial);
});
