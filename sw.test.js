// Pruebas de sw.js y manifest.json. Se corren con: node --test
// sw.js no se puede importar (no es un módulo), así que se ejecuta con un navegador de mentira.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url));
const APP = 'https://ejemplo.cl/tetristruck/';   // app publicada: versiones completas
const LOCAL = 'http://localhost:8000/';          // mientras se programa: red primero
const BASE_SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const SDK = `${BASE_SDK}/firebase-app.js`;

const sinInternet = async () => { throw new TypeError('Failed to fetch'); };
const no404 = () => new Response('no está', { status: 404 });

// Carga sw.js. "red" reemplaza a internet: recibe la dirección y devuelve una respuesta.
// "cajas" son las copias guardadas en el dispositivo y "abiertas" los id de las páginas abiertas.
// Cargarlo de nuevo con las mismas cajas es como reiniciarlo: pierde solo sus variables.
function cargarSw(red = async () => new Response('nuevo'), { app = APP, cajas = new Map(), abiertas = new Set() } = {}) {
  const avisos = {};
  const abrir = (nombre) => {
    if (!cajas.has(nombre)) cajas.set(nombre, new Map());
    const caja = cajas.get(nombre);
    return {
      match: async (url) => caja.get(url)?.clone(),
      put: async (url, respuesta) => { caja.set(url, respuesta); },
      delete: async (url) => caja.delete(url),
      keys: async () => [...caja.keys()].map((url) => ({ url })),
      addAll: async (pedidos) => { for (const p of pedidos) caja.set(p.url, await red(p.url)); },
    };
  };
  const entorno = vm.createContext({
    URL, Request, Response, Date, clearTimeout, crypto, TextEncoder, TextDecoder, Uint8Array, AbortSignal,
    console: { info: () => {} },
    setTimeout: (funcion, ms, dato) => setTimeout(funcion, ms / 100, dato),   // 3 segundos = 30 ms
    fetch: async (pedido) => red(pedido.url ?? pedido),
    caches: {
      open: async (nombre) => abrir(nombre),
      keys: async () => [...cajas.keys()],
      delete: async (nombre) => cajas.delete(nombre),
    },
    self: {
      location: { href: `${app}sw.js` },
      addEventListener: (nombre, funcion) => { avisos[nombre] = funcion; },
      clients: { matchAll: async () => [...abiertas].map((id) => ({ id })) },
    },
  });
  vm.runInContext(leer('./sw.js').toString(), entorno);

  // Lanza un aviso del navegador. Entrega la respuesta y "detras": lo que sigue trabajando por detrás.
  async function lanzar(nombre, datos = {}) {
    const pendientes = [];
    let respuesta;
    avisos[nombre]({
      ...datos,
      waitUntil: (promesa) => pendientes.push(promesa),
      respondWith: (promesa) => { respuesta = promesa; },
    });
    return { respuesta: await respuesta, detras: Promise.all(pendientes) };
  }
  async function avisar(nombre, datos) {
    const { respuesta, detras } = await lanzar(nombre, datos);
    await detras;
    return respuesta;
  }
  const pedir = (url, method = 'GET', clientId = '') => avisar('fetch', { request: new Request(url, { method }), clientId });
  // Abre la app en una página nueva. Los id no se repiten, igual que en el navegador.
  async function navegar(ruta = '') {
    const id = `pagina-${crypto.randomUUID()}`;
    const request = { url: app + ruta, method: 'GET', mode: 'navigate' };
    const { respuesta, detras } = await lanzar('fetch', { request, clientId: '', resultingClientId: id });
    abiertas.add(id);
    const texto = async (archivo) => (await pedir(app + archivo, 'GET', id)).text();
    return { id, respuesta, detras, texto, cerrar: () => abiertas.delete(id) };
  }
  const instalar = async () => { await avisar('install'); await avisar('activate'); };
  const reiniciar = () => cargarSw(red, { app, cajas, abiertas });
  return { queHacer: entorno.queHacer, avisar, pedir, navegar, instalar, reiniciar, cajas };
}

