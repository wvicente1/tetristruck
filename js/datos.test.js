// Pruebas de js/datos.js. Se corren con: node --test
// Node no tiene localStorage (es del navegador), así que se usa uno falso que guarda en memoria.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => (guardado.has(clave) ? guardado.get(clave) : null),
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
};

const {
  leerEventos, leerEvento, guardarEvento, eliminarEvento, leerMenu, guardarMenu, leerNegocio, leerBodega, agregarStock,
} = await import('./datos.js');

const feria = {
  tipo: 'Feria', fecha: '2027-01-09', horaInicio: '12:00', horaFin: '20:00',
  lugar: 'Plaza Ñuñoa', asistencia: 'media', estado: 'planificado',
  productos: [{ productoId: 'completo-italiano', precio: 2800 }],
};

beforeEach(() => guardado.clear());

test('sin eventos guardados, la lista está vacía', async () => {
  assert.deepEqual(await leerEventos(), []);
});

test('un evento nuevo recibe un id y se puede leer', async () => {
  const nuevo = await guardarEvento(feria);
  assert.match(nuevo.id, /^evento-/);
  assert.deepEqual(await leerEvento(nuevo.id), nuevo);
  assert.equal((await leerEventos()).length, 1);
});

test('guardar un evento que ya existe lo reemplaza (no lo duplica)', async () => {
  const nuevo = await guardarEvento(feria);
  await guardarEvento({ ...nuevo, lugar: 'Parque Bicentenario' });
  const eventos = await leerEventos();
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].lugar, 'Parque Bicentenario');
});

test('los eventos se leen ordenados por fecha y hora', async () => {
  await guardarEvento({ ...feria, fecha: '2027-02-01' });
  await guardarEvento({ ...feria, fecha: '2027-01-15', horaInicio: '18:00' });
  await guardarEvento({ ...feria, fecha: '2027-01-15', horaInicio: '12:00' });
  const orden = (await leerEventos()).map((e) => `${e.fecha} ${e.horaInicio}`);
  assert.deepEqual(orden, ['2027-01-15 12:00', '2027-01-15 18:00', '2027-02-01 12:00']);
});

test('eliminar un evento lo borra', async () => {
  const uno = await guardarEvento(feria);
  const otro = await guardarEvento({ ...feria, fecha: '2027-01-10' });
  await eliminarEvento(uno.id);
  assert.equal(await leerEvento(uno.id), null);
  assert.deepEqual((await leerEventos()).map((e) => e.id), [otro.id]);
});

test('si lo guardado está dañado, se parte con la lista vacía', async () => {
  guardado.set('tetristruck-eventos', '{esto no es JSON');
  assert.deepEqual(await leerEventos(), []);
});

test('datos.js entrega también el menú, el negocio y la bodega (funciones de Simon)', async () => {
  const menu = await leerMenu();
  assert.ok(menu.productos.length > 0 && menu.insumos.length > 0);
  menu.productos[0].nombre = 'Completo de la casa';
  await guardarMenu(menu);
  assert.equal((await leerMenu()).productos[0].nombre, 'Completo de la casa');
  assert.ok((await leerNegocio()).tiposEvento.length > 0);
  await agregarStock('insumo-nuevo', 5);
  assert.equal((await leerBodega())['insumo-nuevo'], 5);
});
