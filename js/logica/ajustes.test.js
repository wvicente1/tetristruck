// Pruebas de js/logica/ajustes.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  revisarDatosNegocio, revisarTipo, juntarEventos, eventosQueCuentan, eventosDelTipo, motivoParaNoEliminar, eventosQueSeSeparan,
  revisarContrasenaNueva, crearContrasena, revisarContrasena,
} from './ajustes.js';
import { negocio } from '../../datos-simulados/negocio.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';

const tipoBueno = { nombre: 'Matrimonio', ventasMin: 100000, ventasMax: 300000, productos: [], rangos: {} };
const eventos = [{ tipo: 'Feria' }, { tipo: 'Feria' }, { tipo: 'Concierto' }];

test('el negocio simulado y sus tipos pasan todas las revisiones', () => {
  assert.deepEqual(revisarDatosNegocio(negocio), []);
  for (const tipo of negocio.tiposEvento) {
    assert.deepEqual(revisarTipo(tipo, negocio.tiposEvento.filter((t) => t !== tipo)), []);
  }
});

test('negocio: nombre y comuna son obligatorios', () => {
  assert.equal(revisarDatosNegocio({ nombre: '  ', comuna: '' }).length, 2);
});

test('horario: opcional, puede cruzar la medianoche, y no puede quedar a medias', () => {
  const conHorario = (inicio, fin) => revisarDatosNegocio({ nombre: 'A', comuna: 'B', horario: { inicio, fin } }).length;
  assert.equal(conHorario('12:00', '20:00'), 0);
  assert.equal(conHorario('22:00', '02:00'), 0);
  assert.equal(conHorario('12:00', ''), 1);
  assert.equal(conHorario('12:00', '12:00'), 1);
  assert.equal(conHorario('10:00', '09:00'), 1);   // serían 23 horas
});

test('tipo: ni nombre vacío ni repetido (sin importar mayúsculas ni espacios)', () => {
  assert.deepEqual(revisarTipo(tipoBueno, negocio.tiposEvento), []);
  assert.equal(revisarTipo({ ...tipoBueno, nombre: '   ' }, []).length, 1);
  assert.equal(revisarTipo({ ...tipoBueno, nombre: ' feria ' }, negocio.tiposEvento).length, 1);
  assert.equal(revisarTipo({ ...tipoBueno, nombre: 'evento  PRIVADO' }, negocio.tiposEvento).length, 1);
});

test('tipo: el mínimo no puede ser mayor que el máximo, y los dos son obligatorios', () => {
  assert.deepEqual(revisarTipo({ ...tipoBueno, ventasMin: 300000 }, []), []);   // iguales: se permite
  assert.match(revisarTipo({ ...tipoBueno, ventasMin: 300001 }, [])[0], /mínimas no pueden ser mayores/);
  assert.equal(revisarTipo({ ...tipoBueno, ventasMin: NaN, ventasMax: NaN }, []).length, 2);
  assert.equal(revisarTipo({ ...tipoBueno, ventasMin: 0, ventasMax: 0 }, []).length, 1);
});

test('rangos: completos y con el mínimo bajo el máximo, usando el nombre del producto', () => {
  const conRango = (rango) => revisarTipo({ ...tipoBueno, rangos: { cafe: rango } }, [], () => 'Café');
  assert.deepEqual(conRango({ min: 10, max: 30 }), []);
  assert.match(conRango({ min: 10, max: NaN })[0], /^Café: completa/);
  assert.match(conRango({ min: 31, max: 30 })[0], /^Café: el mínimo/);
});

test('los eventos simulados cuentan: ningún tipo de ejemplo se puede eliminar', () => {
  const todos = juntarEventos([{ tipo: 'Feria' }], eventosPasados);
  const simuladas = eventosPasados.filter(({ evento }) => evento.tipo === 'Feria').length;
  assert.ok(simuladas > 0);
  assert.equal(eventosDelTipo('Feria', todos), simuladas + 1);
  for (const { nombre } of negocio.tiposEvento) {
    assert.match(motivoParaNoEliminar(nombre, negocio.tiposEvento, todos), /evento/);
  }
});

