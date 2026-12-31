// Pestaña Cocina (modo operación): los pedidos que hay que preparar.
// Responsable: Persona 3 (Matias).
//
// Una sola cola de pedidos en orden de llegada (FIFO), sin importar si llegaron por la
// ventanilla o por WhatsApp. Cada pedido es una tarjeta con número, nombre, canal, hora de
// retiro, estado de pago y lo que hay que preparar.
//
// - Arriba: la hora, cuántos pedidos hay, la espera estimada, los listos y la racha a tiempo.
// - "Espera 6 min": cuánto lleva esperando el pedido. Amarillo desde 5 min, rojo desde 10.
// - Se puede tocar cada producto para tacharlo mientras se prepara.
// - "Listo": el pedido pasa a "Para retirar". Con la voz activada, el celular lo canta en voz alta.
// - Los pedidos de WhatsApp con hora esperan en "Programados" y entran solos a la cola.
// - En "Para retirar", los de WhatsApp tienen "Avisar listo", que abre el chat del cliente.
//
// Los pedidos son las mismas ventas que registra Caja (evento-en-curso.js).
// Un pedido está listo cuando tiene "listo" con la hora en que se terminó.
//
// Los pedidos se reconocen por su id (dos celulares pueden vender el mismo número, y la lista se mueve al
// llegar ventas de otro celular). En pantalla se muestra el número. Ver docs/cocina-en-vivo.md.

import { dibujoProducto } from './caja-dibujos.js';
import { dibujoMisterioso } from './caja-decoracion.js';
import { icono } from '../iconos.js';
import { guardarAvance, recuperarEvento } from './evento-guardado.js';
import { usandoCuenta } from '../firebase.js';
import {
  sonar, vibrar, animar, confeti, capaDeAvisos, estaEnSilencio, alternarSilencio, detenerAmbiente, ESTILOS_EFECTOS,
} from './caja-efectos.js';
import {
  ventas, productos, evento, cajaEvento, escaparHtml, linkAvisarListo, buscarProducto, tarjetaSinDatosDelEvento,
} from './evento-en-curso.js';
import {
  pedidosEnCola, pedidosProgramados, horaEntradaCola, esperaEstimada, textoEspera, estadisticasDespacho, retiraManana,
} from './cocina-calculos.js';
import {
  VELOCIDADES, simuladorDisponible, prenderSimulador, apagarSimulador, simuladorPrendido, velocidadSimulador,
} from './simulador.js';

const MINUTOS_OJO = 5;            // desde aquí la espera se pone amarilla
const MINUTOS_ATRASADO = 10;      // desde aquí, roja (y ya no cuenta como "a tiempo")
const MINUTOS_MUY_ATRASADO = 15;  // y desde aquí suena un aviso
const LISTOS_A_MOSTRAR = 6;
const CELEBRAR_CADA = 10;         // cada 10 pedidos despachados: confeti
const CLAVE_CANTAR = 'tetristruck-cantar-pedidos';

let raiz = null;
let reloj = null;           // cada 1 s: actualiza la hora y revisa si algo cambió
let firmaDibujada = '';     // resumen de lo que está dibujado, para no redibujar si nada cambió
let falloLectura = false;   // no se pudo leer el evento: se avisa, en vez de decir que no hay evento
let despachando = false;    // mientras la comanda va saliendo no se redibuja
let cantarActivo = localStorage.getItem(CLAVE_CANTAR) === '1';
let sonidoActivado = false;  // alguien ya tocó la pantalla en Cocina (ver dibujarAvisoSonido)
const pedidosVistos = new Set();   // ids de los pedidos que ya estaban en la cola (para la campanita)
const avisadosAtraso = new Set();  // ids de los pedidos que ya hicieron sonar el aviso de atraso
const tachados = new Map();        // id del pedido → posiciones de los productos tachados en la comanda
let eventoVisto = null;            // evento al que corresponden las tres listas de arriba

// ---------- Cálculos ----------

// Los últimos pedidos terminados, el más reciente primero (por si se marcó uno por error).
function pedidosListos() {
  return ventas
    .filter((venta) => !venta.anulada && venta.listo)
    .sort((a, b) => b.listo.localeCompare(a.listo))
    .slice(0, LISTOS_A_MOSTRAR);
}

