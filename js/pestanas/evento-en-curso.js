// Evento en curso: el evento del Calendario que se está atendiendo y lo que pasa durante él.
// Responsable: Persona 3 (Matias). Lo usan Caja, Cocina y Cierre.
//
// Aquí vive en memoria; evento-guardado.js lo guarda y lo recupera si se recarga la página.
// Nada de esto es de prueba: el evento viene del Calendario (Vicente), los productos e insumos del
// Menú y el stock del camión de "Confirmar carga" en Inventario (Simon).

import { descontarPorReceta } from '../logica/stock.js';
import { leerMenu } from './menu-datos.js';

// ---------- Menú: productos (con su receta) e insumos ----------

export const productos = [];
export const insumos = {};  // { insumoId: { nombre, unidad, costo, clave, destino, duraDias } }

// Lee el Menú. Se llama antes de elegir o recuperar un evento, porque su stock usa las recetas.
export async function cargarMenu() {
  const menu = await leerMenu();
  productos.splice(0, productos.length, ...menu.productos);
  for (const insumoId of Object.keys(insumos)) delete insumos[insumoId];
  for (const insumo of menu.insumos) insumos[insumo.id] = insumo;
}

// Insumo por su id. Si se borró del Inventario después de cargar el camión, igual vuelve a bodega.
export function buscarInsumo(insumoId) {
  return insumos[insumoId]
    ?? { nombre: 'Insumo sin datos', unidad: 'unid.', costo: 0, clave: false, destino: 'proximo' };
}

// Producto por su id. Si ya no existe (ej: se borró del menú después de crear el evento) se devuelve
// uno sin receta: se puede vender igual al precio del evento, pero no descuenta insumos.
export function buscarProducto(productoId) {
  return productos.find((producto) => producto.id === productoId)
    ?? { id: productoId, nombre: 'Producto sin datos', categoria: 'Otros', insumos: [], sinDatos: true };
}

// ---------- Evento en curso (lo crea Vicente en el Calendario) ----------

// Caja cobra el precio del evento, no el precio base. Parte vacío: Caja lo elige al entrar.
const EVENTO_VACIO = { id: null, tipo: '', productos: [] };
export const evento = { ...EVENTO_VACIO };

// Deja este evento como el que se va a atender (null = ninguno). Se guarda una copia, así un cambio
// en el Calendario no altera los precios de un evento que ya partió.
export function usarEvento(datos) {
  for (const campo of Object.keys(evento)) delete evento[campo];
  Object.assign(evento, structuredClone(datos ?? EVENTO_VACIO));
  recalcularStock();
}

// ---------- Stock del camión (lo confirma Simon en Inventario) ----------

// Lo que se cargó: { insumoId: cantidad }. La merma operacional parte de este número.
export const stockInicial = {};
// Lo que va quedando: { insumoId: { nombre, unidad, costo, clave, destino, cantidad } }.
export const stock = {};

// Sin carga confirmada no se sabe qué hay en el camión: se puede vender, pero sin control de stock.
export function hayCarga() {
  return Boolean(evento.cargaConfirmadaEn && evento.stockInicial);
}

// ¿Los insumos de esta venta volvieron al camión? Solo si el cliente no vino y no se alcanzó a cocinar.
// - Ya estaba lista: la comida está hecha, el pan y las papas no se pueden volver a usar.
// - "No llegó" (transferencia, queda pagada): el cliente se llevó la comida.
export function volvioAlCamion(venta) {
  return Boolean(venta.anulada && !venta.pagado && !venta.listo);
}

// Calcula lo que queda en el camión: lo cargado − lo vendido − los incidentes.
// Se usa al elegir un evento, al recuperarlo después de recargar y si la carga cambia.
export function recalcularStock() {
  for (const insumoId of Object.keys(stock)) delete stock[insumoId];
  for (const insumoId of Object.keys(stockInicial)) delete stockInicial[insumoId];
  if (!hayCarga()) return;

  // Un insumo de las recetas que no está en la carga no se subió al camión: queda en 0.
  for (const { productoId } of evento.productos) {
    for (const { insumoId } of buscarProducto(productoId).insumos) stockInicial[insumoId] = 0;
  }
  Object.assign(stockInicial, evento.stockInicial);
  for (const [insumoId, cantidad] of Object.entries(stockInicial)) {
    stock[insumoId] = { ...buscarInsumo(insumoId), cantidad };
  }
  for (const venta of ventas) {
    if (volvioAlCamion(venta)) continue;
    for (const item of venta.items) descontarPorReceta(buscarProducto(item.productoId), item.cantidad, stock);
  }
  for (const { insumoId, cantidad } of incidentes) {
    if (stock[insumoId]) stock[insumoId].cantidad = Math.max(0, stock[insumoId].cantidad - cantidad);
  }
}

