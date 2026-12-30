// Decoración interactiva de Caja, Cocina y Cierre: escenas, dibujos y juegos al tocar.
// Responsable: Persona 3 (Matias).
//
// Cada parte tiene su propio tema:
// - Antes de abrir: una escena según el tipo de evento (feria, concierto, fiesta) y la hora (día, tarde, noche).
// - Elegir evento: entradas de colores. Lo que se vende: una pizarra con tiza.
// - Al iniciar: sube la persiana del local. Durante el evento: el camión avanza por una carretera.
// - Sin eventos: el camión duerme. Cierre sin nada que contar: una hielera con latas.
//
// Aquí solo se arma HTML. Todo lo que se puede tocar por gusto usa data-accion="deco" y pasa por jugar():
// no cambia ventas ni datos.
// Movimiento solo donde aporta: las escenas de antes de vender se mueven solas; mientras se vende,
// las cosas se mueven únicamente al tocarlas o cuando avanza la hora, para no distraer al cajero. Con "reducir movimiento" activado, nada se mueve.

import { dibujoProducto } from './caja-dibujos.js';
import { animar, sonar, vibrar } from './caja-efectos.js';
import { buscarProducto, escaparHtml, formatoPesos } from './evento-en-curso.js';
import { ambienteDelTipo, momentoDelDia, tiempoDelEvento } from './caja-evento.js';

// ---------- Dibujos ----------

// Camión visto de lado. Con dormido = true tiene la ventanilla cerrada y los ojos (focos) apagados.
function camion({ dormido = false } = {}) {
  const ventanilla = dormido
    ? '<rect x="22" y="24" width="46" height="20" rx="2" fill="#ced4da"/><path d="M22 29h46M22 34h46M22 39h46" stroke="#868e96" stroke-width="1.2"/>'
    : `<rect x="22" y="24" width="46" height="20" rx="2" fill="#3b2a20"/>
       <circle cx="38" cy="34" r="5" fill="#ffd8a8"/><path d="M32 31c0-6 12-6 12 0z" fill="#fff"/><rect x="31" y="39" width="14" height="5" rx="2" fill="#fff"/>
       <circle cx="36.4" cy="34" r=".8" fill="#3b2a20"/><circle cx="39.8" cy="34" r=".8" fill="#3b2a20"/><path d="M36.5 36.4q1.6 1.4 3.2 0" stroke="#3b2a20" fill="none" stroke-width=".8"/>
       <rect x="54" y="35" width="8" height="9" rx="1" fill="#ffd43b"/>`;
  const rueda = (x) => `<g class="deco-rueda"><circle cx="${x}" cy="62" r="9" fill="#343a40"/><circle cx="${x}" cy="62" r="4" fill="#dee2e6"/><path d="M${x} 55v14M${x - 7} 62h14" stroke="#868e96" stroke-width="1.6"/></g>`;
  return `
    <svg class="deco-camion" viewBox="0 0 120 74" aria-hidden="true">
      <path d="M8 12h74v48H8z" fill="#e8590c"/><path d="M82 26h17l13 17v17H82z" fill="#fd7e14"/>
      <path d="M88 31h9l9 12H88z" fill="${dormido ? '#5c677d' : '#a5d8ff'}"/>
      <path d="M8 50h104v5H8z" fill="#ffd43b"/>
      ${ventanilla}
      <path d="M17 17h56l4 9H13z" fill="#fff"/><path d="M17 17h9l-2 9H13zM35 17h9l-.5 9h-9.8zM54 17h9l1.6 9h-9.8z" fill="#e03131"/>
      <rect x="18" y="44" width="54" height="3" rx="1" fill="#f1f3f5"/>
      <circle cx="109" cy="50" r="3.4" fill="${dormido ? '#868e96' : '#fff3bf'}"/>
      ${rueda(28)}${rueda(92)}
    </svg>`;
}

// Caja con signo de pregunta: producto que ya no está en el menú.
export function dibujoMisterioso() {
  return `
    <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
      <path d="M6 18h36v24H6z" fill="#b197fc"/><path d="M4 11h40v9H4z" fill="#7950f2"/><path d="M21 11h6v31h-6z" fill="#ffd43b"/>
      <circle cx="24" cy="29" r="9" fill="#fff"/><text x="24" y="34" text-anchor="middle" font-size="14" font-weight="800" fill="#5f3dc4">?</text>
    </svg>`;
}