// Se busca cada vez: al llegar cambios de otro celular, las ventas se reemplazan por otras nuevas.
function buscarVenta(id) {
  return ventas.find((venta) => venta.id === id);
}

function minutosDesde(hora) {
  return Math.floor((Date.now() - new Date(hora).getTime()) / 60000);
}

// Siempre en formato 24 horas ("15:40"), como se escribe la hora de retiro.
function horaCorta(hora) {
  return new Date(hora).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}


function estadisticas() {
  return estadisticasDespacho(ventas, productos, MINUTOS_ATRASADO);
}

// Resumen de todo lo que se ve en pantalla. Si no cambió, no hace falta redibujar.
// Incluye el medio minuto actual, para que los relojes de las comandas avancen.
function firmaActual() {
  const ids = (lista) => lista.map(({ venta }) => venta.id).join(',');
  // Lo que puede cambiar de un pedido después de venderlo.
  const cambios = ventas.map((v) => [v.id, v.listo, v.anulada, v.pagado, v.medioPago, v.verificada].join(' ')).join(',');
  return [
    cajaEvento.iniciado, cajaEvento.cerrado, simuladorPrendido(), velocidadSimulador(),
    ids(pedidosEnCola(ventas, productos)), ids(pedidosProgramados(ventas, productos)), cambios,
    Math.floor(Date.now() / 30000),
  ].join('|');
}

// ---------- Acciones ----------

function estaPorPreparar(venta) {
  return Boolean(venta) && !venta.listo && !venta.anulada;
}

// Devuelve false si ya no había que prepararlo (ej.: Caja lo marcó listo antes): vale la primera hora.
function marcarListo(id) {
  const venta = buscarVenta(id);
  if (!estaPorPreparar(venta)) return false;
  venta.listo = new Date().toISOString();
  guardarAvance();
  return true;
}

function volverALaCola(id) {
  const venta = buscarVenta(id);
  if (!venta?.listo) return;
  venta.listo = null;
  guardarAvance();
}

// "Canta" el pedido en voz alta, como en la ventanilla: "¡Pedido 12, Camila!".
function cantar(texto) {
  if (!cantarActivo || estaEnSilencio() || !('speechSynthesis' in window)) return;
  const voz = new SpeechSynthesisUtterance(texto);
  voz.lang = 'es-CL';
  voz.rate = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(voz);
}

// Tocar un producto de la comanda lo tacha (o lo destacha). No se guarda: es solo una ayuda.
function alternarTachado(boton) {
  const { id } = boton.dataset;
  const item = Number(boton.dataset.item);
  const marcados = tachados.get(id) ?? new Set();
  if (marcados.has(item)) marcados.delete(item);
  else marcados.add(item);
  tachados.set(id, marcados);

  const tachado = marcados.has(item);
  boton.classList.toggle('cocina-item-tachado', tachado);
  boton.setAttribute('aria-pressed', tachado);
  sonar(tachado ? 'tic' : 'destic');
  vibrar(10);
  // Con todo tachado, el botón Listo late para que no se olvide.
  const comanda = boton.closest('.cocina-comanda');
  const total = comanda.querySelectorAll('.cocina-item').length;
  comanda.querySelector('.cocina-listo').classList.toggle('cocina-listo-todo', marcados.size === total);
}

// La comanda sale hacia el lado y después se redibuja todo.
function despachar(boton) {
  if (despachando) return;
  const { id } = boton.dataset;
  const venta = buscarVenta(id);
  if (!estaPorPreparar(venta)) {  // Caja lo marcó listo o lo anuló recién: se pone al día la pantalla
    dibujar();
    return;
  }
  const minutosEnCola = minutosDesde(horaEntradaCola(venta, productos));
  despachando = true;
  const comanda = boton.closest('.cocina-comanda');
  comanda.classList.add('cocina-despachando');
  sonar('despacho');
  vibrar([30, 40, 60]);
  cantar(`¡Pedido ${venta.numero}, ${venta.nombre}!`);

  setTimeout(() => {
    const marcado = marcarListo(id);
    tachados.delete(id);
    despachando = false;
    dibujar();
    if (!marcado) return;
    animar(raiz.querySelector(`[data-id-listo="${CSS.escape(id)}"]`), 'cocina-llega-mostrador');
    celebrarSiCorresponde(minutosEnCola);
  }, 300);
}


