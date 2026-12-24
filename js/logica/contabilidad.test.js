// Pruebas de js/logica/contabilidad.js. Se corren con: node --test
// Todos los montos son inventados.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import {
  mesDe, juntarEventos, estadoDe, sePuedeAnotar, sePuedenAnotarVentas, itemsDeVenta, preciosDelEvento,
  montoDeVenta, costoDeVenta, ventasPorDia, insumosUsados, gananciaDelEvento, mesesDelEvento, eventosDelMes,
  comprasDelCalendario, gastosDelMes, balanceDelMes, valorDeBodega, costoPromedio, movimientosDeCompra,
  faltantesEnBodega, cargasSinCierre, revisarGasto, revisarCompra, revisarVentaDelDia, celdaCsv, textoCsv, filasDelMes,
} from './contabilidad.js';

// ---------- Datos de prueba inventados ----------

const insumos = [
  { id: 'pan', nombre: 'Pan', unidad: 'unid.', costo: 100 },
  { id: 'vienesa', nombre: 'Vienesa', unidad: 'unid.', costo: 200 },
];
const productos = [
  { id: 'completo', nombre: 'Completo', precioBase: 2000, insumos: [{ insumoId: 'pan', cantidad: 1 }, { insumoId: 'vienesa', cantidad: 1 }] },
  { id: 'doble', nombre: 'Completo doble', precioBase: 3000, insumos: [{ insumoId: 'pan', cantidad: 1 }, { insumoId: 'vienesa', cantidad: 2 }] },
];

function eventoDePrueba(cambios = {}) {
  return {
    id: 'e1', tipo: 'Feria', lugar: 'Plaza inventada', fecha: '2026-11-30', horaInicio: '12:00', horaFin: '20:00',
    productos: [{ productoId: 'completo', precio: 2500 }, { productoId: 'doble', precio: 3500 }],
    compras: [], ...cambios,
  };
}

function itemDe(evento, cierre = null) {
  return { id: evento.id, evento, cierre, ejemplo: false };
}

function ventaDe(eventoId, fecha, unidades, evento = eventoDePrueba()) {
  return { id: `v-${fecha}`, eventoId, fecha, items: itemsDeVenta(unidades, [], preciosDelEvento(evento), productos, insumos) };
}

// ---------- Eventos y estado ----------

test('mesDe saca el mes de una fecha', () => {
  assert.equal(mesDe('2026-12-24'), '2026-12');
});

test('ajuste 2: con "Mostrar datos de ejemplo" apagado, los simulados no aparecen', () => {
  const propios = [eventoDePrueba()];
  assert.equal(juntarEventos(propios, eventosPasados, false).length, 1);
  const todos = juntarEventos(propios, eventosPasados, true);
  assert.equal(todos.length, 1 + eventosPasados.length);
  assert.equal(todos.filter((i) => i.ejemplo).length, eventosPasados.length);
  assert.ok(todos.every((i, n) => n === 0 || todos[n - 1].evento.fecha <= i.evento.fecha), 'ordenados por fecha');
});

test('el estado parte abierto sin cierre y cerrado con cierre, y manda lo que elige el dueño', () => {
  const abierto = itemDe(eventoDePrueba());
  const conCierre = itemDe(eventoDePrueba({ id: 'e2' }), { totalVendido: 1, costoVendido: 0, costoMermas: 0 });
  assert.equal(estadoDe(abierto, {}), 'abierto');
  assert.equal(estadoDe(conCierre, {}), 'cerrado');
  assert.equal(estadoDe(abierto, { e1: 'cerrado' }), 'cerrado');
  assert.equal(sePuedeAnotar(abierto, { e1: 'cerrado' }), false);
  // Con cierre no se anotan ventas a mano, aunque se reabra (para gastos).
  assert.equal(sePuedeAnotar(conCierre, { e2: 'abierto' }), true);
  assert.equal(sePuedenAnotarVentas(conCierre, { e2: 'abierto' }), false);
});

// ---------- Ventas a mano ----------

