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
    // Venta anulada: no cuenta como venta. Si fue "No vino", sus insumos volvieron al stock;
    // si fue "No llegó" (transferencia), el cliente se llevó la comida y aparece como merma.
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
  return stockInicial - consumido - sobranteContado;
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

// Ganancia del evento antes de gastos fijos (permiso, gas, sueldos):
// ventas − costo de lo vendido − costo de las mermas.
export function gananciaDelEvento(totalVendido, costoVendido, mermas) {
  const costoMermas = mermas.reduce((suma, merma) => suma + merma.costoMerma, 0);
  return { costoMermas, ganancia: totalVendido - costoVendido - costoMermas };
}
