// Pruebas de la sugerencia de carga (newsvendor). Se corren con: node --test
// Los ejemplos se pueden calcular a mano: sirven para explicar el modelo en la feria.

// Las horas se calculan como en un celular en Chile (la hora de agotamiento se compara con la de inicio).
process.env.TZ = 'America/Santiago';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tipoDeDia, franjaHoraria, eventosParecidos, demandaPorHora, costoUnitario, costosNewsvendor,
  fraccionCritica, cuantilEmpirico, cantidadDesdeRango, rangoDesdeTotal, rangoDelDueno, sugerirProducto,
  insumosNecesarios,
  listaDeCarga, sugerirCarga, revisarElegido, CANTIDAD_MUY_GRANDE,
} from './newsvendor.js';
import { productos, insumos } from '../../datos-simulados/catalogo.js';
import { negocio } from '../../datos-simulados/negocio.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { bodega } from '../../datos-simulados/bodega.js';

const completo = productos.find((p) => p.id === 'completo-italiano');
const cerca = (a, b) => Math.abs(a - b) < 1e-9;

// Un evento pasado chico, hecho a mano: feria de 12:00 a 20:00 (8 horas).
function eventoPasado({ vendidos, agotadoA = null, noAtendidos = 0 }) {
  const evento = {
    id: 'prueba', tipo: 'Feria', fecha: '2026-10-03', horaInicio: '12:00', horaFin: '20:00',
    asistencia: 'alta', productos: [{ productoId: 'completo-italiano', precio: 2800 }],
  };
  const ventas = [{ items: [{ productoId: 'completo-italiano', cantidad: vendidos, precio: 2800 }], total: 0 }];
  return {
    evento,
    ventas,
    noAtendidos: Array.from({ length: noAtendidos }, () => ({ productoId: 'completo-italiano' })),
    agotamientos: agotadoA ? [{ productoId: 'completo-italiano', hora: `2026-10-03T${agotadoA}:00-03:00` }] : [],
  };
}

// ---------- Paso 1 ----------

test('tipo de día: sábado y domingo son fin de semana; viernes no', () => {
  assert.equal(tipoDeDia('2026-10-03'), 'fin de semana');  // sábado
  assert.equal(tipoDeDia('2026-10-11'), 'fin de semana');  // domingo
  assert.equal(tipoDeDia('2026-10-09'), 'semana');          // viernes
});

test('franja: antes de las 17:00 es día; desde las 17:00, noche', () => {
  assert.equal(franjaHoraria('12:00'), 'día');
  assert.equal(franjaHoraria('19:00'), 'noche');
});

test('eventos parecidos: feria de asistencia alta en fin de semana → hay 3 en el historial', () => {
  const nueva = { tipo: 'Feria', fecha: '2027-01-09', horaInicio: '12:00', horaFin: '20:00', asistencia: 'alta' };
  const parecidos = eventosParecidos(nueva, eventosPasados).map((r) => r.evento.id);
  assert.deepEqual(parecidos, ['feria-2026-10-03', 'feria-2026-10-24', 'feria-2026-11-21']);
});

// ---------- Paso 2 ----------

test('demanda sin agotarse: 40 vendidos en 8 horas = 5 por hora', () => {
  assert.equal(demandaPorHora(eventoPasado({ vendidos: 40 }), 'completo-italiano'), 5);
});

test('demanda agotada: 30 vendidos en 4 horas → faltaron 30 más → 60 en 8 h = 7,5 por hora', () => {
  const registro = eventoPasado({ vendidos: 30, agotadoA: '16:00', noAtendidos: 5 });
  assert.equal(demandaPorHora(registro, 'completo-italiano'), 7.5);
});

test('si los no atendidos son más que lo estimado por ritmo, se usan los no atendidos', () => {
  // Por ritmo faltan 30; el cajero anotó 40 → 30 + 40 = 70 en 8 h.
  const registro = eventoPasado({ vendidos: 30, agotadoA: '16:00', noAtendidos: 40 });
  assert.equal(demandaPorHora(registro, 'completo-italiano'), 70 / 8);
});

