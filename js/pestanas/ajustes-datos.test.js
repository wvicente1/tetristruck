// Pruebas de js/pestanas/ajustes-datos.js. Se corren con: node --test
// Node no tiene localStorage (es del navegador), así que se usa uno falso que guarda en memoria.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { negocio as negocioDeEjemplo } from '../../datos-simulados/negocio.js';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => (guardado.has(clave) ? guardado.get(clave) : null),
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
};

const {
  existeNegocio, leerNegocio, guardarNegocio, leerContrasena, guardarContrasena, leerModo, guardarModo,
} = await import('./ajustes-datos.js');

beforeEach(() => guardado.clear());

test('sin nada guardado, el negocio parte de una copia del de ejemplo', async () => {
  assert.equal(await existeNegocio(), false);
  const negocio = await leerNegocio();
  assert.deepEqual(negocio, negocioDeEjemplo);
  negocio.tiposEvento[0].nombre = 'Otro';
  negocio.tiposEvento[0].productos.length = 0;
  assert.equal(negocioDeEjemplo.tiposEvento[0].nombre, 'Feria');
  assert.ok(negocioDeEjemplo.tiposEvento[0].productos.length > 0);
  assert.equal(guardado.size, 0);   // leer no guarda nada
});

test('guardarNegocio solo escribe tetristruck-negocio y leerNegocio lo devuelve', async () => {
  const negocio = { ...structuredClone(negocioDeEjemplo), nombre: 'Prueba', horario: { inicio: '12:00', fin: '20:00' } };
  await guardarNegocio(negocio);
  assert.deepEqual([...guardado.keys()], ['tetristruck-negocio']);
  assert.equal(await existeNegocio(), true);
  assert.deepEqual(await leerNegocio(), negocio);
});

test('un negocio dañado vuelve al de ejemplo', async () => {
  for (const dato of ['{no es json', '{}', 'null']) {
    guardado.set('tetristruck-negocio', dato);
    assert.equal(await existeNegocio(), false);
    assert.deepEqual(await leerNegocio(), negocioDeEjemplo);
  }
});

test('contraseña: se guarda solo sal y hash; dañada o ausente es null', async () => {
  assert.equal(await leerContrasena(), null);
  await guardarContrasena({ sal: 'aa', hash: 'bb', texto: 'no debe guardarse' });
  assert.deepEqual(JSON.parse(guardado.get('tetristruck-contrasena')), { sal: 'aa', hash: 'bb' });
  assert.deepEqual(await leerContrasena(), { sal: 'aa', hash: 'bb' });
  guardado.set('tetristruck-contrasena', '{roto');
  assert.equal(await leerContrasena(), null);
});

test('modo: parte en dueño y se guarda como texto simple', () => {
  assert.equal(leerModo(), 'dueno');
  guardarModo('operacion');
  assert.equal(guardado.get('tetristruck-modo'), 'operacion');
  assert.equal(leerModo(), 'operacion');
  guardarModo('cualquier cosa');
  assert.equal(leerModo(), 'dueno');
});
