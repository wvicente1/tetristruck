// Las 4 funciones de js/eventos-datos.js tienen que hacer lo mismo que las de js/datos.js cuando no hay
// sesión. Por eso se corren las mismas pruebas de Vicente (datos.test.js), pero con las funciones nuevas.
// Se corre con: node --test

import * as modulos from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const CUATRO = ['leerEventos', 'leerEvento', 'guardarEvento', 'eliminarEvento'];

if (modulos.registerHooks) {
  modulos.registerHooks({
    load(url, contexto, seguir) {
      if (!url.endsWith('/js/datos.js')) return seguir(url, contexto);
      return { format: 'module', shortCircuit: true, source: `
        export { leerMenu, guardarMenu } from './pestanas/menu-datos.js';
        export { leerNegocio, guardarNegocio } from './pestanas/ajustes-datos.js';
        export { leerBodega, agregarStock } from './logica/stock.js';
        export { ${CUATRO.join(', ')} } from './eventos-datos.js';` };
    },
  });
  await import('./datos.test.js');
  test('de verdad se probaron las funciones de eventos-datos.js', async () => {
    const [datos, eventos] = [await import('./datos.js'), await import('./eventos-datos.js')];
    for (const nombre of CUATRO) assert.equal(datos[nombre], eventos[nombre]);
  });
}
