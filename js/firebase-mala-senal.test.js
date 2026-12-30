// Pruebas con mala señal: el celular dice que hay internet, pero la respuesta no llega nunca o llega tarde.
// Usan js/firebase.js de verdad con un SDK de Firebase de mentira. Se corren con: node --test
// El reloj va 20 veces más rápido: los 4 segundos de espera son 200 milisegundos.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as modulos from 'node:module';

const opciones = { skip: modulos.registerHooks ? false : 'necesita un Node.js más nuevo' };

// ---------- Reloj rápido ----------
const RAPIDEZ = 20;
const [ahoraReal, esperarReal] = [Date.now, globalThis.setTimeout];
const partida = ahoraReal();
Date.now = () => partida + (ahoraReal() - partida) * RAPIDEZ;
globalThis.setTimeout = (funcion, ms, ...datos) => esperarReal(funcion, ms / RAPIDEZ, ...datos);
const dormir = (ms) => new Promise((seguir) => { setTimeout(seguir, ms); });
const NUNCA = new Promise(() => {});

// ---------- Navegador y Firebase de mentira ----------
const guardado = new Map();
let sinEspacio = false;
globalThis.localStorage = {
  getItem: (clave) => guardado.get(clave) ?? null,
  setItem: (clave, valor) => {
    if (sinEspacio) throw Object.assign(new Error('lleno'), { name: 'QuotaExceededError' });
    guardado.set(clave, String(valor));
  },
  removeItem: (clave) => guardado.delete(clave),
};
globalThis.window = { addEventListener: () => {} };
globalThis.setInterval = () => 0;
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
let red;   // qué hace cada parte: 'nunca' o 'bien'
const responder = (parte, valor) => (red[parte] === 'nunca' ? NUNCA : Promise.resolve(valor));
globalThis.fetch = () => responder('config', { ok: true });

const falso = globalThis.firebaseFalso = {
  iniciados: 0,
  nube: new Map(),
  auth: { currentUser: null, authStateReady: () => falso.sesionLista },
  sesionLista: null,
  leer: (ruta) => responder('leer').then(() => falso.nube.get(ruta)),
  async transaccion(funcion) {
    await responder('subir');
    const nuevos = new Map();
    await funcion({ get: async (ruta) => foto(falso.nube.get(ruta)), set: (ruta, dato) => nuevos.set(ruta, dato) });
    for (const [ruta, dato] of nuevos) falso.nube.set(ruta, structuredClone(dato));
  },
};
const foto = falso.foto = (dato) => ({ exists: () => dato !== undefined, data: () => structuredClone(dato) });

const FUENTES = {
  'firebase-config.js': `export const firebaseConfig = { apiKey: 'x', projectId: 'x' };`,
  'firebase-app.js': 'export const getApps = () => []; export const initializeApp = () => ({});',
  'firebase-auth.js': `const f = globalThis.firebaseFalso; export const getAuth = () => f.auth;
    export const onAuthStateChanged = () => {};
    export const sendPasswordResetEmail = (auth, correo) => f.recuperar(correo);
    export const createUserWithEmailAndPassword = () => new Promise(() => {});`,
  'firebase-firestore.js': `const f = globalThis.firebaseFalso;
    export const initializeFirestore = () => { f.iniciados += 1; if (f.iniciados > 1) throw new Error('dos veces'); return {}; };
    export const persistentLocalCache = () => 0; export const persistentMultipleTabManager = () => 0;
    export const doc = (db, ...partes) => partes.join('/');
    export const getDocFromServer = async (ruta) => f.foto(await f.leer(ruta));
    export const getDocFromCache = async () => { throw new Error('sin cache'); };
    export const runTransaction = (db, funcion) => f.transaccion(funcion);`,
};
// Reemplaza el SDK y la configuración: estas pruebas nunca tocan el Firebase de verdad.
modulos.registerHooks?.({
  resolve(nombre, contexto, seguir) {
    const fuente = FUENTES[String(nombre).split('/').at(-1)];
    return fuente ? { url: `data:text/javascript,${encodeURIComponent(fuente)}`, shortCircuit: true } : seguir(nombre, contexto);
  },
});

const { usandoCuenta, usuarioActual, cambiosPendientes, volverAEsperar, recuperarContrasena, crearCuentaConCorreo } = await import('./firebase.js');
const { leerMenu } = await import('./pestanas/menu-datos.js');
const { leerNegocio } = await import('./pestanas/ajustes-datos.js');
const { leerBodega, agregarStock } = await import('./logica/stock.js');

const UID = 'dueno';
const copiar = (parte, contenido) => guardado.set(`tetristruck-copia-${UID}-${parte}`, JSON.stringify({ contenido, cambios: [] }));
async function medir(hacer) {
  const partio = Date.now();
  const resultado = await hacer();
  return { resultado, segundos: (Date.now() - partio) / 1000 };
}

beforeEach(() => { sinEspacio = false; });

// Las pruebas van en orden: la conexión es una sola para toda la página, igual que en el navegador.

test('sin sesión no se espera nada, aunque internet no responda', opciones, async () => {
  red = { config: 'nunca', leer: 'nunca', subir: 'nunca' };
  let soltar;
  globalThis.fetch = () => new Promise((seguir) => { soltar = () => seguir({ ok: true }); });
  falso.soltarConfig = () => soltar();
  guardado.set('tetristruck-menu', JSON.stringify({ productos: [{ id: 'del-navegador', insumos: [] }], insumos: [] }));
  const { resultado, segundos } = await medir(leerMenu);
  assert.equal(resultado.productos[0].id, 'del-navegador');
  assert.ok(segundos < 1, `demoró ${segundos} s`);
});

