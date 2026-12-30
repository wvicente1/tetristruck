// Pestaña Caja (modo operación).
// Responsable: Persona 3 (Matias).
//
// Venta rápida: el cajero toca productos, ve el total y cobra con un solo toque
// en el medio de pago. Al cobrar se descuentan los insumos según la receta.
//
// Antes de vender se inicia el evento con el sencillo (dinero para dar vuelto).
// El evento viene del Calendario: solo se muestran sus productos, con el precio de ese evento
// (qué evento se abre: caja-evento.js).
// Los datos del evento, el stock y las ventas están en evento-en-curso.js (los comparte con Cierre).

import { dibujoProducto, iconoSeCayo } from './caja-dibujos.js';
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
import { agruparPorCategoria, esParaHoy, estiloDeCategoria, eventosParaCaja, quedoAbierto, yaTermino } from './caja-evento.js';
import {
  dibujarEscena, dibujarEntradas, dibujarPizarra, dibujarCarretera, dibujarCamionDormido, dibujoMisterioso,
  actualizarTiempo, subirPersiana, jugar, sonarAmbiente, ESTILOS_DECORACION,
} from './caja-decoracion.js';
import { textoHorario } from '../logica/eventos.js';
import { descontarPorReceta, devolverPorReceta } from '../logica/stock.js';
import { leerEventos } from '../datos.js';
import { pedidosEnCola, esperaEstimada, textoEspera } from './cocina-calculos.js';
import { leerPesos, leerCantidad, escribirCantidad } from './caja-numeros.js';
import { guardarAvance, recuperarEvento, actualizarCarga, escucharCambios } from './evento-guardado.js';
import { limpiarEntero } from './calendario-ayudantes.js';

// ---------- Estado de la pantalla ----------

let pedido = {};                   // pedido actual: { productoId: cantidad }
let medioElegido = null;           // medio de pago que tocó el cajero (null = el más usado)
let mensaje = '';                  // aviso de "venta registrada"
let avisoFlotante = '';            // aviso corto abajo (ej: "anotado como no atendido")
let panelIncidente = false;        // panel de "¿pasó un accidente?" abierto
let motivoIncidente = 'se-cayo';
let mensajeIncidente = '';
let recibido = 0;                  // efectivo que pasó el cliente (para calcular el vuelto)
let canal = 'ventanilla';          // "ventanilla" o "whatsapp" (los de WhatsApp se ingresan a mano)
let cliente = { nombre: '', telefono: '', retiro: '' };  // retiro vacío = lo antes posible
let cocinaAbierta = false;         // lista "En cocina" desplegada (para marcar listos desde la caja)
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
    avisoFlotante = '✍️ Escribe el nombre del cliente para enviar el pedido';
    return;
  }
  if (esWhatsApp && !cliente.telefono.trim()) {
    avisoFlotante = '💬 Para un pedido de WhatsApp falta el teléfono';
    return;
  }
  if (faltaEfectivo(medio)) {
    avisoFlotante = `💵 Faltan ${formatoPesos(totalPedido() - recibido)}: pide el resto o borra el monto`;
    return;
  }

  const noAlcanza = productoQueNoAlcanza();
  if (noAlcanza) {
    avisoFlotante = `⚠️ Ya no queda stock para todo: quita ${noAlcanza.nombre} del pedido`;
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
  mensaje = `✅ Pedido #${venta.numero}${quien} · ${formatoPesos(venta.total)} ${como}.`;
  if (!venta.retiro) mensaje += ` <span class="caja-mensaje-espera">⏱️ Espera ${textoEspera(espera)}</span>`;
  if (esWhatsApp) {
    // Se abre solo el chat del cliente con el mensaje escrito; el cajero solo aprieta "Enviar".
    const link = linkConfirmarPedido(venta, espera);
    window.open(link, '_blank', 'noopener');
    mensaje += `<br><a class="boton caja-wsp" href="${link}" target="_blank" rel="noopener">Abrir WhatsApp de nuevo</a>`;
  }

  if (medio === 'efectivo' && recibido > venta.total) {
    mensaje += `<br><span class="caja-mensaje-vuelto">💵 Entrega ${formatoPesos(recibido - venta.total)} de vuelto</span>`;
  }

  // El próximo pedido parte limpio: ventanilla, sin cliente y con el medio más usado.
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

const YA_CAMBIO = '🔄 Ese pedido ya había cambiado en otro celular. La pantalla quedó al día.';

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
  mensaje = `✅ Pedido #${venta.numero} pagado: ${formatoPesos(venta.total)} en ${MEDIOS_PAGO[medio].toLowerCase()}.`;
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

// Cambiar de evento no debe borrar el sencillo que ya se escribió ni mover la fila de entradas.
function cambiarEvento(eventoId) {
  const sencillo = raiz.querySelector('#caja-sencillo').value;
  const corrido = raiz.querySelector('.deco-entradas').scrollLeft;
  usarEvento(eventosDisponibles.find((e) => e.id === eventoId));
  dibujar();
  const entradas = raiz.querySelector('.deco-entradas');
  const elegida = entradas.querySelector('[aria-pressed="true"]');
  entradas.scrollLeft = corrido;  // parte donde estaba y se desliza hasta centrar la elegida
  entradas.scrollTo({ left: elegida.offsetLeft - (entradas.clientWidth - elegida.offsetWidth) / 2, behavior: 'smooth' });
  elegida.focus({ preventScroll: true });
  sonarAmbiente(evento.tipo);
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
    mensaje = `❌ Venta anulada: ${formatoPesos(venta.total)}. La comida ${donde}, así que no vuelve al stock.`;
    return;
  }
  for (const item of venta.items) {
    devolverPorReceta(buscarProducto(item.productoId), item.cantidad, stock);
  }
  // Si con lo devuelto un producto vuelve a alcanzar, deja de estar agotado.
  for (const productoId of Object.keys(agotamientos)) {
    if (unidadesPosibles(buscarProducto(productoId), false) > 0) delete agotamientos[productoId];
  }
  mensaje = `❌ Venta anulada: ${formatoPesos(venta.total)}. Los productos volvieron al stock.`;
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
  mensajeCocina = `✅ Pedido #${venta.numero} de ${escaparHtml(venta.nombre)} listo.`;
  if (venta.canal === 'whatsapp' && venta.telefono) {
    mensajeCocina += ` <a class="boton caja-wsp" href="${linkAvisarListo(venta)}" target="_blank" rel="noopener">💬 Avisar listo</a>`;
  }
}

// Tocaron un producto agotado: no se vende, pero se anota como pedido no atendido.
function registrarNoAtendido(productoId) {
  noAtendidos.push({ id: crearId('no-atendido'), eventoId: evento.id, productoId, hora: new Date().toISOString() });
  const producto = buscarProducto(productoId);
  avisoFlotante = `🙋 ${producto.nombre} agotado · anotado como pedido no atendido (${noAtendidosDe(productoId)})`;
}

