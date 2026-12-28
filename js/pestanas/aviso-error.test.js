// Pruebas de js/pestanas/aviso-error.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tarjetaDeError, textoNoSeGuardo } from './aviso-error.js';
import { errorConCodigo } from '../logica/cuenta.js';

test('sin internet y sin copia: explica qué hacer y deja reintentar', () => {
  const tarjeta = tarjetaDeError(errorConCodigo('sin-copia'));
  assert.match(tarjeta, /No se pudieron leer tus datos/);
  assert.match(tarjeta, /conéctate una vez/);
  assert.match(tarjeta, /No se borró nada/);
  assert.match(tarjeta, /data-reintentar/);
});

test('una falla del programa no se confunde con un problema de los datos', () => {
  const tarjeta = tarjetaDeError(new TypeError('x is undefined'));
  assert.match(tarjeta, /Esta pantalla tuvo un problema/);
  assert.doesNotMatch(tarjeta, /tus datos/);
});

test('al guardar: habla de la cuenta solo si el problema es de la cuenta', () => {
  assert.match(textoNoSeGuardo(errorConCodigo('sin-conexion')), /No hay conexión con tu cuenta/);
  assert.match(textoNoSeGuardo(new Error('localStorage')), /incógnito/);
});
