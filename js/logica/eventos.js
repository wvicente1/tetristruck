// Cálculos de los eventos, sin pantalla. Los usa el Calendario.
// Responsable: Vicente (Persona 2).
//
// Son funciones puras: reciben datos y devuelven un resultado, sin dibujar ni guardar nada.
// Así se pueden probar con "node --test" (ver eventos.test.js).

export const ASISTENCIAS = ['baja', 'media', 'alta'];

// Un evento puede terminar después de la medianoche (ej.: de 22:00 a 02:00), pero no durar más
// de esto: así se detecta un error de tipeo (ej.: de 10:00 a 09:00 serían 23 horas).
export const MAXIMO_HORAS = 16;
const MINUTOS_POR_DIA = 24 * 60;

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

// ¿Termina al día siguiente? Pasa cuando la hora de término es antes que la de inicio (22:00 → 02:00).
export function terminaAlDiaSiguiente(evento) {
  return aMinutos(evento.horaFin) < aMinutos(evento.horaInicio);
}

// Cuántas horas dura el evento. La sugerencia de carga la usa para calcular ventas por hora.
// De 22:00 a 02:00 son 4 horas (se cruza la medianoche).
export function duracionEnHoras(evento) {
  let minutos = aMinutos(evento.horaFin) - aMinutos(evento.horaInicio);
  if (minutos < 0) minutos += MINUTOS_POR_DIA;
  return minutos / 60;
}

