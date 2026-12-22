// Cálculos de stock: descontar y devolver insumos según la receta, y la bodega.
// Responsable: Persona 1 (Simon).
//
// Hay dos lugares donde están los insumos:
// - El CAMIÓN (stock del evento): lo que se cargó para atender. Caja descuenta de aquí al vender.
//   Forma: { insumoId: { nombre, unidad, cantidad, ... } }. Lo recibe cada función como dato,
//   porque hoy vive en js/pestanas/evento-en-curso.js y después saldrá de "confirmar carga".
// - La BODEGA: lo que queda guardado entre eventos. Sube al comprar y al volver el sobrante.
//   Forma: { insumoId: cantidad }. Se guarda en el navegador mientras no haya Firebase.
//
// Las cantidades van siempre en la unidad del insumo (g, unid., lámina).
// La receta de un producto es producto.insumos = [{ insumoId, cantidad }] (lo que lleva 1 unidad).

import { bodega as bodegaInicial } from '../../datos-simulados/bodega.js';

// ---------- Camión: descontar y devolver por receta ----------

// Descuenta del camión los insumos de "cantidad" unidades del producto (al vender).
// Nunca deja un insumo bajo 0. Si un insumo de la receta no está en el camión, se salta.
export function descontarPorReceta(producto, cantidad, stock) {
  for (const insumo of producto.insumos) {
    const enStock = stock[insumo.insumoId];
    if (!enStock) continue;
    enStock.cantidad = Math.max(0, enStock.cantidad - insumo.cantidad * cantidad);
  }
}

// Lo contrario de descontarPorReceta: devuelve al camión los insumos de un pedido que no se
// entregó (ej.: el cliente de WhatsApp no vino).
export function devolverPorReceta(producto, cantidad, stock) {
  for (const insumo of producto.insumos) {
    const enStock = stock[insumo.insumoId];
    if (!enStock) continue;
    enStock.cantidad += insumo.cantidad * cantidad;
  }
}

// ---------- Bodega: leer y agregar ----------

// Misma clave que usaba la versión de prueba de Vicente (js/pestanas/bodega-prueba.js),
// para no perder lo que ya se compró en el Calendario.
const CLAVE_BODEGA = 'tetristruck-bodega-prueba';

// Devuelve la bodega guardada. Si no hay nada guardado (o el dato está dañado),
// parte de la bodega simulada de datos-simulados/bodega.js.
export async function leerBodega() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_BODEGA)) ?? { ...bodegaInicial };
  } catch {
    return { ...bodegaInicial };
  }
}

// Suma "cantidad" del insumo a la bodega (al marcar comprado o al volver el sobrante del cierre).
// Con una cantidad negativa la resta (al deshacer una compra), sin bajar de 0.
// Devuelve la bodega ya actualizada.
export async function agregarStock(insumoId, cantidad) {
  const bodega = await leerBodega();
  bodega[insumoId] = Math.max(0, (bodega[insumoId] ?? 0) + cantidad);
  localStorage.setItem(CLAVE_BODEGA, JSON.stringify(bodega));
  return bodega;
}
