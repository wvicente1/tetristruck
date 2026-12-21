// Pruebas de los datos simulados. Se corren con: node --test
// (Node ya trae el probador: no hay que instalar nada.)
// Revisan que los datos estén bien armados, no que la app funcione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insumos, productos } from './catalogo.js';
import { negocio } from './negocio.js';
import { eventosPasados } from './eventos-pasados.js';
import { insumos as listaInsumos } from './catalogo.js';

const idsInsumos = new Set(insumos.map((insumo) => insumo.id));
const idsProductos = new Set(productos.map((producto) => producto.id));

test('cada receta usa insumos que existen', () => {
  for (const producto of productos) {
    for (const { insumoId, cantidad } of producto.insumos) {
      assert.ok(idsInsumos.has(insumoId), `${producto.id} usa ${insumoId}, que no existe`);
      assert.ok(cantidad > 0, `${producto.id}: cantidad de ${insumoId} debe ser mayor que 0`);
    }
  }
});

test('cada insumo tiene costo, unidad de compra y factor de rendimiento', () => {
  for (const insumo of insumos) {
    assert.ok(insumo.costo > 0, `${insumo.id} sin costo`);
    assert.ok(insumo.compra?.cantidad > 0, `${insumo.id} sin unidad de compra`);
    assert.ok(insumo.factorRendimiento >= 1, `${insumo.id}: factorRendimiento debe ser 1 o más`);
    assert.ok(['bota', 'proximo'].includes(insumo.destino), `${insumo.id}: destino inválido`);
  }
});

test('no hay id repetidos', () => {
  assert.equal(idsInsumos.size, insumos.length);
  assert.equal(idsProductos.size, productos.length);
});

test('cada tipo de evento tiene sus productos, sus ventas en pesos y rangos válidos', () => {
  for (const tipo of negocio.tiposEvento) {
    assert.ok(tipo.productos.length > 0, `${tipo.nombre} sin productos`);
    for (const productoId of tipo.productos) assert.ok(idsProductos.has(productoId), `${tipo.nombre}: ${productoId} no existe`);
    assert.ok(tipo.ventasMin > 0 && tipo.ventasMin <= tipo.ventasMax, `${tipo.nombre}: ventas mín. y máx. inválidas`);
    for (const [productoId, { min, max }] of Object.entries(tipo.rangos)) {
      assert.ok(tipo.productos.includes(productoId), `${tipo.nombre}: rango de ${productoId}, que no es del tipo`);
      assert.ok(min <= max, `${tipo.nombre}: ${productoId} tiene mín > máx`);
    }
  }
});

test('cada producto dice cuánto se vende: mucho, normal o poco', () => {
  for (const producto of productos) {
    assert.ok(['mucho', 'normal', 'poco'].includes(producto.popularidad), `${producto.id}: popularidad inválida`);
  }
});

test('hay 15 eventos pasados, todos cerrados y de un tipo que existe', () => {
  const tipos = new Set(negocio.tiposEvento.map((tipo) => tipo.nombre));
  assert.equal(eventosPasados.length, 15);
  for (const { evento } of eventosPasados) {
    assert.equal(evento.estado, 'cerrado');
    assert.ok(tipos.has(evento.tipo), `${evento.id}: tipo ${evento.tipo} no existe`);
    assert.ok(['baja', 'media', 'alta'].includes(evento.asistencia));
  }
});

test('las ventas tienen el formato de Caja y cobran el precio del evento', () => {
  for (const { evento, ventas } of eventosPasados) {
    assert.ok(ventas.length > 0, `${evento.id} sin ventas`);
    for (const venta of ventas) {
      assert.equal(venta.eventoId, evento.id);
      assert.ok(['ventanilla', 'whatsapp'].includes(venta.canal));
      assert.ok(['efectivo', 'tarjeta', 'transferencia'].includes(venta.medioPago));
      assert.ok(venta.nombre, 'el nombre es obligatorio');
      for (const item of venta.items) {
        const delEvento = evento.productos.find((p) => p.productoId === item.productoId);
        assert.ok(delEvento, `${evento.id}: vende ${item.productoId}, que no está en el evento`);
        assert.equal(item.precio, delEvento.precio, 'debe cobrar el precio del evento');
      }
      assert.equal(venta.total, venta.items.reduce((suma, i) => suma + i.precio * i.cantidad, 0));
    }
  }
});

test('las ventas ocurren dentro del horario del evento', () => {
  for (const { evento, ventas } of eventosPasados) {
    const inicio = new Date(`${evento.fecha}T${evento.horaInicio}:00-03:00`);
    const fin = new Date(`${evento.fecha}T${evento.horaFin}:00-03:00`);
    for (const venta of ventas) {
      const hora = new Date(venta.hora);
      assert.ok(hora >= inicio && hora <= fin, `${evento.id}: venta #${venta.numero} fuera de horario`);
    }
  }
});

test('lo agotado no se vuelve a vender después de agotarse', () => {
  for (const { ventas, agotamientos } of eventosPasados) {
    for (const { productoId, hora } of agotamientos) {
      const despues = ventas.filter((v) => v.hora > hora && v.items.some((i) => i.productoId === productoId));
      assert.equal(despues.length, 0, `${productoId} se vendió después de agotarse`);
    }
  }
});

test('siempre da los mismos datos (azar con semilla)', async () => {
  const otraVez = await import(`./eventos-pasados.js?otra-vez=${Date.now()}`);
  assert.deepEqual(otraVez.eventosPasados, eventosPasados);
});

test('cada evento tiene su cierre: total vendido, sobrantes que no son negativos y solo insumos clave', () => {
  const clave = new Set(listaInsumos.filter((insumo) => insumo.clave).map((insumo) => insumo.id));
  for (const { evento, ventas, cierre } of eventosPasados) {
    assert.equal(cierre.eventoId, evento.id);
    assert.equal(cierre.totalVendido, ventas.reduce((suma, venta) => suma + venta.total, 0));
    assert.ok(cierre.mermas.length > 0, `${evento.id} sin conteo de cierre`);
    for (const merma of cierre.mermas) {
      assert.ok(clave.has(merma.insumoId), `${evento.id}: ${merma.insumoId} no es insumo clave`);
      assert.ok(merma.sobrante >= 0, `${evento.id}: sobrante negativo de ${merma.insumoId}`);
      assert.equal(merma.operacional, merma.inicial - merma.vendido - merma.sobrante);
    }
    assert.equal(cierre.ganancia, cierre.totalVendido - cierre.costoVendido - cierre.costoMermas);
  }
});
