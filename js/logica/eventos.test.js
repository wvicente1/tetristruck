// Pruebas de js/logica/eventos.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fechaComoTexto, duracionEnHoras, productosDelTipo, revisarEvento, separarPorFecha, totalVendido,
  terminaAlDiaSiguiente, diaSiguiente, fechaDeTermino, textoHorario, conCambiosDelFormulario, motivoParaNoEliminar,
  separarPorMenu, nombresDeTipos, motivoParaNoEditar, eventosSinCerrar,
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

test('editar un evento conserva lo que guardaron otras pantallas', () => {
  const guardado = { ...eventoBueno, id: 'e1', estado: 'planificado', carga: { elegida: [] }, stockInicial: { palta: 500 }, cargaConfirmadaEn: '2027-01-09T12:00:00Z' };
  // El formulario se abrió antes de confirmar la carga: no trae stockInicial.
  const editado = { ...eventoBueno, id: 'e1', lugar: 'Parque Bustamante' };
  const resultado = conCambiosDelFormulario(guardado, editado);
  assert.equal(resultado.lugar, 'Parque Bustamante');
  assert.deepEqual(resultado.stockInicial, { palta: 500 });
  assert.equal(resultado.cargaConfirmadaEn, guardado.cargaConfirmadaEn);
  assert.equal(guardado.lugar, 'Plaza Ñuñoa');  // no cambia el original
});

test('no se elimina un evento con el camión cargado ni uno cerrado', () => {
  assert.equal(motivoParaNoEliminar(eventoBueno), '');
  assert.match(motivoParaNoEliminar({ ...eventoBueno, cargaConfirmadaEn: '2027-01-09T12:00:00Z' }), /deshaz la carga/);
  assert.match(motivoParaNoEliminar({ ...eventoBueno, cargaConfirmadaEn: 'x', cierre: {} }), /ya se cerró/);
});

test('no se elimina un evento que se está atendiendo (sus ventas están dentro del evento)', () => {
  assert.match(motivoParaNoEliminar({ ...eventoBueno, estado: 'en-curso', ventas: [{}] }), /se pierden sus ventas/);
  assert.equal(motivoParaNoEliminar({ ...eventoBueno, estado: 'planificado' }), '');
});

test('un evento cerrado en Caja es pasado, aunque sea de hoy', () => {
  const deHoy = { ...eventoBueno, fecha: HOY };
  const { proximos, pasados } = separarPorFecha([
    { ...deHoy, id: 'cerrado', estado: 'cerrado' }, { ...deHoy, id: 'abierto', estado: 'en-curso' },
  ], HOY);
  assert.deepEqual(proximos.map((e) => e.id), ['abierto']);
  assert.deepEqual(pasados.map((e) => e.id), ['cerrado']);
});

test('productos del evento que el dueño ya borró del Menú', () => {
  const delEvento = [{ productoId: 'completo-italiano', precio: 2800 }, { productoId: 'churros', precio: 900 }];
  const { vigentes, borrados } = separarPorMenu(delEvento, [{ id: 'completo-italiano' }, { id: 'cafe' }]);
  assert.deepEqual(vigentes, [delEvento[0]]);
  assert.deepEqual(borrados, [delEvento[1]]);
});

test('tipos de evento: los de Ajustes más los que usan los eventos, sin repetir', () => {
  const ajustes = { tiposEvento: [{ nombre: 'Feria costumbrista' }, { nombre: 'Concierto' }] };
  const eventos = [{ tipo: 'Feria' }, { tipo: 'Concierto' }, { tipo: 'Feria' }, { tipo: '' }];
  assert.deepEqual(nombresDeTipos(ajustes, eventos), ['Feria costumbrista', 'Concierto', 'Feria']);
  assert.deepEqual(nombresDeTipos(ajustes), ['Feria costumbrista', 'Concierto']);
});

test('no se edita un evento que se está atendiendo ni uno cerrado', () => {
  assert.equal(motivoParaNoEditar({ ...eventoBueno, estado: 'planificado' }), '');
  assert.match(motivoParaNoEditar({ ...eventoBueno, estado: 'en-curso' }), /atendiendo en Caja/);
  assert.match(motivoParaNoEditar({ ...eventoBueno, estado: 'cerrado' }), /ya se cerró/);
});

test('eventos que quedaron abiertos: los de otro día, no el de hoy ni el de anoche que sigue', () => {
  const eventos = [
    { ...eventoBueno, id: 'ayer', fecha: '2026-12-20', estado: 'en-curso' },
    { ...eventoBueno, id: 'hoy', fecha: HOY, estado: 'en-curso' },
    { ...eventoBueno, id: 'anoche', fecha: '2026-12-20', horaInicio: '22:00', horaFin: '02:00', estado: 'en-curso' },
    { ...eventoBueno, id: 'nunca-abierto', fecha: '2026-12-19', estado: 'planificado' },
  ];
  assert.deepEqual(eventosSinCerrar(eventos, HOY).map((e) => e.id), ['ayer']);
});
