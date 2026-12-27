// Service worker: un ayudante que queda entre la app e internet y guarda copias
// de los archivos, para que la app abra sin señal.
// Responsable: Persona 1 (Simon). Lo activa js/registrar-sw.js.
//
// IMPORTANTE: cada vez que se cambie ESTE archivo hay que subir el número de VERSION
// (v1, v2, v3...). Así se parte con una copia limpia y se borran las antiguas.
// Si se cambian otros archivos de la app no hace falta: se actualizan solos.

const VERSION = 'v1';
const PREFIJO = 'tetristruck-';
const CACHE = PREFIJO + VERSION;

// Dirección de la carpeta de la app (ej.: http://localhost:8000/)
const CARPETA = new URL('./', self.location.href).href;
const SDK_FIREBASE = 'https://www.gstatic.com/firebasejs/';

// Lo mínimo para abrir sin señal. El resto NO se escribe a mano: se guarda a medida que se usa.
// './' es la misma página que index.html (ver direccionDeCopia).
const BASICOS = ['./', 'css/estilos.css', 'js/app.js', 'manifest.json'];

const ESPERA_RED = 3000;           // milisegundos que se espera a la red antes de usar la copia
const DURACION_RED_LENTA = 15000;  // después de una espera así, cuánto rato se usa la copia de inmediato

// ---------- Qué hacer con cada pedido ----------

// Devuelve 'red-primero', 'cache-primero' o 'no-tocar'.
function queHacer(url, metodo) {
  if (metodo !== 'GET') return 'no-tocar';
  // El SDK trae la versión en la dirección, así que nunca cambia: sirve la copia.
  if (url.startsWith(SDK_FIREBASE)) return 'cache-primero';
  // "/__/" son páginas de inicio de sesión de Firebase Hosting: no son archivos de la app.
  if (url.startsWith(CARPETA) && !url.startsWith(`${CARPETA}__/`)) return 'red-primero';
  // Todo lo demás (Firestore, inicio de sesión, WhatsApp...) lo maneja el navegador.
  return 'no-tocar';
}

// Con qué dirección se guarda una copia: sin lo que va después de "?" o "#",
// y con index.html y './' como una sola página, para no tener dos copias distintas.
function direccionDeCopia(url) {
  return url.split(/[?#]/)[0].replace(/\/index\.html$/, '/');
}

// ---------- Copias ----------

async function buscarCopia(url) {
  const cache = await caches.open(CACHE);
  return cache.match(direccionDeCopia(url));
}

// Guarda solo respuestas correctas (200), nunca un error 404.
// Por ejemplo, js/firebase-config.js no existe en todos los computadores.
async function guardarCopia(url, respuesta) {
  if (respuesta.status !== 200 || respuesta.redirected) return;
  const cache = await caches.open(CACHE);
  await cache.put(direccionDeCopia(url), respuesta);
}

// ---------- Las dos formas de responder ----------

// Archivos de la app: con internet siempre se usa la versión nueva y se actualiza la copia.
// Sin internet, o si la red tarda mucho, se usa la copia.
let redLentaHasta = 0;

async function redPrimero(evento) {
  const { request } = evento;
  // 'no-cache': le pregunta al servidor si hay una versión nueva, en vez de confiar en
  // la memoria propia del navegador.
  const red = fetch(request, { cache: 'no-cache' }).then((respuesta) => {
    const guardado = guardarCopia(request.url, respuesta.clone());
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
  if (primero !== null && primero !== TARDA) return primero.respuesta;

  if (primero === TARDA && espera > 0) redLentaHasta = Date.now() + DURACION_RED_LENTA;
  const copia = await buscarCopia(request.url);
  // Sin copia no queda más que esperar a la red (si no hay, el navegador muestra su error normal).
  return copia ?? (await red).respuesta;
}

// SDK de Firebase: si hay copia se usa; si no, se baja y se guarda.
async function cachePrimero(evento) {
  const { request } = evento;
  const copia = await buscarCopia(request.url);
  if (copia) return copia;
  const respuesta = await fetch(request);
  evento.waitUntil(guardarCopia(request.url, respuesta.clone()).catch(() => {}));
  return respuesta;
}

// ---------- Lo que la página cargó antes de que existiera este ayudante ----------

// En la primera visita, la app se descarga antes de que el service worker esté activo.
// js/registrar-sw.js le manda la lista de lo que ya se cargó y aquí se guarda lo que falte.
async function guardarLoYaCargado(urls) {
  const permitidas = urls.filter((url) => queHacer(url, 'GET') !== 'no-tocar');
  await Promise.all(permitidas.map(async (url) => {
    if (await buscarCopia(url)) return;
    await guardarCopia(url, await fetch(url));
  }).map((tarea) => tarea.catch(() => {})));   // si uno falla, los demás se guardan igual
}

// ---------- Avisos del navegador ----------

// Al instalar: guarda lo básico. Si algo falla, el navegador lo intenta de nuevo en otra visita.
self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(BASICOS.map((ruta) => new Request(new URL(ruta, CARPETA), { cache: 'reload' })));
    await self.skipWaiting();   // no espera a que se cierre la app para reemplazar al anterior
  })());
});

// Al activarse: borra las copias de versiones antiguas de TetrisTruck (y de nadie más).
self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    const antiguas = nombres.filter((nombre) => nombre.startsWith(PREFIJO) && nombre !== CACHE);
    await Promise.all(antiguas.map((nombre) => caches.delete(nombre)));
    await self.clients.claim();   // empieza a atender la página que ya está abierta
  })());
});

// Cada vez que la app pide algo. Si no se llama a respondWith, el navegador hace lo normal.
self.addEventListener('fetch', (evento) => {
  const accion = queHacer(evento.request.url, evento.request.method);
  if (accion === 'red-primero') evento.respondWith(redPrimero(evento));
  if (accion === 'cache-primero') evento.respondWith(cachePrimero(evento));
});

self.addEventListener('message', (evento) => {
  if (evento.data?.tipo === 'guardar') evento.waitUntil(guardarLoYaCargado(evento.data.urls));
});
