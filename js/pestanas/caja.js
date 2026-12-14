// Pestaña Caja (modo operación).
// Responsable: Persona 3 (Matias).
//
// Venta rápida: el cajero toca productos, ve el total y cobra con un solo toque
// en el medio de pago. Al cobrar se descuentan los insumos según la receta.
//
// Antes de vender se inicia el evento con el sencillo (dinero para dar vuelto).
// Los datos del evento, el stock y las ventas están en evento-en-curso.js (los comparte con Cierre).

import { dibujoProducto } from './caja-dibujos.js';
import {
  stock, productos, evento, descontarPorReceta, devolverPorReceta, MEDIOS_PAGO, ventas, cajaEvento, formatoPesos,
  noAtendidos, agotamientos, escaparHtml,
  empezarNuevoEvento,
} from './evento-en-curso.js';

// ---------- Estado de la pantalla ----------

let pedido = {};                   // pedido actual: { productoId: cantidad }
const usosMedioPago = { efectivo: 0, tarjeta: 0, transferencia: 0 };
let medioElegido = null;           // medio de pago que tocó el cajero (null = el más usado)
let mensaje = '';                  // aviso de "venta registrada"
let avisoFlotante = '';            // aviso corto abajo (ej: "anotado como no atendido")
let canal = 'ventanilla';          // "ventanilla" o "whatsapp" (los de WhatsApp se ingresan a mano)
let cliente = { nombre: '', telefono: '', retiro: '' };  // retiro vacío = lo antes posible
let raiz = null;                   // elemento donde se dibuja la pestaña

// ---------- Cálculos ----------

function buscarProducto(productoId) {
  return productos.find((p) => p.id === productoId);
}

function precioEvento(productoId) {
  return evento.productos.find((p) => p.productoId === productoId).precio;
}

function totalPedido() {
  let total = 0;
  for (const [productoId, cantidad] of Object.entries(pedido)) {
    total += precioEvento(productoId) * cantidad;
  }
  return total;
}

// Cuánto de cada insumo ocupa el pedido actual, para no vender más de lo que hay.
function consumoDelPedido() {
  const consumo = {};
  for (const [productoId, cantidad] of Object.entries(pedido)) {
    for (const insumo of buscarProducto(productoId).insumos) {
      consumo[insumo.insumoId] = (consumo[insumo.insumoId] ?? 0) + insumo.cantidad * cantidad;
    }
  }
  return consumo;
}

// Cuántas unidades más se pueden hacer de este producto con lo que queda en el camión.
// Manda el insumo que alcanza para menos (si no hay palta, no hay completo).
// Con descontarPedido = true, también resta lo que ya está en el pedido actual.
function unidadesPosibles(producto, descontarPedido = true) {
  const consumo = descontarPedido ? consumoDelPedido() : {};
  return Math.min(...producto.insumos.map((insumo) => {
    const queda = stock[insumo.insumoId].cantidad - (consumo[insumo.insumoId] ?? 0);
    return Math.floor(queda / insumo.cantidad);
  }));
}

// ¿Alcanza el stock para agregar una unidad más de este producto al pedido?
function alcanzaParaUnaMas(producto) {
  return unidadesPosibles(producto) >= 1;
}

// Desde cuántas unidades se avisa "quedan pocos".
const AVISO_QUEDAN_POCOS = 5;

function noAtendidosDe(productoId) {
  return noAtendidos.filter((registro) => registro.productoId === productoId).length;
}