// ---------- Celebraciones ----------
// Después de cada "Listo" se revisa, en este orden, si hay algo que celebrar (solo una a la vez):
// 1. Cada 10 pedidos despachados: confeti y fanfarria.
// 2. Racha de 5, 10, 15… pedidos seguidos a tiempo.
// 3. La cola quedó vacía (y ya van 3 o más): "¡Cocina al día!".
// 4. El pedido salió en menos de 3 minutos (máximo una vez cada 3 min, para que siga siendo especial).

const RACHA_CADA = 5;
const MINUTOS_RAPIDISIMO = 3;
let ultimoRapidisimo = 0;  // hora del último "¡Rapidísimo!"

function celebrarSiCorresponde(minutosEnCola) {
  const { despachados, racha } = estadisticas();
  const colaVacia = pedidosEnCola(ventas, productos).length === 0;
  if (despachados > 0 && despachados % CELEBRAR_CADA === 0) {
    confeti(60);
    cartel(`¡${despachados} pedidos!`, '¡Qué manera de cocinar!');
    sonar('fanfarria');
    vibrar([80, 50, 80, 50, 160]);
    cantar(`¡${despachados} pedidos despachados!`);
  } else if (racha > 0 && racha % RACHA_CADA === 0) {
    cartel(`¡Racha de ${racha}!`, 'Pedidos seguidos a tiempo');
    sonar('racha');
    vibrar([40, 30, 40, 30, 80]);
  } else if (colaVacia && despachados >= 3) {
    cartel('¡Cocina al día!', 'No queda nada por preparar');
    sonar('triunfo');
  } else if (minutosEnCola < MINUTOS_RAPIDISIMO && Date.now() - ultimoRapidisimo > MINUTOS_RAPIDISIMO * 60000) {
    ultimoRapidisimo = Date.now();
    cartel('¡Rapidísimo!', `Listo en menos de ${MINUTOS_RAPIDISIMO} min`);
    sonar('rapido');
  }
}

// Cartel que entra desde arriba, se queda un momento y se va.
function cartel(titulo, subtitulo) {
  const aviso = document.createElement('div');
  aviso.className = 'cocina-cartel';
  aviso.setAttribute('role', 'status');
  aviso.innerHTML = `<strong>${titulo}</strong><small>${subtitulo}</small>`;
  capaDeAvisos().appendChild(aviso);
  setTimeout(() => aviso.remove(), 2400);
}

function alternarPantallaCompleta() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

// ---------- Pantalla: piezas ----------

function textoPago(venta) {
  if (!venta.pagado) return 'por pagar';
  return venta.medioPago === 'transferencia' && !venta.verificada ? 'por verificar' : 'pagado';
}

// Lo que falta hacer con el pago se destaca, para no entregar sin cobrar.
function etiquetaPago(venta) {
  if (!venta.pagado) return '<p class="cocina-pago"><span class="etiqueta mal">Falta cobrar</span></p>';
  if (textoPago(venta) === 'por verificar') return '<p class="cocina-pago"><span class="etiqueta ojo">Transferencia por verificar</span></p>';
  return '';
}

function claseEspera(minutos) {
  if (minutos >= MINUTOS_ATRASADO) return 'mal';
  return minutos >= MINUTOS_OJO ? 'ojo' : '';
}

function dibujarItem({ productoId, cantidad }, posicion, ventaId) {
  const producto = buscarProducto(productoId);
  const tachado = tachados.get(ventaId)?.has(posicion) ?? false;
  return `
    <li>
      <button type="button" class="cocina-item ${tachado ? 'cocina-item-tachado' : ''}" data-accion="tachar" data-id="${escaparHtml(ventaId)}"
        data-item="${posicion}" aria-pressed="${tachado}">
        <strong class="cocina-item-cantidad">${cantidad}</strong>
        <span class="cocina-item-dibujo" aria-hidden="true">${producto.sinDatos ? dibujoMisterioso() : dibujoProducto(producto) ?? icono('menu')}</span>
        <span class="cocina-item-nombre">${escaparHtml(producto.nombre)}</span>
        ${icono('listo')}
      </button>
    </li>`;
}

