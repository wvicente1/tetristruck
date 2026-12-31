// Pestaña Caja (modo operación).
// Responsable: Persona 3 (Matias).
//
// Venta rápida: el cajero toca productos, ve el total y cobra con un solo toque
// en el medio de pago. Al cobrar se descuentan los insumos según la receta.
//
// En computador se ven los productos y, al lado, el pedido. En celular se ven los productos y una barra
// "Cobrar" que abre el pedido (pedidoAbierto). Lo que está pendiente (por pagar, transferencias, cocina)
// va en paneles que se abren al tocarlos.
//
// Antes de vender se inicia el evento con el sencillo (dinero para dar vuelto).
// El evento viene del Calendario: solo se muestran sus productos, con el precio de ese evento
// (qué evento se abre: caja-evento.js).
// Los datos del evento, el stock y las ventas están en evento-en-curso.js (los comparte con Cierre).

import { dibujoProducto } from './caja-dibujos.js';
import {
  sonar, vibrar, animar, destello, estaEnSilencio, alternarSilencio, ESTILOS_EFECTOS,
  iniciarAmbiente, detenerAmbiente, alternarAmbiente, ambienteEncendido,
} from './caja-efectos.js';
import {
  stock, productos, evento, cargarMenu, buscarInsumo, hayCarga, MEDIOS_PAGO, ventas, cajaEvento, formatoPesos,
  noAtendidos, agotamientos, escaparHtml, incidentes, registrarIncidente, buscarProducto, usarEvento, crearId,
  empezarNuevoEvento, registrarAgotamientos, linkWhatsApp, linkAvisarListo,
  unidadesQueAlcanzan, cierres, tarjetaSinDatosDelEvento, volvioAlCamion,
} from './evento-en-curso.js';
import { agruparPorCategoria, esParaHoy, eventosParaCaja, quedoAbierto, tiempoDelEvento, yaTermino } from './caja-evento.js';
import {
  dibujarCamion, dibujarCarretera, dibujoMisterioso, actualizarTiempo, tocarBocina, ESTILOS_DECORACION,
} from './caja-decoracion.js';
import { icono } from '../iconos.js';
import { textoHorario } from '../logica/eventos.js';
import { descontarPorReceta, devolverPorReceta } from '../logica/stock.js';
import { leerEventos } from '../datos.js';
import { pedidosEnCola, esperaEstimada, textoEspera } from './cocina-calculos.js';
import { leerPesos, leerCantidad, escribirCantidad } from './caja-numeros.js';
import { guardarAvance, recuperarEvento, actualizarCarga, escucharCambios } from './evento-guardado.js';
import { limpiarEntero, partesDeFecha } from './calendario-ayudantes.js';

// ---------- Estado de la pantalla ----------

let pedido = {};                   // pedido actual: { productoId: cantidad }
let medioElegido = null;           // medio de pago que tocó el cajero (null = el más usado)
let mensaje = '';                  // aviso de "venta registrada"
let avisoFlotante = null;          // aviso corto abajo: { texto, tono }, con tono "bien", "ojo" o nada
let panelIncidente = false;        // panel de "¿pasó un accidente?" abierto
let motivoIncidente = 'se-cayo';
let mensajeIncidente = '';
let recibido = 0;                  // efectivo que pasó el cliente (para calcular el vuelto)
let canal = 'ventanilla';          // "ventanilla" o "whatsapp" (los de WhatsApp se ingresan a mano)
let cliente = { nombre: '', telefono: '', retiro: '' };  // retiro vacío = lo antes posible
let pedidoAbierto = false;         // en celular: se ve el pedido en vez de los productos
let categoriaElegida = '';         // solo se ven los productos de esta categoría ('' = todos)
const panelesAbiertos = new Set(); // paneles de pendientes que están abiertos: 'por-pagar', 'cocina'…
let mensajeCocina = '';            // aviso del último pedido marcado listo desde la caja
let eventosDisponibles = [];       // eventos del Calendario que se pueden abrir
let seguirVendiendoEn = null;      // evento olvidado en que el cajero eligió seguir vendiendo
let avisoListoDe = null;           // id del pedido del que habla mensajeCocina
let medioDibujado = 'efectivo';    // medio de pago que se ve elegido en pantalla
let relojVivo = null;              // cada segundo mira si llegó algo de otro celular
let relojEvento = null;            // cada 20 s mueve el camión de la carretera
let raiz = null;                   // elemento donde se dibuja la pestaña

// ---------- Cálculos ----------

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

// Productos del pedido que todavía no se cobra. Cierre lo pregunta para no cerrar con uno a medias.
export function productosSinCobrar() {
  return Object.values(pedido).reduce((suma, cantidad) => suma + cantidad, 0);
}

// ¿El cliente pasó menos efectivo que el total? Sin anotar billetes (0) no se sabe, y se puede cobrar.
function faltaEfectivo(medio) {
  return medio === 'efectivo' && recibido > 0 && recibido < totalPedido();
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
  return unidadesQueAlcanzan(producto, descontarPedido ? consumoDelPedido() : {});
}

// ¿Alcanza el stock para agregar una unidad más de este producto al pedido?
function alcanzaParaUnaMas(producto) {
  return unidadesPosibles(producto) >= 1;
}

// Primer producto del pedido que ya no alcanza con lo que queda (undefined si alcanza todo). Pasa si otra
// Caja vendió lo último mientras aquí se armaba el pedido.
function productoQueNoAlcanza() {
  return Object.keys(pedido).map(buscarProducto).find((producto) => unidadesPosibles(producto) < 0);
}

// Desde cuántas unidades se avisa "quedan pocos".
const AVISO_QUEDAN_POCOS = 5;

function noAtendidosDe(productoId) {
  return noAtendidos.filter((registro) => registro.productoId === productoId).length;
}

