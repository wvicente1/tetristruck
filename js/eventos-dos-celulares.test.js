// Pruebas de los eventos en la cuenta, con uno o dos celulares simulados. Se corren con: node --test
// Cada celular carga el código de verdad (Caja y Cocina de Matias, firebase.js, eventos-datos.js) con su
// propia memoria, su propio localStorage y su propio internet. Solo Firebase es de mentira.
// El reloj va 20 veces más rápido: los 4 segundos de espera son 200 milisegundos.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as modulos from 'node:module';
import { crearSincronizador, tamanoDocumento } from './logica/cuenta.js';
import { eventosPasados } from '../datos-simulados/eventos-pasados.js';

const opciones = { skip: modulos.registerHooks ? false : 'necesita un Node.js más nuevo' };
const RAPIDEZ = 20;
const [ahoraReal, esperarReal] = [Date.now, globalThis.setTimeout];
const partida = ahoraReal();
Date.now = () => partida + (ahoraReal() - partida) * RAPIDEZ;
globalThis.setTimeout = (funcion, ms, ...datos) => esperarReal(funcion, ms / RAPIDEZ, ...datos);
const dormir = (ms) => new Promise((seguir) => { setTimeout(seguir, ms); });
// Espera hasta que algo pase, con un límite. Es mejor que un tiempo fijo: con el computador ocupado, demora más.
const esperarQue = async (pase, limite = 60000) => {
  for (const fin = Date.now() + limite; !pase() && Date.now() < fin;) await dormir(100);
};
const NUNCA = new Promise(() => {});
globalThis.fetch = async () => ({ ok: true });

// ---------- La cuenta en internet ----------

const UID = 'dueno';
const nube = new Map();   // 'negocios/dueno/eventos/feria' → documento
const enNube = (id = 'feria') => nube.get(`negocios/${UID}/eventos/${id}`);
const foto = (ruta) => {
  const dato = nube.get(ruta);   // cómo está ahora: un aviso que llega tarde trae lo de este momento
  return { id: ruta.split('/').at(-1), exists: () => dato !== undefined, data: () => structuredClone(dato), metadata: { fromCache: false } };
};
// Como Firestore: cada vez que algo cambia, avisa a los que están escuchando.
nube.set = (ruta, dato) => {
  Map.prototype.set.call(nube, ruta, dato);
  for (const celular of Object.values(celulares)) for (const escucha of celular.escuchas) escucha.cambio(ruta);
  return nube;
};

// ---------- Un celular ----------
// red: 'bien', 'sin' (sin internet), 'nunca' (mala señal: no responde) o 'llega' (la cuenta recibe lo que
// se sube, pero la respuesta se pierde).

const celulares = globalThis.celulares = {};

class Elemento {
  style = {}; hijos = []; textContent = ''; escuchas = {};
  setAttribute() {}
  addEventListener(tipo, funcion) { this.escuchas[tipo] = funcion; }
  append(...hijos) { this.hijos.push(...hijos); }
  replaceChildren(...hijos) { this.hijos = hijos; }
}

function nuevoCelular(letra) {
  const guardado = new Map();
  let red = 'bien';
  const celular = {
    letra, guardado, espacio: Infinity, veces: 0,
    get red() { return red; },
    set red(nueva) {
      const volvio = red !== 'bien' && nueva === 'bien';
      red = nueva;
      if (volvio) for (const escucha of celular.escuchas) escucha.ponerseAlDia();
    },
    // Avisos de la cuenta. "demora": cuánto tarda cada uno. "retener": quedan guardados hasta soltarlos.
    escuchas: new Set(), demora: 40, retener: false, avisosRecibidos: 0,
    escuchar(prefijo, cumple, alLlegar, alFallar) {
      if (!celular.auth.currentUser) throw new Error('escucha sin sesión');
      const rutas = () => (cumple ? [...nube.keys()].filter((ruta) => ruta.startsWith(`${prefijo}/`) && cumple(nube.get(ruta))) : [prefijo]);
      const tomar = (fromCache = false) => (
        cumple ? { docs: rutas().map(foto), metadata: { fromCache } } : { ...foto(prefijo), metadata: { fromCache } });
      const escucha = {
        retenidos: [], alFallar,
        entregar(aviso) {
          if (!celular.escuchas.has(escucha)) return;
          celular.avisosRecibidos += 1;
          alLlegar(aviso);
        },
        mandar(aviso) {
          if (celular.retener) escucha.retenidos.push(aviso);
          else setTimeout(() => escucha.entregar(aviso), celular.demora);
        },
        cambio(ruta) {
          if (red !== 'bien' || !(cumple ? ruta.startsWith(`${prefijo}/`) : ruta === prefijo)) return;
          escucha.mandar(tomar());
        },
        // Al partir o al volver la señal: primero llega la copia de Firestore, que aquí es una vieja y vacía.
        ponerseAlDia() {
          const vieja = { docs: [], exists: () => true, data: () => ({ contenido: { id: 'feria', estado: 'planificado', ventas: [] }, cambios: [] }), metadata: { fromCache: true } };
          escucha.entregar(vieja);
          escucha.mandar(tomar());
        },
      };
      celular.escuchas.add(escucha);
      if (red === 'bien') setTimeout(() => escucha.ponerseAlDia(), 1);
      return () => celular.escuchas.delete(escucha);
    },
    soltarAvisos() {
      celular.retener = false;
      for (const escucha of celular.escuchas) for (const aviso of escucha.retenidos.splice(0)) escucha.entregar(aviso);
    },
    cortarEscuchas(code) {
      for (const escucha of [...celular.escuchas]) { celular.escuchas.delete(escucha); escucha.alFallar(Object.assign(new Error('x'), { code })); }
    },
    localStorage: {
      getItem: (clave) => guardado.get(clave) ?? null,
      setItem: (clave, valor) => {
        let ocupado = valor.length;
        for (const [otra, texto] of guardado) if (otra !== clave) ocupado += texto.length;
        if (ocupado > celular.espacio) throw Object.assign(new Error('lleno'), { name: 'QuotaExceededError' });
        guardado.set(clave, String(valor));
      },
      removeItem: (clave) => guardado.delete(clave),
    },
    location: { hash: '#caja' },
    navigator: { get onLine() { return celular.red !== 'sin'; } },
    // Lo que usa el SDK de mentira
    auth: { currentUser: { uid: UID, email: 'prueba@ejemplo.test' }, authStateReady: async () => {} },
    async responder(valor) {
      if (celular.red === 'sin') throw Object.assign(new Error('x'), { code: 'unavailable' });
      if (celular.red === 'prohibido') throw Object.assign(new Error('x'), { code: 'permission-denied' });
      return celular.red === 'bien' ? valor() : NUNCA;
    },
    async transaccion(funcion) {
      const llega = celular.red === 'llega';
      if (!llega) await celular.responder(() => {});
      // Como Firestore: si otro celular escribió lo mismo mientras tanto, se hace de nuevo.
      let nuevos;
      let leidos;
      do {
        [nuevos, leidos] = [[], new Map()];
        await funcion({
          get: async (ruta) => { leidos.set(ruta, nube.get(ruta)); return foto(ruta); },
          set: (ruta, dato) => nuevos.push([ruta, structuredClone(dato)]),
        });
      } while ([...leidos].some(([ruta, dato]) => nube.get(ruta) !== dato));
      for (const [ruta, dato] of nuevos) nube.set(ruta, dato);
      if (llega) await NUNCA;
    },
    foto,
    lista: (prefijo) => ({ docs: [...nube.keys()].filter((ruta) => ruta.startsWith(`${prefijo}/`)).map(foto) }),
    // Abrir la app (o volver a abrirla): memoria nueva, mismo localStorage.
    async abrir() {
      celular.veces += 1;
      celular.escuchas.clear();
      const quien = `?${letra}${celular.veces}-${corrida}`;
      celular.document = { body: new Elemento(), createElement: () => new Elemento(), getElementById: (id) => (id === 'avisos-cuenta' ? celular.document.body.hijos[0] ?? null : null) };
      celular.window = { escuchas: {}, addEventListener(tipo, funcion) { this.escuchas[tipo] = funcion; } };
      celular.setInterval = () => 0;
      const importar = (ruta) => import(`${ruta}${quien}`);
      celular.firebase = await importar('./firebase.js');
      celular.datos = await importar('./datos.js');
      celular.eventos = await importar('./eventos-datos.js');
      celular.caja = await importar('./pestanas/evento-guardado.js');
      celular.stock = await importar('./logica/stock.js');
      celular.memoria = await importar('./pestanas/evento-en-curso.js');
      return celular;
    },
    avisos: () => (celular.document.body.hijos[0]?.hijos ?? []).map((aviso) => aviso.hijos[0].textContent),
    cerrarAvisos: () => { for (const aviso of celular.document.body.hijos[0].hijos) aviso.hijos[1].escuchas.click(); },
    pendientes: () => JSON.parse(guardado.get(`tetristruck-pendientes-${UID}`) ?? '[]'),
    // Vuelve la señal y se sube todo lo pendiente. Una subida que quedó pegada se da por perdida a los
    // 30 segundos, y la app reintenta cada 20: aquí se reintenta a cada rato.
    async subir() {
      celular.red = 'bien';
      const hasta = Date.now() + 60000;
      do {
        celular.window.escuchas.online();
        await dormir(100);
      } while (celular.pendientes().length > 0 && Date.now() < hasta);
      assert.equal(celular.pendientes().length, 0, `quedó algo sin subir en ${letra}`);
    },
  };
  celulares[letra] = celular;
  return celular;
}