function horaCorta(fechaIso) {
  return new Date(fechaIso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
}

// Después de cada venta: anota la hora en que se agotó cada producto (solo la primera vez).
function registrarAgotamientos() {
  const ahora = new Date().toISOString();
  for (const { productoId } of evento.productos) {
    if (!agotamientos[productoId] && unidadesPosibles(buscarProducto(productoId), false) <= 0) {
      agotamientos[productoId] = ahora;
    }
  }
}

// El medio más usado queda destacado (si hay empate, gana el primero: efectivo).
function medioMasUsado() {
  let elegido = 'efectivo';
  for (const medio of Object.keys(MEDIOS_PAGO)) {
    if (usosMedioPago[medio] > usosMedioPago[elegido]) elegido = medio;
  }
  return elegido;
}

// Medio con que se va a cobrar: el que eligió el cajero o, si no eligió, el más usado.
function medioActual() {
  return medioElegido ?? medioMasUsado();
}

// ---------- Acciones de los botones ----------

function agregar(productoId) {
  if (!alcanzaParaUnaMas(buscarProducto(productoId))) return;
  pedido[productoId] = (pedido[productoId] ?? 0) + 1;
}

function quitar(productoId) {
  pedido[productoId] -= 1;
  if (pedido[productoId] <= 0) delete pedido[productoId];
}

// medio = "efectivo", "tarjeta", "transferencia" o "por-pagar" (solo WhatsApp).
function cobrar(medio) {
  const items = Object.entries(pedido).map(([productoId, cantidad]) => (
    { productoId, cantidad, precio: precioEvento(productoId) }
  ));
  if (items.length === 0) return;

  const esWhatsApp = canal === 'whatsapp';
  if (!cliente.nombre.trim()) {
    avisoFlotante = '✍️ Escribe el nombre del cliente para enviar el pedido';
    return;
  }
  if (esWhatsApp && !cliente.telefono.trim()) {
    avisoFlotante = '💬 Para un pedido de WhatsApp falta el teléfono';
    return;
  }

  for (const item of items) {
    descontarPorReceta(buscarProducto(item.productoId), item.cantidad);
  }
  registrarAgotamientos();

  const porPagar = medio === 'por-pagar';
  cajaEvento.ultimoNumero += 1;
  const venta = {
    eventoId: evento.id,
    hora: new Date().toISOString(),
    numero: cajaEvento.ultimoNumero,
    canal,
    nombre: cliente.nombre.trim(),
    telefono: esWhatsApp ? cliente.telefono.trim() : null,
    retiro: esWhatsApp ? (cliente.retiro || null) : null,  // null = lo antes posible
    items,
    total: totalPedido(),
    medioPago: porPagar ? null : medio,
    pagado: !porPagar,
    verificada: medio !== 'transferencia',  // las transferencias se verifican después
  };
  ventas.push(venta);
  if (!porPagar) usosMedioPago[medio] += 1;

  const quien = ` · ${escaparHtml(venta.nombre)}`;
  const como = porPagar ? 'por pagar' : `en ${MEDIOS_PAGO[medio].toLowerCase()}`;
  mensaje = `✅ Pedido #${venta.numero}${quien} · ${formatoPesos(venta.total)} ${como}.`;
  if (esWhatsApp) {
    mensaje += `<br><a class="boton caja-wsp" href="${linkWhatsApp(venta)}" target="_blank" rel="noopener">💬 Confirmar por WhatsApp</a>`;
  }

  // El próximo pedido parte limpio: ventanilla, sin cliente y con el medio más usado.
  pedido = {};
  medioElegido = null;
  canal = 'ventanilla';
  cliente = { nombre: '', telefono: '', retiro: '' };
  console.log('Venta guardada (en memoria):', venta);
}

// ---------- WhatsApp (sin API: solo abre el chat con el mensaje escrito) ----------

// "9 1234 5678" → "56912345678" (formato que pide wa.me).
function telefonoParaWhatsApp(telefono) {
  const digitos = telefono.replace(/\D/g, '');
  if (digitos.length === 9 && digitos.startsWith('9')) return `56${digitos}`;
  if (digitos.length === 8) return `569${digitos}`;
  return digitos;
}

function linkWhatsApp(venta) {
  const productosTexto = venta.items
    .map((item) => `- ${item.cantidad} ${buscarProducto(item.productoId).nombre}`)
    .join('\n');
  const texto = [
    `¡Hola ${venta.nombre}! Recibimos tu pedido #${venta.numero}:`,
    productosTexto,
    `Total: ${formatoPesos(venta.total)} (${venta.pagado ? 'pagado' : 'por pagar'})`,
    `Retiro: ${venta.retiro ? `a las ${venta.retiro}` : 'lo antes posible'}.`,
    '¡Gracias!',
  ].join('\n');
  return `https://wa.me/${telefonoParaWhatsApp(venta.telefono)}?text=${encodeURIComponent(texto)}`;
}

// Un pedido "por pagar" se paga después: queda con su medio y cuenta en la caja.
function pagarPedido(indice, medio) {
  const venta = ventas[indice];
  venta.medioPago = medio;
  venta.pagado = true;
  venta.verificada = medio !== 'transferencia';
  venta.horaPago = new Date().toISOString();
  usosMedioPago[medio] += 1;
  mensaje = `✅ Pedido #${venta.numero} pagado: ${formatoPesos(venta.total)} en ${MEDIOS_PAGO[medio].toLowerCase()}.`;
}

// El sencillo se escribe en pesos; si queda vacío se parte con $0.
function iniciarEvento() {
  const campo = raiz.querySelector('#caja-sencillo');
  cajaEvento.sencilloInicial = Math.max(0, Math.round(Number(campo.value) || 0));
  cajaEvento.iniciado = true;
  mensaje = `Evento iniciado con ${formatoPesos(cajaEvento.sencilloInicial)} de sencillo.`;
}

function verificarTransferencia(indice) {
  ventas[indice].verificada = true;
}

// Se anula la venta (la transferencia no llegó o el cliente de WhatsApp no vino)
// y los insumos vuelven al camión.
function anularVenta(indice, motivo) {
  const venta = ventas[indice];
  if (!confirm(`¿Anular el pedido #${venta.numero ?? ''} de ${formatoPesos(venta.total)}? ${motivo}`)) return;
  venta.anulada = true;
  for (const item of venta.items) {
    devolverPorReceta(buscarProducto(item.productoId), item.cantidad);
  }
  // Si con lo devuelto un producto vuelve a alcanzar, deja de estar agotado.
  for (const productoId of Object.keys(agotamientos)) {
    if (unidadesPosibles(buscarProducto(productoId), false) > 0) delete agotamientos[productoId];
  }
  mensaje = `❌ Venta anulada: ${formatoPesos(venta.total)}. Los productos volvieron al stock.`;
}

// Tocaron un producto agotado: no se vende, pero se anota como pedido no atendido.
function registrarNoAtendido(productoId) {
  noAtendidos.push({ eventoId: evento.id, productoId, hora: new Date().toISOString() });
  const producto = buscarProducto(productoId);
  avisoFlotante = `🙋 ${producto.nombre} agotado · anotado como pedido no atendido (${noAtendidosDe(productoId)})`;
}

// Aviso que aparece un momento abajo de la pantalla, donde está mirando el cajero.
function mostrarAvisoFlotante() {
  if (!avisoFlotante) return;
  const aviso = document.createElement('p');
  aviso.className = 'caja-flotante';
  aviso.setAttribute('role', 'status');
  aviso.textContent = avisoFlotante;
  raiz.appendChild(aviso);
  avisoFlotante = '';
  setTimeout(() => aviso.remove(), 2500);
}

function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-accion]');
  if (!boton) return;

  const { accion, id } = boton.dataset;
  if (accion === 'ver-pedido') {
    document.getElementById('caja-pedido').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  mensaje = '';
  if (accion === 'agregar') agregar(id);
  if (accion === 'no-atendido') registrarNoAtendido(id);
  if (accion === 'quitar') quitar(id);
  if (accion === 'vaciar') pedido = {};
  if (accion === 'elegir-medio') medioElegido = id;
  if (accion === 'cobrar') cobrar(medioActual());
  if (accion === 'iniciar') iniciarEvento();
  if (accion === 'verificar') verificarTransferencia(Number(id));
  if (accion === 'anular') anularVenta(Number(id), 'La transferencia no llegó.');
  if (accion === 'no-vino') anularVenta(Number(id), 'El cliente no vino ni pagó.');
  if (accion === 'pagar') {
    const [indice, medio] = id.split(':');
    pagarPedido(Number(indice), medio);
  }
  if (accion === 'canal') {
    canal = id;
    if (canal === 'ventanilla' && medioElegido === 'por-pagar') medioElegido = null;
  }
  if (accion === 'nuevo-evento') {
    empezarNuevoEvento();
    pedido = {};
  }
  dibujar();
  mostrarAvisoFlotante();
}

