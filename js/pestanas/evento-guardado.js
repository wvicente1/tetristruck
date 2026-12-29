// Guardar y recuperar el evento que se está atendiendo, para no perder ventas al recargar la página.
// Responsable: Persona 3 (Matias). Lo usan Caja, Cocina, Cierre y el simulador.
//
// Todo queda dentro del mismo evento del Calendario, con las funciones de js/datos.js:
// - Mientras se atiende: estado "en-curso", ventas y "enCurso" (sencillo, no atendidos, agotamientos
//   e incidentes). "enCurso" es solo para volver a abrir el evento.
// - Al cerrar: estado "cerrado", ventas y cierre. "enCurso" se borra: todo eso ya está en el cierre.
// El stock del camión no se guarda: se vuelve a calcular con las ventas y los incidentes.

import { leerEvento, leerEventos, guardarEvento } from '../datos.js';
import {
  evento, ventas, cajaEvento, noAtendidos, agotamientos, incidentes, usarEvento, recalcularStock,
  cargarMenu, buscarProducto, unidadesQueAlcanzan, registrarAgotamientos,
} from './evento-en-curso.js';

// ---------- Qué se guarda (sin tocar el original) ----------

// Se parte de lo que está guardado ahora, para no borrar cambios hechos en otra pestaña de la app.
export function eventoEnCurso(guardado, datos) {
  const { ventas: lista, sencilloInicial, ultimoNumero, noAtendidos: sinAtender, agotamientos: agotados, incidentes: perdidos } = datos;
  return {
    ...guardado,
    estado: 'en-curso',
    ventas: lista,
    enCurso: { sencilloInicial, ultimoNumero, noAtendidos: sinAtender, agotamientos: agotados, incidentes: perdidos },
  };
}

export function eventoCerrado(guardado, lista, cierre) {
  const { enCurso, ...resto } = guardado;
  return { ...resto, estado: 'cerrado', ventas: lista, cierre };
}

// El evento que quedó abierto (si por error hay más de uno, el último).
export function buscarEnCurso(eventos) {
  return eventos.filter((e) => e.estado === 'en-curso' && e.enCurso).at(-1) ?? null;
}

// ---------- Guardar ----------

// Los guardados van de a uno y en orden: así uno viejo nunca pisa a uno nuevo.
let ultimoGuardado = Promise.resolve();

function enOrden(tarea) {
  const resultado = ultimoGuardado.then(tarea);
  ultimoGuardado = resultado.catch(() => {});
  return resultado;
}

// Guarda lo que va del evento. Devuelve false si el navegador no pudo guardar (ej.: sin espacio).
export async function guardarAvance() {
  if (!evento.id || !cajaEvento.iniciado || cajaEvento.cerrado) return true;
  const id = evento.id;
  try {
    await enOrden(async () => {
      if (evento.id !== id || !cajaEvento.iniciado || cajaEvento.cerrado) return;  // se cerró mientras esperaba
      const guardado = await leerEvento(id) ?? evento;
      if (guardado.estado === 'cerrado') return;  // un evento cerrado no se vuelve a abrir
      await guardarEvento(eventoEnCurso(guardado, {
        ventas, noAtendidos, agotamientos, incidentes,
        sencilloInicial: cajaEvento.sencilloInicial, ultimoNumero: cajaEvento.ultimoNumero,
      }));
    });
    return true;
  } catch (error) {
    console.error('No se pudo guardar el avance del evento:', error);
    return false;
  }
}

// ¿Ya se cerró, por ejemplo en otro celular?
function yaSeCerro(guardado) {
  return guardado?.estado === 'cerrado' && Boolean(guardado.cierre);
}

// Guarda el evento cerrado. Si falla lanza el error, para que Cierre no lo dé por cerrado.
// Devuelve { cierre, yaEstabaCerrado }. Si otro celular lo cerró antes, vale ese cierre: no se guarda
// este, y Cierre no debe devolver el sobrante a la bodega, porque el otro ya lo hizo.
export function guardarCierre(cierre) {
  return enOrden(async () => {
    const guardado = await leerEvento(evento.id) ?? evento;
    if (yaSeCerro(guardado)) return { cierre: guardado.cierre, yaEstabaCerrado: true };
    await guardarEvento(eventoCerrado(guardado, [...ventas], cierre));
    return { cierre, yaEstabaCerrado: false };
  });
}

// ---------- Recuperar ----------

// Un evento que quedó abierto con una versión anterior de la app no trae ids. Se le ponen según el
// lugar en la lista (no al azar): así dos celulares le dan el mismo id a la misma venta.
export function conIds(lista, prefijo) {
  return lista.map((dato, indice) => (dato.id ? dato : { ...dato, id: `${prefijo}-antiguo-${indice + 1}` }));
}

// Al abrir la app: si quedó un evento en curso, lo deja como estaba. Devuelve true si recuperó uno.
export async function recuperarEvento() {
  if (cajaEvento.iniciado) return false;
  const guardado = buscarEnCurso(await leerEventos());
  if (!guardado || cajaEvento.iniciado) return false;  // otra pantalla ya lo recuperó mientras se leía
  await cargarMenu();
  if (cajaEvento.iniciado) return false;
  const { enCurso, ventas: lista, ...datos } = structuredClone(guardado);
  usarEvento(datos);
  ventas.splice(0, ventas.length, ...conIds(lista, 'venta'));
  noAtendidos.splice(0, noAtendidos.length, ...conIds(enCurso.noAtendidos, 'no-atendido'));
  incidentes.splice(0, incidentes.length, ...conIds(enCurso.incidentes, 'incidente'));
  for (const productoId of Object.keys(agotamientos)) delete agotamientos[productoId];
  Object.assign(agotamientos, enCurso.agotamientos);
  Object.assign(cajaEvento, {
    iniciado: true, cerrado: false, cierre: null,
    sencilloInicial: enCurso.sencilloInicial, ultimoNumero: enCurso.ultimoNumero,
  });
  recalcularStock();
  return true;
}

// Si la carga se confirmó (o se deshizo) en Inventario con el evento ya iniciado, se toma la nueva:
// así lo que sobre vuelve bien a la bodega. Si otro celular ya cerró el evento, aquí también queda cerrado.
// Devuelve true si algo cambió.
export async function actualizarCarga() {
  if (!cajaEvento.iniciado || cajaEvento.cerrado) return false;
  const guardado = await leerEvento(evento.id);
  if (yaSeCerro(guardado)) {
    Object.assign(cajaEvento, { cerrado: true, cierre: guardado.cierre });
    return true;
  }
  if (!guardado || guardado.cargaConfirmadaEn === evento.cargaConfirmadaEn) return false;
  evento.stockInicial = guardado.stockInicial;
  evento.cargaConfirmadaEn = guardado.cargaConfirmadaEn;
  recalcularStock();
  for (const productoId of Object.keys(agotamientos)) {
    if (unidadesQueAlcanzan(buscarProducto(productoId)) > 0) delete agotamientos[productoId];
  }
  registrarAgotamientos();
  return true;
}
