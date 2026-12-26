// Qué evento abre la Caja y qué productos muestra. Solo cálculos, sin pantalla.
// Responsable: Persona 3 (Matias).
//
// Los eventos los crea Vicente en el Calendario. Cada uno trae sus productos con el precio del evento:
//   { id, tipo, fecha, horaInicio, horaFin, lugar, estado, productos: [{ productoId, precio }] }

import { fechaComoTexto, fechaDeTermino, separarPorFecha } from '../logica/eventos.js';

// "2026-12-21 23:05", para comparar con la fecha y hora de término de un evento.
function momentoComoTexto(ahora) {
  const dosDigitos = (numero) => String(numero).padStart(2, '0');
  return `${fechaComoTexto(ahora)} ${dosDigitos(ahora.getHours())}:${dosDigitos(ahora.getMinutes())}`;
}

export function yaTermino(evento, ahora = new Date()) {
  return `${fechaDeTermino(evento)} ${evento.horaFin}` <= momentoComoTexto(ahora);
}

// ¿El evento es de hoy? Uno de 22:00 a 02:00 sigue siendo "de hoy" a la 01:00 del día siguiente.
export function esParaHoy(evento, ahora = new Date()) {
  const hoy = fechaComoTexto(ahora);
  return evento.fecha === hoy || (fechaDeTermino(evento) === hoy && !yaTermino(evento, ahora));
}

// Eventos que se pueden abrir en Caja, el que corresponde ahora primero.
// Los de hoy que ya terminaron van al final (por si se abre la caja atrasado).
// idsCerrados: eventos que ya se cerraron en este celular.
export function eventosParaCaja(eventos, idsCerrados = [], ahora = new Date()) {
  const abiertos = eventos.filter((e) => e.estado !== 'cerrado' && !idsCerrados.includes(e.id));
  const { proximos } = separarPorFecha(abiertos, fechaComoTexto(ahora));
  return [
    ...proximos.filter((e) => !yaTermino(e, ahora)),
    ...proximos.filter((e) => yaTermino(e, ahora)),
  ];
}

// Agrupa los productos del evento por categoría: [{ nombre, productos }].
// Primero las categorías conocidas (en ese orden) y después las que haya inventado el dueño.
// Una categoría sin productos en el evento no aparece.
export function agruparPorCategoria(productosDelEvento, buscarProducto, ordenConocido) {
  const grupos = new Map(ordenConocido.map((nombre) => [nombre, []]));
  for (const producto of productosDelEvento) {
    const categoria = buscarProducto(producto.productoId).categoria || 'Otros';
    if (!grupos.has(categoria)) grupos.set(categoria, []);
    grupos.get(categoria).push(producto);
  }
  return [...grupos]
    .filter(([, productos]) => productos.length > 0)
    .map(([nombre, productos]) => ({ nombre, productos }));
}
