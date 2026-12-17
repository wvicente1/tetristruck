// Efectos de Caja y Cierre: sonidos, vibración, luces y animaciones. Responsable: Persona 3 (Matias).
//
// - Los sonidos se crean con código (Web Audio): no hay archivos que descargar y funcionan sin internet.
// - La vibración funciona en celulares Android (en iPhone el navegador no la permite: no pasa nada).
// - Con el botón 🔊/🔇 de Caja se apagan sonido y vibración; queda guardado en el celular.
// - Música de ambiente suave solo mientras se está en Caja; el botón 🎵 la apaga sin apagar lo demás.
// - Si el celular tiene activado "reducir movimiento", las animaciones no se mueven.

const CLAVE_SILENCIO = 'tetristruck-silencio';
let silencio = localStorage.getItem(CLAVE_SILENCIO) === '1';
let audio = null;  // se crea con el primer toque (los navegadores no dejan sonar antes)

export function estaEnSilencio() {
  return silencio;
}

export function alternarSilencio() {
  silencio = !silencio;
  localStorage.setItem(CLAVE_SILENCIO, silencio ? '1' : '0');
  if (silencio) detenerAmbiente();
  else iniciarAmbiente();
  return silencio;
}

function sinMovimiento() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---------- Sonidos ----------

// Cada sonido es una lista de notas: [frecuencia en Hz, cuándo empieza (s), cuánto dura (s), forma de onda].
const SONIDOS = {
  agregar: [[880, 0, 0.06, 'sine'], [1320, 0.05, 0.06, 'sine']],             // "plop" corto
  quitar: [[660, 0, 0.06, 'sine'], [440, 0.05, 0.08, 'sine']],              // el mismo, hacia abajo
  billete: [[1200, 0, 0.04, 'triangle']],                                    // clic de billete
  cobrar: [[1047, 0, 0.08, 'square'], [1319, 0.08, 0.08, 'square'], [1568, 0.16, 0.22, 'square']],  // ¡cha-ching!
  error: [[220, 0, 0.12, 'sawtooth'], [165, 0.13, 0.2, 'sawtooth']],         // "buu-buu"
  alerta: [[988, 0, 0.1, 'square'], [988, 0.18, 0.1, 'square'], [988, 0.36, 0.1, 'square']],  // bip-bip-bip
  listo: [[784, 0, 0.08, 'sine'], [1175, 0.08, 0.16, 'sine']],                // ding-dong
  inicio: [[523, 0, 0.1, 'triangle'], [659, 0.1, 0.1, 'triangle'], [784, 0.2, 0.1, 'triangle'], [1047, 0.3, 0.25, 'triangle']],
  fanfarria: [[523, 0, 0.12, 'square'], [523, 0.13, 0.08, 'square'], [784, 0.22, 0.12, 'square'], [1047, 0.36, 0.4, 'square']],
};

function tocarNota(frecuencia, inicio, duracion, forma) {
  const empieza = audio.currentTime + inicio;
  const oscilador = audio.createOscillator();
  const volumen = audio.createGain();
  oscilador.type = forma;
  oscilador.frequency.value = frecuencia;
  // Sube rápido y baja suave, para que no suene a "clic" seco.
  const fuerte = forma === 'sine' || forma === 'triangle' ? 0.25 : 0.08;
  volumen.gain.setValueAtTime(0.0001, empieza);
  volumen.gain.exponentialRampToValueAtTime(fuerte, empieza + 0.01);
  volumen.gain.exponentialRampToValueAtTime(0.0001, empieza + duracion);
  oscilador.connect(volumen).connect(audio.destination);
  oscilador.start(empieza);
  oscilador.stop(empieza + duracion + 0.02);
}

export function sonar(nombre) {
  if (silencio || !SONIDOS[nombre]) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    for (const [frecuencia, inicio, duracion, forma] of SONIDOS[nombre]) tocarNota(frecuencia, inicio, duracion, forma);
  } catch {
    // Si el navegador no tiene sonido, la app sigue igual.
  }
}

// ---------- Música de ambiente (solo en Caja) ----------
// Acordes suaves y graves que entran y salen despacio, con un filtro que les quita lo chillón.
// Volumen muy bajo para que los sonidos de venta se escuchen encima. Se apaga con 🎵 o 🔇.

const CLAVE_AMBIENTE = 'tetristruck-ambiente';
let ambienteActivo = localStorage.getItem(CLAVE_AMBIENTE) !== '0';  // encendida, salvo que se haya apagado
let ambiente = null;  // { salida, temporizador } mientras suena

const VOLUMEN_AMBIENTE = 0.05;
const SEGUNDOS_POR_ACORDE = 7;
// Do, La menor, Fa y Sol (frecuencias en Hz, notas graves).
const ACORDES = [
  [130.81, 196.0, 329.63],
  [110.0, 164.81, 261.63],
  [87.31, 174.61, 220.0],
  [98.0, 146.83, 246.94],
];

