// Evento en curso: datos de prueba y lo que pasa durante el evento.
// Responsable: Persona 3 (Matias). Lo usan Caja, Cocina y Cierre.
//
// Firebase todavía no está conectado: todo vive en memoria y se pierde al recargar.
// Cuando exista js/datos.js, los datos de prueba se reemplazan por lo que venga de Firestore.

// ---------- Datos de prueba (después vendrán de Firestore) ----------

// Insumos cargados al camión para el evento (stock inicial).
export const stock = {
  panCompleto: { nombre: 'Pan de completo', unidad: 'unid.', cantidad: 30 },
  vienesa: { nombre: 'Vienesa', unidad: 'unid.', cantidad: 30 },
  panFrica: { nombre: 'Pan frica', unidad: 'unid.', cantidad: 40 },
  jamon: { nombre: 'Jamón laminado', unidad: 'lámina', cantidad: 30 },
  porotosVerdes: { nombre: 'Porotos verdes', unidad: 'g', cantidad: 800 },
  ajiVerde: { nombre: 'Ají verde', unidad: 'g', cantidad: 200 },
  masaEmpanada: { nombre: 'Masa de empanada', unidad: 'unid.', cantidad: 40 },
  quesoRallado: { nombre: 'Queso para empanada', unidad: 'g', cantidad: 2500 },
  carneMechada: { nombre: 'Carne mechada', unidad: 'g', cantidad: 1500 },
  oregano: { nombre: 'Orégano', unidad: 'g', cantidad: 50 },
  carne: { nombre: 'Carne churrasco', unidad: 'g', cantidad: 1800 },
  palta: { nombre: 'Palta', unidad: 'g', cantidad: 1500 },
  tomate: { nombre: 'Tomate', unidad: 'g', cantidad: 1200 },
  mayonesa: { nombre: 'Mayonesa', unidad: 'g', cantidad: 800 },
  papas: { nombre: 'Papas', unidad: 'g', cantidad: 4000 },
  panHamburguesa: { nombre: 'Pan de hamburguesa', unidad: 'unid.', cantidad: 20 },
  hamburguesa: { nombre: 'Hamburguesa (carne)', unidad: 'unid.', cantidad: 20 },
  queso: { nombre: 'Queso laminado', unidad: 'lámina', cantidad: 50 },
  lechuga: { nombre: 'Lechuga', unidad: 'g', cantidad: 600 },
  frambuesa: { nombre: 'Frambuesa', unidad: 'g', cantidad: 1500 },
  frutilla: { nombre: 'Frutilla', unidad: 'g', cantidad: 2000 },
  naranja: { nombre: 'Naranja', unidad: 'g', cantidad: 3000 },
  mango: { nombre: 'Mango', unidad: 'g', cantidad: 1500 },
  pina: { nombre: 'Piña', unidad: 'g', cantidad: 1500 },
  azucar: { nombre: 'Azúcar', unidad: 'g', cantidad: 1000 },
  vaso: { nombre: 'Vaso de jugo', unidad: 'unid.', cantidad: 50 },
  bolsaTe: { nombre: 'Bolsita de té', unidad: 'unid.', cantidad: 30 },
  cafe: { nombre: 'Café instantáneo', unidad: 'g', cantidad: 100 },
  vasoCaliente: { nombre: 'Vaso para bebida caliente', unidad: 'unid.', cantidad: 40 },
};

