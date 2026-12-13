// Arranque de la app y navegación entre pestañas.
// Dueño: Persona 1.
//
// Cómo funciona:
// - La pestaña actual se guarda en la dirección después del "#" (ej: index.html#caja).
//   Así funcionan el botón "atrás" del celular y el recargar la página.
// - Cada pestaña es un archivo en js/pestanas/ que exporta una función
//   mostrar(contenedor), que dibuja su contenido dentro de <main id="contenido">.

import * as inicio from './pestanas/inicio.js';
import * as calendario from './pestanas/calendario.js';
import * as caja from './pestanas/caja.js';
import * as cocina from './pestanas/cocina.js';
import * as inventario from './pestanas/inventario.js';
import * as menu from './pestanas/menu.js';
import * as reportes from './pestanas/reportes.js';
import * as ajustes from './pestanas/ajustes.js';
import * as cierre from './pestanas/cierre.js';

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
  ajustes: '<path d="M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/>'
    + [0, 45, 90, 135, 180, 225, 270, 315]
      .map((grados) => `<rect x="10.5" y="1.5" width="3" height="5" rx=".5" transform="rotate(${grados} 12 12)"/>`)
      .join(''),
};

// Las 8 pestañas de la barra lateral, en orden.
// Para agregar una pestaña: crear su archivo en js/pestanas/, sumarla aquí y dibujar su ícono arriba.
const PESTANAS = [
  { id: 'inicio', nombre: 'Inicio', modulo: inicio },
  { id: 'calendario', nombre: 'Calendario', modulo: calendario },
  { id: 'caja', nombre: 'Caja', modulo: caja },
  { id: 'cocina', nombre: 'Cocina', modulo: cocina },
  { id: 'inventario', nombre: 'Inventario', modulo: inventario },
  { id: 'menu', nombre: 'Menú', modulo: menu },
  { id: 'reportes', nombre: 'Reportes', modulo: reportes },
  { id: 'ajustes', nombre: 'Ajustes', modulo: ajustes },
];

// Pantallas sin botón en la barra: se llega a ellas desde otra pestaña (ej: href="#cierre").
const PANTALLAS_EXTRA = [
  { id: 'cierre', nombre: 'Cierre de evento', modulo: cierre },
];

const PANTALLA_INICIAL = 'inicio';

const titulo = document.getElementById('titulo-pantalla');
const contenido = document.getElementById('contenido');
const barra = document.getElementById('barra-pestanas');

// Crea un botón (enlace) por cada pestaña en la barra lateral.
function crearBarraPestanas() {
  for (const pestana of PESTANAS) {
    const enlace = document.createElement('a');
    enlace.href = `#${pestana.id}`;
    enlace.dataset.pestana = pestana.id;
    enlace.innerHTML = `
      <svg class="icono" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
        ${ICONOS[pestana.id]}
      </svg>
      <span>${pestana.nombre}</span>`;
    barra.appendChild(enlace);
  }
}

// Busca una pantalla por su id; si no existe, devuelve la de inicio.
function buscarPantalla(id) {
  const todas = [...PESTANAS, ...PANTALLAS_EXTRA];
  return todas.find((p) => p.id === id) ?? todas.find((p) => p.id === PANTALLA_INICIAL);
}

// Destaca en la barra la pestaña activa (y la hace visible si la barra está deslizada).
function marcarPestanaActiva(id) {
  for (const enlace of barra.querySelectorAll('a')) {
    if (enlace.dataset.pestana === id) {
      enlace.setAttribute('aria-current', 'page');
      enlace.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else {
      enlace.removeAttribute('aria-current');
    }
  }
}

// Dibuja la pantalla que indica la dirección (lo que va después del "#").
function mostrarPantallaActual() {
  const id = location.hash.slice(1) || PANTALLA_INICIAL;
  const pantalla = buscarPantalla(id);

  titulo.textContent = pantalla.nombre;
  document.title = `${pantalla.nombre} · TetrisTruck`;
  contenido.innerHTML = '';

  // Si una pestaña tiene un error, se avisa y el resto de la app sigue funcionando.
  try {
    pantalla.modulo.mostrar(contenido);
  } catch (error) {
    console.error(`Error al mostrar la pestaña "${pantalla.id}":`, error);
    contenido.innerHTML = `
      <section class="tarjeta error-pantalla">
        <h2>Esta pantalla tuvo un problema</h2>
        <p>Revisa la consola del navegador (F12) para ver el detalle.</p>
      </section>`;
  }

  marcarPestanaActiva(pantalla.id);
  contenido.scrollTop = 0; // vuelve arriba al cambiar de pestaña
}

crearBarraPestanas();
window.addEventListener('hashchange', mostrarPantallaActual);
mostrarPantallaActual();
