// Cálculos de Reportes: resultados por tipo de evento, productos que se agotan y sugerencia del
// factor de rendimiento. Solo cálculos, sin pantalla (la pantalla está en js/pestanas/reportes.js).
// Responsable: Vicente (Persona 2).
//
// Cada "registro" es un evento cerrado: { evento, ventas, noAtendidos, agotamientos, cierre },
// con el cierre en el formato que guarda el Cierre de Matias (totalVendido, mermas, ganancia...).

import { duracionEnHoras } from './eventos.js';

// ---------- Factor de rendimiento: reglas (se pueden ajustar) ----------
// Un insumo "tuvo merma" en un evento si se gastó al menos un 3 % más de lo que dice la receta.
export const UMBRAL_MERMA = 0.03;
// Se sugiere un factor solo si se contó en al menos 3 eventos...
export const MINIMO_EVENTOS_FACTOR = 3;
// ...y tuvo merma en al menos 2 de cada 3 de ellos (es decir, la merma se repite).
export const PROPORCION_QUE_SE_REPITE = 2 / 3;
// El factor se redondea de a 5 % (1,05 · 1,10 · 1,15...), para que sea fácil de explicar.
export const PASO_FACTOR = 0.05;

function promedio(numeros) {
  return numeros.length ? numeros.reduce((suma, n) => suma + n, 0) / numeros.length : 0;
}

// Solo los eventos de un tipo ("" = todos), del más nuevo al más antiguo.
export function eventosDelTipo(registros, tipo = '') {
  return registros
    .filter(({ evento }) => !tipo || evento.tipo === tipo)
    .sort((a, b) => b.evento.fecha.localeCompare(a.evento.fecha));
}

// ---------- Resultados ----------

// Promedios por evento: cuánto se vende, se gana y se pierde en mermas.
export function resumenDeEventos(registros) {
  const vendido = registros.reduce((suma, { cierre }) => suma + cierre.totalVendido, 0);
  const ganancia = registros.reduce((suma, { cierre }) => suma + cierre.ganancia, 0);
  const mermas = registros.reduce((suma, { cierre }) => suma + cierre.costoMermas, 0);
  const horas = registros.reduce((suma, { evento }) => suma + duracionEnHoras(evento), 0);
  const cantidad = registros.length;
  return {
    eventos: cantidad,
    ventaPromedio: cantidad ? vendido / cantidad : 0,
    ventaPorHora: horas ? vendido / horas : 0,
    gananciaPromedio: cantidad ? ganancia / cantidad : 0,
    margen: vendido ? ganancia / vendido : 0,          // de cada $100 vendidos, cuánto se gana
    mermaPromedio: cantidad ? mermas / cantidad : 0,
    mermaSobreVentas: vendido ? mermas / vendido : 0,  // de cada $100 vendidos, cuánto se pierde
  };
}

// ¿El dueño eligió no llevar este producto (0 en la carga)? Caja lo marca agotado desde el principio,
// pero no se agotó: no estaba.
function noSeLlevo(evento, productoId) {
  return evento.carga?.productos?.find((p) => p.productoId === productoId)?.elegido === 0;
}

// Productos que de verdad se agotaron en un evento, sin repetir: ['completo-italiano', ...]
export function productosAgotados({ evento, agotamientos = [] }) {
  const ids = new Set(agotamientos.map(({ productoId }) => productoId));
  return [...ids].filter((productoId) => !noSeLlevo(evento, productoId));
}

// Cuántas veces se agotó cada producto: [{ productoId, ofrecido, agotado }],
// de los que se agotan más seguido a los que menos. Solo los que se agotaron alguna vez.
export function productosQueSeAgotan(registros) {
  const cuenta = {};
  for (const registro of registros) {
    const { evento } = registro;
    const agotados = new Set(productosAgotados(registro));
    for (const { productoId } of evento.productos) {
      if (noSeLlevo(evento, productoId)) continue;
      cuenta[productoId] ??= { productoId, ofrecido: 0, agotado: 0 };
      cuenta[productoId].ofrecido += 1;
      if (agotados.has(productoId)) cuenta[productoId].agotado += 1;
    }
  }
  return Object.values(cuenta)
    .filter(({ agotado }) => agotado > 0)
    .sort((a, b) => b.agotado / b.ofrecido - a.agotado / a.ofrecido || b.agotado - a.agotado);
}

// ---------- Ganancia por producto ----------

// Cuánto deja cada producto por evento en que se ofreció, del que más deja al que menos:
// [{ productoId, nombre, unidades, porUnidad, ganancia }]. ganancia = unidades × porUnidad.
// Viene de "porProducto", que guarda el Cierre de Matias: ventas − insumos, sin contar mermas.
// Los eventos cerrados antes de que existiera ese dato no cuentan.
export function gananciaPorProducto(registros) {
  const suma = {};
  for (const { evento, cierre } of registros) {
    if (!cierre.porProducto) continue;
    // Un producto que se ofreció y no vendió nada no viene en "porProducto", pero ese evento cuenta.
    const ofrecidos = evento.productos.map((p) => p.productoId).filter((id) => !noSeLlevo(evento, id));
    const vendidos = cierre.porProducto.map((p) => p.productoId);
    for (const productoId of new Set([...ofrecidos, ...vendidos])) {
      const resultado = cierre.porProducto.find((p) => p.productoId === productoId);
      suma[productoId] ??= { nombre: null, eventos: 0, unidades: 0, ganancia: 0 };
      suma[productoId].nombre ??= resultado?.nombre ?? null;
      suma[productoId].eventos += 1;
      suma[productoId].unidades += resultado?.unidades ?? 0;
      suma[productoId].ganancia += resultado?.ganancia ?? 0;
    }
  }
  return Object.entries(suma)
    .filter(([, { unidades }]) => unidades > 0)
    .map(([productoId, { nombre, eventos, unidades, ganancia }]) => ({
      productoId, nombre, unidades: unidades / eventos, porUnidad: ganancia / unidades, ganancia: ganancia / eventos,
    }))
    .sort((a, b) => b.ganancia - a.ganancia);
}