function horaCorta(fechaIso) {
  return new Date(fechaIso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

// El medio más usado queda destacado (si hay empate, gana el primero: efectivo).
function medioMasUsado() {
  const usos = (medio) => ventas.filter((venta) => venta.medioPago === medio).length;
  let elegido = 'efectivo';
  for (const medio of Object.keys(MEDIOS_PAGO)) {
    if (usos(medio) > usos(elegido)) elegido = medio;
  }
  return elegido;
}

// Medio con que se va a cobrar: el que eligió el cajero o, si no eligió, el más usado.
function medioActual() {
  return medioElegido ?? medioMasUsado();
}

// ---------- Acciones de los botones ----------

// Devuelve false si no alcanza el stock para una más (para el sonido de error).
function agregar(productoId) {
  if (!alcanzaParaUnaMas(buscarProducto(productoId))) return false;
  pedido[productoId] = (pedido[productoId] ?? 0) + 1;
  return true;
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
    avisoFlotante = { texto: 'Escribe el nombre del cliente' };
    return;
  }
  if (esWhatsApp && !cliente.telefono.trim()) {
    avisoFlotante = { texto: 'Falta el teléfono para el pedido de WhatsApp' };
    return;
  }
  if (faltaEfectivo(medio)) {
    avisoFlotante = { texto: `Faltan ${formatoPesos(totalPedido() - recibido)}: pide el resto o borra el monto`, tono: 'ojo' };
    return;
  }

  const noAlcanza = productoQueNoAlcanza();
  if (noAlcanza) {
    avisoFlotante = { texto: `Ya no queda stock para todo: quita ${noAlcanza.nombre} del pedido`, tono: 'ojo' };
    return;
  }

  for (const item of items) {
    descontarPorReceta(buscarProducto(item.productoId), item.cantidad, stock);
  }
  registrarAgotamientos();

  const porPagar = medio === 'por-pagar';
  cajaEvento.ultimoNumero += 1;
  const venta = {
    id: crearId('venta'),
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
    listo: null,  // Cocina pone la hora cuando lo termina
  };
  ventas.push(venta);

  const quien = ` · ${escaparHtml(venta.nombre)}`;
  const como = porPagar ? 'por pagar' : `en ${MEDIOS_PAGO[medio].toLowerCase()}`;
  // Espera con este pedido ya en la cola (para decírsela al cliente).
  const espera = esperaEstimada(ventas, productos);
  mensaje = `Pedido #${venta.numero}${quien} · ${formatoPesos(venta.total)} ${como}.`;
  if (!venta.retiro) mensaje += ` Espera ${textoEspera(espera)}.`;
  if (esWhatsApp) {
    // Se abre solo el chat del cliente con el mensaje escrito; el cajero solo aprieta "Enviar".
    const link = linkConfirmarPedido(venta, espera);
    window.open(link, '_blank', 'noopener');
    mensaje += `<br><a class="boton-texto" href="${link}" target="_blank" rel="noopener">${icono('chat')}Abrir WhatsApp de nuevo</a>`;
  }

  if (medio === 'efectivo' && recibido > venta.total) {
    mensaje += `<strong class="caja-mensaje-vuelto">Vuelto: ${formatoPesos(recibido - venta.total)}</strong>`;
  }

  // El próximo pedido parte limpio: ventanilla, sin cliente y con el medio más usado.
  pedidoAbierto = false;
  pedido = {};
  recibido = 0;
  medioElegido = null;
  canal = 'ventanilla';
  cliente = { nombre: '', telefono: '', retiro: '' };
}

// ---------- WhatsApp (sin API: solo abre el chat con el mensaje escrito) ----------

// Confirmación del pedido. Si es "lo antes posible" y se pasa la espera (en minutos),
// el mensaje dice cuánto se va a demorar más o menos.
function linkConfirmarPedido(venta, espera = null) {
  const productosTexto = venta.items
    .map((item) => `- ${item.cantidad} ${buscarProducto(item.productoId).nombre}`)
    .join('\n');
  const demora = !venta.retiro && espera > 0 ? ` (unos ${espera} min)` : '';
  const texto = [
    `¡Hola ${venta.nombre}! Recibimos tu pedido #${venta.numero}:`,
    productosTexto,
    `Total: ${formatoPesos(venta.total)} (${venta.pagado ? 'pagado' : 'por pagar'})`,
    `Retiro: ${venta.retiro ? `a las ${venta.retiro}` : `lo antes posible${demora}`}.`,
    '¡Gracias!',
  ].join('\n');
  return linkWhatsApp(venta.telefono, texto);
}

// Los botones de cada pedido guardan su id, no su lugar en la lista: al llegar ventas de otro celular
// la lista se mueve y se podría cobrar o anular otro pedido. Ver docs/cocina-en-vivo.md (M1).
function buscarVenta(id) {
  return ventas.find((venta) => venta.id === id);
}

const estaPorPagar = (venta) => venta?.pagado === false && !venta.anulada;
const estaPorVerificar = (venta) => venta?.medioPago === 'transferencia' && !venta.verificada && !venta.anulada;
const estaPorPreparar = (venta) => Boolean(venta) && !venta.listo && !venta.anulada;

const YA_CAMBIO = 'Ese pedido ya había cambiado en otro celular. La pantalla quedó al día.';

// Las acciones de abajo devuelven false si otro celular ya cambió el pedido: vale lo primero que se hizo.

// Un pedido "por pagar" se paga después: queda con su medio y cuenta en la caja.
function pagarPedido(id, medio) {
  const venta = buscarVenta(id);
  if (!estaPorPagar(venta)) {
    mensaje = YA_CAMBIO;
    return false;
  }
  venta.medioPago = medio;
  venta.pagado = true;
  venta.verificada = medio !== 'transferencia';
  venta.horaPago = new Date().toISOString();
  mensaje = `Pedido #${venta.numero} pagado: ${formatoPesos(venta.total)} en ${MEDIOS_PAGO[medio].toLowerCase()}.`;
  return true;
}

// Busca en el Calendario los eventos que se pueden abrir y propone el que corresponde ahora.
// Si el cajero ya había elegido otro, se respeta (con sus datos al día).
async function prepararInicio() {
  // Si la página se recargó a mitad del evento, se sigue donde se quedó.
  if (await recuperarEvento()) {
    mensaje = `Seguimos con el evento: ${ventas.length} ${ventas.length === 1 ? 'pedido guardado' : 'pedidos guardados'}.`;
    return;
  }
  await cargarMenu();
  const eventos = await leerEventos();
  if (cajaEvento.iniciado) return;  // se inició mientras se leía
  eventosDisponibles = eventosParaCaja(eventos, cierres.map((cierre) => cierre.eventoId));
  usarEvento(eventosDisponibles.find((e) => e.id === evento.id) ?? eventosDisponibles[0] ?? null);
}

// Cambiar de evento no debe borrar el sencillo que ya se escribió.
function cambiarEvento(eventoId) {
  const sencillo = raiz.querySelector('#caja-sencillo').value;
  usarEvento(eventosDisponibles.find((e) => e.id === eventoId));
  categoriaElegida = '';
  dibujar();
  raiz.querySelector('[data-accion="elegir-evento"][aria-pressed="true"]').focus({ preventScroll: true });
  raiz.querySelector('#caja-sencillo').value = sencillo;
}

// Deja la pantalla sin nada del evento anterior.
function limpiarPedido() {
  pedido = {};
  recibido = 0;
  medioElegido = null;
  canal = 'ventanilla';
  cliente = { nombre: '', telefono: '', retiro: '' };
  panelIncidente = false;
  mensajeIncidente = '';
  mensajeCocina = '';
  pedidoAbierto = false;
  categoriaElegida = '';
  panelesAbiertos.clear();
}

// El sencillo se escribe en pesos; si queda vacío se parte con $0.
function iniciarEvento() {
  if (!evento.id) return;
  if (!esParaHoy(evento)
    && !confirm(`Este evento es para el ${textoFecha(fechaDelEvento())}, no para hoy. ¿Iniciarlo igual?`)) {
    return;
  }
  limpiarPedido();
  cajaEvento.sencilloInicial = leerPesos(raiz.querySelector('#caja-sencillo').value);
  cajaEvento.iniciado = true;
  seguirVendiendoEn = evento.id;  // recién iniciado: no preguntar si quedó abierto, aunque su hora ya haya pasado
  mensaje = `Evento iniciado con ${formatoPesos(cajaEvento.sencilloInicial)} de sencillo.`;
}

function verificarTransferencia(id) {
  const venta = buscarVenta(id);
  if (!estaPorVerificar(venta)) {
    mensaje = YA_CAMBIO;
    return false;
  }
  venta.verificada = true;
  return true;
}

// Se anula la venta: el dinero no se suma a la caja.
// Los insumos vuelven al camión solo si el pedido no se alcanzó a cocinar (ver volvioAlCamion).
// "sePuede" revisa que el pedido siga igual que cuando se dibujó el botón.
function anularVenta(id, sePuede, motivo) {
  const venta = buscarVenta(id);
  if (!sePuede(venta)) {
    mensaje = YA_CAMBIO;
    return;
  }
  if (!confirm(`¿Anular el pedido #${venta.numero ?? ''} de ${formatoPesos(venta.total)}? ${motivo}`)) return;
  venta.anulada = true;
  if (!volvioAlCamion(venta)) {
    const donde = venta.pagado ? 'ya se entregó' : 'ya estaba preparada';
    mensaje = `Venta anulada: ${formatoPesos(venta.total)}. La comida ${donde}, así que no vuelve al stock.`;
    return;
  }
  for (const item of venta.items) {
    devolverPorReceta(buscarProducto(item.productoId), item.cantidad, stock);
  }
  // Si con lo devuelto un producto vuelve a alcanzar, deja de estar agotado.
  for (const productoId of Object.keys(agotamientos)) {
    if (unidadesPosibles(buscarProducto(productoId), false) > 0) delete agotamientos[productoId];
  }
  mensaje = `Venta anulada: ${formatoPesos(venta.total)}. Los productos volvieron al stock.`;
}

// Marcar listo desde la caja (cuando la cocina no tiene pantalla táctil o no hay segundo celular).
function marcarListoDesdeCaja(id) {
  const venta = buscarVenta(id);
  if (!estaPorPreparar(venta)) {
    mensajeCocina = YA_CAMBIO;
    return false;
  }
  venta.listo = new Date().toISOString();
  anunciarListo(venta);
  return true;
}

// Deja en "En cocina" el aviso de que el pedido está listo, con el botón para avisarle al cliente.
function anunciarListo(venta) {
  avisoListoDe = venta.id;
  mensajeCocina = `Pedido #${venta.numero} de ${escaparHtml(venta.nombre)} listo.`;
  if (venta.canal === 'whatsapp' && venta.telefono) {
    mensajeCocina += ` <a class="boton-texto" href="${linkAvisarListo(venta)}" target="_blank" rel="noopener">${icono('chat')}Avisar listo</a>`;
  }
}

// Tocaron un producto agotado: no se vende, pero se anota como pedido no atendido.
function registrarNoAtendido(productoId) {
  noAtendidos.push({ id: crearId('no-atendido'), eventoId: evento.id, productoId, hora: new Date().toISOString() });
  const producto = buscarProducto(productoId);
  avisoFlotante = { texto: `${producto.nombre} agotado: anotado como pedido no atendido (${noAtendidosDe(productoId)})` };
}

// Aviso que aparece un momento abajo de la pantalla, donde está mirando el cajero.
function mostrarAvisoFlotante() {
  if (!avisoFlotante) return;
  const aviso = document.createElement('p');
  aviso.className = `caja-flotante ${avisoFlotante.tono ?? ''}`;
  aviso.setAttribute('role', 'status');
  aviso.textContent = avisoFlotante.texto;
  raiz.appendChild(aviso);
  avisoFlotante = null;
  setTimeout(() => aviso.remove(), 2500);
}

function alHacerClic(clic) {
  // La música de ambiente parte con el primer toque (los navegadores no dejan sonar antes).
  if (!clic.target.closest('[data-accion="ambiente"], [data-accion="silencio"]')) iniciarAmbiente();
  const boton = clic.target.closest('button[data-accion]');
  if (!boton) return;

  const { accion, id } = boton.dataset;
  if (accion === 'reintentar') {
    abrirCaja();
    return;
  }
  if (accion === 'deco') {  // decoración: solo suena y se mueve
    tocarBocina(boton);
    return;
  }
  // Otro celular acaba de cerrar (o iniciar) el evento y la pantalla todavía no cambia: no se hace lo que
  // dice el botón antiguo, porque una venta en un evento cerrado no se guardaría.
  if (cambioDePantalla()) {
    ponerAlDia();
    return;
  }
  if (accion === 'elegir-evento') {
    cambiarEvento(id);
    return;
  }
  if (accion === 'ver-pedido' || accion === 'ver-productos') {
    pedidoAbierto = accion === 'ver-pedido';
    mensaje = '';
    dibujar();
    irArriba();
    return;
  }
  if (accion === 'categoria') {
    categoriaElegida = id;
    redibujarParte(raiz.querySelector('[data-vivo="productos"]'));
    return;
  }
  // Cómo estaba todo antes del toque, para saber qué efecto mostrar después.
  const antes = {
    agrego: false,
    cambio: false,  // el pedido tocado cambió de verdad (no lo había cambiado antes otro celular)
    ventas: ventas.length,
    anuladas: ventas.filter((venta) => venta.anulada).length,
    agotados: Object.keys(agotamientos).length,
    incidentes: incidentes.length,
    iniciado: cajaEvento.iniciado,
  };
  mensaje = '';
  if (accion === 'agregar') antes.agrego = agregar(id);
  if (accion === 'no-atendido') registrarNoAtendido(id);
  if (accion === 'quitar') quitar(id);
  if (accion === 'vaciar') {
    pedido = {};
    recibido = 0;
  }
  if (accion === 'elegir-medio') medioElegido = id;
  if (accion === 'cobrar') cobrar(medioActual());
  if (accion === 'iniciar') iniciarEvento();
  if (accion === 'seguir-evento') seguirVendiendoEn = evento.id;
  if (accion === 'verificar') antes.cambio = verificarTransferencia(id);
  if (accion === 'anular') anularVenta(id, estaPorVerificar, 'La transferencia no llegó.');
  if (accion === 'no-vino') anularVenta(id, estaPorPagar, 'El cliente no vino ni pagó.');
  if (accion === 'pagar') antes.cambio = pagarPedido(id, boton.dataset.medio);
  if (accion === 'cocina-listo') {
    antes.cambio = marcarListoDesdeCaja(id);
    panelesAbiertos.add('cocina');
  }
  if (accion === 'abrir-incidente') {
    panelIncidente = !panelIncidente;
    mensajeIncidente = '';
  }
  if (accion === 'cerrar-incidente') panelIncidente = false;
  if (accion === 'motivo-incidente') {
    // Cambiar el motivo no debe borrar lo que ya se eligió en el formulario.
    motivoIncidente = id;
    for (const boton of raiz.querySelectorAll('.caja-motivo')) {
      const activo = boton.dataset.id === id;
      boton.setAttribute('aria-pressed', activo);
    }
    return;
  }
  if (accion === 'anotar-incidente') anotarIncidente();
  if (accion === 'sencillo-rapido') {
    raiz.querySelector('#caja-sencillo').value = id;  // solo lo escribe; se inicia con el botón
    sonar('billete');
    animar(boton, 'efecto-pop');
    return;
  }
  if (accion === 'silencio') alternarSilencio();
  if (accion === 'ambiente') alternarAmbiente();
  if (accion === 'billete') recibido += Number(id);
  if (accion === 'justo') recibido = totalPedido();
  if (accion === 'borrar-recibido') recibido = 0;
  if (accion === 'canal') {
    canal = id;
    if (canal === 'ventanilla' && medioElegido === 'por-pagar') medioElegido = null;
  }
  if (accion === 'nuevo-evento') {
    empezarNuevoEvento();
    abrirCaja();
    return;
  }
  if (productosSinCobrar() === 0) pedidoAbierto = false;   // sin productos no hay pedido que mirar
  dibujar();
  if (ventas.length > antes.ventas) irArriba();   // ahí están el vuelto y la espera
  mostrarAvisoFlotante();
  aplicarEfectos(accion, id, antes);
  if (ACCIONES_QUE_GUARDAN.includes(accion)) guardarYAvisar();
}

// Lo que se desliza es <main>, no la ventana (ver css/estilos.css).
function irArriba() {
  const contenido = raiz.closest('main');
  if (contenido) contenido.scrollTop = 0;
}

// Lo que cambia ventas, incidentes o la caja se guarda al tiro. Armar el pedido no se guarda.
const ACCIONES_QUE_GUARDAN = [
  'iniciar', 'cobrar', 'pagar', 'verificar', 'anular', 'no-vino', 'cocina-listo', 'no-atendido', 'anotar-incidente',
];

async function guardarYAvisar() {
  if (await guardarAvance()) return;
  avisoFlotante = { texto: 'No se pudo guardar en este celular. No cierres ni recargues la app.', tono: 'ojo' };
  mostrarAvisoFlotante();
}

// ---------- Efectos: sonido, vibración y animación según lo que se tocó ----------
// Se aplican después de redibujar, sobre los elementos nuevos de la pantalla.

function botonDeProducto(productoId) {
  return raiz.querySelector(`.caja-producto[data-id="${CSS.escape(productoId)}"]`);
}

function efectoError(elemento) {
  sonar('error');
  vibrar([50, 40, 50]);
  animar(elemento, 'efecto-sacudir');
}

function aplicarEfectos(accion, id, antes) {
  const vendio = ventas.length > antes.ventas;

  if (accion === 'agregar') {
    if (!antes.agrego) {
      efectoError(botonDeProducto(id));
      return;
    }
    sonar('agregar');
    vibrar(12);
    animar(botonDeProducto(id), 'efecto-pop');
    animar(botonDeProducto(id)?.querySelector('.caja-contador'), 'efecto-rebote');
    animar(raiz.querySelector('.caja-barra-texto strong'), 'efecto-rebote');
  }
  if (accion === 'no-atendido') efectoError(botonDeProducto(id));
  if (accion === 'quitar' || accion === 'vaciar') sonar('quitar');
  if (accion === 'billete' || accion === 'justo') sonar('billete');
  if (accion === 'iniciar' && !antes.iniciado && cajaEvento.iniciado) {
    sonar('inicio');
  }
  if ((accion === 'verificar' || accion === 'cocina-listo') && antes.cambio) sonar('listo');
  if ((accion === 'anular' || accion === 'no-vino')
    && ventas.filter((venta) => venta.anulada).length > antes.anuladas) sonar('quitar');
  if (accion === 'anotar-incidente') {
    if (incidentes.length > antes.incidentes) sonar('listo');
    else efectoError(raiz.querySelector('.caja-incidente-campos'));
  }
  if (accion === 'silencio' && !estaEnSilencio()) sonar('listo');

  if (accion === 'cobrar') {
    if (!vendio) {
      // Falta el nombre (o el teléfono en WhatsApp): se sacude el campo vacío.
      const campoVacio = [...raiz.querySelectorAll('input[data-cliente="nombre"], input[data-cliente="telefono"]')]
        .find((campo) => !campo.value.trim());
      // Con los datos completos, lo que falta es efectivo (se sacude el "Faltan $...") o stock (los productos).
      const falta = faltaEfectivo(medioActual()) ? '#caja-vuelto-resultado' : '#caja-pedido .caja-lista';
      efectoError(campoVacio ?? raiz.querySelector(falta));
      campoVacio?.focus();
      return;
    }
    const venta = ventas[ventas.length - 1];
    sonar('cobrar');
    vibrar([30, 40, 80]);
    destello(formatoPesos(venta.total));
  }
  if (accion === 'pagar' && antes.cambio) {
    sonar('cobrar');
    destello(formatoPesos(buscarVenta(id).total));
  }

  // Si con esta venta se agotó algo: bip-bip-bip y la alerta late para que el cajero la vea.
  if (Object.keys(agotamientos).length > antes.agotados) {
    setTimeout(() => {
      sonar('alerta');
      vibrar([120, 80, 120]);
    }, vendio ? 650 : 0);
    animar(raiz.querySelector('.caja-stock-alerta'), 'efecto-latido');
  }
}

// ---------- Pantalla ----------

// El orden de las categorías. Si el dueño inventa otra (ej: "Ensaladas"), va después de las conocidas.
const CATEGORIAS = ['Comida', 'Empanadas', 'Papas', 'Bebidas', 'Jugos naturales', 'Dulces'];

// Imagen del producto: la elige caja-dibujos.js (dibujo propio, biblioteca por nombre o
// genérico de la categoría). Si nada calza, un ícono.
function imagenDe(producto) {
  if (producto.sinDatos) return dibujoMisterioso();
  return dibujoProducto(producto) ?? icono('menu');
}

// Un producto agotado se puede tocar igual: así se anota el pedido no atendido.
function dibujarBotonProducto({ productoId, precio }) {
  const producto = buscarProducto(productoId);
  const quedan = unidadesPosibles(producto);
  const agotado = quedan <= 0;
  const enPedido = pedido[productoId] ?? 0;
  const sinAtender = noAtendidosDe(productoId);
  let detalle = `<span class="caja-precio">${formatoPesos(precio)}</span>`;
  if (agotado) detalle = `<span class="caja-precio mal">Agotado${sinAtender > 0 ? ` · ${sinAtender} sin atender` : ''}</span>`;
  else if (quedan <= AVISO_QUEDAN_POCOS) detalle = `<span class="caja-precio caja-pocos">${formatoPesos(precio)} · quedan ${quedan}</span>`;
  return `
    <button type="button" class="caja-producto ${agotado ? 'caja-agotado' : ''}" data-accion="${agotado ? 'no-atendido' : 'agregar'}"
      data-id="${escaparHtml(productoId)}">
      <span class="caja-imagen" aria-hidden="true">${imagenDe(producto)}</span>
      <strong class="caja-nombre">${escaparHtml(producto.nombre)}</strong>
      ${detalle}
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
    if (quedan <= 0) agotados.push(`${escaparHtml(producto.nombre)}${agotamientos[productoId] ? ` (${horaCorta(agotamientos[productoId])})` : ''}`);
    else if (quedan <= AVISO_QUEDAN_POCOS) pocos.push(`${escaparHtml(producto.nombre)} (${quedan})`);
  }
  if (pocos.length === 0 && agotados.length === 0) return '';
  return `
    <p class="mensaje caja-stock-alerta ${pocos.length ? 'ojo' : 'mal'}" role="status">
      ${pocos.length ? `<span><strong>Quedan pocos:</strong> ${pocos.join(', ')}</span>` : ''}
      ${agotados.length ? `<span class="mal"><strong>Agotados:</strong> ${agotados.join(', ')}</span>` : ''}
    </p>`;
}

// Los productos del evento, con un botón por categoría para ver solo esos.
function dibujarProductos() {
  const categorias = agruparPorCategoria(evento.productos, buscarProducto, CATEGORIAS);
  const elegida = categorias.find(({ nombre }) => nombre === categoriaElegida);
  const chip = (nombre, texto) => `<button type="button" data-accion="categoria" data-id="${escaparHtml(nombre)}"
    aria-pressed="${nombre === (elegida?.nombre ?? '')}">${escaparHtml(texto)}</button>`;
  const visibles = elegida ? elegida.productos : categorias.flatMap((categoria) => categoria.productos);
  return `
    ${categorias.length > 1 ? `<div class="caja-chips">${chip('', 'Todo')}${categorias.map(({ nombre }) => chip(nombre, nombre)).join('')}</div>` : ''}
    <div class="caja-productos">${visibles.map(dibujarBotonProducto).join('')}</div>`;
}


// En celular: barra fija abajo con el total, que abre el pedido.
function dibujarBarraTotal() {
  const unidades = productosSinCobrar();
  if (unidades === 0) return '';
  return `
    <button type="button" class="boton caja-barra" data-accion="ver-pedido">
      <span>${unidades} ${unidades === 1 ? 'producto' : 'productos'}</span>
      <strong>Cobrar ${formatoPesos(totalPedido())}</strong>
    </button>`;
}

function dibujarLineaPedido([productoId, cantidad]) {
  const producto = buscarProducto(productoId);
  const id = escaparHtml(productoId);
  return `
    <li class="fila caja-linea">
      <span class="fila-texto"><strong>${escaparHtml(producto.nombre)}</strong><small>${formatoPesos(precioEvento(productoId) * cantidad)}</small></span>
      <span class="cantidad">
        <button type="button" data-accion="quitar" data-id="${id}" aria-label="Quitar uno">${icono('menos')}</button>
        <strong>${cantidad}</strong>
        <button type="button" data-accion="agregar" data-id="${id}" aria-label="Agregar uno" ${alcanzaParaUnaMas(producto) ? '' : 'disabled'}>${icono('mas')}</button>
      </span>
    </li>`;
}

const ICONO_MEDIO = { efectivo: 'billete', tarjeta: 'tarjeta', transferencia: 'transferencia', 'por-pagar': 'reloj' };

// Elegir el medio de pago no cobra: solo lo marca. El elegido queda en naranjo.
function dibujarBotonPago(medio) {
  return `<button type="button" class="caja-opcion" data-accion="elegir-medio" data-id="${medio}"
    aria-pressed="${medio === medioActual()}">${icono(ICONO_MEDIO[medio])}${medio === 'por-pagar' ? 'Por pagar' : MEDIOS_PAGO[medio]}</button>`;
}

// Los medios que se muestran: "Por pagar" solo existe para pedidos de WhatsApp.
function mediosDisponibles() {
  const medios = Object.keys(MEDIOS_PAGO);
  return canal === 'whatsapp' ? [...medios, 'por-pagar'] : medios;
}

// El botón que de verdad cobra.
function dibujarBotonCobrar(hayPedido) {
  const medio = medioActual();
  let texto = 'Agrega productos para cobrar';
  if (hayPedido && medio === 'por-pagar') texto = `Enviar ${formatoPesos(totalPedido())} por pagar`;
  else if (hayPedido) texto = `Cobrar ${formatoPesos(totalPedido())}`;
  return `<button type="button" class="boton ancho caja-cobrar" data-accion="cobrar" ${hayPedido ? '' : 'disabled'}>${texto}</button>`;
}

// ---------- Calculadora de vuelto (solo para efectivo) ----------

// Billetes chilenos, con su color: tocar uno lo suma a lo que pasó el cliente (puede pasar varios).
const BILLETES = [
  { valor: 1000, color: '#4d9a5b' },
  { valor: 2000, color: '#8a4fb5' },
  { valor: 5000, color: '#d0457a' },
  { valor: 10000, color: '#2f5f9e' },
  { valor: 20000, color: '#e08a1e' },
];

function textoVuelto() {
  const total = totalPedido();
  if (recibido === 0) return { clase: '', texto: '' };
  if (recibido < total) return { clase: 'mal', texto: `Faltan ${formatoPesos(total - recibido)}` };
  if (recibido === total) return { clase: 'bien', texto: 'Pagó justo, sin vuelto' };
  return { clase: 'bien', texto: `Vuelto: ${formatoPesos(recibido - total)}` };
}

// Al escribir el monto a mano solo se cambia el resultado (así no se pierde el cursor).
function actualizarVuelto() {
  const resultado = raiz.querySelector('#caja-vuelto-resultado');
  if (!resultado) return;
  const { clase, texto } = textoVuelto();
  resultado.className = `caja-vuelto-resultado ${clase}`;
  resultado.textContent = texto;
}

// El vuelto va junto al botón de cobrar, que siempre se ve.
function dibujarResultadoVuelto(hayPedido) {
  if (!hayPedido || medioActual() !== 'efectivo') return '';
  const { clase, texto } = textoVuelto();
  return `<p id="caja-vuelto-resultado" class="caja-vuelto-resultado ${clase}" role="status">${texto}</p>`;
}

function dibujarVuelto(hayPedido) {
  if (!hayPedido || medioActual() !== 'efectivo') return '';
  const billetes = BILLETES.map(({ valor, color }) => `
    <button type="button" class="caja-billete" style="--billete: ${color}" data-accion="billete" data-id="${valor}"
      aria-label="Suma un billete de ${formatoPesos(valor)}">${formatoPesos(valor)}</button>`).join('');
  return `
    <div class="caja-vuelto">
      <div class="caja-vuelto-fila campo">
        <input id="caja-recibido" type="text" inputmode="numeric" autocomplete="off" data-pesos placeholder="¿Con cuánto paga?"
          value="${recibido || ''}" aria-label="Monto que paga el cliente">
        <button type="button" class="boton-redondo" data-accion="borrar-recibido" aria-label="Borrar el monto que pagó el cliente">${icono('cerrar')}</button>
      </div>
      <div class="caja-billetes">${billetes}<button type="button" class="caja-billete" data-accion="justo">Justo</button></div>
    </div>`;
}

// Ventanilla o WhatsApp. En WhatsApp se piden nombre, teléfono y hora de retiro.
function dibujarCanal() {
  const botonCanal = (valor, dibujo, texto) => `
    <button type="button" class="caja-opcion" data-accion="canal" data-id="${valor}" aria-pressed="${canal === valor}">${icono(dibujo)}${texto}</button>`;
  const datosWhatsApp = canal === 'whatsapp' ? `
    <label class="campo">Teléfono <input data-cliente="telefono" type="tel" inputmode="tel" placeholder="9 1234 5678"
      value="${escaparHtml(cliente.telefono)}"></label>
    <label class="campo">Retira a las <input data-cliente="retiro" type="time" value="${escaparHtml(cliente.retiro)}">
      <small class="texto-suave">Vacío: lo antes posible</small></label>` : '';
  return `
    <div class="caja-opciones">
      ${botonCanal('ventanilla', 'tienda', 'Ventanilla')}
      ${botonCanal('whatsapp', 'chat', 'WhatsApp')}
    </div>
    <div class="caja-cliente">
      <label class="campo">Nombre del cliente
        <input data-cliente="nombre" type="text" autocomplete="off" required placeholder="Ej.: Antonia" value="${escaparHtml(cliente.nombre)}"></label>
      ${datosWhatsApp}
    </div>`;
}

// ---------- Pendientes: paneles que se abren al tocarlos ----------

function dibujarPanel({ id, dibujo, color, titulo, detalle, cuerpo }) {
  return `
    <details class="tarjeta caja-panel" data-panel="${id}" ${panelesAbiertos.has(id) ? 'open' : ''}>
      <summary class="fila"><span class="cuadro" style="--fondo: var(--color-${color})">${icono(dibujo)}</span>
        <span class="fila-texto"><strong>${titulo}</strong><small>${detalle}</small></span>${icono('sigue')}</summary>
      ${cuerpo}
    </details>`;
}

const sumarTotales = (lista) => formatoPesos(lista.reduce((suma, venta) => suma + venta.total, 0));

// Pedidos de WhatsApp que se enviaron "por pagar": se cobran cuando el cliente llega.
function dibujarPorPagar() {
  const pendientes = ventas.filter(estaPorPagar);
  if (pendientes.length === 0) return '';
  const filas = pendientes.map((venta) => {
    const id = escaparHtml(venta.id);
    return `
    <li class="caja-pendiente">
      <div class="fila"><span class="fila-texto"><strong>#${venta.numero} ${escaparHtml(venta.nombre)}</strong>
          <small>${venta.retiro ? `Retira a las ${escaparHtml(venta.retiro)}` : 'Lo antes posible'}</small></span>
        <span class="fila-monto">${formatoPesos(venta.total)}</span></div>
      <div class="caja-opciones caja-medios">${Object.keys(MEDIOS_PAGO).map((medio) => `
        <button type="button" class="caja-opcion" data-accion="pagar" data-id="${id}" data-medio="${medio}">${icono(ICONO_MEDIO[medio])}${MEDIOS_PAGO[medio]}</button>`).join('')}</div>
      <div class="caja-enlaces">
        <a class="boton-texto" href="${linkConfirmarPedido(venta)}" target="_blank" rel="noopener">${icono('chat')}Escribirle</a>
        <button type="button" class="boton-texto mal" data-accion="no-vino" data-id="${id}">No vino</button>
      </div>
    </li>`;
  }).join('');
  return dibujarPanel({
    id: 'por-pagar', dibujo: 'reloj', color: 'cafe', titulo: `${pendientes.length} por pagar`, detalle: sumarTotales(pendientes),
    cuerpo: `<ul class="lista">${filas}</ul>`,
  });
}

// Pedidos en la cola de Cocina, con la espera estimada y un botón "Listo" por pedido.
// Se usa cuando la cocina no tiene pantalla (todo desde un solo celular).
function dibujarEnCocina() {
  const cola = pedidosEnCola(ventas, productos);
  if (cola.length === 0 && !mensajeCocina) return '';
  const filas = cola.map(({ venta }) => {
    const detalle = venta.items.map((item) => `${item.cantidad} ${buscarProducto(item.productoId).nombre}`).join(', ');
    return `
      <li class="fila caja-cocina-linea">
        <span class="fila-texto"><strong>#${venta.numero} ${escaparHtml(venta.nombre)}</strong><small>${escaparHtml(detalle)}</small></span>
        <button type="button" class="boton caja-verde" data-accion="cocina-listo" data-id="${escaparHtml(venta.id)}">Listo</button>
      </li>`;
  }).join('');
  return dibujarPanel({
    id: 'cocina', dibujo: 'cocina', color: 'principal', titulo: `<span data-en-cocina>${cola.length}</span> en cocina`,
    detalle: `Espera ${textoEspera(esperaEstimada(ventas, productos))}`,
    cuerpo: `${mensajeCocina ? `<p class="mensaje" role="status">${mensajeCocina}</p>` : ''}<ul class="lista">${filas}</ul>`,
  });
}

function dibujarStock() {
  const vendidos = `${ventas.length} ${ventas.length === 1 ? 'venta' : 'ventas'}`;
  if (!hayCarga()) return `<p class="texto-suave caja-sin-stock">Sin control de stock: falta confirmar la carga del camión. ${vendidos}.</p>`;
  const filas = Object.values(stock)
    .map((insumo) => `<li class="fila"><span class="fila-texto">${escaparHtml(insumo.nombre)}</span>
      <span class="fila-monto">${escribirCantidad(insumo.cantidad)} ${escaparHtml(insumo.unidad)}</span></li>`)
    .join('');
  return dibujarPanel({
    id: 'stock', dibujo: 'camion', color: 'carbon', titulo: 'Stock en el camión', detalle: vendidos, cuerpo: `<ul class="lista">${filas}</ul>`,
  });
}

// Antes de vender: anotar el sencillo con que parte la caja.
// Montos típicos de sencillo: un toque y queda escrito.
const SENCILLOS_RAPIDOS = [20000, 30000, 50000];

// ---------- Fecha y horario del evento (los pone Vicente en Eventos) ----------

// "2026-12-20" → fecha local (sin el desfase de zona horaria que da new Date("2026-12-20")).
function fechaDelEvento() {
  const [anio, mes, dia] = evento.fecha.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

function textoFecha(fecha) {
  return fecha.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
}

// Ej: "Lunes, 14 de diciembre, 12:00–18:00"
function textoCuandoEsElEvento() {
  const fecha = textoFecha(fechaDelEvento());
  return `${fecha.charAt(0).toUpperCase()}${fecha.slice(1)}, ${escaparHtml(textoHorario(evento))}`;
}

function avisoDeFecha() {
  if (!esParaHoy(evento)) {
    return `<p class="mensaje ojo" role="alert">Este evento es para el ${textoFecha(fechaDelEvento())}, no para hoy.</p>`;
  }
  if (yaTermino(evento)) {
    return `<p class="mensaje ojo" role="alert">Este evento terminaba a las ${escaparHtml(evento.horaFin)}.</p>`;
  }
  return '';
}

// Sin carga confirmada se puede vender igual (decisión de Matias), pero se avisa.
function avisoDeCarga() {
  if (hayCarga()) return '';
  const enOperacion = document.body.classList.contains('modo-operacion');
  return `<p class="mensaje ojo" role="alert">Falta confirmar la carga del camión. Puedes vender igual, pero sin control de stock.
    ${enOperacion ? 'La confirma el dueño.' : '<a href="#inventario">Ir a Inventario</a>'}</p>`;
}

// Sin eventos no hay qué vender. En modo operación no se puede entrar a Eventos.
function dibujarSinEventos() {
  const enOperacion = document.body.classList.contains('modo-operacion');
  return dibujarSinVender(`
    <h2>No hay un evento para atender</h2>
    <p class="texto-suave">${enOperacion ? 'Pídele al dueño que lo cree.' : 'Créalo y aquí aparecen sus productos y precios.'}</p>
    ${enOperacion ? '' : `<a class="boton ancho" href="#calendario">${icono('mas')}Crear evento</a>`}`);
}

// Tarjeta con el camión dormido: cuando ahora no se puede vender.
function dibujarSinVender(contenido) {
  return `<section class="tarjeta caja-al-centro caja-sin-vender">${dibujarCamion({ dormido: true })}${contenido}</section>`;
}

// Los eventos que se pueden abrir, si hay más de uno.
function dibujarEventos() {
  if (eventosDisponibles.length < 2) return '';
  const filas = eventosDisponibles.map((e) => {
    const { dia, semana } = partesDeFecha(e.fecha);
    const elegido = e.id === evento.id;
    return `
      <li><button type="button" class="fila" data-accion="elegir-evento" data-id="${escaparHtml(e.id)}" aria-pressed="${elegido}">
        <span class="fecha-dia">${semana}<strong>${dia}</strong></span>
        <span class="fila-texto"><strong>${escaparHtml(e.tipo)} en ${escaparHtml(e.lugar ?? '')}</strong>
          <small>${escaparHtml(e.horaInicio)}–${escaparHtml(e.horaFin)} · ${tiempoDelEvento(e).texto}</small></span>
        <i class="caja-marca">${elegido ? icono('listo') : ''}</i></button></li>`;
  }).join('');
  return `<section class="tarjeta"><h2>¿Qué evento vas a atender?</h2><ul class="lista">${filas}</ul></section>`;
}

// Antes de vender: el evento, los avisos y el sencillo con que parte la caja.
function dibujarInicio() {
  const cantidad = evento.productos.length;
  return `
    <div class="caja-al-centro">
      <section class="tarjeta caja-portada">
        <h2>${escaparHtml(evento.tipo)}${evento.lugar ? ` en ${escaparHtml(evento.lugar)}` : ''}</h2>
        <p>${textoCuandoEsElEvento()}</p>
        <p>${cantidad} ${cantidad === 1 ? 'producto' : 'productos'}</p>
        ${dibujarCamion()}
      </section>
      ${avisoDeFecha()}
      ${avisoDeCarga()}
      <section class="tarjeta">
        <label class="campo">¿Con cuánto sencillo parte la caja?
          <input id="caja-sencillo" type="text" inputmode="numeric" autocomplete="off" data-pesos placeholder="Ej.: 30000"></label>
        <div class="caja-opciones">${SENCILLOS_RAPIDOS.map((monto) => `
          <button type="button" class="caja-opcion" data-accion="sencillo-rapido" data-id="${monto}">${formatoPesos(monto)}</button>`).join('')}</div>
        <button type="button" class="boton ancho" data-accion="iniciar">Iniciar evento</button>
      </section>
      ${dibujarEventos()}
    </div>`;
}

// Un evento de otro día que nadie cerró: sin esta pregunta, lo de hoy se vendería en ese evento.
function dibujarEventoOlvidado() {
  const vendidas = ventas.filter((venta) => !venta.anulada).length;
  return dibujarSinVender(`
    <h2>Este evento quedó abierto</h2>
    <p>${escaparHtml(evento.tipo)} · ${textoCuandoEsElEvento()} · <strong>${vendidas} ${vendidas === 1 ? 'venta' : 'ventas'}</strong></p>
    <p class="texto-suave">Ciérralo antes de vender, para no mezclar las ventas.</p>
    <a class="boton ancho" href="#cierre">Cerrar este evento</a>
    <button type="button" class="boton boton-secundario ancho" data-accion="seguir-evento">Seguir vendiendo en este</button>`);
}

function dibujarEventoCerrado() {
  return dibujarSinVender(`
    <h2>Evento cerrado</h2>
    <p class="texto-suave">Ya no se pueden registrar ventas en este evento.</p>
    <a class="boton ancho" href="#cierre">Ver resumen del cierre</a>
    <button type="button" class="boton boton-secundario ancho" data-accion="nuevo-evento">Empezar nuevo evento</button>`);
}

// Transferencias que el cajero todavía no confirma en su banco.
function dibujarTransferenciasPendientes() {
  const pendientes = ventas.filter(estaPorVerificar);
  if (pendientes.length === 0) return '';
  const filas = pendientes.map((venta) => `
    <li class="caja-pendiente">
      <div class="fila"><span class="fila-texto"><strong>#${venta.numero} ${escaparHtml(venta.nombre)}</strong><small>${horaCorta(venta.hora)}</small></span>
        <span class="fila-monto">${formatoPesos(venta.total)}</span></div>
      <div class="caja-opciones">
        <button type="button" class="boton caja-verde" data-accion="verificar" data-id="${escaparHtml(venta.id)}">Llegó</button>
        <button type="button" class="boton caja-rojo" data-accion="anular" data-id="${escaparHtml(venta.id)}">No llegó</button>
      </div>
    </li>`).join('');
  return dibujarPanel({
    id: 'transferencias', dibujo: 'banco', color: 'azul', titulo: `${pendientes.length} por verificar`,
    detalle: sumarTotales(pendientes), cuerpo: `<ul class="lista">${filas}</ul>`,
  });
}

function dibujarEncabezadoEvento() {
  const conMusica = ambienteEncendido();
  const callado = estaEnSilencio();
  return `
    <section class="tarjeta caja-evento">
      <div class="cabecera">
        <h2>${escaparHtml(evento.tipo)} <small>en curso${evento.horaFin ? ` hasta las ${escaparHtml(evento.horaFin)}` : ''}</small></h2>
        <button type="button" class="boton-redondo caja-sonido" data-accion="ambiente" aria-pressed="${conMusica}"
          aria-label="${conMusica ? 'Apagar música de ambiente' : 'Encender música de ambiente'}">${icono('musica')}</button>
        <button type="button" class="boton-redondo caja-sonido" data-accion="silencio" aria-pressed="${!callado}"
          aria-label="${callado ? 'Activar sonido y vibración' : 'Silenciar sonido y vibración'}">${icono(callado ? 'mudo' : 'sonido')}</button>
      </div>
      ${dibujarCarretera(evento)}
      <div class="caja-enlaces">
        <small class="texto-suave caja-sencillo-inicial">Sencillo ${formatoPesos(cajaEvento.sencilloInicial)}</small>
        <button type="button" class="boton-texto" data-accion="abrir-incidente" aria-expanded="${panelIncidente}">Anotar incidente</button>
        <a class="boton-texto" href="#cierre">Cerrar evento</a>
      </div>
    </section>`;
}

// ---------- Incidentes (opcional): "se cayó una bandeja de palta" ----------

const MOTIVOS_INCIDENTE = { 'se-cayo': 'Se cayó', 'se-quemo': 'Se quemó', 'se-echo-a-perder': 'Se echó a perder', otro: 'Otro' };
const textoMotivo = (motivo) => MOTIVOS_INCIDENTE[motivo] ?? motivo;

function anotarIncidente() {
  const insumoId = raiz.querySelector('#caja-incidente-insumo').value;
  const cantidad = leerCantidad(raiz.querySelector('#caja-incidente-cantidad').value);
  if (!insumoId || !(cantidad > 0)) {
    avisoFlotante = { texto: 'Elige el insumo y cuánto se perdió' };
    return;
  }
  const incidente = registrarIncidente(evento.id, insumoId, cantidad, motivoIncidente);
  const insumo = stock[insumoId];
  registrarAgotamientos();  // si por el incidente se acabó algo, queda la hora
  mensajeIncidente = `Anotado: ${escribirCantidad(incidente.cantidad)} ${escaparHtml(insumo.unidad)} de ${escaparHtml(insumo.nombre)} (${textoMotivo(motivoIncidente).toLowerCase()}).`;
  motivoIncidente = 'se-cayo';
}

// Una pérdida grande durante el evento: qué insumo, cuánto y por qué. Se descuenta del camión.
function dibujarPanelIncidente() {
  if (!panelIncidente) return '';
  const cabecera = `
      <div class="cabecera"><h2>Anotar incidente</h2>
        <button type="button" class="boton-redondo" data-accion="cerrar-incidente" aria-label="Cerrar">${icono('cerrar')}</button></div>`;
  if (!hayCarga()) {
    return `<section class="tarjeta">${cabecera}<p class="texto-suave">Primero hay que confirmar la carga del camión en Inventario.</p></section>`;
  }
  const opciones = Object.entries(stock)
    .filter(([, insumo]) => insumo.cantidad > 0)
    .map(([id, insumo]) => `<option value="${escaparHtml(id)}">${escaparHtml(insumo.nombre)} · quedan ${escribirCantidad(insumo.cantidad)} ${escaparHtml(insumo.unidad)}</option>`)
    .join('');
  const motivos = Object.entries(MOTIVOS_INCIDENTE).map(([id, texto]) => `
    <button type="button" class="caja-opcion caja-motivo" data-accion="motivo-incidente" data-id="${id}" aria-pressed="${motivoIncidente === id}">${texto}</button>`).join('');
  const anotados = incidentes.filter((i) => i.eventoId === evento.id).map((i) => `
    <li class="fila"><span class="fila-texto">${escaparHtml(buscarInsumo(i.insumoId).nombre)}<small>${escaparHtml(textoMotivo(i.motivo))} · ${horaCorta(i.hora)}</small></span>
      <span class="fila-monto">${escribirCantidad(i.cantidad)} ${escaparHtml(buscarInsumo(i.insumoId).unidad)}</span></li>`).join('');
  return `
    <section class="tarjeta">
      ${cabecera}
      ${mensajeIncidente ? `<p class="mensaje" role="status">${mensajeIncidente}</p>` : ''}
      <div class="caja-incidente-campos">
        <label class="campo">¿Qué se perdió?
          <select id="caja-incidente-insumo"><option value="">Elige un insumo…</option>${opciones}</select></label>
        <label class="campo">¿Cuánto? <span id="caja-incidente-unidad" class="texto-suave"></span>
          <input id="caja-incidente-cantidad" type="text" inputmode="decimal" autocomplete="off" placeholder="Ej.: 500"></label>
      </div>
      <div class="caja-opciones">${motivos}</div>
      <button type="button" class="boton ancho" data-accion="anotar-incidente">Anotar</button>
      ${anotados ? `<ul class="lista">${anotados}</ul>` : ''}
    </section>`;
}

function dibujar() {
  firmaDibujada = firmaActual();
  listosDibujados = idsListos();
  medioDibujado = medioActual();
  const avisoMensaje = (clase = '') => (mensaje ? `<div class="mensaje ${clase}" role="status">${mensaje}</div>` : '');
  if (cajaEvento.cerrado) {
    raiz.innerHTML = dibujarEventoCerrado();
    return;
  }
  if (!cajaEvento.iniciado) {
    raiz.innerHTML = avisoMensaje('caja-al-centro') + (evento.id ? dibujarInicio() : dibujarSinEventos());
    return;
  }

  if (quedoAbierto(evento) && seguirVendiendoEn !== evento.id) {
    raiz.innerHTML = dibujarEventoOlvidado();
    return;
  }

  const hayPedido = productosSinCobrar() > 0;

  // El aviso ("Pedido #12…") va donde está mirando el cajero: en celular, arriba de los productos;
  // en computador, en el pedido.
  raiz.innerHTML = `
    <div class="caja-partes ${pedidoAbierto ? 'caja-viendo-pedido' : ''}">
      <div class="caja-vender">
        ${avisoMensaje('caja-solo-chico')}
        ${dibujarEncabezadoEvento()}
        ${dibujarPanelIncidente()}
        <div class="caja-pendientes">${parteViva('por-pagar')}${parteViva('transferencias')}${parteViva('en-cocina')}</div>
        ${parteViva('alerta-stock')}
        ${parteViva('productos')}
        ${parteViva('stock')}
        ${dibujarBarraTotal()}
      </div>
      <div class="caja-lado-pedido">
        <button type="button" class="boton-texto caja-solo-chico" data-accion="ver-productos">${icono('vuelve')}Agregar más productos</button>
        ${avisoMensaje()}
        <section class="tarjeta" id="caja-pedido">
          <div class="cabecera"><h2>Pedido ${cajaEvento.ultimoNumero + 1}</h2>
            ${hayPedido ? '<button type="button" class="boton-texto" data-accion="vaciar">Vaciar</button>' : ''}</div>
          ${hayPedido ? parteViva('lineas') : '<p class="texto-suave caja-vacio">Toca un producto para agregarlo</p>'}
          <p class="caja-total">Total <strong>${formatoPesos(totalPedido())}</strong></p>
          ${dibujarCanal()}
          <div class="caja-opciones caja-medios">${mediosDisponibles().map(dibujarBotonPago).join('')}</div>
          ${dibujarVuelto(hayPedido)}
          <div class="caja-pie">${dibujarResultadoVuelto(hayPedido)}${dibujarBotonCobrar(hayPedido)}</div>
        </section>
      </div>
    </div>`;
}

// ---------- Cambios que llegan de otro celular (Cocina en vivo, M4) ----------
// Se cambian solo las partes que dependen de las ventas y del stock. El cliente, el teclado y el monto
// recibido no se tocan, aunque se esté escribiendo.

const PARTES_VIVAS = {
  'por-pagar': dibujarPorPagar,
  transferencias: dibujarTransferenciasPendientes,
  'en-cocina': dibujarEnCocina,
  'alerta-stock': dibujarAlertaStock,
  productos: dibujarProductos,
  lineas: () => `<ul class="lista caja-lista">${Object.entries(pedido).map(dibujarLineaPedido).join('')}</ul>`,
  stock: dibujarStock,
};
const ESPERA_TOQUE = 600;          // milisegundos: no se mueve nada debajo del dedo
let firmaDibujada = '';
let listosDibujados = new Set();
let ultimoToque = 0;

function parteViva(nombre) {
  return `<div class="caja-viva" data-vivo="${nombre}">${PARTES_VIVAS[nombre]()}</div>`;
}

function idsListos() {
  return new Set(ventas.filter((venta) => venta.listo && !venta.anulada).map((venta) => venta.id));
}

// Qué pantalla corresponde: si cambia (ej.: otro celular cerró el evento), se dibuja entera.
function pantallaActual() {
  if (!cajaEvento.iniciado) return 'sin iniciar';
  return `${evento.id} ${cajaEvento.cerrado ? 'cerrado' : 'en curso'}`;
}

function cambioDePantalla() {
  return firmaDibujada.split('|')[0] !== pantallaActual();
}

// Resumen de lo que puede cambiar otro celular. Si no cambió, no hace falta tocar la pantalla.
function firmaActual() {
  if (!cajaEvento.iniciado || cajaEvento.cerrado) return pantallaActual();
  return [
    pantallaActual(),
    ventas.map((v) => [v.id, v.medioPago, v.pagado, v.verificada, v.anulada, v.listo].join(' ')).join(','),
    noAtendidos.length, Object.keys(agotamientos).join(' '),
    Object.entries(stock).map(([insumoId, { cantidad }]) => `${insumoId} ${cantidad}`).join(','),
  ].join('|');
}

function alPasarUnSegundo() {
  if (location.hash !== '#caja') {
    clearInterval(relojVivo);
    return;
  }
  if (Date.now() - ultimoToque < ESPERA_TOQUE || firmaActual() === firmaDibujada) return;
  ponerAlDia();
}

function ponerAlDia() {
  const partes = raiz.querySelectorAll('[data-vivo]');
  if (cambioDePantalla() || partes.length === 0) {
    const seInicio = firmaDibujada === 'sin iniciar' && cajaEvento.iniciado;
    if (seInicio) mensaje = 'Este evento ya se había iniciado en otro celular.';
    dibujar();
    if (seInicio) sonar('inicio');
    return;
  }
  // El medio más usado puede cambiar con las ventas del otro celular, pero no a mitad de un pedido.
  if (productosSinCobrar() > 0) medioElegido ??= medioDibujado;
  const anunciados = anunciarLosDeCocina();
  sinMoverLaPantalla(() => partes.forEach(redibujarParte));
  firmaDibujada = firmaActual();
  listosDibujados = idsListos();
  if (anunciados) {
    sonar('listo');
    animar(raiz.querySelector('[data-en-cocina]'), 'efecto-rebote');
  }
  mostrarAvisoFlotante();
}

function redibujarParte(parte) {
  const abierto = parte.querySelector('details')?.open;
  const nueva = document.createElement('template');
  nueva.innerHTML = PARTES_VIVAS[parte.dataset.vivo]();
  const desplegable = nueva.content.querySelector('details');
  if (desplegable && abierto !== undefined) desplegable.open = abierto;
  if (nueva.innerHTML !== parte.innerHTML) parte.replaceChildren(nueva.content);
}

// Avisa de los pedidos que otro celular marcó listos. Devuelve si había alguno.
function anunciarLosDeCocina() {
  if (avisoListoDe && !buscarVenta(avisoListoDe)?.listo) {  // Cocina lo devolvió a la cola
    avisoListoDe = null;
    mensajeCocina = '';
  }
  const nuevos = ventas.filter((venta) => venta.listo && !venta.anulada && !listosDibujados.has(venta.id));
  if (nuevos.length === 0) return false;
  const ultimo = nuevos.at(-1);
  anunciarListo(ultimo);
  const texto = nuevos.length === 1 ? `Listo en cocina: #${ultimo.numero} de ${ultimo.nombre}` : `${nuevos.length} pedidos listos en cocina`;
  avisoFlotante = { texto, tono: 'bien' };
  return true;
}

// Si arriba aparece o desaparece un pendiente, los productos quedan donde los está mirando el cajero.
function sinMoverLaPantalla(cambiar) {
  const productosEnPantalla = raiz.querySelector('.caja-productos');
  const productosALaVista = productosEnPantalla.getBoundingClientRect().top < window.innerHeight / 2;
  const antes = productosEnPantalla.getBoundingClientRect().top;
  cambiar();
  if (productosALaVista) raiz.closest('main').scrollTop += raiz.querySelector('.caja-productos').getBoundingClientRect().top - antes;
}

export function mostrar(contenedor) {
  // Se dibuja dentro de un div propio: así el "clic" no queda pegado al <main>
  // cuando se cambia de pestaña.
  contenedor.innerHTML = `<style>${ESTILOS}${ESTILOS_EFECTOS}${ESTILOS_DECORACION}</style>`;
  mensaje = '';  // el aviso de la última venta no se repite al volver a la pestaña
  raiz = document.createElement('div');
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('pointerdown', () => { ultimoToque = Date.now(); });
  raiz.style.overflowAnchor = 'none';  // el lugar de la pantalla lo cuida sinMoverLaPantalla
  // Los datos del cliente se guardan al escribir, para no perderlos cuando se redibuja.
  raiz.addEventListener('input', (evento) => {
    const campo = evento.target.dataset.cliente;
    if (campo) cliente[campo] = evento.target.value;
    // En los campos de pesos quedan solo los números: "30.000" → "30000".
    if ('pesos' in evento.target.dataset) {
      const limpio = limpiarEntero(evento.target.value);
      if (limpio !== evento.target.value) evento.target.value = limpio;
    }
    if (evento.target.id === 'caja-recibido') {
      recibido = leerPesos(evento.target.value);
      actualizarVuelto();
    }
  });
  // Se recuerda qué paneles quedaron abiertos, para que no se cierren al redibujar.
  raiz.addEventListener('toggle', ({ target: panel }) => {
    if (!panel.dataset.panel || !panel.isConnected) return;
    if (panel.open) panelesAbiertos.add(panel.dataset.panel); else panelesAbiertos.delete(panel.dataset.panel);
  }, true);
  // Al elegir el insumo del incidente se muestra su unidad (g, unid., etc.).
  raiz.addEventListener('change', (evento) => {
    if (evento.target.id !== 'caja-incidente-insumo') return;
    const insumo = stock[evento.target.value];
    raiz.querySelector('#caja-incidente-unidad').textContent = insumo ? `(${insumo.unidad})` : '';
  });
  contenedor.appendChild(raiz);
  vigilarSalidaDeCaja();
  firmaDibujada = firmaActual();  // mientras se lee el evento, el reloj no dibuja nada
  clearInterval(relojVivo);
  relojVivo = setInterval(alPasarUnSegundo, 1000);
  clearInterval(relojEvento);
  relojEvento = setInterval(() => {
    if (location.hash !== '#caja') clearInterval(relojEvento);
    else actualizarTiempo(raiz, evento);
  }, 20000);
  iniciarAmbiente();  // si ya se tocó algo antes en la app, la música vuelve al entrar
  abrirCaja();
}

// Con el evento ya iniciado se dibuja de inmediato. Si no, primero se lee el Calendario
// (leer es asíncrono, así que un error aquí no lo alcanza a atrapar app.js).
async function abrirCaja() {
  try {
    if (!cajaEvento.iniciado) await prepararInicio();
    else await actualizarCarga();
    dibujar();
  } catch (error) {
    console.error('Error al abrir la Caja:', error);
    raiz.innerHTML = tarjetaSinDatosDelEvento();
  }
}

// La música de ambiente suena solo mientras se está en Caja:
// se apaga al ir a otra pestaña o al minimizar la app, y vuelve al regresar.
let vigilando = false;
function vigilarSalidaDeCaja() {
  if (vigilando) return;
  vigilando = true;
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#caja') detenerAmbiente();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) detenerAmbiente();
    else if (location.hash === '#caja') iniciarAmbiente();
  });
}

