// Service worker: un ayudante que queda entre la app e internet y guarda copias
// de los archivos, para que la app abra sin señal.
// Responsable: Persona 1 (Simon). Lo activa js/registrar-sw.js.
//
// Trabaja de dos formas, según la dirección donde está abierta la app:
// - App publicada: guarda VERSIONES COMPLETAS. La app siempre abre con la última versión que se
//   descargó entera, y por detrás revisa si hay una nueva. Así nunca mezcla archivos de dos versiones.
// - En localhost (mientras se programa): usa lo que hay en el servidor, para ver los cambios al
//   recargar una vez. Para probar como app publicada: http://prueba.localhost:8000
//
// IMPORTANTE: cada vez que se cambie ESTE archivo hay que subir el número de VERSION
// (v1, v2, v3...). El nuevo empieza a funcionar al cerrar todas las pestañas de la app.
// Si se cambian otros archivos de la app no hace falta: se actualizan solos.

const VERSION = 'v2';
const PREFIJO = 'tetristruck-';
const CACHE = `${PREFIJO}${VERSION}`;             // copias sueltas (solo localhost)
const CACHE_APP = `${PREFIJO}${VERSION}-app-`;    // + huella: una versión completa de la app
const CACHE_ESTADO = `${PREFIJO}${VERSION}-estado`;   // qué versión usa la app y cada página abierta
const CACHE_SDK = `${PREFIJO}sdk`;                // librerías de Firebase: sirven para todas las versiones

// Dirección de la carpeta de la app (ej.: http://localhost:8000/)
const CARPETA = new URL('./', self.location.href).href;
const EN_DESARROLLO = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(CARPETA).hostname);

const SDK_FIREBASE = 'https://www.gstatic.com/firebasejs/';
const PARTES_SDK = ['app', 'auth', 'firestore'];  // las que usa js/firebase.js
const CONFIG_FIREBASE = `${CARPETA}js/firebase-config.js`;

// ---------- Qué hacer con cada pedido ----------

// Devuelve 'app', 'sdk' o 'no-tocar'.
function queHacer(url, metodo) {
  if (metodo !== 'GET') return 'no-tocar';
  if (url.startsWith(SDK_FIREBASE)) return 'sdk';
  // "/__/" son páginas de inicio de sesión de Firebase Hosting: no son archivos de la app.
  if (url.startsWith(CARPETA) && !url.startsWith(`${CARPETA}__/`)) return 'app';
  // Todo lo demás (Firestore, inicio de sesión, WhatsApp...) lo maneja el navegador.
  return 'no-tocar';
}

