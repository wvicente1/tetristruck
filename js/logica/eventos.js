// Cálculos de los eventos, sin pantalla. Los usa el Calendario.
// Responsable: Vicente (Persona 2).
//
// Son funciones puras: reciben datos y devuelven un resultado, sin dibujar ni guardar nada.
// Así se pueden probar con "node --test" (ver eventos.test.js).

export const ASISTENCIAS = ['baja', 'media', 'alta'];

// Fecha de hoy como texto "2026-12-21", en la hora del celular (no en UTC).
export function fechaComoTexto(fecha = new Date()) {
  const dosDigitos = (numero) => String(numero).padStart(2, '0');
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`;
}

// "12:30" → 750 minutos desde la medianoche.
export function aMinutos(hora) {
  const [horas, minutos] = hora.split(':').map(Number);
  return horas * 60 + minutos;
}

// Cuántas horas dura el evento. La sugerencia de carga la usa para calcular ventas por hora.
export function duracionEnHoras(evento) {
  return (aMinutos(evento.horaFin) - aMinutos(evento.horaInicio)) / 60;
}

// Productos que suele vender un tipo de evento: los que tienen rango de ventas en el negocio.
export function productosDelTipo(nombreTipo, negocio) {
  const tipo = negocio.tiposEvento.find((t) => t.nombre === nombreTipo);
  return tipo ? Object.keys(tipo.rangos) : [];
}

// Revisa un evento antes de guardarlo. Devuelve la lista de problemas (vacía si está todo bien).
// "hoy" es un texto como "2026-12-21".
export function revisarEvento(evento, hoy) {
  const problemas = [];
  if (!evento.tipo) problemas.push('Elige el tipo de evento.');
  if (!evento.fecha) problemas.push('Elige la fecha.');
  else if (evento.fecha < hoy) problemas.push('La fecha ya pasó.');
  if (!evento.horaInicio || !evento.horaFin) {
    problemas.push('Completa la hora de inicio y de término.');
  } else if (aMinutos(evento.horaFin) <= aMinutos(evento.horaInicio)) {
    problemas.push('La hora de término debe ser después de la de inicio.');
  }
  if (!evento.lugar?.trim()) problemas.push('Escribe el lugar.');
  if (!ASISTENCIAS.includes(evento.asistencia)) problemas.push('Elige la asistencia esperada.');
  if (!evento.productos?.length) {
    problemas.push('Elige al menos un producto.');
  } else if (evento.productos.some((p) => !Number.isInteger(p.precio) || p.precio <= 0)) {
    problemas.push('Cada producto necesita un precio mayor que $0, sin decimales.');
  }
  return problemas;
}

// Separa los eventos en próximos (de hoy en adelante, el más cercano primero)
// y pasados (el más reciente primero).
export function separarPorFecha(eventos, hoy) {
  const clave = (evento) => `${evento.fecha} ${evento.horaInicio}`;
  const proximos = eventos.filter((e) => e.fecha >= hoy).sort((a, b) => clave(a).localeCompare(clave(b)));
  const pasados = eventos.filter((e) => e.fecha < hoy).sort((a, b) => clave(b).localeCompare(clave(a)));
  return { proximos, pasados };
}

// Total vendido en pesos (sin contar ventas anuladas).
export function totalVendido(ventas) {
  return ventas.filter((venta) => !venta.anulada).reduce((suma, venta) => suma + venta.total, 0);
}