// Aviso que aparece un momento abajo de la pantalla, donde está mirando el cajero.
function mostrarAvisoFlotante() {
  if (!avisoFlotante) return;
  const aviso = document.createElement('p');
  // Verde si es una buena noticia, naranjo si hay que hacer algo; los demás, oscuros como siempre.
  const color = { '✅': 'caja-flotante-listo', '⚠': 'caja-flotante-cuidado' }[[...avisoFlotante][0]] ?? '';
  aviso.className = `caja-flotante ${color}`;
  aviso.setAttribute('role', 'status');
  aviso.textContent = avisoFlotante;
  raiz.appendChild(aviso);
  avisoFlotante = '';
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
    jugar(boton);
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
  if (accion === 'ver-pedido') {
    document.getElementById('caja-pedido').scrollIntoView({ behavior: 'smooth' });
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
    cocinaAbierta = true;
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
      boton.classList.toggle('caja-motivo-activo', activo);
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
  dibujar();
  mostrarAvisoFlotante();
  aplicarEfectos(accion, id, antes);
  if (ACCIONES_QUE_GUARDAN.includes(accion)) guardarYAvisar();
}

// Lo que cambia ventas, incidentes o la caja se guarda al tiro. Armar el pedido no se guarda.
const ACCIONES_QUE_GUARDAN = [
  'iniciar', 'cobrar', 'pagar', 'verificar', 'anular', 'no-vino', 'cocina-listo', 'no-atendido', 'anotar-incidente',
];

async function guardarYAvisar() {
  if (await guardarAvance()) return;
  avisoFlotante = '⚠️ No se pudo guardar en este celular. No cierres ni recargues la app.';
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
    sonar('persiana');
    subirPersiana();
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

// Una sección por categoría, en este orden, con su emoji. Los colores están en ESTILOS.
const CATEGORIAS = [
  { nombre: 'Comida', emoji: '🍽️' },
  { nombre: 'Empanadas', emoji: '🥟' },
  { nombre: 'Papas', emoji: '🍟' },
  { nombre: 'Bebidas', emoji: '🥤' },
  { nombre: 'Jugos naturales', emoji: '🧃' },
  { nombre: 'Dulces', emoji: '🍩' },
];

// Si el dueño inventa una categoría que Caja no conoce (ej: "Ensaladas"), sus productos
// salen en una sección con ese nombre, después de las conocidas. Su emoji y colores: estiloDeCategoria().
function emojiDeCategoria(nombre) {
  return CATEGORIAS.find((c) => c.nombre === nombre)?.emoji ?? estiloDeCategoria(nombre).emoji;
}

// Imagen del producto: la elige caja-dibujos.js (dibujo propio, biblioteca por nombre o
// genérico de la categoría). Si nada calza, el emoji de la categoría.
function imagenDe(producto) {
  if (producto.sinDatos) return dibujoMisterioso();
  return dibujoProducto(producto) ?? emojiDeCategoria(producto.categoria);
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
  else if (!agotado && quedan <= AVISO_QUEDAN_POCOS) {
    // Medidor tipo "estanque": se vacía a medida que quedan menos.
    etiqueta = `
      <span class="caja-quedan">Quedan ${quedan}
        <span class="caja-medidor" aria-hidden="true"><span style="width: ${(quedan / AVISO_QUEDAN_POCOS) * 100}%"></span></span>
      </span>`;
  }
  if (agotado) etiqueta = `<span class="caja-sello-agotado" aria-hidden="true">AGOTADO</span>${etiqueta}`;
  return `
    <button class="caja-producto ${agotado ? 'caja-agotado' : ''}" data-accion="${agotado ? 'no-atendido' : 'agregar'}"
      data-id="${escaparHtml(productoId)}">
      <span class="caja-emoji" aria-hidden="true">${imagenDe(producto)}</span>
      <span class="caja-nombre">${escaparHtml(producto.nombre)}</span>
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
    if (quedan <= 0) agotados.push(`${escaparHtml(producto.nombre)}${agotamientos[productoId] ? ` (${horaCorta(agotamientos[productoId])})` : ''}`);
    else if (quedan <= AVISO_QUEDAN_POCOS) pocos.push(`${escaparHtml(producto.nombre)} (${quedan})`);
  }
  if (pocos.length === 0 && agotados.length === 0) return '';
  return `
    <section class="caja-stock-alerta" role="status">
      ${pocos.length ? `<p><span class="efecto-luz efecto-luz-naranja" aria-hidden="true"></span><strong>Quedan pocos:</strong> ${pocos.join(', ')}</p>` : ''}
      ${agotados.length ? `<p><span class="efecto-luz efecto-luz-roja" aria-hidden="true"></span><strong>Agotados:</strong> ${agotados.join(', ')}</p>` : ''}
    </section>`;
}

// Solo lo que se vende en este evento: las categorías sin productos no se muestran.
function dibujarCategorias() {
  const orden = CATEGORIAS.map((categoria) => categoria.nombre);
  return agruparPorCategoria(evento.productos, buscarProducto, orden).map(dibujarCategoria).join('');
}

function dibujarCategoria(categoria) {
  const nombre = escaparHtml(categoria.nombre);
  const conocida = CATEGORIAS.some((c) => c.nombre === categoria.nombre);
  const { fondo, borde, texto } = estiloDeCategoria(categoria.nombre);
  const colores = conocida ? '' : `style="--cat-fondo: ${fondo}; --cat-borde: ${borde}; --cat-texto: ${texto}"`;
  return `
    <section class="tarjeta caja-seccion" data-categoria="${nombre}" ${colores}>
      <h2 class="caja-categoria"><span aria-hidden="true">${emojiDeCategoria(categoria.nombre)}</span> ${nombre}</h2>
      <div class="caja-productos">${categoria.productos.map(dibujarBotonProducto).join('')}</div>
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
      <span>${escaparHtml(producto.nombre)}</span>
      <button class="boton boton-secundario caja-mini" data-accion="quitar" data-id="${escaparHtml(productoId)}" aria-label="Quitar uno">−</button>
      <span>${cantidad}</span>
      <button class="boton boton-secundario caja-mini" data-accion="agregar" data-id="${escaparHtml(productoId)}" aria-label="Agregar uno"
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

// ---------- Calculadora de vuelto (solo para efectivo) ----------

// Billetes chilenos: tocar uno lo suma a lo que pasó el cliente (puede pasar varios).
const BILLETES = [
  { valor: 1000, color: '#3f7fbf' },
  { valor: 2000, color: '#8a4fb5' },
  { valor: 5000, color: '#d0457a' },
  { valor: 10000, color: '#2f5f9e' },
  { valor: 20000, color: '#e08a1e' },
];

function textoVuelto() {
  const total = totalPedido();
  if (recibido === 0) return { clase: '', texto: 'Toca los billetes que te pasó el cliente' };
  if (recibido < total) return { clase: 'caja-vuelto-falta', texto: `Faltan ${formatoPesos(total - recibido)}` };
  if (recibido === total) return { clase: 'caja-vuelto-ok', texto: 'Pagó justo · sin vuelto' };
  return { clase: 'caja-vuelto-ok', texto: `Vuelto: ${formatoPesos(recibido - total)}` };
}

// Al escribir el monto a mano solo se cambia el resultado (así no se pierde el cursor).
function actualizarVuelto() {
  const resultado = raiz.querySelector('#caja-vuelto-resultado');
  if (!resultado) return;
  const { clase, texto } = textoVuelto();
  resultado.className = `caja-vuelto-resultado ${clase}`;
  resultado.textContent = texto;
}

function dibujarVuelto(hayPedido) {
  if (!hayPedido || medioActual() !== 'efectivo') return '';
  const { clase, texto } = textoVuelto();
  const billetes = BILLETES.map(({ valor, color }) => `
    <button class="caja-billete" style="--billete: ${color}" data-accion="billete" data-id="${valor}"
      aria-label="Suma un billete de ${formatoPesos(valor)}">
      <span class="caja-billete-sello" aria-hidden="true"></span>${formatoPesos(valor)}
    </button>`).join('');
  return `
    <div class="caja-vuelto">
      <p class="caja-subtitulo">💵 ¿Con cuánto paga?</p>
      <div class="caja-billetes">${billetes}</div>
      <div class="caja-vuelto-fila">
        <input id="caja-recibido" type="text" inputmode="numeric" autocomplete="off" data-pesos placeholder="O escribe el monto"
          value="${recibido || ''}" aria-label="Monto que paga el cliente">
        <button class="boton boton-secundario" data-accion="justo">Justo</button>
        <button class="boton boton-secundario" data-accion="borrar-recibido" aria-label="Borrar el monto que pagó el cliente">↺ Borrar monto</button>
      </div>
      <p id="caja-vuelto-resultado" class="caja-vuelto-resultado ${clase}" role="status">${texto}</p>
    </div>`;
}

// Íconos de canal: burbuja verde con teléfono (estilo WhatsApp) y ventanilla del food truck.
const ICONO_WHATSAPP = `
  <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
    <path d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3z" fill="#25d366"/>
    <path d="M16 5.4a10.6 10.6 0 0 0-9 16.2l.3.4-1 3.7 3.8-1 .4.2A10.6 10.6 0 1 0 16 5.4z" fill="#fff"/>
    <path d="M16 7a9 9 0 0 0-7.6 13.8l.2.4-.7 2.6 2.7-.7.4.2A9 9 0 1 0 16 7z" fill="#25d366"/>
    <path d="M12.4 10.6c-.3-.6-.6-.6-.9-.6h-.7c-.3 0-.7.1-1 .5-.4.4-1.3 1.3-1.3 3.1s1.3 3.6 1.5 3.8c.2.3 2.6 4.1 6.4 5.6 3.1 1.2 3.8 1 4.5.9.7-.1 2.2-.9 2.5-1.8.3-.9.3-1.6.2-1.8-.1-.2-.3-.3-.7-.5l-2.4-1.2c-.3-.1-.6-.2-.8.2l-1.1 1.4c-.2.2-.4.3-.8.1-.4-.2-1.6-.6-3-1.9-1.1-1-1.9-2.2-2.1-2.6-.2-.4 0-.6.2-.8l.6-.7.4-.6c.1-.3 0-.5 0-.7l-1.2-2.8z" fill="#fff"/>
  </svg>`;

const ICONO_VENTANILLA = `
  <svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">
    <rect x="2" y="4" width="40" height="25" rx="4" fill="#e8590c"/>
    <rect x="8" y="11" width="22" height="11" rx="1.5" fill="#3b2a20"/>
    <circle cx="15" cy="17" r="2.2" fill="#ffd8a8"/><rect x="12.6" y="18.5" width="4.8" height="3.5" rx="1.5" fill="#fff"/>
    <path d="M6 7h26l-2 5H8z" fill="#fff"/>
    <path d="M8.6 7h4.3l-.6 5H8zM17.2 7h4.3l-.1 5h-3.7zM25.8 7h4.3L30 12h-3.6z" fill="#e03131"/>
    <rect x="6" y="21.5" width="26" height="2.5" rx="1" fill="#adb5bd"/>
    <rect x="34" y="10" width="5" height="9" rx="1" fill="#a5d8ff"/>
    <circle cx="11" cy="29" r="3" fill="#343a40"/><circle cx="34" cy="29" r="3" fill="#343a40"/>
  </svg>`;

// Ventanilla o WhatsApp. En WhatsApp se piden nombre, teléfono y hora de retiro.
function dibujarCanal() {
  const botonCanal = (valor, texto) => `
    <button class="caja-canal-boton caja-canal-${valor} ${canal === valor ? 'caja-canal-activo' : ''}" data-accion="canal" data-id="${valor}"
      aria-pressed="${canal === valor}">${texto}</button>`;
  const datosWhatsApp = canal === 'whatsapp' ? `
    <label>Teléfono <input data-cliente="telefono" type="tel" inputmode="tel" placeholder="9 1234 5678"
      value="${escaparHtml(cliente.telefono)}"></label>
    <label>Hora de retiro <input data-cliente="retiro" type="time" value="${escaparHtml(cliente.retiro)}">
      <small class="texto-suave">Vacío = lo antes posible</small></label>` : '';
  return `
    <div class="caja-canal">
      ${botonCanal('ventanilla', `${ICONO_VENTANILLA}<span>Ventanilla</span>`)}
      ${botonCanal('whatsapp', `${ICONO_WHATSAPP}<span>WhatsApp</span>`)}
    </div>
    <div class="caja-cliente ${canal === 'whatsapp' ? 'caja-cliente-wsp' : ''}">
      <label>Nombre del cliente *
        <input data-cliente="nombre" type="text" autocomplete="off" required placeholder="Ej: Antonia" value="${escaparHtml(cliente.nombre)}"></label>
      ${datosWhatsApp}
    </div>`;
}

// Pedidos de WhatsApp que se enviaron "por pagar": se cobran cuando el cliente llega.
function dibujarPorPagar() {
  const pendientes = ventas.filter(estaPorPagar);
  if (pendientes.length === 0) return '';
  // Cada pedido se ve como una comanda de papel con borde picado.
  const filas = pendientes.map((venta) => `
    <li class="caja-comanda">
      <div class="caja-comanda-cabeza">
        <span class="caja-comanda-numero">#${venta.numero}</span>
        <span class="caja-comanda-cliente"><strong>${escaparHtml(venta.nombre)}</strong>
          <small>🕐 ${venta.retiro ? `retira a las ${escaparHtml(venta.retiro)}` : 'lo antes posible'}</small></span>
        <strong class="caja-comanda-total">${formatoPesos(venta.total)}</strong>
      </div>
      <div class="caja-por-pagar-botones">
        ${Object.keys(MEDIOS_PAGO).map((medio) => `
          <button class="boton boton-secundario" data-accion="pagar" data-id="${escaparHtml(venta.id)}" data-medio="${medio}">${MEDIOS_PAGO[medio]}</button>`).join('')}
        <a class="boton caja-wsp" href="${linkConfirmarPedido(venta)}" target="_blank" rel="noopener" aria-label="Escribir por WhatsApp">WhatsApp</a>
        <button class="boton caja-no-llego" data-accion="no-vino" data-id="${escaparHtml(venta.id)}">No vino ✕</button>
      </div>
    </li>`).join('');
  return `
    <section class="tarjeta caja-por-pagar">
      <h2>⏳ Pedidos por pagar (${pendientes.length})</h2>
      <p class="texto-suave">Cuando el cliente pague, toca cómo pagó.</p>
      <ul class="caja-comandas">${filas}</ul>
    </section>`;
}

// Pedidos en la cola de Cocina, con la espera estimada y un botón "Listo" por pedido.
// Se usa cuando la cocina no tiene pantalla (todo desde un solo celular).
function dibujarEnCocina() {
  const cola = pedidosEnCola(ventas, productos);
  if (cola.length === 0 && !mensajeCocina) return '';
  const filas = cola.map(({ venta }) => {
    const detalle = venta.items.map((item) => `${item.cantidad} ${buscarProducto(item.productoId).nombre}`).join(', ');
    return `
      <li class="caja-linea caja-cocina-linea">
        <span><strong>#${venta.numero}</strong> ${escaparHtml(venta.nombre)} <small class="texto-suave">· ${escaparHtml(detalle)}</small></span>
        <button class="boton caja-llego" data-accion="cocina-listo" data-id="${escaparHtml(venta.id)}">✓ Listo</button>
      </li>`;
  }).join('');
  return `
    <details class="tarjeta caja-en-cocina" ${cocinaAbierta ? 'open' : ''}>
      <summary>🍳 En cocina: <strong>${cola.length}</strong> · espera ${textoEspera(esperaEstimada(ventas, productos))}</summary>
      ${mensajeCocina ? `<p class="caja-cocina-mensaje" role="status">${mensajeCocina}</p>` : ''}
      ${cola.length ? `<ul class="caja-lista">${filas}</ul>` : '<p class="texto-suave">No quedan pedidos por preparar.</p>'}
    </details>`;
}

function dibujarStock() {
  if (!hayCarga()) {
    return `
    <section class="tarjeta">
      <p class="texto-suave">📦 Sin control de stock: no se confirmó la carga del camión en Inventario. ${ventas.length} ventas.</p>
    </section>`;
  }
  const filas = Object.values(stock)
    .map((insumo) => `<li>${escaparHtml(insumo.nombre)}: ${escribirCantidad(insumo.cantidad)} ${escaparHtml(insumo.unidad)}</li>`)
    .join('');
  return `
    <details class="tarjeta">
      <summary>Stock en el camión · ${ventas.length} ventas</summary>
      <ul>${filas}</ul>
    </details>`;
}

// Antes de vender: anotar el sencillo con que parte la caja.
// Montos típicos de sencillo: un toque y queda escrito.
const SENCILLOS_RAPIDOS = [20000, 30000, 50000];

// ---------- Fecha y horario del evento (los pone Vicente en el Calendario) ----------

// "2026-12-20" → fecha local (sin el desfase de zona horaria que da new Date("2026-12-20")).
function fechaDelEvento() {
  const [anio, mes, dia] = evento.fecha.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

function textoFecha(fecha) {
  return fecha.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
}

// Ej: "Feria · lunes, 14 de diciembre · 12:00–18:00"
function textoCuandoEsElEvento() {
  return `${escaparHtml(evento.tipo)} · ${textoFecha(fechaDelEvento())} · ${escaparHtml(textoHorario(evento))}`;
}

function avisoDeFecha() {
  if (!esParaHoy(evento)) {
    return `<p class="caja-inicio-aviso" role="alert">⚠️ Ojo: este evento es para el <strong>${textoFecha(fechaDelEvento())}</strong>, no para hoy.</p>`;
  }
  if (yaTermino(evento)) {
    return `<p class="caja-inicio-aviso" role="alert">⚠️ Ojo: este evento terminaba a las <strong>${escaparHtml(evento.horaFin)}</strong>.</p>`;
  }
  return '';
}

// Sin carga confirmada se puede vender igual (decisión de Matias), pero se avisa.
function avisoDeCarga() {
  if (hayCarga()) return '';
  const enOperacion = document.body.classList.contains('modo-operacion');
  return `<p class="caja-inicio-aviso" role="alert">📦 Falta <strong>confirmar la carga</strong> del camión.
    Puedes vender igual, pero la app no sabrá cuándo se agota algo ni calculará las mermas.
    ${enOperacion ? 'La confirma el dueño en Inventario.' : '<a href="#inventario">Ir a Inventario</a>'}</p>`;
}

// Sin eventos en el Calendario no hay qué vender. En modo operación no se puede entrar al Calendario.
function dibujarSinEventos() {
  const enOperacion = document.body.classList.contains('modo-operacion');
  return `
    <section class="caja-inicio">
      <div class="caja-inicio-toldo" aria-hidden="true"></div>
      ${dibujarCamionDormido()}
      <div class="caja-inicio-caja caja-inicio-vacio">
        <h2>El camión está descansando</h2>
        <p>No hay un evento para atender. ${enOperacion ? 'Pídele al dueño que lo cree.' : 'Créalo y aquí aparecerán sus productos y precios.'}</p>
        ${enOperacion ? '' : '<a class="boton" href="#calendario">📅 Crear evento</a>'}
      </div>
    </section>`;
}

// Antes de vender: el food truck "abre la ventanilla" con un toldo, el camión y el sencillo.
function dibujarInicio() {
  const rapidos = SENCILLOS_RAPIDOS.map((monto) => `
    <button class="caja-inicio-rapido" data-accion="sencillo-rapido" data-id="${monto}">${formatoPesos(monto)}</button>`).join('');
  return `
    <section class="caja-inicio">
      <div class="caja-inicio-toldo" aria-hidden="true"></div>
      ${dibujarEscena(evento)}
      <div class="caja-inicio-letrero">
        <h2>¡A abrir la ventanilla!</h2>
        <p>${textoCuandoEsElEvento()}</p>
        ${evento.lugar ? `<p>📍 ${escaparHtml(evento.lugar)}</p>` : ''}
      </div>
      <div class="caja-inicio-caja">
        ${eventosDisponibles.length > 1 ? dibujarEntradas(eventosDisponibles, evento.id) : ''}
        ${avisoDeFecha()}
        ${avisoDeCarga()}
        <label class="caja-inicio-campo">💵 ¿Con cuánto sencillo parte la caja?
          <span class="texto-suave">Es el dinero para dar vuelto.</span>
          <input id="caja-sencillo" type="text" inputmode="numeric" autocomplete="off" data-pesos placeholder="Ej: 30000">
        </label>
        <div class="caja-inicio-rapidos">${rapidos}</div>
        <button class="boton caja-inicio-boton" data-accion="iniciar">▶ Iniciar evento</button>
        ${dibujarPizarra(evento)}
      </div>
    </section>`;
}

// Un evento de otro día que nadie cerró: sin esta pregunta, lo de hoy se vendería en ese evento.
function dibujarEventoOlvidado() {
  const vendidas = ventas.filter((venta) => !venta.anulada).length;
  return `
    <section class="caja-inicio">
      <div class="caja-inicio-toldo" aria-hidden="true"></div>
      ${dibujarCamionDormido()}
      <div class="caja-inicio-caja caja-inicio-vacio">
        <h2>Este evento quedó abierto</h2>
        <p>${textoCuandoEsElEvento()}<br><strong>${vendidas} ${vendidas === 1 ? 'venta' : 'ventas'}</strong></p>
        <p>Ciérralo antes de vender, para no mezclar las ventas.</p>
        <a class="boton caja-olvidado-boton" href="#cierre">■ Cerrar este evento</a>
        <button class="boton boton-secundario caja-olvidado-boton" data-accion="seguir-evento">Seguir vendiendo en este</button>
      </div>
    </section>`;
}

function dibujarEventoCerrado() {
  return `
    <section class="tarjeta caja-pedido">
      ${dibujarCamionDormido()}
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
  const pendientes = ventas.filter(estaPorVerificar);
  if (pendientes.length === 0) return '';
  const filas = pendientes.map((venta) => `
    <li class="caja-linea">
      <span>${formatoPesos(venta.total)} · ${new Date(venta.hora).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</span>
      <button class="boton caja-llego" data-accion="verificar" data-id="${escaparHtml(venta.id)}">Llegó ✓</button>
      <button class="boton caja-no-llego" data-accion="anular" data-id="${escaparHtml(venta.id)}">No llegó ✕</button>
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
      <span>🟢 ${escaparHtml(evento.tipo)} en curso${evento.horaFin ? ` hasta las ${escaparHtml(evento.horaFin)}` : ''} · Sencillo ${formatoPesos(cajaEvento.sencilloInicial)}</span>
      <span class="caja-evento-botones">
        <button class="caja-boton-sonido" data-accion="ambiente" aria-pressed="${ambienteEncendido()}"
          aria-label="${ambienteEncendido() ? 'Apagar música de ambiente' : 'Encender música de ambiente'}">🎵</button>
        <button class="caja-boton-sonido" data-accion="silencio" aria-pressed="${!estaEnSilencio()}"
          aria-label="${estaEnSilencio() ? 'Activar sonido y vibración' : 'Silenciar sonido y vibración'}">${estaEnSilencio() ? '🔇' : '🔊'}</button>
        <button class="caja-boton-incidente" data-accion="abrir-incidente" aria-expanded="${panelIncidente}">💥 Incidente</button>
        <a class="caja-boton-rojo" href="#cierre">■ Cerrar evento</a>
      </span>
      ${dibujarCarretera(evento)}
    </div>`;
}

// ---------- Incidentes (opcional): "se cayó una bandeja de palta" ----------

const MOTIVOS_INCIDENTE = [
  { id: 'se-cayo', emoji: iconoSeCayo(), texto: 'Se cayó' },
  { id: 'se-quemo', emoji: '🔥', texto: 'Se quemó' },
  { id: 'se-echo-a-perder', emoji: '🤢', texto: 'Se echó a perder' },
  { id: 'otro', emoji: '❓', texto: 'Otro' },
];

function buscarMotivo(motivoId) {
  return MOTIVOS_INCIDENTE.find((motivo) => motivo.id === motivoId) ?? { emoji: '❓', texto: motivoId };
}

function anotarIncidente() {
  const insumoId = raiz.querySelector('#caja-incidente-insumo').value;
  const cantidad = leerCantidad(raiz.querySelector('#caja-incidente-cantidad').value);
  if (!insumoId || !(cantidad > 0)) {
    avisoFlotante = '💥 Elige el insumo y cuánto se perdió';
    return;
  }
  const incidente = registrarIncidente(evento.id, insumoId, cantidad, motivoIncidente);
  const insumo = stock[insumoId];
  registrarAgotamientos();  // si por el incidente se acabó algo, queda la hora
  mensajeIncidente = `Anotado: ${escribirCantidad(incidente.cantidad)} ${escaparHtml(insumo.unidad)} de ${escaparHtml(insumo.nombre)} (${buscarMotivo(motivoIncidente).texto.toLowerCase()}).`;
  motivoIncidente = 'se-cayo';
}

// Panel tipo "parte de accidente": qué insumo, cuánto y por qué.
function dibujarPanelIncidente() {
  if (!panelIncidente) return '';
  if (!hayCarga()) {
    return `
    <section class="caja-incidente">
      <div class="caja-incidente-cabeza">
        <h2>💥 ¿Pasó un accidente?</h2>
        <button class="caja-incidente-cerrar" data-accion="cerrar-incidente" aria-label="Cerrar">✕</button>
      </div>
      <p>Para anotar pérdidas primero hay que confirmar la carga del camión en Inventario.</p>
    </section>`;
  }
  const opciones = Object.entries(stock)
    .filter(([, insumo]) => insumo.cantidad > 0)
    .map(([id, insumo]) => `<option value="${escaparHtml(id)}">${escaparHtml(insumo.nombre)} · quedan ${escribirCantidad(insumo.cantidad)} ${escaparHtml(insumo.unidad)}</option>`)
    .join('');
  const motivos = MOTIVOS_INCIDENTE.map(({ id, emoji, texto }) => `
    <button class="caja-motivo ${motivoIncidente === id ? 'caja-motivo-activo' : ''}" data-accion="motivo-incidente"
      data-id="${id}" aria-pressed="${motivoIncidente === id}"><span aria-hidden="true">${emoji}</span>${texto}</button>`).join('');
  const anotados = incidentes.filter((i) => i.eventoId === evento.id).map((i) => `
    <li><span aria-hidden="true">${buscarMotivo(i.motivo).emoji}</span> ${escribirCantidad(i.cantidad)} ${escaparHtml(buscarInsumo(i.insumoId).unidad)} de ${escaparHtml(buscarInsumo(i.insumoId).nombre)}
      <small class="texto-suave">· ${horaCorta(i.hora)}</small></li>`).join('');
  return `
    <section class="caja-incidente">
      <div class="caja-incidente-cabeza">
        <h2>💥 ¿Pasó un accidente?</h2>
        <button class="caja-incidente-cerrar" data-accion="cerrar-incidente" aria-label="Cerrar">✕</button>
      </div>
      <p class="texto-suave">Solo para pérdidas grandes. Lo que anotes se descuenta del camión.</p>
      ${mensajeIncidente ? `<p class="caja-incidente-ok" role="status">✅ ${mensajeIncidente}</p>` : ''}
      <div class="caja-motivos">${motivos}</div>
      <div class="caja-incidente-campos">
        <label>¿Qué se perdió?
          <select id="caja-incidente-insumo"><option value="">Elige un insumo…</option>${opciones}</select></label>
        <label>¿Cuánto?
          <span class="caja-incidente-cantidad">
            <input id="caja-incidente-cantidad" type="text" inputmode="decimal" autocomplete="off" placeholder="Ej: 500">
            <span id="caja-incidente-unidad" class="caja-incidente-unidad"></span>
          </span></label>
      </div>
      <button class="boton caja-incidente-anotar" data-accion="anotar-incidente">Anotar incidente</button>
      ${anotados ? `<p class="caja-subtitulo">Anotados en este evento</p><ul class="caja-incidente-lista">${anotados}</ul>` : ''}
    </section>`;
}

function dibujar() {
  firmaDibujada = firmaActual();
  listosDibujados = idsListos();
  medioDibujado = medioActual();
  const avisoMensaje = mensaje ? `<p class="caja-mensaje" role="status">${mensaje}</p>` : '';
  if (cajaEvento.cerrado) {
    raiz.innerHTML = dibujarEventoCerrado();
    return;
  }
  if (!cajaEvento.iniciado) {
    raiz.innerHTML = avisoMensaje + (evento.id ? dibujarInicio() : dibujarSinEventos());
    return;
  }

  if (quedoAbierto(evento) && seguirVendiendoEn !== evento.id) {
    raiz.innerHTML = dibujarEventoOlvidado();
    return;
  }

  const hayPedido = productosSinCobrar() > 0;

  // El aviso ("Venta registrada") va dentro del pedido, que es donde está mirando el cajero.
  raiz.innerHTML = `
    ${dibujarEncabezadoEvento()}
    ${dibujarPanelIncidente()}
    ${parteViva('por-pagar')}
    ${parteViva('transferencias')}
    ${parteViva('en-cocina')}
    ${parteViva('alerta-stock')}
    ${parteViva('productos')}
    ${dibujarBarraTotal()}
    <section class="tarjeta caja-pedido" id="caja-pedido">
      <h2>🧾 Pedido actual</h2>
      ${avisoMensaje}
      ${hayPedido
        ? parteViva('lineas')
        : '<p class="texto-suave">Toca un producto para agregarlo.</p>'}
      <p class="caja-total">Total: <strong>${formatoPesos(totalPedido())}</strong></p>
      <p class="caja-subtitulo">¿Por dónde llegó?</p>
      ${dibujarCanal()}
      <p class="caja-subtitulo">Medio de pago</p>
      <div class="caja-pagos">
        ${mediosDisponibles().map(dibujarBotonPago).join('')}
      </div>
      ${dibujarVuelto(hayPedido)}
      ${dibujarBotonCobrar(hayPedido)}
      ${hayPedido ? '<button class="caja-vaciar" data-accion="vaciar">Vaciar pedido</button>' : ''}
    </section>
    ${parteViva('stock')}`;
}

// ---------- Cambios que llegan de otro celular (Cocina en vivo, M4) ----------
// Se cambian solo las partes que dependen de las ventas y del stock. El cliente, el teclado y el monto
// recibido no se tocan, aunque se esté escribiendo.

const PARTES_VIVAS = {
  'por-pagar': dibujarPorPagar,
  transferencias: dibujarTransferenciasPendientes,
  'en-cocina': dibujarEnCocina,
  'alerta-stock': dibujarAlertaStock,
  productos: dibujarCategorias,
  lineas: () => `<ul class="caja-lista">${Object.entries(pedido).map(dibujarLineaPedido).join('')}</ul>`,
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
    if (seInicio) mensaje = '📲 Este evento ya se había iniciado en otro celular.';
    dibujar();
    if (seInicio) {  // la misma persiana que al iniciarlo aquí
      sonar('persiana');
      subirPersiana();
    }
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
    animar(raiz.querySelector('.caja-en-cocina summary strong'), 'efecto-rebote');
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
  avisoFlotante = nuevos.length === 1
    ? `✅ Listo en cocina: #${ultimo.numero} de ${ultimo.nombre}`
    : `✅ ${nuevos.length} pedidos listos en cocina`;
  return true;
}

// Si arriba aparece o desaparece un pedido, los productos y el pedido quedan donde los está mirando el cajero.
function sinMoverLaPantalla(cambiar) {
  const pedidoActual = raiz.querySelector('#caja-pedido');
  const productosALaVista = raiz.querySelector('.caja-seccion')?.getBoundingClientRect().top < window.innerHeight / 2;
  const antes = pedidoActual.getBoundingClientRect().top;
  cambiar();
  // Lo que se desliza es <main>, no la ventana (ver css/estilos.css).
  if (productosALaVista) raiz.closest('main').scrollTop += pedidoActual.getBoundingClientRect().top - antes;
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
  // Se recuerda si la lista "En cocina" quedó abierta, para que no se cierre al redibujar.
  raiz.addEventListener('toggle', (evento) => {
    if (evento.target.classList.contains('caja-en-cocina')) cocinaAbierta = evento.target.open;
  }, true);
  // Al elegir el insumo del incidente se muestra su unidad (g, unid., etc.).
  raiz.addEventListener('change', (evento) => {
    if (evento.target.id !== 'caja-incidente-insumo') return;
    const insumo = stock[evento.target.value];
    raiz.querySelector('#caja-incidente-unidad').textContent = insumo ? insumo.unidad : '';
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

// Estilos solo de Caja (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  .caja-viva { display: contents; }  /* solo marca qué se pone al día: no cambia el diseño */
  /* Colores de cada categoría: fondo suave, borde y texto del título */
  .caja-seccion[data-categoria="Comida"] { --cat-fondo: #fff1e6; --cat-borde: #f6c39b; --cat-texto: #9a3f0b; }
  .caja-seccion[data-categoria="Empanadas"] { --cat-fondo: #f8ecdd; --cat-borde: #d9b48a; --cat-texto: #7a4a1d; }
  .caja-seccion[data-categoria="Papas"] { --cat-fondo: #fff8d6; --cat-borde: #ecd06a; --cat-texto: #7a5a00; }
  .caja-seccion[data-categoria="Bebidas"] { --cat-fondo: #e7f2ff; --cat-borde: #a9cbf2; --cat-texto: #1d4f8a; }
  .caja-seccion[data-categoria="Jugos naturales"] { --cat-fondo: #ffecf1; --cat-borde: #f2b0c2; --cat-texto: #9b2348; }
  .caja-seccion[data-categoria="Dulces"] { --cat-fondo: #f6ecff; --cat-borde: #d4b3f0; --cat-texto: #6a2c91; }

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
  /* Canal: la ventanilla tiene toldo de food truck; WhatsApp es una burbuja de chat */
  .caja-canal { display: flex; gap: 10px; margin-bottom: 10px; }
  .caja-canal-boton {
    position: relative; flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px;
    min-height: 56px; padding: 8px 10px; overflow: hidden;
    border: 2px solid var(--color-borde); border-radius: var(--radio);
    background: #fff; color: var(--color-texto); font: inherit; font-weight: 700; cursor: pointer;
    opacity: 0.75;
  }
  .caja-canal-boton svg { flex: none; }
  .caja-canal-activo { opacity: 1; box-shadow: 0 2px 8px rgb(0 0 0 / 0.12); }
  /* Ventanilla: toldo a rayas arriba, como el de un food truck */
  .caja-canal-ventanilla { padding-top: 14px; }
  .caja-canal-ventanilla::before {
    content: ''; position: absolute; top: 0; left: 0; right: 0; height: 8px;
    background: repeating-linear-gradient(90deg, #e03131 0 12px, #fff 12px 24px);
  }
  /* Sin elegir ya tienen color (suave); el elegido se ve más fuerte */
  .caja-canal-ventanilla { border-color: #ffd8a8; background: #fff4e6; color: #a3440b; }
  .caja-canal-ventanilla.caja-canal-activo { border-color: var(--color-principal); background: #ffe0c2; color: var(--color-principal-oscuro); }
  .caja-canal-whatsapp, .caja-cliente-wsp {
    --logo-wsp: url("data:image/svg+xml,${encodeURIComponent(ICONO_WHATSAPP.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))}");
  }
  /* WhatsApp: de fondo, el mismo logo grande y muy claro (marca de agua) */
  .caja-canal-whatsapp {
    border-radius: 20px 20px 20px 4px; border-color: #b9e4c3; color: #14692b; background: #eaf7ee;
  }
  .caja-canal-whatsapp > * { position: relative; z-index: 1; }
  .caja-canal-whatsapp::after, .caja-cliente-wsp::after {
    content: ''; position: absolute; right: -10px; top: 50%; width: 90px; height: 90px;
    transform: translateY(-50%) rotate(-12deg); opacity: 0.12; pointer-events: none;
    background: var(--logo-wsp) center / contain no-repeat;
  }
  .caja-canal-whatsapp.caja-canal-activo { border-color: #25a244; background: #d3f5c0; }
  .caja-canal-whatsapp.caja-canal-activo::after { opacity: 0.18; }
  .caja-cliente {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px;
    margin-bottom: 10px; padding: 10px; border-radius: var(--radio); background: #fafafa;
  }
  /* Datos de WhatsApp: verde claro con el logo de marca de agua en la esquina */
  .caja-cliente-wsp { position: relative; overflow: hidden; border: 1px solid #b9e4c3; background: #eef8ef; }
  .caja-cliente-wsp > * { position: relative; z-index: 1; }
  .caja-cliente-wsp::after { width: 140px; height: 140px; top: auto; bottom: -30px; transform: rotate(-12deg); opacity: 0.1; }
  .caja-cliente label { display: flex; flex-direction: column; gap: 2px; font-size: 0.85rem; font-weight: 600; }
  .caja-cliente input { min-height: 40px; padding: 8px; border: 1px solid var(--color-borde); border-radius: 8px; font: inherit; background: #fff; }
  .caja-wsp::before {
    content: ''; width: 18px; height: 18px; margin-right: 6px; border-radius: 50%;
    background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M8 6.5c-.3-.6-.5-.6-.8-.6h-.6c-.2 0-.6.1-.9.4-.3.4-1.1 1.1-1.1 2.6s1.1 3.1 1.3 3.3c.2.2 2.2 3.5 5.4 4.7 2.7 1 3.2.8 3.8.8.6-.1 1.9-.8 2.1-1.5.3-.8.3-1.4.2-1.5l-.6-.4-2-1c-.3-.1-.5-.2-.7.2l-.9 1.1c-.2.2-.3.2-.6.1-.3-.2-1.4-.5-2.6-1.6-.9-.8-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6.3-.5c.1-.2 0-.4 0-.6z' fill='%2325a244'/%3E%3C/svg%3E") center / 16px no-repeat;
  }
  .caja-wsp {
    display: inline-flex; align-items: center; margin-top: 8px; padding: 0 14px;
    border-radius: 18px 18px 18px 4px; background: #25a244; color: #fff; text-decoration: none;
  }

  /* Incidente: botón en el encabezado y panel tipo "parte de accidente" */
  .caja-evento-botones { display: flex; gap: 8px; }
  .caja-boton-sonido {
    min-width: 44px; min-height: 40px; border: 2px solid #ced4da; border-radius: var(--radio);
    background: #fff; font-size: 1.15rem; cursor: pointer;
  }
  .caja-boton-sonido[aria-pressed="false"] { background: #f1f3f5; opacity: 0.55; }
  .caja-boton-incidente {
    min-height: 40px; padding: 0 12px; border: 2px solid #f08c00; border-radius: var(--radio);
    background: #fff4e6; color: #a34700; font: inherit; font-weight: 700; cursor: pointer;
  }
  .caja-boton-incidente[aria-expanded="true"] { background: #f08c00; color: #fff; }
  .caja-incidente {
    margin-bottom: var(--espacio); padding: 14px var(--espacio) var(--espacio); border-radius: var(--radio);
    background: #fff9f0; border: 3px solid transparent;
    /* borde a rayas naranjo y blanco, como una zona de peligro */
    background-image: linear-gradient(#fff9f0, #fff9f0), repeating-linear-gradient(-45deg, #f08c00 0 10px, #fff 10px 20px);
    background-origin: border-box; background-clip: padding-box, border-box;
    box-shadow: 0 4px 14px rgb(240 140 0 / 0.2);
  }
  .caja-incidente-cabeza { display: flex; align-items: center; justify-content: space-between; }
  .caja-incidente-cabeza h2 { margin: 0; color: #a34700; }
  .caja-incidente-cerrar {
    width: 40px; height: 40px; border: none; border-radius: 50%; background: #ffe8cc;
    color: #a34700; font: inherit; font-weight: 700; cursor: pointer;
  }
  .caja-motivos { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; margin: 10px 0; }
  .caja-motivo {
    display: flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 10px;
    border: 2px solid #ffd8a8; border-radius: 999px; background: #fff;
    color: var(--color-texto); font: inherit; font-weight: 600; cursor: pointer;
  }
  .caja-motivo span { display: grid; place-items: center; min-width: 34px; font-size: 1.5rem; }
  .caja-motivo-activo { border-color: #f08c00; background: #ffe8cc; color: #a34700; }
  .caja-incidente-campos { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; }
  /* min-width: 0 evita que el selector (con nombres largos) se monte sobre el campo de al lado */
  .caja-incidente-campos label { display: grid; gap: 4px; min-width: 0; font-size: 0.9rem; font-weight: 600; }
  .caja-incidente-campos select {
    width: 100%; min-width: 0; min-height: 44px; padding: 0 10px; border: 1px solid #ffc078; border-radius: 8px;
    background: #fff; font: inherit; text-overflow: ellipsis;
  }
  /* Cantidad y unidad en el mismo recuadro: [ 12        unid. ] */
  .caja-incidente-cantidad {
    display: flex; align-items: center; min-height: 44px; border: 1px solid #ffc078; border-radius: 8px; background: #fff;
  }
  .caja-incidente-cantidad input {
    flex: 1; width: 100%; min-width: 0; height: 42px; padding: 0 10px; border: none; border-radius: 8px;
    background: transparent; font: inherit;
  }
  .caja-incidente-unidad { padding-right: 12px; color: var(--color-texto-suave); font-weight: 600; }
  .caja-incidente-anotar { width: 100%; margin-top: 12px; background: #e8590c; }
  .caja-incidente-anotar:active { background: #c2410c; }
  .caja-incidente-ok { margin: 8px 0; padding: 8px 12px; border-radius: 8px; background: #e8f5e9; color: #1b5e20; font-weight: 600; }
  .tarjeta .caja-incidente-lista, .caja-incidente-lista { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
  .caja-incidente-lista li { padding: 6px 10px; border-radius: 8px; background: #fff; border-left: 4px solid #f08c00; }

  /* Inicio del evento: toldo, cielo y el food truck */
  .caja-inicio {
    overflow: hidden; margin-bottom: var(--espacio); border-radius: var(--radio);
    background: #fff; box-shadow: 0 4px 18px rgb(0 0 0 / 0.12);
  }
  .caja-inicio-toldo {
    height: 26px;
    background: repeating-linear-gradient(90deg, #e03131 0 28px, #fff 28px 56px);
    -webkit-mask: radial-gradient(14px at 14px 12px, #000 98%, #0000) 0 0 / 28px 100% repeat-x,
      linear-gradient(#000 0 0) 0 0 / 100% 12px no-repeat;
            mask: radial-gradient(14px at 14px 12px, #000 98%, #0000) 0 0 / 28px 100% repeat-x,
      linear-gradient(#000 0 0) 0 0 / 100% 12px no-repeat;
  }
  .caja-inicio-letrero {
    padding: 18px var(--espacio); text-align: center; color: #fff; background-color: #7a2606;
    /* fila de ampolletas arriba y abajo, como letrero de feria */
    background-image: radial-gradient(circle, #ffe066 3px, rgb(255 224 102 / 0.3) 4px, transparent 6px),
      radial-gradient(circle, #ffe066 3px, rgb(255 224 102 / 0.3) 4px, transparent 6px);
    background-size: 20px 14px; background-repeat: repeat-x; background-position: 0 0, 10px 100%;
  }
  .caja-inicio-toldo { position: relative; z-index: 3; }
  .caja-inicio .deco-escena { margin-top: -26px; }
  .caja-inicio-vacio { text-align: center; }
  .caja-inicio-vacio .boton { text-decoration: none; }
  .caja-inicio-vacio .caja-olvidado-boton { width: 100%; margin-top: 10px; }
  .caja-boton-sonido[data-accion="ambiente"][aria-pressed="true"] {
    background: linear-gradient(120deg, #ffd6e8, #d0ebff, #fff3bf); background-size: 200% 100%;
    animation: caja-bailar 0.54s ease-in-out infinite alternate;  /* al pulso de la música */
  }
  @keyframes caja-bailar { from { transform: rotate(-5deg); } to { transform: rotate(5deg) scale(1.08); background-position: 100% 0; } }
  @media (prefers-reduced-motion: reduce) { .caja-boton-sonido { animation: none !important; } }
  .caja-inicio-letrero h2 { margin: 6px 0 2px; font-size: 1.5rem; text-shadow: 0 2px 4px rgb(0 0 0 / 0.2); }
  .caja-inicio-letrero p { margin: 0; opacity: 0.95; }
  .caja-inicio-letrero p::first-letter { text-transform: uppercase; }
  .caja-inicio-caja {
    padding: var(--espacio); background-color: #fff8ef;
    background-image: radial-gradient(circle at 10px 10px, rgb(232 89 12 / 0.08) 2px, transparent 3px);
    background-size: 20px 20px;
  }
  .caja-inicio-aviso {
    margin: 0 0 12px; padding: 10px 12px; border-radius: var(--radio);
    background: #fff3cd; color: #7a5a00; border-left: 5px solid #f2a600; font-weight: 600;
  }
  /* minmax(0, 1fr): la columna puede achicarse; si no, el ancho de fábrica del input la estira fuera de la tarjeta */
  .caja-inicio-campo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; font-weight: 700; }
  .caja-inicio-campo .texto-suave { font-weight: 400; font-size: 0.85rem; }
  .caja-inicio-campo input {
    width: 100%; min-width: 0; min-height: 56px; margin-top: 4px; padding: 0 14px; border: 2px solid #ffc078; border-radius: var(--radio);
    background: #fff; font: inherit; font-size: 1.4rem; font-weight: 700;
  }
  .caja-inicio-campo input:focus { outline: none; border-color: var(--color-principal); }
  .caja-inicio-rapidos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 14px; }
  .caja-inicio-rapido {
    min-height: 44px; border: none; border-radius: 6px; color: #fff; font: inherit; font-weight: 800; cursor: pointer;
    background: #2f9e44; box-shadow: inset 0 0 0 3px rgb(255 255 255 / 0.35), 0 2px 3px rgb(0 0 0 / 0.2);
  }
  .caja-inicio-rapido:active { transform: translateY(2px); }
  .caja-inicio-boton { width: 100%; min-height: 56px; font-size: 1.15rem; background: #2e7d32; }
  .caja-inicio-boton:active { background: #1b5e20; }

  /* Calculadora de vuelto: billetes de colores */
  .caja-vuelto { margin-top: 12px; padding: 12px; border-radius: var(--radio); background: #f1f8f1; border: 1px dashed #8bc79a; }
  .caja-billetes { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 6px; }
  .caja-billete {
    position: relative; display: flex; align-items: center; justify-content: flex-end; gap: 4px;
    min-height: 44px; padding: 0 8px 0 26px; border: none; border-radius: 6px; font-size: 0.85rem;
    background: var(--billete); color: #fff; font: inherit; font-weight: 800; cursor: pointer;
    box-shadow: inset 0 0 0 3px rgb(255 255 255 / 0.35), 0 2px 3px rgb(0 0 0 / 0.2);
  }
  .caja-billete:active { transform: translateY(2px); }
  .caja-billete-sello {
    position: absolute; left: 6px; top: 50%; width: 14px; height: 14px; transform: translateY(-50%);
    border-radius: 50%; border: 2px solid rgb(255 255 255 / 0.6); background: rgb(255 255 255 / 0.2);
  }
  .caja-vuelto-fila { display: flex; gap: 6px; margin-top: 8px; }
  .caja-vuelto-fila input {
    flex: 1; min-width: 0; min-height: 44px; padding: 0 10px; border: 1px solid var(--color-borde);
    border-radius: 8px; font: inherit; font-size: 1.05rem;
  }
  .caja-vuelto-fila .boton { padding: 0 12px; white-space: nowrap; }
  .caja-vuelto-resultado {
    margin: 8px 0 0; padding: 8px 12px; border-radius: 8px; background: #fff;
    color: var(--color-texto-suave); font-weight: 600; text-align: center;
  }
  .caja-vuelto-ok { background: #2e7d32; color: #fff; font-size: 1.3rem; }
  .caja-vuelto-falta { background: #ffebee; color: #b71c1c; font-size: 1.1rem; }
  .caja-mensaje-vuelto { display: inline-block; margin-top: 6px; font-size: 1.2rem; }

  /* Pedidos por pagar: comandas de papel con borde picado */
  .caja-por-pagar {
    border-top: 0; background-color: #fffaf0;
    background-image: repeating-linear-gradient(-45deg, #f2a600 0 10px, #fffaf0 10px 20px);
    background-size: 100% 6px; background-repeat: no-repeat;
  }
  .tarjeta .caja-comandas { display: grid; gap: 10px; padding: 0; list-style: none; }
  .caja-comanda {
    position: relative; padding: 12px 12px 14px; border-radius: 4px; background: #fff;
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.12);
    /* borde de abajo picado, como papel cortado */
    -webkit-mask: radial-gradient(circle 5px at 50% 100%, transparent 98%, #000) 0 0 / 14px 100% repeat-x;
            mask: radial-gradient(circle 5px at 50% 100%, transparent 98%, #000) 0 0 / 14px 100% repeat-x;
  }
  .caja-comanda-cabeza { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
  .caja-comanda-numero {
    display: grid; place-items: center; min-width: 44px; height: 44px; border-radius: 50%;
    background: #f2a600; color: #fff; font-weight: 800; font-size: 1.05rem;
  }
  .caja-comanda-cliente { display: grid; flex: 1; line-height: 1.25; }
  .caja-comanda-cliente small { color: var(--color-texto-suave); }
  .caja-comanda-total { font-size: 1.1rem; }
  .caja-por-pagar-botones { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 10px; border-top: 2px dashed #eee; }
  .caja-por-pagar-botones .boton { flex: 1; min-height: 40px; margin: 0; padding: 0 10px; text-decoration: none; }

  /* Agotado: gris con sello rojo, pero se puede tocar (anota el pedido no atendido) */
  .caja-agotado { background: #f1f1f1; border-color: var(--color-borde); overflow: hidden; }
  .caja-agotado .caja-emoji, .caja-agotado .caja-nombre { filter: grayscale(1); opacity: 0.45; }
  .caja-agotado .caja-precio { color: var(--color-texto-suave); }
  .caja-sello-agotado {
    position: absolute; top: 26px; left: 50%; transform: translateX(-50%) rotate(-14deg);
    padding: 2px 8px; border: 3px double #c62828; border-radius: 6px;
    background: rgb(255 255 255 / 0.85); color: #c62828; font-weight: 900; font-size: 0.8rem; letter-spacing: 1px;
  }
  .caja-quedan {
    display: grid; gap: 3px; align-self: stretch; margin-top: 4px; padding: 3px 6px; border-radius: 6px;
    background: #fff3cd; color: #7a5a00; font-size: 0.75rem; font-weight: 700; text-align: center;
  }
  .caja-medidor { display: block; height: 5px; border-radius: 3px; background: #f3dfa0; overflow: hidden; }
  .caja-medidor span { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, #e53935, #f2a600); }
  .caja-quedan-agotado { background: #ffebee; color: #b71c1c; }

  /* Alerta de stock: con cinta de precaución arriba */
  .caja-stock-alerta {
    margin-bottom: var(--espacio); padding: 16px 14px 10px; border-radius: var(--radio);
    background-color: #fff8e1; font-size: 0.9rem;
    background-image: repeating-linear-gradient(-45deg, #2b2b2b 0 10px, #f2c200 10px 20px);
    background-size: 100% 7px; background-repeat: no-repeat;
  }
  .caja-stock-alerta p { margin: 2px 0; }
  .caja-flotante {
    position: fixed; left: 50%; bottom: 90px; z-index: 5; transform: translateX(-50%);
    width: max-content; max-width: 90vw; margin: 0; padding: 10px 16px; border-radius: 999px;
    background: var(--color-texto); color: #fff; font-weight: 600; text-align: center;
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
    animation: caja-flotante-sube 0.3s ease-out;
  }
  .caja-flotante-listo { background: #2b8a3e; }
  .caja-flotante-cuidado { background: #b34700; border-radius: 18px; }
  @keyframes caja-flotante-sube { from { opacity: 0; transform: translate(-50%, 24px) scale(0.9); } 70% { transform: translate(-50%, -4px) scale(1.03); } }
  @media (prefers-reduced-motion: reduce) { .caja-flotante { animation: none; } }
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
  /* Aviso de venta: como una boleta con el borde de abajo cortado en zigzag */
  .caja-mensaje {
    margin: 0 0 var(--espacio); padding: 12px var(--espacio) 18px; border-radius: var(--radio) var(--radio) 0 0;
    background: #e8f5e9; color: #1b5e20; font-weight: 600;
    -webkit-mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%;
            mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%;
  }
  /* Transferencias: fondo azul de banco con líneas finas */
  .caja-alerta {
    background-image: repeating-linear-gradient(0deg, rgb(29 79 138 / 0.04) 0 1px, transparent 1px 8px);
  }
  details.tarjeta summary { cursor: pointer; font-weight: 600; }
  details.tarjeta ul { margin-top: 8px; }

  /* En cocina: pedidos por preparar, para marcarlos listos desde la caja */
  .caja-en-cocina { border-left: 6px solid #2f9e44; }
  .caja-cocina-linea { flex-wrap: wrap; }
  .caja-cocina-mensaje { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0 0; padding: 8px 12px; border-radius: 12px; background: #e8f5e9; color: #1b5e20; font-weight: 600; }
  .caja-mensaje-espera { display: inline-block; padding: 1px 8px; border-radius: 999px; background: #fff4e6; color: #9a3f0b; font-weight: 700; }
`;
