// Activa el service worker (sw.js), que permite abrir la app sin internet.
// Responsable: Persona 1 (Simon). Se llama una vez al partir la app.
// Si el navegador no lo soporta, o algo falla, la app sigue funcionando igual.

export async function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    avisarLoYaCargado();
    await navigator.serviceWorker.register(new URL('../sw.js', import.meta.url));
  } catch (error) {
    console.warn('No se pudo activar el modo sin internet:', error);
  }
}

// En la primera visita, los archivos se descargan antes de que el service worker esté activo,
// y él no los ve pasar. Por eso se le manda la lista de lo que la página ya cargó y de lo que
// cargue después (el navegador la lleva solo). Con eso basta una visita para abrir sin internet.
function avisarLoYaCargado() {
  new PerformanceObserver(async (lista) => {
    const urls = lista.getEntries().map((entrada) => entrada.name).filter(puedeInteresar);
    if (urls.length === 0) return;
    // "ready" espera a que haya un service worker activo.
    const { active } = await navigator.serviceWorker.ready;
    active.postMessage({ tipo: 'guardar', urls });
  }).observe({ type: 'resource', buffered: true });
}

// Evita mandarle avisos por cada consulta a Firestore. Lo que se guarda lo decide sw.js.
function puedeInteresar(url) {
  return url.startsWith(location.origin) || url.startsWith('https://www.gstatic.com/firebasejs/');
}