// Una app chica con dos archivos que dependen entre sí. Entre la versión A y la B, datos.js cambia
// el nombre de lo que exporta y app.js lo pide con el nombre nuevo.
const appDePrueba = (version, otros = {}) => ({
  '': '<link rel="stylesheet" href="css/estilos.css"><link rel="manifest" href="manifest.json">'
    + '<script type="module" src="js/app.js"></script>',
  'css/estilos.css': 'body {}',
  'manifest.json': '{ "icons": [{ "src": "iconos/icono.png" }] }',
  'iconos/icono.png': 'png',
  'js/app.js': `import { leer${version} } from './datos.js';`,
  'js/datos.js': `export const leer${version} = 1;`,
  ...otros,
});

// Un servidor de mentira. Se le cambian los archivos, se cortan o se hace fallar.
function crearServidor(archivos = appDePrueba('A'), app = APP) {
  const servidor = { archivos, sdk: true, hayRed: true, cortado: null, estado: 200, alPedir: () => {}, pedidos: [] };
  servidor.red = async (url) => {
    const ruta = url.startsWith(app) ? url.slice(app.length) : url;
    servidor.pedidos.push(ruta);
    await servidor.alPedir(ruta);
    if (!servidor.hayRed || ruta === servidor.cortado) return sinInternet();
    if (url.startsWith(BASE_SDK)) return servidor.sdk ? new Response('sdk') : sinInternet();
    if (servidor.estado !== 200) return new Response('error del servidor', { status: servidor.estado });
    return ruta in servidor.archivos ? new Response(servidor.archivos[ruta]) : no404();
  };
  return servidor;
}

// Con qué versión (A, B...) funciona una página. Falla si app.js y datos.js no calzan.
async function versionDe(pagina) {
  const pide = (await pagina.texto('js/app.js')).match(/leer(\w)/)[1];
  const trae = (await pagina.texto('js/datos.js')).match(/leer(\w)/)[1];
  assert.equal(pide, trae, `mezcla: app.js es de la versión ${pide} y datos.js de la ${trae}`);
  return pide;
}

// Abre la app, espera la revisión por detrás, mira la versión y cierra.
async function abrirYCerrar(sw) {
  const pagina = await sw.navegar();
  const version = await versionDe(pagina);
  await pagina.detras;
  pagina.cerrar();
  return version;
}

const versionesGuardadas = ({ cajas }) => [...cajas.keys()].filter((nombre) => nombre.includes('-app-'));

async function appInstalada(archivos) {
  const servidor = crearServidor(archivos);
  const sw = cargarSw(servidor.red);
  await sw.instalar();
  return { servidor, sw };
}

