// Pruebas de caja-numeros.js. Se corren con: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { leerPesos, leerCantidad, escribirCantidad } from './caja-numeros.js';

test('pesos: el punto separa miles', () => {
  assert.equal(leerPesos('30.000'), 30000);
  assert.equal(leerPesos('$1.250.000'), 1250000);
  assert.equal(leerPesos('30000'), 30000);
  assert.equal(leerPesos(''), 0);
});

test('cantidades: punto para miles y coma para decimales', () => {
  assert.equal(leerCantidad('31.500'), 31500);
  assert.equal(leerCantidad('31500'), 31500);
  assert.equal(leerCantidad('1,5'), 1.5);
  assert.equal(leerCantidad('1.234,5'), 1234.5);
  assert.equal(leerCantidad(''), 0);
});

test('cantidades: un punto que no separa miles es decimal', () => {
  assert.equal(leerCantidad('1.5'), 1.5);
  assert.equal(leerCantidad('0.250'), 0.25);
});

test('cantidades: lo que no es un número no se adivina', () => {
  for (const texto of ['abc', '-5', '1,2,3', '1.2.3']) assert.ok(Number.isNaN(leerCantidad(texto)), texto);
});

test('una cantidad escrita en el campo se vuelve a leer igual', () => {
  assert.equal(escribirCantidad(31500), '31.500');
  for (const cantidad of [0, 7, 999, 1000, 31500, 1234567, 1.5, 1234.25]) {
    assert.equal(leerCantidad(escribirCantidad(cantidad)), cantidad);
  }
});
