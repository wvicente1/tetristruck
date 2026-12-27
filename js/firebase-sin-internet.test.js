// Pruebas sin internet, con la sesión del dueño ya iniciada en este dispositivo y Firebase sin cargar.
// Usan las funciones de verdad (leerMenu, agregarStock…). Se corren con: node --test
// Van en su propio archivo porque aquí se simula un navegador (window) antes de cargar firebase.js.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => guardado.get(clave) ?? null,
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
  removeItem: (clave) => guardado.delete(clave),
};
globalThis.window = { addEventListener: () => {} };
globalThis.setInterval = () => 0;                                    // sin reintentos durante la prueba
globalThis.fetch = () => Promise.reject(new TypeError('sin internet'));

const { usandoCuenta } = await import('./firebase.js');
const { leerMenu, guardarMenu } = await import('./pestanas/menu-datos.js');
const { leerNegocio, existeNegocio } = await import('./pestanas/ajustes-datos.js');
const { leerBodega, agregarStock } = await import('./logica/stock.js');

const SIN_COPIA = { code: 'sin-copia' };
let uid;
let numero = 0;

const copiar = (parte, contenido) => guardado.set(`tetristruck-copia-${uid}-${parte}`, JSON.stringify({ contenido, cambios: [] }));

// Cada prueba usa otra cuenta, para partir sin nada en memoria.
beforeEach(() => {
  guardado.clear();
  uid = `dueno${numero += 1}`;
  guardado.set('tetristruck-cuenta', uid);
  guardado.set('tetristruck-menu', JSON.stringify({ productos: [{ id: 'del-navegador' }], insumos: [] }));
});

test('sin internet con copia: todo se lee de la copia de la cuenta', async () => {
  copiar('menu', { productos: [{ id: 'de-la-cuenta', insumos: [] }], insumos: [] });
  copiar('bodega', { pan: 10 });
  copiar('negocio', { nombre: 'Carrito de prueba', tiposEvento: [] });
  assert.equal((await leerMenu()).productos[0].id, 'de-la-cuenta');
  assert.deepEqual(await leerBodega(), { pan: 10 });
  assert.equal((await leerNegocio()).nombre, 'Carrito de prueba');
  assert.equal(await existeNegocio(), true);
  assert.equal(usandoCuenta(), true);
});

test('sin internet con copia: lo que se guarda queda pendiente y se sigue viendo', async () => {
  copiar('bodega', { pan: 10 });
  assert.equal((await agregarStock('pan', -3)).pan, 7);
  assert.equal((await agregarStock('pan', 1)).pan, 8);
  assert.equal((await leerBodega()).pan, 8);
  assert.equal(JSON.parse(guardado.get(`tetristruck-pendientes-${uid}`)).length, 2);
  assert.equal(guardado.has('tetristruck-bodega-prueba'), false);   // no va a los datos sin cuenta
});

test('sin internet y sin copia: error claro, y nunca el menú de ejemplo ni el del navegador', async () => {
  for (const leer of [leerMenu, leerBodega, leerNegocio, existeNegocio, () => agregarStock('pan', 1)]) {
    await assert.rejects(leer(), SIN_COPIA);
  }
  await assert.rejects(guardarMenu({ productos: [], insumos: [] }));
  assert.equal(guardado.has(`tetristruck-pendientes-${uid}`), false);
});

test('la copia es de cada cuenta: no se usa la de otra', async () => {
  copiar('menu', { productos: [{ id: 'de-otra-cuenta' }], insumos: [] });
  guardado.set('tetristruck-cuenta', `${uid}-b`);
  await assert.rejects(leerMenu(), SIN_COPIA);
});

test('una copia dañada cuenta como si no hubiera', async () => {
  guardado.set(`tetristruck-copia-${uid}-menu`, '{"contenido":');
  await assert.rejects(leerMenu(), SIN_COPIA);
});