// ---------- Pantalla ----------

// Una sección por categoría, en este orden, con su emoji. Los colores están en ESTILOS.
const CATEGORIAS = [
  { nombre: 'Comida', emoji: '🍽️' },
  { nombre: 'Empanadas', emoji: '🥟' },
  { nombre: 'Papas', emoji: '🍟' },
  { nombre: 'Bebidas', emoji: '🥤' },
  { nombre: 'Jugos naturales', emoji: '🧃' },
];

// Imagen del producto: su dibujo (caja-dibujos.js) o, si no tiene, el emoji de su categoría.
function imagenDe(producto) {
  const categoria = CATEGORIAS.find((c) => c.nombre === producto.categoria);
  return dibujoProducto(producto.id) ?? categoria?.emoji ?? '🍽️';
}

// Un producto agotado se puede tocar igual: así se anota el pedido no atendido.
function dibujarBotonProducto({ productoId, precio }) {
  const producto = buscarProducto(productoId);
  const quedan = unidadesPosibles(producto);
  const agotado = quedan <= 0;
  const enPedido = pedido[productoId] ?? 0;
  const sinAtender = noAtendidosDe(productoId);
  let etiqueta = '';
  if (agotado && sinAtender > 0) etiqueta = `<span class="caja-quedan caja-quedan-agotado">🙋 ${sinAtender} sin atender</span>`;
  else if (!agotado && quedan <= AVISO_QUEDAN_POCOS) etiqueta = `<span class="caja-quedan">⚠️ Quedan ${quedan}</span>`;
  return `
    <button class="caja-producto ${agotado ? 'caja-agotado' : ''}" data-accion="${agotado ? 'no-atendido' : 'agregar'}"
      data-id="${productoId}">
      <span class="caja-emoji" aria-hidden="true">${imagenDe(producto)}</span>
      <span class="caja-nombre">${producto.nombre}</span>
      <strong class="caja-precio">${agotado ? 'Agotado' : formatoPesos(precio)}</strong>
      ${etiqueta}
      ${enPedido ? `<span class="caja-contador">${enPedido}</span>` : ''}
    </button>`;
}

