// Arranque de la app y navegación entre pestañas.
// Archivo compartido: lo cambia Vicente (Persona 2).
//
// Cómo funciona:
// - La pestaña actual se guarda en la dirección después del "#" (ej: index.html#caja).
//   Así funcionan el botón "atrás" del celular y el recargar la página.
// - Cada pestaña es un archivo en js/pestanas/ que exporta una función
//   mostrar(contenedor), que dibuja su contenido dentro de <main id="contenido">.
// - La barra de abajo muestra 4 pestañas y un botón "Más" con el resto.
//   En modo operación muestra solo Caja y Cocina. El modo se cambia con el botón del encabezado (modo.js).

import * as inicio from './pestanas/inicio.js';
import * as calendario from './pestanas/calendario.js';
import * as caja from './pestanas/caja.js';
import * as cocina from './pestanas/cocina.js';
import * as inventario from './pestanas/inventario.js';
import * as menu from './pestanas/menu.js';
import * as reportes from './pestanas/reportes.js';
import * as contabilidad from './pestanas/contabilidad.js';
import * as ajustes from './pestanas/ajustes.js';
import * as cierre from './pestanas/cierre.js';
import { prepararModo, modoActual } from './modo.js';
import { registrarServiceWorker } from './registrar-sw.js';
import { tarjetaDeError } from './pestanas/aviso-error.js';
import { volverAEsperar } from './firebase.js';

// Íconos de la barra: dibujos planos de un solo color (SVG de 24 × 24).
// Toman el color del texto (currentColor), así la pestaña activa queda naranja o blanca.
const ICONOS = {
  inicio: '<path d="M12 3 2 11.5 3.3 13 5 11.6V21h5v-6h4v6h5v-9.4l1.7 1.4 1.3-1.5-4-3.4V4h-3v1.6z"/>',
  calendario: '<path d="M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM5 9v11h14V9zm2 2h4v4H7z"/>',
  caja: '<path d="M2 6h20v12H2zm10 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 8v2h2V8zm14 6v2h2v-2z"/>',
  cocina: '<circle cx="7" cy="10" r="4"/><circle cx="12" cy="7.5" r="4.5"/><circle cx="17" cy="10" r="4"/>'
    + '<rect x="6" y="10" width="12" height="7"/><rect x="6" y="18.5" width="12" height="2.5" rx=".5"/>',
  inventario: '<path d="M3 4h18v4H3zm1 5h16v11H4zm5 2v2h6v-2z"/>',
  menu: '<path d="M4 2h1.5v6h1.25V2h1.5v6H9.5V2H11v7a3 3 0 0 1-2.25 2.9V22h-2.5V11.9A3 3 0 0 1 4 9zm11 0c3 1 5 4 5 9h-2.5v11H15z"/>',
  reportes: '<path d="M3 20h18v2H3zm2-9h3v8H5zm5.5-5h3v13h-3zm5.5 7h3v6h-3z"/>',
  contabilidad: '<path d="M5 2h14v20l-2.3-1.6L14.3 22 12 20.4 9.7 22l-2.4-1.6L5 22zm3 4v2h8V6zm0 4v2h8v-2zm0 4v2h5v-2z"/>',
  ajustes: '<path d="M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/>'
    + [0, 45, 90, 135, 180, 225, 270, 315]
      .map((grados) => `<rect x="10.5" y="1.5" width="3" height="5" rx=".5" transform="rotate(${grados} 12 12)"/>`)
      .join(''),
};

// Las 9 pestañas, en orden.
// Para agregar una pestaña: crear su archivo en js/pestanas/, sumarla aquí y dibujar su ícono arriba.
const PESTANAS = [
  { id: 'inicio', nombre: 'Inicio', modulo: inicio },
  { id: 'calendario', nombre: 'Calendario', modulo: calendario },
  { id: 'caja', nombre: 'Caja', modulo: caja },
  { id: 'cocina', nombre: 'Cocina', modulo: cocina },
  { id: 'inventario', nombre: 'Inventario', modulo: inventario },
  { id: 'menu', nombre: 'Menú', modulo: menu },
  { id: 'reportes', nombre: 'Reportes', modulo: reportes },
  { id: 'contabilidad', nombre: 'Contabilidad', modulo: contabilidad },
  { id: 'ajustes', nombre: 'Ajustes', modulo: ajustes },
];

