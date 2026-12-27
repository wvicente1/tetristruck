// Leer y guardar los datos de la contabilidad: gastos, compras, ventas anotadas a mano y estados.
// Responsable: Persona 1 (Simon).
//
// Con sesión iniciada se guardan en la cuenta del dueño (Firestore, en "privado"); sin sesión, en el
// navegador (localStorage). Lo decide crearAlmacen, en js/firebase.js. La forma es:
//   { gastos, compras, ventas, estados, mostrarEjemplo }
// - estados: { eventoId: 'abierto' | 'cerrado' } (el estado de cada evento en la contabilidad)
// - mostrarEjemplo: si se muestran los 15 eventos simulados (parte apagado)
// Los campos de cada lista están en js/logica/contabilidad.js.
//
// OJO: sin sesión estos datos viven solo en este navegador. Por eso existe "Descargar respaldo".

import { RUTAS } from '../logica/cuenta.js';
import { crearAlmacen } from '../firebase.js';

export function contabilidadVacia() {
  return { gastos: [], compras: [], ventas: [], estados: {}, mostrarEjemplo: false };
}

function esObjeto(valor) {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

// Lo guardado con todos sus campos, o null si falta o está dañado.
function validar(guardado) {
  const conListas = [guardado?.gastos, guardado?.compras, guardado?.ventas].every(Array.isArray);
  if (!conListas) return null;
  return {
    gastos: guardado.gastos,
    compras: guardado.compras,
    ventas: guardado.ventas,
    estados: esObjeto(guardado.estados) ? guardado.estados : {},
    mostrarEjemplo: guardado.mostrarEjemplo === true,
  };
}

export const almacenContabilidad = crearAlmacen({
  ruta: RUTAS.contabilidad,
  clave: 'tetristruck-contabilidad',
  validar,
  porDefecto: contabilidadVacia,
  soloCampos: ['gastos', 'compras', 'ventas', 'estados', 'mostrarEjemplo'],
});

export async function leerContabilidad() {
  return almacenContabilidad.leer();
}

export async function guardarContabilidad(datos) {
  await almacenContabilidad.guardar(datos);
}

// Id nuevo y único, p. ej. "gasto-lq3x9k2a-4f7h".
export function crearId(prefijo) {
  return `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// Texto del archivo de respaldo (JSON legible). El archivo descargado nunca va al repositorio.
export function textoRespaldo(datos, ahora = new Date()) {
  return JSON.stringify({ app: 'TetrisTruck', tipo: 'respaldo-contabilidad', fecha: ahora.toISOString(), datos }, null, 2);
}