// Arriba de los productos: qué se está acabando y qué ya se acabó (sin contar el pedido actual).
function dibujarAlertaStock() {
  const pocos = [];
  const agotados = [];
  for (const { productoId } of evento.productos) {
    const producto = buscarProducto(productoId);
    const quedan = unidadesPosibles(producto, false);
    if (quedan <= 0) agotados.push(`${producto.nombre}${agotamientos[productoId] ? ` (${horaCorta(agotamientos[productoId])})` : ''}`);
    else if (quedan <= AVISO_QUEDAN_POCOS) pocos.push(`${producto.nombre} (${quedan})`);
  }
  if (pocos.length === 0 && agotados.length === 0) return '';
  return `
    <section class="caja-stock-alerta" role="status">
      ${pocos.length ? `<p><strong>⚠️ Quedan pocos:</strong> ${pocos.join(', ')}</p>` : ''}
      ${agotados.length ? `<p><strong>⛔ Agotados:</strong> ${agotados.join(', ')}</p>` : ''}
    </section>`;
}

// Las categorías sin productos en el evento no se muestran.
function dibujarCategoria(categoria) {
  const delEvento = evento.productos.filter((p) => buscarProducto(p.productoId).categoria === categoria.nombre);
  if (delEvento.length === 0) return '';
  return `
    <section class="tarjeta caja-seccion" data-categoria="${categoria.nombre}">
      <h2 class="caja-categoria"><span aria-hidden="true">${categoria.emoji}</span> ${categoria.nombre}</h2>
      <div class="caja-productos">${delEvento.map(dibujarBotonProducto).join('')}</div>
    </section>`;
}

// Barra fija abajo con el total, para no tener que bajar hasta el pedido.
function dibujarBarraTotal() {
  const unidades = Object.values(pedido).reduce((suma, cantidad) => suma + cantidad, 0);
  if (unidades === 0) return '';
  return `
    <div class="caja-barra">
      <span class="caja-barra-texto">
        <small>${unidades} ${unidades === 1 ? 'producto' : 'productos'}</small>
        <strong>${formatoPesos(totalPedido())}</strong>
      </span>
      <button class="boton" data-accion="ver-pedido">Ver pedido ↓</button>
    </div>`;
}

function dibujarLineaPedido([productoId, cantidad]) {
  const producto = buscarProducto(productoId);
  return `
    <li class="caja-linea">
      <span>${producto.nombre}</span>
      <button class="boton boton-secundario caja-mini" data-accion="quitar" data-id="${productoId}" aria-label="Quitar uno">−</button>
      <span>${cantidad}</span>
      <button class="boton boton-secundario caja-mini" data-accion="agregar" data-id="${productoId}" aria-label="Agregar uno"
        ${alcanzaParaUnaMas(producto) ? '' : 'disabled'}>+</button>
      <span class="caja-subtotal">${formatoPesos(precioEvento(productoId) * cantidad)}</span>
    </li>`;
}

// Elegir el medio de pago no cobra: solo lo marca. El elegido queda en naranjo.
function dibujarBotonPago(medio) {
  const elegido = medio === medioActual();
  const nombre = medio === 'por-pagar' ? '⏳ Por pagar' : MEDIOS_PAGO[medio];
  return `<button class="boton ${elegido ? '' : 'boton-secundario'}" data-accion="elegir-medio" data-id="${medio}"
    aria-pressed="${elegido}">${elegido ? '✓ ' : ''}${nombre}</button>`;
}