// Pantallas sin botón en la barra: se llega a ellas desde otra pestaña (ej: href="#cierre").
const PANTALLAS_EXTRA = [
  { id: 'cierre', nombre: 'Cierre de evento', modulo: cierre },
];

// Qué pestañas van a la vista en la barra de abajo; las demás quedan en "Más".
// Se eligieron por lo seguido que se usan (Caja y Cocina, todo el evento).
const EN_LA_BARRA = ['inicio', 'calendario', 'caja', 'cocina'];

// Modo operación (trabajadores): solo estas pantallas. Cierre se abre desde Caja.
const PANTALLAS_OPERACION = ['caja', 'cocina', 'cierre'];

const ICONO_MAS = '<circle cx="5" cy="12" r="2.4"/><circle cx="12" cy="12" r="2.4"/><circle cx="19" cy="12" r="2.4"/>';

const titulo = document.getElementById('titulo-pantalla');
const contenido = document.getElementById('contenido');
const barra = document.getElementById('barra-pestanas');
const panelMas = document.getElementById('panel-mas');
const fondoMas = document.getElementById('fondo-mas');
const listaMas = document.getElementById('lista-mas');

function pantallaInicial() {
  return modoActual() === 'operacion' ? 'caja' : 'inicio';
}

// ---------- Barra de pestañas y panel "Más" ----------

function dibujoIcono(contenidoSvg) {
  return `<svg class="icono" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
    ${contenidoSvg}
  </svg>`;
}

function crearEnlace(pestana) {
  const enlace = document.createElement('a');
  enlace.href = `#${pestana.id}`;
  enlace.dataset.pestana = pestana.id;
  enlace.innerHTML = `${dibujoIcono(ICONOS[pestana.id])}<span>${pestana.nombre}</span>`;
  return enlace;
}

// Modo operación: solo Caja y Cocina, sin "Más".
function crearBarraOperacion() {
  for (const pestana of PESTANAS.filter((p) => PANTALLAS_OPERACION.includes(p.id))) {
    barra.appendChild(crearEnlace(pestana));
  }
}

// Modo dueño: 4 pestañas en la barra, el resto dentro del panel "Más".
function crearBarraDueno() {
  for (const pestana of PESTANAS) {
    const destino = EN_LA_BARRA.includes(pestana.id) ? barra : listaMas;
    destino.appendChild(crearEnlace(pestana));
  }
  const botonMas = document.createElement('button');
  botonMas.type = 'button';
  botonMas.id = 'boton-mas';
  botonMas.setAttribute('aria-expanded', 'false');
  botonMas.setAttribute('aria-controls', 'panel-mas');
  botonMas.innerHTML = `${dibujoIcono(ICONO_MAS)}<span>Más</span>`;
  botonMas.addEventListener('click', alternarPanelMas);
  barra.appendChild(botonMas);
}

// Dibuja la barra del modo actual (al partir y cada vez que cambia el modo).
function crearBarra() {
  const enOperacion = modoActual() === 'operacion';
  barra.innerHTML = '';
  listaMas.innerHTML = '';
  document.body.classList.toggle('modo-operacion', enOperacion);
  if (enOperacion) crearBarraOperacion();
  else crearBarraDueno();
}

function abrirPanelMas() {
  panelMas.hidden = false;
  fondoMas.hidden = false;
  document.getElementById('boton-mas').setAttribute('aria-expanded', 'true');
  listaMas.querySelector('a').focus();
}

function cerrarPanelMas() {
  panelMas.hidden = true;
  fondoMas.hidden = true;
  document.getElementById('boton-mas')?.setAttribute('aria-expanded', 'false');
}

function alternarPanelMas() {
  if (panelMas.hidden) abrirPanelMas();
  else cerrarPanelMas();
}

