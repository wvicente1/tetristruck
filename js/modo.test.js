// Pruebas de js/modo.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modoInicial, direccionSinModo } from './modo.js';

test('el modo parte del guardado, y "?modo=operacion" manda', () => {
  assert.equal(modoInicial('', 'dueno'), 'dueno');
  assert.equal(modoInicial('', 'operacion'), 'operacion');
  assert.equal(modoInicial('?modo=operacion', 'dueno'), 'operacion');
  // La dirección no sirve para saltarse la contraseña.
  assert.equal(modoInicial('?modo=dueno', 'operacion'), 'operacion');
});

test('al volver a dueño se saca el modo de la dirección, sin perder lo demás', () => {
  assert.equal(direccionSinModo('http://localhost:8000/?modo=operacion#caja'), 'http://localhost:8000/#caja');
  assert.equal(direccionSinModo('http://localhost:8000/?simulador&modo=operacion#cocina'), 'http://localhost:8000/?simulador=#cocina');
});