// La espera se cuenta desde que el pedido entró a la cola (no desde que se registró),
// así un pedido programado no aparece "atrasado" apenas entra.
function dibujarComanda({ venta, entrada }, posicion) {
  const minutos = minutosDesde(entrada);
  const esWhatsApp = venta.canal === 'whatsapp';
  const esNueva = !pedidosVistos.has(venta.id);
  const todoTachado = (tachados.get(venta.id)?.size ?? 0) === venta.items.length;
  const datos = [
    esWhatsApp ? 'WhatsApp' : 'Ventanilla',
    esWhatsApp ? (venta.retiro ? `retira ${escaparHtml(venta.retiro)}` : 'lo antes posible') : '',
    textoPago(venta) === 'pagado' ? 'pagado' : '',
  ].filter(Boolean).join(' · ');
  return `
    <article class="tarjeta cocina-comanda ${posicion === 0 ? 'cocina-siguiente' : ''} ${esNueva ? 'cocina-nueva' : ''}">
      <header class="cocina-cabeza">
        <strong class="cocina-numero">${venta.numero}</strong>
        <span class="cocina-nombre">${escaparHtml(venta.nombre)}</span>
        <span class="etiqueta ${claseEspera(minutos)}" title="Entró a las ${horaCorta(entrada)}">${icono('reloj')}Espera ${minutos} min</span>
      </header>
      <p class="cocina-datos">${icono(esWhatsApp ? 'chat' : 'tienda')}${datos}</p>
      ${etiquetaPago(venta)}
      <ul class="cocina-items">${venta.items.map((item, i) => dibujarItem(item, i, venta.id)).join('')}</ul>
      <button type="button" class="boton ancho cocina-listo ${todoTachado ? 'cocina-listo-todo' : ''}" data-accion="listo" data-id="${escaparHtml(venta.id)}">
        ${icono('listo')}Listo
      </button>
    </article>`;
}

// Tarjeta de arriba: cuántos hay que preparar, la hora y cómo va la cocina.
function dibujarTablero(cola) {
  const { despachados, promedioMinutos, racha } = estadisticas();
  const callado = estaEnSilencio();
  return `
    <section class="tarjeta cocina-tablero" id="cocina-tablero">
      <div class="cabecera">
        <h2>${cola.length} por preparar</h2>
        <span class="cocina-reloj" id="cocina-reloj">${horaCorta(new Date())}</span>
        <button type="button" class="boton-redondo cocina-control" data-accion="sonido" aria-pressed="${!callado}"
          aria-label="${callado ? 'Activar el sonido' : 'Silenciar'}">${icono(callado ? 'mudo' : 'sonido')}</button>
        <button type="button" class="boton-redondo cocina-control" data-accion="cantar" aria-pressed="${cantarActivo}"
          aria-label="Cantar los pedidos en voz alta">${icono('voz')}</button>
        <button type="button" class="boton-redondo cocina-control" data-accion="pantalla" aria-label="Pantalla completa">${icono('pantalla')}</button>
      </div>
      <div class="cocina-marcadores">
        <div><small>Espera</small><strong>${textoEspera(esperaEstimada(ventas, productos))}</strong></div>
        <div><small>Listos</small><strong>${despachados}</strong></div>
        <div><small>Demora</small><strong>${despachados ? `${promedioMinutos} min` : '–'}</strong></div>
        <div class="${racha >= 3 ? 'cocina-racha-viva' : ''}"><small>A tiempo</small><strong>${racha}</strong></div>
      </div>
    </section>`;
}