// Con qué dirección se guarda una copia: sin lo que va después de "?" o "#",
// y con index.html y './' como una sola página, para no tener dos copias distintas.
function direccionDeCopia(url) {
  return url.split(/[?#]/)[0].replace(/\/index\.html$/, '/');
}

async function buscarCopia(nombreCache, url) {
  const cache = await caches.open(nombreCache);
  return cache.match(direccionDeCopia(url));
}

// Guarda solo respuestas correctas (200), nunca un error.
async function guardarCopia(nombreCache, url, respuesta) {
  if (respuesta.status !== 200 || respuesta.redirected) return;
  const cache = await caches.open(nombreCache);
  await cache.put(direccionDeCopia(url), respuesta);
}

// ---------- Estado: queda guardado en el dispositivo ----------

// El navegador apaga este ayudante cuando no se usa, y ahí se borran sus variables.
// Por eso lo importante se anota aquí y no en una variable.
async function leerEstado(clave) {
  const nota = await (await caches.open(CACHE_ESTADO)).match(CARPETA + clave);
  return nota ? nota.json() : null;
}

async function guardarEstado(clave, dato) {
  await (await caches.open(CACHE_ESTADO)).put(CARPETA + clave, new Response(JSON.stringify(dato)));
}

const NOTA_PAGINA = 'estado/pagina/';   // + id que el navegador le da a cada página abierta
const SIN_COPIA = 'red';                // la página abrió desde internet, sin versión guardada

// ---------- App publicada: responder ----------

// Al abrir o recargar: usa la última versión completa y anota cuál le tocó a esta página.
async function abrirPagina(evento) {
  const version = (await leerEstado('estado/actual')) ?? SIN_COPIA;
  if (evento.resultingClientId) {
    const nota = { version, desde: Date.now() };
    await guardarEstado(NOTA_PAGINA + evento.resultingClientId, nota).catch(() => {});
  }
  return responderCon(version, evento.request);
}

// Los demás archivos salen de la misma versión con que se abrió la página que los pide.
async function responderArchivo(evento) {
  const nota = await leerEstado(NOTA_PAGINA + evento.clientId);
  return responderCon(nota?.version ?? await leerEstado('estado/actual') ?? SIN_COPIA, evento.request);
}

// Lo que no está en la versión (ej.: firebase-config.js, si no existe) se pide a internet.
async function responderCon(version, pedido) {
  const copia = version === SIN_COPIA ? null : await buscarCopia(version, pedido.url);
  return copia ?? fetch(pedido);
}

// ---------- App publicada: descargar una versión completa ----------

const A_LA_VEZ = 6;              // archivos que se bajan al mismo tiempo
const ESPERA_ARCHIVO = 30000;    // si un archivo tarda más, se deja para la próxima apertura

// Busca en un archivo qué otros necesita. Así la lista no se escribe a mano.
// "obligatorio": sin él la app no parte. Los demás (íconos, import() dinámicos) pueden faltar.
function archivosQuePide(url, texto) {
  const pedidos = [];
  const buscar = (patron, obligatorio, base = url) => {
    for (const [, ruta] of texto.matchAll(patron)) agregar(ruta, obligatorio, base);
  };
  const agregar = (ruta, obligatorio, base) => {
    if (/^(data:|#|\/\/)/.test(ruta)) return;   // no son archivos de la app
    const direccion = direccionDeCopia(new URL(ruta, base).href);
    const esDeLaApp = queHacer(direccion, 'GET') === 'app' && direccion !== self.location.href;
    if (esDeLaApp) pedidos.push({ url: direccion, obligatorio });
  };

  if (url.endsWith('.css')) {
    buscar(/(?:@import\s+|url\(\s*)['"]?([^'")\s]+)/g, false);
  } else if (url.endsWith('manifest.json')) {
    for (const icono of JSON.parse(texto).icons ?? []) agregar(icono.src, false, url);
  } else if (url.endsWith('.js') || url === CARPETA) {
    // import ... from './x.js'  ·  export ... from './x.js'  ·  import './x.js'
    buscar(/^[ \t]*(?:import|export)\b[\w\s,*$]*(?:\{[^}]*\}\s*)?from\s*['"]([./][^'"]+)['"]/gm, true);
    buscar(/^[ \t]*import\s*['"]([./][^'"]+)['"]/gm, true);
    // import('./x.js')  ·  new URL('./x.js', import.meta.url)
    buscar(/\bimport\(\s*['"`]([./][^'"`$]+)['"`]/g, false);
    buscar(/\bnew URL\(\s*['"`]([^'"`$]+)['"`]\s*,\s*import\.meta\.url/g, false);
    // Imágenes nombradas en el código: su ruta parte desde la página.
    buscar(/['"`(]([\w./-]+\.(?:png|svg|jpe?g|webp|gif|ico))['"`)]/g, false, CARPETA);
  }
  if (url === CARPETA) {
    texto = texto.replace(/<!--[\s\S]*?-->/g, '');
    buscar(/<script\b[^>]*?\ssrc=["']([^"']+)["']/g, true);
    buscar(/<(?:link|img)\b[^>]*?\s(?:href|src)=["']([^"']+)["']/g, false);
    buscar(/<link\b(?=[^>]*rel=["']stylesheet)[^>]*?\shref=["']([^"']+)["']/g, true);
  }
  return pedidos;
}

// Baja un archivo. Devuelve null si no existe (404). Cualquier otra falla detiene la descarga entera.
async function bajar(url) {
  // 'no-cache' pregunta al servidor si cambió; si no cambió, no se descarga de nuevo.
  // 'low': deja pasar primero lo que esté usando la página (ej.: guardar una venta).
  const respuesta = await fetch(url, {
    cache: 'no-cache', priority: 'low', signal: AbortSignal.timeout(ESPERA_ARCHIVO),
  });
  if (respuesta.status === 404 || respuesta.redirected) return null;
  if (respuesta.status !== 200) throw new Error(`${url} respondió ${respuesta.status}`);
  const copia = respuesta.clone();
  const datos = await respuesta.arrayBuffer();
  return { copia, texto: new TextDecoder().decode(datos), huella: await calcularHuella(datos) };
}

// Un código corto que cambia si cambia cualquier letra del contenido.
async function calcularHuella(datos) {
  const resumen = await crypto.subtle.digest('SHA-256', datos);
  return [...new Uint8Array(resumen)].map((n) => n.toString(16).padStart(2, '0')).join('');
}

// Baja la página y todo lo que va pidiendo, de archivo en archivo.
async function recorrerApp() {
  const archivos = new Map();
  const vistos = new Set([CARPETA]);
  const obligatorios = new Set([CARPETA]);
  const porBajar = [CARPETA];
  while (porBajar.length > 0) {
    const tanda = porBajar.splice(0, A_LA_VEZ);
    const bajados = await Promise.all(tanda.map(bajar));
    tanda.forEach((url, i) => {
      if (!bajados[i]) return;
      archivos.set(url, bajados[i]);
      for (const pedido of archivosQuePide(url, bajados[i].texto)) {
        if (pedido.obligatorio) obligatorios.add(pedido.url);
        if (vistos.has(pedido.url)) continue;
        vistos.add(pedido.url);
        porBajar.push(pedido.url);
      }
    });
  }
  for (const url of obligatorios) if (!archivos.has(url)) throw new Error(`Falta ${url}`);
  const lista = [...archivos].map(([url, { huella }]) => `${url} ${huella}`).sort().join('\n');
  return { archivos, huella: await calcularHuella(new TextEncoder().encode(lista)) };
}

// Descarga la versión publicada y, solo si llegó completa, la deja como la actual.
async function prepararVersion() {
  const { archivos, huella } = await recorrerApp();
  const nombre = CACHE_APP + huella;
  if (nombre === await leerEstado('estado/actual')) return;

  // Segunda vuelta: si algo cambió entre medio, se estaba publicando y lo bajado puede ser una mezcla.
  const repaso = await recorrerApp();
  if (repaso.huella !== huella) throw new Error('La app se estaba publicando durante la descarga');

  const cache = await caches.open(nombre);
  await Promise.all([...archivos].map(([url, { copia }]) => cache.put(url, copia)));
  await prepararSdk(archivos);
  await guardarEstado('estado/actual', nombre);   // al final: recién aquí se empieza a usar
}

// Si la app usa Firebase, deja también sus librerías. Si no se pueden bajar, la app funciona igual.
async function prepararSdk(archivos) {
  if (!archivos.has(CONFIG_FIREBASE)) return;
  const codigo = [...archivos.values()].map(({ texto }) => texto).join('\n');
  const carpetas = new Set(codigo.match(/https:\/\/www\.gstatic\.com\/firebasejs\/\d+\.\d+\.\d+/g));
  const urls = [...carpetas].flatMap((carpeta) => PARTES_SDK.map((parte) => `${carpeta}/firebase-${parte}.js`));
  await guardarLosQueFalten(CACHE_SDK, urls);
}

// Una revisión por cada vez que se abre la app, y nunca dos a la vez.
// Si falla o queda a medias, sigue la versión de antes y se intenta en la próxima apertura.
let revision = null;

function revisarVersionNueva() {
  revision ??= borrarVersionesSinUso().then(prepararVersion)
    .catch((error) => console.info('Sigue la versión guardada:', error.message))
    .finally(() => { revision = null; });
  return revision;
}

const RECIEN_ABIERTA = 60000;   // una página que está partiendo puede no aparecer todavía entre las abiertas

// Borra las versiones que no son la actual y que ninguna página abierta está usando.
async function borrarVersionesSinUso() {
  const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const ids = new Set(abiertas.map((pagina) => pagina.id));
  const enUso = new Set([await leerEstado('estado/actual')]);
  const estado = await caches.open(CACHE_ESTADO);
  for (const { url } of await estado.keys()) {
    if (!url.startsWith(CARPETA + NOTA_PAGINA)) continue;
    const { version, desde } = await (await estado.match(url)).json();
    const sigueAbierta = ids.has(url.slice((CARPETA + NOTA_PAGINA).length));
    if (sigueAbierta || Date.now() - desde < RECIEN_ABIERTA) enUso.add(version);
    else await estado.delete(url);
  }
  const versiones = (await caches.keys()).filter((nombre) => nombre.startsWith(CACHE_APP));
  await Promise.all(versiones.filter((nombre) => !enUso.has(nombre)).map((nombre) => caches.delete(nombre)));
}

// ---------- localhost: red primero ----------

// Lo mínimo para abrir sin señal. El resto se guarda a medida que se usa.
const BASICOS = ['./', 'css/estilos.css', 'js/app.js', 'manifest.json'];

const ESPERA_RED = 3000;           // milisegundos que se espera a la red antes de usar la copia
const DURACION_RED_LENTA = 15000;  // después de una espera así, cuánto rato se usa la copia de inmediato
let redLentaHasta = 0;

// Con internet siempre se usa lo que hay en el servidor y se actualiza la copia.
// Sin internet, si la red tarda mucho o si el servidor falla (500 o más), se usa la copia.
async function redPrimero(evento) {
  const { request } = evento;
  const red = fetch(request, { cache: 'no-cache' }).then((respuesta) => {
    const guardado = guardarCopia(CACHE, request.url, respuesta.clone());
    return { respuesta, guardado };
  });
  // Aunque se responda con la copia, la descarga sigue y deja la copia al día.
  evento.waitUntil(red.then(({ guardado }) => guardado).catch(() => {}));

  // Los archivos se piden en cadena (app.js pide las pestañas, y ellas piden otros). Si ya se
  // esperó una vez, no se vuelven a esperar 3 segundos por cada paso.
  const espera = Date.now() < redLentaHasta ? 0 : ESPERA_RED;
  const TARDA = Symbol('tarda');
  let reloj;
  const limite = new Promise((resolver) => { reloj = setTimeout(resolver, espera, TARDA); });
  const primero = await Promise.race([red.catch(() => null), limite]);
  clearTimeout(reloj);
  const llego = primero !== null && primero !== TARDA;
  if (llego && primero.respuesta.status < 500) return primero.respuesta;

  if (primero === TARDA && espera > 0) redLentaHasta = Date.now() + DURACION_RED_LENTA;
  const copia = await buscarCopia(CACHE, request.url);
  // Sin copia, se muestra lo que diga el servidor (si no hay red, el navegador muestra su error normal).
  return copia ?? (await red).respuesta;
}

// ---------- SDK de Firebase: copia primero ----------

// El SDK trae la versión en la dirección, así que nunca cambia: si hay copia, se usa.
async function copiaPrimero(evento) {
  const { request } = evento;
  const copia = await buscarCopia(CACHE_SDK, request.url);
  if (copia) return copia;
  const respuesta = await fetch(request);
  evento.waitUntil(guardarCopia(CACHE_SDK, request.url, respuesta.clone()).catch(() => {}));
  return respuesta;
}

// Si uno falla, los demás se guardan igual.
async function guardarLosQueFalten(nombreCache, urls) {
  await Promise.allSettled(urls.map(async (url) => {
    if (await buscarCopia(nombreCache, url)) return;
    await guardarCopia(nombreCache, url, await fetch(url, { signal: AbortSignal.timeout(ESPERA_ARCHIVO) }));
  }));
}

// En la primera visita, la app carga antes de que este ayudante esté activo.
// js/registrar-sw.js le manda la lista de lo que ya se cargó y aquí se guarda lo que falte.
// En la app publicada solo interesa el SDK: lo demás ya viene en la versión completa.
async function guardarLoYaCargado(urls) {
  const de = (tipo) => urls.filter((url) => queHacer(url, 'GET') === tipo);
  await guardarLosQueFalten(CACHE_SDK, de('sdk'));
  if (EN_DESARROLLO) await guardarLosQueFalten(CACHE, de('app'));
}

// ---------- Avisos del navegador ----------

// Al instalar. Si algo falla, el navegador lo intenta de nuevo en otra visita, y mientras tanto
// sigue el ayudante anterior con sus copias.
// A propósito NO se usa skipWaiting ni clients.claim: el ayudante nuevo espera a que se cierren
// las páginas abiertas, para no cambiarles los archivos en plena atención.
self.addEventListener('install', (evento) => {
  evento.waitUntil(EN_DESARROLLO ? guardarBasicos() : prepararVersion());
});

async function guardarBasicos() {
  const cache = await caches.open(CACHE);
  await cache.addAll(BASICOS.map((ruta) => new Request(new URL(ruta, CARPETA), { cache: 'reload' })));
}

// Al activarse (la instalación ya terminó bien): borra las copias de ayudantes antiguos de
// TetrisTruck, y de nadie más. Antes rescata las librerías de Firebase que tuvieran.
self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const esDeAhora = (nombre) => nombre === CACHE || nombre === CACHE_SDK || nombre.startsWith(`${CACHE}-`);
    const antiguas = (await caches.keys()).filter((nombre) => nombre.startsWith(PREFIJO) && !esDeAhora(nombre));
    for (const nombre of antiguas) {
      await rescatarSdk(nombre).catch(() => {});
      await caches.delete(nombre);
    }
  })());
});

async function rescatarSdk(nombreAntiguo) {
  const antigua = await caches.open(nombreAntiguo);
  for (const { url } of await antigua.keys()) {
    if (url.startsWith(SDK_FIREBASE)) await guardarCopia(CACHE_SDK, url, await antigua.match(url));
  }
}

// Cada vez que la app pide algo. Si no se llama a respondWith, el navegador hace lo normal.
self.addEventListener('fetch', (evento) => {
  const accion = queHacer(evento.request.url, evento.request.method);
  if (accion === 'no-tocar') return;
  if (accion === 'sdk') evento.respondWith(copiaPrimero(evento));
  else if (EN_DESARROLLO) evento.respondWith(redPrimero(evento));
  else if (evento.request.mode === 'navigate') {
    const pagina = abrirPagina(evento);
    evento.respondWith(pagina);
    // Después de responder: así la revisión nunca atrasa la apertura.
    evento.waitUntil(pagina.catch(() => {}).then(revisarVersionNueva));
  } else evento.respondWith(responderArchivo(evento));
});

self.addEventListener('message', (evento) => {
  if (evento.data?.tipo === 'guardar') evento.waitUntil(guardarLoYaCargado(evento.data.urls));
});