const FUENTES = (letra) => ({
  'firebase-config.js': 'export const firebaseConfig = { apiKey: "x", projectId: "x" };',
  'firebase-app.js': 'export const getApps = () => []; export const initializeApp = () => ({});',
  'firebase-auth.js': `const c = globalThis.celulares.${letra}; export const getAuth = () => c.auth;
    export const onAuthStateChanged = (auth, avisar) => { c.sesionCambio = avisar; }; export const signOut = async () => { c.auth.currentUser = null; };
    export const EmailAuthProvider = { credential: (correo, clave) => ({ correo, clave }) };
    export const reauthenticateWithCredential = async (usuario, { correo, clave }) => {
      if (correo !== usuario.email || clave !== 'clave-buena') throw Object.assign(new Error('x'), { code: 'auth/wrong-password' });
    };`,
  'firebase-firestore.js': `const c = globalThis.celulares.${letra};
    export const initializeFirestore = () => ({}); export const persistentLocalCache = () => 0;
    export const persistentMultipleTabManager = () => 0;
    export const clearIndexedDbPersistence = async () => { c.limpiezas = (c.limpiezas ?? 0) + 1; };
    export const doc = (db, ...partes) => partes.join('/'); export const collection = doc;
    export const getDocFromServer = (ruta) => c.responder(() => c.foto(ruta));
    export const getDocsFromServer = (ruta) => c.responder(() => c.lista(ruta));
    export const getDocFromCache = async () => { throw new Error('sin cache'); };
    export const runTransaction = (db, funcion) => c.transaccion(funcion);
    export const where = (campo, igual, valor) => (dato) => campo.split('.').reduce((d, parte) => d?.[parte], dato) === valor;
    export const query = (prefijo, cumple) => ({ prefijo, cumple });
    export const onSnapshot = (que, opciones, alLlegar, alFallar) => {
      if (!opciones.includeMetadataChanges) throw new Error('falta includeMetadataChanges');
      return c.escuchar(que.prefijo ?? que, que.cumple, alLlegar, alFallar);
    };`,
});
// Lo que Vicente va a dejar en js/datos.js.
const DATOS = `export { leerMenu, guardarMenu } from './pestanas/menu-datos.js';
  export { leerNegocio, guardarNegocio } from './pestanas/ajustes-datos.js';
  export { leerBodega, agregarStock } from './logica/stock.js';
  export { leerEventos, leerEvento, guardarEvento, eliminarEvento, escucharEvento, escucharEnCurso } from './eventos-datos.js';`;