test('queHacer: archivos de la app, SDK de Firebase y lo que no se toca', () => {
  const { queHacer } = cargarSw();
  for (const ruta of ['', 'index.html', '?modo=operacion', 'css/estilos.css', 'js/app.js', 'iconos/icono-192.png', 'manifest.json']) {
    assert.equal(queHacer(APP + ruta, 'GET'), 'app', ruta);
  }
  assert.equal(queHacer(SDK, 'GET'), 'sdk');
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

// ---------- App publicada: versiones completas ----------

test('basta una visita: después la app abre sin internet, también con "?" e index.html', async () => {
  const { servidor, sw } = await appInstalada();
  servidor.hayRed = false;
  for (const ruta of ['', 'index.html', '?modo=operacion']) {
    const pagina = await sw.navegar(ruta);
    assert.equal(await pagina.respuesta.text(), servidor.archivos['']);
    assert.equal(await versionDe(pagina), 'A');
    assert.equal(await pagina.texto('iconos/icono.png'), 'png');
  }
});

test('si cambian dos archivos y llega uno solo, sigue la versión antigua entera', async () => {
  const { servidor, sw } = await appInstalada();
  servidor.archivos = appDePrueba('B');
  servidor.cortado = 'js/datos.js';
  assert.equal(await abrirYCerrar(sw), 'A');
  assert.equal(await abrirYCerrar(sw), 'A');
  assert.equal(versionesGuardadas(sw).length, 1);
  servidor.cortado = null;   // vuelve la señal: esta apertura la descarga y la próxima la muestra
  assert.equal(await abrirYCerrar(sw), 'A');
  assert.equal(await abrirYCerrar(sw), 'B');
});

test('corte a mitad de la descarga: sigue la antigua, también sin internet, y después se reintenta', async () => {
  const { servidor, sw } = await appInstalada();
  servidor.archivos = appDePrueba('B');
  servidor.alPedir = (ruta) => { if (ruta === 'js/app.js') servidor.hayRed = false; };
  assert.equal(await abrirYCerrar(sw), 'A');
  assert.equal(await abrirYCerrar(sw), 'A');
  servidor.alPedir = () => {};
  servidor.hayRed = true;
  await abrirYCerrar(sw);
  assert.equal(await abrirYCerrar(sw), 'B');
});

test('un archivo nuevo entra solo a la versión, y uno que ya no se usa queda fuera', async () => {
  const conExtra = (nombre) => appDePrueba('A', {
    'js/app.js': `import { leerA } from './datos.js';\nimport {\n  algo, // comentario\n} from './${nombre}.js';`,
    'js/viejo.js': 'export const algo = 1;',
    'js/nuevo.js': 'export const algo = 2;',
  });
  const { servidor, sw } = await appInstalada(conExtra('viejo'));
  servidor.archivos = conExtra('nuevo');
  await abrirYCerrar(sw);
  servidor.hayRed = false;
  const pagina = await sw.navegar();
  assert.equal(await pagina.texto('js/nuevo.js'), 'export const algo = 2;');
  await assert.rejects(pagina.texto('js/viejo.js'));
});

test('si falta un archivo que la app necesita, la versión no está completa', async () => {
  const { servidor, sw } = await appInstalada();
  const { 'js/datos.js': _, ...incompleta } = appDePrueba('B');
  servidor.archivos = incompleta;
  await abrirYCerrar(sw);
  assert.equal(await abrirYCerrar(sw), 'A');
});

test('si se publica durante la descarga, no se guarda la mezcla', async () => {
  const { servidor, sw } = await appInstalada();
  // app.js y datos.js calzan, pero estilos.css alcanzó a bajar de la publicación anterior.
  servidor.archivos = appDePrueba('B', { 'css/estilos.css': 'uno' });
  servidor.alPedir = (ruta) => {
    if (ruta === 'js/datos.js') servidor.archivos = appDePrueba('B', { 'css/estilos.css': 'dos' });
  };
  assert.equal(await abrirYCerrar(sw), 'A');
  assert.equal(await abrirYCerrar(sw), 'A');
  assert.equal(versionesGuardadas(sw).length, 2, 'la segunda apertura ya la descargó entera');
  const pagina = await sw.navegar();
  assert.equal(await versionDe(pagina), 'B');
  assert.equal(await pagina.texto('css/estilos.css'), 'dos');
});

test('una página abierta sigue en su versión, aunque el service worker se reinicie', async () => {
  const { servidor, sw } = await appInstalada();
  const atendiendo = await sw.navegar();
  await atendiendo.detras;
  servidor.archivos = appDePrueba('B');
  await abrirYCerrar(sw);
  const despues = sw.reiniciar();
  const mismaPagina = { texto: async (ruta) => (await despues.pedir(APP + ruta, 'GET', atendiendo.id)).text() };
  assert.equal(await versionDe(mismaPagina), 'A');
  assert.equal(await versionDe(await despues.navegar()), 'B');   // al recargar o abrir otra, la nueva
  assert.equal(await versionDe(mismaPagina), 'A');
});

test('no borra la versión de una página abierta; la borra cuando se cierra', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { servidor, sw } = await appInstalada();
  const atendiendo = await sw.navegar();
  await atendiendo.detras;
  for (const version of ['B', 'C', 'D']) {
    servidor.archivos = appDePrueba(version);
    await abrirYCerrar(sw);
    t.mock.timers.tick(120000);
  }
  assert.equal(await abrirYCerrar(sw.reiniciar()), 'D');
  servidor.hayRed = false;
  assert.equal(await versionDe(atendiendo), 'A');
  assert.equal(versionesGuardadas(sw).length, 2, 'quedan la A (en uso) y la D (actual)');

  atendiendo.cerrar();
  t.mock.timers.tick(120000);
  assert.equal(await abrirYCerrar(sw), 'D');
  assert.equal(versionesGuardadas(sw).length, 1);
});

test('la revisión no atrasa la apertura, y hay una sola por apertura', async () => {
  const { servidor, sw } = await appInstalada();
  let soltar;
  servidor.alPedir = () => new Promise((listo) => { soltar = listo; });   // señal pegada
  const pagina = await sw.navegar();
  assert.equal(await versionDe(pagina), 'A');   // abre completa sin esperar a la red
  servidor.alPedir = () => {};
  soltar();
  await pagina.detras;

  servidor.pedidos = [];
  await abrirYCerrar(sw);
  assert.equal(servidor.pedidos.filter((ruta) => ruta === '').length, 1);
  servidor.pedidos = [];
  await pagina.texto('js/app.js');   // usar la app no revisa de nuevo
  assert.deepEqual(servidor.pedidos, []);
});

const CON_FIREBASE = {
  'js/datos.js': "export const leerA = 1;\nimport { conectar } from './firebase.js';",
  'js/firebase.js': `const SDK = '${BASE_SDK}';\nconst direccion = new URL('./firebase-config.js', import.meta.url);
    const extra = () => import('./extra.js'); export const conectar = () => import(\`\${SDK}/firebase-app.js\`);`,
  'js/extra.js': "import './del-extra.js';",
  'js/del-extra.js': 'extra',
};

test('sin firebase-config.js (404) la versión queda completa, con los import() dinámicos', async () => {
  const { servidor, sw } = await appInstalada(appDePrueba('A', CON_FIREBASE));
  const conRed = await sw.navegar();
  assert.equal((await sw.pedir(`${APP}js/firebase-config.js`, 'GET', conRed.id)).status, 404);
  servidor.hayRed = false;
  const pagina = await sw.navegar();
  assert.equal(await versionDe(pagina), 'A');
  assert.equal(await pagina.texto('js/del-extra.js'), 'extra');
  await assert.rejects(pagina.texto('js/firebase-config.js'));   // como hoy: error de red
  assert.ok(!servidor.pedidos.includes(SDK), 'sin configuración no se bajan las librerías');
});

test('con firebase-config.js, la app abre sin internet con las librerías de Firebase', async () => {
  const { servidor, sw } = await appInstalada(appDePrueba('A', { ...CON_FIREBASE, 'js/firebase-config.js': 'config' }));
  servidor.hayRed = false;
  const pagina = await sw.navegar();
  assert.equal(await pagina.texto('js/firebase-config.js'), 'config');
  for (const parte of ['app', 'auth', 'firestore']) {
    assert.equal(await (await sw.pedir(`${BASE_SDK}/firebase-${parte}.js`, 'GET', pagina.id)).text(), 'sdk');
  }
});

test('si las librerías de Firebase no se pueden bajar, la versión igual queda completa', async () => {
  const servidor = crearServidor(appDePrueba('A', { ...CON_FIREBASE, 'js/firebase-config.js': 'config' }));
  servidor.sdk = false;
  const sw = cargarSw(servidor.red);
  await sw.instalar();
  servidor.hayRed = false;
  assert.equal(await abrirYCerrar(sw), 'A');
});

test('error 503: con copia se usa la copia, y no se guarda el error', async () => {
  const { servidor, sw } = await appInstalada();
  servidor.estado = 503;
  assert.equal(await abrirYCerrar(sw), 'A');
  servidor.estado = 200;
  assert.equal(await abrirYCerrar(sw), 'A');
});

test('error 503 sin copia: se muestra la respuesta del servidor', async () => {
  const servidor = crearServidor();
  servidor.estado = 503;
  const sw = cargarSw(servidor.red);
  await assert.rejects(sw.avisar('install'));
  assert.equal((await sw.navegar()).respuesta.status, 503);
  assert.deepEqual(versionesGuardadas(sw), []);
});

test('una página que abrió desde internet, sin versión guardada, no pasa a copias a medio camino', async () => {
  const { servidor, sw } = await appInstalada();
  for (const nombre of sw.cajas.keys()) sw.cajas.delete(nombre);   // el navegador borró las copias
  const pagina = await sw.navegar();
  await pagina.detras;
  servidor.archivos = appDePrueba('B');
  assert.equal(await versionDe(pagina), 'B');
});

test('paso desde v1: no borra sus copias hasta tener la versión completa, y rescata el SDK', async () => {
  const cajas = new Map([
    ['tetristruck-v1', new Map([[`${APP}js/app.js`, new Response('viejo')], [SDK, new Response('sdk de v1')]])],
    ['otra-app', new Map()],
  ]);
  const servidor = crearServidor();
  const sw = cargarSw(servidor.red, { cajas });
  servidor.cortado = 'js/datos.js';
  await assert.rejects(sw.avisar('install'));   // se cortó: el navegador deja a v1 trabajando
  assert.equal(cajas.get('tetristruck-v1').size, 2);
  servidor.cortado = null;
  await sw.avisar('install');
  assert.ok(cajas.has('tetristruck-v1'), 'instalada, pero v1 sigue en uso');
  await sw.avisar('activate');
  assert.ok(!cajas.has('tetristruck-v1'));
  assert.ok(cajas.has('otra-app'));
  servidor.hayRed = false;
  assert.equal(await abrirYCerrar(sw), 'A');
  assert.equal(await (await sw.pedir(SDK)).text(), 'sdk de v1');
});

test('la app de verdad: la lista sale completa y abre sin internet', async () => {
  const tipoDe = (ruta) => (ruta === '' ? 'index.html' : ruta);
  let hayRed = true;
  const red = async (url) => {
    const ruta = tipoDe(url.slice(APP.length));
    if (!hayRed) return sinInternet();
    // firebase-config.js es privado y no está en todos los computadores: aquí siempre falta.
    if (!url.startsWith(APP) || ruta === 'js/firebase-config.js' || !existsSync(new URL(ruta, import.meta.url))) return no404();
    return new Response(leer(`./${ruta}`));
  };
  const sw = cargarSw(red);
  await sw.instalar();
  hayRed = false;
  const [nombre] = versionesGuardadas(sw);
  const guardados = [...sw.cajas.get(nombre).keys()].map((url) => url.slice(APP.length));
  assert.ok(guardados.includes('css/estilos.css'));
  assert.ok(guardados.includes('iconos/icono-192.png'));
  assert.ok(!guardados.includes('sw.js'));

  // Las pantallas que importa app.js, y todo lo que nombre cualquier archivo guardado después de "from".
  const pantallas = readdirSync(new URL('./js/pestanas/', import.meta.url)).filter((archivo) => (
    leer('./js/app.js').includes(`./pestanas/${archivo}'`)));
  assert.ok(pantallas.length >= 10);
  for (const archivo of pantallas) assert.ok(guardados.includes(`js/pestanas/${archivo}`), archivo);
  for (const archivo of guardados.filter((ruta) => ruta.endsWith('.js'))) {
    for (const [, ruta] of leer(`./${archivo}`).toString().matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const pedido = new URL(ruta, APP + archivo).href.slice(APP.length);
      assert.ok(guardados.includes(pedido), `${archivo} pide ${pedido}`);
    }
  }
});

// ---------- localhost: red primero ----------

test('localhost: se ve el cambio al recargar una vez, y sin internet queda la copia', async () => {
  const servidor = crearServidor(appDePrueba('A'), LOCAL);
  const sw = cargarSw(servidor.red, { app: LOCAL });
  await sw.instalar();
  assert.equal(await versionDe(await sw.navegar()), 'A');
  servidor.archivos = appDePrueba('B');
  assert.equal(await versionDe(await sw.navegar()), 'B');
  servidor.hayRed = false;
  assert.equal(await versionDe(await sw.navegar('?modo=operacion')), 'B');
  assert.deepEqual(versionesGuardadas(sw), []);
});

test('localhost: con error 503 usa la copia; sin copia, muestra la respuesta del servidor', async () => {
  const servidor = crearServidor(appDePrueba('A'), LOCAL);
  const { pedir, cajas } = cargarSw(servidor.red, { app: LOCAL });
  await pedir(`${LOCAL}js/app.js`);
  servidor.estado = 503;
  const respuesta = await pedir(`${LOCAL}js/app.js`);
  assert.equal(respuesta.status, 200);
  assert.equal(await respuesta.text(), servidor.archivos['js/app.js']);
  assert.equal((await pedir(`${LOCAL}js/otro.js`)).status, 503);
  assert.deepEqual([...cajas.get('tetristruck-v2').keys()], [`${LOCAL}js/app.js`]);
});

test('localhost: un 404 llega a la app, pero no se guarda', async () => {
  const { pedir, cajas } = cargarSw(async () => no404(), { app: LOCAL });
  assert.equal((await pedir(`${LOCAL}js/firebase-config.js`)).status, 404);
  assert.equal(cajas.get('tetristruck-v2')?.size ?? 0, 0);
});

test('localhost: sin internet y sin copia, falla como siempre', async () => {
  await assert.rejects(cargarSw(sinInternet, { app: LOCAL }).pedir(`${LOCAL}js/firebase-config.js`));
});

test('localhost: si la red tarda, usa la copia; si no hay copia, espera', async () => {
  let demora = 0;
  const { pedir } = cargarSw(async () => {
    const texto = demora ? 'lenta' : 'rápida';
    await new Promise((listo) => { setTimeout(listo, demora); });
    return new Response(texto);
  }, { app: LOCAL });
  await pedir(`${LOCAL}js/app.js`);
  demora = 200;
  assert.equal(await (await pedir(`${LOCAL}js/app.js`)).text(), 'rápida');
  assert.equal(await (await pedir(`${LOCAL}js/otro.js`)).text(), 'lenta');
});

// ---------- SDK de Firebase y manifest ----------

test('el SDK se baja una sola vez', async () => {
  let bajadas = 0;
  const { pedir } = cargarSw(async () => { bajadas += 1; return new Response('sdk'); });
  await pedir(SDK);
  await pedir(SDK);
  assert.equal(bajadas, 1);
});

test('guarda lo que la página ya cargó: el SDK siempre, los archivos de la app solo en localhost', async () => {
  for (const [app, esperado] of [[APP, 0], [LOCAL, 1]]) {
    const { avisar, cajas } = cargarSw(async (url) => (url.endsWith('config.js') ? no404() : new Response('ok')), { app });
    const urls = [`${app}js/pestanas/caja.js`, SDK, `${app}js/firebase-config.js`,
      'https://firestore.googleapis.com/x', 'https://apis.google.com/js/api.js'];
    await avisar('message', { data: { tipo: 'guardar', urls } });
    assert.deepEqual([...cajas.get('tetristruck-sdk').keys()], [SDK]);
    assert.equal(cajas.get('tetristruck-v2')?.size ?? 0, esperado);
  }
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