// WhatsApp con hora de retiro que todavía no entran a la cola.
function dibujarProgramados() {
  const programados = pedidosProgramados(ventas, productos);
  if (programados.length === 0) return '';
  const filas = programados.map(({ venta, entrada }) => {
    const faltan = Math.max(1, Math.ceil((entrada - Date.now()) / 60000));
    return `
      <li class="fila cocina-programado">
        <span class="fila-texto"><strong>#${venta.numero} ${escaparHtml(venta.nombre)}</strong>
          <small>Retira ${escaparHtml(venta.retiro)}${retiraManana(venta) ? ', pasada la medianoche' : ''}</small></span>
        <span class="etiqueta">Entra en ${faltan} min</span>
      </li>`;
  }).join('');
  return `<section class="tarjeta cocina-programados"><h2>Programados</h2><ul class="lista">${filas}</ul></section>`;
}

// Los pedidos listos para retirar.
function dibujarMostrador() {
  const listos = pedidosListos();
  if (listos.length === 0) return '';
  const filas = listos.map((venta) => {
    const avisar = venta.canal === 'whatsapp' && venta.telefono
      ? `<a class="boton-texto cocina-avisar" href="${linkAvisarListo(venta)}" target="_blank" rel="noopener">${icono('chat')}Avisar listo</a>`
      : '';
    const falta = textoPago(venta);
    return `
      <li class="fila cocina-ficha" data-id-listo="${escaparHtml(venta.id)}">
        <span class="fila-texto"><strong>#${venta.numero} ${escaparHtml(venta.nombre)}</strong>
          <small>Listo ${horaCorta(venta.listo)}${falta === 'pagado' ? '' : ` · <b class="${falta === 'por pagar' ? 'mal' : ''}">${falta}</b>`}</small></span>
        ${avisar}
        <button type="button" class="boton-redondo" data-accion="volver" data-id="${escaparHtml(venta.id)}"
          aria-label="Volver el pedido ${venta.numero} a la cola">${icono('deshacer')}</button>
      </li>`;
  }).join('');
  return `<section class="tarjeta cocina-mostrador"><h2>Para retirar</h2><ul class="lista">${filas}</ul></section>`;
}

// Panel de prueba: hace llegar clientes falsos para ver la cola funcionando.
// Solo aparece si la app se abre con ?simulador (ver simulador.js).
function dibujarSimulador() {
  if (!simuladorDisponible()) return '';
  const prendido = simuladorPrendido();
  const botones = Object.entries(VELOCIDADES).map(([id, { texto }]) => {
    const activo = prendido && velocidadSimulador() === id;
    return `<button type="button" class="boton ${activo ? '' : 'boton-secundario'}" data-accion="simular" data-id="${id}"
      aria-pressed="${activo}">${texto}</button>`;
  }).join('');
  return `
    <section class="tarjeta cocina-simulador">
      <h2>Simulador de clientes</h2>
      <p class="texto-suave">${prendido
        ? 'Están llegando pedidos de mentira. Descuentan stock como una venta real.'
        : 'Hace llegar pedidos de mentira, para probar.'}</p>
      <div class="cocina-sim-botones">
        ${botones}
        ${prendido ? '<button type="button" class="boton boton-secundario" data-accion="apagar-simulador">Detener</button>' : ''}
      </div>
    </section>`;
}

function dibujarSinPedidos(titulo, texto, clase = '') {
  return `<section class="tarjeta cocina-vacia ${clase}">${icono('olla')}<h2>${titulo}</h2><p>${texto}</p></section>`;
}

// Los navegadores no dejan sonar nada (ni campanita ni voz) hasta que alguien toca la página.
// En la tablet de cocina puede que nadie la toque, así que se pide un toque al entrar.
// navigator.userActivation dice si ya se tocó la página (p. ej. al llegar desde la barra de pestañas).
function sonidoBloqueado() {
  if (estaEnSilencio() || sonidoActivado) return false;
  return navigator.userActivation ? !navigator.userActivation.hasBeenActive : true;
}

function dibujarAvisoSonido() {
  if (!sonidoBloqueado()) return '';
  return `
    <button type="button" class="mensaje ojo cocina-activar-sonido" data-accion="activar-sonido">
      ${icono('campana')}<strong>Toca aquí para que suene cada pedido nuevo</strong>
    </button>`;
}

