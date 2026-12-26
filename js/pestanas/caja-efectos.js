// Efectos de Caja y Cierre: sonidos, vibración, luces y animaciones. Responsable: Persona 3 (Matias).
//
// - Los sonidos se crean con código (Web Audio): no hay archivos que descargar y funcionan sin internet.
// - La vibración funciona en celulares Android (en iPhone el navegador no la permite: no pasa nada).
// - Con el botón 🔊/🔇 de Caja se apagan sonido y vibración; queda guardado en el celular.
// - Música de ambiente suave solo mientras se está en Caja. Parte apagada: se enciende con el botón 🎵
//   y queda guardado en el celular.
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
  despacho: [[659, 0, 0.07, 'triangle'], [880, 0.07, 0.07, 'triangle'], [1319, 0.14, 0.22, 'triangle']],  // ¡sale pedido!
  // Celebraciones de Cocina (cada una suena distinta)
  triunfo: [[523, 0, 0.1, 'triangle'], [659, 0.1, 0.1, 'triangle'], [784, 0.2, 0.1, 'triangle'], [1047, 0.3, 0.12, 'triangle'],
    [784, 0.42, 0.1, 'triangle'], [1047, 0.52, 0.4, 'triangle']],                       // "¡ta-ra-ra-rá!" cocina al día
  racha: [[880, 0, 0.06, 'square'], [988, 0.06, 0.06, 'square'], [1109, 0.12, 0.06, 'square'], [1319, 0.18, 0.06, 'square'],
    [1480, 0.24, 0.06, 'square'], [1760, 0.3, 0.3, 'square']],                          // subida rápida: ¡racha!
  rapido: [[1319, 0, 0.05, 'sine'], [1760, 0.05, 0.05, 'sine'], [2637, 0.1, 0.12, 'sine']],  // "¡zing!" pedido rapidísimo
  fuegos: [[200, 0, 0.25, 'sawtooth'], [1568, 0.3, 0.08, 'sine'], [2093, 0.36, 0.08, 'sine'], [1760, 0.44, 0.08, 'sine'],
    [2349, 0.5, 0.25, 'sine']],                                                         // cohete que sube y explota
  comida: [[392, 0, 0.12, 'triangle'], [523, 0.14, 0.12, 'triangle'], [392, 0.28, 0.12, 'triangle'], [659, 0.42, 0.12, 'triangle'],
    [784, 0.56, 0.35, 'triangle']],                                                     // musiquita alegre: lluvia de comida
  tic: [[1480, 0, 0.04, 'sine']],                                           // marcar un producto en la comanda
  destic: [[740, 0, 0.05, 'sine']],                                          // desmarcarlo
  atraso: [[523, 0, 0.18, 'triangle'], [440, 0.2, 0.3, 'triangle']],         // aviso suave: un pedido se atrasó
  pedido: [[1568, 0, 0.12, 'sine'], [2093, 0.12, 0.12, 'sine'], [1568, 0.3, 0.12, 'sine'], [2093, 0.42, 0.3, 'sine']],  // campanita de pedido nuevo
  inicio: [[523, 0, 0.1, 'triangle'], [659, 0.1, 0.1, 'triangle'], [784, 0.2, 0.1, 'triangle'], [1047, 0.3, 0.25, 'triangle']],
  // Decoración (caja-decoracion.js)
  bocina: [[370, 0, 0.13, 'square'], [466, 0, 0.13, 'square'], [370, 0.18, 0.3, 'square'], [466, 0.18, 0.3, 'square']],  // ¡tut-tuuut!
  persiana: [[90, 0, 0.09, 'sawtooth'], [105, 0.12, 0.09, 'sawtooth'], [120, 0.24, 0.09, 'sawtooth'], [140, 0.36, 0.09, 'sawtooth'],
    [165, 0.48, 0.09, 'sawtooth'], [523, 0.75, 0.1, 'triangle'], [784, 0.85, 0.1, 'triangle'], [1047, 0.95, 0.3, 'triangle']],  // rrrrr… ¡ta-dá!
  globo: [[180, 0, 0.05, 'sawtooth'], [90, 0.02, 0.08, 'square']],           // ¡pop!
  latas: [[2093, 0, 0.05, 'triangle'], [1661, 0.07, 0.05, 'triangle'], [2349, 0.15, 0.05, 'triangle'], [1865, 0.24, 0.1, 'triangle']],  // clin-clin
  tiza: [[1900, 0, 0.03, 'triangle'], [2300, 0.06, 0.03, 'triangle']],       // golpecito en la pizarra
  magia: [[1047, 0, 0.1, 'sine'], [1319, 0.07, 0.1, 'sine'], [1568, 0.14, 0.1, 'sine'], [2093, 0.21, 0.35, 'sine']],
  feria: [[784, 0, 0.12, 'triangle'], [659, 0.14, 0.1, 'triangle'], [659, 0.26, 0.1, 'triangle'], [784, 0.4, 0.12, 'triangle'],
    [659, 0.54, 0.1, 'triangle'], [659, 0.66, 0.1, 'triangle'], [1047, 0.8, 0.3, 'triangle']],  // carrusel
  concierto: [[165, 0, 0.18, 'sawtooth'], [247, 0, 0.18, 'sawtooth'], [196, 0.22, 0.18, 'sawtooth'], [294, 0.22, 0.18, 'sawtooth'],
    [220, 0.44, 0.45, 'sawtooth'], [330, 0.44, 0.45, 'sawtooth']],           // acordes de guitarra
  fiesta: [[784, 0, 0.08, 'square'], [784, 0.1, 0.08, 'square'], [1047, 0.2, 0.12, 'square'], [1319, 0.34, 0.25, 'square']],
  fanfarria: [[523, 0, 0.12, 'square'], [523, 0.13, 0.08, 'square'], [784, 0.22, 0.12, 'square'], [1047, 0.36, 0.4, 'square']],
};

