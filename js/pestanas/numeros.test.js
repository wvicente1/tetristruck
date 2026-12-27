// Pruebas de los números escritos en Menú, Inventario y Contabilidad. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoANumero, numeroATexto } from './numeros.js';

test('textoANumero lee el punto de miles y la coma decimal', () => {
  const casos = {
    '5.000': 5000, '2.500': 2500, '2,5': 2.5, '2.5': 2.5, '1.250,5': 1250.5, '0,25': 0.25, ' 0 ': 0,
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.equal(textoANumero(texto), esperado, texto);
});

test('textoANumero da NaN si está vacío o no es un número', () => {
  for (const texto of ['', '  ', undefined, null, 'abc', '-5', '1,2,3']) {
    assert.ok(Number.isNaN(textoANumero(texto)), String(texto));
  }
});

test('un número mostrado en un campo se lee igual al guardar otra vez', () => {
  for (const numero of [0, 0.25, 1.1, 1.125, 2.5, 1250.5, 2500, 31500, 1234567.891]) {
    assert.equal(textoANumero(numeroATexto(numero)), numero, String(numero));
  }
  assert.equal(numeroATexto(NaN), '');
  assert.equal(numeroATexto(undefined), '');
});

test('los decimales se muestran con coma y no se confunden con el punto de miles', () => {
  const casos = [[0.125, '0,125'], [1.234, '1,234'], [1234.5, '1234,5']];
  for (const [numero, texto] of casos) {
    assert.equal(numeroATexto(numero), texto);
    assert.equal(textoANumero(texto), numero);
  }
  assert.equal(textoANumero('1.234'), 1234);   // con punto sí son miles
});
