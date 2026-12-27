// Pruebas de js/pestanas/menu-datos.js. Se corren con: node --test
// Node no tiene localStorage (es del navegador), así que se usa uno falso que guarda en memoria.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { productos as productosCatalogo, insumos as insumosCatalogo } from '../../datos-simulados/catalogo.js';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => (guardado.has(clave) ? guardado.get(clave) : null),
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
};

const { leerMenu, guardarMenu, menuDeEjemplo } = await import('./menu-datos.js');

beforeEach(() => guardado.clear());

test('sin nada guardado, leerMenu parte del catálogo de ejemplo con minutos de preparación', async () => {
  const menu = await leerMenu();
  assert.equal(menu.productos.length, productosCatalogo.length);
  assert.equal(menu.insumos.length, insumosCatalogo.length);
  for (const producto of menu.productos) assert.equal(typeof producto.minutosPreparacion, 'number');
  assert.equal(menu.productos.find((p) => p.id === 'completo-italiano').minutosPreparacion, 8);
});

test('el menú de ejemplo es una copia: cambiarlo no toca catalogo.js', async () => {
  const menu = menuDeEjemplo();
  menu.productos[0].precioBase = 1;
  menu.productos[0].insumos[0].cantidad = 999;
  menu.insumos[0].costo = 1;
  assert.notEqual(productosCatalogo[0].precioBase, 1);
  assert.notEqual(productosCatalogo[0].insumos[0].cantidad, 999);
  assert.notEqual(insumosCatalogo[0].costo, 1);
  assert.equal(productosCatalogo[0].minutosPreparacion, undefined);
});

test('guardarMenu guarda con la clave tetristruck-menu y leerMenu lo devuelve', async () => {
  const menu = {
    productos: [{ id: 'x', categoria: 'Prueba', nombre: 'X', precioBase: 1000, popularidad: 'normal', minutosPreparacion: 2, insumos: [{ insumoId: 'y', cantidad: 1 }] }],
    insumos: [{ id: 'y', nombre: 'Y', unidad: 'unid.', costo: 10 }],
  };
  await guardarMenu(menu);
  assert.ok(guardado.has('tetristruck-menu'));
  assert.deepEqual(await leerMenu(), menu);
});

test('guardarMenu guarda solo productos e insumos', async () => {
  await guardarMenu({ productos: [], insumos: [], otraCosa: 1 });
  assert.deepEqual(JSON.parse(guardado.get('tetristruck-menu')), { productos: [], insumos: [] });
});

test('si el dato guardado está dañado o incompleto, vuelve al menú de ejemplo', async () => {
  guardado.set('tetristruck-menu', '{no es json');
  assert.deepEqual(await leerMenu(), menuDeEjemplo());
  guardado.set('tetristruck-menu', JSON.stringify({ productos: [] }));
  assert.deepEqual(await leerMenu(), menuDeEjemplo());
});
