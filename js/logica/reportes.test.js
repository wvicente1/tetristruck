// Pruebas de js/logica/reportes.js. Se corren con: node --test
// Los ejemplos chicos se pueden calcular a mano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  eventosDelTipo, resumenDeEventos, productosQueSeAgotan, mermasPorInsumo, factorDesdeMerma,
  sugerirFactores, detalleDeProductos, totalDeCompras, productosAgotados, gananciaPorProducto,
} from './reportes.js';
import { insumos } from '../../datos-simulados/catalogo.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';

// Un evento cerrado inventado, con lo mínimo que usa Reportes.
function registro({ tipo = 'Feria', fecha, horas = 8, vendido, ganancia, mermas = 0, productos = [], agotados = [], palta }) {
  return {
    evento: {
      tipo, fecha, horaInicio: '12:00', horaFin: `${String(12 + horas).padStart(2, '0')}:00`,
      productos: productos.map((productoId) => ({ productoId })),
    },
    agotamientos: agotados.map((productoId) => ({ productoId })),
    cierre: {
      totalVendido: vendido, ganancia, costoMermas: mermas,
      // palta: [gramos según la receta, merma operacional]
      mermas: palta ? [{ insumoId: 'palta', vendido: palta[0], operacional: palta[1] }] : [],
    },
  };
}

const feriaA = registro({
  fecha: '2026-10-03', vendido: 800000, ganancia: 500000, mermas: 20000,
  productos: ['completo-italiano', 'hamburguesa'], agotados: ['completo-italiano'], palta: [5000, 500],
});
const feriaB = registro({
  fecha: '2026-11-08', vendido: 400000, ganancia: 200000, mermas: 10000,
  productos: ['completo-italiano', 'hamburguesa'], agotados: ['completo-italiano', 'hamburguesa'], palta: [3000, 270],
});
const concierto = registro({
  tipo: 'Concierto', fecha: '2026-10-09', horas: 4, vendido: 600000, ganancia: 300000,
  productos: ['completo-italiano'], palta: [4000, 40],
});

test('eventos de un tipo, del más nuevo al más antiguo', () => {
  assert.deepEqual(eventosDelTipo([feriaA, concierto, feriaB], 'Feria'), [feriaB, feriaA]);
  assert.equal(eventosDelTipo([feriaA, concierto, feriaB]).length, 3);
  assert.equal(eventosDelTipo([feriaA, concierto, feriaB])[0], feriaB);
});

test('resumen: promedios por evento, venta por hora, margen y merma', () => {
  const resumen = resumenDeEventos([feriaA, feriaB]);
  assert.equal(resumen.eventos, 2);
  assert.equal(resumen.ventaPromedio, 600000);     // (800.000 + 400.000) / 2
  assert.equal(resumen.ventaPorHora, 75000);       // 1.200.000 / 16 horas
  assert.equal(resumen.gananciaPromedio, 350000);
  assert.equal(resumen.margen, 700000 / 1200000);
  assert.equal(resumen.mermaPromedio, 15000);
  assert.equal(resumen.mermaSobreVentas, 30000 / 1200000);
});

test('resumen sin eventos: todo en 0 (sin dividir por 0)', () => {
  const resumen = resumenDeEventos([]);
  assert.equal(resumen.eventos, 0);
  assert.equal(resumen.ventaPromedio, 0);
  assert.equal(resumen.margen, 0);
});

test('productos que se agotan: cuántas veces de las que se ofrecieron', () => {
  assert.deepEqual(productosQueSeAgotan([feriaA, feriaB, concierto]), [
    { productoId: 'completo-italiano', ofrecido: 3, agotado: 2 },  // 2 de 3 = 67 %: va primero
    { productoId: 'hamburguesa', ofrecido: 2, agotado: 1 },        // 1 de 2 = 50 %
  ]);
});

test('merma de cada insumo como fracción de la receta', () => {
  assert.deepEqual(mermasPorInsumo([feriaA, feriaB, concierto]), { palta: [0.1, 0.09, 0.01] });
});

test('factor: redondeado de a 5 %, nunca menos de 1,05', () => {
  assert.equal(factorDesdeMerma(0.1), 1.1);
  assert.equal(factorDesdeMerma(0.087), 1.1);
  assert.equal(factorDesdeMerma(0.06), 1.05);
  assert.equal(factorDesdeMerma(0.12), 1.1);
  assert.equal(factorDesdeMerma(0.13), 1.15);
  assert.equal(factorDesdeMerma(0.031), 1.05);
});