// ---------- Lo que pasa durante el evento ----------

export const MEDIOS_PAGO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

// Id único de cada venta, no atendido e incidente, p. ej. "venta-lq3x9k2a-4f7h1c". Con él se juntan bien
// los cambios de dos celulares (Caja y Cocina) cuando el evento se guarde en la cuenta del dueño.
export function crearId(prefijo) {
  return `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// Ventas registradas (cada venta es también un pedido):
// { id, eventoId, hora, numero, canal, nombre, telefono, retiro, items, total, medioPago, pagado, verificada, anulada, listo }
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

// Aviso de Caja, Cocina y Cierre cuando no se pudo leer el evento o el Menú (ej: con la cuenta del
// dueño y sin internet). Sin él parecería que no hay un evento en curso.
// Cada pantalla vuelve a leer cuando se toca el botón "reintentar".
export function tarjetaSinDatosDelEvento() {
  return `
    <section class="tarjeta error-pantalla" role="alert">
      <h2>No se pudo abrir el evento</h2>
      <p>No se pudieron leer los datos. No se borró nada. Revisa si hay internet y vuelve a intentarlo.</p>
      <button class="boton" type="button" data-accion="reintentar">Reintentar</button>
    </section>`;
}

// Demanda que no se pudo atender (la usa Vicente para corregir la sugerencia de carga):
// - noAtendidos: cada vez que se tocó un producto agotado: { id, eventoId, productoId, hora }
// - agotamientos: a qué hora se agotó cada producto: { productoId: hora }
export const noAtendidos = [];
export const agotamientos = {};

// Incidentes grandes durante la atención (opcional): { id, eventoId, insumoId, cantidad, motivo, hora }.
// Lo perdido se descuenta del stock al tiro; en el Cierre ya forma parte de la merma operacional.
export const incidentes = [];

export function registrarIncidente(eventoId, insumoId, cantidad, motivo) {
  const enStock = stock[insumoId];
  const perdido = Math.min(cantidad, enStock.cantidad);  // no se puede perder más de lo que hay
  enStock.cantidad -= perdido;
  const incidente = {
    id: crearId('incidente'), eventoId, insumoId, cantidad: perdido, motivo, hora: new Date().toISOString(),
  };
  incidentes.push(incidente);
  return incidente;
}

// Cuántas unidades se pueden hacer de un producto con lo que queda en el camión.
// Manda el insumo que alcanza para menos (si no hay palta, no hay completo).
// "ocupado" es lo que ya se apartó de cada insumo (ej: el pedido que se está armando).
// Sin carga confirmada no hay stock que controlar: alcanza para infinitas.
export function unidadesQueAlcanzan(producto, ocupado = {}) {
  const controlados = producto.insumos.filter((insumo) => stock[insumo.insumoId]);
  // El 0,000001 corrige los decimales: en JavaScript 0,3 / 0,1 da 2,9999..., y son 3 unidades.
  return Math.min(...controlados.map((insumo) => (
    Math.floor((stock[insumo.insumoId].cantidad - (ocupado[insumo.insumoId] ?? 0)) / insumo.cantidad + 1e-6)
  )));
}

// Después de cada venta: anota la hora en que se agotó cada producto (solo la primera vez).
// La usan Caja y el simulador de clientes.
export function registrarAgotamientos() {
  const ahora = new Date().toISOString();
  for (const { productoId } of evento.productos) {
    if (!agotamientos[productoId] && unidadesQueAlcanzan(buscarProducto(productoId)) <= 0) {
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

// Deja todo listo para un evento nuevo: guarda el cierre en el historial y borra las ventas y la caja.
// El evento nuevo lo elige Caja entre los del Calendario.
export function empezarNuevoEvento() {
  if (cajaEvento.cierre) cierres.push(cajaEvento.cierre);
  ventas.length = 0;
  noAtendidos.length = 0;
  incidentes.length = 0;
  for (const productoId of Object.keys(agotamientos)) delete agotamientos[productoId];
  Object.assign(cajaEvento, { iniciado: false, sencilloInicial: 0, cerrado: false, cierre: null, ultimoNumero: 0 });
  usarEvento(null);
}

// 9990 → "$9.990"
export function formatoPesos(monto) {
  const signo = monto < 0 ? '-' : '';
  return signo + '$' + Math.round(Math.abs(monto)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
