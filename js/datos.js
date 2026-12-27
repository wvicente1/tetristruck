// Funciones para leer y guardar cada colección de Firestore
// (negocio, productos y recetas, insumos, eventos, pedidos y ventas, compras, cierres).
// Responsable: Vicente (Persona 2). Archivo compartido: lo usan los tres.
//
// PROVISORIO: mientras no exista Firebase (js/firebase.js, Simon), se guarda en el navegador
// (localStorage). Así los datos no se pierden al recargar la página. Cuando llegue Firebase,
// cambia solo el interior de estas funciones: las pantallas que las usan no se tocan.
//
// Todas las funciones son asíncronas (se usan con await), igual que serán con Firebase:
//   const eventos = await leerEventos();
//
// - EVENTOS: se guardan aquí (los crea el Calendario; Caja les agrega sus ventas y su cierre).
// - MENÚ (productos e insumos), NEGOCIO (tipos de evento) y BODEGA: las funciones son de Simon y
//   aquí solo se entregan, para que las pantallas las pidan todas en un mismo lugar.

export { leerMenu, guardarMenu } from './pestanas/menu-datos.js';
export { leerNegocio, guardarNegocio } from './pestanas/ajustes-datos.js';
export { leerBodega, agregarStock } from './logica/stock.js';

const CLAVE_EVENTOS = 'tetristruck-eventos';

// ---------- Ayudantes (guardan listas en el navegador) ----------

function leerLista(clave) {
  try {
    return JSON.parse(localStorage.getItem(clave)) ?? [];
  } catch {
    return [];  // navegador sin espacio para guardar o dato dañado: se parte vacío
  }
}

function guardarLista(clave, lista) {
  localStorage.setItem(clave, JSON.stringify(lista));
}

// Id nuevo y único, p. ej. "evento-lq3x9k2a-4f7h".
function crearId(prefijo) {
  return `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- Eventos ----------

// Todos los eventos guardados, del más antiguo al más nuevo por fecha y hora de inicio.
export async function leerEventos() {
  const porFecha = (a, b) => `${a.fecha} ${a.horaInicio}`.localeCompare(`${b.fecha} ${b.horaInicio}`);
  return leerLista(CLAVE_EVENTOS).sort(porFecha);
}

// Un evento por su id, o null si no existe.
export async function leerEvento(id) {
  return leerLista(CLAVE_EVENTOS).find((evento) => evento.id === id) ?? null;
}

// Guarda un evento. Si no tiene id, es nuevo y se le crea uno; si ya existe, se reemplaza.
// Devuelve el evento guardado (con su id).
export async function guardarEvento(evento) {
  const eventos = leerLista(CLAVE_EVENTOS);
  const guardado = { ...evento, id: evento.id ?? crearId('evento') };
  const posicion = eventos.findIndex((otro) => otro.id === guardado.id);
  if (posicion >= 0) eventos[posicion] = guardado;
  else eventos.push(guardado);
  guardarLista(CLAVE_EVENTOS, eventos);
  return guardado;
}

// Borra un evento por su id. No hace nada si no existe.
export async function eliminarEvento(id) {
  const eventos = leerLista(CLAVE_EVENTOS).filter((evento) => evento.id !== id);
  guardarLista(CLAVE_EVENTOS, eventos);
}
