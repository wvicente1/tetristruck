// El historial del que aprende la app: los eventos que se cerraron de verdad en Caja y los simulados.
// Responsable: Vicente (Persona 2). Solo cálculos, sin pantalla. Lo usan Reportes, la sugerencia de
// carga e Inicio.
//
// Cada elemento es un "registro":
//   { evento, ventas, noAtendidos, agotamientos: [{ productoId, hora }], cierre, ejemplo }
// "ejemplo" es true en los eventos simulados, para poder avisarlo en pantalla.

// Pasa un evento guardado (js/datos.js) a registro. El Cierre de Matias guarda "ventas" y "cierre"
// dentro del evento, y los agotamientos como { productoId: hora }: aquí quedan como lista.
// Un evento que ya pasó y nunca se cerró queda sin ventas ni cierre (null).
export function registroDesdeEvento(evento) {
  const { cierre = null } = evento;
  if (!cierre) return { evento, ventas: null, noAtendidos: [], agotamientos: [], cierre: null, ejemplo: false };
  return {
    evento,
    ventas: evento.ventas ?? [],
    noAtendidos: cierre.noAtendidos ?? [],
    agotamientos: Object.entries(cierre.agotamientos ?? {}).map(([productoId, hora]) => ({ productoId, hora })),
    cierre,
    ejemplo: false,
  };
}

function tieneVentas({ ventas }) {
  return Boolean(ventas?.some((venta) => !venta.anulada));
}

// Los registros de los que se puede aprender, del más nuevo al más antiguo: los cerrados en Caja con
// al menos una venta (uno sin ventas fue una prueba o no se hizo) y los simulados.
export function historialParaAprender(eventosGuardados, simulados) {
  const reales = eventosGuardados.map(registroDesdeEvento).filter((r) => r.cierre && tieneVentas(r));
  const deEjemplo = simulados.map((registro) => ({ ...registro, ejemplo: true }));
  const clave = ({ evento }) => `${evento.fecha} ${evento.horaInicio}`;
  return [...reales, ...deEjemplo].sort((a, b) => clave(b).localeCompare(clave(a)));
}

// Cuántos registros son reales y cuántos de ejemplo: { reales, deEjemplo }
export function contarOrigen(registros) {
  const deEjemplo = registros.filter((registro) => registro.ejemplo).length;
  return { reales: registros.length - deEjemplo, deEjemplo };
}
