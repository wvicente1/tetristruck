// Pruebas de js/pestanas/contabilidad-datos.js. Se corren con: node --test
// Node no tiene localStorage (es del navegador), así que se usa uno falso que guarda en memoria.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => (guardado.has(clave) ? guardado.get(clave) : null),
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
};

const { leerContabilidad, guardarContabilidad, contabilidadVacia, crearId, textoRespaldo } = await import('./contabilidad-datos.js');

beforeEach(() => guardado.clear());

test('sin nada guardado parte vacío y con los datos de ejemplo apagados', async () => {
  assert.deepEqual(await leerContabilidad(), contabilidadVacia());
  assert.equal((await leerContabilidad()).mostrarEjemplo, false);
});

test('guarda y vuelve a leer lo mismo, recordando si se muestran los datos de ejemplo', async () => {
  const datos = {
    gastos: [{ id: 'g1', monto: 5000, fecha: '2026-12-01', categoria: 'Gas', eventoId: null }],
    compras: [{ id: 'c1', insumoId: 'palta', cantidad: 1000, pagado: 6000, fecha: '2026-12-02' }],
    ventas: [],
    estados: { e1: 'cerrado' },
    mostrarEjemplo: true,
  };
  await guardarContabilidad(datos);
  assert.deepEqual(await leerContabilidad(), datos);
});

test('si el dato guardado está dañado o incompleto, parte vacío', async () => {
  guardado.set('tetristruck-contabilidad', '{no es json');
  assert.deepEqual(await leerContabilidad(), contabilidadVacia());
  guardado.set('tetristruck-contabilidad', JSON.stringify({ gastos: [] }));
  assert.deepEqual(await leerContabilidad(), contabilidadVacia());
});

test('crearId no repite y el respaldo es JSON con los datos', () => {
  assert.notEqual(crearId('gasto'), crearId('gasto'));
  const respaldo = JSON.parse(textoRespaldo(contabilidadVacia(), new Date('2026-12-24T12:00:00Z')));
  assert.equal(respaldo.fecha, '2026-12-24T12:00:00.000Z');
  assert.deepEqual(respaldo.datos, contabilidadVacia());
});
