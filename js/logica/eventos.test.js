// Pruebas de js/logica/eventos.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fechaComoTexto, duracionEnHoras, productosDelTipo, revisarEvento, separarPorFecha, totalVendido,
} from './eventos.js';
import { negocio } from '../../datos-simulados/negocio.js';

const HOY = '2026-12-21';
const eventoBueno = {
  tipo: 'Feria', fecha: '2027-01-09', horaInicio: '12:00', horaFin: '20:00',
  lugar: 'Plaza Ñuñoa', asistencia: 'media',
  productos: [{ productoId: 'completo-italiano', precio: 2800 }],
};

test('fechaComoTexto usa año-mes-día con dos dígitos', () => {
  assert.equal(fechaComoTexto(new Date(2027, 0, 9)), '2027-01-09');
});

test('duración: de 12:00 a 20:00 son 8 horas; de 19:00 a 23:30, 4,5', () => {
  assert.equal(duracionEnHoras(eventoBueno), 8);
  assert.equal(duracionEnHoras({ horaInicio: '19:00', horaFin: '23:30' }), 4.5);
});

test('productos del tipo: los que tienen rango en el negocio', () => {
  const deFeria = productosDelTipo('Feria', negocio);
  assert.ok(deFeria.includes('completo-italiano'));
  assert.ok(!deFeria.includes('cafe'));
  assert.deepEqual(productosDelTipo('No existe', negocio), []);
});

test('un evento completo no tiene problemas', () => {
  assert.deepEqual(revisarEvento(eventoBueno, HOY), []);
});

test('un evento de hoy sí se puede crear', () => {
  assert.deepEqual(revisarEvento({ ...eventoBueno, fecha: HOY }, HOY), []);
});

test('avisa cada dato que falta', () => {
  const problemas = revisarEvento({ productos: [] }, HOY);
  assert.equal(problemas.length, 6);
});

test('no deja crear eventos en una fecha que ya pasó', () => {
  assert.deepEqual(revisarEvento({ ...eventoBueno, fecha: '2026-12-20' }, HOY), ['La fecha ya pasó.']);
});

test('la hora de término debe ser después de la de inicio', () => {
  const problemas = revisarEvento({ ...eventoBueno, horaInicio: '20:00', horaFin: '20:00' }, HOY);
  assert.deepEqual(problemas, ['La hora de término debe ser después de la de inicio.']);
});

test('un lugar con solo espacios cuenta como vacío', () => {
  assert.deepEqual(revisarEvento({ ...eventoBueno, lugar: '   ' }, HOY), ['Escribe el lugar.']);
});

test('los precios deben ser enteros y mayores que 0', () => {
  for (const precio of [0, -100, 2800.5, NaN]) {
    const problemas = revisarEvento({ ...eventoBueno, productos: [{ productoId: 'x', precio }] }, HOY);
    assert.equal(problemas.length, 1, `precio ${precio} debería dar 1 problema`);
  }
});

test('separa próximos (cercano primero) y pasados (reciente primero)', () => {
  const eventos = [
    { id: 'a', fecha: '2026-12-01', horaInicio: '12:00' },
    { id: 'b', fecha: '2027-02-01', horaInicio: '12:00' },
    { id: 'c', fecha: HOY, horaInicio: '18:00' },
    { id: 'd', fecha: '2026-11-01', horaInicio: '12:00' },
    { id: 'e', fecha: HOY, horaInicio: '12:00' },
  ];
  const { proximos, pasados } = separarPorFecha(eventos, HOY);
  assert.deepEqual(proximos.map((e) => e.id), ['e', 'c', 'b']);
  assert.deepEqual(pasados.map((e) => e.id), ['a', 'd']);
});

test('total vendido no cuenta las ventas anuladas', () => {
  const ventas = [{ total: 2800 }, { total: 5900, anulada: true }, { total: 1500 }];
  assert.equal(totalVendido(ventas), 4300);
});
