// Pruebas de js/logica/inventario.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productos, insumos } from '../../datos-simulados/catalogo.js';
import {
  productosQueUsan, revisarInsumo, diferenciaDeBodega, eventosConCarga, eventoPorDefecto,
  checklistDesdeCarga, revisarChecklist, stockInicialDesdeChecklist, movimientosAlConfirmar,
  movimientosAlDeshacer, sePuedeConfirmar, sePuedeDeshacer, conCargaConfirmada, sinCargaConfirmada,
} from './inventario.js';

function insumoValido(cambios = {}) {
  return {
    id: 'pepinillo', nombre: 'Pepinillo', unidad: 'g', costo: 5, compra: { nombre: 'frasco de 500 g', cantidad: 500 },
    factorRendimiento: 1, clave: false, destino: 'proximo', ...cambios,
  };
}

// ---------- Insumos ----------

test('productosQueUsan encuentra los productos que llevan el insumo', () => {
  const conPalta = productosQueUsan('palta', productos).map((p) => p.id);
  assert.ok(conPalta.includes('completo-italiano'));
  assert.deepEqual(productosQueUsan('no-existe', productos), []);
});

test('todos los insumos del catálogo pasan la revisión', () => {
  for (const insumo of insumos) assert.deepEqual(revisarInsumo(insumo, insumos), [], insumo.id);
});

test('revisarInsumo acepta un insumo nuevo bien escrito, con o sin días que dura', () => {
  assert.deepEqual(revisarInsumo(insumoValido(), insumos), []);
  assert.deepEqual(revisarInsumo(insumoValido({ duraDias: 3 }), insumos), []);
});

test('revisarInsumo avisa cada campo que falta o está mal', () => {
  const errores = revisarInsumo({
    id: 'x', nombre: ' ', unidad: '', costo: -1, compra: { nombre: '', cantidad: 0 },
    factorRendimiento: 0.9, destino: 'regalar', duraDias: 1.5,
  }, insumos);
  assert.equal(errores.length, 8);
});

test('revisarInsumo no deja repetir el nombre de otro insumo, sin importar mayúsculas', () => {
  const errores = revisarInsumo(insumoValido({ nombre: 'palta ' }), insumos);
  assert.equal(errores.length, 1);
  assert.match(errores[0], /Ya existe/);
  // El mismo insumo sí puede guardar su propio nombre.
  const palta = insumos.find((i) => i.id === 'palta');
  assert.deepEqual(revisarInsumo(palta, insumos), []);
});

// ---------- Bodega ----------

test('diferenciaDeBodega da lo que hay que sumar o restar', () => {
  assert.equal(diferenciaDeBodega(6, 10), 4);
  assert.equal(diferenciaDeBodega(6, 2), -4);
  assert.equal(diferenciaDeBodega(undefined, 5), 5);
});

// ---------- Confirmar carga ----------

const elegida = [
  { insumoId: 'vienesa', cantidad: 10 },
  { insumoId: 'palta', cantidad: 600 },
];

test('eventosConCarga deja solo los eventos con carga elegida', () => {
  const eventos = [{ id: 'a' }, { id: 'b', carga: { elegida: [] } }, { id: 'c', carga: { elegida } }];
  assert.deepEqual(eventosConCarga(eventos).map((e) => e.id), ['c']);
});

test('eventoPorDefecto prefiere el próximo sin cargar, y si todo pasó, el último', () => {
  const eventos = [
    { id: 'pasado', fecha: '2026-12-01' },
    { id: 'cargado', fecha: '2026-12-26', cargaConfirmadaEn: '2026-12-25T10:00:00.000Z' },
    { id: 'pendiente', fecha: '2026-12-28' },
  ];
  assert.equal(eventoPorDefecto(eventos, '2026-12-24').id, 'pendiente');
  assert.equal(eventoPorDefecto(eventos.slice(0, 2), '2026-12-24').id, 'cargado');
  assert.equal(eventoPorDefecto(eventos, '2027-01-10').id, 'pendiente');
  assert.equal(eventoPorDefecto([], '2026-12-24'), null);
});

test('el checklist parte de lo elegido, sin nada marcado', () => {
  assert.deepEqual(checklistDesdeCarga(elegida), [
    { insumoId: 'vienesa', cantidad: 10, subido: false },
    { insumoId: 'palta', cantidad: 600, subido: false },
  ]);
});

