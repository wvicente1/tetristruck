// Pruebas de js/logica/inicio.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasHasta, textoCuandoFalta, preparacion, pasosDelEvento, cifrasDeInicio, diasDelMes } from './inicio.js';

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

test('pasos del evento: cuál toca y cuánto se avanzó', () => {
  const ver = (evento, revisar) => {
    const { actual, pasos } = pasosDelEvento(evento, revisar);
    return [actual, pasos.map((paso) => paso.avance)];
  };
  const comprado = [compra(true), compra(true)];
  assert.deepEqual(ver({}), ['carga', [0, 0, 0, 0]]);
  assert.deepEqual(ver({ carga: {}, compras: [compra(true), compra(false)] }), ['compras', [1, 0.5, 0, 0]]);
  assert.deepEqual(ver({ carga: {} }), ['compras', [1, 0, 0, 0]]);   // carga antigua, sin lista de compras
  assert.deepEqual(ver({ carga: {}, compras: comprado }), ['camion', [1, 1, 0, 0]]);
  assert.deepEqual(ver({ carga: {}, compras: [] }), ['camion', [1, 1, 0, 0]]);   // nada que comprar
  assert.deepEqual(ver({ carga: {}, compras: comprado }, 'cambio'), ['revisar', [0, 0, 0, 0]]);
  assert.deepEqual(ver({ carga: {}, compras: [compra(false)], cargaConfirmadaEn: 'x' }), ['atender', [1, 1, 1, 0]]);
  assert.deepEqual(ver({ estado: 'en-curso' }), ['en-curso', [1, 1, 1, 0]]);
});

const cerrado = (fecha, totalVendido, ganancia, costoMermas) => ({
  evento: { fecha, horaInicio: '12:00', horaFin: '18:00' }, cierre: { totalVendido, ganancia, costoMermas },
});

test('cifras: el último mes con eventos, comparado con el anterior que tuvo', () => {
  const cifras = cifrasDeInicio([
    cerrado('2026-12-11', 500, 300, 10), cerrado('2026-12-06', 300, 100, 30),
    cerrado('2026-10-03', 400, 200, 10), cerrado('2026-10-01', 600, 300, 10), cerrado('2026-09-01', 9000, 1, 1),
  ]);
  assert.equal(cifras.mes, '2026-12');
  assert.deepEqual([cifras.eventos, cifras.vendido, cifras.ganancia, cifras.margen, cifras.ventaPromedio], [2, 800, 400, 0.5, 400]);
  assert.equal(cifras.mesAnterior, '2026-10');
  assert.ok(Math.abs(cifras.cambioVenta + 0.2) < 1e-9);   // 400 contra 500: 20 % menos
  assert.equal(cifras.merma, 0.02);
  assert.ok(Math.abs(cifras.mermaPromedio - 51 / 10300) < 1e-9);
});

test('cifras: sin eventos, con uno solo y con uno sin ventas', () => {
  assert.equal(cifrasDeInicio([]), null);
  const uno = cifrasDeInicio([cerrado('2026-12-11', 500, -50, 10)]);
  assert.deepEqual([uno.mesAnterior, uno.cambioVenta, uno.mermaPromedio, uno.ganancia], [null, null, null, -50]);
  assert.equal(cifrasDeInicio([cerrado('2026-12-11', 0, 0, 0)]).merma, 0);
});

test('días del mes: parte el lunes y sabe cuántos días tiene', () => {
  assert.deepEqual(diasDelMes('2027-01').slice(0, 6), [null, null, null, null, 1, 2]);   // parte un viernes
  assert.equal(diasDelMes('2027-01').at(-1), 31);
  assert.equal(diasDelMes('2027-02')[0], 1);        // parte un lunes
  assert.equal(diasDelMes('2027-02').length, 28);
  assert.equal(diasDelMes('2028-02').at(-1), 29);   // año bisiesto
  assert.equal(diasDelMes('2027-08')[6], 1);        // parte un domingo
});