// Los medios que se muestran: "Por pagar" solo existe para pedidos de WhatsApp.
function mediosDisponibles() {
  const medios = Object.keys(MEDIOS_PAGO);
  return canal === 'whatsapp' ? [...medios, 'por-pagar'] : medios;
}

// El botón que de verdad cobra: dice cuánto y con qué medio.
function dibujarBotonCobrar(hayPedido) {
  const medio = medioActual();
  let texto = 'Agrega productos para cobrar';
  if (hayPedido && medio === 'por-pagar') texto = `Enviar pedido de ${formatoPesos(totalPedido())} (por pagar)`;
  else if (hayPedido) texto = `Cobrar ${formatoPesos(totalPedido())} en ${MEDIOS_PAGO[medio].toLowerCase()}`;
  return `<button class="boton caja-cobrar" data-accion="cobrar" ${hayPedido ? '' : 'disabled'}>${texto}</button>`;
}

// Ventanilla o WhatsApp. En WhatsApp se piden nombre, teléfono y hora de retiro.
function dibujarCanal() {
  const botonCanal = (valor, texto) => `
    <button class="caja-canal-boton ${canal === valor ? 'caja-canal-activo' : ''}" data-accion="canal" data-id="${valor}"
      aria-pressed="${canal === valor}">${texto}</button>`;
  const datosWhatsApp = canal === 'whatsapp' ? `
    <label>Teléfono <input data-cliente="telefono" type="tel" inputmode="tel" placeholder="9 1234 5678"
      value="${escaparHtml(cliente.telefono)}"></label>
    <label>Hora de retiro <input data-cliente="retiro" type="time" value="${escaparHtml(cliente.retiro)}">
      <small class="texto-suave">Vacío = lo antes posible</small></label>` : '';
  return `
    <div class="caja-canal">
      ${botonCanal('ventanilla', '🪟 Ventanilla')}
      ${botonCanal('whatsapp', '💬 WhatsApp')}
    </div>
    <div class="caja-cliente">
      <label>Nombre del cliente *
        <input data-cliente="nombre" type="text" autocomplete="off" required placeholder="Ej: Camila" value="${escaparHtml(cliente.nombre)}"></label>
      ${datosWhatsApp}
    </div>`;
}

// Pedidos de WhatsApp que se enviaron "por pagar": se cobran cuando el cliente llega.
function dibujarPorPagar() {
  const pendientes = ventas
    .map((venta, indice) => ({ venta, indice }))
    .filter(({ venta }) => venta.pagado === false && !venta.anulada);
  if (pendientes.length === 0) return '';
  const filas = pendientes.map(({ venta, indice }) => `
    <li class="caja-por-pagar-fila">
      <div>
        <strong>#${venta.numero} · ${escaparHtml(venta.nombre)}</strong> · ${formatoPesos(venta.total)}
        <small class="texto-suave">· retiro ${venta.retiro ? `a las ${venta.retiro}` : 'lo antes posible'}</small>
      </div>
      <div class="caja-por-pagar-botones">
        ${Object.keys(MEDIOS_PAGO).map((medio) => `
          <button class="boton boton-secundario" data-accion="pagar" data-id="${indice}:${medio}">${MEDIOS_PAGO[medio]}</button>`).join('')}
        <a class="boton boton-secundario" href="${linkWhatsApp(venta)}" target="_blank" rel="noopener">💬</a>
        <button class="boton caja-no-llego" data-accion="no-vino" data-id="${indice}">No vino ✕</button>
      </div>
    </li>`).join('');
  return `
    <section class="tarjeta caja-por-pagar">
      <h2>⏳ Pedidos por pagar (${pendientes.length})</h2>
      <p class="texto-suave">Cuando el cliente pague, toca cómo pagó.</p>
      <ul class="caja-lista">${filas}</ul>
    </section>`;
}

function dibujarStock() {
  const filas = Object.values(stock)
    .map((insumo) => `<li>${insumo.nombre}: ${insumo.cantidad} ${insumo.unidad}</li>`)
    .join('');
  return `
    <details class="tarjeta">
      <summary>Stock en el camión (datos de prueba) · ${ventas.length} ventas</summary>
      <ul>${filas}</ul>
    </details>`;
}