// "2027-01-09" → "2027-01-10"
export function diaSiguiente(fecha) {
  const dia = new Date(`${fecha}T00:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + 1);
  return dia.toISOString().slice(0, 10);
}

// Fecha en que termina el evento: la misma, o la del día siguiente si cruza la medianoche.
export function fechaDeTermino(evento) {
  return terminaAlDiaSiguiente(evento) ? diaSiguiente(evento.fecha) : evento.fecha;
}

// "12:00–20:00" o "22:00–02:00 (termina al día siguiente)"
export function textoHorario(evento) {
  const horario = `${evento.horaInicio}–${evento.horaFin}`;
  return terminaAlDiaSiguiente(evento) ? `${horario} (termina al día siguiente)` : horario;
}

// Productos que suele vender un tipo de evento (los anota el dueño en Ajustes).
export function productosDelTipo(nombreTipo, negocio) {
  const tipo = negocio.tiposEvento.find((t) => t.nombre === nombreTipo);
  return tipo?.productos ?? [];
}

// Separa los productos de un evento ([{ productoId, precio }]) en los que siguen en el Menú y los
// que el dueño ya borró: { vigentes, borrados }.
export function separarPorMenu(productosDelEvento, productosDelMenu) {
  const ids = new Set(productosDelMenu.map((producto) => producto.id));
  return {
    vigentes: productosDelEvento.filter(({ productoId }) => ids.has(productoId)),
    borrados: productosDelEvento.filter(({ productoId }) => !ids.has(productoId)),
  };
}

// Nombres de los tipos de evento de Ajustes, más los que usan estos eventos y ya no están ahí
// (ej.: el dueño cambió "Feria" por "Feria costumbrista"). Así un evento antiguo no pierde su tipo.
export function nombresDeTipos(negocio, eventos = []) {
  const deAjustes = negocio.tiposEvento.map(({ nombre }) => nombre);
  const deEventos = eventos.map(({ tipo }) => tipo).filter(Boolean);
  return [...new Set([...deAjustes, ...deEventos])];
}

// Revisa un evento antes de guardarlo. Devuelve la lista de problemas (vacía si está todo bien).
// "hoy" es un texto como "2026-12-21".
export function revisarEvento(evento, hoy) {
  const problemas = [];
  if (!evento.tipo) problemas.push('Elige el tipo de evento.');
  const conHorario = Boolean(evento.horaInicio && evento.horaFin);
  if (!evento.fecha) problemas.push('Elige la fecha.');
  else if ((conHorario ? fechaDeTermino(evento) : evento.fecha) < hoy) problemas.push('La fecha ya pasó.');
  if (!conHorario) {
    problemas.push('Completa la hora de inicio y de término.');
  } else if (evento.horaInicio === evento.horaFin) {
    problemas.push('La hora de término debe ser distinta de la de inicio.');
  } else if (duracionEnHoras(evento) > MAXIMO_HORAS) {
    problemas.push(`El evento dura ${duracionEnHoras(evento)} horas: revisa el horario (máximo ${MAXIMO_HORAS}).`);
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

// Junta el evento guardado con lo escrito en el formulario. Manda el formulario, pero se conserva
// lo que otras pantallas guardaron en el evento (carga, compras, stock inicial, cierre).
const CAMPOS_DEL_FORMULARIO = ['tipo', 'fecha', 'horaInicio', 'horaFin', 'lugar', 'asistencia', 'productos'];

export function conCambiosDelFormulario(guardado, editado) {
  const cambios = Object.fromEntries(CAMPOS_DEL_FORMULARIO.map((campo) => [campo, editado[campo]]));
  return { ...guardado, ...cambios };
}

// ¿Por qué no se puede editar este evento? Devuelve el motivo, o '' si se puede.
// Caja cobra con una copia del evento: un cambio a mitad de la atención no le llega, y quitar un
// producto ya vendido o mover la fecha descuadra el cierre.
export function motivoParaNoEditar(evento) {
  if (evento.cierre || evento.estado === 'cerrado') return 'Este evento ya se cerró: no se puede cambiar.';
  if (evento.estado === 'en-curso') return 'Este evento se está atendiendo en Caja: no se puede cambiar hasta cerrarlo.';
  return '';
}

// Eventos que quedaron abiertos en Caja y cuyo día ya pasó, el más reciente primero.
export function eventosSinCerrar(eventos, hoy) {
  return separarPorFecha(eventos, hoy).pasados.filter((evento) => evento.estado === 'en-curso');
}

// ¿Por qué no se puede eliminar este evento? Devuelve el motivo, o '' si se puede.
// Con la carga confirmada, los insumos ya salieron de la bodega: borrar el evento los perdería.
export function motivoParaNoEliminar(evento) {
  if (evento.cierre) return 'Este evento ya se cerró: se guarda para el historial.';
  // Caja guarda las ventas dentro del evento: borrarlo mientras se atiende las perdería.
  if (evento.estado === 'en-curso') return 'Este evento se está atendiendo en Caja: si lo eliminas se pierden sus ventas. Primero ciérralo.';
  if (evento.cargaConfirmadaEn) {
    return 'El camión ya está cargado para este evento. Primero deshaz la carga en Inventario, para que los insumos vuelvan a la bodega.';
  }
  return '';
}

// Separa los eventos en próximos (los que todavía no terminan, el más cercano primero)
// y pasados (el más reciente primero). Un evento de 22:00 a 02:00 sigue en próximos hasta que termina.
// Un evento que ya se cerró en Caja (estado "cerrado") es pasado, aunque sea de hoy.
export function separarPorFecha(eventos, hoy) {
  const clave = (evento) => `${evento.fecha} ${evento.horaInicio}`;
  const yaPaso = (evento) => evento.estado === 'cerrado' || fechaDeTermino(evento) < hoy;
  const proximos = eventos.filter((e) => !yaPaso(e)).sort((a, b) => clave(a).localeCompare(clave(b)));
  const pasados = eventos.filter(yaPaso).sort((a, b) => clave(b).localeCompare(clave(a)));
  return { proximos, pasados };
}

// Total vendido en pesos (sin contar ventas anuladas).
export function totalVendido(ventas) {
  return ventas.filter((venta) => !venta.anulada).reduce((suma, venta) => suma + venta.total, 0);
}
