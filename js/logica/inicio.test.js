// Pruebas de js/logica/inicio.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasHasta, textoCuandoFalta, preparacion } from './inicio.js';

test('días hasta el evento, también cruzando meses y años', () => {
  assert.equal(diasHasta('2026-12-21', '2026-12-21'), 0);
  assert.equal(diasHasta('2026-12-22', '2026-12-21'), 1);
  assert.equal(diasHasta('2027-01-09', '2026-12-21'), 19);
  assert.equal(diasHasta('2026-12-20', '2026-12-21'), -1);
  assert.equal(diasHasta('2027-03-01', '2027-02-28'), 1);
});

test('cuánto falta, en palabras', () => {
  assert.equal(textoCuandoFalta(0), 'Hoy');
  assert.equal(textoCuandoFalta(1), 'Mañana');
  assert.equal(textoCuandoFalta(19), 'En 19 días');
  assert.equal(textoCuandoFalta(-1), 'Empezó ayer');
});

const compra = (comprado) => ({ costoEstimado: 1000, comprado, precio: comprado ? 900 : null });

test('preparación: sin carga elegida', () => {
  assert.deepEqual(preparacion({}), { carga: false, compras: null, listo: false, cargado: false });
});

test('preparación: con carga y compras a medias', () => {
  const evento = { carga: {}, compras: [compra(true), compra(false), compra(false)] };
  assert.deepEqual(preparacion(evento), {
    carga: true, compras: { total: 3, comprados: 1, estimadoPendiente: 2000 }, listo: false, cargado: false,
  });
});

test('preparación: todo comprado (o nada que comprar) = listo', () => {
  assert.equal(preparacion({ carga: {}, compras: [compra(true)] }).listo, true);
  assert.equal(preparacion({ carga: {}, compras: [] }).listo, true);
});

test('preparación: carga guardada antes de que existiera la lista de compras', () => {
  assert.deepEqual(preparacion({ carga: {} }), { carga: true, compras: null, listo: false, cargado: false });
});

test('preparación: carga confirmada en Inventario = camión cargado', () => {
  assert.equal(preparacion({ carga: {}, compras: [compra(true)], cargaConfirmadaEn: '2027-01-09T12:00:00Z' }).cargado, true);
  assert.equal(preparacion({ carga: {}, compras: [compra(true)] }).cargado, false);
});

test('preparación: si hay que revisar la carga, no está listo aunque todo esté comprado', () => {
  assert.equal(preparacion({ carga: {}, compras: [compra(true)] }, 'no-alcanza').listo, false);
});
