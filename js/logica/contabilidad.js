// Cálculos de la contabilidad: ganancia de cada evento y balance de cada mes. Solo cálculos, sin pantalla.
// Responsable: Persona 1 (Simon).
//
// Es un control interno: no reemplaza la contabilidad para el SII.
//
// Las dos cuentas (decisión de Simon):
// - Ganancia de un evento = ventas − insumos usados (receta de lo vendido + mermas) − otros gastos del evento.
// - Balance del mes = ventas del mes − TODAS las compras de insumos pagadas en el mes − otros gastos del mes.
//   Una compra se descuenta completa en el mes en que se paga, aunque sobre para otro evento.
//   En el mes NUNCA se restan las compras y los insumos usados a la vez (sería contar dos veces).
//   Lo comprado y no usado sigue en la bodega: por eso, al lado del balance se muestra su valor.
//
// Un "evento de la contabilidad" (lo arma juntarEventos) es { id, evento, cierre, ejemplo }:
// - evento: el evento del Calendario (o uno simulado), con fecha, productos y compras.
// - cierre: { totalVendido, costoVendido, costoMermas } si el evento ya se cerró (hoy solo los simulados).
// - ejemplo: true si viene de datos-simulados/eventos-pasados.js.
//
// Datos propios de la contabilidad (ver js/pestanas/contabilidad-datos.js):
// - gasto:  { id, monto, fecha, categoria, descripcion, pagadoPor, eventoId }   (eventoId null = general)
// - compra: { id, insumoId, cantidad, pagado, fecha }
// - venta:  { id, eventoId, fecha, items: [{ productoId, unidades, precio, receta: [{ insumoId, cantidad, costo }] }] }
//   Cada item guarda el precio, la receta y el costo de los insumos DEL MOMENTO en que se anotó:
//   si después sube un costo o cambia la receta, la ganancia de los eventos anteriores no cambia.

export const CATEGORIAS_GASTO = ['Permiso', 'Bencina', 'Gas', 'Sueldos', 'Reparación', 'Otro'];

// ---------- Fechas y meses ----------

// "2026-12-24" → "2026-12"
export function mesDe(fecha) {
  return String(fecha ?? '').slice(0, 7);
}

export function esFecha(texto) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(texto)) && !Number.isNaN(new Date(`${texto}T12:00:00Z`).getTime());
}

function porFecha(a, b) {
  return String(a.fecha).localeCompare(String(b.fecha));
}

function sumar(lista, valor) {
  return lista.reduce((suma, elemento) => suma + valor(elemento), 0);
}

// ---------- Eventos ----------

// Junta los eventos del Calendario con los simulados ({ evento, cierre }), del más antiguo al más nuevo.
// Con mostrarEjemplo apagado, los simulados no aparecen (y así no cuentan en ningún total).
export function juntarEventos(eventosCalendario, simulados, mostrarEjemplo) {
  const propios = eventosCalendario.map((evento) => ({ id: evento.id, evento, cierre: evento.cierre ?? null, ejemplo: false }));
  const deEjemplo = mostrarEjemplo
    ? simulados.map(({ evento, cierre }) => ({ id: evento.id, evento, cierre: cierre ?? null, ejemplo: true }))
    : [];
  return [...deEjemplo, ...propios].sort((a, b) => porFecha(a.evento, b.evento));
}

// "Feria · Plaza Ñuñoa"
export function nombreEvento(evento) {
  return evento.lugar ? `${evento.tipo} · ${evento.lugar}` : evento.tipo;
}

// Estado del evento en la contabilidad: lo que eligió el dueño, o si no eligió nada,
// "cerrado" si ya tiene cierre y "abierto" si no.
export function estadoDe(item, estados) {
  return estados[item.id] ?? (item.cierre ? 'cerrado' : 'abierto');
}

// Mientras está abierto se pueden anotar (y corregir) ventas y gastos del evento.
export function sePuedeAnotar(item, estados) {
  return estadoDe(item, estados) === 'abierto';
}

// Las ventas a mano solo valen si el evento no tiene cierre (con cierre, manda el cierre).
export function sePuedenAnotarVentas(item, estados) {
  return sePuedeAnotar(item, estados) && !item.cierre;
}

// ---------- Ventas anotadas a mano ----------