function tocarNota(frecuencia, inicio, duracion, forma) {
  const empieza = audio.currentTime + inicio;
  const oscilador = audio.createOscillator();
  const volumen = audio.createGain();
  oscilador.type = forma;
  oscilador.frequency.value = frecuencia;
  // Sube rápido y baja suave, para que no suene a "clic" seco.
  const fuerte = forma === 'sine' || forma === 'triangle' ? 0.3 : 0.14;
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
    bajarMusicaUnMomento();
  } catch {
    // Si el navegador no tiene sonido, la app sigue igual.
  }
}

// ---------- Música de ambiente tipo mall (solo en Caja) ----------
// Una canción alegre y original, tocada en vivo por el navegador como una caja de ritmos:
// bombo, palmas y platillo; un bajo saltarín; acordes de piano y una melodía de 8 compases.
// Va más bajo que los sonidos de venta para que el ¡cha-ching! se escuche encima.
// Parte apagada. Se enciende y se apaga con 🎵 (solo la música); 🔇 apaga todo.
//
// Cómo se arma: la canción se divide en "pasos" de semicorchea (16 por compás).
// Un reloj revisa cada 30 ms qué pasos vienen y los programa un poquito antes, para que el ritmo no se atrase.

const CLAVE_AMBIENTE = 'tetristruck-ambiente';
let ambienteActivo = localStorage.getItem(CLAVE_AMBIENTE) === '1';  // apagada, salvo que se haya encendido
let ambiente = null;  // { salida, temporizador } mientras suena

const VOLUMEN_AMBIENTE = 0.3;
const PULSOS_POR_MINUTO = 112;
const SEMICORCHEA = 60 / PULSOS_POR_MINUTO / 4;  // segundos que dura un paso

// Notas en número MIDI (60 = Do central). Se pasan a Hz con notaAHz.
function notaAHz(nota) {
  return 440 * 2 ** ((nota - 69) / 12);
}

// 4 compases que se repiten: Do maj7, La m7, Re m7 y Sol7 (acordes "de mall").
const PROGRESION = [
  { bajo: 48, piano: [60, 64, 67, 71] },
  { bajo: 45, piano: [57, 60, 64, 67] },
  { bajo: 50, piano: [60, 62, 65, 69] },
  { bajo: 43, piano: [59, 62, 65, 67] },
];

// Bajo: en qué paso del compás suena y cuánto sube desde la nota del acorde (12 = una octava).
const BAJO = [[0, 0], [3, 0], [6, 12], [8, 0], [10, 7], [14, 12]];
// Piano: golpes cortos a contratiempo.
const PIANO = [0, 6, 10];

// Melodía de 8 compases: [paso, nota, duración en pasos].
const MELODIA = [
  [[0, 76, 2], [2, 79, 2], [4, 81, 3], [8, 79, 2], [10, 76, 2], [12, 74, 4]],
  [[0, 72, 2], [2, 76, 2], [4, 74, 6], [12, 72, 2], [14, 69, 2]],
  [[0, 74, 2], [2, 77, 2], [4, 81, 4], [8, 79, 2], [10, 77, 2], [12, 74, 4]],
  [[0, 79, 3], [4, 77, 2], [6, 74, 2], [8, 71, 4], [12, 74, 2], [14, 77, 2]],
  [[0, 76, 6], [8, 79, 2], [10, 81, 2], [12, 84, 4]],
  [[0, 81, 2], [2, 79, 2], [4, 76, 4], [8, 72, 2], [10, 74, 2], [12, 76, 4]],
  [[0, 77, 2], [2, 76, 2], [4, 74, 2], [6, 72, 2], [8, 74, 4], [12, 77, 4]],
  [[0, 79, 4], [4, 77, 2], [6, 74, 2], [8, 71, 8]],
];

export function ambienteEncendido() {
  return ambienteActivo;
}