test('con todo marcado y bodega suficiente, se puede confirmar', () => {
  const checklist = checklistDesdeCarga(elegida).map((item) => ({ ...item, subido: true }));
  const { problemas, faltantes } = revisarChecklist(checklist, { vienesa: 20, palta: 600 });
  assert.deepEqual(problemas, []);
  assert.deepEqual(faltantes, []);
});

test('si falta marcar algo, no se puede confirmar', () => {
  const { problemas } = revisarChecklist(checklistDesdeCarga(elegida), { vienesa: 20, palta: 600 });
  assert.equal(problemas.length, 2);
});

test('si la bodega no alcanza, avisa cuánto hay y no deja confirmar', () => {
  const checklist = [{ insumoId: 'vienesa', cantidad: 10, subido: true }];
  const { problemas, faltantes } = revisarChecklist(checklist, { vienesa: 6 });
  assert.deepEqual(faltantes, [{ insumoId: 'vienesa', pedido: 10, enBodega: 6 }]);
  assert.equal(problemas.length, 1);
});

test('un insumo en 0 no se lleva: no hace falta marcarlo ni tenerlo en bodega', () => {
  const checklist = [
    { insumoId: 'vienesa', cantidad: 10, subido: true },
    { insumoId: 'palta', cantidad: 0, subido: false },
  ];
  assert.deepEqual(revisarChecklist(checklist, { vienesa: 10 }).problemas, []);
});

test('no deja confirmar si todo quedó en 0 o si hay cantidades mal escritas', () => {
  const enCero = elegida.map(({ insumoId }) => ({ insumoId, cantidad: 0, subido: false }));
  assert.equal(revisarChecklist(enCero, {}).problemas.length, 1);
  const malEscrita = [{ insumoId: 'vienesa', cantidad: NaN, subido: true }];
  assert.equal(revisarChecklist(malEscrita, { vienesa: 10 }).problemas.length, 1);
});

test('stockInicial guarda lo cargado, también lo que quedó en 0', () => {
  const checklist = [
    { insumoId: 'vienesa', cantidad: 10, subido: true },
    { insumoId: 'palta', cantidad: 0, subido: false },
  ];
  assert.deepEqual(stockInicialDesdeChecklist(checklist), { vienesa: 10, palta: 0 });
});

test('al confirmar se descuenta lo cargado y al deshacer vuelve lo mismo', () => {
  const stockInicial = { vienesa: 10, palta: 0, tomate: 300 };
  assert.deepEqual(movimientosAlConfirmar(stockInicial), [
    { insumoId: 'vienesa', cantidad: -10 },
    { insumoId: 'tomate', cantidad: -300 },
  ]);
  assert.deepEqual(movimientosAlDeshacer(stockInicial), [
    { insumoId: 'vienesa', cantidad: 10 },
    { insumoId: 'tomate', cantidad: 300 },
  ]);
});

test('una carga confirmada no se puede confirmar otra vez; se puede deshacer si no hay cierre', () => {
  const evento = { id: 'e1', carga: { elegida } };
  assert.equal(sePuedeConfirmar(evento), true);
  assert.equal(sePuedeDeshacer(evento), false);

  const confirmado = conCargaConfirmada(evento, { vienesa: 10 }, new Date('2026-12-24T15:30:00Z'));
  assert.deepEqual(confirmado.stockInicial, { vienesa: 10 });
  assert.equal(confirmado.cargaConfirmadaEn, '2026-12-24T15:30:00.000Z');
  assert.equal(evento.stockInicial, undefined, 'no cambia el evento original');
  assert.equal(sePuedeConfirmar(confirmado), false);
  assert.equal(sePuedeDeshacer(confirmado), true);
  assert.equal(sePuedeDeshacer({ ...confirmado, cierre: {} }), false);
  assert.equal(sePuedeDeshacer({ ...confirmado, estado: 'en-curso' }), false);   // Caja ya lo inició
  assert.equal(sePuedeDeshacer({ ...confirmado, estado: 'cerrado' }), false);
});

test('deshacer borra stockInicial y cargaConfirmadaEn, y deja lo demás', () => {
  const confirmado = { id: 'e1', carga: { elegida }, stockInicial: { vienesa: 10 }, cargaConfirmadaEn: 'x' };
  assert.deepEqual(sinCargaConfirmada(confirmado), { id: 'e1', carga: { elegida } });
});
