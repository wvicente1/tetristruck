// Pruebas de aviso-eventos.js y de lo que entrega js/datos.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const { textoEventosPorSubir } = await import('./aviso-eventos.js');
const datos = await import('../datos.js');
const eventosDatos = await import('../eventos-datos.js');

test('el aviso habla de uno o de varios eventos', () => {
  assert.equal(textoEventosPorSubir(1), '1 evento no está en tu cuenta');
  assert.equal(textoEventosPorSubir(3), '3 eventos no están en tu cuenta');
});

test('datos.js entrega los eventos de la cuenta y las funciones de la Cocina en vivo', () => {
  for (const nombre of ['leerEventos', 'leerEvento', 'guardarEvento', 'eliminarEvento', 'escucharEvento', 'escucharEnCurso']) {
    assert.equal(datos[nombre], eventosDatos[nombre], nombre);
  }
});
