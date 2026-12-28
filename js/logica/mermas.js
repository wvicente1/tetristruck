// Cálculo de mermas al cierre del evento. Solo cálculos, sin pantalla.
// Responsable: Persona 3 (Matias).
//
// Merma operacional = stock inicial − (ventas × receta) − sobrante contado.
// Merma por sobrante = lo que sobra y se bota.
// Si la merma de un insumo se repite, se sugiere un factor de rendimiento (ej. palta +10 %):
// eso lo hace Vicente en Reportes con el historial de cierres.

// Cuánto de cada insumo se usó según las ventas: suma de (unidades vendidas × receta).
// Devuelve { insumoId: cantidad }.
export function consumoPorVentas(ventas, productos) {
  const consumo = {};
  for (const venta of ventas) {
    // Venta anulada: no cuenta como venta. Si fue "No vino" y no se alcanzó a cocinar, sus insumos
    // volvieron al stock; si ya estaba lista, o si fue "No llegó" (transferencia), aparece como merma.
    if (venta.anulada) continue;
    for (const item of venta.items) {
      const producto = productos.find((p) => p.id === item.productoId);
      // Si el producto ya no existe en el menú no se conoce su receta: no suma consumo.
      for (const insumo of producto?.insumos ?? []) {
        consumo[insumo.insumoId] = (consumo[insumo.insumoId] ?? 0) + insumo.cantidad * item.cantidad;
      }
    }
  }
  return consumo;
}

// Positiva: se perdió insumo (porciones más grandes, se cayó, se regaló).
// Negativa: sobró más de lo que dice la receta (porciones más chicas).
export function mermaOperacional(stockInicial, consumido, sobranteContado) {
  // Se redondea para que los decimales no inventen mermas (0,3 − 0,1 − 0,2 no da justo 0 en JavaScript).
  return Math.round((stockInicial - consumido - sobranteContado) * 1e6) / 1e6 + 0;  // "+ 0": evita un −0
}

// Calcula la merma de cada insumo contado al cierre.
// - insumos: { insumoId: { nombre, unidad, costo } }
// - stockInicial: { insumoId: cantidad }
// - consumo: lo que devuelve consumoPorVentas
// - conteo: { insumoId: { sobrante, destino } }   destino = "bota" o "proximo"
export function calcularMermas(insumos, stockInicial, consumo, conteo) {
  return Object.entries(conteo).map(([insumoId, { sobrante, destino }]) => {
    const insumo = insumos[insumoId];
    const vendido = consumo[insumoId] ?? 0;
    const operacional = mermaOperacional(stockInicial[insumoId], vendido, sobrante);
    const botado = destino === 'bota' ? sobrante : 0;
    return {
      insumoId,
      nombre: insumo.nombre,
      unidad: insumo.unidad,
      inicial: stockInicial[insumoId],
      vendido,
      sobrante,
      destino,
      operacional,
      botado,
      // Lo perdido en dinero: la merma operacional (si es positiva) más lo que se bota.
      costoMerma: Math.round((Math.max(0, operacional) + botado) * insumo.costo),
    };
  });
}

// "Conteo" de los insumos que no son clave (pan, papas, latas): nadie los cuenta, así que se toma lo que
// debería quedar. Sirve para que lo perdido en incidentes también baje la ganancia.
// - stock: { insumoId: { clave, destino, cantidad } }, lo que queda en el camión.
export function conteoDeNoClave(stock, stockInicial) {
  return Object.fromEntries(Object.entries(stock)
    .filter(([insumoId, insumo]) => !insumo.clave && stockInicial[insumoId] > 0)
    .map(([insumoId, { cantidad, destino }]) => [insumoId, { sobrante: cantidad, destino }]));
}

// Lo que vuelve a bodega sin contarlo: insumos que no son clave (pan, papas, latas) y sirven para el
// próximo evento, con la cantidad que debería quedar. Sin esto se perderían, porque al confirmar la
// carga Inventario descuenta todo de la bodega.
// - stock: { insumoId: { clave, destino, cantidad } }, lo que queda en el camión.
export function sobranteSinContar(stock) {
  return Object.entries(stock)
    .filter(([, insumo]) => !insumo.clave && insumo.destino === 'proximo' && insumo.cantidad > 0)
    .map(([insumoId, { cantidad }]) => ({ insumoId, cantidad }));
}

// Costo de los insumos que se fueron en lo vendido.
export function costoDeLoVendido(consumo, insumos) {
  let total = 0;
  for (const [insumoId, cantidad] of Object.entries(consumo)) {
    total += cantidad * (insumos[insumoId]?.costo ?? 0);
  }
  return Math.round(total);
}

// Cuánto dejó cada producto: [{ productoId, nombre, unidades, vendido, costo, ganancia }], del que más
// dejó al que menos. ganancia = vendido − costo de los insumos, sin contar mermas.
// Solo cuenta las ventas pagadas, así "vendido" suma lo mismo que el total del cierre.
// Se guarda en el cierre (campo "porProducto"): si después cambia un costo, este evento no se altera.
// PROVISORIO: este cálculo le toca a Simon. Cuando exista el suyo, Cierre usa ese y este se borra.
export function resultadoPorProducto(ventas, productos, insumos) {
  const porId = {};
  for (const venta of ventas) {
    if (venta.anulada || venta.pagado === false) continue;
    for (const { productoId, cantidad, precio } of venta.items) {
      const producto = productos.find((p) => p.id === productoId);
      const costoUnidad = (producto?.insumos ?? [])
        .reduce((suma, insumo) => suma + insumo.cantidad * (insumos[insumo.insumoId]?.costo ?? 0), 0);
      porId[productoId] ??= { productoId, nombre: producto?.nombre ?? 'Producto sin datos', unidades: 0, vendido: 0, costo: 0 };
      porId[productoId].unidades += cantidad;
      porId[productoId].vendido += cantidad * precio;
      porId[productoId].costo += cantidad * costoUnidad;
    }
  }
  return Object.values(porId)
    .map((p) => ({ ...p, costo: Math.round(p.costo), ganancia: p.vendido - Math.round(p.costo) }))
    .sort((a, b) => b.ganancia - a.ganancia);
}

// Ganancia del evento antes de gastos fijos (permiso, gas, sueldos):
// ventas − costo de lo vendido − costo de las mermas.
export function gananciaDelEvento(totalVendido, costoVendido, mermas) {
  const costoMermas = mermas.reduce((suma, merma) => suma + merma.costoMerma, 0);
  return { costoMermas, ganancia: totalVendido - costoVendido - costoMermas };
}