// Reloj de agujas que marca la hora de retiro ("00:15"). Cocina lo usa en Programados.
export function relojDeRetiro(hora, deNoche = false) {
  const [horas, minutos] = hora.split(':').map(Number);
  return `
    <svg class="deco-reloj" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="${deNoche ? '#312e81' : '#fff'}" stroke="${deNoche ? '#ffd43b' : '#1c7ed6'}" stroke-width="3"/>
      <g stroke="${deNoche ? '#fff' : '#1864ab'}" stroke-linecap="round">
        <path d="M20 20V11" stroke-width="3" transform="rotate(${(horas % 12) * 30 + minutos / 2} 20 20)"/>
        <path d="M20 20V7" stroke-width="2" transform="rotate(${minutos * 6} 20 20)"/>
      </g><circle cx="20" cy="20" r="2" fill="#e8590c"/>
    </svg>`;
}

// ---------- Escena de antes de abrir ----------

const ICONO_AMBIENTE = { feria: '🎡', concierto: '🎸', fiesta: '🎈', paseo: '🌳' };

function adornos(ambiente) {
  if (ambiente === 'feria') {
    const cabinas = [0, 60, 120, 180, 240, 300].map((giro, i) => `
      <g transform="rotate(${giro} 40 40)"><path d="M40 40V10" stroke="#fff" stroke-width="2"/><circle cx="40" cy="9" r="6" fill="${['#e03131', '#ffd43b', '#1c7ed6', '#2f9e44', '#e64980', '#7048e8'][i]}"/></g>`).join('');
    return `
      <button class="deco-toque deco-noria" data-accion="deco" data-id="noria" aria-label="Girar la rueda de la feria">
        <svg viewBox="0 0 80 96" aria-hidden="true"><path d="M40 40 22 94M40 40l18 54" stroke="#fff" stroke-width="4"/><g class="deco-noria-giro"><circle cx="40" cy="40" r="30" fill="none" stroke="#fff" stroke-width="3"/>${cabinas}</g><circle cx="40" cy="40" r="5" fill="#ffd43b"/></svg>
      </button>
      <span class="deco-banderines" aria-hidden="true"></span>`;
  }
  if (ambiente === 'concierto') {
    return `
      <span class="deco-foco deco-foco-1" aria-hidden="true"></span><span class="deco-foco deco-foco-2" aria-hidden="true"></span>
      <button class="deco-toque deco-guitarra" data-accion="deco" data-id="guitarra" aria-label="Tocar la guitarra"><span>🎸</span></button>
      <span class="deco-nota deco-nota-1" aria-hidden="true">♪</span><span class="deco-nota deco-nota-2" aria-hidden="true">♫</span>`;
  }
  if (ambiente === 'fiesta') {
    return ['#e64980', '#ffd43b', '#4dabf7', '#69db7c'].map((color, i) => `
      <button class="deco-toque deco-globo deco-globo-${i + 1}" style="--globo: ${color}" data-accion="deco" data-id="globo" aria-label="Reventar globo"><span></span></button>`).join('');
  }
  return '<span class="deco-nube deco-nube-1" aria-hidden="true">☁️</span><span class="deco-nube deco-nube-2" aria-hidden="true">☁️</span>';
}

export function dibujarEscena(evento) {
  const momento = momentoDelDia(evento.horaInicio);
  const ambiente = ambienteDelTipo(evento.tipo);
  return `
    <div class="deco-escena deco-${momento}">
      <button class="deco-toque deco-astro" data-accion="deco" data-id="astro" aria-label="${momento === 'noche' ? 'Tocar la luna' : 'Tocar el sol'}"><span></span></button>
      ${momento === 'noche' ? '<span class="deco-estrellas" aria-hidden="true"></span>' : ''}
      ${adornos(ambiente)}
      <button class="deco-toque deco-boton-camion" data-accion="deco" data-id="bocina" aria-label="Tocar la bocina del camión">${camion()}</button>
      <span class="deco-suelo" aria-hidden="true"></span>
    </div>`;
}

// ---------- Entradas para elegir el evento ----------

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

