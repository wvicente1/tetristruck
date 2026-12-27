// Pruebas de js/pestanas/cocina-calculos.js. Se corren con: node --test
// Sobre todo los pedidos de WhatsApp con hora de retiro cerca de la medianoche.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retiraManana, fechaDeRetiro, horaEntradaCola, pedidosEnCola, pedidosProgramados } from './cocina-calculos.js';

const productos = [{ id: 'completo', minutosPreparacion: 8 }];

// Pedido registrado el 31 de diciembre de 2026 a esa hora (con cambio de día, mes y año).
function pedido(horas, minutos, retiro, numero = 1) {
  return {
    numero, retiro, hora: new Date(2026, 11, 31, horas, minutos).toISOString(),
    items: [{ productoId: 'completo', cantidad: 1 }], anulada: false, listo: null,
  };
}

test('retiro el mismo día: entra a la cola 13 minutos antes (8 de preparación + 5 de margen)', () => {
  assert.deepEqual(horaEntradaCola(pedido(12, 0, '13:30'), productos), new Date(2026, 11, 31, 13, 17));
});

test('retiro después de medianoche: es del día siguiente', () => {
  const venta = pedido(23, 30, '00:15');
  assert.deepEqual(fechaDeRetiro(venta), new Date(2027, 0, 1, 0, 15));
  assert.equal(retiraManana(venta), true);
  assert.equal(retiraManana(pedido(12, 0, '13:30')), false);
  assert.equal(retiraManana(pedido(12, 0, null)), false);
  assert.deepEqual(horaEntradaCola(venta, productos), new Date(2027, 0, 1, 0, 2));
});

test('el pedido de medianoche espera como programado y después entra a la cola', () => {
  const ventas = [pedido(23, 30, '00:15')];
  const antes = new Date(2026, 11, 31, 23, 31);
  const despues = new Date(2027, 0, 1, 0, 3);
  assert.equal(pedidosEnCola(ventas, productos, antes).length, 0);
  assert.equal(pedidosProgramados(ventas, productos, antes).length, 1);
  assert.equal(pedidosEnCola(ventas, productos, despues).length, 1);
});

test('si la entrada cae antes de medianoche, no se atrasa un día', () => {
  assert.deepEqual(horaEntradaCola(pedido(23, 30, '00:05'), productos), new Date(2026, 11, 31, 23, 52));
});

test('una hora de retiro que recién pasó entra de inmediato', () => {
  const venta = pedido(13, 30, '13:20');
  assert.deepEqual(horaEntradaCola(venta, productos), new Date(venta.hora));
});

test('registrado después de medianoche para un rato más: mismo día', () => {
  assert.deepEqual(horaEntradaCola(pedido(0, 10, '00:40'), productos), new Date(2026, 11, 31, 0, 27));
});

test('sin hora de retiro entra a la hora en que se registró', () => {
  const venta = pedido(23, 50, null);
  assert.deepEqual(horaEntradaCola(venta, productos), new Date(venta.hora));
});