// Bebidas envasadas (lata o botella): cada una es un producto con su propio stock.
// Kem tiene pocas unidades a propósito, para ver cómo se agota.
const BEBIDAS_ENVASADAS = [
  { id: 'coca', nombre: 'Coca-Cola', unidades: 24, precioBase: 1200, precio: 1500 },
  { id: 'coca-zero', nombre: 'Coca-Cola Zero', unidades: 12, precioBase: 1200, precio: 1500 },
  { id: 'sprite', nombre: 'Sprite', unidades: 12, precioBase: 1200, precio: 1500 },
  { id: 'sprite-zero', nombre: 'Sprite Zero', unidades: 6, precioBase: 1200, precio: 1500 },
  { id: 'fanta', nombre: 'Fanta', unidades: 12, precioBase: 1200, precio: 1500 },
  { id: 'kem', nombre: 'Kem', unidades: 3, precioBase: 1200, precio: 1500 },
  { id: 'pap', nombre: 'Pap', unidades: 6, precioBase: 1200, precio: 1500 },
  { id: 'agua-sin-gas', nombre: 'Agua Benedictino sin gas', unidades: 12, precioBase: 1000, precio: 1200 },
  { id: 'agua-con-gas', nombre: 'Agua Benedictino con gas', unidades: 12, precioBase: 1000, precio: 1200 },
  { id: 'red-bull', nombre: 'Red Bull', unidades: 8, precioBase: 2200, precio: 2500 },
  { id: 'monster', nombre: 'Monster', unidades: 8, precioBase: 2500, precio: 2800 },
];
for (const bebida of BEBIDAS_ENVASADAS) {
  stock[`envase-${bebida.id}`] = {
    nombre: bebida.nombre, unidad: 'unid.', cantidad: bebida.unidades,
    costo: Math.round(bebida.precioBase / 2), clave: false, destino: 'proximo',
  };
}

// Datos de cada insumo que vendrán de Inventario (Simon):
// - costo: pesos por unidad (por gramo si la unidad es "g").
// - clave: perecible o caro; solo estos se cuentan al cierre.
// - destino: qué pasa si sobra: "bota" (se bota) o "proximo" (sirve para el próximo evento).
// - duraDias: (opcional) cuántos días dura si se guarda.
const DATOS_INSUMO = {
  panCompleto: { costo: 150, clave: false, destino: 'proximo', duraDias: 2 },
  vienesa: { costo: 250, clave: true, destino: 'proximo', duraDias: 5 },
  panFrica: { costo: 200, clave: false, destino: 'proximo', duraDias: 2 },
  jamon: { costo: 120, clave: true, destino: 'proximo', duraDias: 4 },
  porotosVerdes: { costo: 4, clave: true, destino: 'bota' },
  ajiVerde: { costo: 5, clave: false, destino: 'proximo', duraDias: 5 },
  masaEmpanada: { costo: 150, clave: true, destino: 'proximo', duraDias: 3 },
  quesoRallado: { costo: 9, clave: true, destino: 'proximo', duraDias: 7 },
  carneMechada: { costo: 12, clave: true, destino: 'proximo', duraDias: 3 },
  oregano: { costo: 20, clave: false, destino: 'proximo' },
  carne: { costo: 12, clave: true, destino: 'proximo', duraDias: 2 },
  palta: { costo: 6, clave: true, destino: 'bota' },
  tomate: { costo: 2, clave: true, destino: 'bota' },
  mayonesa: { costo: 4, clave: false, destino: 'proximo', duraDias: 3 },
  papas: { costo: 1.2, clave: false, destino: 'proximo', duraDias: 10 },
  panHamburguesa: { costo: 250, clave: false, destino: 'proximo', duraDias: 2 },
  hamburguesa: { costo: 600, clave: true, destino: 'proximo', duraDias: 30 },
  queso: { costo: 150, clave: true, destino: 'proximo', duraDias: 7 },
  lechuga: { costo: 3, clave: true, destino: 'bota' },
  frambuesa: { costo: 8, clave: true, destino: 'bota' },
  frutilla: { costo: 4, clave: true, destino: 'bota' },
  naranja: { costo: 1.5, clave: true, destino: 'proximo', duraDias: 7 },
  mango: { costo: 3, clave: true, destino: 'proximo', duraDias: 3 },
  pina: { costo: 2.5, clave: true, destino: 'proximo', duraDias: 3 },
  azucar: { costo: 1.2, clave: false, destino: 'proximo' },
  vaso: { costo: 60, clave: false, destino: 'proximo' },
  bolsaTe: { costo: 50, clave: false, destino: 'proximo' },
  cafe: { costo: 30, clave: false, destino: 'proximo' },
  vasoCaliente: { costo: 80, clave: false, destino: 'proximo' },
};
for (const [insumoId, datos] of Object.entries(DATOS_INSUMO)) {
  Object.assign(stock[insumoId], datos);
}