modulos.registerHooks?.({
  resolve(nombre, contexto, seguir) {
    const quien = /\?([A-Z]\d+-\d+)$/.exec(contexto.parentURL ?? '')?.[1];
    if (!quien) return seguir(nombre, contexto);
    const fuente = FUENTES(quien[0])[String(nombre).split('/').at(-1)];
    if (fuente) return { url: `data:text/javascript,${encodeURIComponent(`// ${quien}\n${fuente}`)}`, shortCircuit: true };
    const resultado = seguir(nombre, contexto);
    return { ...resultado, url: resultado.url.includes('?') ? resultado.url : `${resultado.url}?${quien}` };
  },
  load(url, contexto, seguir) {
    const quien = /\?([A-Z])\d+-\d+$/.exec(url)?.[1];
    if (!quien) return seguir(url, contexto);
    const source = /\/js\/datos\.js\?/.test(url) ? DATOS : String(seguir(url, contexto).source);
    return { format: 'module', shortCircuit: true,
      source: `const { localStorage, navigator, window, document, setInterval, location } = globalThis.celulares.${quien};\n${source}` };
  },
});

// ---------- Ayudantes ----------

let corrida = 0;
let A;
let B;
const feria = {
  id: 'feria', tipo: 'Feria', fecha: '2027-01-09', horaInicio: '12:00', horaFin: '20:00', estado: 'planificado', lugar: 'Plaza',
  productos: [{ productoId: 'completo-italiano', precio: 2500 }],
};

beforeEach(() => {
  corrida += 1;
  nube.clear();
  nube.set(`negocios/${UID}/eventos/feria`, { contenido: structuredClone(feria), cambios: [] });
  [A, B] = ['A', 'B'].map(nuevoCelular);
  for (const celular of [A, B]) celular.guardado.set('tetristruck-cuenta', UID);
});

async function iniciarEvento(celular, id = 'feria') {
  const eventos = await celular.datos.leerEventos();
  await celular.memoria.cargarMenu();
  celular.memoria.usarEvento(eventos.find((evento) => evento.id === id));
  Object.assign(celular.memoria.cajaEvento, { iniciado: true, sencilloInicial: 30000 });
  assert.equal(await celular.caja.guardarAvance(), true);
}

// Lo mismo que hace Caja al cobrar.
async function vender(celular, nombre, cambios = {}) {
  const { cajaEvento, ventas, crearId, evento } = celular.memoria;
  cajaEvento.ultimoNumero += 1;
  ventas.push({
    id: crearId('venta'), eventoId: evento.id, hora: new Date().toISOString(), numero: cajaEvento.ultimoNumero, canal: 'ventanilla',
    nombre, telefono: null, retiro: null, items: [{ productoId: 'completo-italiano', cantidad: 1, precio: 2500 }],
    total: 2500, medioPago: 'efectivo', pagado: true, verificada: true, listo: null, ...cambios,
  });
  assert.equal(await celular.caja.guardarAvance(), true);
}

async function marcarListo(celular, numero, listo = '2027-01-09T15:00:00.000Z') {
  celular.memoria.ventas.find((venta) => venta.numero === numero).listo = listo;
  await celular.caja.guardarAvance();
}

async function cerrar(celular) {
  const { ventas, cajaEvento, noAtendidos, agotamientos, incidentes } = celular.memoria;
  const cierre = {
    totalVendido: ventas.filter((v) => !v.anulada && v.pagado).reduce((suma, v) => suma + v.total, 0),
    noAtendidos: [...noAtendidos], agotamientos: { ...agotamientos }, incidentes: [...incidentes],
  };
  await celular.caja.guardarCierre(cierre);
  Object.assign(cajaEvento, { cerrado: true, cierre });
}

const ver = (evento) => evento.ventas.map((v) => `#${v.numero} ${v.nombre}${v.listo ? ' LISTO' : ''}`);
const verNube = () => ver(enNube().contenido);

// Caja en A con 4 ventas, y Cocina en B que ya abrió el evento.
async function cajaYCocina() {
  await A.abrir();
  await iniciarEvento(A);
  for (const n of [1, 2, 3, 4]) await vender(A, `caja${n}`);
  await A.subir();
  await B.abrir();
  assert.equal(await B.caja.recuperarEvento(), true);
}

// ---------- Los dos casos de la tabla ----------

test('Cocina marca listo en un celular y Caja vende en el otro: el "listo" se queda', opciones, async (t) => {
  await cajaYCocina();
  await marcarListo(B, 1);
  await B.subir();
  assert.deepEqual(verNube(), ['#1 caja1 LISTO', '#2 caja2', '#3 caja3', '#4 caja4']);
  await vender(A, 'caja5');
  await A.subir();
  await vender(A, 'caja6');   // también en la siguiente, cuando A ya vio el "listo" en la cuenta
  await A.subir();
  assert.deepEqual(verNube(), ['#1 caja1 LISTO', '#2 caja2', '#3 caja3', '#4 caja4', '#5 caja5', '#6 caja6']);
  assert.equal(enNube().contenido.ventas[0].listo, '2027-01-09T15:00:00.000Z');
  t.diagnostic(`en la cuenta: ${verNube().join(' | ')}`);
});

test('dos Cajas sin señal venden la #5: quedan las dos, y ninguna se pierde al seguir vendiendo', opciones, async (t) => {
  await cajaYCocina();
  A.red = B.red = 'sin';
  await vender(A, 'CajaA');
  await vender(B, 'CajaB');
  await A.subir();
  await B.subir();
  assert.deepEqual(verNube(), ['#1 caja1', '#2 caja2', '#3 caja3', '#4 caja4', '#5 CajaA', '#5 CajaB']);
  await vender(A, 'CajaA-6');
  await A.subir();
  await vender(B, 'CajaB-6');
  await B.subir();
  assert.deepEqual(verNube().slice(4), ['#5 CajaA', '#5 CajaB', '#6 CajaA-6', '#6 CajaB-6']);
  t.diagnostic(`en la cuenta: ${verNube().join(' | ')}`);
  // Al volver a abrir, el próximo número parte del más alto.
  await A.abrir();
  await A.caja.recuperarEvento();
  assert.equal(A.memoria.cajaEvento.ultimoNumero, 6);
  assert.equal(A.memoria.ventas.length, 8);
});

test('mirar otra pestaña mientras se atiende no hace que Caja borre el "listo"', opciones, async () => {
  await cajaYCocina();
  await marcarListo(B, 2);
  await B.subir();
  await A.datos.leerEventos();   // el cajero pasó por Inicio: esa lectura sí trae el "listo"
  await vender(A, 'caja5');
  await A.subir();
  assert.equal(verNube()[1], '#2 caja2 LISTO');
});

// ---------- Lo que se deshace a propósito ----------

test('Cocina quita el "listo": se quita, y Caja no lo vuelve a poner', opciones, async () => {
  await cajaYCocina();
  await marcarListo(B, 1);
  await B.subir();
  await marcarListo(B, 1, null);
  await B.subir();
  assert.equal(enNube().contenido.ventas[0].listo, null);
  await vender(A, 'caja5');
  await A.subir();
  assert.equal(enNube().contenido.ventas[0].listo, null);
  // También si la marcó otro y se quita después de volver a abrir la app.
  await marcarListo(B, 3);
  await B.subir();
  await A.abrir();
  await A.caja.recuperarEvento();
  await marcarListo(A, 3, null);
  await A.subir();
  assert.equal(enNube().contenido.ventas[2].listo, null);
});

test('un agotamiento se borra cuando vuelve a haber stock', opciones, async () => {
  await cajaYCocina();
  A.memoria.agotamientos['completo-italiano'] = 'hora';
  await vender(A, 'caja5');
  await A.subir();
  assert.deepEqual(enNube().contenido.enCurso.agotamientos, { 'completo-italiano': 'hora' });
  delete A.memoria.agotamientos['completo-italiano'];
  await A.caja.guardarAvance();
  await A.subir();
  assert.deepEqual(enNube().contenido.enCurso.agotamientos, {});
  // Igual si las dos cosas pasan sin señal, agrupadas en un solo cambio o en uno que ya partió.
  for (const red of ['sin', 'llega']) {
    A.red = red;
    A.memoria.agotamientos['completo-italiano'] = 'hora';
    await A.caja.guardarAvance();
    await dormir(100);
    delete A.memoria.agotamientos['completo-italiano'];
    await A.caja.guardarAvance();
    await A.abrir();                         // y además se cerró la app
    await A.caja.recuperarEvento();
    await A.subir();
    assert.deepEqual(enNube().contenido.enCurso.agotamientos, {}, red);
  }
});

test('Inventario deshace la carga confirmada: los campos se quitan, con y sin señal', opciones, async () => {
  const { conCargaConfirmada, sinCargaConfirmada } = await import('./logica/inventario.js');
  await A.abrir();
  for (const red of ['bien', 'sin', 'llega']) {
    A.red = red;
    await A.datos.guardarEvento(conCargaConfirmada(await A.datos.leerEvento('feria'), { palta: 100 }));
    assert.equal((await A.datos.leerEvento('feria')).stockInicial.palta, 100);
    if (red === 'bien') { await A.subir(); assert.equal(enNube().contenido.stockInicial.palta, 100); }
    await A.datos.guardarEvento(sinCargaConfirmada(await A.datos.leerEvento('feria')));
    const local = await A.datos.leerEvento('feria');
    assert.equal('stockInicial' in local || 'cargaConfirmadaEn' in local, false, red);
    await A.subir();
    assert.equal('stockInicial' in enNube().contenido || 'cargaConfirmadaEn' in enNube().contenido, false, red);
  }
  await A.datos.guardarEvento(conCargaConfirmada(await A.datos.leerEvento('feria'), { palta: 70 }));
  await A.subir();
  assert.deepEqual(enNube().contenido.stockInicial, { palta: 70 });
});

// ---------- Mala señal ----------

test('las ventas sin señal se agrupan, pero nunca con un cambio que ya partió', opciones, async () => {
  await A.abrir();
  await iniciarEvento(A);
  await A.subir();
  A.red = 'llega';                       // la cuenta recibe la venta 1, pero la respuesta se pierde
  await vender(A, 'uno');
  await dormir(100);
  assert.deepEqual(verNube(), ['#1 uno']);
  const [primero] = A.pendientes();
  assert.equal(primero.enviado, true);
  for (const nombre of ['dos', 'tres', 'cuatro']) await vender(A, nombre);
  const lista = A.pendientes();
  assert.equal(lista.length, 2);         // el que partió, intacto, y uno solo con las otras tres
  assert.deepEqual(lista[0], primero);
  assert.equal(lista[1].mio.ventas.length, 3);
  A.red = 'sin';
  await A.abrir();                       // aunque se cierre la app en ese momento
  await A.caja.recuperarEvento();
  await vender(A, 'cinco');
  assert.deepEqual(A.pendientes()[0], primero);
  await A.subir();
  assert.deepEqual(verNube(), ['#1 uno', '#2 dos', '#3 tres', '#4 cuatro', '#5 cinco']);
});

test('se corta la app con ventas pendientes y se abre sin señal: el evento sigue con todas', opciones, async () => {
  for (const red of ['sin', 'nunca']) {
    A = nuevoCelular('A');
    A.guardado.set('tetristruck-cuenta', UID);
    corrida += 1;
    nube.set(`negocios/${UID}/eventos/feria`, { contenido: structuredClone(feria), cambios: [] });
    await A.abrir();
    await iniciarEvento(A);
    await vender(A, 'subida');
    await A.subir();
    A.red = red;
    for (const nombre of ['a', 'b', 'c']) await vender(A, nombre);
    A.memoria.noAtendidos.push({ id: 'no-1', productoId: 'completo-italiano', hora: 'x' });
    await A.caja.guardarAvance();
    await A.abrir();
    assert.equal(await A.caja.recuperarEvento(), true, red);
    assert.deepEqual(ver(A.memoria), ['#1 subida', '#2 a', '#3 b', '#4 c'], red);
    assert.equal(A.memoria.noAtendidos.length, 1);
    assert.equal(A.memoria.cajaEvento.ultimoNumero, 4);
    assert.equal(A.memoria.cajaEvento.sencilloInicial, 30000);
    await vender(A, 'd');
    await A.subir();
    assert.deepEqual(verNube(), ['#1 subida', '#2 a', '#3 b', '#4 c', '#5 d'], red);
  }
});

test('20 ventas seguidas con Firebase que no responde: sin esperar 4 segundos por venta', opciones, async (t) => {
  await A.abrir();
  await iniciarEvento(A);
  await A.subir();
  A.red = 'nunca';
  const partio = performance.now();
  for (let i = 1; i <= 20; i += 1) await vender(A, `v${i}`);
  const total = performance.now() - partio;   // tiempo real, no el del reloj rápido
  t.diagnostic(`20 ventas: ${total.toFixed(0)} ms en total, ${(total / 20).toFixed(1)} ms cada una`);
  assert.ok(total < 200 * 2, `demoró ${total} ms`);   // una sola espera de 4 s serían 200 ms aquí
  await A.subir();
  assert.equal(enNube().contenido.ventas.length, 20);
});

test('500 ventas sin señal: siguen rápidas, en un solo cambio, y caben de sobra', opciones, async (t) => {
  await A.abrir();
  await iniciarEvento(A);
  await A.subir();
  A.red = 'sin';
  for (let i = 1; i < 500; i += 1) {
    A.memoria.cajaEvento.ultimoNumero += 1;
    A.memoria.ventas.push({ id: `venta-${i}-abcdefgh`, eventoId: 'feria', hora: new Date().toISOString(), numero: i, canal: 'whatsapp',
      nombre: 'María González', telefono: '9 1234 5678', retiro: '14:30', total: 11100, medioPago: 'transferencia', pagado: true,
      verificada: true, listo: new Date().toISOString(), items: ['completo-italiano', 'papas-fritas', 'bebida'].map((productoId) => ({ productoId, cantidad: 2, precio: 2800 })) });
    if (i % 100 === 0) await A.caja.guardarAvance();
  }
  const partio = performance.now();
  await vender(A, 'la 500');
  t.diagnostic(`la venta 500 demora ${(performance.now() - partio).toFixed(0)} ms`);
  assert.equal(A.pendientes().length, 1);
  await A.subir();
  const [enFirestore, enNavegador] = [tamanoDocumento(enNube().contenido), A.guardado.get(`tetristruck-copia-${UID}-eventos/feria`).length];
  t.diagnostic(`500 ventas: ${Math.round(enFirestore / 1024)} KB en Firestore (${Math.round(enFirestore / 10485.76)} % de 1 MB) y ${Math.round(enNavegador / 1000)} mil caracteres en el navegador`);
  assert.equal(enNube().contenido.ventas.length, 500);
  assert.ok(enFirestore < 300000);
});

test('si el navegador se llena, se borra la copia del evento cerrado más antiguo, no la venta', opciones, async () => {
  for (const [id, fecha] of [['viejo', '2026-01-01'], ['nuevo', '2026-06-01']]) {
    nube.set(`negocios/${UID}/eventos/${id}`, { contenido: { ...feria, id, fecha, estado: 'cerrado', relleno: 'x'.repeat(5000) }, cambios: [] });
  }
  await A.abrir();
  await iniciarEvento(A);
  await A.subir();
  A.espacio = [...A.guardado.values()].join('').length + 100;
  A.red = 'sin';
  for (let i = 1; i <= 8; i += 1) await vender(A, `v${i}`);
  assert.equal(A.guardado.has(`tetristruck-copia-${UID}-eventos/viejo`), false);
  assert.equal(A.guardado.has(`tetristruck-copia-${UID}-eventos/nuevo`), true);
  await A.abrir();
  assert.deepEqual((await A.datos.leerEventos()).map((e) => e.id), ['nuevo', 'feria']);
  assert.match(A.avisos().join(), /Falta 1 evento antiguo/);
  A.espacio = Infinity;
  await A.subir();
  assert.equal((await A.datos.leerEventos()).length, 3);
  assert.doesNotMatch(A.avisos().join(), /Falta/);
});

// ---------- La lista ----------

test('sin internet se ven los eventos conocidos y los creados sin señal; si nunca se leyó, avisa', opciones, async () => {
  A.red = 'sin';
  await A.abrir();
  await assert.rejects(A.datos.leerEventos(), { code: 'sin-copia' });
  A.red = 'bien';
  await A.abrir();
  assert.equal((await A.datos.leerEventos()).length, 1);
  A.red = 'sin';
  await A.abrir();
  const { id, ...sinId } = feria;
  const creado = await A.datos.guardarEvento({ ...sinId, fecha: '2027-02-01' });
  await A.datos.guardarEvento({ ...await A.datos.leerEvento(creado.id), lugar: 'Parque' });
  await A.abrir();
  assert.deepEqual((await A.datos.leerEventos()).map((e) => e.id), ['feria', creado.id]);
  await A.subir();
  assert.equal(enNube(creado.id).contenido.lugar, 'Parque');
  await B.abrir();
  assert.equal((await B.datos.leerEventos()).length, 2);
});

test('una cuenta sin eventos sí responde "vacía", también después sin internet', opciones, async () => {
  nube.clear();
  await A.abrir();
  assert.deepEqual(await A.datos.leerEventos(), []);
  A.red = 'sin';
  await A.abrir();
  assert.deepEqual(await A.datos.leerEventos(), []);
});

test('sin permiso falla: no muestra la copia ni una lista vacía', opciones, async () => {
  await A.abrir();
  await A.datos.leerEventos();
  A.red = 'prohibido';
  await assert.rejects(A.datos.leerEventos(), { code: 'permission-denied' });
});

test('dos pantallas cambian partes distintas del mismo evento: quedan las dos', opciones, async () => {
  await A.abrir();
  await B.abrir();
  const [enA, enB] = [await A.datos.leerEvento('feria'), await B.datos.leerEvento('feria')];
  await A.datos.guardarEvento({ ...enA, lugar: 'Parque' });
  await A.subir();
  await B.datos.guardarEvento({ ...enB, compras: [{ insumoId: 'palta', comprado: true }] });
  await B.subir();
  assert.equal(enNube().contenido.lugar, 'Parque');
  assert.equal(enNube().contenido.compras.length, 1);
});

// ---------- Eliminar ----------

test('eliminar sin internet: no reaparece por un cambio atrasado de otro celular', opciones, async () => {
  await A.abrir();
  await B.abrir();
  await A.datos.leerEventos();
  const enB = await B.datos.leerEvento('feria');
  B.red = 'sin';
  await B.datos.guardarEvento({ ...enB, lugar: 'Otro lugar' });
  A.red = 'sin';
  await A.datos.eliminarEvento('feria');
  assert.equal(await A.datos.leerEvento('feria'), null);
  await A.abrir();
  assert.deepEqual(await A.datos.leerEventos(), []);
  await A.subir();
  await B.subir();
  assert.equal(enNube().eliminado, true);
  assert.deepEqual(await A.datos.leerEventos(), []);
  assert.deepEqual(await B.datos.leerEventos(), []);
});

test('eliminar un evento que otro celular ya estaba vendiendo: no se elimina, y avisa', opciones, async () => {
  await A.abrir();
  await A.datos.leerEventos();
  await B.abrir();
  await iniciarEvento(B);
  await vender(B, 'cliente');
  await B.subir();
  A.red = 'sin';
  await A.datos.eliminarEvento('feria');
  await A.subir();
  await dormir(50);
  assert.deepEqual(verNube(), ['#1 cliente']);
  assert.equal((await A.datos.leerEventos()).length, 1);
  assert.match(A.avisos().join(), /"Feria" \(09-01\) no se eliminó/);
});

test('ventas sin señal que llegan a un evento ya eliminado: vuelve a aparecer completo, y avisa', opciones, async () => {
  await B.abrir();
  await iniciarEvento(B);              // con señal solo el inicio… y luego nada
  await B.subir();
  nube.set(`negocios/${UID}/eventos/feria`, { contenido: { ...structuredClone(feria), carga: { elegida: [] } }, cambios: [] });
  B.red = 'sin';
  await vender(B, 'cliente');
  await A.abrir();
  await A.datos.eliminarEvento('feria');
  await A.subir();
  assert.equal(enNube().eliminado, true);
  await B.subir();
  await vender(B, 'otro');
  await B.subir();
  assert.equal(enNube().eliminado, undefined);
  assert.deepEqual(verNube(), ['#1 cliente', '#2 otro']);
  assert.deepEqual(enNube().contenido.carga, { elegida: [] });
  assert.equal((await A.datos.leerEventos()).length, 1);
  assert.match(A.avisos().join(), /no se eliminó/);
});

// ---------- Ventas después del cierre ----------

test('una venta atrasada a un evento cerrado se guarda, no lo reabre y se avisa', opciones, async () => {
  await cajaYCocina();
  B.red = 'sin';
  await vender(B, 'atrasada');
  B.memoria.noAtendidos.push({ id: 'no-1', productoId: 'completo-italiano', hora: 'x' });
  await B.caja.guardarAvance();
  await cerrar(A);
  await A.subir();
  assert.equal(enNube().contenido.estado, 'cerrado');
  assert.deepEqual(A.avisos(), []);               // un cierre normal no avisa nada
  await B.subir();
  const final = enNube().contenido;
  assert.equal(final.estado, 'cerrado');
  assert.equal('enCurso' in final, false);
  assert.equal(final.cierre.totalVendido, 10000);
  assert.equal(final.ventas.length, 5);
  assert.equal(final.cierre.noAtendidos.length, 1);
  assert.match(B.avisos().join(), /"Feria" \(09-01\): hay ventas que llegaron después del cierre \(\$2\.500\)/);
  await A.datos.leerEventos();
  assert.match(A.avisos().join(), /después del cierre/);
  // La ✕ lo cierra para siempre en ese celular.
  A.cerrarAvisos();
  await A.abrir();
  await A.datos.leerEventos();
  assert.deepEqual(A.avisos(), []);
});

test('si otro celular cerró el evento, la Caja que sigue vendiendo no pierde ventas en silencio', opciones, async () => {
  await cajaYCocina();
  await cerrar(A);
  await A.subir();
  await vender(B, 'v5');
  await B.subir();
  await vender(B, 'v6');     // B ya sabe que está cerrado
  await B.subir();
  assert.equal(enNube().contenido.estado, 'cerrado');
  assert.deepEqual(verNube().slice(4), ['#5 v5', '#6 v6']);
  assert.match(B.avisos().join(), /\$5\.000/);
});

test('en Cierre se ve que otro celular ya cerró el evento, sin demorar las ventas', opciones, async () => {
  await cajaYCocina();
  await cerrar(A);
  await A.subir();
  assert.equal((await B.datos.leerEvento('feria')).estado, 'en-curso');   // en Caja: lo que ya conocía, al tiro
  B.location.hash = '#cierre';
  const visto = await B.datos.leerEvento('feria');
  assert.equal(visto.estado, 'cerrado');
  assert.equal(visto.cierre.totalVendido, 10000);
  // Con una venta sin guardar se sigue entregando "en curso", para que Caja la guarde.
  await vender(B, 'v5');
  await B.subir();
  assert.equal(verNube().length, 5);
  assert.equal((await B.datos.leerEvento('feria')).estado, 'cerrado');
  // Con mala señal espera 4 segundos como máximo, y responde con lo que conoce.
  for (const red of ['nunca', 'sin']) {
    B.red = red;
    const antes = Date.now();
    assert.equal((await B.datos.leerEvento('feria')).estado, 'cerrado');
    assert.ok(Date.now() - antes < 6000, red);
  }
});

test('el cierre junta lo que Cocina anotó en otro celular', opciones, async () => {
  await cajaYCocina();
  await marcarListo(B, 2);
  B.memoria.incidentes.push({ id: 'incidente-1', insumoId: 'palta', cantidad: 10 });
  await B.caja.guardarAvance();
  await B.subir();
  await cerrar(A);
  await A.subir();
  assert.equal(verNube()[1], '#2 caja2 LISTO');
  assert.equal(enNube().contenido.cierre.incidentes.length, 1);
});

// ---------- Junto con Caja, Cierre y Calendario ----------

test('Inicio lee los eventos justo mientras Caja recupera el suyo: el "listo" no se borra', opciones, async () => {
  await cajaYCocina();
  await A.abrir();
  // El Menú demora: Caja ya leyó el evento, pero todavía no termina de abrirlo.
  let abrirMenu;
  const menuListo = new Promise((seguir) => { abrirMenu = seguir; });
  A.foto = async (ruta) => { if (ruta.endsWith('datos/menu')) await menuListo; return foto(ruta); };
  const recuperando = A.caja.recuperarEvento();
  await dormir(200);
  await marcarListo(B, 1);
  await B.subir();
  await A.datos.leerEventos();   // Inicio, revisando las cargas: esta lectura sí trae el "listo"
  abrirMenu();
  assert.equal(await recuperando, true);
  A.foto = foto;
  assert.equal(A.memoria.ventas[0].listo, null);   // Caja no lo vio
  await vender(A, 'caja5');
  await A.subir();
  assert.deepEqual(verNube(), ['#1 caja1 LISTO', '#2 caja2', '#3 caja3', '#4 caja4', '#5 caja5']);
});

test('"No vino" en Caja y "listo" en Cocina: se guardan los dos, y la comida no vuelve al camión', opciones, async () => {
  await A.abrir();
  await A.datos.guardarEvento({ ...await A.datos.leerEvento('feria'), stockInicial: { vienesa: 10 }, cargaConfirmadaEn: 'x' });
  await iniciarEvento(A);
  const porPagar = { canal: 'whatsapp', pagado: false, medioPago: null };
  await vender(A, 'Ana', porPagar);
  await vender(A, 'Beto', porPagar);
  await A.subir();
  await B.abrir();
  await B.caja.recuperarEvento();
  await marcarListo(B, 1);
  await B.subir();
  for (const venta of A.memoria.ventas) venta.anulada = true;   // ninguno de los dos vino
  await A.caja.guardarAvance();
  await A.subir();
  const [ana, beto] = enNube().contenido.ventas;
  assert.deepEqual([ana, beto].map(A.memoria.volvioAlCamion), [false, true]);
  // Al abrir de nuevo, el camión descuenta solo lo de Ana, que ya estaba cocinado.
  await A.abrir();
  await A.caja.recuperarEvento();
  assert.equal(A.memoria.stock.vienesa.cantidad, 9);
});

test('cierre.porProducto llega completo, y una venta atrasada o un segundo cierre no lo cambian', opciones, async () => {
  const { resultadoPorProducto } = await import('./logica/mermas.js');
  const { registroDesdeEvento } = await import('./logica/historial.js');
  const { gananciaPorProducto } = await import('./logica/reportes.js');
  await cajaYCocina();
  const cerrarConProductos = async (celular) => {
    const { ventas, productos, insumos } = celular.memoria;
    const porProducto = resultadoPorProducto(ventas, productos, insumos);
    await celular.caja.guardarCierre({ totalVendido: ventas.length * 2500, mermas: [], noAtendidos: [], agotamientos: {}, incidentes: [], porProducto });
    return porProducto;
  };
  B.red = 'sin';
  await vender(B, 'atrasada');
  const esperado = await cerrarConProductos(A);
  assert.equal(esperado[0].unidades, 4);
  await A.subir();
  await cerrarConProductos(B);   // el otro celular también lo cierra, con 5 ventas
  await B.subir();
  const final = enNube().contenido;
  assert.equal(final.ventas.length, 5);
  assert.deepEqual(final.cierre.porProducto, esperado);
  assert.equal(final.cierre.porProducto[0].vendido, final.cierre.totalVendido);
  const [leido] = await A.datos.leerEventos();
  assert.equal(gananciaPorProducto([registroDesdeEvento(leido)])[0].ganancia, esperado[0].ganancia);
});

test('lo reservado de la bodega se ve desde otro celular, y se libera al cargar el camión o eliminar', opciones, async () => {
  const { reservado, porQueRevisarCarga } = await import('./logica/reservas.js');
  const { conCargaConfirmada, sinCargaConfirmada } = await import('./logica/inventario.js');
  const HOY = '2027-01-01';
  const elegir = (cantidad) => ({ carga: { productos: [{ productoId: 'completo-italiano', sugerido: 5, elegido: 5 }], sugerida: [], elegida: [{ insumoId: 'papas', cantidad }] }, compras: [] });
  const enBodega = async (celular) => reservado(await celular.datos.leerEventos(), HOY).papas ?? 0;
  await A.abrir();
  await B.abrir();
  await A.datos.guardarEvento({ ...await A.datos.leerEvento('feria'), ...elegir(5000) });
  const { id: ignorado, ...datos } = feria;
  const domingo = await A.datos.guardarEvento({ ...datos, fecha: '2027-01-10', ...elegir(3000) });
  await A.subir();
  assert.equal(await enBodega(B), 8000);
  // Con 5 kg en bodega alcanza para el sábado; avisa el domingo.
  const eventos = await B.datos.leerEventos();
  const revisar = eventos.map((evento) => porQueRevisarCarga(evento, { eventos, bodega: { papas: 5000 }, idsDelMenu: new Set(['completo-italiano']), hoy: HOY }));
  assert.deepEqual(revisar, ['', 'no-alcanza']);
  await A.datos.leerEventos();
  // Inventario carga el camión del sábado sin señal: en ese celular se libera al tiro, en el otro al subir.
  A.red = 'sin';
  await A.datos.guardarEvento(conCargaConfirmada(await A.datos.leerEvento('feria'), { papas: 5000 }));
  assert.deepEqual([await enBodega(A), await enBodega(B)], [3000, 8000]);
  await A.subir();
  assert.equal(await enBodega(B), 3000);
  await B.datos.guardarEvento(sinCargaConfirmada(await B.datos.leerEvento('feria')));
  await B.subir();
  assert.equal(await enBodega(A), 8000);
  await B.datos.eliminarEvento(domingo.id);
  await B.subir();
  assert.equal(await enBodega(A), 5000);
  assert.equal([...nube.values()].some(({ contenido }) => 'lectura' in contenido), false);   // el número no se guarda
});

test('compras: el mismo insumo dos veces (al rehacer la carga) no borra lo que marcó otro celular', opciones, async () => {
  const { marcarComprado, actualizarCompras } = await import('./logica/compras.js');
  const compra = (insumoId, cantidad) => ({ insumoId, unidadesDeCompra: 1, cantidad, costoEstimado: 1000, comprado: false, precio: null, fecha: null });
  const verCompras = () => enNube().contenido.compras.map((c) => `${c.insumoId} ${c.cantidad}${c.comprado ? ' ✓' : ''}`);
  await A.abrir();
  await B.abrir();
  const cambiar = async (celular, funcion) => {
    const evento = await celular.datos.leerEvento('feria');
    await celular.datos.guardarEvento({ ...evento, compras: funcion(evento.compras) });
  };
  await cambiar(A, () => marcarComprado([compra('papas', 5000), compra('pan', 20)], 0, 9000, 'x'));
  await A.subir();
  await B.datos.leerEvento('feria');
  // A rehace la carga (faltan más papas) mientras B, sin señal, compra el pan.
  B.red = 'sin';
  await cambiar(B, (compras) => marcarComprado(compras, 1, 3000, 'x'));
  await cambiar(A, (compras) => actualizarCompras(compras, [compra('papas', 2000), compra('pan', 20)]));
  await A.subir();
  await B.subir();
  assert.deepEqual(verCompras(), ['papas 5000 ✓', 'papas 2000', 'pan 20 ✓']);
  // Ahora con la lista repetida en los dos: cada uno compra una cosa.
  await cambiar(A, (compras) => compras.map((c) => (c.insumoId === 'pan' ? compra('pan', 20) : c)));
  await A.subir();
  await B.datos.leerEvento('feria');
  B.red = 'sin';
  await cambiar(B, (compras) => marcarComprado(compras, 1, 4000, 'x'));
  await cambiar(A, (compras) => marcarComprado(compras, 2, 3000, 'x'));
  await A.subir();
  await B.subir();
  assert.deepEqual(verCompras(), ['papas 5000 ✓', 'papas 2000 ✓', 'pan 20 ✓']);
});

// ---------- El sobrante vuelve a la bodega una sola vez ----------
// La bodega parte con 10 panes. A cuenta 27 de sobra y B cuenta 25: vale el del cierre que quedó guardado.

const bodegaEnNube = () => nube.get(`negocios/${UID}/datos/bodega`);
const panes = (cantidad) => [{ insumoId: 'pan', cantidad }];

// Lo mismo que el botón "Cerrar evento". Aquí el segundo celular también devuelve: es el peor caso.
async function cerrarYDevolver(celular, sobra) {
  const { ventas, cajaEvento, evento } = celular.memoria;
  const cierre = { totalVendido: ventas.length * 2500, vuelveABodega: panes(sobra), noAtendidos: [], agotamientos: {}, incidentes: [] };
  await celular.caja.guardarCierre(cierre);
  Object.assign(cajaEvento, { cerrado: true, cierre });
  await celular.stock.devolverSobrante(evento.id, panes(sobra));
}

const CASOS_DE_CIERRE = {
  '1: A cierra y después B, con señal': async () => { await cerrarYDevolver(A, 27); await A.subir(); await cerrarYDevolver(B, 25); return 27; },
  '2: los dos a la vez': async () => { await Promise.all([cerrarYDevolver(A, 27), cerrarYDevolver(B, 25)]); },
  '3a: A sin señal, B con señal; A se conecta después': async () => {
    A.red = 'sin';
    await cerrarYDevolver(A, 27);
    await cerrarYDevolver(B, 25);
    await B.subir();
    return 25;
  },
  '3b: A con señal; B cierra después, sin señal': async () => {
    await cerrarYDevolver(A, 27);
    await A.subir();
    B.red = 'sin';
    await cerrarYDevolver(B, 25);
    return 27;
  },
  '3c: los dos sin señal; B se conecta primero': async () => {
    A.red = B.red = 'sin';
    await cerrarYDevolver(A, 27);
    await cerrarYDevolver(B, 25);
    await B.subir();
    return 25;
  },
  '3d: queda el cierre de A, pero la devolución de B sube primero': async () => {
    await A.caja.guardarCierre({ totalVendido: 10000, vuelveABodega: panes(27), noAtendidos: [], agotamientos: {}, incidentes: [] });
    await A.subir();
    A.red = 'sin';
    await A.stock.devolverSobrante('feria', panes(27));
    await cerrarYDevolver(B, 25);
    await B.subir();
    assert.equal(bodegaEnNube().contenido.pan, 37);
    return 27;
  },
};
for (const [nombre, cerrarLosDos] of Object.entries(CASOS_DE_CIERRE)) {
  test(`sobrante, caso ${nombre}`, opciones, async (t) => {
    nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
    await cajaYCocina();
    const esperado = await cerrarLosDos();
    await A.subir();
    await B.subir();
    const guardado = enNube().contenido.cierre.vuelveABodega[0].cantidad;
    t.diagnostic(`caso ${nombre}: quedó el cierre con ${guardado}, bodega 10 -> ${bodegaEnNube().contenido.pan}`);
    if (esperado) assert.equal(guardado, esperado);
    assert.deepEqual(bodegaEnNube().contenido, { pan: 10 + guardado });   // y ninguna marca entre los insumos
    assert.equal(enNube().contenido.sobranteDevuelto, true);
    for (const celular of [A, B]) assert.deepEqual(await celular.stock.leerBodega(), { pan: 10 + guardado });
  });
}

test('sobrante: compras mientras tanto en los dos celulares, con y sin señal', opciones, async (t) => {
  nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
  await cajaYCocina();
  await B.stock.leerBodega();
  B.red = 'sin';
  await B.stock.agregarStock('pan', 20);
  await cerrarYDevolver(B, 25);
  await B.stock.agregarStock('queso', 5);
  assert.equal((await B.stock.leerBodega()).pan, 55);        // sin señal ya se ve en ese celular
  await A.stock.agregarStock('pan', 100);
  await cerrarYDevolver(A, 27);
  await A.stock.agregarStock('pan', -3);
  await A.subir();
  await B.subir();
  t.diagnostic(`compras: 10 + 20 + 100 - 3 + 27 de sobra = ${bodegaEnNube().contenido.pan}`);
  assert.deepEqual(bodegaEnNube().contenido, { pan: 154, queso: 5 });
});

test('sobrante: dos eventos distintos cerrados el mismo día, cada uno devuelve lo suyo', opciones, async (t) => {
  nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
  nube.set(`negocios/${UID}/eventos/noche`, { contenido: { ...structuredClone(feria), id: 'noche', horaInicio: '21:00', horaFin: '23:00' }, cambios: [] });
  await A.abrir();
  await B.abrir();
  await iniciarEvento(A, 'feria');
  await iniciarEvento(B, 'noche');
  await vender(A, 'a');
  await vender(B, 'b');
  B.red = 'sin';
  await cerrarYDevolver(A, 27);
  await cerrarYDevolver(B, 4);
  await A.subir();
  await B.subir();
  t.diagnostic(`dos eventos: 10 + 27 + 4 = ${bodegaEnNube().contenido.pan}`);
  assert.equal(bodegaEnNube().contenido.pan, 41);
});

test('sobrante: reintentar, recargar o repetir la subida no suma de nuevo', opciones, async (t) => {
  nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
  await cajaYCocina();
  // La cuenta recibe la devolución, pero la respuesta se pierde; además se cierra la app.
  await A.caja.guardarCierre({ totalVendido: 10000, vuelveABodega: panes(27), noAtendidos: [], agotamientos: {}, incidentes: [] });
  await A.subir();
  A.red = 'llega';
  await A.stock.devolverSobrante('feria', panes(27));
  await A.stock.devolverSobrante('feria', panes(27));
  await dormir(200);
  assert.equal(bodegaEnNube().contenido.pan, 37);
  assert.equal(A.pendientes().length, 1);
  A.red = 'sin';
  await A.abrir();
  await A.stock.devolverSobrante('feria', panes(27));
  await A.subir();
  await A.stock.devolverSobrante('feria', panes(27));
  await A.subir();
  await A.abrir();
  await A.stock.devolverSobrante('feria', panes(27));
  await A.subir();
  t.diagnostic(`repetido 5 veces y recargado 2: bodega 10 -> ${bodegaEnNube().contenido.pan}`);
  assert.deepEqual(bodegaEnNube().contenido, { pan: 37 });
});

test('sobrante: la marca sigue después de 150 compras y de ventas atrasadas', opciones, async () => {
  nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
  await cajaYCocina();
  B.red = 'sin';
  await vender(B, 'atrasada');
  await cerrarYDevolver(B, 25);
  await cerrarYDevolver(A, 27);
  for (let i = 0; i < 150; i += 1) await A.stock.agregarStock('pan', 1);   // la bodega recuerda solo 100 cambios
  await A.subir();
  await B.subir();
  assert.equal(enNube().contenido.ventas.length, 5);
  assert.equal(enNube().contenido.sobranteDevuelto, true);
  assert.deepEqual(bodegaEnNube().contenido, { pan: 187 });
});

test('sobrante: vender después de cerrar sin señal no cambia el orden de subida', opciones, async () => {
  nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
  await cajaYCocina();
  A.red = 'sin';
  await cerrarYDevolver(A, 27);
  await A.datos.guardarEvento({ ...await A.datos.leerEvento('feria'), lugar: 'Otra plaza' });   // se agrupa con el cierre
  assert.deepEqual(A.pendientes().map((c) => Boolean(c.devolucion)), [false, true]);
  await cerrarYDevolver(B, 25);
  await B.subir();
  await A.subir();
  assert.deepEqual(bodegaEnNube().contenido, { pan: 35 });
});

test('sobrante: si no cabe en el navegador falla, y se puede intentar de nuevo', opciones, async () => {
  nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
  await cajaYCocina();
  A.espacio = 0;
  await assert.rejects(A.stock.devolverSobrante('feria', panes(27)), { name: 'QuotaExceededError' });
  A.espacio = Infinity;
  await A.stock.devolverSobrante('feria', panes(27));
  await A.subir();
  assert.equal(bodegaEnNube().contenido.pan, 37);
});

test('sobrante sin sesión, y con sesión pero con el evento solo en este navegador', opciones, async () => {
  const enNavegador = () => JSON.parse(A.guardado.get('tetristruck-bodega-prueba'));
  A.auth.currentUser = null;
  A.guardado.delete('tetristruck-cuenta');
  A.guardado.set('tetristruck-bodega-prueba', JSON.stringify({ pan: 10 }));
  const local = { ...feria, id: 'local', estado: 'cerrado', ventas: [], cierre: { vuelveABodega: panes(27) } };
  A.guardado.set('tetristruck-eventos', JSON.stringify([local, { ...local, id: 'otro' }]));
  await A.abrir();
  await Promise.all([1, 2].map(() => A.stock.devolverSobrante('local', panes(27))));
  await A.abrir();
  await A.stock.devolverSobrante('local', panes(27));
  assert.deepEqual(enNavegador(), { pan: 37 });
  // Sin espacio no queda marcado: se puede intentar de nuevo.
  A.espacio = 0;
  await assert.rejects(A.stock.devolverSobrante('otro', panes(3)));
  A.espacio = Infinity;
  await A.stock.devolverSobrante('otro', panes(3));
  assert.deepEqual(enNavegador(), { pan: 40 });

  // Con sesión y datos.js todavía sin conectar: el evento está en el navegador y la bodega en la cuenta.
  nube.set(`negocios/${UID}/datos/bodega`, { contenido: { pan: 10 }, cambios: [] });
  B.guardado.set('tetristruck-eventos', JSON.stringify([local]));
  await B.abrir();
  await B.stock.devolverSobrante('local', panes(27));
  await B.abrir();
  await B.stock.devolverSobrante('local', panes(27));
  await B.subir();
  assert.deepEqual(bodegaEnNube().contenido, { pan: 37 });
  // Al subir ese evento desde Ajustes, la marca va con él.
  await B.eventos.subirEventosDelNavegador();
  assert.equal(enNube('local').contenido.sobranteDevuelto, true);
  await B.stock.devolverSobrante('local', panes(27));
  await B.subir();
  assert.deepEqual(bodegaEnNube().contenido, { pan: 37 });
});

// ---------- Cuenta: subir, salir, cambiar de sesión ----------

test('subir los eventos del navegador: solo los que faltan, sin duplicar ni revivir eliminados', opciones, async () => {
  const locales = [feria, { ...feria, id: 'mio', ventas: [{ numero: 1, total: 100 }] }, { ...feria, id: 'borrado' }];
  A.guardado.set('tetristruck-eventos', JSON.stringify(locales));
  nube.set(`negocios/${UID}/eventos/feria`, { contenido: { ...feria, lugar: 'El de la cuenta' }, cambios: [] });
  nube.set(`negocios/${UID}/eventos/borrado`, { contenido: { ...feria, id: 'borrado' }, cambios: [], eliminado: true });
  await A.abrir();
  const { faltan, enCuenta } = await A.eventos.revisarEventosPorSubir();
  assert.deepEqual([faltan.map((e) => e.id), enCuenta], [['mio'], 1]);
  await A.eventos.subirEventosDelNavegador();
  await A.eventos.subirEventosDelNavegador();
  assert.deepEqual((await A.datos.leerEventos()).map((e) => e.id).sort(), ['feria', 'mio']);
  assert.equal(enNube().contenido.lugar, 'El de la cuenta');
  assert.equal(enNube('mio').contenido.ventas[0].id, 'venta-antiguo-1');
  assert.deepEqual(JSON.parse(A.guardado.get('tetristruck-eventos')), locales);
  const ejemplos = eventosPasados.map(({ evento }) => evento.id);
  assert.equal([...nube.keys()].some((ruta) => ejemplos.includes(ruta.split('/').at(-1))), false);
});

test('al salir se ofrece borrar solo las copias que la cuenta tiene completas', opciones, async () => {
  const enCurso = { sencilloInicial: 0, ultimoNumero: 1, noAtendidos: [], agotamientos: {}, incidentes: [] };
  const venta = { id: 'a', numero: 1, total: 100, items: [], pagado: false, listo: null };
  const subido = { ...feria, estado: 'en-curso', cargaConfirmadaEn: '2027-01-09T10:00', ventas: [venta], enCurso };
  const { cargaConfirmadaEn, ...sinCarga } = subido;
  // Lo que se hizo sin sesión después de subir el evento. Si algo es distinto, no se ofrece borrarlo.
  const casos = {
    igual: subido,
    'venta-nueva': { ...subido, ventas: [venta, { ...venta, id: 'b' }] },
    'pedido-cobrado': { ...subido, ventas: [{ ...venta, pagado: true }] },
    'pedido-listo': { ...subido, ventas: [{ ...venta, listo: '13:00' }] },
    'venta-anulada': { ...subido, ventas: [{ ...venta, anulada: true }] },
    incidente: { ...subido, enCurso: { ...enCurso, incidentes: [{ id: 'i', insumoId: 'pan', cantidad: 5 }] } },
    'no-atendido': { ...subido, enCurso: { ...enCurso, noAtendidos: [{ id: 'n', productoId: 'completo-italiano', cantidad: 1 }] } },
    agotado: { ...subido, enCurso: { ...enCurso, agotamientos: { 'completo-italiano': '13:00' } } },
    editado: { ...subido, lugar: 'Otra plaza' },
    'carga-deshecha': sinCarga,
    cerrado: { ...subido, estado: 'cerrado', cierre: { totalVendido: 100 } },
  };
  const locales = Object.entries(casos).map(([id, evento]) => ({ ...evento, id }));
  A.guardado.set('tetristruck-eventos', JSON.stringify([...locales,
    { ...feria, id: 'cierre-corregido', estado: 'cerrado', cierre: { efectivoContado: 200 } }, { ...feria, id: 'sin-subir' }]));
  for (const id of Object.keys(casos)) nube.set(`negocios/${UID}/eventos/${id}`, { contenido: { ...subido, id }, cambios: [] });
  nube.set(`negocios/${UID}/eventos/cierre-corregido`, { contenido: { ...feria, id: 'cierre-corregido', estado: 'cerrado', cierre: { efectivoContado: 100 } }, cambios: [] });
  await A.abrir();
  assert.deepEqual(await A.eventos.eventosYaSubidos(), ['igual']);
  A.eventos.borrarEventosDelNavegador(['igual']);
  const quedan = JSON.parse(A.guardado.get('tetristruck-eventos')).map((e) => e.id);
  assert.deepEqual(quedan, [...Object.keys(casos).slice(1), 'cierre-corregido', 'sin-subir']);
  assert.ok(enNube('igual'), 'en la cuenta no se toca nada');
});

test('un evento recién subido se ofrece borrar, aunque sea antiguo o ya haya devuelto su sobrante', opciones, async () => {
  const antiguo = { ...feria, id: 'antiguo', estado: 'cerrado', ventas: [{ numero: 1, total: 100 }], cierre: { totalVendido: 100 } };
  A.guardado.set('tetristruck-eventos', JSON.stringify([antiguo, { ...antiguo, id: 'devuelto' }]));
  A.guardado.set('tetristruck-sobrantes-devueltos', JSON.stringify(['devuelto']));
  await A.abrir();
  await A.eventos.subirEventosDelNavegador();
  assert.equal(enNube('devuelto').contenido.sobranteDevuelto, true);
  assert.deepEqual(await A.eventos.eventosYaSubidos(), ['antiguo', 'devuelto']);
});

test('al cerrar sesión se borran las copias, pero no los pendientes', opciones, async () => {
  await A.abrir();
  await A.datos.leerEventos();
  A.red = 'sin';
  await A.datos.guardarEvento({ ...await A.datos.leerEvento('feria'), lugar: 'Parque' });
  A.red = 'nunca';
  assert.equal(A.limpiezas ?? 0, 0, 'con la sesión abierta no se borra la copia de Firestore');
  await A.firebase.cerrarSesion();
  assert.deepEqual([...A.guardado.keys()].filter((clave) => clave.startsWith('tetristruck-copia')), []);
  assert.deepEqual(A.avisos(), []);
  assert.equal(A.pendientes().length, 1);
  assert.deepEqual(await A.datos.leerEventos(), []);   // los del navegador
  await A.abrir();   // Ajustes recarga la app
  await A.firebase.conectarFirebase();
  assert.equal(A.limpiezas, 1, 'al partir sin sesión se borra la copia de Firestore');
  A.auth.currentUser = { uid: UID };
  A.guardado.set('tetristruck-cuenta', UID);
  A.red = 'bien';
  await A.abrir();
  assert.equal((await A.datos.leerEventos())[0].lugar, 'Parque');
  await A.subir();
  assert.equal(enNube().contenido.lugar, 'Parque');
});

test('confirmar que es el dueño: solo con la clave de la cuenta abierta, y sin tocar la sesión ni los datos', opciones, async () => {
  await A.abrir();
  await A.datos.leerEventos();
  await A.firebase.conectarFirebase();
  await assert.rejects(A.firebase.confirmarConClave('otra'), { code: 'auth/wrong-password' });
  await A.firebase.confirmarConClave('clave-buena');
  assert.equal(A.firebase.usuarioActual().uid, UID);
  assert.equal((await A.datos.leerEventos())[0].id, 'feria');
  await A.firebase.cerrarSesion();
  await assert.rejects(A.firebase.confirmarConClave('clave-buena'), { code: 'sin-sesion' });
});

test('si se cierra la sesión con un evento abierto en pantalla, no se guarda en el lado equivocado', opciones, async () => {
  await A.abrir();
  const evento = await A.datos.leerEvento('feria');
  await A.firebase.cerrarSesion();
  await assert.rejects(A.datos.guardarEvento({ ...evento, lugar: 'x' }), { code: 'sesion-cambiada' });
  assert.equal(A.guardado.has('tetristruck-eventos'), false);
});

// ---------- Cocina en vivo (docs/cocina-en-vivo.md) ----------

const ESPERA_AVISO = 1200;   // 60 ms reales: de sobra para que suba un cambio y llegue el aviso

// Lo que va a hacer Matias en evento-guardado.js (M2): reemplaza la memoria por lo que llegó.
function ponerAlDia({ memoria }, llego) {
  const { evento, cajaEvento, ventas, noAtendidos, incidentes, agotamientos, recalcularStock } = memoria;
  if (!cajaEvento.iniciado || cajaEvento.cerrado || evento.id !== llego.id) return false;
  ventas.splice(0, ventas.length, ...llego.ventas);
  if (llego.estado === 'cerrado') {
    Object.assign(cajaEvento, { cerrado: true, cierre: llego.cierre });
    return true;
  }
  noAtendidos.splice(0, noAtendidos.length, ...llego.enCurso.noAtendidos);
  incidentes.splice(0, incidentes.length, ...llego.enCurso.incidentes);
  for (const id of Object.keys(agotamientos)) delete agotamientos[id];
  Object.assign(agotamientos, llego.enCurso.agotamientos);
  cajaEvento.ultimoNumero = llego.enCurso.ultimoNumero;
  recalcularStock();
  return true;
}

function escucharEnVivo(celular) {
  celular.entregas = [];
  celular.dejar = celular.datos.escucharEvento('feria', (evento) => {
    celular.entregas.push(ver(evento));
    return ponerAlDia(celular, evento);
  });
}

// Caja en A y Cocina en B, las dos escuchando.
async function enVivo() {
  await cajaYCocina();
  escucharEnVivo(A);
  escucharEnVivo(B);
  await dormir(ESPERA_AVISO);
}

const verMemoria = (celular) => ver(celular.memoria);

test('en vivo: la venta de A llega sola a B, y el "listo" de B vuelve solo a A', opciones, async (t) => {
  await enVivo();
  await vender(A, 'caja5');
  await dormir(ESPERA_AVISO);
  assert.deepEqual(verMemoria(B).at(-1), '#5 caja5');
  assert.equal(B.memoria.cajaEvento.ultimoNumero, 5);
  await marcarListo(B, 5);
  await dormir(ESPERA_AVISO);
  assert.deepEqual(verMemoria(A).at(-1), '#5 caja5 LISTO');
  // Lo delicado: A sigue vendiendo y no parece que hubiera borrado el "listo".
  await vender(A, 'caja6');
  await dormir(ESPERA_AVISO);
  assert.deepEqual(verNube().slice(-2), ['#5 caja5 LISTO', '#6 caja6']);
  // "Volver a la cola", desde el celular que no lo había marcado.
  await marcarListo(A, 5, null);
  await dormir(ESPERA_AVISO);
  for (const lista of [verNube(), verMemoria(A), verMemoria(B)]) assert.deepEqual(lista.slice(-2), ['#5 caja5', '#6 caja6']);
  t.diagnostic(`en B: ${verMemoria(B).join(' | ')}`);
});

test('en vivo: Cocina marca "listo" y se arrepiente: Caja no lo vuelve a poner', opciones, async () => {
  await enVivo();
  await marcarListo(B, 1);
  await dormir(ESPERA_AVISO);
  assert.equal(verMemoria(A)[0], '#1 caja1 LISTO');
  await marcarListo(B, 1, null);   // A no guardó nada entre medio: su referencia es solo la del aviso
  await dormir(ESPERA_AVISO);
  assert.equal(verMemoria(A)[0], '#1 caja1');
  await vender(A, 'caja5');
  await dormir(ESPERA_AVISO);
  for (const lista of [verNube(), verMemoria(A), verMemoria(B)]) assert.deepEqual([lista[0], lista[4]], ['#1 caja1', '#5 caja5']);
});

test('en vivo: a Caja no se le avisa de sus propias ventas', opciones, async () => {
  await enVivo();
  const antes = A.entregas.length;
  for (const n of [5, 6, 7]) { await vender(A, `caja${n}`); await dormir(ESPERA_AVISO); }
  assert.equal(A.entregas.length, antes);
  assert.equal(verMemoria(B).length, 7);
});

test('en vivo: un aviso atrasado no borra una venta que se acaba de subir', opciones, async () => {
  await enVivo();
  A.retener = true;
  await marcarListo(B, 1);
  await dormir(ESPERA_AVISO);       // este aviso queda en camino, sin la #5
  await vender(A, 'caja5');
  await dormir(ESPERA_AVISO);       // ya subió
  assert.equal(A.pendientes().length, 0);
  const [escucha] = A.escuchas;
  const siguientes = escucha.retenidos.splice(1);
  A.soltarAvisos();                 // llega solo el viejo
  assert.equal(verMemoria(A).at(-1), '#5 caja5');
  assert.deepEqual(ver(await A.datos.leerEvento('feria')), ['#1 caja1 LISTO', '#2 caja2', '#3 caja3', '#4 caja4', '#5 caja5']);
  for (const aviso of siguientes) escucha.entregar(aviso);
  assert.deepEqual(verMemoria(A), ['#1 caja1 LISTO', '#2 caja2', '#3 caja3', '#4 caja4', '#5 caja5']);
});

test('en vivo: si llega un aviso mientras se guarda, espera, y no se pierde nada', opciones, async () => {
  await enVivo();
  A.retener = true;
  await marcarListo(B, 1);
  await vender(B, 'cajaB');
  await dormir(ESPERA_AVISO);
  // La lectura antes de guardar se demora (pantalla de Cierre con mala señal) y ahí llegan los avisos.
  A.location.hash = '#cierre';
  A.red = 'nunca';
  A.firebase.volverAEsperar();
  const { ventas, crearId, cajaEvento } = A.memoria;
  const guardando = A.caja.guardarAvance();
  await dormir(500);
  const antes = A.entregas.length;
  A.soltarAvisos();
  assert.equal(A.entregas.length, antes, 'no se avisa a mitad de un guardado');
  cajaEvento.ultimoNumero = 5;
  ventas.push({ ...structuredClone(ventas[3]), id: crearId('venta'), numero: 5, nombre: 'cajaA', hora: new Date().toISOString() });
  assert.equal(await guardando, true);
  await dormir(50);
  assert.equal(A.entregas.length, antes + 1);
  const todas = ['#1 caja1 LISTO', '#2 caja2', '#3 caja3', '#4 caja4', '#5 cajaA', '#5 cajaB'];
  assert.deepEqual(verMemoria(A).sort(), todas);
  await A.subir();
  await dormir(ESPERA_AVISO);
  assert.deepEqual(verNube().sort(), todas);
  assert.deepEqual(verMemoria(B).sort(), todas);
});

test('en vivo: una venta que no se pudo guardar sigue en Caja cuando llega un aviso, y se sube después', opciones, async () => {
  await enVivo();
  A.espacio = 0;
  const { ventas, crearId, cajaEvento } = A.memoria;
  cajaEvento.ultimoNumero = 5;
  ventas.push({ ...structuredClone(ventas[3]), id: crearId('venta'), numero: 5, nombre: 'caja5', hora: new Date().toISOString() });
  assert.equal(await A.caja.guardarAvance(), false);
  await marcarListo(B, 2);
  await dormir(ESPERA_AVISO);
  const todas = ['#1 caja1', '#2 caja2 LISTO', '#3 caja3', '#4 caja4', '#5 caja5'];
  assert.deepEqual(verMemoria(A), todas);
  assert.equal(verNube().length, 4);
  A.espacio = Infinity;
  assert.equal(await A.caja.guardarAvance(), true);   // la referencia no la dio por guardada
  await dormir(ESPERA_AVISO);
  assert.deepEqual(verNube(), todas);
  assert.deepEqual(verMemoria(B), todas);
});

test('en vivo, sin señal: al volver llega todo, sin perder ni duplicar', opciones, async () => {
  await enVivo();
  A.red = B.red = 'sin';
  await vender(A, 'cajaA');
  await marcarListo(B, 1);
  await vender(B, 'cajaB');
  await dormir(ESPERA_AVISO);
  assert.equal(verMemoria(A).length, 5);
  await A.subir();
  await B.subir();
  await dormir(ESPERA_AVISO);
  const todas = ['#1 caja1 LISTO', '#2 caja2', '#3 caja3', '#4 caja4', '#5 cajaA', '#5 cajaB'];
  for (const lista of [verNube(), verMemoria(A), verMemoria(B)]) assert.deepEqual(lista, todas);
  // La cuenta recibe la venta, pero la respuesta se pierde: el aviso la trae igual y no se duplica.
  A.red = 'llega';
  await vender(A, 'cajaA-6');
  await dormir(ESPERA_AVISO);
  assert.equal(verMemoria(B).at(-1), '#6 cajaA-6');
  await A.subir();
  await dormir(ESPERA_AVISO);
  assert.deepEqual(verNube(), [...todas, '#6 cajaA-6']);
  assert.deepEqual(verMemoria(A), verNube());
});

test('en vivo: B cierra el evento y A tiene una venta sin guardar: primero se guarda la venta', opciones, async () => {
  await enVivo();
  const { ventas, crearId, cajaEvento } = A.memoria;
  A.espacio = 0;
  cajaEvento.ultimoNumero = 5;
  ventas.push({ ...structuredClone(ventas[3]), id: crearId('venta'), numero: 5, nombre: 'caja5', hora: new Date().toISOString() });
  assert.equal(await A.caja.guardarAvance(), false);
  await cerrar(B);
  await dormir(ESPERA_AVISO);
  assert.equal(cajaEvento.cerrado, false);
  A.espacio = Infinity;
  assert.equal(await A.caja.guardarAvance(), true);
  await dormir(ESPERA_AVISO);
  assert.equal(cajaEvento.cerrado, true);
  assert.equal(enNube().contenido.estado, 'cerrado');
  assert.equal(verNube().at(-1), '#5 caja5');
  assert.match(A.avisos().join(), /ventas que llegaron después del cierre/);
});

test('en vivo: al cerrar sesión se deja de escuchar en el momento, y al volver a entrar se sigue', opciones, async () => {
  await enVivo();
  await A.firebase.cerrarSesion();
  assert.equal(A.escuchas.size, 0);
  const antes = A.entregas.length;
  await marcarListo(B, 1);
  await dormir(ESPERA_AVISO);
  assert.equal(A.entregas.length, antes);
  assert.deepEqual([...A.guardado.keys()].filter((clave) => clave.startsWith('tetristruck-copia')), []);
  A.auth.currentUser = { uid: UID };
  A.sesionCambio(A.auth.currentUser);
  await dormir(ESPERA_AVISO);
  assert.equal(verMemoria(A)[0], '#1 caja1 LISTO');
  // Entra otra persona: lo de la memoria es de la primera cuenta, y no se mezcla.
  A.auth.currentUser = { uid: 'otra' };
  A.sesionCambio(A.auth.currentUser);
  const alCambiar = A.entregas.length;
  await marcarListo(B, 2);
  await dormir(ESPERA_AVISO);
  assert.equal(A.entregas.length, alCambiar);
  assert.equal(verMemoria(A)[1], '#2 caja2');
  B.dejar();
  assert.equal(B.escuchas.size, 0);
});

test('en vivo: si se corta por un error, vuelve a escuchar solo', opciones, async () => {
  await enVivo();
  A.cortarEscuchas('unavailable');
  assert.equal(A.escuchas.size, 0);
  await marcarListo(B, 1);
  await esperarQue(() => verMemoria(A)[0] === '#1 caja1 LISTO');   // reintenta a los 3 segundos
  assert.equal(A.escuchas.size, 1);
  assert.equal(verMemoria(A)[0], '#1 caja1 LISTO');
  A.cortarEscuchas('unavailable');
  A.dejar();                       // se dejó de escuchar mientras esperaba para reintentar
  await dormir(3500);
  assert.equal(A.escuchas.size, 0);
});

test('en vivo: Cocina abierta antes de iniciar el evento se entera sola', opciones, async () => {
  await A.abrir();
  await B.abrir();
  assert.equal(await B.caja.recuperarEvento(), false);
  let avisos = 0;
  const dejar = B.datos.escucharEnCurso(() => { avisos += 1; });
  await dormir(ESPERA_AVISO);
  assert.equal(avisos, 0);
  await iniciarEvento(A);
  await vender(A, 'caja1');
  await dormir(ESPERA_AVISO);
  assert.ok(avisos > 0);
  assert.equal(await B.caja.recuperarEvento(), true);
  dejar();
  assert.equal(B.escuchas.size, 0);
  assert.deepEqual(verMemoria(B), ['#1 caja1']);
  // Uno que este celular ya cerró sin señal no aparece, aunque en la cuenta siga en curso.
  B.red = 'sin';
  await cerrar(B);
  avisos = 0;
  B.datos.escucharEnCurso(() => { avisos += 1; });
  await dormir(50);
  for (const escucha of B.escuchas) escucha.mandar({ docs: [foto(`negocios/${UID}/eventos/feria`)], metadata: { fromCache: false } });
  await dormir(ESPERA_AVISO);
  assert.equal(avisos, 0);
});

test('en vivo, sin sesión: no hacen nada y devuelven una función', opciones, async () => {
  A.guardado.delete('tetristruck-cuenta');
  A.auth.currentUser = null;
  await A.abrir();
  const dejar = [A.datos.escucharEvento('feria', () => assert.fail()), A.datos.escucharEnCurso(() => assert.fail())];
  await dormir(ESPERA_AVISO);
  assert.equal(A.escuchas.size, 0);
  for (const funcion of dejar) funcion();
});

test('en vivo: vender sigue igual de rápido con 500 ventas y avisos llegando', opciones, async (t) => {
  await enVivo();
  const { ventas, crearId, cajaEvento } = A.memoria;
  for (let n = 5; n <= 500; n += 1) ventas.push({ ...structuredClone(ventas[0]), id: crearId('venta') + n, numero: n, nombre: `caja${n}`, hora: new Date().toISOString() });
  cajaEvento.ultimoNumero = 500;
  await A.caja.guardarAvance();
  await dormir(ESPERA_AVISO * 2);
  assert.equal(B.memoria.ventas.length, 500);
  const medir = async () => {
    const tiempos = [];
    for (let i = 0; i < 20; i += 1) {
      const antes = performance.now();
      await vender(A, `mas${i}`);
      tiempos.push(performance.now() - antes);
      await dormir(200);
    }
    return tiempos.sort((a, b) => a - b)[10];
  };
  const escuchando = await medir();
  A.dejar();
  const sinEscuchar = await medir();
  t.diagnostic(`una venta con 500 anteriores: ${escuchando.toFixed(1)} ms escuchando y ${sinEscuchar.toFixed(1)} ms sin escuchar (en este computador)`);
  assert.ok(escuchando < 100, 'guardar una venta se puso lento');
});

// S6. Cada cambio vuelve a bajar el evento completo a cada celular que escucha.
test('en vivo: cuánto consume un evento de 200 ventas', opciones, async (t) => {
  await A.abrir();
  await iniciarEvento(A);
  await A.subir();
  const enFormatoDeRed = (v) => {   // como lo escribe Firestore: cada dato con su tipo
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enFormatoDeRed) } };
    if (v !== null && typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([c, d]) => [c, enFormatoDeRed(d)])) } };
    if (typeof v === 'number') return { integerValue: String(v) };
    if (typeof v === 'boolean') return { booleanValue: v };
    return v === null ? { nullValue: null } : { stringValue: v };
  };
  const documento = structuredClone(enNube());
  let [cambios, enRed, ultimo] = [0, 0, 0];
  const subir = () => {
    documento.cambios = [...documento.cambios, `cambio-de-largo-normal-${cambios}`].slice(-100);
    cambios += 1;
    ultimo = JSON.stringify(enFormatoDeRed(documento)).length;
    enRed += ultimo;
  };
  for (let n = 1; n <= 200; n += 1) {
    documento.contenido.ventas.push({
      id: `venta-lq3x9k2a-${1000 + n}`, eventoId: 'evento-lq3x9k2a-4f7h', hora: '2027-01-09T15:00:00.000Z', numero: n, canal: 'ventanilla', nombre: 'Camila',
      telefono: null, retiro: null, items: [{ productoId: 'completo-italiano', cantidad: 2, precio: 2500 }, { productoId: 'bebida-coca', cantidad: 1, precio: 1200 }],
      total: 6200, medioPago: 'efectivo', pagado: true, verificada: true, listo: null });
    subir();
    if (n > 3) { documento.contenido.ventas[n - 4].listo = '2027-01-09T15:05:00.000Z'; subir(); }
  }
  const mb = (bytes) => (bytes / 1e6).toFixed(1);
  t.diagnostic(`200 ventas y 197 "listo": ${cambios} cambios = ${cambios} lecturas por celular que escucha`);
  t.diagnostic(`baja hasta ${mb(enRed)} MB por celular, sin comprimir; el evento termina en ${mb(ultimo)} MB en la red y ${mb(tamanoDocumento(documento))} MB guardado`);
  assert.ok(tamanoDocumento(documento) < 200000);
});