// Receta de un producto con el costo actual de cada insumo: lo que se guarda en cada venta.
// Un insumo que ya no existe cuenta con costo 0.
export function recetaConCostos(producto, insumos) {
  return (producto?.insumos ?? []).map(({ insumoId, cantidad }) => ({
    insumoId, cantidad, costo: insumos.find((insumo) => insumo.id === insumoId)?.costo ?? 0,
  }));
}

// Items de una venta del día a partir de las unidades escritas ({ productoId: unidades }).
// - Un producto que ya estaba en la venta conserva su precio, receta y costos guardados (solo cambian las unidades).
// - Un producto nuevo toma el precio del evento y la receta y costos de hoy.
// - Los productos en 0 no se guardan.
export function itemsDeVenta(unidades, itemsAnteriores, preciosDelEvento, productos, insumos) {
  return Object.entries(unidades)
    .filter(([, cantidad]) => cantidad > 0)
    .map(([productoId, cantidad]) => {
      const anterior = itemsAnteriores.find((item) => item.productoId === productoId);
      if (anterior) return { ...anterior, unidades: cantidad };
      const producto = productos.find((p) => p.id === productoId);
      return {
        productoId, unidades: cantidad, precio: preciosDelEvento[productoId] ?? producto?.precioBase ?? 0,
        receta: recetaConCostos(producto, insumos),
      };
    });
}

// { productoId: precio } con los precios del evento (evento.productos = [{ productoId, precio }]).
export function preciosDelEvento(evento) {
  return Object.fromEntries((evento.productos ?? []).map(({ productoId, precio }) => [productoId, precio]));
}

export function montoDeVenta(venta) {
  return sumar(venta.items, (item) => item.unidades * item.precio);
}

// Costo de los insumos de lo vendido, con los costos guardados en la venta (sin mermas).
export function costoDeVenta(venta) {
  return sumar(venta.items, (item) => item.unidades * sumar(item.receta, (r) => r.cantidad * r.costo));
}

function ventasDelEvento(item, ventas) {
  return ventas.filter((venta) => venta.eventoId === item.id).sort(porFecha);
}

// Ventas del evento por día: [{ fecha, monto, venta }]. Con cierre, una sola fila con el total del cierre.
export function ventasPorDia(item, ventas) {
  if (item.cierre) return [{ fecha: item.evento.fecha, monto: item.cierre.totalVendido, venta: null }];
  return ventasDelEvento(item, ventas).map((venta) => ({ fecha: venta.fecha, monto: montoDeVenta(venta), venta }));
}

// ---------- Ganancia de un evento ----------

// Insumos usados del evento y de dónde sale el número:
// 1. "cierre": costo de lo vendido + mermas del cierre.
// 2. "ventas": receta de lo vendido a mano × costos guardados (sin mermas, falta el cierre).
// 3. "falta": no hay cierre ni ventas anotadas (monto null).
export function insumosUsados(item, ventas) {
  if (item.cierre) {
    return { monto: Math.round(item.cierre.costoVendido + item.cierre.costoMermas), origen: 'cierre' };
  }
  const propias = ventasDelEvento(item, ventas);
  if (propias.length > 0) return { monto: Math.round(sumar(propias, costoDeVenta)), origen: 'ventas' };
  return { monto: null, origen: 'falta' };
}

export function gastosDelEvento(item, gastos) {
  return gastos.filter((gasto) => gasto.eventoId === item.id).sort(porFecha);
}

// { ventas, insumos: { monto, origen }, gastos, ganancia }. Si falta información, ganancia es null.
export function gananciaDelEvento(item, ventas, gastos) {
  const totalVentas = sumar(ventasPorDia(item, ventas), (dia) => dia.monto);
  const insumos = insumosUsados(item, ventas);
  const totalGastos = sumar(gastosDelEvento(item, gastos), (gasto) => gasto.monto);
  const ganancia = insumos.monto === null ? null : totalVentas - insumos.monto - totalGastos;
  return { ventas: totalVentas, insumos, gastos: totalGastos, ganancia };
}