// ---------- Factor de rendimiento ----------

// Lo que se perdió de un insumo en incidentes anotados en Caja (se cayó, se quemó...).
function perdidoEnIncidentes(cierre, insumoId) {
  return (cierre.incidentes ?? []).filter((incidente) => incidente.insumoId === insumoId)
    .reduce((suma, incidente) => suma + incidente.cantidad, 0);
}

// Merma de cada insumo en cada evento, como fracción de lo que dice la receta.
// Los incidentes no cuentan: una caída es un accidente, no significa que la receta gaste más.
// { insumoId: [0.09, 0.11, ...] }. 0,10 = se gastó un 10 % más de lo que dice la receta.
export function mermasPorInsumo(registros) {
  const porInsumo = {};
  for (const { cierre } of registros) {
    for (const { insumoId, operacional, vendido } of cierre.mermas) {
      if (vendido <= 0) continue;  // si no se vendió nada con ese insumo, no hay con qué comparar
      (porInsumo[insumoId] ??= []).push((operacional - perdidoEnIncidentes(cierre, insumoId)) / vendido);
    }
  }
  return porInsumo;
}

// 0,087 → 1,10 (factor redondeado de a 5 %, nunca menos de 1,05)
export function factorDesdeMerma(merma) {
  const pasos = Math.max(1, Math.round(merma / PASO_FACTOR));
  return Math.round((1 + pasos * PASO_FACTOR) * 100) / 100;
}

// Insumos cuya merma se repite, con el factor sugerido:
// [{ insumoId, eventos, conMerma, promedio, sugerido, actual }], de mayor a menor merma.
// Solo los que siguen en Inventario (a uno borrado no se le puede poner un factor) y son clave: los
// demás (pan, papas, latas) no se cuentan al cerrar, así que no se sabe si la receta gasta más.
export function sugerirFactores(registros, insumos) {
  return Object.entries(mermasPorInsumo(registros))
    .filter(([insumoId]) => insumos.some((insumo) => insumo.id === insumoId && insumo.clave))
    .map(([insumoId, mermas]) => {
      const conMerma = mermas.filter((merma) => merma >= UMBRAL_MERMA).length;
      const merma = promedio(mermas);
      return {
        insumoId,
        eventos: mermas.length,
        conMerma,
        promedio: merma,
        sugerido: factorDesdeMerma(merma),
        actual: insumos.find((insumo) => insumo.id === insumoId).factorRendimiento ?? 1,
      };
    })
    .filter(({ eventos, conMerma }) =>
      eventos >= MINIMO_EVENTOS_FACTOR && conMerma >= eventos * PROPORCION_QUE_SE_REPITE)
    .sort((a, b) => b.promedio - a.promedio);
}

// ---------- Detalle de un evento ----------

// Cuánto se llevó, se vendió y sobró de cada producto, y si se agotó (a qué hora).
// [{ productoId, llevo, vendio, sobro, dejo, agotadoA, noAtendidos }]. "llevo" es null si el evento
// no tiene carga guardada; "vendio" es null si todavía no tiene ventas (sin cierre). "dejo" es su
// ganancia sin contar mermas; null si no vendió o si el cierre no trae ese dato.
export function detalleDeProductos(registro) {
  const { evento, ventas, agotamientos = [], noAtendidos = [] } = registro;
  const elegidos = Object.fromEntries((evento.carga?.productos ?? []).map(({ productoId, elegido }) => [productoId, elegido]));
  const vendidos = {};
  for (const venta of ventas ?? []) {
    if (venta.anulada) continue;
    for (const { productoId, cantidad } of venta.items) vendidos[productoId] = (vendidos[productoId] ?? 0) + cantidad;
  }
  return evento.productos.map(({ productoId }) => {
    const llevo = elegidos[productoId] ?? null;
    const vendio = ventas ? (vendidos[productoId] ?? 0) : null;
    return {
      productoId,
      llevo,
      vendio,
      sobro: llevo !== null && vendio !== null ? Math.max(0, llevo - vendio) : null,
      dejo: registro.cierre?.porProducto?.find((p) => p.productoId === productoId)?.ganancia ?? null,
      agotadoA: noSeLlevo(evento, productoId) ? null : agotamientos.find((a) => a.productoId === productoId)?.hora ?? null,
      noAtendidos: noAtendidos.filter((pedido) => pedido.productoId === productoId).length,
    };
  });
}

// Totales de las compras de un evento: { compradas, total, estimado, pagado }.
// "estimado" y "pagado" cuentan solo lo comprado.
export function totalDeCompras(compras = []) {
  const compradas = compras.filter((compra) => compra.comprado);
  return {
    compradas: compradas.length,
    total: compras.length,
    estimado: compradas.reduce((suma, compra) => suma + compra.costoEstimado, 0),
    pagado: compradas.reduce((suma, compra) => suma + compra.precio, 0),
  };
}