// Antes de vender: anotar el sencillo con que parte la caja.
function dibujarInicio() {
  return `
    <section class="tarjeta caja-pedido">
      <h2>💵 Iniciar evento</h2>
      <p class="texto-suave">${evento.tipo} · Anota cuánto dinero hay en la caja para dar vuelto (sencillo).</p>
      <label class="caja-campo">Sencillo inicial
        <input id="caja-sencillo" type="number" inputmode="numeric" min="0" step="100" placeholder="Ej: 30000">
      </label>
      <button class="boton" data-accion="iniciar">Iniciar evento</button>
    </section>`;
}

function dibujarEventoCerrado() {
  return `
    <section class="tarjeta caja-pedido">
      <h2>✅ Evento cerrado</h2>
      <p>Ya no se pueden registrar ventas en este evento.</p>
      <div class="caja-acciones">
        <a class="boton boton-secundario" href="#cierre">Ver resumen del cierre</a>
        <button class="boton" data-accion="nuevo-evento">Empezar nuevo evento</button>
      </div>
    </section>`;
}

// Transferencias que el cajero todavía no confirma en su banco.
function dibujarTransferenciasPendientes() {
  const pendientes = ventas
    .map((venta, indice) => ({ venta, indice }))
    .filter(({ venta }) => venta.medioPago === 'transferencia' && !venta.verificada && !venta.anulada);
  if (pendientes.length === 0) return '';
  const filas = pendientes.map(({ venta, indice }) => `
    <li class="caja-linea">
      <span>${formatoPesos(venta.total)} · ${new Date(venta.hora).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</span>
      <button class="boton caja-llego" data-accion="verificar" data-id="${indice}">Llegó ✓</button>
      <button class="boton caja-no-llego" data-accion="anular" data-id="${indice}">No llegó ✕</button>
    </li>`).join('');
  return `
    <section class="tarjeta caja-alerta">
      <h2>🏦 Transferencias por verificar (${pendientes.length})</h2>
      <p class="texto-suave">Revisa en el banco y marca las que llegaron.</p>
      <ul class="caja-lista">${filas}</ul>
    </section>`;
}

function dibujarEncabezadoEvento() {
  return `
    <div class="caja-evento">
      <span>🟢 ${evento.tipo} en curso · Sencillo ${formatoPesos(cajaEvento.sencilloInicial)}</span>
      <a class="caja-boton-rojo" href="#cierre">■ Cerrar evento</a>
    </div>`;
}

function dibujar() {
  const avisoMensaje = mensaje ? `<p class="caja-mensaje" role="status">${mensaje}</p>` : '';
  if (cajaEvento.cerrado) {
    raiz.innerHTML = dibujarEventoCerrado();
    return;
  }
  if (!cajaEvento.iniciado) {
    raiz.innerHTML = avisoMensaje + dibujarInicio();
    return;
  }

  const lineas = Object.entries(pedido);
  const hayPedido = lineas.length > 0;

  // El aviso ("Venta registrada") va dentro del pedido, que es donde está mirando el cajero.
  raiz.innerHTML = `
    ${dibujarEncabezadoEvento()}
    ${dibujarPorPagar()}
    ${dibujarTransferenciasPendientes()}
    ${dibujarAlertaStock()}
    ${CATEGORIAS.map(dibujarCategoria).join('')}
    ${dibujarBarraTotal()}
    <section class="tarjeta caja-pedido" id="caja-pedido">
      <h2>🧾 Pedido actual</h2>
      ${avisoMensaje}
      ${hayPedido
        ? `<ul class="caja-lista">${lineas.map(dibujarLineaPedido).join('')}</ul>`
        : '<p class="texto-suave">Toca un producto para agregarlo.</p>'}
      <p class="caja-total">Total: <strong>${formatoPesos(totalPedido())}</strong></p>
      <p class="caja-subtitulo">¿Por dónde llegó?</p>
      ${dibujarCanal()}
      <p class="caja-subtitulo">Medio de pago</p>
      <div class="caja-pagos">
        ${mediosDisponibles().map(dibujarBotonPago).join('')}
      </div>
      ${dibujarBotonCobrar(hayPedido)}
      ${hayPedido ? '<button class="caja-vaciar" data-accion="vaciar">Vaciar pedido</button>' : ''}
    </section>
    ${dibujarStock()}`;
}