// Meses en que el evento tiene algo: su fecha, sus días de ventas y sus gastos. Ordenados.
export function mesesDelEvento(item, ventas, gastos) {
  const meses = new Set([mesDe(item.evento.fecha)]);
  for (const dia of ventasPorDia(item, ventas)) meses.add(mesDe(dia.fecha));
  for (const gasto of gastosDelEvento(item, gastos)) meses.add(mesDe(gasto.fecha));
  return [...meses].sort();
}

// Eventos que aparecen en un mes, con su ganancia TOTAL y si abarcan más de un mes.
export function eventosDelMes(items, mes, ventas, gastos) {
  return items
    .map((item) => ({ item, meses: mesesDelEvento(item, ventas, gastos) }))
    .filter(({ meses }) => meses.includes(mes))
    .map(({ item, meses }) => ({ item, ...gananciaDelEvento(item, ventas, gastos), variosMeses: meses.length > 1 }));
}

// ---------- Balance del mes ----------

// Compras marcadas en el Calendario (evento.compras con comprado: true) pagadas en el mes.
// Se leen desde los eventos: no se copian ni suman nada a la bodega (eso ya lo hizo el Calendario).
// Si no tienen precio, se cuenta su costo estimado (sinPrecio: true, para avisarlo).
export function comprasDelCalendario(items, mes) {
  const lista = [];
  for (const { id, evento } of items) {
    for (const compra of evento.compras ?? []) {
      if (!compra.comprado || mesDe(compra.fecha) !== mes) continue;
      const sinPrecio = !Number.isFinite(compra.precio);
      lista.push({
        eventoId: id, insumoId: compra.insumoId, cantidad: compra.cantidad, fecha: compra.fecha,
        monto: sinPrecio ? (compra.costoEstimado ?? 0) : compra.precio, sinPrecio,
      });
    }
  }
  return lista.sort(porFecha);
}

// Gastos que cuentan: los del mes, menos los de eventos de ejemplo ocultos.
export function gastosDelMes(gastos, mes, idsOcultos = new Set()) {
  return gastos.filter((gasto) => mesDe(gasto.fecha) === mes && !idsOcultos.has(gasto.eventoId)).sort(porFecha);
}

// Ventas de un mes: solo los días de ese mes de cada evento (un evento en dos meses se reparte).
export function ventasDelMes(items, mes, ventas) {
  const filas = [];
  for (const item of items) {
    for (const dia of ventasPorDia(item, ventas)) {
      if (mesDe(dia.fecha) === mes) filas.push({ item, ...dia });
    }
  }
  return filas.sort(porFecha);
}

// { ventas, comprasPropias, comprasCalendario, compras, gastos, balance } del mes.
// "items" son solo los eventos visibles (los de ejemplo, si están ocultos, ya no vienen).
export function balanceDelMes({ mes, items, ventas, compras, gastos, idsOcultos }) {
  const totalVentas = sumar(ventasDelMes(items, mes, ventas), (fila) => fila.monto);
  const comprasPropias = sumar(compras.filter((c) => mesDe(c.fecha) === mes), (c) => c.pagado);
  const comprasCalendario = sumar(comprasDelCalendario(items, mes), (c) => c.monto);
  const totalGastos = sumar(gastosDelMes(gastos, mes, idsOcultos), (g) => g.monto);
  const totalCompras = comprasPropias + comprasCalendario;
  return {
    ventas: totalVentas, comprasPropias, comprasCalendario, compras: totalCompras,
    gastos: totalGastos, balance: totalVentas - totalCompras - totalGastos,
  };
}

// ---------- Bodega y costo promedio ----------

// Valor de lo que hay en bodega: cantidad × costo de cada insumo. Lo que no está en Insumos no cuenta.
export function valorDeBodega(bodega, insumos) {
  return Math.round(sumar(Object.entries(bodega), ([insumoId, cantidad]) => {
    const insumo = insumos.find((i) => i.id === insumoId);
    return insumo ? cantidad * insumo.costo : 0;
  }));
}

// Costo nuevo del insumo al registrar una compra: promedio entre lo que había y lo comprado.
// (cantidad en bodega × costo actual + lo pagado) ÷ (cantidad en bodega + cantidad comprada).
// Se redondea a 2 decimales (hay costos como $1,2 el gramo).
// SIMPLIFICACIÓN: al corregir o borrar una compra, el costo NO se recalcula hacia atrás.
export function costoPromedio(enBodega, costoActual, cantidadComprada, pagado) {
  const antes = Math.max(0, enBodega ?? 0);
  const total = antes + cantidadComprada;
  if (total <= 0) return costoActual;
  return Math.round(((antes * costoActual + pagado) / total) * 100) / 100;
}

