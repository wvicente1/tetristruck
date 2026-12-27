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
// y él no alcanza a guardarlos. Por eso se le manda la lista de lo que la página ya cargó
// (el navegador la lleva solo). Con eso basta una visita para poder abrir sin internet.
function avisarLoYaCargado() {
  const cargados = new Set();
  const mandar = (urls) => {
    if (urls.length) navigator.serviceWorker.controller?.postMessage({ tipo: 'guardar', urls });
  };

  // Avisa de lo que ya se cargó y de lo que termine de cargarse después.
  new PerformanceObserver((lista) => {
    const nuevos = lista.getEntries().map((entrada) => entrada.name).filter(puedeInteresar);
    nuevos.forEach((url) => cargados.add(url));
    mandar(nuevos);
  }).observe({ type: 'resource', buffered: true });

  // Cuando un service worker nuevo toma el control parte sin copias: se le manda todo.
  navigator.serviceWorker.addEventListener('controllerchange', () => mandar([...cargados]));
}

// Evita mandarle avisos por cada consulta a Firestore. Lo que se guarda lo decide sw.js.
function puedeInteresar(url) {
  return url.startsWith(location.origin) || url.startsWith('https://www.gstatic.com/firebasejs/');
}