test('en vivo, al azar: dos celulares venden y marcan a la vez, con cortes y avisos atrasados', opciones, async (t) => {
  let semilla = 11;
  const azar = (n) => { semilla = (semilla * 16807) % 2147483647; return semilla % n; };
  await enVivo();
  const vendidas = verNube().map((texto) => texto.split(' ')[1]);
  const [listos, celus] = [new Map(), [A, B]];
  for (let paso = 0; paso < 250; paso += 1) {
    const celular = celus[azar(2)];
    const accion = azar(12);
    if (accion <= 4) {
      vendidas.push(`p${paso}`);
      const venta = vender(celular, `p${paso}`);
      if (azar(2)) await venta;       // a veces la siguiente parte antes de que esta termine
    } else if (accion <= 7) {
      const venta = celular.memoria.ventas[azar(celular.memoria.ventas.length)];
      if (!listos.has(venta.id)) {
        listos.set(venta.id, `listo-${paso}`);
        venta.listo ??= `listo-${paso}`;
        celular.caja.guardarAvance();
      }
    } else if (accion === 8) celular.red = ['sin', 'nunca', 'llega'][azar(3)];
    else if (accion === 9) { celular.red = 'bien'; celular.window.escuchas.online(); }
    else if (accion === 10) celular.retener = true;
    else celular.soltarAvisos();
    if (azar(3) === 0) await dormir(azar(120));
  }
  for (const celular of celus) celular.soltarAvisos();
  for (const celular of celus) await celular.subir();
  await dormir(ESPERA_AVISO);
  const { ventas } = enNube().contenido;
  assert.deepEqual(ventas.map((venta) => venta.nombre).sort(), vendidas.sort());
  assert.deepEqual(ventas.filter((venta) => venta.listo).map((venta) => venta.id).sort(), [...listos.keys()].sort());
  const porId = (lista) => [...lista].sort((a, b) => a.id.localeCompare(b.id));
  for (const celular of celus) assert.deepEqual(porId(celular.memoria.ventas), porId(ventas));
  t.diagnostic(`al azar: ${ventas.length} ventas y ${listos.size} "listo", todos en la cuenta y en los dos celulares`);
});

