// Pruebas de js/pestanas/caja-evento.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agruparPorCategoria, ambienteDelTipo, esParaHoy, estiloDeCategoria, eventosParaCaja, momentoDelDia,
  quedoAbierto, tiempoDelEvento, yaTermino,
} from './caja-evento.js';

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

test('avance y texto del tiempo, también cruzando la medianoche', () => {
  assert.deepEqual(tiempoDelEvento(feria, el31(9, 30)), { avance: 0, texto: 'Empieza en 2 h 30 min' });
  assert.deepEqual(tiempoDelEvento(fiesta, el1(0)), { avance: 0.5, texto: 'Termina en 2 h' });
  assert.deepEqual(tiempoDelEvento(fiesta, el1(3)), { avance: 1, texto: 'Ya es hora de cerrar' });
  assert.equal(tiempoDelEvento(enero, el31(12)).texto, 'Empieza en 10 días');
});

test('la escena sale de la hora y del tipo de evento', () => {
  assert.deepEqual(['12:00', '18:30', '22:00', '03:00'].map(momentoDelDia), ['dia', 'tarde', 'noche', 'noche']);
  assert.deepEqual(['Feria', 'Concierto', 'Evento privado', 'Graduación', 'Oficina', undefined].map(ambienteDelTipo),
    ['feria', 'concierto', 'fiesta', 'fiesta', 'paseo', 'paseo']);
});

test('una categoría inventada tiene emoji y colores fijos', () => {
  assert.equal(estiloDeCategoria('Pizzas').emoji, '🍕');
  assert.equal(estiloDeCategoria('Cafés').emoji, '☕');
  assert.deepEqual(estiloDeCategoria('Cosas raras'), estiloDeCategoria('Cosas raras'));
});

test('un evento quedó abierto si terminó hace más de 6 horas, también si terminó de madrugada', () => {
  assert.equal(quedoAbierto(feria, el31(15)), false, 'durante el evento');
  assert.equal(quedoAbierto(feria, el31(20)), false, 'un rato después');
  assert.equal(quedoAbierto(feria, el1(10)), true, 'al día siguiente');
  assert.equal(quedoAbierto(fiesta, el1(3)), false, 'recién terminado');
  assert.equal(quedoAbierto(fiesta, el1(12)), true, 'el mismo día en que terminó');
  assert.equal(quedoAbierto(enero, el31(12)), false, 'iniciado antes de su fecha');
});
