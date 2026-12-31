// Conexión a Firebase: inicio de sesión del dueño (Authentication) y sus datos (Cloud Firestore).
// Responsable: Persona 1 (Simon).
//
// - Si no existe js/firebase-config.js, o nadie inició sesión, la app funciona igual que antes,
//   con los datos del navegador (localStorage). Ver js/firebase-config.ejemplo.js.
// - Con sesión, todo queda bajo negocios/{uid del dueño}/..., y las reglas (firestore.rules) hacen
//   que cada dueño vea solo lo suyo.
// - Dos dispositivos a la vez no se pisan: ver js/logica/cuenta.js.
// - Sin internet, o si Firebase no carga, se usa la copia de la cuenta que quedó en este dispositivo.
// - Con mala señal se espera poco (ESPERA_DATOS en total) y también se usa la copia. Lo que llega tarde
//   queda guardado y se ve al volver a abrir la pestaña: aquí nunca se redibuja una pantalla.
// - Los eventos van aparte, uno por documento: js/eventos-datos.js usa la misma sesión y sincronizador.
//   Además se pueden escuchar: la cuenta avisa sola cuando cambian (docs/cocina-en-vivo.md).
// - Firebase se importa directo desde Google (sin npm), y solo si hay configuración.

import {
  elegirDestino, partesDeRuta, crearSincronizador, errorConCodigo, esSinInternet, mensajeDeError, tamanoDocumento,
  conLimite, crearEspera, diferenciaConCierre, RUTAS, EVENTOS, TAMANO_AVISO, MINIMO_CLAVE_CUENTA,
} from './logica/cuenta.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const CLAVE_CUENTA = 'tetristruck-cuenta';           // uid con sesión en este dispositivo ('' = ninguno)
const CLAVE_PENDIENTES = 'tetristruck-pendientes';   // + '-' + uid: cambios que faltan por subir
const CLAVE_COPIA = 'tetristruck-copia';             // + '-' + uid + '-menu': lo último visto de la cuenta
const REINTENTAR_CADA = 20000;
const ESPERA_DATOS = 4000;       // lo más que una pantalla espera a internet para mostrar sus datos
const PAUSA = 20000;             // si se venció, por este rato se usa la copia sin esperar
const ESPERA_CUENTA = 20000;     // entrar, crear cuenta, recuperar la contraseña y subir los datos
const ESPERA_CONEXION = 30000;   // después se da por perdida y se puede volver a intentar
const ESPERA_LIMPIEZA = 2000;    // borrar la copia de Firestore: si no responde, se deja para la próxima vez

const espera = crearEspera({ limite: ESPERA_DATOS, pausa: PAUSA });

// ---------- Conexión ----------

let promesaConexion = null;
let servicios = null;         // { auth, db, moduloAuth, moduloFirestore }: se crean una sola vez
let conexion = null;          // lo mismo, cuando ya se sabe si hay sesión
let sincronizador = null;     // el de la cuenta en uso (también sin internet, con su copia), o null

// Conecta una sola vez. Devuelve null si este computador no tiene js/firebase-config.js.
export function conectarFirebase() {
  promesaConexion ??= conectar().catch((error) => {
    promesaConexion = null;   // para poder reintentar cuando vuelva internet
    throw error;
  });
  return promesaConexion;
}

// Igual, pero avisa con un error si no responde. La conexión sigue por detrás.
export function esperarConexion() {
  return conLimite(conectarFirebase(), ESPERA_CUENTA);
}

// Al tocar "Reintentar" se vuelve a esperar a internet, aunque recién no haya respondido.
export function volverAEsperar() {
  espera.reanudar();
}

async function conectar() {
  if (typeof window === 'undefined') return null;   // pruebas con Node: sin Firebase
  servicios ??= await crearServicios();
  if (!servicios) return null;
  const { auth, moduloAuth } = servicios;
  // Espera a saber si ya había una sesión guardada.
  await conLimite(auth.authStateReady(), ESPERA_CONEXION, 'sin-conexion');
  if (!auth.currentUser) await borrarCopiaDeFirestore();
  conexion = servicios;
  moduloAuth.onAuthStateChanged(auth, cambioUsuario);
  if (auth.currentUser) cambioUsuario(auth.currentUser);
  else olvidarSesion();   // la sesión ya no vale: tampoco se usa la copia
  return conexion;
}