test('con sesión y copia: tres lecturas seguidas demoran 4 segundos en total, no 12', opciones, async () => {
  guardado.set('tetristruck-cuenta', UID);
  copiar('menu', { productos: [{ id: 'de-la-copia', insumos: [] }], insumos: [] });
  copiar('bodega', { pan: 100 });
  copiar('negocio', { nombre: 'Carrito', tiposEvento: [] });
  const { segundos } = await medir(async () => {
    assert.equal((await leerMenu()).productos[0].id, 'de-la-copia');
    assert.deepEqual(await leerBodega(), { pan: 100 });
    assert.equal((await leerNegocio()).nombre, 'Carrito');
  });
  assert.ok(segundos > 3 && segundos < 6, `demoró ${segundos} s`);
});

test('con sesión y sin copia: aviso, nunca el ejemplo', opciones, async () => {
  guardado.set('tetristruck-cuenta', 'otra');   // una cuenta que nunca se leyó en este dispositivo
  await assert.rejects(leerMenu(), { code: 'sin-copia' });
  guardado.set('tetristruck-cuenta', UID);
});

test('10 agregarStock seguidos con mala señal: casi inmediato y sin perder ninguno', opciones, async () => {
  const { segundos } = await medir(async () => { for (let i = 0; i < 10; i += 1) await agregarStock('pan', -3); });
  assert.ok(segundos < 2, `demoró ${segundos} s`);
  assert.equal(cambiosPendientes(), 10);
  assert.equal((await leerBodega()).pan, 70);
});

test('si el navegador no tiene espacio, agregarStock falla en vez de decir que guardó', opciones, async () => {
  sinEspacio = true;
  await assert.rejects(agregarStock('pan', -3), { name: 'QuotaExceededError' });
  sinEspacio = false;
  assert.equal(cambiosPendientes(), 10);
});

test('la conexión que llega tarde se aprovecha: una sola, y sube los 10 descuentos una vez', opciones, async () => {
  const ruta = `negocios/${UID}/datos/bodega`;
  falso.nube.set(ruta, { contenido: { pan: 100, deOtro: 9 }, cambios: [] });
  falso.nube.set(`negocios/${UID}/datos/menu`, { contenido: { productos: [{ id: 'de-la-cuenta', insumos: [] }], insumos: [] }, cambios: [] });
  red = { leer: 'bien', subir: 'bien' };
  let sesionLista;
  falso.sesionLista = new Promise((seguir) => { sesionLista = seguir; });
  falso.soltarConfig();
  volverAEsperar();
  assert.deepEqual(await leerBodega(), { pan: 70 });      // authStateReady no responde: sigue la copia
  assert.equal(usuarioActual(), null);
  falso.auth.currentUser = { uid: UID, email: 'prueba@ejemplo.test' };
  sesionLista();
  await dormir(2000);
  assert.equal(usandoCuenta(), true);
  assert.equal(cambiosPendientes(), 0);
  assert.deepEqual(falso.nube.get(ruta).contenido, { pan: 70, deOtro: 9 });
  assert.equal(falso.iniciados, 1);
  volverAEsperar();
  assert.equal((await leerMenu()).productos[0].id, 'de-la-cuenta');
});

test('ya conectado, si la lectura no responde se usa la copia y el resto no espera', opciones, async () => {
  await dormir(3000);
  red.leer = 'nunca';
  const { segundos } = await medir(async () => {
    assert.equal((await leerMenu()).productos[0].id, 'de-la-cuenta');
    assert.equal((await leerBodega()).pan, 70);
    assert.equal((await leerNegocio()).nombre, 'Carrito');
  });
  assert.ok(segundos > 3 && segundos < 6, `demoró ${segundos} s`);
});

test('recuperar contraseña: lo mismo exista o no la cuenta, y otros errores sí se informan', opciones, async () => {
  const pedidos = [];
  falso.recuperar = async (correo) => { pedidos.push(correo); };
  await recuperarContrasena(' a@ejemplo.test ');
  falso.recuperar = async () => { throw Object.assign(new Error('x'), { code: 'auth/user-not-found' }); };
  await recuperarContrasena('b@ejemplo.test');
  falso.recuperar = async () => { throw Object.assign(new Error('x'), { code: 'auth/too-many-requests' }); };
  await assert.rejects(recuperarContrasena('c@ejemplo.test'), { code: 'auth/too-many-requests' });
  falso.recuperar = () => NUNCA;
  await assert.rejects(recuperarContrasena('d@ejemplo.test'), { code: 'sin-respuesta' });
  await assert.rejects(recuperarContrasena('  '), { code: 'auth/missing-email' });
  assert.deepEqual(pedidos, ['a@ejemplo.test']);
});

test('crear cuenta: pide 8 caracteres antes de preguntarle a Firebase', opciones, async () => {
  const { segundos } = await medir(() => assert.rejects(crearCuentaConCorreo('a@ejemplo.test', '1234567'), { code: 'auth/weak-password' }));
  assert.ok(segundos < 1, `demoró ${segundos} s`);
});

test('crear cuenta sin respuesta: avisa que quizás sí se creó', opciones, async () => {
  const { segundos } = await medir(() => assert.rejects(crearCuentaConCorreo('a@ejemplo.test', 'x'.repeat(8)), { code: 'crear-sin-respuesta' }));
  assert.ok(segundos > 15 && segundos < 25, `demoró ${segundos} s`);
});
