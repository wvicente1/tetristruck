// Versión de PRUEBA del stock en bodega y de agregarStock.
// Responsable: Vicente (Persona 2).
//
// PROVISORIO: el stock en bodega es de Inventario y agregarStock(insumo, cantidad) va en
// js/logica/stock.js; los dos son de Simon. Mientras no existan, el Calendario usa esta versión,
// con el mismo nombre, para que cambiarla después sea fácil. Cuando Simon los programe, se borra
// este archivo y se importa lo de Simon.
//
// Parte de los números de datos-simulados/bodega.js y guarda los cambios en el navegador
// (localStorage), para que lo comprado no se pierda al recargar la página.
// La bodega es { insumoId: cantidad }, en la unidad del insumo (g, unid., lámina).

import { bodega as bodegaInicial } from '../../datos-simulados/bodega.js';

const CLAVE_BODEGA = 'tetristruck-bodega-prueba';

export async function leerBodega() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_BODEGA)) ?? { ...bodegaInicial };
  } catch {
    return { ...bodegaInicial };  // dato dañado: se parte de la bodega simulada
  }
}

// Suma "cantidad" del insumo a la bodega (al marcar comprado).
// Con una cantidad negativa la resta (al deshacer una compra), sin bajar de 0.
export async function agregarStock(insumoId, cantidad) {
  const bodega = await leerBodega();
  bodega[insumoId] = Math.max(0, (bodega[insumoId] ?? 0) + cantidad);
  localStorage.setItem(CLAVE_BODEGA, JSON.stringify(bodega));
  return bodega;
}
