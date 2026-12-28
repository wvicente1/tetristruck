// Qué parte de la bodega ya está comprometida con otros eventos, y si la carga de un evento sigue
// sirviendo. Solo cálculos, sin pantalla.
// Responsable: Vicente (Persona 2). Lo usan el Calendario e Inicio.
//
// Ejemplo: el sábado y el domingo necesitan 5 kg de papas cada uno y en bodega hay 5 kg. Esos 5 kg
// son para uno solo: el otro tiene que comprar.

import { duracionEnHoras, fechaDeTermino } from './eventos.js';

const clave = (evento) => `${evento.fecha} ${evento.horaInicio}`;

// ¿Este evento va a sacar cosas de la bodega? Sí, si ya eligió su carga y todavía no la subió al
// camión (al confirmarla, Inventario ya la descuenta) y el evento no pasó.
function vaAUsarLaBodega(evento, hoy) {
  return Boolean(evento.carga) && !evento.cargaConfirmadaEn && evento.estado !== 'cerrado' && fechaDeTermino(evento) >= hoy;
}

// Lo que todavía falta comprar de un insumo en un evento.
function porComprar(evento, insumoId) {
  return (evento.compras ?? []).filter((c) => c.insumoId === insumoId && !c.comprado)
    .reduce((suma, c) => suma + c.cantidad, 0);
}

// Lo que estos eventos van a sacar de la bodega: { insumoId: cantidad }.
// Lo que un evento aún tiene por comprar no cuenta: eso lo va a traer él mismo.
export function reservado(eventos, hoy) {
  const total = {};
  for (const evento of eventos.filter((e) => vaAUsarLaBodega(e, hoy))) {
    for (const { insumoId, cantidad } of evento.carga.elegida) {
      const deLaBodega = Math.max(0, cantidad - porComprar(evento, insumoId));
      if (deLaBodega > 0) total[insumoId] = (total[insumoId] ?? 0) + deLaBodega;
    }
  }
  return total;
}

// La bodega sin lo reservado: { insumoId: cantidad }, nunca bajo 0.
export function disponible(bodega, reservas) {
  return Object.fromEntries(Object.entries(bodega).map(([insumoId, cantidad]) => (
    [insumoId, Math.max(0, cantidad - (reservas[insumoId] ?? 0))]
  )));
}

// Los demás eventos (sin este). Al calcular qué comprar, se respeta lo de todos ellos.
export function otrosEventos(evento, eventos) {
  return eventos.filter((otro) => otro.id !== evento.id);
}

// ---------- ¿La carga elegida sigue sirviendo? ----------

// ¿Cambiaron los productos del evento después de elegir la carga? "idsDelMenu" son los productos que
// existen: uno borrado del Menú no está en la carga, y eso no es un cambio del evento.
function cambiaronLosProductos(evento, idsDelMenu) {
  const enElEvento = new Set(evento.productos.map((p) => p.productoId));
  const enLaCarga = new Set(evento.carga.productos.map((p) => p.productoId));
  const faltan = [...enElEvento].some((id) => idsDelMenu.has(id) && !enLaCarga.has(id));
  const sobran = evento.carga.productos.some((p) => p.elegido > 0 && !enElEvento.has(p.productoId));
  return faltan || sobran;
}

// Por qué hay que volver a revisar la carga de un evento:
// - 'cambio':     se agregaron o quitaron productos después de elegirla.
// - 'no-alcanza': la bodega ya no alcanza, contando lo que falta comprar y lo de eventos ANTERIORES.
//                 (Solo los anteriores: si dos eventos se disputan lo mismo, avisa el que viene después.)
// - '':           está bien, no tiene carga o ya subió al camión.
export function porQueRevisarCarga(evento, { eventos, bodega, idsDelMenu, hoy }) {
  if (!vaAUsarLaBodega(evento, hoy)) return '';
  if (cambiaronLosProductos(evento, idsDelMenu)) return 'cambio';
  if (!evento.compras) return '';   // todavía no se arma su lista de compras
  const anteriores = otrosEventos(evento, eventos).filter((otro) => clave(otro) < clave(evento));
  const queda = disponible(bodega, reservado(anteriores, hoy));
  const falta = evento.carga.elegida.some(({ insumoId, cantidad }) => (
    cantidad > (queda[insumoId] ?? 0) + porComprar(evento, insumoId)
  ));
  return falta ? 'no-alcanza' : '';
}

// ¿Este cambio del evento puede cambiar cuánto conviene llevar? (Los productos se revisan arriba.)
export function cambiaLaSugerencia(antes, despues) {
  return antes.tipo !== despues.tipo || antes.fecha !== despues.fecha || antes.asistencia !== despues.asistencia
    || antes.horaInicio !== despues.horaInicio || duracionEnHoras(antes) !== duracionEnHoras(despues);
}
