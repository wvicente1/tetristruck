// Conexión a Firebase: inicio de sesión del dueño (Authentication) y sus datos (Cloud Firestore).
// Responsable: Persona 1 (Simon).
//
// - Si no existe js/firebase-config.js, o nadie inició sesión, la app funciona igual que antes,
//   con los datos del navegador (localStorage). Ver js/firebase-config.ejemplo.js.
// - Con sesión, todo queda bajo negocios/{uid del dueño}/..., y las reglas (firestore.rules) hacen
//   que cada dueño vea solo lo suyo.
// - Dos dispositivos a la vez no se pisan: ver js/logica/cuenta.js.
// - Sin internet, o si Firebase no carga, se usa la copia de la cuenta que quedó en este dispositivo.
// - Firebase se importa directo desde Google (sin npm), y solo si hay configuración.

import {
  elegirDestino, partesDeRuta, crearSincronizador, errorConCodigo, esSinInternet, mensajeDeError, tamanoDocumento,
  RUTAS, TAMANO_AVISO,
} from './logica/cuenta.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const CLAVE_CUENTA = 'tetristruck-cuenta';           // uid con sesión en este dispositivo ('' = ninguno)
const CLAVE_PENDIENTES = 'tetristruck-pendientes';   // + '-' + uid: cambios que faltan por subir
const CLAVE_COPIA = 'tetristruck-copia';             // + '-' + uid + '-menu': lo último visto de la cuenta
const REINTENTAR_CADA = 20000;

// ---------- Conexión ----------

let promesaConexion = null;
let conexion = null;          // { auth, db, moduloAuth, moduloFirestore }
let sincronizador = null;     // el de la cuenta en uso (también sin internet, con su copia), o null

// Conecta una sola vez. Devuelve null si este computador no tiene js/firebase-config.js.
export function conectarFirebase() {
  promesaConexion ??= conectar().catch((error) => {
    promesaConexion = null;   // para poder reintentar cuando vuelva internet
    throw error;
  });
  return promesaConexion;
}

async function conectar() {
  if (typeof window === 'undefined') return null;   // pruebas con Node: sin Firebase
  const firebaseConfig = await leerConfiguracion();
  if (!firebaseConfig) return null;

  let modulos;
  try {
    modulos = await Promise.all(['app', 'auth', 'firestore'].map((parte) => import(`${SDK}/firebase-${parte}.js`)));
  } catch {
    throw errorConCodigo('sin-conexion');
  }
  const [{ initializeApp, getApps }, moduloAuth, moduloFirestore] = modulos;
  const app = getApps()[0] ?? initializeApp(firebaseConfig);
  const auth = moduloAuth.getAuth(app);
  auth.languageCode = 'es';
  const { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } = moduloFirestore;
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),   // copia para leer sin internet
  });
  conexion = { auth, db, moduloAuth, moduloFirestore };

  await auth.authStateReady();   // espera a saber si ya había una sesión guardada
  moduloAuth.onAuthStateChanged(auth, cambioUsuario);
  if (auth.currentUser) cambioUsuario(auth.currentUser);
  else olvidarSesion();   // la sesión ya no vale: tampoco se usa la copia
  return conexion;
}

// Pregunta primero si el archivo existe, para distinguir "no hay configuración" de "no hay internet".
async function leerConfiguracion() {
  const direccion = new URL('./firebase-config.js', import.meta.url);
  let respuesta;
  try {
    respuesta = await fetch(direccion);
  } catch {
    throw errorConCodigo('sin-conexion');
  }
  if (!respuesta.ok) return null;
  const modulo = await import(direccion).catch(() => null);
  if (!modulo?.firebaseConfig?.apiKey || !modulo.firebaseConfig.projectId) throw errorConCodigo('config-mala');
  return modulo.firebaseConfig;
}

// ---------- Sesión ----------

const avisarA = new Set();
let uidActual = null;

function cambioUsuario(usuario) {
  const uid = usuario?.uid ?? null;
  if (uid === uidActual) return;
  uidActual = uid;
  if (uid) {
    guardarClave(CLAVE_CUENTA, uid);
    sincronizador = sincronizadorDe(uid);
    sincronizador.subir();   // lo que quedó pendiente de la vez anterior
  } else {
    olvidarSesion();
  }
  for (const funcion of avisarA) funcion(usuarioActual());
}

function olvidarSesion() {
  guardarClave(CLAVE_CUENTA, '');
  sincronizador = null;
}

// ¿Los datos son los de una cuenta? También es true sin internet, cuando se usa su copia.
export function usandoCuenta() {
  return sincronizador !== null;
}