test('evento que cruza la medianoche: de 22:00 a 02:00, 20 vendidos y agotado a las 00:00 → 10 por hora', () => {
  // Con stock 2 horas (22:00 a 00:00) a 10 por hora → en las 2 horas siguientes faltaron 20 → 40 en 4 h.
  const registro = eventoPasado({ vendidos: 20 });
  registro.evento = { ...registro.evento, horaInicio: '22:00', horaFin: '02:00' };
  registro.agotamientos = [{ productoId: 'completo-italiano', hora: '2026-10-04T00:00:00-03:00' }];
  assert.equal(demandaPorHora(registro, 'completo-italiano'), 10);
});

test('un producto que no se ofreció en ese evento no cuenta como escenario', () => {
  assert.equal(demandaPorHora(eventoPasado({ vendidos: 10 }), 'cafe'), null);
});

// ---------- Paso 3 ----------

test('costo de un completo: pan 150 + vienesa 250 + palta 264 + tomate 60 + mayo 60 = $784', () => {
  // Palta: 40 g × 1,10 (factor de rendimiento) × $6 = $264.
  assert.ok(cerca(costoUnitario(completo, insumos), 784));
});

test('completo a $2.800: Cu = $2.016; Co = palta + tomate (se botan) = $324', () => {
  const { cu, co } = costosNewsvendor(completo, 2800, insumos);
  assert.ok(cerca(cu, 2016));
  assert.ok(cerca(co, 324));
});

test('una bebida en lata no se pierde si sobra: Co = 0 → fracción crítica 1 (llevar el máximo)', () => {
  const coca = productos.find((p) => p.id === 'bebida-coca');
  const { cu, co } = costosNewsvendor(coca, 1200, insumos);
  assert.equal(co, 0);
  assert.equal(fraccionCritica(cu, co), 1);
});

// ---------- Paso 4 ----------

test('fracción crítica del completo: 2.016 / (2.016 + 324) ≈ 0,86', () => {
  assert.ok(cerca(fraccionCritica(2016, 324), 2016 / 2340));
});

test('cuantil empírico con 3 escenarios', () => {
  assert.equal(cuantilEmpirico([30, 10, 20], 0.2), 10);   // alcanza en 1 de 3
  assert.equal(cuantilEmpirico([30, 10, 20], 0.5), 20);   // alcanza en 2 de 3
  assert.equal(cuantilEmpirico([30, 10, 20], 0.86), 30);  // alcanza en 3 de 3
  assert.equal(cuantilEmpirico([30, 10, 20], 1), 30);
});

// ---------- Paso 5 ----------

test('rango del dueño 20 a 60 con fracción 0,75 → 50', () => {
  assert.equal(cantidadDesdeRango({ min: 20, max: 60 }, 0.75), 50);
});

// Una feria con sus 14 productos habituales, a precio base (el completo a $2.800).
function feriaCon(datos) {
  const tipo = negocio.tiposEvento.find((t) => t.nombre === 'Feria');
  const productosDelEvento = tipo.productos.map((productoId) => ({
    productoId, precio: productoId === 'completo-italiano' ? 2800 : productos.find((p) => p.id === productoId).precioBase,
  }));
  return { tipo: 'Feria', horaInicio: '12:00', horaFin: '20:00', productos: productosDelEvento, ...datos };
}

test('repartir el total: un producto "mucho" vende 3 veces lo que uno "poco"', () => {
  // Completo (mucho = 3) y empanada napolitana (poco = 1), los dos a $2.500.
  // Suma de peso × precio = 3·2.500 + 1·2.500 = 10.000.
  // Con ventas de $200.000 a $500.000: completo 200.000·3/10.000 = 60 a 150; napolitana 20 a 50.
  const evento = { productos: [{ productoId: 'completo-italiano', precio: 2500 }, { productoId: 'empanada-napolitana', precio: 2500 }] };
  const total = { ventasMin: 200000, ventasMax: 500000 };
  assert.deepEqual(rangoDesdeTotal(total, evento, 'completo-italiano', productos), { min: 60, max: 150 });
  assert.deepEqual(rangoDesdeTotal(total, evento, 'empanada-napolitana', productos), { min: 20, max: 50 });
  // Comprobación: 60·2.500 + 20·2.500 = 200.000, el total.
});