test('la venta usa el precio del evento, no el precio base', () => {
  const venta = ventaDe('e1', '2026-11-30', { completo: 2, doble: 1 });
  assert.equal(montoDeVenta(venta), 2 * 2500 + 3500);
  assert.equal(costoDeVenta(venta), 2 * 300 + 500);
});

test('ajuste 1: la venta guarda precio, receta y costos del momento; si después cambian, no cambia', () => {
  const venta = ventaDe('e1', '2026-11-30', { completo: 2 });
  assert.deepEqual(venta.items[0], {
    productoId: 'completo', unidades: 2, precio: 2500,
    receta: [{ insumoId: 'pan', cantidad: 1, costo: 100 }, { insumoId: 'vienesa', cantidad: 1, costo: 200 }],
  });
  // Sube el costo de la vienesa y cambia la receta: la venta guardada sigue igual.
  insumos[1].costo = 999;
  productos[0].insumos.push({ insumoId: 'pan', cantidad: 5 });
  try {
    assert.equal(costoDeVenta(venta), 600);
  } finally {
    insumos[1].costo = 200;
    productos[0].insumos.pop();
  }
});

test('ajuste 1: corregir solo las unidades conserva precio, receta y costos guardados', () => {
  const venta = ventaDe('e1', '2026-11-30', { completo: 2 });
  const costosNuevos = insumos.map((i) => ({ ...i, costo: i.costo * 10 }));
  const corregidos = itemsDeVenta({ completo: 5, doble: 1 }, venta.items, { completo: 9999, doble: 3500 }, productos, costosNuevos);
  assert.deepEqual(corregidos[0], { ...venta.items[0], unidades: 5 });
  // El producto nuevo sí toma los costos de hoy.
  assert.deepEqual(corregidos[1].receta.map((r) => r.costo), [1000, 2000]);
  // Un producto en 0 se quita.
  assert.equal(itemsDeVenta({ completo: 0 }, venta.items, {}, productos, insumos).length, 0);
});

// ---------- Ganancia de un evento ----------

test('insumos usados: del cierre, de las ventas a mano o falta información', () => {
  const cierre = { totalVendido: 100000, costoVendido: 30000, costoMermas: 5000 };
  assert.deepEqual(insumosUsados(itemDe(eventoDePrueba(), cierre), []), { monto: 35000, origen: 'cierre' });
  const venta = ventaDe('e1', '2026-11-30', { completo: 2 });
  assert.deepEqual(insumosUsados(itemDe(eventoDePrueba()), [venta]), { monto: 600, origen: 'ventas' });
  assert.deepEqual(insumosUsados(itemDe(eventoDePrueba()), []), { monto: null, origen: 'falta' });
});

test('ganancia del evento = ventas − insumos usados − otros gastos del evento', () => {
  const item = itemDe(eventoDePrueba());
  const ventas = [ventaDe('e1', '2026-11-30', { completo: 4 })];
  const gastos = [
    { id: 'g1', monto: 3000, fecha: '2026-11-29', categoria: 'Permiso', eventoId: 'e1' },
    { id: 'g2', monto: 99999, fecha: '2026-11-29', categoria: 'Otro', eventoId: null },
  ];
  assert.deepEqual(gananciaDelEvento(item, ventas, gastos), {
    ventas: 10000, insumos: { monto: 1200, origen: 'ventas' }, gastos: 3000, ganancia: 10000 - 1200 - 3000,
  });
  assert.equal(gananciaDelEvento(item, [], gastos).ganancia, null, 'sin información no hay ganancia');
});

test('con cierre, las ventas del evento son las del cierre', () => {
  const item = itemDe(eventoDePrueba(), { totalVendido: 50000, costoVendido: 10000, costoMermas: 2000 });
  assert.deepEqual(ventasPorDia(item, []), [{ fecha: '2026-11-30', monto: 50000, venta: null }]);
  assert.equal(gananciaDelEvento(item, [], []).ganancia, 38000);
});

// ---------- Balance del mes ----------

