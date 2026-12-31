// El camión de la Caja y otros dibujos de adorno.
// Responsable: Persona 3 (Matias).
//
// - Antes de abrir: el camión. Sin eventos, el camión dormido.
// - Durante el evento: el camión avanza por una línea hasta la hora de término.
// Al tocar el camión suena la bocina: usa data-accion="deco" y no cambia ventas ni datos.

import { animar, sonar, vibrar } from './caja-efectos.js';
import { tiempoDelEvento } from './caja-evento.js';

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

// El camión como botón: al tocarlo suena la bocina.
export function dibujarCamion(opciones) {
  return `<button type="button" class="deco-boton-camion" data-accion="deco" aria-label="Tocar la bocina del camión">${camion(opciones)}</button>`;
}

export function tocarBocina(boton) {
  sonar('bocina');
  vibrar([40, 30, 80]);
  animar(boton, 'deco-salto');
}

// Caja con signo de pregunta: producto que ya no está en el menú.
export function dibujoMisterioso() {
  return `
    <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
      <path d="M6 18h36v24H6z" fill="#b197fc"/><path d="M4 11h40v9H4z" fill="#7950f2"/><path d="M21 11h6v31h-6z" fill="#ffd43b"/>
      <circle cx="24" cy="29" r="9" fill="#fff"/><text x="24" y="34" text-anchor="middle" font-size="14" font-weight="800" fill="#5f3dc4">?</text>
    </svg>`;
}

// Cuánto falta para que termine el evento, con el camión avanzando por la línea.
export function dibujarCarretera(evento) {
  const { avance, texto } = tiempoDelEvento(evento);
  return `
    <div class="deco-carretera" style="--avance: ${avance}">
      <div class="deco-pista">${dibujarCamion()}</div>
      <small data-tiempo>${texto}</small>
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

export const ESTILOS_DECORACION = `
  .deco-boton-camion { padding: 0; border: none; background: none; cursor: pointer; }
  .deco-camion { display: block; width: 100%; height: auto; }
  .deco-salto { animation: deco-salto 0.5s ease-out; }
  @keyframes deco-salto { 30% { transform: translateY(-10px) rotate(-3deg); } 60% { transform: translateY(0) scale(1.05, 0.94); } }

  .deco-carretera { display: flex; align-items: flex-end; gap: 12px; }
  .deco-carretera small { color: var(--color-texto-suave); }
  .deco-pista { position: relative; flex: 1; height: 34px; }
  .deco-pista::before {
    content: ''; position: absolute; inset: auto 0 2px; height: 5px; border-radius: 3px;
    background: linear-gradient(90deg, var(--color-principal) calc(var(--avance) * 100%), var(--color-gris) calc(var(--avance) * 100%));
  }
  .deco-pista .deco-boton-camion { position: absolute; bottom: 4px; left: calc(var(--avance) * (100% - 46px)); width: 46px; transition: left 1s; }
`;