export function mostrar(contenedor) {
  // Se dibuja dentro de un div propio: así el "clic" no queda pegado al <main>
  // cuando se cambia de pestaña.
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  mensaje = '';  // el aviso de la última venta no se repite al volver a la pestaña
  raiz = document.createElement('div');
  raiz.addEventListener('click', alHacerClic);
  // Los datos del cliente se guardan al escribir, para no perderlos cuando se redibuja.
  raiz.addEventListener('input', (evento) => {
    const campo = evento.target.dataset.cliente;
    if (campo) cliente[campo] = evento.target.value;
  });
  contenedor.appendChild(raiz);
  dibujar();
}

// Estilos solo de Caja (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  /* Colores de cada categoría: fondo suave, borde y texto del título */
  .caja-seccion[data-categoria="Comida"] { --cat-fondo: #fff1e6; --cat-borde: #f6c39b; --cat-texto: #9a3f0b; }
  .caja-seccion[data-categoria="Empanadas"] { --cat-fondo: #f8ecdd; --cat-borde: #d9b48a; --cat-texto: #7a4a1d; }
  .caja-seccion[data-categoria="Papas"] { --cat-fondo: #fff8d6; --cat-borde: #ecd06a; --cat-texto: #7a5a00; }
  .caja-seccion[data-categoria="Bebidas"] { --cat-fondo: #e7f2ff; --cat-borde: #a9cbf2; --cat-texto: #1d4f8a; }
  .caja-seccion[data-categoria="Jugos naturales"] { --cat-fondo: #ffecf1; --cat-borde: #f2b0c2; --cat-texto: #9b2348; }

  .caja-seccion { border-top: 4px solid var(--cat-borde); }
  .tarjeta .caja-categoria { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; color: var(--cat-texto); }
  .caja-productos { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
  .caja-producto {
    position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    min-height: 108px; padding: 8px 10px; border: 1px solid var(--cat-borde); border-radius: var(--radio);
    background: var(--cat-fondo); color: var(--color-texto); font: inherit; text-align: left; cursor: pointer;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.06); transition: transform 0.08s;
  }
  .caja-producto:active { transform: scale(0.96); border-color: var(--color-principal); }
  .caja-nombre, .caja-precio { font-size: 0.9rem; }
  .caja-emoji { display: block; height: 60px; font-size: 1.75rem; line-height: 1.1; margin-bottom: 2px; }
  .caja-emoji svg { display: block; filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.15)); }
  .caja-nombre { font-weight: 600; line-height: 1.25; }
  .caja-precio { margin-top: auto; color: var(--color-principal-oscuro); }
  /* Canal del pedido y datos del cliente */
  .caja-canal { display: flex; gap: 6px; margin-bottom: 8px; }
  .caja-canal-boton {
    flex: 1; padding: 10px; border: 2px solid var(--color-borde); border-radius: var(--radio);
    background: #fff; font: inherit; font-weight: 600; cursor: pointer;
  }
  .caja-canal-activo { border-color: #25a244; background: #e8f7ec; color: #14692b; }
  .caja-cliente { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-bottom: 8px; }
  .caja-cliente label { display: flex; flex-direction: column; gap: 2px; font-size: 0.85rem; font-weight: 600; }
  .caja-cliente input { padding: 8px; border: 1px solid var(--color-borde); border-radius: 8px; font: inherit; }
  .caja-wsp { display: inline-block; margin-top: 8px; background: #25a244; color: #fff; text-decoration: none; }
  .caja-por-pagar { border-top: 4px solid #f2a600; background: #fffaf0; }
  .caja-por-pagar-fila { display: flex; flex-direction: column; gap: 6px; padding: 8px 0; border-bottom: 1px solid var(--color-borde); }
  .caja-por-pagar-botones { display: flex; flex-wrap: wrap; gap: 6px; }
  .caja-por-pagar-botones .boton { padding: 6px 10px; text-decoration: none; }
  /* Agotado: se ve gris pero se puede tocar (anota el pedido no atendido) */
  .caja-agotado { background: #f1f1f1; border-color: var(--color-borde); }
  .caja-agotado .caja-emoji, .caja-agotado .caja-nombre { filter: grayscale(1); opacity: 0.5; }
  .caja-agotado .caja-precio { color: var(--color-texto-suave); }
  .caja-quedan {
    align-self: stretch; margin-top: 4px; padding: 2px 6px; border-radius: 6px;
    background: #fff3cd; color: #7a5a00; font-size: 0.75rem; font-weight: 700; text-align: center;
  }
  .caja-quedan-agotado { background: #ffebee; color: #b71c1c; }
  .caja-stock-alerta {
    margin-bottom: var(--espacio); padding: 10px 14px; border-radius: var(--radio);
    border-left: 5px solid #f2a600; background: #fff8e1; font-size: 0.9rem;
  }
  .caja-stock-alerta p { margin: 2px 0; }
  .caja-flotante {
    position: fixed; left: 50%; bottom: 90px; z-index: 5; transform: translateX(-50%);
    max-width: 90vw; margin: 0; padding: 10px 16px; border-radius: 999px;
    background: var(--color-texto); color: #fff; font-weight: 600; text-align: center;
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
  }
  .caja-pagos .boton:disabled, .caja-mini:disabled { opacity: 0.5; cursor: not-allowed; }
  .caja-contador {
    position: absolute; top: 8px; right: 8px; min-width: 28px; height: 28px; padding: 0 6px;
    display: grid; place-items: center; border-radius: 999px;
    background: var(--color-principal); color: #fff; font-weight: 700; box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
  }

  /* Barra fija abajo con el total */
  .caja-barra {
    position: sticky; bottom: 0; z-index: 1;
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    margin-bottom: var(--espacio); padding: 10px 10px 10px var(--espacio); border-radius: var(--radio);
    background: var(--color-texto); color: #fff; box-shadow: 0 4px 16px rgb(0 0 0 / 0.2);
  }
  .caja-barra-texto { display: grid; line-height: 1.2; }
  .caja-barra-texto small { opacity: 0.8; }
  .caja-barra strong { font-size: 1.2rem; }

  .caja-pedido { border-top: 4px solid var(--color-principal); }
  .caja-alerta { border-top: 4px solid #1d4f8a; background: #f3f8ff; }
  .caja-alerta .caja-linea span:first-child { flex: 1 1 100%; }
  .caja-alerta .caja-linea .boton { flex: 1; padding: 0 10px; }
  .caja-llego { background: #1d4f8a; color: #fff; }
  .caja-llego:active { background: #143a66; }
  .caja-no-llego { background: #ffebee; color: #b71c1c; }
  .caja-no-llego:active { background: #ffcdd2; }
  .caja-evento {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
    margin-bottom: var(--espacio); padding: 10px 14px; border-radius: var(--radio);
    background: #e8f5e9; color: #1b5e20; font-weight: 600; font-size: 0.9rem;
  }
  .caja-boton-rojo {
    display: inline-flex; align-items: center; min-height: 40px; padding: 0 14px; border-radius: var(--radio);
    background: #c62828; color: #fff; font-weight: 700; text-decoration: none;
  }
  .caja-boton-rojo:active { background: #8e1b1b; }
  .caja-acciones { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .caja-campo { display: grid; gap: 6px; margin: 12px 0; font-weight: 600; }
  .caja-campo input {
    min-height: 48px; padding: 0 12px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    font: inherit; font-size: 1.2rem;
  }
  .tarjeta .caja-lista { list-style: none; padding: 0; }
  .caja-linea {
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px;
    padding: 8px 0; border-bottom: 1px solid var(--color-borde);
  }
  .caja-linea span:first-child { flex: 1 1 100%; font-weight: 600; } /* nombre arriba, botones abajo */
  .caja-mini { min-width: 44px; min-height: 44px; padding: 0; }
  .caja-subtotal { margin-left: auto; }
  .caja-total {
    display: flex; justify-content: space-between; margin: 12px 0; padding: 10px 12px;
    border-radius: var(--radio); background: var(--color-principal-suave); font-size: 1.25rem;
  }
  .caja-pagos { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
  .caja-pagos .boton { padding: 0 8px; }
  .caja-subtitulo { margin: 0 0 6px; font-weight: 600; color: var(--color-texto-suave); }
  .caja-cobrar {
    width: 100%; min-height: 56px; margin-top: 12px; font-size: 1.1rem;
    background: #2e7d32; box-shadow: 0 2px 6px rgb(0 0 0 / 0.15);
  }
  .caja-cobrar:active { background: #1b5e20; }
  .caja-cobrar:disabled { opacity: 0.5; cursor: not-allowed; }
  .caja-vaciar {
    margin-top: 10px; padding: 8px 0; border: none; background: none;
    color: var(--color-texto-suave); font: inherit; text-decoration: underline; cursor: pointer;
  }
  .caja-mensaje {
    margin: 0 0 var(--espacio); padding: 12px var(--espacio); border-radius: var(--radio);
    background: #e8f5e9; color: #1b5e20; font-weight: 600;
  }
  details.tarjeta summary { cursor: pointer; font-weight: 600; }
  details.tarjeta ul { margin-top: 8px; }
`;