test('repartir el total: si falta la popularidad, el producto cuenta como "normal" (2)', () => {
  const evento = { productos: [{ productoId: 'x', precio: 1000 }, { productoId: 'y', precio: 1000 }] };
  const sinPopularidad = [{ id: 'x' }, { id: 'y', popularidad: 'mucho' }];
  // Suma = 2·1.000 + 3·1.000 = 5.000 → x: 100.000·2/5.000 = 40.
  assert.equal(rangoDesdeTotal({ ventasMin: 100000, ventasMax: 100000 }, evento, 'x', sinPopularidad).min, 40);
});

test('rango del dueño: el que escribió para el producto gana al repartido', () => {
  const privado = { tipo: 'Evento privado', productos: [{ productoId: 'cafe', precio: 1200 }, { productoId: 'te', precio: 800 }] };
  assert.deepEqual(rangoDelDueno({ evento: privado, productoId: 'cafe', productos, negocio }), { min: 10, max: 30, origen: 'producto' });
  const te = rangoDelDueno({ evento: privado, productoId: 'te', productos, negocio });
  assert.equal(te.origen, 'total');
  assert.equal(te.ventasMin, 230000);
});

test('feria de asistencia media: solo 2 parecidas → reparte lo que el dueño vende en total', () => {
  const feriaMedia = feriaCon({ fecha: '2027-01-10', asistencia: 'media' });
  const s = sugerirProducto({
    evento: feriaMedia, productoId: 'completo-italiano', precio: 2800,
    historial: eventosPasados, productos, insumos, negocio,
  });
  assert.equal(s.metodo, 'rango');
  assert.equal(s.escenarios.length, 2);
  assert.equal(s.rango.origen, 'total');
  // Suma de peso × precio de los 14 productos = 81.300 (el completo pesa 3 y cuesta $2.800).
  // Completo: 400.000·3/81.300 ≈ 14,8 a 1.100.000·3/81.300 ≈ 40,6 unidades.
  assert.ok(cerca(s.rango.min, 1200000 / 81300));
  assert.ok(cerca(s.rango.max, 3300000 / 81300));
  assert.equal(s.unidades, Math.ceil(s.rango.min + (2016 / 2340) * (s.rango.max - s.rango.min)));  // 38
  assert.equal(s.unidades, 38);
});

test('sin historial, sin total y sin rango del producto → "sin datos" (0 unidades)', () => {
  const sinTotales = { tiposEvento: [{ nombre: 'Feria', productos: [], rangos: {} }] };
  const s = sugerirProducto({
    evento: feriaCon({ fecha: '2027-01-10', asistencia: 'media' }), productoId: 'cafe', precio: 1200,
    historial: eventosPasados, productos, insumos, negocio: sinTotales,
  });
  assert.equal(s.metodo, 'sin datos');
  assert.equal(s.unidades, 0);
});

// ---------- Paso 6 ----------

test('insumos compartidos se suman: 10 completos + 10 churrascos usan 40·1,1·10 + 50·1,1·10 g de palta', () => {
  const necesarios = insumosNecesarios(
    [{ productoId: 'completo-italiano', unidades: 10 }, { productoId: 'churrasco-italiano', unidades: 10 }],
    productos, insumos,
  );
  assert.ok(cerca(necesarios.palta, 990));
  assert.equal(necesarios.tomate, 700);
});

test('comprar: se resta la bodega y se redondea a la unidad de compra', () => {
  // Pan de completo: necesito 23, tengo 5 → faltan 18 → 2 bolsas de 10 = 20.
  // Papas: necesito 1.800 g, tengo 2.000 → no compro.
  const lista = listaDeCarga({ panCompleto: 23, papas: 1800, oregano: 0 }, insumos, { panCompleto: 5, papas: 2000 });
  assert.deepEqual(lista, [
    { insumoId: 'panCompleto', necesitas: 23, tienes: 5, unidadesDeCompra: 2, comprar: 20 },
    { insumoId: 'papas', necesitas: 1800, tienes: 2000, unidadesDeCompra: 0, comprar: 0 },
  ]);
});

// ---------- Todo junto, con los datos simulados ----------

