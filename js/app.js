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

// Las 8 pestañas de la barra de abajo, en orden.
// Para agregar una pestaña: crear su archivo en js/pestanas/ y sumarla aquí.
const PESTANAS = [
  { id: 'inicio', nombre: 'Inicio', icono: '🏠', modulo: inicio },
  { id: 'calendario', nombre: 'Calendario', icono: '📅', modulo: calendario },
  { id: 'caja', nombre: 'Caja', icono: '💵', modulo: caja },
  { id: 'cocina', nombre: 'Cocina', icono: '🍳', modulo: cocina },
  { id: 'inventario', nombre: 'Inventario', icono: '📦', modulo: inventario },
  { id: 'menu', nombre: 'Menú', icono: '🌭', modulo: menu },
  { id: 'reportes', nombre: 'Reportes', icono: '📊', modulo: reportes },
  { id: 'ajustes', nombre: 'Ajustes', icono: '⚙️', modulo: ajustes },
];

// Pantallas sin botón en la barra: se llega a ellas desde otra pestaña (ej: href="#cierre").
const PANTALLAS_EXTRA = [
  { id: 'cierre', nombre: 'Cierre de evento', modulo: cierre },
];

const PANTALLA_INICIAL = 'inicio';

const titulo = document.getElementById('titulo-pantalla');
const contenido = document.getElementById('contenido');
const barra = document.getElementById('barra-pestanas');

// Crea un botón (enlace) por cada pestaña en la barra de abajo.
function crearBarraPestanas() {
  for (const pestana of PESTANAS) {
    const enlace = document.createElement('a');
    enlace.href = `#${pestana.id}`;
    enlace.dataset.pestana = pestana.id;
    enlace.innerHTML = `
      <span class="icono" aria-hidden="true">${pestana.icono}</span>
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
  window.scrollTo(0, 0);
}

crearBarraPestanas();
window.addEventListener('hashchange', mostrarPantallaActual);
mostrarPantallaActual();
