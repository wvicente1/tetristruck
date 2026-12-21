// Pruebas de js/logica/eventos.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fechaComoTexto, duracionEnHoras, productosDelTipo, revisarEvento, separarPorFecha, totalVendido,
  terminaAlDiaSiguiente, diaSiguiente, fechaDeTermino, textoHorario,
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

test('productos del tipo: los que el dueño anotó para ese tipo de evento', () => {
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

test('la hora de término no puede ser igual a la de inicio', () => {
  const problemas = revisarEvento({ ...eventoBueno, horaInicio: '20:00', horaFin: '20:00' }, HOY);
  assert.deepEqual(problemas, ['La hora de término debe ser distinta de la de inicio.']);
});

// ---------- Eventos que terminan después de la medianoche ----------

const nocturno = { ...eventoBueno, tipo: 'Concierto', fecha: '2027-01-09', horaInicio: '22:00', horaFin: '02:00' };

test('de 22:00 a 02:00: termina al día siguiente y dura 4 horas', () => {
  assert.equal(terminaAlDiaSiguiente(nocturno), true);
  assert.equal(terminaAlDiaSiguiente(eventoBueno), false);
  assert.equal(duracionEnHoras(nocturno), 4);
  assert.equal(duracionEnHoras({ horaInicio: '20:00', horaFin: '00:00' }), 4);
});

test('un evento que termina después de la medianoche se puede crear', () => {
  assert.deepEqual(revisarEvento(nocturno, HOY), []);
});

test('más de 16 horas probablemente es un error de tipeo', () => {
  const problemas = revisarEvento({ ...eventoBueno, horaInicio: '10:00', horaFin: '09:00' }, HOY);
  assert.deepEqual(problemas, ['El evento dura 23 horas: revisa el horario (máximo 16).']);
});

test('día siguiente: también al cambiar de mes y de año', () => {
  assert.equal(diaSiguiente('2027-01-09'), '2027-01-10');
  assert.equal(diaSiguiente('2027-01-31'), '2027-02-01');
  assert.equal(diaSiguiente('2026-12-31'), '2027-01-01');
  assert.equal(fechaDeTermino(nocturno), '2027-01-10');
  assert.equal(fechaDeTermino(eventoBueno), '2027-01-09');
});

test('el horario en pantalla avisa cuando termina al día siguiente', () => {
  assert.equal(textoHorario(eventoBueno), '12:00–20:00');
  assert.equal(textoHorario(nocturno), '22:00–02:00 (termina al día siguiente)');
});

test('un evento de anoche que terminó hoy en la madrugada sigue en próximos hoy', () => {
  const deAnoche = { id: 'x', fecha: '2026-12-20', horaInicio: '22:00', horaFin: '02:00' };
  assert.deepEqual(separarPorFecha([deAnoche], HOY).proximos.map((e) => e.id), ['x']);
  assert.deepEqual(separarPorFecha([deAnoche], '2026-12-22').pasados.map((e) => e.id), ['x']);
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
    { id: 'a', fecha: '2026-12-01', horaInicio: '12:00', horaFin: '20:00' },
    { id: 'b', fecha: '2027-02-01', horaInicio: '12:00', horaFin: '20:00' },
    { id: 'c', fecha: HOY, horaInicio: '18:00', horaFin: '23:00' },
    { id: 'd', fecha: '2026-11-01', horaInicio: '12:00', horaFin: '20:00' },
    { id: 'e', fecha: HOY, horaInicio: '12:00', horaFin: '20:00' },
  ];
  const { proximos, pasados } = separarPorFecha(eventos, HOY);
  assert.deepEqual(proximos.map((e) => e.id), ['e', 'c', 'b']);
  assert.deepEqual(pasados.map((e) => e.id), ['a', 'd']);
});

test('total vendido no cuenta las ventas anuladas', () => {
  const ventas = [{ total: 2800 }, { total: 5900, anulada: true }, { total: 1500 }];
  assert.equal(totalVendido(ventas), 4300);
});
