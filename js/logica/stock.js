// Cálculos de stock: descontar y devolver insumos según la receta, y la bodega.
// Responsable: Persona 1 (Simon).
//
// Hay dos lugares donde están los insumos:
// - El CAMIÓN (stock del evento): lo que se cargó para atender. Caja descuenta de aquí al vender.
//   Forma: { insumoId: { nombre, unidad, cantidad, ... } }. Lo recibe cada función como dato,
//   porque hoy vive en js/pestanas/evento-en-curso.js y después saldrá de "confirmar carga".
// - La BODEGA: lo que queda guardado entre eventos. Sube al comprar y al volver el sobrante.
//   Forma: { insumoId: cantidad }. Con sesión iniciada se guarda en la cuenta del dueño (Firestore);
//   sin sesión, en el navegador. Lo decide crearAlmacen, en js/firebase.js.
//
// Las cantidades van siempre en la unidad del insumo (g, unid., lámina).
// La receta de un producto es producto.insumos = [{ insumoId, cantidad }] (lo que lleva 1 unidad).

import { bodega as bodegaInicial } from '../../datos-simulados/bodega.js';
import { RUTAS, rutaDeEvento, sumarABodega } from './cuenta.js';
import { crearAlmacen, sesion, conAviso, olvidarError, leerClave } from '../firebase.js';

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

export const almacenBodega = crearAlmacen({
  ruta: RUTAS.bodega,
  // Misma clave que usaba la versión de prueba de Vicente (js/pestanas/bodega-prueba.js),
  // para no perder lo que ya se compró en el Calendario.
  clave: 'tetristruck-bodega-prueba',
  validar: (guardado) => (guardado !== null && typeof guardado === 'object' && !Array.isArray(guardado) ? guardado : null),
  porDefecto: () => ({ ...bodegaInicial }),
  paraNavegador: sinNegativos,   // en la cuenta lo hace combinarBodega, después de sumar la diferencia
});

// Devuelve la bodega guardada. Si no hay nada guardado (o el dato está dañado),
// parte de la bodega simulada de datos-simulados/bodega.js.
export async function leerBodega() {
  return almacenBodega.leer();
}

// Suma "cantidad" del insumo a la bodega (al marcar comprado o al volver el sobrante del cierre).
// Con una cantidad negativa la resta (al deshacer una compra), sin bajar de 0.
// Devuelve la bodega ya actualizada.
// En la cuenta se suma la diferencia a lo que haya en ese momento: por eso, si dos dispositivos
// descuentan a la vez, cuentan los dos.
export async function agregarStock(insumoId, cantidad) {
  const bodega = await almacenBodega.leer({ conocido: true });
  return almacenBodega.guardar({ ...bodega, [insumoId]: (bodega[insumoId] ?? 0) + cantidad }, bodega);
}

// Lo mismo que agregarStock con varios insumos de una vez: lista = [{ insumoId, cantidad }]. Se guarda una
// sola vez: entra todo o no entra nada, y con mala señal no hay que esperar por cada insumo.
export async function agregarVarios(lista) {
  const bodega = await almacenBodega.leer({ conocido: true });
  return almacenBodega.guardar(sumarABodega(bodega, lista), bodega);
}

// ---------- Devolver el sobrante de un evento ----------

// Vuelve a la bodega lo que sobró al cerrar: lista = [{ insumoId, cantidad }].
// Se aplica UNA sola vez por evento, aunque se llame de nuevo, se recargue la página o lo cierren dos
// celulares (también sin señal). Si los conteos son distintos, vale el del cierre que quedó guardado.
// La marca de "ya devuelto" va donde vive el evento: en su documento de la cuenta (sobranteDevuelto; ver
// crearSincronizador en cuenta.js) o, si el evento está solo en este navegador, en este navegador.
export async function devolverSobrante(eventoId, lista) {
  if (!eventoId) throw new Error('Falta el id del evento');
  olvidarError();
  const cuenta = await conAviso(() => sesion({ rapida: true }));
  const ruta = rutaDeEvento(eventoId);
  const soloAqui = !cuenta || (!cuenta.leerConocido(ruta) && estaEnElNavegador(eventoId));
  if (soloAqui) await devolverEnEsteNavegador(eventoId, lista);
  else await conAviso(async () => cuenta.devolver(ruta, lista, bodegaInicial));
}

const CLAVE_DEVUELTOS = 'tetristruck-sobrantes-devueltos';   // [eventoId]
const CLAVE_EVENTOS = 'tetristruck-eventos';

const leerIds = () => leerClave(CLAVE_DEVUELTOS) ?? [];
const guardarIds = (ids) => localStorage.setItem(CLAVE_DEVUELTOS, JSON.stringify(ids));
const estaEnElNavegador = (id) => (leerClave(CLAVE_EVENTOS) ?? []).some((evento) => evento.id === id);

export function sobranteDevueltoAqui(eventoId) {
  return leerIds().includes(eventoId);
}

async function devolverEnEsteNavegador(eventoId, lista) {
  const bodega = await almacenBodega.leer({ conocido: true });
  if (sobranteDevueltoAqui(eventoId)) return;
  guardarIds([...leerIds(), eventoId]);
  try {
    await almacenBodega.guardar(sumarABodega(bodega, lista), bodega);
  } catch (error) {
    guardarIds(leerIds().filter((id) => id !== eventoId));   // no se sumó: se puede intentar de nuevo
    throw error;
  }
}

function sinNegativos(bodega) {
  return Object.fromEntries(Object.entries(bodega).map(([id, cantidad]) => [id, Math.max(0, cantidad)]));
}