// Movimientos de bodega al guardar, corregir o borrar una compra: [{ insumoId, cantidad }].
// anterior = la compra como estaba (null si es nueva); nueva = como queda (null si se borra).
export function movimientosDeCompra(anterior, nueva) {
  const cambios = new Map();
  if (anterior) cambios.set(anterior.insumoId, -anterior.cantidad);
  if (nueva) cambios.set(nueva.insumoId, (cambios.get(nueva.insumoId) ?? 0) + nueva.cantidad);
  return [...cambios].filter(([, cantidad]) => cantidad !== 0).map(([insumoId, cantidad]) => ({ insumoId, cantidad }));
}

// Lo que no se puede sacar porque la bodega ya no lo tiene: [{ insumoId, sacar, enBodega }].
// agregarStock nunca deja la bodega bajo 0, así que en ese caso no se deja borrar ni bajar la compra.
export function faltantesEnBodega(movimientos, bodega) {
  return movimientos
    .filter(({ insumoId, cantidad }) => cantidad < 0 && -cantidad > (bodega[insumoId] ?? 0))
    .map(({ insumoId, cantidad }) => ({ insumoId, sacar: -cantidad, enBodega: bodega[insumoId] ?? 0 }));
}

// Eventos con la carga confirmada y sin cierre: lo que sobró no volvió solo a la bodega.
export function cargasSinCierre(items) {
  return items.filter(({ evento, cierre }) => evento.cargaConfirmadaEn && !cierre);
}

// ---------- Revisiones de los formularios ----------

export function revisarGasto(gasto) {
  const errores = [];
  if (!Number.isInteger(gasto.monto) || gasto.monto < 1) errores.push('El monto debe ser un número entero de pesos, mayor que 0.');
  if (!esFecha(gasto.fecha)) errores.push('Elige la fecha.');
  if (!CATEGORIAS_GASTO.includes(gasto.categoria)) errores.push('Elige una categoría.');
  return errores;
}

export function revisarCompra(compra, insumos) {
  const errores = [];
  if (!insumos.some((insumo) => insumo.id === compra.insumoId)) errores.push('Elige el insumo.');
  if (!Number.isFinite(compra.cantidad) || compra.cantidad <= 0) errores.push('La cantidad debe ser mayor que 0.');
  if (!Number.isInteger(compra.pagado) || compra.pagado < 1) errores.push('Lo pagado debe ser un número entero de pesos, mayor que 0.');
  if (!esFecha(compra.fecha)) errores.push('Elige la fecha.');
  return errores;
}

// Ventas de un día: fecha desde el inicio del evento, un solo registro por día y al menos una unidad.
export function revisarVentaDelDia(venta, item, ventas) {
  const errores = [];
  if (!esFecha(venta.fecha)) errores.push('Elige la fecha.');
  else if (venta.fecha < item.evento.fecha) errores.push('La fecha no puede ser antes del inicio del evento.');
  else if (ventas.some((otra) => otra.id !== venta.id && otra.eventoId === venta.eventoId && otra.fecha === venta.fecha)) {
    errores.push('Ya hay ventas anotadas ese día para este evento: corrígelas en vez de anotar otras.');
  }
  const unidades = Object.values(venta.unidades);
  if (unidades.some((u) => !Number.isInteger(u) || u < 0)) errores.push('Las unidades deben ser números enteros, 0 o más.');
  else if (!unidades.some((u) => u > 0)) errores.push('Anota al menos una unidad vendida.');
  return errores;
}

// ---------- Descargar el mes para Excel (CSV) ----------