export function dibujarEntradas(eventos, elegidoId) {
  const entradas = eventos.map((e) => {
    const [, mes, dia] = e.fecha.split('-').map(Number);
    const ambiente = ambienteDelTipo(e.tipo);
    const elegida = e.id === elegidoId;
    return `
      <button class="deco-entrada deco-entrada-${ambiente}" data-accion="elegir-evento" data-id="${escaparHtml(e.id)}" aria-pressed="${elegida}">
        <span class="deco-entrada-fecha"><small>${MESES[mes - 1]}</small><strong>${dia}</strong></span>
        <span class="deco-entrada-datos">
          <strong>${ICONO_AMBIENTE[ambiente]} ${escaparHtml(e.tipo)}</strong>
          <span>${escaparHtml(e.horaInicio)}–${escaparHtml(e.horaFin)}</span><span>📍 ${escaparHtml(e.lugar ?? '')}</span>
          <small>${tiempoDelEvento(e).texto}</small>
        </span>
        ${elegida ? '<span class="deco-entrada-timbre" aria-hidden="true">✓</span>' : ''}
      </button>`;
  }).join('');
  return `
    <p class="deco-titulo">🎟️ ¿Qué evento vas a atender?</p>
    <div class="deco-entradas" role="group" aria-label="Eventos del Calendario">${entradas}</div>`;
}

// ---------- Pizarra: lo que se vende en el evento ----------

export function dibujarPizarra(evento) {
  const productos = evento.productos.map(({ productoId, precio }) => {
    const producto = buscarProducto(productoId);
    const imagen = producto.sinDatos ? dibujoMisterioso() : dibujoProducto(producto) ?? '🍽️';
    return `
      <button class="deco-plato" data-accion="deco" data-id="plato">
        <span class="deco-plato-imagen" aria-hidden="true">${imagen}</span>
        <span>${escaparHtml(producto.nombre)}</span><strong>${formatoPesos(precio)}</strong>
      </button>`;
  }).join('');
  return `
    <section class="deco-pizarra" aria-label="Lo que se vende en este evento">
      <h3>Menú del evento <small>${evento.productos.length}</small></h3>
      <div class="deco-platos">${productos}</div>
    </section>`;
}

// ---------- Durante el evento: carretera ----------

export function dibujarCarretera(evento) {
  const { avance, texto } = tiempoDelEvento(evento);
  return `
    <div class="deco-carretera" style="--avance: ${avance}">
      <span class="deco-carretera-hora">${escaparHtml(evento.horaInicio)}</span>
      <strong data-tiempo>${texto}</strong>
      <span class="deco-carretera-hora">🏁 ${escaparHtml(evento.horaFin)}</span>
      <div class="deco-pista"><button class="deco-toque deco-viajero" data-accion="deco" data-id="bocina" aria-label="Tocar la bocina del camión">${camion()}</button></div>
    </div>`;
}

// Mueve el camión y cambia el texto sin redibujar la Caja (no molesta a quien está escribiendo).
export function actualizarTiempo(raiz, evento) {
  const texto = raiz.querySelector('[data-tiempo]');
  if (!texto || !evento.id) return;
  const tiempo = tiempoDelEvento(evento);
  texto.textContent = tiempo.texto;
  raiz.querySelector('.deco-carretera')?.style.setProperty('--avance', tiempo.avance);
}

// La persiana del local sube y deja ver la Caja. No bloquea: se puede tocar debajo.
export function subirPersiana() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const persiana = document.createElement('div');
  persiana.className = 'deco-persiana';
  persiana.setAttribute('aria-hidden', 'true');
  persiana.innerHTML = '<strong>¡ABIERTO!</strong>';
  document.body.appendChild(persiana);
  setTimeout(() => persiana.remove(), 1500);
}

// ---------- Sin eventos y cierre sin conteo ----------

export function dibujarCamionDormido() {
  return `
    <div class="deco-escena deco-noche deco-dormido">
      <button class="deco-toque deco-astro" data-accion="deco" data-id="astro" aria-label="Tocar la luna"><span></span></button>
      <span class="deco-estrellas" aria-hidden="true"></span>
      <span class="deco-zzz" aria-hidden="true"><i>Z</i><i>z</i><i>z</i></span>
      <span class="deco-globo-texto" role="status"></span>
      <button class="deco-toque deco-boton-camion" data-accion="deco" data-id="despertar" aria-label="Despertar al camión">${camion({ dormido: true })}</button>
      <span class="deco-suelo" aria-hidden="true"></span>
    </div>`;
}