test('factor: solo se sugiere si la merma se repite en 3 eventos o más', () => {
  // 2 eventos: muy pocos.
  assert.deepEqual(sugerirFactores([feriaA, feriaB], insumos), []);
  // 3 eventos, pero con merma solo en 2 de 3 (el concierto tuvo 1 %): 2/3 alcanza.
  const [palta] = sugerirFactores([feriaA, feriaB, concierto], insumos);
  assert.equal(palta.insumoId, 'palta');
  assert.equal(palta.eventos, 3);
  assert.equal(palta.conMerma, 2);
  assert.equal(palta.sugerido, 1.05);  // promedio (10 + 9 + 1) / 3 ≈ 6,7 % → 1,05
  assert.equal(palta.actual, 1.1);     // la palta ya tiene 1,10 en el catálogo
  // Con un cuarto evento sin merma ya no se repite (2 de 4).
  const otroSinMerma = registro({ fecha: '2026-12-01', vendido: 1, ganancia: 1, palta: [1000, 0] });
  assert.deepEqual(sugerirFactores([feriaA, feriaB, concierto, otroSinMerma], insumos), []);
});

test('con los 15 eventos simulados se descubren las mermas que se inventaron', () => {
  const sugeridos = Object.fromEntries(sugerirFactores(eventosPasados, insumos).map((f) => [f.insumoId, f.sugerido]));
  // Ver MERMA_REAL en datos-simulados/eventos-pasados.js: lechuga 12 %, palta 10 %, tomate 6 %, carne 5 %.
  assert.deepEqual(sugeridos, { lechuga: 1.1, palta: 1.1, tomate: 1.05, carne: 1.05 });
});

// ---------- Detalle de un evento ----------

test('detalle: llevó, vendió, sobró y a qué hora se agotó cada producto', () => {
  const registroDetalle = {
    evento: {
      productos: [{ productoId: 'completo-italiano' }, { productoId: 'hamburguesa' }, { productoId: 'te' }],
      carga: { productos: [{ productoId: 'completo-italiano', elegido: 40 }, { productoId: 'hamburguesa', elegido: 20 }] },
    },
    ventas: [
      { items: [{ productoId: 'completo-italiano', cantidad: 2 }, { productoId: 'hamburguesa', cantidad: 20 }] },
      { items: [{ productoId: 'completo-italiano', cantidad: 30 }] },
      { anulada: true, items: [{ productoId: 'completo-italiano', cantidad: 5 }] },
    ],
    agotamientos: [{ productoId: 'hamburguesa', hora: '2026-10-03T21:00:00.000Z' }],
    noAtendidos: [{ productoId: 'hamburguesa' }, { productoId: 'hamburguesa' }],
  };
  assert.deepEqual(detalleDeProductos(registroDetalle), [
    { productoId: 'completo-italiano', llevo: 40, vendio: 32, sobro: 8, dejo: null, agotadoA: null, noAtendidos: 0 },
    { productoId: 'hamburguesa', llevo: 20, vendio: 20, sobro: 0, dejo: null, agotadoA: '2026-10-03T21:00:00.000Z', noAtendidos: 2 },
    { productoId: 'te', llevo: null, vendio: 0, sobro: null, dejo: null, agotadoA: null, noAtendidos: 0 },
  ]);
});

test('detalle de un evento sin cierre: no hay ventas (vendió = null)', () => {
  const [fila] = detalleDeProductos({
    evento: { productos: [{ productoId: 'completo-italiano' }], carga: { productos: [{ productoId: 'completo-italiano', elegido: 40 }] } },
    ventas: null,
  });
  assert.deepEqual(fila, { productoId: 'completo-italiano', llevo: 40, vendio: null, sobro: null, dejo: null, agotadoA: null, noAtendidos: 0 });
});

test('total de compras: cuenta solo lo comprado', () => {
  const compras = [
    { comprado: true, costoEstimado: 7500, precio: 7390 },
    { comprado: true, costoEstimado: 15000, precio: 15950 },
    { comprado: false, costoEstimado: 4000, precio: null },
  ];
  assert.deepEqual(totalDeCompras(compras), { compradas: 2, total: 3, estimado: 22500, pagado: 23340 });
  assert.deepEqual(totalDeCompras(undefined), { compradas: 0, total: 0, estimado: 0, pagado: 0 });
});

test('cada evento simulado trae lo que se llevó y lo que se compró', () => {
  for (const registroSimulado of eventosPasados) {
    const filas = detalleDeProductos(registroSimulado);
    assert.ok(filas.every((fila) => fila.llevo !== null && fila.vendio <= fila.llevo), registroSimulado.evento.id);
    assert.ok(totalDeCompras(registroSimulado.evento.compras).pagado > 0, registroSimulado.evento.id);
  }
});

