// Leer y guardar el Menú (productos con su receta, e insumos).
// Responsable: Persona 1 (Simon).
//
// El menú es { productos, insumos }. Con sesión iniciada se guarda en la cuenta del dueño (Firestore);
// sin sesión, en el navegador (localStorage). Lo decide crearAlmacen, en js/firebase.js.
// Si no hay nada guardado, se parte del menú de ejemplo (datos-simulados/catalogo.js).

import { productos as productosDeEjemplo, insumos as insumosDeEjemplo } from '../../datos-simulados/catalogo.js';
import { completarProductos } from '../logica/menu.js';
import { RUTAS } from '../logica/cuenta.js';
import { crearAlmacen } from '../firebase.js';

export const almacenMenu = crearAlmacen({
  ruta: RUTAS.menu,
  clave: 'tetristruck-menu',
  validar: (guardado) => (Array.isArray(guardado?.productos) && Array.isArray(guardado?.insumos) ? guardado : null),
  porDefecto: menuDeEjemplo,
  soloCampos: ['productos', 'insumos'],
});

// Copia del catálogo de ejemplo. Es una copia para no cambiar nunca los objetos de catalogo.js,
// que también usan Calendario y Reportes.
export function menuDeEjemplo() {
  return {
    productos: completarProductos(structuredClone(productosDeEjemplo)),
    insumos: structuredClone(insumosDeEjemplo),
  };
}

export async function leerMenu() {
  return almacenMenu.leer();
}

export async function guardarMenu(menu) {
  await almacenMenu.guardar(menu);
}
