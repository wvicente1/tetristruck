// Leer y guardar el Menú (productos con su receta, e insumos).
// Responsable: Persona 1 (Simon).
//
// Mientras no haya Firebase, el menú se guarda en el navegador (localStorage) como
// { productos, insumos }. Cuando llegue Firebase, solo se cambia este archivo.
// Si no hay nada guardado, se parte del menú de ejemplo (datos-simulados/catalogo.js).

import { productos as productosDeEjemplo, insumos as insumosDeEjemplo } from '../../datos-simulados/catalogo.js';
import { completarProductos } from '../logica/menu.js';

const CLAVE_MENU = 'tetristruck-menu';

// Copia del catálogo de ejemplo. Es una copia para no cambiar nunca los objetos de catalogo.js,
// que también usan Calendario y Reportes.
export function menuDeEjemplo() {
  return {
    productos: completarProductos(structuredClone(productosDeEjemplo)),
    insumos: structuredClone(insumosDeEjemplo),
  };
}

export async function leerMenu() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_MENU));
    if (Array.isArray(guardado?.productos) && Array.isArray(guardado?.insumos)) return guardado;
  } catch {
    // dato dañado: se usa el menú de ejemplo
  }
  return menuDeEjemplo();
}

export async function guardarMenu(menu) {
  localStorage.setItem(CLAVE_MENU, JSON.stringify({ productos: menu.productos, insumos: menu.insumos }));
}
