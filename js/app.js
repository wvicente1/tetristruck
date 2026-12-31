// Arranque de la app y navegación entre pestañas.
// Archivo compartido: lo cambia Vicente (Persona 2).
//
// Cómo funciona:
// - La pestaña actual se guarda en la dirección después del "#" (ej: index.html#caja).
//   Así funcionan el botón "atrás" del celular y el recargar la página.
// - Cada pestaña es un archivo en js/pestanas/ que exporta una función
//   mostrar(contenedor), que dibuja su contenido dentro de <main id="contenido">.
// - Los apartados se juntan en 5 grupos (GRUPOS). En celular y tablet, la barra de abajo muestra los
//   grupos, y arriba del contenido se cambia entre los apartados del grupo (ej.: Caja y Cocina).
//   En computador, el menú del costado muestra todos los apartados.
//   En modo operación se ven solo Caja y Cocina. El modo se cambia con el botón del encabezado (modo.js).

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
import { icono, CAMION } from './iconos.js';
import { abrirAyuda, prepararAyuda } from './ayuda.js';

// Los apartados. Para agregar uno: crear su archivo en js/pestanas/, sumarlo aquí y en su grupo, y poner
// su ayuda en ayuda.js. "ancho": usa todo el ancho del computador; los demás quedan en una columna.
const PESTANAS = [
  { id: 'inicio', nombre: 'Inicio', icono: 'casa', modulo: inicio, ancho: true },
  { id: 'calendario', nombre: 'Eventos', icono: 'calendario', modulo: calendario, ancho: true },
  { id: 'caja', nombre: 'Caja', icono: 'tienda', modulo: caja, ancho: true },
  { id: 'cocina', nombre: 'Cocina', icono: 'cocina', modulo: cocina, ancho: true },
  { id: 'menu', nombre: 'Menú', icono: 'menu', modulo: menu, ancho: true },
  { id: 'inventario', nombre: 'Inventario', icono: 'inventario', modulo: inventario, ancho: true },
  { id: 'contabilidad', nombre: 'Contabilidad', icono: 'dinero', modulo: contabilidad, ancho: true },
  { id: 'reportes', nombre: 'Reportes', icono: 'reportes', modulo: reportes, ancho: true },
  { id: 'ajustes', nombre: 'Ajustes', icono: 'ajustes', modulo: ajustes, ancho: true },
];

// Pantallas sin botón propio: se llega a ellas desde otra (ej: href="#cierre"). "desde": a cuál pertenecen.
const PANTALLAS_EXTRA = [
  { id: 'cierre', nombre: 'Cierre', modulo: cierre, desde: 'caja', ancho: true },
];

// Los grupos de la barra de abajo. Al tocar uno se abre su primer apartado. Ajustes no está en ninguno:
// se abre con el engranaje del encabezado.
const GRUPOS = [
  { nombre: 'Inicio', icono: 'casa', pestanas: ['inicio'] },
  { nombre: 'Eventos', icono: 'calendario', pestanas: ['calendario'] },
  { nombre: 'Vender', icono: 'tienda', pestanas: ['caja', 'cocina'], destacado: true },
  { nombre: 'Productos', icono: 'menu', pestanas: ['menu', 'inventario'] },
  { nombre: 'Dinero', icono: 'dinero', pestanas: ['contabilidad', 'reportes'] },
];

// Modo operación (trabajadores): solo estas pantallas. Cierre se abre desde Caja.
const PANTALLAS_OPERACION = ['caja', 'cocina', 'cierre'];

const titulo = document.getElementById('titulo-pantalla');
const contenido = document.getElementById('contenido');
const barra = document.getElementById('barra-pestanas');
const menuLado = document.getElementById('menu-lado');
const cambioGrupo = document.getElementById('cambio-grupo');
let pantallaALaVista = null;

function pantallaInicial() {
  return modoActual() === 'operacion' ? 'caja' : 'inicio';
}

// ---------- Navegación ----------

const pestana = (id) => PESTANAS.find((p) => p.id === id);

function enlace({ id, nombre, icono: dibujo }, { activo = false, clase = '' } = {}) {
  return `<a href="#${id}" class="${clase}" ${activo ? 'aria-current="page"' : ''}>${icono(dibujo)}<span>${nombre}</span></a>`;
}

// Dibuja los menús según el modo y el apartado que se está viendo.
function dibujarNavegacion() {
  const enOperacion = modoActual() === 'operacion';
  const actual = pantallaALaVista?.desde ?? pantallaALaVista?.id;
  document.body.classList.toggle('modo-operacion', enOperacion);
  dibujarBarra(enOperacion, actual);
  dibujarMenuLado(enOperacion, actual);
  dibujarCambio(enOperacion, actual);
  document.getElementById('enlace-ajustes').hidden = enOperacion;
}