export function usuarioActual() {
  const usuario = conexion?.auth.currentUser;
  return usuario ? { uid: usuario.uid, correo: usuario.email } : null;
}

// Llama a la función cada vez que alguien entra o sale. Devuelve otra función para dejar de avisar.
export function alCambiarUsuario(funcion) {
  avisarA.add(funcion);
  return () => avisarA.delete(funcion);
}

async function conAuth(hacer) {
  const conectado = await conectarFirebase();
  if (!conectado) throw errorConCodigo('config-mala');
  await hacer(conectado.moduloAuth, conectado.auth);
  cambioUsuario(conectado.auth.currentUser);
  return usuarioActual();
}

export function iniciarSesionConCorreo(correo, contrasena) {
  return conAuth((m, auth) => m.signInWithEmailAndPassword(auth, correo.trim(), contrasena));
}

export function crearCuentaConCorreo(correo, contrasena) {
  return conAuth((m, auth) => m.createUserWithEmailAndPassword(auth, correo.trim(), contrasena));
}

export function iniciarSesionConGoogle() {
  return conAuth((m, auth) => m.signInWithPopup(auth, new m.GoogleAuthProvider()));
}

// Lo que falte por subir queda anotado en el navegador y se sube al volver a entrar con la misma cuenta.
// La copia se borra, para que no quede en un dispositivo donde ya nadie tiene la sesión abierta.
export async function cerrarSesion() {
  const uid = usuarioActual()?.uid;
  await conAuth((m, auth) => m.signOut(auth));
  if (uid) borrarCopias(uid);
  quitarAviso('pendientes');
}

// ---------- Leer y guardar en la cuenta ----------

const sincronizadores = new Map();   // uid → el suyo

// Uno solo por cuenta, con o sin conexión: si Firebase carga después, la pantalla que ya estaba
// abierta puede guardar sin problema.
function sincronizadorDe(uid) {
  if (!sincronizadores.has(uid)) sincronizadores.set(uid, nuevoSincronizador(uid));
  return sincronizadores.get(uid);
}

function nuevoSincronizador(uid) {
  const documento = (ruta) => conexion.moduloFirestore.doc(conexion.db, ...partesDeRuta(uid, ruta));
  const enLinea = () => conexion !== null && navigator.onLine;
  const datosDe = (foto) => (foto.exists() ? { contenido: foto.data().contenido, cambios: foto.data().cambios ?? [] } : null);
  const clave = `${CLAVE_PENDIENTES}-${uid}`;
  const propio = crearSincronizador({
    nube: {
      // Siempre desde internet: getDoc puede responder con su copia sin avisar, y esa puede ser vieja.
      async leer(ruta) {
        if (!enLinea()) throw errorConCodigo('sin-conexion');
        return datosDe(await conexion.moduloFirestore.getDocFromServer(documento(ruta)));
      },
      async leerCache(ruta) {
        return conexion ? datosDe(await conexion.moduloFirestore.getDocFromCache(documento(ruta))) : null;
      },
      async transaccion(ruta, funcion) {
        if (!conexion) throw errorConCodigo('sin-conexion');
        await conexion.moduloFirestore.runTransaction(conexion.db, async (transaccion) => {
          const nuevo = funcion(datosDe(await transaccion.get(documento(ruta))));
          if (nuevo) transaccion.set(documento(ruta), nuevo);
        });
      },
    },
    pendientes: {
      leer: () => leerClave(clave) ?? [],
      escribir: (lista) => localStorage.setItem(clave, JSON.stringify(lista)),
    },
    copias: { leer: (ruta) => leerCopia(uid, ruta), escribir: (ruta, dato) => escribirCopia(uid, ruta, dato) },
    enLinea,
    alCambiar: (estado) => { if (propio === sincronizador) mostrarEstado(estado); },
  });
  return propio;
}

// ('abc', 'datos/menu') → 'tetristruck-copia-abc-menu'
function claveCopia(uid, ruta) {
  return `${CLAVE_COPIA}-${uid}-${ruta.split('/').at(-1)}`;
}

// La copia, null si se leyó con internet y no existe, o undefined si nunca se leyó (o está dañada).
function leerCopia(uid, ruta) {
  const copia = leerClave(claveCopia(uid, ruta));
  if (copia?.noExiste === true) return null;
  return copia?.contenido && Array.isArray(copia.cambios) ? copia : undefined;
}