test('feria alta de fin de semana: usa el historial y sugiere más de lo que se vendía (corrige agotados)', () => {
  const feria = {
    tipo: 'Feria', fecha: '2027-01-09', horaInicio: '12:00', horaFin: '20:00', asistencia: 'alta',
    productos: [{ productoId: 'completo-italiano', precio: 2800 }, { productoId: 'bebida-coca', precio: 1200 }],
  };
  const resultado = sugerirCarga({ evento: feria, historial: eventosPasados, productos, insumos, negocio, bodega });
  const [sCompleto, sCoca] = resultado.productos;
  assert.equal(sCompleto.metodo, 'historial');
  assert.equal(sCompleto.escenarios.length, 3);
  // Se sugiere al menos el promedio de la demanda real, que ya es mayor que lo vendido.
  const promedio = sCompleto.escenarios.reduce((a, b) => a + b, 0) / 3;
  assert.ok(sCompleto.unidades >= promedio);
  // La coca no se pierde si sobra → se lleva el escenario más alto.
  assert.equal(sCoca.unidades, Math.ceil(Math.max(...sCoca.escenarios)));
  // Lista de insumos: el pan de completo se compra en bolsas de 10.
  const pan = resultado.insumos.find((i) => i.insumoId === 'panCompleto');
  assert.equal(pan.necesitas, sCompleto.unidades);
  assert.equal(pan.comprar % 10, 0);
  assert.ok(pan.comprar >= pan.necesitas);
});

// ---------- Lo que el dueño elige llevar ----------

test('llevar: un número entero de 0 o más está bien', () => {
  assert.deepEqual(revisarElegido('68', 68), { unidades: 68, problema: '', aviso: '' });
  assert.deepEqual(revisarElegido('0', 68), { unidades: 0, problema: '', aviso: '' });
});

test('llevar: en blanco, con signos o con decimales no se puede guardar', () => {
  assert.notEqual(revisarElegido('', 68).problema, '');
  assert.notEqual(revisarElegido('   ', 68).problema, '');
  assert.notEqual(revisarElegido('-5', 68).problema, '');
  assert.notEqual(revisarElegido('2,5', 68).problema, '');
});

test('llevar: más del doble de lo sugerido solo avisa', () => {
  const resultado = revisarElegido('140', 68);
  assert.equal(resultado.problema, '');
  assert.match(resultado.aviso, /doble/);
  assert.equal(revisarElegido('136', 68).aviso, '');
  assert.equal(revisarElegido('20', 0).aviso, '');  // sin sugerencia no hay con qué comparar
});

test('agotado apenas parte el evento: el ritmo se mide en al menos media hora', () => {
  // 5 vendidos en 1 minuto (12:00 a 12:01). Sin el mínimo daría cientos por hora; así son 10 por hora.
  const porHora = demandaPorHora(eventoPasado({ vendidos: 5, agotadoA: '12:01' }), 'completo-italiano');
  assert.ok(porHora > 9 && porHora < 11, `dio ${porHora}`);
});

test('un producto que no se subió al camión no enseña que nadie lo quiere', () => {
  assert.equal(demandaPorHora(eventoPasado({ vendidos: 0, agotadoA: '12:05' }), 'completo-italiano'), null);
  // Si alguien lo pidió, esos pedidos sí cuentan: 16 en 8 horas = 2 por hora.
  assert.equal(demandaPorHora(eventoPasado({ vendidos: 0, agotadoA: '12:05', noAtendidos: 16 }), 'completo-italiano'), 2);
});

test('no hay tope: una cantidad muy grande solo pide revisarla', () => {
  assert.deepEqual(revisarElegido('5000', 68), { unidades: 5000, problema: '', aviso: '¿Seguro que son 5.000? Revisa la cantidad.' });
  assert.equal(revisarElegido('550', 550).aviso, '');
  assert.doesNotMatch(revisarElegido(String(CANTIDAD_MUY_GRANDE), 900).aviso, /Seguro/);
  // Si la app sugirió esa cantidad, no se pregunta.
  assert.equal(revisarElegido('1100', 1100).aviso, '');
  assert.match(revisarElegido('1200', 1100).aviso, /Seguro/);
});