export function ambienteEncendido() {
  return ambienteActivo;
}

// Un acorde que sube despacio, se queda y baja despacio (se solapa con el siguiente).
function tocarAcorde(acorde, salida) {
  const empieza = audio.currentTime;
  const dura = SEGUNDOS_POR_ACORDE + 2.5;
  for (const frecuencia of acorde) {
    const oscilador = audio.createOscillator();
    const volumen = audio.createGain();
    oscilador.type = 'sine';
    oscilador.frequency.value = frecuencia;
    volumen.gain.setValueAtTime(0, empieza);
    volumen.gain.linearRampToValueAtTime(0.33, empieza + 2.5);
    volumen.gain.setValueAtTime(0.33, empieza + dura - 2.5);
    volumen.gain.linearRampToValueAtTime(0, empieza + dura);
    oscilador.connect(volumen).connect(salida);
    oscilador.start(empieza);
    oscilador.stop(empieza + dura + 0.1);
  }
}

export function iniciarAmbiente() {
  if (!ambienteActivo || silencio) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') {
      // Sin un toque antes, el navegador deja el audio en pausa: se parte solo cuando lo permita,
      // para que los acordes no se acumulen y suenen todos juntos.
      audio.resume().then(() => { if (audio.state === 'running') iniciarAmbiente(); }).catch(() => {});
      return;
    }
    if (ambiente) return;  // ya está sonando
    const salida = audio.createGain();
    const filtro = audio.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = 800;
    salida.gain.setValueAtTime(0, audio.currentTime);
    salida.gain.linearRampToValueAtTime(VOLUMEN_AMBIENTE, audio.currentTime + 3);  // entra suave
    salida.connect(filtro).connect(audio.destination);
    let numero = 0;
    const siguiente = () => {
      tocarAcorde(ACORDES[numero % ACORDES.length], salida);
      numero += 1;
    };
    siguiente();
    ambiente = { salida, temporizador: setInterval(siguiente, SEGUNDOS_POR_ACORDE * 1000) };
  } catch {
    // Sin sonido en el navegador: la app sigue igual.
  }
}

export function detenerAmbiente() {
  if (!ambiente) return;
  const { salida, temporizador } = ambiente;
  ambiente = null;
  clearInterval(temporizador);
  salida.gain.cancelScheduledValues(audio.currentTime);
  salida.gain.setValueAtTime(salida.gain.value, audio.currentTime);
  salida.gain.linearRampToValueAtTime(0, audio.currentTime + 1);  // se apaga suave
  setTimeout(() => salida.disconnect(), 1200);
}

export function alternarAmbiente() {
  ambienteActivo = !ambienteActivo;
  localStorage.setItem(CLAVE_AMBIENTE, ambienteActivo ? '1' : '0');
  if (ambienteActivo) iniciarAmbiente();
  else detenerAmbiente();
  return ambienteActivo;
}

// patron: milisegundos de vibración, o una lista [vibra, pausa, vibra...].
export function vibrar(patron) {
  if (!silencio && navigator.vibrate) navigator.vibrate(patron);
}

// ---------- Animaciones ----------

// Repite una animación de CSS en un elemento (ej: el "pop" al tocar un producto).
export function animar(elemento, clase) {
  if (!elemento || sinMovimiento()) return;
  elemento.classList.remove(clase);
  void elemento.offsetWidth;  // obliga al navegador a "olvidar" la animación anterior
  elemento.classList.add(clase);
  elemento.addEventListener('animationend', () => elemento.classList.remove(clase), { once: true });
}

// Destello grande en el centro: "✓ $4.900" al cobrar.
export function destello(texto, tipo = 'ok') {
  const aviso = document.createElement('div');
  aviso.className = `efecto-destello efecto-destello-${tipo}`;
  aviso.setAttribute('aria-hidden', 'true');
  aviso.innerHTML = `<span>${tipo === 'ok' ? '✓' : '✕'}</span><strong>${texto}</strong>`;
  document.body.appendChild(aviso);
  setTimeout(() => aviso.remove(), sinMovimiento() ? 900 : 1300);
}

// Lluvia de papelitos de colores (al cerrar un evento con ganancia).
export function confeti(cantidad = 70) {
  if (sinMovimiento()) return;
  const capa = document.createElement('div');
  capa.className = 'efecto-confeti';
  capa.setAttribute('aria-hidden', 'true');
  const colores = ['#e8590c', '#f59f00', '#2f9e44', '#1c7ed6', '#e64980', '#7048e8'];
  for (let i = 0; i < cantidad; i += 1) {
    const papel = document.createElement('i');
    papel.style.left = `${Math.random() * 100}%`;
    papel.style.background = colores[i % colores.length];
    papel.style.animationDelay = `${Math.random() * 0.6}s`;
    papel.style.animationDuration = `${1.6 + Math.random() * 1.2}s`;
    papel.style.setProperty('--giro', `${Math.random() * 720 - 360}deg`);
    papel.style.setProperty('--deriva', `${Math.random() * 80 - 40}px`);
    capa.appendChild(papel);
  }
  document.body.appendChild(capa);
  setTimeout(() => capa.remove(), 3500);
}