export function dibujarHielera() {
  const latas = ['#e03131', '#2f9e44', '#f08c00', '#1c7ed6', '#7048e8'].map((color, i) => `
    <i style="--lata: ${color}; --turno: ${i}"></i>`).join('');
  return `
    <button class="deco-toque deco-hielera" data-accion="deco" data-id="latas" aria-label="Mover las latas de la hielera">
      <span class="deco-latas" aria-hidden="true">${latas}</span><span class="deco-hielera-caja" aria-hidden="true">❄️ 🧊 ❄️</span>
    </button>`;
}

// ---------- Tocar la decoración ----------

const FRASES_DORMIDO = ['¿Ya hay evento?', '5 minutitos más…', '¡Pon un evento en el Calendario!'];
let fraseActual = 0;

function despertar(boton) {
  sonar('bocina');
  const globo = boton.parentElement.querySelector('.deco-globo-texto');
  globo.textContent = FRASES_DORMIDO[fraseActual % FRASES_DORMIDO.length];
  fraseActual += 1;
  animar(globo, 'deco-hablar');
  animar(boton, 'deco-salto');
}

function reventar(globo) {
  sonar('globo');
  vibrar(25);
  globo.classList.add('deco-reventado');
  globo.disabled = true;
  setTimeout(() => {  // vuelve inflado, para seguir jugando
    globo.classList.remove('deco-reventado');
    globo.disabled = false;
  }, 2500);
}

const JUEGOS = {
  bocina: (boton) => { sonar('bocina'); vibrar([40, 30, 80]); animar(boton, 'deco-salto'); },
  astro: (boton) => { sonar('magia'); animar(boton, 'deco-girar'); },
  noria: (boton) => { sonar('feria'); animar(boton, 'deco-girar'); },
  guitarra: (boton) => { sonar('concierto'); animar(boton, 'deco-rasguear'); },
  plato: (boton) => { sonar('tiza'); animar(boton, 'deco-salto'); },
  latas: (boton) => { sonar('latas'); vibrar([15, 20, 15]); animar(boton, 'deco-chocar'); },
  globo: reventar,
  despertar,
};

export function jugar(boton) {
  JUEGOS[boton.dataset.id]?.(boton);
}

// Sonido de cada tipo de evento, al elegir su entrada.
export function sonarAmbiente(tipo) {
  sonar({ feria: 'feria', concierto: 'concierto', fiesta: 'fiesta', paseo: 'magia' }[ambienteDelTipo(tipo)]);
}

// ---------- Estilos ----------