test('un producto que no se llevó no cuenta como agotado', () => {
  const conCarga = {
    evento: {
      productos: [{ productoId: 'completo-italiano' }, { productoId: 'papas-chicas' }],
      carga: { productos: [{ productoId: 'completo-italiano', elegido: 5 }, { productoId: 'papas-chicas', elegido: 0 }] },
    },
    ventas: [],
    // Caja marca los dos, porque ninguno tiene stock.
    agotamientos: [{ productoId: 'completo-italiano', hora: 'x' }, { productoId: 'papas-chicas', hora: 'x' }],
  };
  assert.deepEqual(productosAgotados(conCarga), ['completo-italiano']);
  assert.deepEqual(productosQueSeAgotan([conCarga]), [{ productoId: 'completo-italiano', ofrecido: 1, agotado: 1 }]);
  assert.equal(detalleDeProductos(conCarga)[1].agotadoA, null);
});

// Tres eventos en que se vendieron 1.000 g de un insumo y se perdieron "merma" g.
function tresEventos(insumoId, merma, incidentes) {
  const cierre = { mermas: [{ insumoId, operacional: merma, vendido: 1000 }], incidentes };
  return [{ cierre }, { cierre }, { cierre }];
}

test('factor: lo que se cayó no cuenta, porque es un accidente y no la receta', () => {
  const insumos = [{ id: 'palta', clave: true }];
  const caida = [{ insumoId: 'palta', cantidad: 60 }, { insumoId: 'palta', cantidad: 40 }, { insumoId: 'tomate', cantidad: 500 }];
  assert.deepEqual(sugerirFactores(tresEventos('palta', 100, caida), insumos), []);
  // Se perdieron 200 g y 100 fueron por caídas: la receta gasta un 10 % más.
  assert.equal(sugerirFactores(tresEventos('palta', 200, caida), insumos)[0].sugerido, 1.1);
  assert.equal(sugerirFactores(tresEventos('palta', 100, undefined), insumos)[0].sugerido, 1.1);
});

test('factor: no se sugiere para insumos que nadie cuenta al cerrar', () => {
  assert.deepEqual(sugerirFactores(tresEventos('papas', 100, []), [{ id: 'papas', clave: false }]), []);
});

// Evento cerrado que ofreció estos productos; vendidos = { productoId: [unidades, ganancia] }.
function conGanancia(ofrecidos, vendidos, extra = {}) {
  return {
    evento: { productos: ofrecidos.map((productoId) => ({ productoId })), ...extra },
    cierre: { porProducto: Object.entries(vendidos).map(([productoId, [unidades, ganancia]]) => (
      { productoId, nombre: productoId.toUpperCase(), unidades, ganancia })) },
  };
}

test('ganancia por producto: promedio por evento en que se ofreció, del que más deja al que menos', () => {
  const registros = [
    conGanancia(['papas', 'coca'], { papas: [20, 30000], coca: [50, 25000] }),
    conGanancia(['papas', 'coca'], { coca: [50, 25000] }),   // las papas se ofrecieron y no se vendieron
    conGanancia(['coca'], { coca: [20, 10000] }),
  ];
  assert.deepEqual(gananciaPorProducto(registros), [
    { productoId: 'coca', nombre: 'COCA', unidades: 40, porUnidad: 500, ganancia: 20000 },
    { productoId: 'papas', nombre: 'PAPAS', unidades: 10, porUnidad: 1500, ganancia: 15000 },
  ]);
});

test('ganancia por producto: no cuentan los eventos sin ese dato ni donde no se llevó', () => {
  const sinDato = { evento: { productos: [{ productoId: 'papas' }] }, cierre: {} };
  const noSeLlevo = conGanancia(['papas'], {}, { carga: { productos: [{ productoId: 'papas', elegido: 0 }] } });
  const registros = [sinDato, noSeLlevo, conGanancia(['papas', 'te'], { papas: [10, -2000] })];
  assert.deepEqual(gananciaPorProducto(registros),
    [{ productoId: 'papas', nombre: 'PAPAS', unidades: 10, porUnidad: -200, ganancia: -2000 }]);
  assert.deepEqual(gananciaPorProducto([sinDato]), []);
});

test('en los eventos simulados, la ganancia por producto calza con la del cierre', () => {
  for (const { cierre } of eventosPasados) {
    const porProducto = cierre.porProducto.reduce((suma, p) => suma + p.ganancia, 0);
    assert.ok(Math.abs(porProducto - (cierre.ganancia + cierre.costoMermas)) <= cierre.porProducto.length, 'solo difiere por redondeo');
  }
});

test('detalle: cuánto dejó cada producto, si el cierre lo trae', () => {
  const registro = { ...conGanancia(['papas', 'coca'], { papas: [20, 30000] }), ventas: [] };
  assert.deepEqual(detalleDeProductos(registro).map(({ productoId, dejo }) => [productoId, dejo]), [['papas', 30000], ['coca', null]]);
});