function dibujar() {
  firmaDibujada = firmaActual();
  if (falloLectura && !cajaEvento.iniciado) {
    raiz.innerHTML = tarjetaSinDatosDelEvento();
    return;
  }
  if (!cajaEvento.iniciado || cajaEvento.cerrado) {
    raiz.innerHTML = dibujarAvisoSonido() + (cajaEvento.cerrado
      ? dibujarSinPedidos('Evento cerrado', '¡Buen trabajo!', 'cocina-tablero-apagado')
      : dibujarSinPedidos('No hay un evento en curso', 'Los pedidos aparecen aquí cuando la Caja inicie el evento.', 'cocina-tablero-apagado'));
    return;
  }
  const cola = pedidosEnCola(ventas, productos);
  raiz.innerHTML = `
    ${dibujarAvisoSonido()}
    ${dibujarTablero(cola)}
    ${cola.length === 0 ? dibujarSinPedidos('Todo listo', 'Los pedidos nuevos aparecen aquí solos.') : `<div class="cocina-cola">${cola.map(dibujarComanda).join('')}</div>`}
    <div class="cocina-zonas">${dibujarMostrador()}${dibujarProgramados()}</div>
    ${dibujarSimulador()}`;
  avisarNuevos(cola);
}

// Suena cuando se dibujan pedidos que no se habían visto (de Caja, del simulador o un programado). Va aquí y
// no en el reloj de cada segundo: si alguien toca un botón justo cuando llega un pedido, igual suena.
function avisarNuevos(cola) {
  const nuevos = cola.filter(({ venta }) => !pedidosVistos.has(venta.id));
  if (nuevos.length === 0) return;
  for (const { venta } of nuevos) pedidosVistos.add(venta.id);
  sonar('pedido');
  vibrar([60, 60, 60]);
  animar(raiz.querySelector('#cocina-tablero'), 'cocina-tablero-alerta');
  cantar(`Nuevo pedido, número ${nuevos.at(-1).venta.numero}`);
}

// ---------- Toques ----------

function alHacerClic(clic) {
  // Cualquier toque en Cocina ya deja sonar; el aviso de "activar el sonido" se va.
  sonidoActivado = true;
  raiz.querySelector('.cocina-activar-sonido')?.remove();
  const boton = clic.target.closest('button[data-accion]');
  if (!boton) return;
  const { accion, id } = boton.dataset;
  if (accion === 'reintentar') {
    abrirCocina();
    return;
  }
  if (accion === 'activar-sonido') {
    sonar('pedido');  // prueba: así sonará un pedido nuevo
    vibrar([60, 60, 60]);
    cantar('Sonido activado.');
  }
  if (accion === 'tachar') {
    alternarTachado(boton);
    return;
  }
  if (accion === 'listo') {
    despachar(boton);
    return;
  }
  if (accion === 'pantalla') {
    alternarPantallaCompleta();
    return;
  }
  if (accion === 'volver') {
    volverALaCola(id);
    sonar('quitar');
  }
  if (accion === 'sonido') {
    alternarSilencio();
    detenerAmbiente();  // la música de ambiente es solo de Caja
    sonar('listo');
  }
  if (accion === 'cantar') {
    cantarActivo = !cantarActivo;
    localStorage.setItem(CLAVE_CANTAR, cantarActivo ? '1' : '0');
    cantar('Listo, voy a cantar los pedidos.');
  }
  if (accion === 'simular') {
    // Con sesión, los pedidos de mentira quedarían en la cuenta y en los reportes.
    if (usandoCuenta() && !simuladorPrendido()
      && !confirm('Esto crea pedidos de mentira en el evento de tu cuenta, y se ven en todos tus dispositivos. ¿Prender el simulador?')) return;
    prenderSimulador(id);
    marcarColaComoVista();  // los pedidos que ya estaban no hacen sonar la campanita
    sonar('inicio');
  }
  if (accion === 'apagar-simulador') {
    apagarSimulador();
    sonar('quitar');
  }
  dibujar();
}

function marcarColaComoVista() {
  for (const { venta } of pedidosEnCola(ventas, productos)) pedidosVistos.add(venta.id);
}

// ---------- Cada segundo ----------

// Un pedido pasó a "muy atrasado": suena un aviso una sola vez por pedido.
function avisarAtrasos() {
  for (const { venta, entrada } of pedidosEnCola(ventas, productos)) {
    if (minutosDesde(entrada) >= MINUTOS_MUY_ATRASADO && !avisadosAtraso.has(venta.id)) {
      avisadosAtraso.add(venta.id);
      sonar('atraso');
      vibrar([200, 100, 200]);
    }
  }
}