export const ESTILOS_DECORACION = `
  .deco-toque { padding: 0; border: none; background: none; font: inherit; color: inherit; cursor: pointer; }
  .deco-toque:focus-visible, .deco-entrada:focus-visible, .deco-plato:focus-visible { outline: 3px solid #1c7ed6; outline-offset: 2px; }
  .deco-camion { display: block; width: 100%; height: auto; }

  /* ---------- Escena ---------- */
  .deco-escena { position: relative; overflow: hidden; height: 190px; }
  .deco-dia { background: linear-gradient(#4dabf7, #d0ebff 75%); }
  .deco-tarde { background: linear-gradient(#7048e8, #f76707 60%, #ffd43b); }
  .deco-noche { background: linear-gradient(#10122e, #3b2f7f 75%, #6741d9); }
  .deco-suelo { position: absolute; inset: auto 0 0; height: 30px; background: linear-gradient(#69db7c 0 8px, #495057 8px); }
  .deco-suelo::after { content: ''; position: absolute; inset: 17px 0 auto; height: 3px; background: repeating-linear-gradient(90deg, #ffd43b 0 16px, transparent 16px 30px); }
  .deco-boton-camion { position: absolute; z-index: 2; bottom: 9px; left: calc(50% - 75px); width: 150px; }
  .deco-boton-camion .deco-camion { animation: deco-motor 0.5s ease-in-out infinite alternate; }
  .deco-dormido .deco-camion { animation: deco-respirar 3s ease-in-out infinite; transform-origin: bottom; }
  @keyframes deco-motor { to { transform: translateY(-2px); } }
  @keyframes deco-respirar { 50% { transform: scaleY(1.05); } }

  .deco-astro { position: absolute; top: 34px; right: 14px; width: 48px; height: 48px; }
  .deco-astro span { display: block; width: 38px; height: 38px; margin: auto; border-radius: 50%; background: #ffe066; box-shadow: 0 0 0 7px rgb(255 224 102 / 0.35), 0 0 26px 8px rgb(255 224 102 / 0.6); }
  .deco-noche .deco-astro span { background: transparent; box-shadow: inset -10px -4px 0 0 #fff3bf; transform: rotate(-20deg); }
  .deco-estrellas { position: absolute; inset: 30px 0 60px; background: radial-gradient(#fff 1px, transparent 2px) 0 0 / 46px 38px, radial-gradient(#ffe066 1.4px, transparent 2px) 20px 16px / 74px 52px; animation: deco-titilar 2.2s ease-in-out infinite alternate; }
  @keyframes deco-titilar { to { opacity: 0.35; } }

  .deco-banderines { position: absolute; inset: 30px 0 auto; height: 16px; background: linear-gradient(90deg, #e03131 25%, #ffd43b 0 50%, #1c7ed6 0 75%, #2f9e44 0) 0 0 / 80px 100%; -webkit-mask: conic-gradient(from -32deg at bottom, #000 64deg, #0000 0) 0 0 / 20px 100%; mask: conic-gradient(from -32deg at bottom, #000 64deg, #0000 0) 0 0 / 20px 100%; }
  .deco-noria { position: absolute; left: 6px; bottom: 26px; width: 88px; }
  .deco-noria svg { display: block; width: 100%; }
  .deco-noria-giro { transform-origin: 40px 40px; animation: deco-vuelta 14s linear infinite; }
  .deco-noria.deco-girar { animation: none; }
  .deco-noria.deco-girar .deco-noria-giro { animation: deco-vuelta 0.9s ease-in-out; }
  @keyframes deco-vuelta { to { transform: rotate(360deg); } }

  .deco-foco { position: absolute; bottom: 20px; left: 50%; width: 90px; height: 210px; transform-origin: bottom center; background: linear-gradient(to top, rgb(255 255 255 / 0.55), transparent); clip-path: polygon(45% 100%, 55% 100%, 100% 0, 0 0); animation: deco-barrer 3s ease-in-out infinite alternate; }
  .deco-foco-1 { margin-left: -120px; background: linear-gradient(to top, rgb(230 73 128 / 0.8), transparent); }
  .deco-foco-2 { margin-left: 30px; background: linear-gradient(to top, rgb(77 171 247 / 0.8), transparent); animation-direction: alternate-reverse; }
  @keyframes deco-barrer { from { transform: rotate(-24deg); } to { transform: rotate(24deg); } }
  .deco-guitarra { position: absolute; z-index: 1; left: 14px; bottom: 28px; width: 56px; height: 56px; font-size: 2.6rem; line-height: 1; }
  .deco-rasguear { animation: deco-rasguear 0.5s ease-in-out; }
  @keyframes deco-rasguear { 20%, 60% { transform: rotate(-18deg) scale(1.2); } 40%, 80% { transform: rotate(14deg) scale(1.2); } }
  .deco-nota { position: absolute; bottom: 84px; color: #ffe066; font-size: 1.6rem; animation: deco-subir 2.6s ease-out infinite; }
  .deco-nota-1 { left: 52px; } .deco-nota-2 { left: 26px; animation-delay: 1.3s; }
  @keyframes deco-subir { from { opacity: 1; } to { opacity: 0; transform: translate(18px, -70px) rotate(20deg); } }

  .deco-globo { position: absolute; width: 44px; height: 62px; animation: deco-flotar 3s ease-in-out infinite alternate; }
  .deco-globo span { position: relative; display: block; width: 34px; height: 42px; margin: 0 auto 18px; border-radius: 50% 50% 48% 48%; background: radial-gradient(circle at 32% 28%, #fff 0 9%, transparent 26%), var(--globo); }
  .deco-globo span::after { content: ''; position: absolute; top: 100%; left: 50%; width: 1px; height: 18px; background: #fff; }
  .deco-globo-1 { left: 8px; top: 42px; } .deco-globo-2 { left: 50px; top: 66px; animation-delay: -1s; }
  .deco-globo-3 { right: 8px; top: 92px; animation-delay: -2s; } .deco-globo-4 { right: 70px; top: 36px; animation-delay: -0.5s; }
  .deco-reventado span { animation: deco-reventar 0.25s ease-out forwards; }
  @keyframes deco-flotar { to { transform: translateY(-10px) rotate(4deg); } }
  @keyframes deco-reventar { to { opacity: 0; transform: scale(1.8); } }
  .deco-nube { position: absolute; font-size: 2.4rem; animation: deco-pasar 9s ease-in-out infinite alternate; }
  .deco-nube-1 { top: 40px; left: 10%; } .deco-nube-2 { top: 74px; left: 55%; animation-duration: 13s; }
  @keyframes deco-pasar { to { transform: translateX(50px); } }

  .deco-salto { animation: deco-salto 0.5s ease-out; }
  @keyframes deco-salto { 30% { transform: translateY(-14px) rotate(-3deg); } 60% { transform: translateY(0) scale(1.05, 0.94); } }
  .deco-girar { animation: deco-girar 0.8s ease-in-out; }
  @keyframes deco-girar { 50% { transform: rotate(180deg) scale(1.25); } to { transform: rotate(360deg); } }

  /* ---------- Camión dormido ---------- */
  .deco-zzz { position: absolute; z-index: 3; left: calc(50% + 50px); top: 70px; color: #fff; font-weight: 800; }
  .deco-zzz i { position: absolute; font-size: 1.4rem; opacity: 0; animation: deco-roncar 3s ease-out infinite; }
  .deco-zzz i:nth-child(2) { animation-delay: 1s; } .deco-zzz i:nth-child(3) { animation-delay: 2s; }
  @keyframes deco-roncar { 20% { opacity: 1; } to { opacity: 0; transform: translate(26px, -44px) scale(1.3); } }
  .deco-globo-texto { position: absolute; z-index: 4; top: 40px; left: 12px; max-width: 62%; padding: 8px 12px; border-radius: 14px 14px 14px 2px; background: #fff; color: #3b2f7f; font-weight: 700; }
  .deco-globo-texto:empty { display: none; }
  .deco-hablar { animation: efecto-pop 0.3s ease-out; }

  /* ---------- Entradas ---------- */
  .deco-titulo { margin: 0 0 8px; font-weight: 700; }
  .deco-entradas { position: relative; display: flex; gap: 10px; margin-bottom: 14px; padding: 6px 4px 10px; overflow-x: auto; scroll-snap-type: x proximity; }
  .deco-entrada { --papel: #2b8a3e; position: relative; display: flex; flex: 0 0 236px; scroll-snap-align: center; padding: 0; border: none; border-radius: 14px; background: #fff; color: var(--color-texto); font: inherit; text-align: left; cursor: pointer; box-shadow: 0 2px 8px rgb(0 0 0 / 0.18); transition: transform 0.15s; }
  .deco-entrada:active { transform: scale(0.97); }
  .deco-entrada-feria { --papel: #c92a2a; } .deco-entrada-concierto { --papel: #5f3dc4; } .deco-entrada-fiesta { --papel: #c2255c; }
  .deco-entrada[aria-pressed="true"] { box-shadow: 0 0 0 4px var(--papel), 0 6px 14px rgb(0 0 0 / 0.25); transform: rotate(-1deg); }
  .deco-entrada-fecha { display: grid; flex: 0 0 62px; place-content: center; text-align: center; border-radius: 14px 0 0 14px; background: var(--papel); color: #fff; border-right: 3px dashed #fff; }
  .deco-entrada-fecha strong { font-size: 1.7rem; line-height: 1; }
  .deco-entrada-datos { display: grid; flex: 1; min-width: 0; gap: 1px; padding: 10px; font-size: 0.85rem; }
  .deco-entrada-datos > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .deco-entrada-datos strong { padding-right: 20px; font-size: 1rem; }
  .deco-entrada-datos small { color: var(--papel); font-weight: 700; }
  .deco-entrada-timbre { position: absolute; top: -6px; right: -4px; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: #2b8a3e; color: #fff; font-weight: 800; animation: efecto-rebote 0.35s ease-out; }

  /* ---------- Pizarra ---------- */
  .deco-pizarra { margin: 16px 0 0; padding: 12px 0 8px; border: 7px solid #a0632d; border-radius: 10px; background: radial-gradient(circle at 20% 20%, rgb(255 255 255 / 0.1), transparent 45%), #23423a; color: #fff; box-shadow: 0 4px 10px rgb(0 0 0 / 0.25); }
  .deco-pizarra h3 { margin: 0 12px 8px; font-family: 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive; font-size: 1.1rem; }
  .deco-pizarra h3 small { padding: 1px 9px; border-radius: 99px; background: #ffe066; color: #23423a; }
  .deco-platos { display: flex; gap: 4px; padding: 14px 8px 6px; overflow-x: auto; }
  .deco-plato { display: grid; flex: 0 0 88px; align-content: start; justify-items: center; gap: 4px; padding: 0; border: none; background: none; color: #fff; font: inherit; font-size: 0.8rem; line-height: 1.2; cursor: pointer; }
  .deco-plato-imagen { display: grid; place-items: center; width: 66px; height: 66px; border-radius: 50%; background: #fff8ef; font-size: 1.8rem; box-shadow: 0 0 0 2px rgb(255 255 255 / 0.5); }
  .deco-plato-imagen svg { max-width: 52px; max-height: 52px; }
  .deco-plato strong { color: #ffe066; font-size: 0.95rem; }

  /* ---------- Carretera ---------- */
  .deco-carretera { display: grid; flex: 1 1 100%; grid-template-columns: auto 1fr auto; gap: 2px 8px; align-items: center; text-align: center; font-size: 0.8rem; }
  .deco-pista { position: relative; grid-column: 1 / -1; height: 52px; border-radius: 10px; overflow: hidden; background: linear-gradient(#a5d8ff 0 25px, #69db7c 25px 31px, #495057 31px); }
  .deco-pista::before { content: ''; position: absolute; inset: 41px 0 auto; height: 3px; background: repeating-linear-gradient(90deg, #ffd43b 0 14px, transparent 14px 26px); }
  .deco-viajero { position: absolute; bottom: 4px; left: calc(var(--avance) * (100% - 72px)); width: 72px; min-height: 44px; transition: left 1s; }

  /* ---------- Persiana ---------- */
  .deco-persiana { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; pointer-events: none; border-bottom: 14px solid #495057; background: repeating-linear-gradient(#dee2e6 0 22px, #adb5bd 22px 26px); animation: deco-persiana 1.1s 0.3s cubic-bezier(0.6, 0, 0.8, 0.4) forwards; }
  .deco-persiana strong { padding: 14px 22px; border: 5px solid #ffd43b; border-radius: 14px; background: #c92a2a; color: #fff; font-size: 2rem; transform: rotate(-4deg); }
  @keyframes deco-persiana { to { transform: translateY(-105%); } }

  /* ---------- Hielera ---------- */
  .deco-hielera { display: block; width: 200px; margin: 8px auto 12px; }
  .deco-latas { display: flex; justify-content: center; gap: 6px; height: 44px; }
  .deco-latas i { width: 24px; height: 56px; border-radius: 5px; background: linear-gradient(90deg, rgb(255 255 255 / 0.55) 0 18%, transparent 18%), linear-gradient(#ced4da 0 5px, var(--lata) 5px 20px, #fff 20px 28px, var(--lata) 28px); }
  .deco-hielera-caja { position: relative; display: block; padding: 18px 0; border-top: 9px solid #fff; border-radius: 6px 6px 16px 16px; background: linear-gradient(#339af0, #1864ab); box-shadow: 0 -2px 0 #a5d8ff, 0 6px 12px rgb(0 0 0 / 0.2); }
  .deco-chocar .deco-latas i { animation: deco-chocar 0.5s calc(var(--turno) * 0.05s) ease-in-out; }
  .deco-chocar { animation: deco-quieto 0.8s; }
  @keyframes deco-quieto { to { opacity: 1; } }
  @keyframes deco-chocar { 30% { transform: translateY(-16px) rotate(-10deg); } 65% { transform: rotate(8deg); } }

  @media (prefers-reduced-motion: reduce) {
    [class*="deco-"], [class*="deco-"] * { animation: none !important; transition: none !important; }
    .deco-reventado span { opacity: 0; }
    .deco-zzz i { position: static; opacity: 1; }
  }
`;
