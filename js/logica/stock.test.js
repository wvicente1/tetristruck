// Pruebas de js/logica/stock.js. Se corren con: node --test
// Node no tiene localStorage (es del navegador), así que se usa uno falso que guarda en memoria.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { bodega as bodegaInicial } from '../../datos-simulados/bodega.js';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => (guardado.has(clave) ? guardado.get(clave) : null),
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
};

const { descontarPorReceta, devolverPorReceta, leerBodega, agregarStock, agregarVarios } = await import('./stock.js');

// Un completo italiano de prueba y un camión chico.
const completo = {
  id: 'completo-italiano',
  insumos: [
    { insumoId: 'panCompleto', cantidad: 1 },
    { insumoId: 'vienesa', cantidad: 1 },
    { insumoId: 'palta', cantidad: 60 },
  ],
};

function camionDePrueba() {
  return {
    panCompleto: { nombre: 'Pan de completo', unidad: 'unid.', cantidad: 10 },
    vienesa: { nombre: 'Vienesa', unidad: 'unid.', cantidad: 10 },
    palta: { nombre: 'Palta', unidad: 'g', cantidad: 500 },
  };
}

beforeEach(() => guardado.clear());

// ---------- Camión ----------

test('descontarPorReceta descuenta cada insumo según la receta y la cantidad', () => {
  const stock = camionDePrueba();
  descontarPorReceta(completo, 3, stock);
  assert.equal(stock.panCompleto.cantidad, 7);
  assert.equal(stock.vienesa.cantidad, 7);
  assert.equal(stock.palta.cantidad, 320);
});

test('descontarPorReceta no deja insumos bajo 0', () => {
  const stock = camionDePrueba();
  descontarPorReceta(completo, 20, stock);
  assert.equal(stock.panCompleto.cantidad, 0);
  assert.equal(stock.palta.cantidad, 0);
});

test('descontarPorReceta salta un insumo que no está en el camión', () => {
  const stock = camionDePrueba();
  delete stock.palta;
  descontarPorReceta(completo, 1, stock);
  assert.equal(stock.panCompleto.cantidad, 9);
  assert.equal(stock.palta, undefined);
});

test('descontarPorReceta no cambia los otros datos del insumo', () => {
  const stock = camionDePrueba();
  descontarPorReceta(completo, 1, stock);
  assert.deepEqual(stock.vienesa, { nombre: 'Vienesa', unidad: 'unid.', cantidad: 9 });
});

test('devolverPorReceta deshace lo descontado', () => {
  const stock = camionDePrueba();
  descontarPorReceta(completo, 2, stock);
  devolverPorReceta(completo, 2, stock);
  assert.deepEqual(stock, camionDePrueba());
});

test('devolverPorReceta salta un insumo que no está en el camión', () => {
  const stock = camionDePrueba();
  delete stock.vienesa;
  devolverPorReceta(completo, 1, stock);
  assert.equal(stock.panCompleto.cantidad, 11);
  assert.equal(stock.vienesa, undefined);
});

// ---------- Bodega ----------

test('leerBodega parte de la bodega simulada si no hay nada guardado', async () => {
  assert.deepEqual(await leerBodega(), bodegaInicial);
});

test('leerBodega no cambia la bodega simulada original', async () => {
  const bodega = await leerBodega();
  bodega.papas = 1;
  assert.notEqual(bodegaInicial.papas, 1);
});

test('agregarStock suma a lo que había y queda guardado', async () => {
  await agregarStock('papas', 5000);
  await agregarStock('panCompleto', 70);
  const bodega = await leerBodega();
  assert.equal(bodega.papas, bodegaInicial.papas + 5000);
  assert.equal(bodega.panCompleto, 70);
});

test('agregarStock con cantidad negativa resta sin bajar de 0', async () => {
  await agregarStock('panCompleto', 70);
  await agregarStock('panCompleto', -70);
  await agregarStock('vaso', -1000);
  const bodega = await leerBodega();
  assert.equal(bodega.panCompleto, 0);
  assert.equal(bodega.vaso, 0);
});

test('agregarStock devuelve la bodega actualizada', async () => {
  const bodega = await agregarStock('papas', 100);
  assert.equal(bodega.papas, bodegaInicial.papas + 100);
});

test('agregarVarios suma y resta todo de una vez, sin bajar de 0', async () => {
  const devuelta = await agregarVarios([{ insumoId: 'papas', cantidad: 5000 }, { insumoId: 'panCompleto', cantidad: 70 }, { insumoId: 'vaso', cantidad: -100000 }]);
  const bodega = await leerBodega();
  assert.deepEqual(devuelta, bodega);
  assert.equal(bodega.papas, bodegaInicial.papas + 5000);
  assert.equal(bodega.panCompleto, 70);
  assert.equal(bodega.vaso, 0);
});

test('usa la misma clave que la bodega de prueba de Vicente', async () => {
  guardado.set('tetristruck-bodega-prueba', JSON.stringify({ papas: 123 }));
  assert.deepEqual(await leerBodega(), { papas: 123 });
});

test('si el dato guardado está dañado, vuelve a la bodega simulada', async () => {
  guardado.set('tetristruck-bodega-prueba', '{no es json');
  assert.deepEqual(await leerBodega(), bodegaInicial);
});
