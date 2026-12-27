// Pruebas de js/pestanas/caja-dibujos.js. Se corren con: node --test
// Comprueban que cada producto recibe el dibujo que le toca SOLO por su nombre.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dibujoProducto } from './caja-dibujos.js';

const dibujo = (nombre, categoria = 'Otra') => dibujoProducto({ id: 'producto-x', nombre, categoria });
const GENERICOS = ['Bebidas', 'Dulces', 'Comida'].map((categoria) => dibujo('zzz', categoria));

// Carta de cafetería (fotos de Matias, 24-12-2026).
const CARTA_CAFETERIA = [
  'Bebida coreana (con boba)', 'Matcha', 'Limonada', 'Granizado pequeño', 'Granizado grande', 'Ice coffe',
  'Ice latte', 'Ice Latte + sirup + chantilly', 'Expresso', 'Americano', 'Latte', 'Capuccino', 'Té',
  'Churro español (6 unidades)', 'Churro relleno manjar', 'Algodón azúcar varilla', 'Algodón azúcar pote',
  'Algodón azúcar luces', 'Pop-corn pequeño', 'Pop-corn mediano', 'Pop-corn grande',
  'Helado simple (1 bola)', 'Helado doble (2 bolas)', 'Toppings',
];

test('cada producto de la carta de cafetería tiene su propio dibujo, sin repetirse', () => {
  const dibujos = CARTA_CAFETERIA.map((nombre) => dibujo(nombre));
  for (const [i, svg] of dibujos.entries()) {
    assert.ok(svg, `${CARTA_CAFETERIA[i]} no tiene dibujo`);
    assert.ok(!GENERICOS.includes(svg), `${CARTA_CAFETERIA[i]} sale con el genérico`);
    assert.ok(!/NaN|undefined|null/.test(svg), `${CARTA_CAFETERIA[i]} tiene un dato malo`);
  }
  assert.equal(new Set(dibujos).size, dibujos.length);
});

test('manda el nombre y no el id: si el dueño cambia el nombre, cambia el dibujo', () => {
  const renombrado = dibujoProducto({ id: 'completo-italiano', nombre: 'Matcha', categoria: 'Comida' });
  assert.equal(renombrado, dibujo('Matcha'));
});

test('las bebidas toman el color de la fruta', () => {
  assert.notEqual(dibujo('Bebida coreana mango'), dibujo('Bebida coreana uva'));
  assert.notEqual(dibujo('Bebida coreana limonada azul'), dibujo('Limonada'));
  assert.notEqual(dibujo('Granizado grande de naranja'), dibujo('Granizado grande de sandía'));
});

test('una bebida helada no es un helado, y un helado de café sí', () => {
  assert.equal(dibujo('Café helado'), dibujo('Ice coffee'));
  assert.equal(dibujo('Latte frío'), dibujo('Ice latte'));
  assert.equal(dibujo('Té helado'), dibujo('Ice tea'));
  assert.equal(dibujo('Helado de café'), dibujo('Helado'));
  assert.equal(dibujo('Helado de matcha'), dibujo('Helado'));
});

test('distintas formas de escribir lo mismo', () => {
  assert.equal(dibujo('Cabritas'), dibujo('Popcorn mediano'));
  assert.equal(dibujo('Espresso'), dibujo('Expresso'));
  assert.equal(dibujo('Capuchino'), dibujo('Capuccino'));
  assert.equal(dibujo('Coca Cola'), dibujo('Coca-Cola'));
});

test('lo que no se conoce usa el genérico de su categoría', () => {
  assert.equal(dibujo('Zapallín', 'Bebidas'), GENERICOS[0]);
  assert.equal(dibujo('Zapallín', 'Categoría inventada'), null);
});