// El número sube de 0 hasta el valor final, como un marcador (ej: la ganancia del evento).
export function contarHasta(elemento, valorFinal, formato, duracion = 1200) {
  if (!elemento) return;
  if (sinMovimiento()) {
    elemento.textContent = formato(valorFinal);
    return;
  }
  const inicio = performance.now();
  function paso(ahora) {
    const avance = Math.min(1, (ahora - inicio) / duracion);
    const suave = 1 - (1 - avance) ** 3;  // parte rápido y frena al final
    elemento.textContent = formato(Math.round(valorFinal * suave));
    if (avance < 1) requestAnimationFrame(paso);
  }
  requestAnimationFrame(paso);
}

// ---------- Estilos de los efectos ----------

export const ESTILOS_EFECTOS = `
  /* "Pop" al tocar un producto */
  .efecto-pop { animation: efecto-pop 0.28s ease-out; }
  @keyframes efecto-pop { 40% { transform: scale(0.92); } 75% { transform: scale(1.05); } }

  /* Rebote del número (contador del producto, total) */
  .efecto-rebote { animation: efecto-rebote 0.35s ease-out; }
  @keyframes efecto-rebote { 30% { transform: scale(1.45); } 60% { transform: scale(0.9); } }

  /* "No" con la cabeza: producto agotado o falta un dato */
  .efecto-sacudir { animation: efecto-sacudir 0.4s ease-in-out; }
  @keyframes efecto-sacudir {
    20%, 60% { transform: translateX(-7px); }
    40%, 80% { transform: translateX(7px); }
  }

  /* Latido para avisos nuevos */
  .efecto-latido { animation: efecto-latido 0.5s ease-in-out 3; }
  @keyframes efecto-latido { 50% { transform: scale(1.03); box-shadow: 0 0 0 6px rgb(240 140 0 / 0.35); } }

  /* Luces que parpadean (alerta de stock) */
  .efecto-luz {
    display: inline-block; width: 11px; height: 11px; margin-right: 6px; border-radius: 50%;
    vertical-align: middle; animation: efecto-parpadeo 1.2s ease-in-out infinite;
  }
  .efecto-luz-roja { background: #e03131; box-shadow: 0 0 8px 2px rgb(224 49 49 / 0.7); }
  .efecto-luz-naranja { background: #f59f00; box-shadow: 0 0 8px 2px rgb(245 159 0 / 0.7); animation-duration: 2s; }
  @keyframes efecto-parpadeo { 50% { opacity: 0.25; box-shadow: none; } }

  /* Destello grande al cobrar */
  .efecto-destello {
    position: fixed; inset: 0; z-index: 50; display: grid; place-content: center; justify-items: center; gap: 6px;
    pointer-events: none; animation: efecto-destello 1.3s ease-out forwards;
  }
  .efecto-destello span {
    display: grid; place-items: center; width: 110px; height: 110px; border-radius: 50%;
    color: #fff; font-size: 4rem; font-weight: 800; box-shadow: 0 8px 30px rgb(0 0 0 / 0.25);
  }
  .efecto-destello strong {
    padding: 4px 14px; border-radius: 999px; background: #fff; font-size: 1.6rem;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
  }
  .efecto-destello-ok span { background: #2f9e44; }
  .efecto-destello-ok strong { color: #2b8a3e; }
  .efecto-destello-error span { background: #e03131; }
  @keyframes efecto-destello {
    0% { opacity: 0; transform: scale(0.5); }
    18% { opacity: 1; transform: scale(1.08); }
    30% { transform: scale(1); }
    75% { opacity: 1; }
    100% { opacity: 0; transform: translateY(-30px); }
  }

  /* Confeti */
  .efecto-confeti { position: fixed; inset: 0; z-index: 50; overflow: hidden; pointer-events: none; }
  .efecto-confeti i {
    position: absolute; top: -12px; width: 8px; height: 13px; border-radius: 2px;
    animation: efecto-caer linear forwards;
  }
  @keyframes efecto-caer {
    to { transform: translate(var(--deriva), 105vh) rotate(var(--giro)); }
  }

  @media (prefers-reduced-motion: reduce) {
    .efecto-luz { animation: none; }
    .efecto-destello { animation: efecto-aparecer 0.9s forwards; }
    @keyframes efecto-aparecer { 0%, 80% { opacity: 1; } 100% { opacity: 0; } }
  }
`;