function alPasarUnSegundo() {
  if (location.hash !== '#cocina') {
    clearInterval(reloj);
    return;
  }
  const horaEnPantalla = raiz.querySelector('#cocina-reloj');
  if (horaEnPantalla) horaEnPantalla.textContent = horaCorta(new Date());
  if (despachando || firmaActual() === firmaDibujada) return;
  dibujar();
  avisarAtrasos();
}

// Las tres listas son de un solo evento: al cambiar de evento parten vacías.
function olvidarEventoAnterior() {
  if (evento.id === eventoVisto) return;
  eventoVisto = evento.id;
  pedidosVistos.clear();
  avisadosAtraso.clear();
  tachados.clear();
}

export function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}${ESTILOS_EFECTOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'cocina';
  raiz.addEventListener('click', alHacerClic);
  contenedor.appendChild(raiz);
  falloLectura = false;
  empezarAMirar();
  abrirCocina();
  clearInterval(reloj);
  reloj = setInterval(alPasarUnSegundo, 1000);
}

// Si la página se recargó a mitad del evento, se recupera la cola guardada.
async function abrirCocina() {
  try {
    const recuperado = await recuperarEvento();
    if (!recuperado && !falloLectura) return;  // nada nuevo que mostrar
    falloLectura = false;
    empezarAMirar();
  } catch (error) {
    console.error('No se pudo recuperar el evento:', error);
    falloLectura = true;
    dibujar();
  }
}

function empezarAMirar() {
  olvidarEventoAnterior();
  marcarColaComoVista();  // lo que llegó mientras no se miraba Cocina no suena al entrar
  // Los atrasos que ya existían al entrar no vuelven a sonar.
  for (const { venta, entrada } of pedidosEnCola(ventas, productos)) {
    if (minutosDesde(entrada) >= MINUTOS_MUY_ATRASADO) avisadosAtraso.add(venta.id);
  }
  dibujar();
}