// Destaca la pestaña activa. Si está dentro de "Más", se destaca el botón "Más".
function marcarPestanaActiva(id) {
  for (const enlace of document.querySelectorAll('[data-pestana]')) {
    if (enlace.dataset.pestana === id) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  }
  const botonMas = document.getElementById('boton-mas');
  if (!botonMas) return;
  const estaEnMas = Boolean(listaMas.querySelector(`[data-pestana="${id}"]`));
  if (estaEnMas) botonMas.setAttribute('aria-current', 'page');
  else botonMas.removeAttribute('aria-current');
}

// ---------- Mostrar la pantalla ----------

// Busca una pantalla por su id. Si no existe, o el modo operación no la permite,
// devuelve la pantalla inicial del modo.
function buscarPantalla(id) {
  const todas = [...PESTANAS, ...PANTALLAS_EXTRA];
  const permitida = modoActual() === 'dueno' || PANTALLAS_OPERACION.includes(id);
  const pantalla = permitida ? todas.find((p) => p.id === id) : null;
  return pantalla ?? todas.find((p) => p.id === pantallaInicial());
}

const ESPERA_CARGANDO = 500;   // milisegundos antes de mostrar "Cargando…"
let turno = 0;   // cuántas pantallas se han abierto: sirve para saber si se cambió mientras una leía

// Dibuja la pantalla que indica la dirección (lo que va después del "#").
async function mostrarPantallaActual() {
  turno += 1;
  const miTurno = turno;
  cerrarPanelMas();
  const id = location.hash.slice(1) || pantallaInicial();
  const pantalla = buscarPantalla(id);
  // Si se muestra otra pantalla que la pedida (ej.: el modo operación no la permite), la dirección
  // queda con la que se ve de verdad.
  if (location.hash !== `#${pantalla.id}`) history.replaceState(history.state, '', `#${pantalla.id}`);

  titulo.textContent = pantalla.nombre;
  document.title = `${pantalla.nombre} · TetrisTruck`;
  contenido.innerHTML = '';
  marcarPestanaActiva(pantalla.id);
  contenido.scrollTop = 0; // vuelve arriba al cambiar de pestaña

  // Si una pestaña tiene un error, se avisa y el resto de la app sigue funcionando. Varias pestañas
  // leen datos antes de dibujar (son asíncronas): se espera a que terminen para saber si fallaron.
  const reloj = setTimeout(() => { if (miTurno === turno) avisarCargando(); }, ESPERA_CARGANDO);
  try {
    await pantalla.modulo.mostrar(contenido);
  } catch (error) {
    console.error(`Error al mostrar la pestaña "${pantalla.id}":`, error);
    if (miTurno === turno) contenido.innerHTML = tarjetaDeError(error);   // si no, ya se ve otra pestaña
  } finally {
    clearTimeout(reloj);
    if (miTurno === turno) contenido.querySelector('.cargando')?.remove();
  }
}

// Con mala señal, leer la cuenta puede tardar unos segundos: así la pantalla no se ve vacía.
function avisarCargando() {
  if (contenido.innerText.trim() !== '') return;
  contenido.insertAdjacentHTML('beforeend', '<p class="cargando" role="status">Cargando…</p>');
}

// Botón "Reintentar" de las tarjetas de error (aviso-error.js).
contenido.addEventListener('click', (clic) => {
  if (!clic.target.closest('[data-reintentar]')) return;
  volverAEsperar();   // vuelve a esperar a internet, aunque recién no haya respondido
  mostrarPantallaActual();
});

// ---------- Arranque ----------

prepararModo(() => {
  crearBarra();
  mostrarPantallaActual();
});
crearBarra();

fondoMas.addEventListener('click', cerrarPanelMas);
// Si se toca la pestaña en que ya se está, la dirección no cambia: el panel se cierra igual.
listaMas.addEventListener('click', (clic) => {
  if (clic.target.closest('a')) cerrarPanelMas();
});
document.addEventListener('keydown', (tecla) => {
  if (tecla.key === 'Escape') cerrarPanelMas();
});
window.addEventListener('hashchange', mostrarPantallaActual);
mostrarPantallaActual();

// Modo sin internet (sw.js, de Simon): guarda copias de los archivos para abrir la app sin señal.
registrarServiceWorker();
