// Pruebas de js/logica/compras.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  listaDeCompras, actualizarCompras, revisarPrecio, marcarComprado, marcarComprados, desmarcarComprado, resumenCompras,
  revisarDeshacer, esLaMismaCompra, conFormaDeCompra,
} from './compras.js';
import { insumos } from '../../datos-simulados/catalogo.js';

// Lo elegido en la carga: 68 panes, 5 kg de papas y 20 vasos.
const elegida = [
  { insumoId: 'panCompleto', cantidad: 68 },
  { insumoId: 'papas', cantidad: 5000 },
  { insumoId: 'vaso', cantidad: 20 },
];
const bodega = { papas: 2000, vaso: 30 };

test('lista de compras: resta la bodega y redondea a como se compra', () => {
  const compras = listaDeCompras(elegida, insumos, bodega);
  // Pan: 68 → 7 bolsas de 10 = 70 panes × $150 = $10.500.
  assert.deepEqual(compras[0], {
    insumoId: 'panCompleto', unidadesDeCompra: 7, cantidad: 70, costoEstimado: 10500,
    comprado: false, precio: null, fecha: null,
  });
  // Papas: faltan 5.000 − 2.000 = 3.000 g → 2 bolsas de 2,5 kg = 5.000 g × $1,2 = $6.000.
  assert.equal(compras[1].insumoId, 'papas');
  assert.equal(compras[1].unidadesDeCompra, 2);
  assert.equal(compras[1].cantidad, 5000);
  assert.equal(compras[1].costoEstimado, 6000);
});

test('lista de compras: lo que alcanza con la bodega no aparece', () => {
  const compras = listaDeCompras(elegida, insumos, bodega);
  assert.equal(compras.length, 2);
  assert.ok(!compras.some((compra) => compra.insumoId === 'vaso'));
});

test('marcar y desmarcar comprado no cambia la lista original', () => {
  const compras = listaDeCompras(elegida, insumos, bodega);
  const marcada = marcarComprado(compras, 0, 9800, '2027-01-08');
  assert.deepEqual(
    { comprado: marcada[0].comprado, precio: marcada[0].precio, fecha: marcada[0].fecha },
    { comprado: true, precio: 9800, fecha: '2027-01-08' },
  );
  assert.equal(compras[0].comprado, false);
  assert.equal(marcada[1].comprado, false);
  assert.deepEqual(desmarcarComprado(marcada, 0), compras);
});

test('marcar varias a la vez: cada una con su precio, sin tocar las demás', () => {
  const compras = [...listaDeCompras(elegida, insumos, bodega), { insumoId: 'otro', comprado: false, precio: null, fecha: null }];
  const marcadas = marcarComprados(compras, { 0: 9800, 1: 6500 }, '2027-01-08');
  assert.deepEqual(marcadas.map(({ comprado, precio }) => [comprado, precio]), [[true, 9800], [true, 6500], [false, null]]);
  assert.ok(compras.every(({ comprado }) => !comprado));
  assert.deepEqual(marcarComprados(compras, {}, '2027-01-08'), compras);
});

test('al volver a guardar la carga, lo comprado se conserva y lo pendiente se reemplaza', () => {
  const anteriores = marcarComprado(listaDeCompras(elegida, insumos, bodega), 0, 9800, '2027-01-08');
  // El pan ya entró a la bodega; ahora el dueño quiere 10 kg de papas.
  const nuevas = listaDeCompras(
    [{ insumoId: 'panCompleto', cantidad: 68 }, { insumoId: 'papas', cantidad: 10000 }],
    insumos, { ...bodega, panCompleto: 70 },
  );
  const compras = actualizarCompras(anteriores, nuevas);
  assert.equal(compras.length, 2);
  assert.equal(compras[0].insumoId, 'panCompleto');
  assert.equal(compras[0].comprado, true);
  assert.equal(compras[1].insumoId, 'papas');
  assert.equal(compras[1].unidadesDeCompra, 4);  // faltan 8.000 g → 4 bolsas de 2,5 kg
});

test('sin lista anterior, queda la nueva', () => {
  const nuevas = listaDeCompras(elegida, insumos, bodega);
  assert.deepEqual(actualizarCompras(undefined, nuevas), nuevas);
});

test('el precio debe ser un entero mayor que 0', () => {
  assert.equal(revisarPrecio(9800), '');
  assert.notEqual(revisarPrecio(0), '');
  assert.notEqual(revisarPrecio(Number.NaN), '');
  assert.notEqual(revisarPrecio(-5), '');
});

test('resumen: cuántos comprados, cuánto se pagó y cuánto falta (estimado)', () => {
  const compras = marcarComprado(listaDeCompras(elegida, insumos, bodega), 0, 9800, '2027-01-08');
  assert.deepEqual(resumenCompras(compras), {
    total: 2, comprados: 1, pagado: 9800, estimadoComprado: 10500, estimadoPendiente: 6000,
  });
  assert.deepEqual(resumenCompras(undefined), {
    total: 0, comprados: 0, pagado: 0, estimadoComprado: 0, estimadoPendiente: 0,
  });
});

test('deshacer una compra: solo si lo comprado sigue completo en la bodega', () => {
  const compra = { insumoId: 'panCompleto', cantidad: 70, comprado: true };
  assert.equal(revisarDeshacer(compra, 70), '');
  assert.equal(revisarDeshacer(compra, 95), '');
  assert.match(revisarDeshacer(compra, 2), /No se puede deshacer/);  // los panes ya subieron al camión
  assert.match(revisarDeshacer(compra, undefined), /No se puede deshacer/);
});

test('una compra que cambió en otra ventana no es la misma', () => {
  const vista = { insumoId: 'papas', cantidad: 5000, comprado: false };
  assert.equal(esLaMismaCompra(vista, { ...vista }), true);
  assert.equal(esLaMismaCompra(vista, { ...vista, comprado: true }), false);
  assert.equal(esLaMismaCompra(vista, { ...vista, insumoId: 'vaso' }), false);
  assert.equal(esLaMismaCompra(vista, undefined), false);
});

test('un insumo que no dice cómo se compra se compra de a una unidad', () => {
  const lista = conFormaDeCompra([
    { id: 'harina', unidad: 'g', costo: 1 },
    { id: 'pan', unidad: 'unid.', costo: 150, compra: { nombre: 'bolsa de 10', cantidad: 10 } },
  ]);
  assert.deepEqual(lista[0].compra, { nombre: 'g', cantidad: 1 });
  assert.equal(lista[1].compra.cantidad, 10);
  assert.equal(listaDeCompras([{ insumoId: 'harina', cantidad: 350 }], lista, {})[0].cantidad, 350);
});
