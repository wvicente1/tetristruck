// Cálculos de la cola de Cocina, sin pantalla (los usan Cocina y Caja).
// Responsable: Persona 3 (Matias).
//
// Son funciones que reciben los datos y devuelven un resultado, sin dibujar nada,
// para poder probarlas y explicarlas en la feria.
//
// Reglas (CLAUDE.md):
// - Una sola cola FIFO, venga el pedido por ventanilla o WhatsApp.
// - Un pedido de WhatsApp con hora de retiro entra a la cola unos minutos antes:
//   lo que demora en prepararse + un margen.
// - Espera estimada = pedidos en cola × tiempo promedio de preparación.

const MINUTOS_DE_MARGEN = 5;       // para que esté listo un poco antes de que llegue el cliente
const MINUTOS_SI_NO_SE_SABE = 5;   // si un producto no tiene tiempo de preparación
const UN_MINUTO = 60 * 1000;
const MEDIO_DIA = 12 * 60 * UN_MINUTO;

// Lo que demora un pedido: el producto más lento, porque en la cocina se preparan a la vez
// (unas papas y un completo salen juntos, no uno después del otro).
export function minutosPreparacionPedido(venta, productos) {
  const minutos = venta.items.map(({ productoId }) => {
    const producto = productos.find((p) => p.id === productoId);
    return producto?.minutosPreparacion ?? MINUTOS_SI_NO_SE_SABE;
  });
  return Math.max(0, ...minutos);
}

// Día y hora del retiro. El pedido solo guarda la hora ("00:15"), así que hay que deducir el día:
// es el mismo día en que se registró, salvo que esa hora haya quedado más de 12 horas atrás.
// - Registrado 23:30, retira 00:15 → es pasada la medianoche: día siguiente.
// - Registrado 13:30, retira 13:20 → la hora recién pasó: mismo día (hay que prepararlo ya).
export function fechaDeRetiro(venta) {
  const registrado = new Date(venta.hora);
  const [horas, minutos] = venta.retiro.split(':').map(Number);
  const retiro = new Date(registrado);
  retiro.setHours(horas, minutos, 0, 0);
  if (registrado - retiro > MEDIO_DIA) retiro.setDate(retiro.getDate() + 1);
  return retiro;
}

// ¿Se retira después de la medianoche del día en que se pidió? (Cocina lo muestra con una luna)
export function retiraManana(venta) {
  return Boolean(venta.retiro) && fechaDeRetiro(venta).toDateString() !== new Date(venta.hora).toDateString();
}

// Hora a la que el pedido entra a la cola de Cocina.
// - Ventanilla o WhatsApp "lo antes posible": al tiro, a la hora en que se registró.
// - WhatsApp con hora de retiro (ej: "13:30"): retiro − preparación − margen.
//   Si esa hora ya pasó cuando se registró, entra al tiro.
export function horaEntradaCola(venta, productos) {
  const registrado = new Date(venta.hora);
  if (!venta.retiro) return registrado;
  const retiro = fechaDeRetiro(venta);
  const anticipacion = minutosPreparacionPedido(venta, productos) + MINUTOS_DE_MARGEN;
  const entrada = new Date(retiro.getTime() - anticipacion * UN_MINUTO);
  return entrada > registrado ? entrada : registrado;
}

// Pedidos que todavía hay que preparar (no anulados ni listos), con su hora de entrada.
function pedidosPendientes(ventas, productos) {
  return ventas
    .map((venta, indice) => ({ venta, indice, entrada: horaEntradaCola(venta, productos) }))
    .filter(({ venta }) => !venta.anulada && !venta.listo);
}

// Primero el que entró antes a la cola; si entraron al mismo tiempo, el de número menor.
function porOrdenDeEntrada(a, b) {
  return a.entrada - b.entrada || a.venta.numero - b.venta.numero;
}

// La cola de Cocina: pedidos que ya entraron, en orden de llegada (FIFO).
export function pedidosEnCola(ventas, productos, ahora = new Date()) {
  return pedidosPendientes(ventas, productos)
    .filter(({ entrada }) => entrada <= ahora)
    .sort(porOrdenDeEntrada);
}

// Pedidos de WhatsApp con hora que todavía no entran a la cola (se muestran aparte).
export function pedidosProgramados(ventas, productos, ahora = new Date()) {
  return pedidosPendientes(ventas, productos)
    .filter(({ entrada }) => entrada > ahora)
    .sort(porOrdenDeEntrada);
}

// Promedio de minutos de preparación de los pedidos de la cola.
export function tiempoPromedioPreparacion(cola, productos) {
  if (cola.length === 0) return MINUTOS_SI_NO_SE_SABE;
  const suma = cola.reduce((total, { venta }) => total + minutosPreparacionPedido(venta, productos), 0);
  return suma / cola.length;
}

// Espera estimada en minutos = pedidos en cola × tiempo promedio de preparación.
export function esperaEstimada(ventas, productos, ahora = new Date()) {
  const cola = pedidosEnCola(ventas, productos, ahora);
  return Math.round(cola.length * tiempoPromedioPreparacion(cola, productos));
}

// Estadísticas del despacho, para el tablero de Cocina:
// - despachados: pedidos marcados listos.
// - promedioMinutos: cuánto se demoran en promedio, desde que entran a la cola hasta que están listos.
// - racha: cuántos de los últimos pedidos seguidos salieron a tiempo (antes de minutosATiempo).
export function estadisticasDespacho(ventas, productos, minutosATiempo) {
  const listos = ventas
    .filter((venta) => !venta.anulada && venta.listo)
    .map((venta) => (new Date(venta.listo) - horaEntradaCola(venta, productos)) / UN_MINUTO)
    .map((minutos) => Math.max(0, minutos));
  const promedioMinutos = listos.length
    ? Math.round(listos.reduce((total, minutos) => total + minutos, 0) / listos.length)
    : 0;
  // Las ventas están en orden de registro; la racha se cuenta desde el último listo hacia atrás.
  const ordenados = ventas
    .filter((venta) => !venta.anulada && venta.listo)
    .sort((a, b) => a.listo.localeCompare(b.listo));
  let racha = 0;
  for (let i = ordenados.length - 1; i >= 0; i -= 1) {
    const minutos = (new Date(ordenados[i].listo) - horaEntradaCola(ordenados[i], productos)) / UN_MINUTO;
    if (minutos >= minutosATiempo) break;
    racha += 1;
  }
  return { despachados: listos.length, promedioMinutos, racha };
}

// 0 → "sin espera", 12 → "~12 min"
export function textoEspera(minutos) {
  return minutos <= 0 ? 'sin espera' : `~${minutos} min`;
}
