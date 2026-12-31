// Un solo lugar para pedir los datos de la app: menú, negocio, bodega y eventos.
// Responsable: Vicente (Persona 2). Archivo compartido: lo usan los tres.
//
// Aquí solo se entregan las funciones; cada una vive en el archivo de su dueño. Si hay sesión, los datos
// están en la cuenta (Firestore); si no, en el navegador. Las pantallas no necesitan saberlo.
//
// Todas las que leen o guardan son asíncronas (se usan con await):
//   const eventos = await leerEventos();
//
// "escucharEvento" y "escucharEnCurso" avisan solas cuando cambia un evento en la cuenta (Cocina en vivo,
// ver docs/cocina-en-vivo.md).

export { leerMenu, guardarMenu } from './pestanas/menu-datos.js';
export { leerNegocio, guardarNegocio } from './pestanas/ajustes-datos.js';
export { leerBodega, agregarStock, agregarVarios } from './logica/stock.js';
export {
  leerEventos, leerEvento, guardarEvento, eliminarEvento, escucharEvento, escucharEnCurso,
} from './eventos-datos.js';
