// Pruebas de la ayuda y la navegación. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AYUDA, NOMBRES } from './ayuda.js';
import { icono } from './iconos.js';

const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const pantallas = [...app.matchAll(/\{ id: '(\w+)', nombre:/g)].map(([, id]) => id);

test('todas las pantallas tienen ayuda, con respuestas cortas', () => {
  assert.equal(pantallas.length, 10);
  assert.deepEqual(Object.keys(AYUDA).sort(), [...pantallas].sort());
  for (const { pregunta, respuesta } of Object.values(AYUDA).flat()) {
    assert.match(pregunta, /^¿.+\?$/);
    assert.ok(respuesta.length <= 160, `muy larga (${respuesta.length}): ${respuesta}`);
  }
});

test('Ajustes llama a cada pantalla igual que la app', () => {
  const enLaApp = Object.fromEntries([...app.matchAll(/\{ id: '(\w+)', nombre: '([^']+)'/g)].map(([, id, nombre]) => [id, nombre]));
  assert.deepEqual(NOMBRES, enLaApp);
});

test('cada apartado está en un grupo de la barra, menos Ajustes (tiene su engranaje)', () => {
  const enGrupos = [...app.matchAll(/pestanas: \[([^\]]*)\]/g)].flatMap(([, ids]) => ids.match(/\w+/g));
  assert.deepEqual([...enGrupos, 'ajustes', 'cierre'].sort(), [...pantallas].sort());
});

test('los íconos que se usan existen', () => {
  const usados = [...app.matchAll(/icono: '(\w+)'/g)].map(([, nombre]) => nombre);
  for (const nombre of usados) assert.doesNotMatch(icono(nombre), /undefined/, nombre);
});