// Firestore guarda su propia copia de lo que lee (eventos, con el nombre y teléfono de los clientes). Sin sesión
// no tiene que quedar en el dispositivo. Solo se puede borrar antes de usar Firestore: por eso se hace al
// conectar, y Ajustes recarga la app al cerrar sesión.
async function borrarCopiaDeFirestore() {
  const { db, moduloFirestore } = servicios;
  try {
    await conLimite(moduloFirestore.clearIndexedDbPersistence(db), ESPERA_LIMPIEZA);
  } catch (error) {
    console.warn('No se pudo borrar la copia de Firestore; se intenta de nuevo al volver a abrir la app:', error.code ?? error.message);
  }
}

async function crearServicios() {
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
  return { auth, db, moduloAuth, moduloFirestore };
}

// Pregunta primero si el archivo existe, para distinguir "no hay configuración" de "no hay internet".
async function leerConfiguracion() {
  const direccion = new URL('./firebase-config.js', import.meta.url);
  let respuesta;
  try {
    respuesta = await conLimite(fetch(direccion), ESPERA_CONEXION);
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
  if (!usuario) return null;
  const entraCon = (proveedor) => (usuario.providerData ?? []).some(({ providerId }) => providerId === proveedor);
  return {
    uid: usuario.uid, correo: usuario.email, verificado: usuario.emailVerified,
    conGoogle: entraCon('google.com'), conClave: entraCon('password'),
  };
}

// Llama a la función cada vez que alguien entra o sale. Devuelve otra función para dejar de avisar.
export function alCambiarUsuario(funcion) {
  avisarA.add(funcion);
  return () => avisarA.delete(funcion);
}

// Estas acciones sí esperan la respuesta real. "limitar" reparte ESPERA_CUENTA entre conectar y la acción.
async function conAuth(hacer) {
  const hasta = Date.now() + ESPERA_CUENTA;
  const limitar = (promesa, codigo) => conLimite(promesa, hasta - Date.now(), codigo);
  const conectado = await limitar(conectarFirebase());
  if (!conectado) throw errorConCodigo('config-mala');
  await hacer(conectado.moduloAuth, conectado.auth, limitar);
  cambioUsuario(conectado.auth.currentUser);
  return usuarioActual();
}

export function iniciarSesionConCorreo(correo, contrasena) {
  return conAuth((m, auth, limitar) => limitar(m.signInWithEmailAndPassword(auth, correo.trim(), contrasena)));
}

export async function crearCuentaConCorreo(correo, contrasena) {
  if (contrasena.length < MINIMO_CLAVE_CUENTA) throw errorConCodigo('auth/weak-password');
  const usuario = await conAuth((m, auth, limitar) => limitar(
    m.createUserWithEmailAndPassword(auth, correo.trim(), contrasena), 'crear-sin-respuesta',
  ));
  enviarVerificacion().catch(() => {});   // no se espera: la cuenta ya sirve, y en Ajustes se puede pedir otra vez
  return usuario;
}

// Manda un enlace para confirmar que el correo es de quien creó la cuenta.
export function enviarVerificacion() {
  return conAuth((m, auth, limitar) => limitar(m.sendEmailVerification(auth.currentUser)));
}

// Pide a Firebase que envíe el enlace para cambiar la contraseña de la cuenta (no la del modo dueño).
// Si el correo no tiene cuenta tampoco falla: así nadie puede averiguar qué correos la tienen.
export async function recuperarContrasena(correo) {
  if (!correo.trim()) throw errorConCodigo('auth/missing-email');
  await conAuth((m, auth, limitar) => limitar(m.sendPasswordResetEmail(auth, correo.trim())).catch((error) => {
    if (error.code !== 'auth/user-not-found') throw error;
  }));
}

// Sin límite: en la ventana de Google el dueño puede demorarse lo que necesite.
export function iniciarSesionConGoogle() {
  return conAuth((m, auth) => m.signInWithPopup(auth, new m.GoogleAuthProvider()));
}

// Confirman que quien usa el dispositivo es el dueño de la cuenta que ya está abierta: Firebase rechaza otra
// cuenta. Las usa "Olvidé mi contraseña" del modo dueño (js/pestanas/olvide-contrasena.js).
export function confirmarConGoogle() {
  return conAuth((m, auth) => {
    const google = new m.GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' });   // que no pase de largo sin mostrar nada
    return m.reauthenticateWithPopup(conSesion(auth), google);
  });
}

export function confirmarConClave(clave) {
  return conAuth((m, auth, limitar) => {
    const usuario = conSesion(auth);
    return limitar(m.reauthenticateWithCredential(usuario, m.EmailAuthProvider.credential(usuario.email, clave)));
  });
}

function conSesion(auth) {
  if (!auth.currentUser) throw errorConCodigo('sin-sesion');
  return auth.currentUser;
}

// Lo que falte por subir queda anotado en el navegador y se sube al volver a entrar con la misma cuenta.
// La copia se borra, para que no quede en un dispositivo donde ya nadie tiene la sesión abierta. La de Firestore
// se borra al volver a conectar (borrarCopiaDeFirestore): después de esto hay que recargar la app.
export async function cerrarSesion() {
  const uid = usuarioActual()?.uid;
  await conAuth((m, auth) => m.signOut(auth));
  if (uid) borrarCopias(uid);
  avisos.clear();   // eran de esa cuenta
  dibujarAvisos();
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
  const datosDe = (foto) => {
    if (!foto.exists()) return null;
    const { contenido, cambios = [], eliminado } = foto.data();
    return { contenido, cambios, ...(eliminado && { eliminado }) };
  };
  const clave = `${CLAVE_PENDIENTES}-${uid}`;
  // Escucha un documento o una consulta. "crear" recibe los módulos de Firestore y devuelve qué escuchar.
  // Con includeMetadataChanges Firestore avisa también cuando confirma que su copia está al día: sin eso,
  // al volver la señal podría llegar solo el aviso "de la copia", que aquí no se usa porque puede ser viejo.
  const escuchar = (crear, alLlegar, alFallar) => {
    if (propio !== sincronizador) throw errorConCodigo('sesion-cambiada');
    if (!conexion) {
      conectarFirebase().catch(() => {});   // el sincronizador vuelve a intentar en un rato
      throw errorConCodigo('sin-conexion');
    }
    const { onSnapshot } = conexion.moduloFirestore;
    return onSnapshot(crear(conexion.moduloFirestore), { includeMetadataChanges: true },
      (foto) => { if (!foto.metadata.fromCache) alLlegar(foto); }, alFallar);
  };
  const propio = crearSincronizador({
    nube: {
      // Siempre desde internet: getDoc puede responder con su copia sin avisar, y esa puede ser vieja.
      async leer(ruta) {
        if (!enLinea()) throw errorConCodigo('sin-conexion');
        return datosDe(await conexion.moduloFirestore.getDocFromServer(documento(ruta)));
      },
      async leerLista(coleccion) {
        if (!enLinea()) throw errorConCodigo('sin-conexion');
        const { collection, getDocsFromServer } = conexion.moduloFirestore;
        const fotos = await getDocsFromServer(collection(conexion.db, 'negocios', uid, coleccion));
        return new Map(fotos.docs.map((foto) => [`${coleccion}/${foto.id}`, datosDe(foto)]));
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
      async transaccionDoble(ruta1, ruta2, funcion) {
        if (!conexion) throw errorConCodigo('sin-conexion');
        const documentos = [documento(ruta1), documento(ruta2)];
        await conexion.moduloFirestore.runTransaction(conexion.db, async (transaccion) => {
          const fotos = await Promise.all(documentos.map((uno) => transaccion.get(uno)));
          const nuevos = funcion(...fotos.map(datosDe)) ?? [];
          nuevos.forEach((nuevo, i) => { if (nuevo) transaccion.set(documentos[i], nuevo); });
        });
      },
      escuchar(ruta, alLlegar, alFallar) {
        return escuchar(() => documento(ruta), (foto) => alLlegar(datosDe(foto)), alFallar);
      },
      escucharEnCurso(alLlegar, alFallar) {
        const consulta = ({ query, collection, where }) => (
          query(collection(conexion.db, 'negocios', uid, EVENTOS), where('contenido.estado', '==', 'en-curso')));
        return escuchar(consulta, (fotos) => (
          alLlegar(new Map(fotos.docs.map((foto) => [`${EVENTOS}/${foto.id}`, datosDe(foto)])))), alFallar);
      },
    },
    pendientes: {
      leer: () => leerClave(clave) ?? [],
      escribir: (lista) => escribirConEspacio(uid, clave, JSON.stringify(lista)),
    },
    copias: {
      leer: (ruta) => leerCopia(uid, ruta),
      // Una respuesta que llega después de cerrar sesión no vuelve a dejar la copia.
      escribir: (ruta, dato) => { if (leerTexto(CLAVE_CUENTA) === uid) escribirCopia(uid, ruta, dato); },
    },
    enLinea,
    limitar: espera.esperar,
    alCambiar: (estado) => { if (propio === sincronizador) mostrarEstado(estado); },
    alVer: (dato, anterior) => { if (propio === sincronizador) avisarDelEvento(uid, dato, anterior); },
    alFaltar: (cantidad) => { if (propio === sincronizador) avisarFaltan(cantidad); },
  });
  return propio;
}

// ('abc', 'datos/menu') → 'tetristruck-copia-abc-menu'; ('abc', 'eventos/x') → 'tetristruck-copia-abc-eventos/x'
function claveCopia(uid, ruta) {
  return `${CLAVE_COPIA}-${uid}-${ruta.startsWith(`${EVENTOS}/`) ? ruta : ruta.split('/').at(-1)}`;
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
  const texto = JSON.stringify(documento ?? { noExiste: true });
  if (leerTexto(clave) === texto) return;   // al leer la lista, casi todos los eventos vienen iguales
  const { estado, fecha } = documento?.contenido ?? {};
  try {
    escribirConEspacio(uid, clave, texto, estado === 'cerrado' ? fecha : undefined);
  } catch {
    localStorage.removeItem(clave);
  }
}

// Si el navegador está lleno, borra copias de eventos cerrados (del más antiguo al más nuevo) hasta que
// quepa: una venta vale más que la copia de un evento viejo, que sigue en la cuenta. Si no alcanza, falla.
// "antesDe": un evento cerrado solo le quita el lugar a otros más antiguos que él.
function escribirConEspacio(uid, clave, texto, antesDe = '9999') {
  let viejas = null;
  for (;;) {
    try {
      localStorage.setItem(clave, texto);
      return;
    } catch (error) {
      viejas ??= copiasQueSePuedenBorrar(uid, antesDe).filter((otra) => otra !== clave);
      if (viejas.length === 0) throw error;
      localStorage.removeItem(viejas.shift());
    }
  }
}

function copiasQueSePuedenBorrar(uid, antesDe) {
  const conPendientes = new Set((leerClave(`${CLAVE_PENDIENTES}-${uid}`) ?? []).map((cambio) => cambio.ruta));
  return (leerCopia(uid, EVENTOS)?.contenido.rutas ?? [])
    .filter((ruta) => !conPendientes.has(ruta))
    .map((ruta) => ({ clave: claveCopia(uid, ruta), evento: leerCopia(uid, ruta)?.contenido }))
    .filter(({ evento }) => evento?.estado === 'cerrado' && evento.fecha < antesDe)
    .sort((a, b) => a.evento.fecha.localeCompare(b.evento.fecha))
    .map((copia) => copia.clave);
}

function borrarCopias(uid) {
  const eventos = leerCopia(uid, EVENTOS)?.contenido.rutas ?? [];
  for (const ruta of [...Object.values(RUTAS), ...eventos, EVENTOS]) localStorage.removeItem(claveCopia(uid, ruta));
  localStorage.removeItem(claveCierresVistos(uid));
}

// El sincronizador de la cuenta, o null si hay que usar el navegador.
// "rapida": si ya se está usando la cuenta, no espera a que termine de conectar (para guardar).
export async function sesion({ rapida = false } = {}) {
  if (conexion) return sincronizador;
  const uid = leerTexto(CLAVE_CUENTA);
  if (!uid) {
    // Sin sesión en este dispositivo no se espera nada: se usa el navegador, y se conecta por detrás.
    sincronizador = null;
    conectarFirebase().catch(() => {});
    return null;
  }
  if (rapida && sincronizador && sincronizador === sincronizadores.get(uid)) return sincronizador;
  let fallo = null;
  await espera.esperar(conectarFirebase()).catch((error) => { fallo = error; });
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
  window.addEventListener('online', () => { espera.reanudar(); reintentar(); });
  window.addEventListener('resize', dejarEspacio);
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

  // "nuevo": la cuenta no tenía el dato y se mostró el ejemplo.
  function recordar(valor, origen, nuevo = false) {
    ultimaLectura = { origen, base: structuredClone(valor), nuevo };
    lecturas.set(valor, ultimaLectura);
  }

  async function leerCrudo(actual, conocido) {
    if (!actual) return leerClave(clave);
    const visto = conocido ? actual.leerConocido(ruta) : undefined;
    return visto === undefined ? actual.leer(ruta) : visto;
  }

  const almacen = {
    // "conocido": usa lo último visto, sin volver a preguntar a la cuenta.
    async leer({ conocido = false } = {}) {
      quitarAviso('error');
      const actual = await conAviso(() => obtenerSesion({ rapida: conocido }));
      const guardado = validar(await conAviso(() => leerCrudo(actual, conocido)));
      const valor = guardado ?? porDefecto();
      recordar(valor, actual, guardado === null);
      return valor;
    },

    async existe() {
      return validar(await conAviso(async () => leerCrudo(await obtenerSesion()))) !== null;
    },

    // "base" es opcional: cómo estaba el dato cuando se empezó a editar.
    async guardar(valor, base) {
      quitarAviso('error');
      const actual = await conAviso(() => obtenerSesion({ rapida: true }));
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
        const resultado = await actual.guardar(ruta, elegirCampos(valor), elegirCampos(antes), { nuevo: lectura?.nuevo });
        recordar(valor, actual);
        avisarTamano(resultado);
        return resultado;
      });
    },

    // Los datos de este navegador, aunque haya sesión. null si no hay.
    delNavegador: () => validar(leerClave(clave)),

    // Sube los datos del navegador si la cuenta no los tiene. Devuelve si los subió.
    async subirDelNavegador() {
      const actual = await obtenerSesion({ rapida: true });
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

const avisos = new Map();   // tipo → { texto, alCerrar }

export async function conAviso(hacer) {
  try {
    return await hacer();
  } catch (error) {
    ponerAviso('error', mensajeDeError(error));
    throw error;
  }
}

// Al volver a leer o guardar, el error anterior ya no corre.
export function olvidarError() {
  quitarAviso('error');
}

function mostrarEstado({ pendientes, error }) {
  if (pendientes === 0) { quitarAviso('pendientes'); return; }
  // Una línea, para no tapar los botones. Qué pasa con esos cambios se explica en Ajustes.
  const cuantos = `${pendientes} ${pendientes === 1 ? 'cambio' : 'cambios'} por subir`;
  const sinSenal = !error || esSinInternet(error);
  ponerAviso('pendientes', sinSenal ? `Sin conexión: ${cuantos}` : `${mensajeDeError(error)} ${cuantos}.`);
}

// ---------- Avisos de un evento ----------

const nombreDelEvento = ({ tipo, fecha }) => `"${tipo}" (${fecha?.split('-').reverse().slice(0, 2).join('-')})`;
const claveCierresVistos = (uid) => `${CLAVE_COPIA}-${uid}-cierres-vistos`;

function avisarDelEvento(uid, { contenido: evento, eliminado }, anterior) {
  if (eliminado) return;
  if (anterior?.eliminado) {
    ponerAviso('eliminado', `El evento ${nombreDelEvento(evento)} no se eliminó: otro celular ya lo estaba usando.`);
  }
  // Una venta atrasada llegó después del cierre. Se avisa hasta que alguien toque la ✕.
  const diferencia = diferenciaConCierre(evento);
  const tipo = `cierre-${evento.id}`;
  const visto = `${evento.id}:${diferencia}`;
  const vistos = leerClave(claveCierresVistos(uid)) ?? [];
  if (diferencia === 0 || vistos.includes(visto)) { quitarAviso(tipo); return; }
  const monto = `${diferencia < 0 ? '-' : ''}$${Math.abs(diferencia).toLocaleString('es-CL')}`;
  ponerAviso(tipo, `Evento ${nombreDelEvento(evento)}: hay ventas que llegaron después del cierre (${monto}) y no están en sus totales.`,
    () => guardarClave(claveCierresVistos(uid), JSON.stringify([...vistos, visto])));
}

function avisarFaltan(cantidad) {
  if (cantidad === 0) { quitarAviso('faltan'); return; }
  ponerAviso('faltan', `${cantidad === 1 ? 'Falta 1 evento antiguo' : `Faltan ${cantidad} eventos antiguos`}: se ${cantidad === 1 ? 've' : 'ven'} con internet.`);
}

export function avisarTamano(datos) {
  if (tamanoDocumento(datos) > TAMANO_AVISO) {
    ponerAviso('tamano', 'Estos datos ya ocupan más del 80 % de lo que cabe en la cuenta. Avísale a quien mantiene la app.');
  }
}

// "alCerrar" se llama solo si la persona toca la ✕.
function ponerAviso(tipo, texto, alCerrar) {
  avisos.set(tipo, { texto, alCerrar });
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
  caja.replaceChildren(...[...avisos].map(([tipo, aviso]) => cajaAviso(tipo, aviso)));
  dejarEspacio();
}

// Mientras haya avisos, agrega espacio al final de la pantalla: así se puede bajar hasta ver el último
// botón (ej.: "Cerrar evento") sin que lo tapen.
function dejarEspacio() {
  const contenido = document.getElementById('contenido');
  if (!contenido) return;
  const alto = document.getElementById('avisos-cuenta')?.offsetHeight ?? 0;
  contenido.style.paddingBottom = avisos.size > 0 ? `calc(var(--espacio) + ${alto + 8}px)` : '';
}

function cajaAviso(tipo, { texto, alCerrar }) {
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
  cerrar.addEventListener('click', () => { alCerrar?.(); quitarAviso(tipo); });
  aviso.append(parrafo, cerrar);
  return aviso;
}