test('balance del mes = ventas − todas las compras pagadas − otros gastos, sin restar los insumos usados', () => {
  const evento = eventoDePrueba({
    fecha: '2026-12-05',
    compras: [
      { insumoId: 'pan', cantidad: 10, comprado: true, precio: 1100, fecha: '2026-12-04', costoEstimado: 1000 },
      { insumoId: 'vienesa', cantidad: 20, comprado: false, precio: null, fecha: null, costoEstimado: 4000 },
    ],
  });
  const items = [itemDe(evento)];
  const ventas = [ventaDe('e1', '2026-12-05', { completo: 10 })];
  const compras = [{ id: 'c1', insumoId: 'vienesa', cantidad: 20, pagado: 4200, fecha: '2026-12-03' }];
  const gastos = [{ id: 'g1', monto: 5000, fecha: '2026-12-05', categoria: 'Gas', eventoId: null }];
  const balance = balanceDelMes({ mes: '2026-12', items, ventas, compras, gastos });
  assert.deepEqual(balance, {
    ventas: 25000, comprasPropias: 4200, comprasCalendario: 1100, compras: 5300, gastos: 5000, balance: 25000 - 5300 - 5000,
  });
  // En otro mes no cuenta nada.
  assert.equal(balanceDelMes({ mes: '2026-11', items, ventas, compras, gastos }).balance, 0);
});

test('compras del Calendario: solo las marcadas y del mes; sin precio usa el costo estimado y lo avisa', () => {
  const evento = eventoDePrueba({
    compras: [
      { insumoId: 'pan', cantidad: 10, comprado: true, precio: null, fecha: '2026-12-01', costoEstimado: 1000 },
      { insumoId: 'pan', cantidad: 10, comprado: true, precio: 900, fecha: '2026-11-29', costoEstimado: 1000 },
    ],
  });
  const lista = comprasDelCalendario([itemDe(evento)], '2026-12');
  assert.deepEqual(lista, [{ eventoId: 'e1', insumoId: 'pan', cantidad: 10, fecha: '2026-12-01', monto: 1000, sinPrecio: true }]);
});

test('ajuste 2: con los ejemplos ocultos no cuentan sus ventas, compras ni gastos', () => {
  const idsOcultos = new Set(eventosPasados.map(({ evento }) => evento.id));
  const deEjemplo = eventosPasados[0].evento;
  const gastos = [{ id: 'g1', monto: 7000, fecha: deEjemplo.fecha, categoria: 'Permiso', eventoId: deEjemplo.id }];
  const mes = mesDe(deEjemplo.fecha);
  const oculto = balanceDelMes({ mes, items: juntarEventos([], eventosPasados, false), ventas: [], compras: [], gastos, idsOcultos });
  assert.deepEqual(oculto, { ventas: 0, comprasPropias: 0, comprasCalendario: 0, compras: 0, gastos: 0, balance: 0 });
  assert.equal(gastosDelMes(gastos, mes, idsOcultos).length, 0);

  const visible = balanceDelMes({ mes, items: juntarEventos([], eventosPasados, true), ventas: [], compras: [], gastos, idsOcultos: new Set() });
  assert.ok(visible.ventas > 0 && visible.comprasCalendario > 0);
  assert.equal(visible.gastos, 7000);
});

test('ajuste 3: un evento con ventas en dos meses reparte las ventas y aparece en los dos con la ganancia total', () => {
  const item = itemDe(eventoDePrueba({ fecha: '2026-11-30' }));
  const ventas = [ventaDe('e1', '2026-11-30', { completo: 2 }), ventaDe('e1', '2026-12-01', { completo: 4 })];
  assert.deepEqual(mesesDelEvento(item, ventas, []), ['2026-11', '2026-12']);
  assert.equal(balanceDelMes({ mes: '2026-11', items: [item], ventas, compras: [], gastos: [] }).ventas, 5000);
  assert.equal(balanceDelMes({ mes: '2026-12', items: [item], ventas, compras: [], gastos: [] }).ventas, 10000);
  for (const mes of ['2026-11', '2026-12']) {
    const [enMes] = eventosDelMes([item], mes, ventas, []);
    assert.equal(enMes.ventas, 15000, 'ganancia total del evento');
    assert.equal(enMes.variosMeses, true);
  }
  // Un evento de un solo mes no lleva la nota.
  assert.equal(eventosDelMes([item], '2026-11', ventas.slice(0, 1), [])[0].variosMeses, false);
});