// Jugo natural: 200 g de fruta + 15 g de azúcar + 1 vaso. La naranja lleva más fruta y sin azúcar.
function recetaJugo(fruta, gramos = 200, azucar = 15) {
  const insumos = [{ insumoId: fruta, cantidad: gramos }, { insumoId: 'vaso', cantidad: 1 }];
  if (azucar > 0) insumos.push({ insumoId: 'azucar', cantidad: azucar });
  return insumos;
}

// Recetas: cuánto de cada insumo lleva una unidad del producto.
// "categoria" agrupa los botones en Caja (Comida, Papas, Bebidas, Jugos naturales).
export const productos = [
  {
    id: 'completo-italiano', categoria: 'Comida', nombre: 'Completo italiano', precioBase: 2500,
    insumos: [
      { insumoId: 'panCompleto', cantidad: 1 }, { insumoId: 'vienesa', cantidad: 1 },
      { insumoId: 'palta', cantidad: 40 }, { insumoId: 'tomate', cantidad: 30 },
      { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  {
    id: 'churrasco-italiano', categoria: 'Comida', nombre: 'Churrasco italiano', precioBase: 5500,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'carne', cantidad: 120 },
      { insumoId: 'palta', cantidad: 50 }, { insumoId: 'tomate', cantidad: 40 },
      { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  {
    id: 'hamburguesa', categoria: 'Comida', nombre: 'Hamburguesa', precioBase: 4500,
    insumos: [
      { insumoId: 'panHamburguesa', cantidad: 1 }, { insumoId: 'hamburguesa', cantidad: 1 },
      { insumoId: 'queso', cantidad: 1 }, { insumoId: 'tomate', cantidad: 30 },
      { insumoId: 'lechuga', cantidad: 20 }, { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  {
    id: 'barros-jarpa', categoria: 'Comida', nombre: 'Barros Jarpa', precioBase: 4000,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'jamon', cantidad: 2 },
      { insumoId: 'queso', cantidad: 2 },
    ],
  },
  {
    id: 'barros-luco', categoria: 'Comida', nombre: 'Barros Luco', precioBase: 5000,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'carne', cantidad: 120 },
      { insumoId: 'queso', cantidad: 2 },
    ],
  },
  {
    id: 'chacarero', categoria: 'Comida', nombre: 'Chacarero', precioBase: 5500,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'carne', cantidad: 120 },
      { insumoId: 'porotosVerdes', cantidad: 50 }, { insumoId: 'tomate', cantidad: 40 },
      { insumoId: 'ajiVerde', cantidad: 10 }, { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  {
    id: 'empanada-queso', categoria: 'Empanadas', nombre: 'Empanada de queso', precioBase: 2000,
    insumos: [{ insumoId: 'masaEmpanada', cantidad: 1 }, { insumoId: 'quesoRallado', cantidad: 80 }],
  },
  {
    id: 'empanada-mechada-queso', categoria: 'Empanadas', nombre: 'Empanada mechada queso', precioBase: 2800,
    insumos: [
      { insumoId: 'masaEmpanada', cantidad: 1 }, { insumoId: 'carneMechada', cantidad: 70 },
      { insumoId: 'quesoRallado', cantidad: 40 },
    ],
  },
  {
    id: 'empanada-napolitana', categoria: 'Empanadas', nombre: 'Empanada napolitana', precioBase: 2500,
    insumos: [
      { insumoId: 'masaEmpanada', cantidad: 1 }, { insumoId: 'quesoRallado', cantidad: 50 },
      { insumoId: 'jamon', cantidad: 1 }, { insumoId: 'tomate', cantidad: 30 },
      { insumoId: 'oregano', cantidad: 1 },
    ],
  },
  { id: 'papas-chicas', categoria: 'Papas', nombre: 'Papas fritas chicas', precioBase: 1500, insumos: [{ insumoId: 'papas', cantidad: 150 }] },
  { id: 'papas-medianas', categoria: 'Papas', nombre: 'Papas fritas medianas', precioBase: 2000, insumos: [{ insumoId: 'papas', cantidad: 250 }] },
  { id: 'papas-grandes', categoria: 'Papas', nombre: 'Papas fritas grandes', precioBase: 2800, insumos: [{ insumoId: 'papas', cantidad: 400 }] },
  ...BEBIDAS_ENVASADAS.map((bebida) => ({
    id: `bebida-${bebida.id}`, categoria: 'Bebidas', nombre: bebida.nombre, precioBase: bebida.precioBase,
    insumos: [{ insumoId: `envase-${bebida.id}`, cantidad: 1 }],
  })),
  {
    id: 'te', categoria: 'Bebidas', nombre: 'Té', precioBase: 800,
    insumos: [{ insumoId: 'bolsaTe', cantidad: 1 }, { insumoId: 'vasoCaliente', cantidad: 1 }, { insumoId: 'azucar', cantidad: 10 }],
  },
  {
    id: 'cafe', categoria: 'Bebidas', nombre: 'Café', precioBase: 1200,
    insumos: [{ insumoId: 'cafe', cantidad: 3 }, { insumoId: 'vasoCaliente', cantidad: 1 }, { insumoId: 'azucar', cantidad: 10 }],
  },
  { id: 'jugo-frambuesa', categoria: 'Jugos naturales',nombre: 'Jugo de frambuesa', precioBase: 2500, insumos: recetaJugo('frambuesa') },
  { id: 'jugo-frutilla', categoria: 'Jugos naturales',nombre: 'Jugo de frutilla', precioBase: 2500, insumos: recetaJugo('frutilla') },
  { id: 'jugo-naranja', categoria: 'Jugos naturales',nombre: 'Jugo de naranja', precioBase: 2500, insumos: recetaJugo('naranja', 300, 0) },
  { id: 'jugo-mango', categoria: 'Jugos naturales',nombre: 'Jugo de mango', precioBase: 2500, insumos: recetaJugo('mango') },
  { id: 'jugo-pina', categoria: 'Jugos naturales',nombre: 'Jugo de piña', precioBase: 2500, insumos: recetaJugo('pina') },
];

// ---------- SIMULADO: tiempo de preparación (después lo pondrá Simon en Menú) ----------
// Minutos que demora en prepararse una unidad de cada producto. Cocina lo usa para la
// espera estimada y para saber cuándo entra a la cola un pedido de WhatsApp con hora.
// Propuesta para Simon: un campo "minutosPreparacion" en cada producto. Mientras no
// exista, cada producto toma el tiempo de su categoría.
const MINUTOS_PREPARACION_PRUEBA = {
  Comida: 8, Empanadas: 4, Papas: 6, Bebidas: 1, 'Jugos naturales': 3,
};
for (const producto of productos) {
  producto.minutosPreparacion ??= MINUTOS_PREPARACION_PRUEBA[producto.categoria] ?? 5;
}

// Evento en curso. Caja cobra el precio del evento, no el precio base.
// La fecha y el horario los pondrá Vicente desde el Calendario (campos fecha, horaInicio, horaFin).
// En los datos de prueba el evento es hoy, para poder iniciarlo sin aviso.
export function fechaDeHoy() {
  const hoy = new Date();
  const dosDigitos = (numero) => String(numero).padStart(2, '0');
  return `${hoy.getFullYear()}-${dosDigitos(hoy.getMonth() + 1)}-${dosDigitos(hoy.getDate())}`;
}

export const evento = {
  id: 'evento-prueba',
  tipo: 'Feria',
  fecha: fechaDeHoy(),
  horaInicio: '12:00',
  horaFin: '18:00',
  productos: [
    { productoId: 'completo-italiano', precio: 2800 },
    { productoId: 'churrasco-italiano', precio: 5900 },
    { productoId: 'hamburguesa', precio: 4900 },
    { productoId: 'barros-jarpa', precio: 4400 },
    { productoId: 'barros-luco', precio: 5400 },
    { productoId: 'chacarero', precio: 5900 },
    { productoId: 'empanada-queso', precio: 2200 },
    { productoId: 'empanada-mechada-queso', precio: 3000 },
    { productoId: 'empanada-napolitana', precio: 2800 },
    { productoId: 'papas-chicas', precio: 1500 },
    { productoId: 'papas-medianas', precio: 2000 },
    { productoId: 'papas-grandes', precio: 3000 },
    ...BEBIDAS_ENVASADAS.map((bebida) => ({ productoId: `bebida-${bebida.id}`, precio: bebida.precio })),
    { productoId: 'te', precio: 1000 },
    { productoId: 'cafe', precio: 1500 },
    { productoId: 'jugo-frambuesa', precio: 2800 },
    { productoId: 'jugo-frutilla', precio: 2800 },
    { productoId: 'jugo-naranja', precio: 2800 },
    { productoId: 'jugo-mango', precio: 2800 },
    { productoId: 'jugo-pina', precio: 2800 },
  ],
};

// Stock inicial del evento (la "carga confirmada" que hará Simon en Inventario).
// Se copia antes de vender: la merma operacional parte de este número.
export const stockInicial = Object.fromEntries(
  Object.entries(stock).map(([insumoId, insumo]) => [insumoId, insumo.cantidad]),
);

// Bodega: lo que vuelve del camión al cierre porque sirve para el próximo evento.
export const bodega = {};

// ---------- Versiones de prueba de las funciones de Simon (js/logica/stock.js) ----------
// Cuando existan las de Simon se borran estas y se importan las suyas.

// Recibe el producto completo (con su receta) y cuántas unidades se vendieron.
export function descontarPorReceta(producto, cantidad) {
  for (const insumo of producto.insumos) {
    const enStock = stock[insumo.insumoId];
    enStock.cantidad = Math.max(0, enStock.cantidad - insumo.cantidad * cantidad);
  }
}

// Lo contrario de descontarPorReceta: devuelve al camión los insumos de un pedido que no se entregó
// (WhatsApp "No vino"). No se usa en "No llegó": ahí el cliente ya se llevó la comida.
export function devolverPorReceta(producto, cantidad) {
  for (const insumo of producto.insumos) {
    stock[insumo.insumoId].cantidad += insumo.cantidad * cantidad;
  }
}

// Suma a la bodega lo que sobró y sirve para el próximo evento.
export function agregarStock(insumoId, cantidad) {
  bodega[insumoId] = (bodega[insumoId] ?? 0) + cantidad;
}


// ---------- Lo que pasa durante el evento ----------

export const MEDIOS_PAGO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

// Ventas registradas (cada venta es también un pedido):
// { eventoId, hora, numero, canal, nombre, telefono, retiro, items, total, medioPago, pagado, verificada, anulada, listo }
// - canal: "ventanilla" o "whatsapp". telefono y retiro solo en WhatsApp (retiro null = lo antes posible).
// - pagado: false si es un pedido de WhatsApp "por pagar" (medioPago queda null hasta que pague).
// "verificada" solo importa en transferencias (true cuando el cajero ve que llegó el dinero).
// "anulada" = true si la transferencia no llegó o el cliente de WhatsApp no vino: la venta no cuenta en los totales.
// "listo" = hora en que Cocina lo terminó (null mientras está en la cola).
export const ventas = [];

// Caja del evento: sencillo con que se partió y si el evento ya se cerró.
// "ultimoNumero" es el número del último pedido (cada evento parte de 1).
export const cajaEvento = { iniciado: false, sencilloInicial: 0, cerrado: false, cierre: null, ultimoNumero: 0 };

// Para mostrar texto escrito por el cajero (ej: nombre del cliente) sin romper la página.
export function escaparHtml(texto) {
  return String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Demanda que no se pudo atender (la usa Vicente para corregir la sugerencia de carga):
// - noAtendidos: cada vez que se tocó un producto agotado: { eventoId, productoId, hora }
// - agotamientos: a qué hora se agotó cada producto: { productoId: hora }
export const noAtendidos = [];
export const agotamientos = {};

// Incidentes grandes durante la atención (opcional): { eventoId, insumoId, cantidad, motivo, hora }.
// Lo perdido se descuenta del stock al tiro; en el Cierre ya forma parte de la merma operacional.
export const incidentes = [];

export function registrarIncidente(eventoId, insumoId, cantidad, motivo) {
  const enStock = stock[insumoId];
  const perdido = Math.min(cantidad, enStock.cantidad);  // no se puede perder más de lo que hay
  enStock.cantidad -= perdido;
  const incidente = { eventoId, insumoId, cantidad: perdido, motivo, hora: new Date().toISOString() };
  incidentes.push(incidente);
  return incidente;
}

// Cuántas unidades se pueden hacer de un producto con lo que queda en el camión.
// Manda el insumo que alcanza para menos (si no hay palta, no hay completo).
export function unidadesQueAlcanzan(producto) {
  return Math.min(...producto.insumos.map((insumo) => Math.floor(stock[insumo.insumoId].cantidad / insumo.cantidad)));
}

// Después de cada venta: anota la hora en que se agotó cada producto (solo la primera vez).
// La usan Caja y el simulador de clientes.
export function registrarAgotamientos() {
  const ahora = new Date().toISOString();
  for (const { productoId } of evento.productos) {
    const producto = productos.find((p) => p.id === productoId);
    if (!agotamientos[productoId] && unidadesQueAlcanzan(producto) <= 0) {
      agotamientos[productoId] = ahora;
    }
  }
}

// ---------- WhatsApp (sin API: solo abre el chat con el mensaje escrito) ----------

// "9 1234 5678" → "56912345678" (formato que pide wa.me).
export function telefonoParaWhatsApp(telefono) {
  const digitos = telefono.replace(/\D/g, '');
  if (digitos.length === 9 && digitos.startsWith('9')) return `56${digitos}`;
  if (digitos.length === 8) return `569${digitos}`;
  return digitos;
}

export function linkWhatsApp(telefono, texto) {
  return `https://wa.me/${telefonoParaWhatsApp(telefono)}?text=${encodeURIComponent(texto)}`;
}

// Mensaje "tu pedido está listo" (botón "Avisar listo" de Cocina y Caja).
export function linkAvisarListo(venta) {
  const pago = venta.pagado ? '' : ` Recuerda que está por pagar: ${formatoPesos(venta.total)}.`;
  return linkWhatsApp(venta.telefono, `¡Hola ${venta.nombre}! Tu pedido #${venta.numero} ya está listo para retirar.${pago} ¡Te esperamos!`);
}

// Historial: cada evento cerrado entra aquí (después lo leerá Vicente en Reportes).
export const cierres = [];

// Deja todo listo para un evento nuevo: guarda el cierre en el historial, borra las
// ventas y la caja, y vuelve a cargar el stock de prueba.
// En la app real, el evento nuevo vendrá del Calendario y la carga de Inventario.
export function empezarNuevoEvento() {
  if (cajaEvento.cierre) cierres.push(cajaEvento.cierre);
  ventas.length = 0;
  noAtendidos.length = 0;
  incidentes.length = 0;
  for (const productoId of Object.keys(agotamientos)) delete agotamientos[productoId];
  Object.assign(cajaEvento, { iniciado: false, sencilloInicial: 0, cerrado: false, cierre: null, ultimoNumero: 0 });
  for (const [insumoId, cantidad] of Object.entries(stockInicial)) {
    stock[insumoId].cantidad = cantidad;
  }
  evento.id = `evento-prueba-${cierres.length + 1}`;
}

// 9990 → "$9.990"
export function formatoPesos(monto) {
  const signo = monto < 0 ? '-' : '';
  return signo + '$' + Math.round(Math.abs(monto)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