// Escuchar a los otros celulares (M3). La app carga este archivo aunque se abra directo en Cocina, así que
// esto sirve para las tres pantallas que usan el evento. Al iniciarlo, cerrarlo o cambiarlo, se ajusta solo.
const PANTALLAS_DEL_EVENTO = ['#caja', '#cocina', '#cierre'];
setInterval(() => {
  if (PANTALLAS_DEL_EVENTO.includes(location.hash)) escucharCambios();
}, 1000);

// Estilos solo de Caja. Lo que se repite en otras pantallas está en css/estilos.css.
const ESTILOS = `
  .caja-viva { display: contents; }  /* solo marca qué se pone al día: no cambia el diseño */
  .caja-al-centro { width: 100%; max-width: 640px; margin-inline: auto; }

  /* Celular: se ven los productos o el pedido, no los dos */
  .caja-lado-pedido, .caja-viendo-pedido .caja-vender { display: none; }
  .caja-viendo-pedido .caja-lado-pedido { display: block; }
  .caja-lado-pedido > .mensaje { display: none; }

  /* Antes de vender */
  .caja-portada { position: relative; background: var(--color-principal); color: #fff; }
  .caja-portada h2 { margin-right: 116px; font-size: 1.35rem; overflow-wrap: anywhere; }
  .caja-portada p { margin: 0 116px 0 0; }
  .caja-portada .deco-boton-camion { position: absolute; right: 14px; top: calc(50% - 32px); width: 104px; }
  .caja-sin-vender { display: grid; gap: 8px; padding: 24px 20px; text-align: center; }
  .caja-sin-vender :is(h2, p) { margin: 0; }
  .caja-sin-vender .deco-boton-camion { width: 150px; margin: 0 auto 8px; opacity: 0.85; }
  .caja-marca { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; box-shadow: inset 0 0 0 2px #c4c8ce; color: #fff; }
  [aria-pressed="true"] > .caja-marca { background: var(--color-principal); box-shadow: none; }
  .caja-marca .icono { width: 16px; height: 16px; stroke-width: 3; }

  /* Botones para elegir: canal, medio de pago, motivo, sencillo */
  .caja-opciones { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .caja-opciones > * { flex: 1 1 88px; }
  .caja-medios > * { flex-basis: 76px; }
  .caja-opcion {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-width: 0; min-height: 48px; padding: 8px 4px;
    border: 1px solid var(--color-borde); border-radius: var(--radio); background: var(--color-tarjeta); color: var(--color-texto);
    font: inherit; font-size: 0.85rem; font-weight: 600; cursor: pointer;
  }
  .caja-opcion[aria-pressed="true"] { border-color: var(--color-principal); background: var(--color-principal-suave); color: var(--color-principal-oscuro); box-shadow: inset 0 0 0 1px var(--color-principal); }
  .caja-opcion:active { background: var(--color-principal-suave); }

  /* Evento en curso */
  .caja-evento .cabecera { gap: 0; margin-bottom: 4px; }
  .caja-evento h2 { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .caja-evento h2 small { color: var(--color-bien); font-size: 0.85rem; font-weight: 600; }
  .caja-sonido[aria-pressed="true"] { color: var(--color-principal); }
  .caja-enlaces { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 14px; }
  .caja-evento .caja-enlaces { margin-top: 4px; }
  .caja-incidente-campos { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0 10px; }

  /* Pendientes */
  .caja-panel { padding-block: 4px; }
  .caja-panel summary { list-style: none; cursor: pointer; }
  .caja-panel summary::-webkit-details-marker { display: none; }
  .caja-panel summary > .icono { transition: transform 0.16s; }
  .caja-panel[open] summary > .icono { transform: rotate(90deg); }
  .caja-panel[open] { padding-bottom: 12px; }
  .caja-panel ul { padding: 0; }
  .caja-pendiente { padding: 4px 0 6px; list-style: none; }
  .caja-pendiente .caja-opciones { margin-bottom: 4px; }
  .caja-panel .boton { min-height: 44px; }
  .boton.caja-verde, .boton.caja-cobrar { background: var(--color-bien); }
  .boton.caja-verde:active, .boton.caja-cobrar:active { background: #0f6a31; }
  .boton.caja-rojo { background: var(--color-mal-suave); color: var(--color-mal); }
  .tarjeta + .caja-stock-alerta, .caja-stock-alerta { display: flex; flex-wrap: wrap; gap: 0 14px; margin: 0 0 10px; padding: 8px 12px; font-size: 0.9rem; font-weight: 500; }
  .caja-sin-stock { font-size: 0.85rem; text-align: center; }

  /* Productos */
  .caja-chips { display: flex; gap: 8px; margin: 0 calc(var(--espacio) * -1) 12px; padding: 2px var(--espacio); overflow-x: auto; scrollbar-width: none; }
  .caja-chips button {
    flex: none; min-height: 42px; padding: 0 16px; border: 1px solid var(--color-borde); border-radius: 21px;
    background: var(--color-tarjeta); color: inherit; font: inherit; font-size: 0.95rem; font-weight: 600; cursor: pointer;
  }
  .caja-chips [aria-pressed="true"] { border-color: var(--color-carbon); background: var(--color-carbon); color: #fff; }
  .caja-productos { display: grid; grid-template-columns: repeat(auto-fill, minmax(134px, 1fr)); gap: 10px; margin-bottom: var(--espacio); }
  .caja-producto {
    position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; min-height: 126px; padding: 12px 8px;
    border: 1px solid transparent; border-radius: var(--radio-tarjeta); background: var(--color-tarjeta); color: var(--color-texto);
    box-shadow: var(--sombra); font: inherit; line-height: 1.25; text-align: center; cursor: pointer; touch-action: manipulation; transition: box-shadow 0.16s;
  }
  .caja-producto:active { border-color: var(--color-principal); }
  .caja-imagen { display: grid; place-items: center; height: 58px; color: var(--color-texto-suave); }
  .caja-imagen svg:not(.icono) { display: block; }
  .caja-nombre { flex: 1; display: grid; place-items: center; font-size: 0.92rem; font-weight: 600; overflow-wrap: anywhere; }
  .caja-precio { color: var(--color-texto-suave); font-size: 0.85rem; }
  .caja-pocos { color: var(--color-ojo); font-weight: 650; }
  .caja-precio.mal { color: var(--color-mal); font-weight: 650; }
  .caja-agotado .caja-imagen { filter: grayscale(1); opacity: 0.45; }
  .caja-contador {
    position: absolute; top: 8px; right: 8px; display: grid; place-items: center; min-width: 28px; height: 28px; padding: 0 6px;
    border-radius: 14px; background: var(--color-principal); color: #fff; font-weight: 700;
  }
  .caja-barra { position: sticky; bottom: -26px; z-index: 2; justify-content: space-between; width: 100%; min-height: 56px; box-shadow: 0 8px 20px rgb(20 24 31 / 0.25); }

  /* Pedido */
  .caja-vacio { padding: 14px 0; text-align: center; }
  .caja-linea .cantidad strong { min-width: 30px; text-align: center; }
  .cantidad button:disabled { opacity: 0.4; cursor: not-allowed; }
  .tarjeta .caja-total { display: flex; align-items: baseline; justify-content: space-between; margin: 4px 0 14px; padding-top: 12px; border-top: 1px solid var(--color-borde); font-weight: 600; }
  .caja-total strong { font-size: 1.6rem; letter-spacing: -0.02em; }
  .caja-cliente { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 0 10px; }
  .caja-cliente .campo:first-child { grid-column: 1 / -1; }
  .caja-cliente small { font-weight: 400; }
  .caja-vuelto .campo { margin-bottom: 6px; }
  .caja-billetes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; }
  .caja-billete {
    min-height: 44px; padding: 0 4px; border: 1px solid var(--color-borde); border-left: 6px solid var(--billete, var(--color-carbon)); border-radius: 8px;
    background: var(--color-tarjeta); color: var(--color-texto); font: inherit; font-size: 0.9rem; font-weight: 650; cursor: pointer;
  }
  .caja-billete:active { background: var(--color-gris); }
  .caja-vuelto .caja-vuelto-fila { display: flex; gap: 4px; }
  .caja-pie { position: sticky; bottom: -36px; margin: 0 calc(var(--espacio) * -1) calc(var(--espacio) * -1); padding: 10px var(--espacio) var(--espacio); border-radius: var(--radio-tarjeta); background: var(--color-tarjeta); }
  .tarjeta .caja-vuelto-resultado { margin: 0 0 8px; font-size: 1.3rem; font-weight: 700; text-align: center; }
  .caja-vuelto-resultado:empty { display: none; }
  .caja-cobrar { min-height: 56px; font-size: 1.1rem; }
  .caja-mensaje-vuelto { display: block; margin-top: 4px; font-size: 1.4rem; }

  .caja-flotante {
    position: fixed; left: 50%; bottom: calc(var(--alto-barra-pestanas) + var(--margen-seguro-abajo) + 94px); z-index: 9; pointer-events: none; transform: translateX(-50%);
    width: max-content; max-width: 90vw; margin: 0; padding: 11px 18px; border-radius: 22px; background: var(--color-carbon); color: #fff;
    font-weight: 600; text-align: center; box-shadow: var(--sombra-alta); animation: caja-flotante-sube 0.2s ease-out;
  }
  .caja-flotante.bien { background: var(--color-bien); }
  .caja-flotante.ojo { background: var(--color-mal); }
  @keyframes caja-flotante-sube { from { opacity: 0; transform: translate(-50%, 14px); } }
  @media (hover: hover) { .caja-producto:hover { box-shadow: var(--sombra-alta); } }

  .caja-pendientes { display: grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap: 0 8px; align-items: start; }
  .caja-panel[open] { grid-column: 1 / -1; }
  /* Celular: los pendientes en una sola fila, para que los productos queden cerca */
  @media (max-width: 639px) {
    .caja-sencillo-inicial { display: none; }
    .caja-evento { margin-bottom: 10px; padding-block: 6px; }
    .caja-evento :is(.cabecera, .caja-enlaces) { margin-block: 0; }
    .caja-pendientes .caja-panel { margin-bottom: 10px; }
    .caja-pendientes:has(.caja-viva:not(:empty) ~ .caja-viva:not(:empty)) .caja-panel:not([open]) { padding: 10px 4px; }
    .caja-pendientes:has(.caja-viva:not(:empty) ~ .caja-viva:not(:empty)) .caja-panel:not([open]) .fila { flex-direction: column; gap: 4px; min-height: 0; padding: 0; text-align: center; }
    .caja-pendientes:has(.caja-viva:not(:empty) ~ .caja-viva:not(:empty)) .caja-panel:not([open]) .cuadro { width: 32px; height: 32px; }
    .caja-pendientes:has(.caja-viva:not(:empty) ~ .caja-viva:not(:empty)) .caja-panel:not([open]) .fila > .icono { display: none; }
    .caja-pendientes:has(.caja-viva:not(:empty) ~ .caja-viva:not(:empty)) .caja-panel:not([open]) strong { font-size: 0.85rem; }
  }
  @media (max-width: 379px) { .caja-medios .caja-opcion { padding-inline: 2px; font-size: 0.75rem; } }
  @media (min-width: 640px) {
    .caja-pendientes { grid-template-columns: repeat(auto-fit, minmax(212px, 1fr)); gap: 0 var(--espacio); }
    .caja-pendientes .caja-panel { padding-inline: 12px; }
    .caja-pendientes summary { gap: 9px; }
    .caja-pendientes summary strong { white-space: nowrap; }
    .caja-productos { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
  }
  /* Computador: el pedido siempre a la vista, al lado de los productos */
  @media (min-width: 1000px) {
    .caja-partes { display: grid; grid-template-columns: minmax(0, 1fr) 370px; gap: 20px; align-items: start; }
    .caja-lado-pedido, .caja-viendo-pedido .caja-vender { display: block; }
    /* Si no cabe entero se desliza por dentro, con el botón de cobrar siempre a la vista */
    .caja-lado-pedido { position: sticky; top: 0; max-height: calc(100vh - 82px); margin: 0 -8px; padding: 0 8px 4px; overflow-y: auto; scrollbar-width: thin; }
    .caja-lado-pedido .tarjeta { margin-bottom: 0; }
    .caja-pie { bottom: -4px; }
    #caja-pedido .caja-opciones { margin-bottom: 10px; }
    #caja-pedido .caja-opciones:not(.caja-medios) .caja-opcion { flex-direction: row; min-height: 44px; }
    .caja-lado-pedido > .mensaje { display: block; }
    .caja-solo-chico, .caja-barra { display: none; }
    .caja-chips { margin-inline: 0; padding-inline: 0; }
  }
`;