// ---------- Bodega y costo promedio ----------

test('valor de la bodega = cantidad × costo; lo que no está en Insumos no cuenta', () => {
  assert.equal(valorDeBodega({ pan: 10, vienesa: 3, otro: 50 }, insumos), 1000 + 600);
});

test('costo promedio entre lo que había en bodega y lo comprado', () => {
  // 10 a $100 + 10 comprados por $1.400 → $120.
  assert.equal(costoPromedio(10, 100, 10, 1400), 120);
  // Con la bodega vacía, el costo es lo pagado ÷ lo comprado.
  assert.equal(costoPromedio(0, 100, 1000, 1250), 1.25);
  assert.equal(costoPromedio(undefined, 100, 4, 1000), 250);
});

test('movimientos de bodega al anotar, corregir y borrar una compra', () => {
  const compra = { insumoId: 'pan', cantidad: 10 };
  assert.deepEqual(movimientosDeCompra(null, compra), [{ insumoId: 'pan', cantidad: 10 }]);
  assert.deepEqual(movimientosDeCompra(compra, { insumoId: 'pan', cantidad: 4 }), [{ insumoId: 'pan', cantidad: -6 }]);
  assert.deepEqual(movimientosDeCompra(compra, { insumoId: 'vienesa', cantidad: 4 }), [
    { insumoId: 'pan', cantidad: -10 }, { insumoId: 'vienesa', cantidad: 4 },
  ]);
  assert.deepEqual(movimientosDeCompra(compra, null), [{ insumoId: 'pan', cantidad: -10 }]);
  assert.deepEqual(movimientosDeCompra(compra, { ...compra }), []);
});

test('no deja sacar de la bodega más de lo que hay', () => {
  const movimientos = [{ insumoId: 'pan', cantidad: -10 }, { insumoId: 'vienesa', cantidad: 4 }];
  assert.deepEqual(faltantesEnBodega(movimientos, { pan: 6 }), [{ insumoId: 'pan', sacar: 10, enBodega: 6 }]);
  assert.deepEqual(faltantesEnBodega(movimientos, { pan: 10 }), []);
});

test('avisa los eventos con carga confirmada y sin cierre', () => {
  const cargado = itemDe(eventoDePrueba({ cargaConfirmadaEn: '2026-12-01T10:00:00Z' }));
  const cerrado = itemDe(eventoDePrueba({ id: 'e2', cargaConfirmadaEn: 'x' }), { totalVendido: 0, costoVendido: 0, costoMermas: 0 });
  assert.deepEqual(cargasSinCierre([cargado, cerrado, itemDe(eventoDePrueba({ id: 'e3' }))]).map((i) => i.id), ['e1']);
});

// ---------- Formularios ----------