// Una celda del CSV. Los números van sin $ ni puntos (con coma decimal, como usa Excel en español).
// Un texto que empieza con = + - @ lleva un apóstrofo delante, para que Excel no lo tome como fórmula.
export function celdaCsv(valor) {
  if (typeof valor === 'number') return Number.isInteger(valor) ? String(valor) : String(valor).replace('.', ',');
  let texto = String(valor ?? '');
  if (/^[=+\-@]/.test(texto)) texto = `'${texto}`;
  if (/[;"\r\n]/.test(texto)) texto = `"${texto.replace(/"/g, '""')}"`;
  return texto;
}

// Filas → texto CSV separado por punto y coma, en UTF-8 con BOM (así Excel lee bien las tildes).
export function textoCsv(filas) {
  return `﻿${filas.map((fila) => fila.map(celdaCsv).join(';')).join('\r\n')}\r\n`;
}

// Filas del mes para el CSV: resumen, ventas, compras, otros gastos y ganancia por evento.
export function filasDelMes({ mes, items, ventas, compras, gastos, idsOcultos, insumos, productos, valorBodega }) {
  const nombreInsumo = (id) => insumos.find((i) => i.id === id)?.nombre ?? id;
  const unidadInsumo = (id) => insumos.find((i) => i.id === id)?.unidad ?? '';
  const nombreProducto = (id) => productos.find((p) => p.id === id)?.nombre ?? id;
  const nombreDeEvento = (id) => {
    const item = items.find((i) => i.id === id);
    return item ? nombreEvento(item.evento) : 'General';
  };
  const balance = balanceDelMes({ mes, items, ventas, compras, gastos, idsOcultos });

  const filas = [
    ['Contabilidad TetrisTruck', mes],
    ['Control interno: no reemplaza la contabilidad para el SII'],
    [],
    ['Resumen del mes'],
    ['Ventas', balance.ventas],
    ['Compras de insumos', balance.compras],
    ['Otros gastos', balance.gastos],
    ['Balance', balance.balance],
    ['Valor de la bodega hoy', valorBodega],
    [],
    ['Ventas'],
    ['Fecha', 'Evento', 'Producto', 'Unidades', 'Precio', 'Monto'],
  ];
  for (const fila of ventasDelMes(items, mes, ventas)) {
    if (!fila.venta) {
      filas.push([fila.fecha, nombreEvento(fila.item.evento), 'Total del cierre', '', '', fila.monto]);
      continue;
    }
    for (const it of fila.venta.items) {
      filas.push([fila.fecha, nombreEvento(fila.item.evento), nombreProducto(it.productoId), it.unidades, it.precio, it.unidades * it.precio]);
    }
  }
  filas.push([], ['Compras de insumos'], ['Fecha', 'Insumo', 'Cantidad', 'Unidad', 'Pagado', 'Origen']);
  const propias = compras.filter((c) => mesDe(c.fecha) === mes).map((c) => ({ ...c, monto: c.pagado, origen: 'Contabilidad' }));
  const delCalendario = comprasDelCalendario(items, mes).map((c) => ({
    ...c, origen: `Calendario: ${nombreDeEvento(c.eventoId)}${c.sinPrecio ? ' (sin precio: costo estimado)' : ''}`,
  }));
  for (const c of [...propias, ...delCalendario].sort(porFecha)) {
    filas.push([c.fecha, nombreInsumo(c.insumoId), c.cantidad, unidadInsumo(c.insumoId), c.monto, c.origen]);
  }
  filas.push([], ['Otros gastos'], ['Fecha', 'Categoría', 'Descripción', 'Pagó', 'Evento', 'Monto']);
  for (const g of gastosDelMes(gastos, mes, idsOcultos)) {
    filas.push([g.fecha, g.categoria, g.descripcion ?? '', g.pagadoPor ?? '', g.eventoId ? nombreDeEvento(g.eventoId) : 'General', g.monto]);
  }
  filas.push([], ['Ganancia por evento (total del evento)'],
    ['Evento', 'Fecha', 'Ventas', 'Insumos usados', 'Otros gastos', 'Ganancia', 'Nota']);
  for (const e of eventosDelMes(items, mes, ventas, gastos)) {
    const notas = [];
    if (e.insumos.origen === 'ventas') notas.push('sin mermas, falta el cierre');
    if (e.insumos.origen === 'falta') notas.push('falta información');
    if (e.variosMeses) notas.push('abarca más de un mes');
    filas.push([nombreEvento(e.item.evento), e.item.evento.fecha, e.ventas, e.insumos.monto ?? '', e.gastos, e.ganancia ?? '', notas.join('; ')]);
  }
  return filas;
}