// Estilos solo de Cocina. Lo que se repite en otras pantallas está en css/estilos.css.
const ESTILOS = `
  .cocina { overflow-x: clip; }  /* sin barra horizontal cuando una comanda sale */

  /* Resumen y controles */
  .cocina-tablero .cabecera { gap: 0; margin-bottom: 8px; }
  .cocina-tablero h2 { flex: 1; }
  .cocina-reloj { margin-right: 6px; color: var(--color-texto-suave); font-size: 0.95rem; font-variant-numeric: tabular-nums; }
  .cocina-control[aria-pressed="true"] { color: var(--color-principal); }
  .cocina-marcadores { display: grid; grid-template-columns: repeat(auto-fit, minmax(64px, 1fr)); gap: 8px; }
  .cocina-marcadores small { display: block; color: var(--color-texto-suave); font-size: 0.8rem; }
  .cocina-marcadores strong { font-size: 1.25rem; letter-spacing: -0.02em; white-space: nowrap; }
  .cocina-racha-viva strong { color: var(--color-bien); }
  .cocina-tablero-alerta { animation: cocina-tablero-alerta 0.45s ease-in-out 3; }
  @keyframes cocina-tablero-alerta { 50% { box-shadow: 0 0 0 4px var(--color-principal); } }

  /* Comandas */
  .cocina-cola { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); gap: var(--espacio); align-items: start; margin-bottom: var(--espacio); }
  .cocina-cola .cocina-comanda { margin: 0; }
  .cocina-siguiente { box-shadow: var(--sombra), inset 0 0 0 2px var(--color-principal); }
  .cocina-nueva { animation: cocina-entra 0.35s ease-out; }
  @keyframes cocina-entra { from { opacity: 0; transform: translateY(-14px); } }
  .cocina-despachando { pointer-events: none; animation: cocina-sale 0.3s ease-in forwards; }
  @keyframes cocina-sale { to { opacity: 0; transform: translateX(40%); } }
  .cocina-cabeza { display: flex; align-items: center; gap: 10px; }
  .cocina-numero { font-size: 1.9rem; line-height: 1.1; letter-spacing: -0.03em; }
  .cocina-nombre { flex: 1; min-width: 0; font-weight: 650; overflow-wrap: anywhere; }
  .cocina-comanda .cocina-datos { display: flex; align-items: center; gap: 6px; margin: 2px 0 0; color: var(--color-texto-suave); font-size: 0.9rem; }
  .cocina-datos .icono { flex: none; width: 16px; height: 16px; }
  .cocina-comanda .etiqueta, .cocina-programados .etiqueta { display: inline-flex; align-items: center; gap: 4px; flex: none; white-space: nowrap; }
  .cocina-comanda .etiqueta .icono { width: 14px; height: 14px; }
  .cocina-comanda .cocina-pago { margin: 8px 0 0; }

  /* Productos: se tocan para tacharlos */
  .cocina-comanda .cocina-items { margin: 10px 0 12px; padding: 0; list-style: none; }
  .cocina-item {
    display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 4px 0;
    border: none; border-top: 1px solid var(--color-borde); background: none; color: inherit; font: inherit; font-size: 1.05rem; text-align: left; cursor: pointer;
  }
  .cocina-item-cantidad { flex: none; min-width: 26px; color: var(--color-principal); font-size: 1.25rem; }
  .cocina-item-dibujo { display: grid; place-items: center; flex: none; width: 34px; height: 34px; }
  .cocina-item-dibujo svg { width: 34px; height: 34px; }
  .cocina-item-nombre { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .cocina-item > .icono { color: transparent; }
  .cocina-item-tachado > .icono { color: var(--color-bien); }
  .cocina-item-tachado .cocina-item-nombre { color: var(--color-texto-suave); text-decoration: line-through; }
  .cocina-item-tachado .cocina-item-dibujo { opacity: 0.4; }
  .boton.cocina-listo { min-height: 54px; background: var(--color-bien); }
  .boton.cocina-listo:active { background: #0f6a31; }
  .cocina-listo-todo { animation: cocina-listo-late 1s ease-in-out infinite; }
  @keyframes cocina-listo-late { 50% { box-shadow: 0 0 0 5px rgb(21 128 61 / 0.25); } }

  /* Sin pedidos */
  .cocina-vacia { padding: 34px 16px; color: var(--color-texto-suave); text-align: center; }
  .cocina-vacia .icono { width: 44px; height: 44px; margin: 0 auto 6px; }
  .cocina-vacia h2 { margin: 0 0 4px; color: var(--color-texto); }
  .cocina-vacia p { margin: 0; }

  /* Para retirar y programados: lado a lado si hay espacio */
  .cocina-zonas { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 0 var(--espacio); align-items: start; }
  .cocina-ficha { flex-wrap: wrap; row-gap: 0; }
  .cocina-ficha .fila-texto { flex: 1 1 120px; }
  .cocina-llega-mostrador { animation: cocina-llega 0.6s ease-out; }
  @keyframes cocina-llega { from { background: var(--color-bien-suave); } }

  .cocina-sim-botones { display: flex; flex-wrap: wrap; gap: 8px; }
  .cocina-sim-botones .boton { min-height: 44px; }

  .cocina-activar-sonido { display: flex; align-items: center; gap: 12px; width: 100%; border: none; font: inherit; text-align: left; cursor: pointer; }

  /* Celebraciones */
  .cocina-cartel {
    position: fixed; top: 18px; left: 50%; z-index: 60; display: grid; justify-items: center; min-width: min(86vw, 280px); padding: 14px 22px;
    border-radius: var(--radio-tarjeta); background: var(--color-bien); color: #fff; text-align: center; translate: -50% 0; pointer-events: none;
    box-shadow: var(--sombra-alta); animation: cocina-cartel 2.4s ease forwards;
  }
  .cocina-cartel strong { font-size: 1.4rem; }
  @keyframes cocina-cartel {
    0% { transform: translateY(-90px); opacity: 0; }
    12%, 85% { transform: none; opacity: 1; }
    100% { transform: translateY(-20px); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) { .cocina-cartel { animation: efecto-aparecer 2.2s forwards; } }
`;