test('revisiones de gasto, compra y ventas del día', () => {
  assert.deepEqual(revisarGasto({ monto: 5000, fecha: '2026-12-01', categoria: 'Gas' }), []);
  assert.equal(revisarGasto({ monto: 50.5, fecha: '', categoria: 'Fiesta' }).length, 3);
  assert.deepEqual(revisarCompra({ insumoId: 'pan', cantidad: 10, pagado: 1000, fecha: '2026-12-01' }, insumos), []);
  assert.equal(revisarCompra({ insumoId: 'x', cantidad: 0, pagado: 0, fecha: 'ayer' }, insumos).length, 4);

  const item = itemDe(eventoDePrueba({ fecha: '2026-11-30' }));
  const anotadas = [{ id: 'v1', eventoId: 'e1', fecha: '2026-12-01', items: [] }];
  const nueva = (fecha, unidades) => ({ id: null, eventoId: 'e1', fecha, unidades });
  assert.deepEqual(revisarVentaDelDia(nueva('2026-12-02', { completo: 3 }), item, anotadas), []);
  assert.match(revisarVentaDelDia(nueva('2026-11-29', { completo: 3 }), item, anotadas)[0], /antes del inicio/);
  assert.match(revisarVentaDelDia(nueva('2026-12-01', { completo: 3 }), item, anotadas)[0], /Ya hay ventas/);
  assert.deepEqual(revisarVentaDelDia({ ...anotadas[0], unidades: { completo: 1 } }, item, anotadas), [], 'corregir el mismo día');
  assert.match(revisarVentaDelDia(nueva('2026-12-02', { completo: 0 }), item, anotadas)[0], /al menos una/);
});

// ---------- CSV para Excel ----------

test('celdas del CSV: números sin formato, textos con fórmula neutralizados y comillas cuando hace falta', () => {
  assert.equal(celdaCsv(9990), '9990');
  assert.equal(celdaCsv(-5000), '-5000');
  assert.equal(celdaCsv(1.25), '1,25');
  assert.equal(celdaCsv('=SUMA(A1)'), "'=SUMA(A1)");
  assert.equal(celdaCsv('-gas'), "'-gas");
  assert.equal(celdaCsv('@x'), "'@x");
  assert.equal(celdaCsv('+56 9'), "'+56 9");
  assert.equal(celdaCsv('pan; vienesa'), '"pan; vienesa"');
  assert.equal(celdaCsv('dijo "hola"'), '"dijo ""hola"""');
  assert.equal(celdaCsv(null), '');
});

test('el CSV va en UTF-8 con BOM, separado por punto y coma', () => {
  const texto = textoCsv([['Ventas', 1000], ['Café', 'ñ']]);
  assert.ok(texto.startsWith('﻿'));
  assert.equal(texto, '﻿Ventas;1000\r\nCafé;ñ\r\n');
});

test('las filas del mes traen resumen, detalle y ganancia por evento, y respetan los ejemplos ocultos', () => {
  const item = itemDe(eventoDePrueba({ fecha: '2026-12-05' }));
  const ventas = [ventaDe('e1', '2026-12-05', { completo: 2 })];
  const compras = [{ id: 'c1', insumoId: 'pan', cantidad: 10, pagado: 1000, fecha: '2026-12-02' }];
  const gastos = [{ id: 'g1', monto: 3000, fecha: '2026-12-05', categoria: 'Permiso', descripcion: '=peligro', eventoId: 'e1' }];
  const filas = filasDelMes({ mes: '2026-12', items: [item], ventas, compras, gastos, idsOcultos: new Set(), insumos, productos, valorBodega: 1234 });
  const buscar = (titulo) => filas.find((fila) => fila[0] === titulo);
  assert.deepEqual(buscar('Ventas'), ['Ventas', 5000]);
  assert.deepEqual(buscar('Balance'), ['Balance', 5000 - 1000 - 3000]);
  assert.deepEqual(buscar('Valor de la bodega hoy'), ['Valor de la bodega hoy', 1234]);
  assert.ok(filas.some((fila) => fila[2] === 'Completo' && fila[5] === 5000));
  assert.ok(filas.some((fila) => fila[1] === 'Pan' && fila[5] === 'Contabilidad'));
  assert.ok(filas.some((fila) => fila[0] === 'Feria · Plaza inventada' && fila[5] === 5000 - 600 - 3000));
  assert.ok(textoCsv(filas).includes("'=peligro"));

  const sinEjemplos = filasDelMes({
    mes: '2026-10', items: juntarEventos([], eventosPasados, false), ventas: [], compras: [], gastos: [],
    idsOcultos: new Set(), insumos, productos, valorBodega: 0,
  });
  assert.deepEqual(sinEjemplos.find((fila) => fila[0] === 'Ventas'), ['Ventas', 0]);
});