// Si el documento no existe en la cuenta, queda una marca: así, sin internet se sabe que se leyó bien.
// Si no cabe en el navegador se borra: es mejor sin copia que con una vieja.
function escribirCopia(uid, ruta, documento) {
  const clave = claveCopia(uid, ruta);
  try {
    localStorage.setItem(clave, JSON.stringify(documento ?? { noExiste: true }));
  } catch {
    localStorage.removeItem(clave);
  }
}

function borrarCopias(uid) {
  for (const ruta of Object.values(RUTAS)) localStorage.removeItem(claveCopia(uid, ruta));
}

// El sincronizador de la cuenta, o null si hay que usar el navegador.
async function sesion() {
  let fallo = null;
  await conectarFirebase().catch((error) => { fallo = error; });
  const uidGuardado = leerTexto(CLAVE_CUENTA);
  const destino = elegirDestino({
    conSesion: sincronizador !== null, fallo: fallo !== null, habiaSesion: Boolean(uidGuardado),
  });
  if (destino === 'copia') sincronizador = sincronizadorDe(uidGuardado);
  return destino === 'navegador' ? null : sincronizador;
}

async function sesionObligatoria() {
  const actual = await sesion();
  if (!actual) throw errorConCodigo('sesion-cambiada');
  return actual;
}

// Un documento de la cuenta (ej.: 'datos/menu'), o null si no existe.
export async function leerDocumento(ruta) {
  return (await sesionObligatoria()).leer(ruta);
}

// Guarda solo lo que cambió entre "base" (como se leyó) y "datos". Devuelve cómo quedó.
export async function guardarDocumento(ruta, datos, base) {
  return (await sesionObligatoria()).guardar(ruta, datos, base);
}

export function cambiosPendientes() {
  return sincronizador?.cuantosPendientes() ?? 0;
}

// Vuelve a intentar cuando regresa la señal, y cada cierto rato por si falló por otra cosa.
if (typeof window !== 'undefined') {
  window.addEventListener('online', reintentar);
  setInterval(() => { if (cambiosPendientes() > 0) reintentar(); }, REINTENTAR_CADA);
}

// Si Firebase no había cargado, primero se conecta.
async function reintentar() {
  if (!sincronizador) return;
  if (!conexion) await conectarFirebase().catch(() => {});
  sincronizador?.subir();
}

// ---------- Almacén: el mismo dato, en la cuenta o en el navegador ----------

// Cada archivo de datos (menu-datos.js, stock.js…) crea el suyo con:
// - ruta y clave: dónde va en Firestore y en localStorage.
// - validar(guardado): el dato listo para usar, o null si falta o está dañado.
// - porDefecto(): con qué se parte si no hay nada guardado.
// - soloCampos (opcional): los únicos campos que se guardan.
// - paraNavegador (opcional): último arreglo antes de guardar en el navegador.
// - obtenerSesion: solo la cambian las pruebas.
export function crearAlmacen({
  ruta, clave, validar, porDefecto, soloCampos, paraNavegador = (valor) => valor, obtenerSesion = sesion,
}) {
  const elegirCampos = (valor) => (soloCampos ? Object.fromEntries(soloCampos.map((campo) => [campo, valor[campo]])) : valor);

  // Cómo estaba cada dato cuando se leyó, para saber después qué cambió.
  const lecturas = new WeakMap();
  let ultimaLectura = null;

  function recordar(valor, origen) {
    ultimaLectura = { origen, base: structuredClone(valor) };
    lecturas.set(valor, ultimaLectura);
  }

  async function leerCrudo(actual, conocido) {
    if (!actual) return leerClave(clave);
    const visto = conocido ? actual.leerConocido(ruta) : null;
    return visto ?? actual.leer(ruta);
  }

  const almacen = {
    // "conocido": usa lo último visto, sin volver a preguntar a la cuenta.
    async leer({ conocido = false } = {}) {
      quitarAviso('error');
      const actual = await conAviso(obtenerSesion);
      const valor = validar(await conAviso(() => leerCrudo(actual, conocido))) ?? porDefecto();
      recordar(valor, actual);
      return valor;
    },

    async existe() {
      return validar(await conAviso(async () => leerCrudo(await obtenerSesion()))) !== null;
    },

    // "base" es opcional: cómo estaba el dato cuando se empezó a editar.
    async guardar(valor, base) {
      quitarAviso('error');
      const actual = await conAviso(obtenerSesion);
      const lectura = lecturas.get(valor) ?? ultimaLectura;
      return conAviso(async () => {
        // Se leyó de un lado y se guardaría en otro (alguien entró o salió en otra ventana).
        if (lectura && lectura.origen !== actual) throw errorConCodigo('sesion-cambiada');
        if (!actual) {
          const final = paraNavegador(elegirCampos(valor));
          localStorage.setItem(clave, JSON.stringify(final));
          return final;
        }
        const antes = base ?? lectura?.base ?? await almacen.leer();
        const resultado = await actual.guardar(ruta, elegirCampos(valor), elegirCampos(antes));
        recordar(valor, actual);
        avisarTamano(resultado);
        return resultado;
      });
    },

    // Los datos de este navegador, aunque haya sesión. null si no hay.
    delNavegador: () => validar(leerClave(clave)),

    // Sube los datos del navegador si la cuenta no los tiene. Devuelve si los subió.
    async subirDelNavegador() {
      const actual = await obtenerSesion();
      if (!actual) throw errorConCodigo('sesion-cambiada');
      return actual.crearSiFalta(ruta, almacen.delNavegador());
    },
  };
  return almacen;
}