function dibujarBarra(enOperacion, actual) {
  if (enOperacion) {
    barra.innerHTML = ['caja', 'cocina'].map((id) => enlace(pestana(id), { activo: id === actual })).join('');
    return;
  }
  barra.innerHTML = GRUPOS.map(({ nombre, icono: dibujo, pestanas, destacado }) => enlace(
    { id: pestanas[0], nombre, icono: dibujo },
    { activo: pestanas.includes(actual), clase: destacado ? 'destacado' : '' },
  )).join('');
}

function dibujarMenuLado(enOperacion, actual) {
  const enlaces = (ids) => ids.map((id) => enlace(pestana(id), { activo: id === actual })).join('');
  const deCadaGrupo = GRUPOS.map(({ nombre, pestanas }) => (
    pestanas.length > 1 ? `<p>${nombre}</p>${enlaces(pestanas)}` : enlaces(pestanas))).join('');
  menuLado.innerHTML = `
    <div class="logo">${CAMION}TetrisTruck</div>
    ${enOperacion ? enlaces(['caja', 'cocina']) : `${deCadaGrupo}<div class="al-final">${enlaces(['ajustes'])}</div>`}`;
}

// Solo si el grupo tiene más de un apartado. En modo operación ya están los dos en la barra.
function dibujarCambio(enOperacion, actual) {
  const { pestanas = [] } = GRUPOS.find((grupo) => grupo.pestanas.includes(actual)) ?? {};
  const seCambia = pestanas.length > 1 && !enOperacion;
  cambioGrupo.hidden = !seCambia;
  cambioGrupo.innerHTML = seCambia
    ? pestanas.map((id) => `<a href="#${id}" ${id === actual ? 'aria-current="page"' : ''}>${pestana(id).nombre}</a>`).join('') : '';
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
  const id = location.hash.slice(1) || pantallaInicial();
  const pantalla = buscarPantalla(id);
  // Si se muestra otra pantalla que la pedida (ej.: el modo operación no la permite), la dirección
  // queda con la que se ve de verdad.
  if (location.hash !== `#${pantalla.id}`) history.replaceState(history.state, '', `#${pantalla.id}`);

  pantallaALaVista = pantalla;
  dibujarNavegacion();
  document.getElementById('dialogo-ayuda').close();
  titulo.textContent = pantalla.nombre;
  document.title = `${pantalla.nombre} · TetrisTruck`;
  contenido.innerHTML = '';
  contenido.classList.toggle('ancho', Boolean(pantalla.ancho));
  contenido.scrollTop = 0; // vuelve arriba al cambiar de apartado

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

// Enlaces que abren Inventario en una parte, ej.: <a href="#inventario" data-inventario="carga" data-id="…">.
contenido.addEventListener('click', (clic) => {
  const enlace = clic.target.closest('a[data-inventario]');
  if (enlace) inventario.pedirVista(enlace.dataset.inventario, enlace.dataset.id);
});

// Botón "Reintentar" de las tarjetas de error (aviso-error.js).
contenido.addEventListener('click', (clic) => {
  if (!clic.target.closest('[data-reintentar]')) return;
  volverAEsperar();   // vuelve a esperar a internet, aunque recién no haya respondido
  mostrarPantallaActual();
});

// ---------- Arranque ----------

prepararModo(mostrarPantallaActual);   // al cambiar de modo se dibuja todo de nuevo
prepararAyuda();
document.getElementById('enlace-ajustes').innerHTML = icono('ajustes');
const botonAyuda = document.getElementById('boton-ayuda');
botonAyuda.innerHTML = icono('ayuda');
botonAyuda.addEventListener('click', () => abrirAyuda(pantallaALaVista.id, pantallaALaVista.nombre));
// Tocar el apartado en que ya se está vuelve a su inicio (ej.: de un evento a la lista). La dirección no
// cambia, así que "hashchange" no avisa.
for (const menuDeApartados of [barra, menuLado, cambioGrupo]) {
  menuDeApartados.addEventListener('click', (clic) => {
    if (clic.target.closest('a')?.hash === location.hash) mostrarPantallaActual();
  });
}
window.addEventListener('hashchange', mostrarPantallaActual);
mostrarPantallaActual();

// Modo sin internet (sw.js, de Simon): guarda copias de los archivos para abrir la app sin señal.
registrarServiceWorker();
