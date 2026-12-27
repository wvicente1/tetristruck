// Pruebas de js/pestanas/caja-evento.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparPorCategoria, esParaHoy, eventosParaCaja, yaTermino } from './caja-evento.js';

const feria = { id: 'feria', fecha: '2026-12-31', horaInicio: '12:00', horaFin: '18:00', estado: 'planificado' };
const fiesta = { id: 'fiesta', fecha: '2026-12-31', horaInicio: '22:00', horaFin: '02:00', estado: 'planificado' };
const enero = { id: 'enero', fecha: '2027-01-10', horaInicio: '12:00', horaFin: '18:00', estado: 'planificado' };
const ids = (eventos) => eventos.map((e) => e.id);
const el31 = (horas, minutos = 0) => new Date(2026, 11, 31, horas, minutos);
const el1 = (horas) => new Date(2027, 0, 1, horas);

test('propone primero el evento que corresponde ahora', () => {
  assert.deepEqual(ids(eventosParaCaja([enero, fiesta, feria], [], el31(11))), ['feria', 'fiesta', 'enero']);
  assert.deepEqual(ids(eventosParaCaja([enero, fiesta, feria], [], el31(19))), ['fiesta', 'enero', 'feria']);
});

test('un evento que cruza la medianoche se puede abrir a la 01:00, sin aviso de otro día', () => {
  assert.equal(eventosParaCaja([enero, fiesta], [], el1(1))[0].id, 'fiesta');
  assert.equal(esParaHoy(fiesta, el1(1)), true);
  assert.equal(yaTermino(fiesta, el1(1)), false);
});

test('después de su hora de término, el evento de anoche ya no es de hoy', () => {
  assert.equal(yaTermino(fiesta, el1(2)), true);
  assert.equal(esParaHoy(fiesta, el1(10)), false);
});

test('no aparecen los eventos cerrados ni los de días pasados', () => {
  const cerrado = { ...feria, id: 'cerrado', estado: 'cerrado' };
  assert.deepEqual(ids(eventosParaCaja([cerrado, feria, fiesta], ['feria'], el31(11))), ['fiesta']);
  assert.deepEqual(eventosParaCaja([feria], [], new Date(2027, 0, 2, 12)), []);
});

test('un evento de otro día no es para hoy', () => {
  assert.equal(esParaHoy(enero, el31(12)), false);
  assert.equal(esParaHoy(feria, el31(12)), true);
});

test('agrupa solo las categorías que se venden, con las del dueño al final', () => {
  const categorias = { pizza: 'Pizzas', coca: 'Bebidas', raro: undefined, completo: 'Comida' };
  const buscar = (id) => ({ categoria: categorias[id] });
  const lista = (...productos) => productos.map((productoId) => ({ productoId, precio: 1000 }));
  const nombres = (grupos) => grupos.map((g) => g.nombre);
  const orden = ['Comida', 'Papas', 'Bebidas'];
  assert.deepEqual(nombres(agruparPorCategoria(lista('coca'), buscar, orden)), ['Bebidas']);
  assert.deepEqual(nombres(agruparPorCategoria(lista('pizza', 'raro', 'coca', 'completo'), buscar, orden)),
    ['Comida', 'Bebidas', 'Pizzas', 'Otros']);
});
