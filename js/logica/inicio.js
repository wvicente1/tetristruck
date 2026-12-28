// Cálculos de Inicio: cuánto falta para el próximo evento y qué tan preparado está.
// Responsable: Vicente (Persona 2). Solo cálculos, sin pantalla (la pantalla está en
// js/pestanas/inicio.js).

import { resumenCompras } from './compras.js';

// Días entre hoy y la fecha del evento ("2027-01-09"). 0 = hoy, 1 = mañana, -1 = ayer.
export function diasHasta(fecha, hoy) {
  // Se cuentan en UTC para que el cambio de horario de verano no mueva un día.
  const enDias = (texto) => Date.parse(`${texto}T00:00:00Z`) / 86400000;
  return Math.round(enDias(fecha) - enDias(hoy));
}

// 0 → "Hoy", 1 → "Mañana", 5 → "En 5 días". Negativo: empezó ayer y termina hoy (después de medianoche).
export function textoCuandoFalta(dias) {
  if (dias < 0) return 'Empezó ayer';
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  return `En ${dias} días`;
}

// Qué tan preparado está un evento planificado:
// { carga: true/false, compras: { total, comprados, estimadoPendiente } o null, listo: true/false,
//   cargado: true/false }
// "listo" = carga elegida y todo comprado (lo que sigue es cargar el camión, en Inventario).
// "cargado" = la carga ya se confirmó en Inventario (lo que sigue es atender).
// "revisar" (opcional) = por qué hay que revisar la carga (porQueRevisarCarga): entonces no está listo.
export function preparacion(evento, revisar = '') {
  const carga = Boolean(evento.carga);
  const cargado = Boolean(evento.cargaConfirmadaEn);
  if (!carga) return { carga, compras: null, listo: false, cargado };
  // Una carga guardada antes de que existiera la lista de compras todavía no tiene lista.
  if (!evento.compras) return { carga, compras: null, listo: false, cargado };
  const { total, comprados, estimadoPendiente } = resumenCompras(evento.compras);
  return { carga, compras: { total, comprados, estimadoPendiente }, listo: comprados === total && !revisar, cargado };
}