// ---------- localStorage ----------

function leerTexto(clave) {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

// Lo guardado con esa clave, o null si no hay nada o el dato está dañado.
export function leerClave(clave) {
  try {
    return JSON.parse(localStorage.getItem(clave));
  } catch {
    return null;
  }
}

function guardarClave(clave, texto) {
  try {
    localStorage.setItem(clave, texto);
  } catch {
    // sin espacio: solo se pierde el recuerdo de que había sesión
  }
}

// ---------- Avisos en la pantalla ----------
// Van sobre la barra de pestañas, en cualquier pantalla: guardar puede fallar en Menú, Inventario, etc.

const avisos = new Map();   // tipo → texto

async function conAviso(hacer) {
  try {
    return await hacer();
  } catch (error) {
    ponerAviso('error', mensajeDeError(error));
    throw error;
  }
}

function mostrarEstado({ pendientes, error }) {
  if (pendientes === 0) { quitarAviso('pendientes'); return; }
  const cuantos = pendientes === 1 ? '1 cambio guardado solo en este dispositivo' : `${pendientes} cambios guardados solo en este dispositivo`;
  const sinSenal = !error || esSinInternet(error);
  const motivo = sinSenal ? 'Sin conexión.' : mensajeDeError(error);
  ponerAviso('pendientes', `${motivo} ${cuantos}: se suben cuando vuelva internet y la app esté abierta. `
    + 'Si en otro dispositivo cambian el mismo dato, queda lo último que se suba.');
}

function avisarTamano(datos) {
  if (tamanoDocumento(datos) > TAMANO_AVISO) {
    ponerAviso('tamano', 'Estos datos ya ocupan más del 80 % de lo que cabe en la cuenta. Avísale a quien mantiene la app.');
  }
}

function ponerAviso(tipo, texto) {
  avisos.set(tipo, texto);
  dibujarAvisos();
}

function quitarAviso(tipo) {
  if (avisos.delete(tipo)) dibujarAvisos();
}

function dibujarAvisos() {
  if (typeof document === 'undefined') return;
  let caja = document.getElementById('avisos-cuenta');
  if (!caja) {
    caja = document.createElement('div');
    caja.id = 'avisos-cuenta';
    caja.setAttribute('role', 'status');
    caja.style.cssText = `position: fixed; left: 8px; right: 8px; z-index: 15; max-width: 624px; margin: 0 auto;
      bottom: calc(var(--alto-barra-pestanas) + var(--margen-seguro-abajo) + 8px); display: grid; gap: 6px;`;
    document.body.append(caja);
  }
  caja.replaceChildren(...[...avisos].map(([tipo, texto]) => cajaAviso(tipo, texto)));
}

function cajaAviso(tipo, texto) {
  const aviso = document.createElement('div');
  aviso.style.cssText = `display: flex; gap: 8px; align-items: center; padding: 8px 8px 8px 12px; border-radius: 10px;
    background: #1f2328; color: #fff; font-size: 0.85rem; line-height: 1.35; box-shadow: 0 4px 16px rgb(0 0 0 / 30%);`;
  const parrafo = document.createElement('span');
  parrafo.style.cssText = 'flex: 1; min-width: 0; overflow-wrap: anywhere;';
  parrafo.textContent = texto;
  const cerrar = document.createElement('button');
  cerrar.type = 'button';
  cerrar.textContent = '✕';
  cerrar.setAttribute('aria-label', 'Cerrar aviso');
  cerrar.style.cssText = 'flex: none; width: 40px; height: 40px; border: none; background: none; color: inherit; font: inherit; cursor: pointer;';
  cerrar.addEventListener('click', () => quitarAviso(tipo));
  aviso.append(parrafo, cerrar);
  return aviso;
}