// ---------- Agrupar da lo mismo que no agrupar ----------

test('agrupar cambios al azar deja el evento igual que subirlos de a uno', async () => {
  let semilla = 7;
  const azar = (n) => { semilla = (semilla * 16807) % 2147483647; return semilla % n; };
  const ruta = 'eventos/x';
  for (let vuelta = 0; vuelta < 60; vuelta += 1) {
    const cuenta = new Map([[ruta, { contenido: { id: 'x', estado: 'en-curso', ventas: [], enCurso: { agotamientos: {}, noAtendidos: [], incidentes: [], ultimoNumero: 0 } }, cambios: [] }]]);
    const juntos = structuredClone(cuenta);
    const conRed = (donde, internet) => {
      let lista = [];
      return crearSincronizador({ enLinea: internet, pendientes: { leer: () => structuredClone(lista), escribir: (l) => { lista = structuredClone(l); } },
        nube: { leer: async (r) => structuredClone(donde.get(r)), transaccion: async (r, f) => { const n = f(structuredClone(donde.get(r))); if (n) donde.set(r, structuredClone(n)); } } });
    };
    let senal = true;
    const [deAUno, agrupado] = [conRed(cuenta, () => true), conRed(juntos, () => senal)];
    await deAUno.leer(ruta); await agrupado.leer(ruta);
    senal = false;
    let base = structuredClone(cuenta.get(ruta).contenido);
    for (let paso = 0; paso < 8; paso += 1) {
      const mio = structuredClone(base);
      const accion = azar(6);
      if (accion <= 1) { mio.enCurso.ultimoNumero += 1; mio.ventas.push({ id: `v${paso}`, numero: mio.enCurso.ultimoNumero, listo: null, hora: `h${paso}` }); }
      if (accion === 2 && mio.ventas.length) { const venta = mio.ventas[azar(mio.ventas.length)]; venta.listo = venta.listo ? null : 'hora'; }
      if (accion === 3) { if (mio.enCurso.agotamientos.pan) delete mio.enCurso.agotamientos.pan; else mio.enCurso.agotamientos.pan = 'hora'; }
      if (accion === 4) { if (mio.stockInicial) { delete mio.stockInicial; delete mio.cargaConfirmadaEn; } else { mio.stockInicial = { pan: azar(5) }; mio.cargaConfirmadaEn = 'hora'; } }
      if (accion === 5) mio.enCurso.noAtendidos.push({ id: `n${paso}` });
      await deAUno.guardar(ruta, mio, base); await deAUno.subir();
      await agrupado.guardar(ruta, mio, base);
      base = mio;
    }
    senal = true;
    assert.ok(agrupado.cuantosPendientes() <= 1);
    await agrupado.subir();
    assert.deepEqual(juntos.get(ruta).contenido, cuenta.get(ruta).contenido, `vuelta ${vuelta}`);
    assert.deepEqual(juntos.get(ruta).contenido, base);
  }
});
