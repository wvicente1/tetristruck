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


// Lo mínimo de una página para dibujar Ajustes: interesa solo el texto que queda en innerHTML.
const elemento = () => ({
  innerHTML: '', style: {}, hijos: [], setAttribute() {}, addEventListener() {}, append() {}, replaceChildren() {},
  appendChild(hijo) { this.hijos.push(hijo); }, querySelector: () => null, querySelectorAll: () => [],
});
globalThis.document = { createElement: elemento, getElementById: () => null, body: elemento() };

const { usandoCuenta } = await import('./firebase.js');
const ajustes = await import('./pestanas/ajustes.js');
const { menuDeEjemplo } = await import('./pestanas/menu-datos.js');
const { leerMenu, guardarMenu } = await import('./pestanas/menu-datos.js');
const { leerNegocio, existeNegocio } = await import('./pestanas/ajustes-datos.js');
const { leerBodega, agregarStock } = await import('./logica/stock.js');

const SIN_COPIA = { code: 'sin-copia' };
let uid;
let numero = 0;

const marcar = (parte) => guardado.set(`tetristruck-copia-${uid}-${parte}`, JSON.stringify({ noExiste: true }));
async function abrirAjustes() {
  const contenedor = elemento();
  await ajustes.mostrar(contenedor);
  return contenedor.hijos[0].innerHTML;
}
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

test('sin internet con la marca "no existe": se ve lo mismo que con internet', async () => {
  copiar('menu', { productos: [{ id: 'de-la-cuenta', insumos: [] }], insumos: [] });
  marcar('bodega');
  marcar('negocio');
  assert.equal((await leerMenu()).productos[0].id, 'de-la-cuenta');
  assert.equal(await existeNegocio(), false);
  assert.ok((await leerNegocio()).tiposEvento.length > 0);     // el de ejemplo, igual que con internet
  const antes = await leerBodega();
  const [insumo] = Object.keys(antes);                         // uno de la bodega de ejemplo
  assert.equal((await agregarStock(insumo, 5))[insumo], antes[insumo] + 5);
  assert.equal((await leerBodega())[insumo], antes[insumo] + 5);
  marcar('menu');
  assert.deepEqual(await leerMenu(), menuDeEjemplo());
});

test('Ajustes muestra la tarjeta de la cuenta aunque fallen los datos', async () => {
  const pantalla = await abrirAjustes();
  assert.match(pantalla, /Sin internet y sin copia en este celular/);
  assert.match(pantalla, /Cuenta del dueño/);
});

test('Ajustes sin internet: con todo leído abre el asistente con la tarjeta; si falta saber algo, no', async () => {
  for (const parte of ['menu', 'bodega', 'negocio']) marcar(parte);
  copiar('eventos', { rutas: [] });                              // la cuenta no tiene eventos
  const sinSaber = await abrirAjustes();                        // no se sabe si hay contabilidad en la cuenta
  assert.doesNotMatch(sinSaber, /Paso 1 de 5/);
  assert.match(sinSaber, /Cuenta del dueño/);
  marcar('contabilidad');
  guardado.delete('tetristruck-menu');                          // nada que ofrecer subir
  const asistente = await abrirAjustes();
  assert.match(asistente, /Paso 1 de 5/);
  assert.match(asistente, /Cuenta del dueño/);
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
