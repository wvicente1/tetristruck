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

// ¿Se olvidó cerrarlo? Es así si terminó hace más de 6 horas: alcanza para quien sigue vendiendo un rato
// después de la hora, y también sirve para los eventos que terminan de madrugada.
const HORAS_PARA_CERRAR = 6;
export function quedoAbierto(evento, ahora = new Date()) {
  const fin = new Date(`${fechaDeTermino(evento)}T${evento.horaFin}`);
  return ahora - fin > HORAS_PARA_CERRAR * 60 * 60 * 1000;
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

// ---------- El tiempo del evento ----------

function duracionComoTexto(milisegundos) {
  const minutos = Math.max(1, Math.round(milisegundos / 60000));
  const horas = Math.floor(minutos / 60);
  if (horas >= 48) return `${Math.floor(horas / 24)} días`;
  if (horas === 0) return `${minutos} min`;
  return minutos % 60 ? `${horas} h ${minutos % 60} min` : `${horas} h`;
}

// Cuánto del evento ya pasó (avance de 0 a 1) y un texto corto: "Empieza en 2 h", "Termina en 40 min".
export function tiempoDelEvento(evento, ahora = new Date()) {
  const inicio = new Date(`${evento.fecha}T${evento.horaInicio}`);
  const fin = new Date(`${fechaDeTermino(evento)}T${evento.horaFin}`);
  if (ahora < inicio) return { avance: 0, texto: `Empieza en ${duracionComoTexto(inicio - ahora)}` };
  if (ahora >= fin) return { avance: 1, texto: 'Ya es hora de cerrar' };
  return { avance: (ahora - inicio) / (fin - inicio), texto: `Termina en ${duracionComoTexto(fin - ahora)}` };
}