test('con sesión solo cuentan los eventos del Calendario, al eliminar y al cambiar el nombre', () => {
  const { tiposEvento } = negocio;
  const vacio = eventosQueCuentan([], eventosPasados, true);
  assert.equal(motivoParaNoEliminar('Feria', tiposEvento, vacio), null);
  assert.equal(eventosQueSeSeparan('Feria', 'Feria nueva', vacio), 0);

  const conUno = eventosQueCuentan([{ tipo: 'Feria' }], eventosPasados, true);
  assert.match(motivoParaNoEliminar('Feria', tiposEvento, conUno), /lo usa 1 evento\./);
  assert.equal(eventosQueSeSeparan('Feria', 'Feria nueva', conUno), 1);

  const sinSesion = eventosQueCuentan([], eventosPasados, false);
  assert.match(motivoParaNoEliminar('Feria', tiposEvento, sinSesion), /lo usan 6 eventos/);
  assert.equal(eventosQueSeSeparan('Feria', 'Feria nueva', sinSesion), 6);
});

test('no se elimina un tipo que usan eventos, ni el último que queda', () => {
  assert.equal(eventosDelTipo('Feria', eventos), 2);
  assert.match(motivoParaNoEliminar('Feria', negocio.tiposEvento, eventos), /lo usan 2 eventos/);
  assert.match(motivoParaNoEliminar('Concierto', negocio.tiposEvento, eventos), /lo usa 1 evento\./);
  assert.equal(motivoParaNoEliminar('Matrimonio', [...negocio.tiposEvento, tipoBueno], eventos), null);
  assert.match(motivoParaNoEliminar('Matrimonio', [tipoBueno], eventos), /al menos un tipo/);
});

test('cambiar el nombre avisa cuántos eventos quedan con el antiguo', () => {
  assert.equal(eventosQueSeSeparan('Feria', 'Feria costumbrista', eventos), 2);
  assert.equal(eventosQueSeSeparan('Feria', 'feria', eventos), 2);     // otro nombre para los eventos
  assert.equal(eventosQueSeSeparan('Feria', ' Feria ', eventos), 0);   // solo espacios: no cambió
  assert.equal(eventosQueSeSeparan(null, 'Nuevo', eventos), 0);
});

test('contraseña nueva: mínimo 4 caracteres y escrita igual dos veces', () => {
  assert.equal(revisarContrasenaNueva('abc', 'abc').length, 1);
  assert.equal(revisarContrasenaNueva('abcd', 'abce').length, 1);
  assert.deepEqual(revisarContrasenaNueva('abcd', 'abcd'), []);
});

test('contraseña: se guarda solo sal y hash, y se reconoce la correcta', async () => {
  const guardada = await crearContrasena('ñandú-prueba');
  assert.deepEqual(Object.keys(guardada).sort(), ['hash', 'sal']);
  assert.ok(!JSON.stringify(guardada).includes('prueba'));
  assert.equal(await revisarContrasena('ñandú-prueba', guardada), true);
  assert.equal(await revisarContrasena('ñandú-prueba'.normalize('NFD'), guardada), true);
  assert.equal(await revisarContrasena('Ñandú-prueba', guardada), false);
  assert.equal(await revisarContrasena('', guardada), false);
});

test('contraseña: la misma dos veces da resultados distintos (por la sal)', async () => {
  const [una, otra] = [await crearContrasena('igual'), await crearContrasena('igual')];
  assert.notEqual(una.sal, otra.sal);
  assert.notEqual(una.hash, otra.hash);
});

test('contraseña: muy corta no se crea; sin nada guardado no se acepta ninguna', async () => {
  await assert.rejects(crearContrasena('abc'));
  assert.equal(await revisarContrasena('abcd', null), false);
  assert.equal(await revisarContrasena('abcd', {}), false);
});