// Como en la radio: cuando suena un efecto (¡cha-ching!), la música baja un momento y vuelve sola.
function bajarMusicaUnMomento() {
  if (!ambiente) return;
  const volumen = ambiente.salida.gain;
  const ahora = audio.currentTime;
  volumen.cancelScheduledValues(ahora);
  volumen.setValueAtTime(volumen.value, ahora);
  volumen.linearRampToValueAtTime(VOLUMEN_AMBIENTE * 0.3, ahora + 0.05);
  volumen.setValueAtTime(VOLUMEN_AMBIENTE * 0.3, ahora + 0.5);
  volumen.linearRampToValueAtTime(VOLUMEN_AMBIENTE, ahora + 1.2);
}

// Una nota con un golpe al inicio que se apaga sola (como una tecla).
function nota(frecuencia, cuando, duracion, forma, fuerza, salida) {
  const oscilador = audio.createOscillator();
  const volumen = audio.createGain();
  oscilador.type = forma;
  oscilador.frequency.value = frecuencia;
  volumen.gain.setValueAtTime(0.0001, cuando);
  volumen.gain.exponentialRampToValueAtTime(fuerza, cuando + 0.01);
  volumen.gain.exponentialRampToValueAtTime(0.0001, cuando + duracion);
  oscilador.connect(volumen).connect(salida);
  oscilador.start(cuando);
  oscilador.stop(cuando + duracion + 0.05);
}

// Ruido blanco (para palmas y platillo): se crea una vez y se reutiliza.
let ruido = null;
function ruidoBlanco() {
  if (ruido) return ruido;
  ruido = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const datos = ruido.getChannelData(0);
  for (let i = 0; i < datos.length; i += 1) datos[i] = Math.random() * 2 - 1;
  return ruido;
}

// Golpe de ruido filtrado: palmas (tono medio) o platillo (agudo y cortito).
function golpeDeRuido(cuando, duracion, tipoFiltro, frecuencia, fuerza, salida) {
  const fuente = audio.createBufferSource();
  fuente.buffer = ruidoBlanco();
  const filtro = audio.createBiquadFilter();
  filtro.type = tipoFiltro;
  filtro.frequency.value = frecuencia;
  const volumen = audio.createGain();
  volumen.gain.setValueAtTime(fuerza, cuando);
  volumen.gain.exponentialRampToValueAtTime(0.0001, cuando + duracion);
  fuente.connect(filtro).connect(volumen).connect(salida);
  fuente.start(cuando);
  fuente.stop(cuando + duracion + 0.02);
}

// Bombo: un tono que cae rápido de agudo a grave.
function bombo(cuando, salida) {
  const oscilador = audio.createOscillator();
  const volumen = audio.createGain();
  oscilador.frequency.setValueAtTime(150, cuando);
  oscilador.frequency.exponentialRampToValueAtTime(50, cuando + 0.12);
  volumen.gain.setValueAtTime(0.7, cuando);
  volumen.gain.exponentialRampToValueAtTime(0.0001, cuando + 0.2);
  oscilador.connect(volumen).connect(salida);
  oscilador.start(cuando);
  oscilador.stop(cuando + 0.22);
}

// Todo lo que suena en un paso de la canción.
function tocarPaso(numeroPaso, cuando, salida) {
  const compas = Math.floor(numeroPaso / 16);
  const paso = numeroPaso % 16;
  const acorde = PROGRESION[compas % PROGRESION.length];

  if (paso === 0 || paso === 8) bombo(cuando, salida);
  if (paso === 4 || paso === 12) golpeDeRuido(cuando, 0.12, 'bandpass', 1500, 0.35, salida);      // palmas
  if (paso % 4 === 2) golpeDeRuido(cuando, 0.04, 'highpass', 7000, 0.12, salida);                 // platillo

  for (const [pasoBajo, sube] of BAJO) {
    if (pasoBajo === paso) nota(notaAHz(acorde.bajo + sube), cuando, SEMICORCHEA * 1.8, 'triangle', 0.45, salida);
  }
  if (PIANO.includes(paso)) {
    for (const notaPiano of acorde.piano) nota(notaAHz(notaPiano), cuando, 0.3, 'triangle', 0.07, salida);
  }
  for (const [pasoMelodia, notaMelodia, largo] of MELODIA[compas % MELODIA.length]) {
    if (pasoMelodia === paso) nota(notaAHz(notaMelodia), cuando, SEMICORCHEA * largo, 'sine', 0.22, salida);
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
    salida.gain.setValueAtTime(0, audio.currentTime);
    salida.gain.linearRampToValueAtTime(VOLUMEN_AMBIENTE, audio.currentTime + 2);  // entra suave
    salida.connect(audio.destination);
    let numeroPaso = 0;
    let proximo = audio.currentTime + 0.1;
    // Programa los pasos que vienen en los próximos 0,15 s.
    const programar = () => {
      // Si el celular se trabó, se salta lo atrasado en vez de tocarlo todo de golpe.
      if (proximo < audio.currentTime - 0.2) proximo = audio.currentTime + 0.05;
      while (proximo < audio.currentTime + 0.15) {
        tocarPaso(numeroPaso, proximo, salida);
        proximo += SEMICORCHEA;
        numeroPaso += 1;
      }
    };
    programar();
    ambiente = { salida, temporizador: setInterval(programar, 30) };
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
