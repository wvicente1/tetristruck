// Pruebas de sw.js y manifest.json. Se corren con: node --test
// sw.js no se puede importar (no es un módulo), así que se ejecuta con un navegador de mentira.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url));
const APP = 'https://ejemplo.cl/tetristruck/';
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';

// Carga sw.js. "red" reemplaza a internet: recibe la dirección y devuelve una respuesta.
function cargarSw(red = async () => new Response('nuevo'), copiasIniciales = {}) {
  const avisos = {};
  const cajas = new Map(Object.entries(copiasIniciales));
  const abrir = (nombre) => {
    if (!cajas.has(nombre)) cajas.set(nombre, new Map());
    const caja = cajas.get(nombre);
    return {
      match: async (url) => caja.get(url)?.clone(),
      put: async (url, respuesta) => { caja.set(url, respuesta); },
      addAll: async (pedidos) => { for (const p of pedidos) caja.set(p.url, await red(p.url)); },
    };
  };
  const entorno = vm.createContext({
    URL, Request, Response, Date, clearTimeout,
    setTimeout: (funcion, ms, dato) => setTimeout(funcion, ms / 100, dato),   // 3 segundos = 30 ms
    fetch: (pedido) => red(pedido.url ?? pedido),
    caches: {
      open: async (nombre) => abrir(nombre),
      keys: async () => [...cajas.keys()],
      delete: async (nombre) => cajas.delete(nombre),
    },
    self: {
      location: { href: `${APP}sw.js` },
      addEventListener: (nombre, funcion) => { avisos[nombre] = funcion; },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
  });
  vm.runInContext(leer('./sw.js').toString(), entorno);

  // Lanza un aviso del navegador y espera a que termine todo lo que dejó pendiente.
  async function avisar(nombre, datos = {}) {
    const pendientes = [];
    let respuesta;
    avisos[nombre]({
      ...datos,
      waitUntil: (promesa) => pendientes.push(promesa),
      respondWith: (promesa) => { respuesta = promesa; },
    });
    const resultado = await respuesta;
    await Promise.all(pendientes);
    return resultado;
  }
  const pedir = (url, method = 'GET') => avisar('fetch', { request: new Request(url, { method }) });
  const copias = () => [...(cajas.get(vm.runInContext('CACHE', entorno)) ?? new Map()).keys()];
  return { queHacer: entorno.queHacer, avisar, pedir, copias, cajas };
}

const sinInternet = async () => { throw new TypeError('Failed to fetch'); };

test('queHacer: archivos de la app, red primero', () => {
  const { queHacer } = cargarSw();
  for (const ruta of ['', 'index.html', '?modo=operacion', 'css/estilos.css', 'js/app.js', 'iconos/icono-192.png', 'manifest.json']) {
    assert.equal(queHacer(APP + ruta, 'GET'), 'red-primero', ruta);
  }
});

test('queHacer: SDK de Firebase, caché primero', () => {
  assert.equal(cargarSw().queHacer(SDK, 'GET'), 'cache-primero');
});

test('queHacer: todo lo demás no se toca', () => {
  const { queHacer } = cargarSw();
  for (const url of [
    'https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel',
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup',
    'https://securetoken.googleapis.com/v1/token',
    'https://tetristruck.firebaseapp.com/__/auth/handler',
    `${APP}__/auth/handler`,
    'https://apis.google.com/js/api.js',
    'https://accounts.google.com/o/oauth2/auth',
    'https://www.gstatic.com/otra-cosa.js',
    'https://wa.me/56900000000',
    'https://ejemplo.cl/otra-app/index.html',
  ]) assert.equal(queHacer(url, 'GET'), 'no-tocar', url);
  assert.equal(queHacer(`${APP}js/app.js`, 'POST'), 'no-tocar');
  assert.equal(queHacer(SDK, 'POST'), 'no-tocar');
});

test('con internet se ve la versión nueva y se actualiza la copia', async () => {
  let version = 'uno';
  let hayRed = true;
  const { pedir } = cargarSw(async () => (hayRed ? new Response(version) : sinInternet()));
  assert.equal(await (await pedir(`${APP}js/app.js`)).text(), 'uno');
  version = 'dos';
  assert.equal(await (await pedir(`${APP}js/app.js`)).text(), 'dos');
  hayRed = false;
  assert.equal(await (await pedir(`${APP}js/app.js`)).text(), 'dos');
});

test('sin internet, index.html y "?" usan la misma copia de la página', async () => {
  let hayRed = true;
  const { avisar, pedir } = cargarSw(async (url) => (hayRed ? new Response(url) : sinInternet()));
  await avisar('install');
  hayRed = false;
  for (const ruta of ['', 'index.html', '?modo=operacion']) {
    assert.equal(await (await pedir(APP + ruta)).text(), APP);
  }
});

test('un 404 llega a la app, pero no se guarda', async () => {
  const { pedir, copias } = cargarSw(async () => new Response('no está', { status: 404 }));
  assert.equal((await pedir(`${APP}js/firebase-config.js`)).status, 404);
  assert.deepEqual(copias(), []);
});

test('sin internet y sin copia, falla como siempre', async () => {
  await assert.rejects(cargarSw(sinInternet).pedir(`${APP}js/firebase-config.js`));
});

test('si la red tarda, usa la copia; si no hay copia, espera', async () => {
  let demora = 0;
  const { pedir } = cargarSw(async () => {
    const texto = demora ? 'lenta' : 'rápida';
    await new Promise((listo) => { setTimeout(listo, demora); });
    return new Response(texto);
  });
  await pedir(`${APP}js/app.js`);
  demora = 200;
  assert.equal(await (await pedir(`${APP}js/app.js`)).text(), 'rápida');
  assert.equal(await (await pedir(`${APP}js/otro.js`)).text(), 'lenta');
});

test('el SDK se baja una sola vez', async () => {
  let bajadas = 0;
  const { pedir } = cargarSw(async () => { bajadas += 1; return new Response('sdk'); });
  await pedir(SDK);
  await pedir(SDK);
  assert.equal(bajadas, 1);
});

test('guarda lo que la página ya cargó: app y SDK, nada más', async () => {
  const { avisar, copias } = cargarSw(async (url) => (
    url.endsWith('firebase-config.js') ? new Response('', { status: 404 }) : new Response('ok')
  ));
  const urls = [`${APP}js/pestanas/caja.js`, SDK, `${APP}js/firebase-config.js`,
    'https://firestore.googleapis.com/x', 'https://apis.google.com/js/api.js'];
  await avisar('message', { data: { tipo: 'guardar', urls } });
  assert.deepEqual(copias().sort(), [`${APP}js/pestanas/caja.js`, SDK].sort());
});

test('al activarse borra solo las copias antiguas de TetrisTruck', async () => {
  const { avisar, cajas } = cargarSw(undefined, { 'tetristruck-v0': new Map(), 'otra-app': new Map() });
  await avisar('install');
  await avisar('activate');
  assert.ok(!cajas.has('tetristruck-v0'));
  assert.ok(cajas.has('otra-app'));
  assert.equal(cajas.size, 2);
});

test('manifest.json: cada ícono existe, es PNG y mide lo que dice', () => {
  const manifiesto = JSON.parse(leer('./manifest.json'));
  assert.deepEqual(manifiesto.icons.map((icono) => icono.purpose), ['any', 'any', 'maskable']);
  for (const { src, sizes } of manifiesto.icons) {
    const png = leer(`./${src}`);
    assert.equal(png.toString('latin1', 1, 4), 'PNG', src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);   // ancho y alto
  }
});
