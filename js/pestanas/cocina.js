// Pestaña Cocina (modo operación): el "pase de cocina".
// Responsable: Persona 3 (Matias).
//
// Una sola cola de pedidos en orden de llegada (FIFO), sin importar si llegaron por la
// ventanilla o por WhatsApp. Cada pedido es una comanda de papel colgada de un riel, con
// número, nombre, canal, hora de retiro, estado de pago y lo que hay que preparar.
//
// - Tablero oscuro arriba: reloj, pedidos por preparar, espera estimada, despachados y racha.
//   Sus luces parpadean cuando entra un pedido nuevo (y suena una campanita).
// - Cada comanda tiene un reloj circular: verde a tiempo, naranjo atrasado, rojo muy atrasado.
// - Se puede tocar cada producto para tacharlo mientras se prepara.
// - "Listo": la comanda recibe un timbre LISTO y sale volando al mostrador.
//   Con 📢 activado, el celular "canta" el pedido en voz alta.
// - Los pedidos de WhatsApp con hora esperan en "Programados" y entran solos a la cola.
// - En el mostrador, los de WhatsApp tienen "Avisar listo", que abre el chat del cliente.
//
// Los pedidos son las mismas ventas que registra Caja (evento-en-curso.js).
// Un pedido está listo cuando tiene "listo" con la hora en que se terminó.
//
// Los pedidos se reconocen por su id (dos celulares pueden vender el mismo número, y la lista se mueve al
// llegar ventas de otro celular). En pantalla se muestra el número. Ver docs/cocina-en-vivo.md.

import { dibujoProducto } from './caja-dibujos.js';
import { dibujoMisterioso, relojDeRetiro, ESTILOS_DECORACION } from './caja-decoracion.js';
import { guardarAvance, recuperarEvento } from './evento-guardado.js';
import { usandoCuenta } from '../firebase.js';
import {
  sonar, vibrar, animar, destello, confeti, estaEnSilencio, alternarSilencio, detenerAmbiente, ESTILOS_EFECTOS,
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

const MINUTOS_ATRASADO = 10;      // desde aquí la comanda se pone naranja
const MINUTOS_MUY_ATRASADO = 15;  // y desde aquí, roja (y suena un aviso)
const LISTOS_A_MOSTRAR = 6;
const CELEBRAR_CADA = 10;         // cada 10 pedidos despachados: confeti
const CLAVE_CANTAR = 'tetristruck-cantar-pedidos';

let raiz = null;
let reloj = null;           // cada 1 s: actualiza la hora y revisa si algo cambió
let firmaDibujada = '';     // resumen de lo que está dibujado, para no redibujar si nada cambió
let falloLectura = false;   // no se pudo leer el evento: se avisa, en vez de decir que no hay evento
let despachando = false;    // mientras la comanda "sale volando" no se redibuja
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

function horaConSegundos() {
  return new Date().toLocaleTimeString('es-CL', { hourCycle: 'h23' });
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

// La comanda recibe el timbre LISTO, sale volando y después se redibuja todo.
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
  }, sinMovimiento() ? 150 : 750);
}

function sinMovimiento() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---------- Celebraciones (cada una se ve y suena distinta) ----------
// Después de cada "Listo" se revisa, en este orden, si hay algo que celebrar (solo una a la vez):
// 1. Cada 10 pedidos despachados: una gran celebración que va rotando
//    (confeti con fanfarria → fuegos artificiales → lluvia de comida).
// 2. Racha de 5, 10, 15… pedidos seguidos a tiempo: cartel de fuego "¡Racha de 5!".
// 3. La cola quedó vacía (y ya van 3 o más): "¡Cocina al día!".
// 4. El pedido salió en menos de 3 minutos: rayo "¡Rapidísimo!" (máximo una vez cada 3 min,
//    para que siga siendo especial).

const GRANDES_CELEBRACIONES = ['confeti', 'fuegos', 'comida'];
const RACHA_CADA = 5;
const MINUTOS_RAPIDISIMO = 3;
let ultimoRapidisimo = 0;  // hora del último "¡Rapidísimo!"

function celebrarSiCorresponde(minutosEnCola) {
  const { despachados, racha } = estadisticas();
  const colaVacia = pedidosEnCola(ventas, productos).length === 0;
  if (despachados > 0 && despachados % CELEBRAR_CADA === 0) {
    const tipo = GRANDES_CELEBRACIONES[(despachados / CELEBRAR_CADA - 1) % GRANDES_CELEBRACIONES.length];
    celebracionGrande(tipo, despachados);
  } else if (racha > 0 && racha % RACHA_CADA === 0) {
    cartel(`🔥 ¡Racha de ${racha}!`, 'Pedidos seguidos a tiempo', 'cocina-cartel-fuego');
    sonar('racha');
    vibrar([40, 30, 40, 30, 80]);
  } else if (colaVacia && despachados >= 3) {
    cartel('🧑‍🍳 ¡Cocina al día!', 'No queda nada por preparar', 'cocina-cartel-dia');
    sonar('triunfo');
  } else if (minutosEnCola < MINUTOS_RAPIDISIMO && Date.now() - ultimoRapidisimo > MINUTOS_RAPIDISIMO * 60000) {
    ultimoRapidisimo = Date.now();
    cartel('⚡ ¡Rapidísimo!', `Listo en menos de ${MINUTOS_RAPIDISIMO} min`, 'cocina-cartel-rayo');
    sonar('rapido');
  }
}

function celebracionGrande(tipo, despachados) {
  vibrar([80, 50, 80, 50, 160]);
  if (tipo === 'confeti') {
    confeti(90);
    sonar('fanfarria');
    destello(`¡${despachados} pedidos!`);
  }
  if (tipo === 'fuegos') {
    fuegosArtificiales();
    sonar('fuegos');
    cartel(`🎆 ¡${despachados} pedidos!`, 'La cocina está que arde', 'cocina-cartel-noche');
  }
  if (tipo === 'comida') {
    lluviaDeComida();
    sonar('comida');
    cartel(`🍔 ¡${despachados} pedidos!`, '¡Qué manera de cocinar!', 'cocina-cartel-dia');
  }
  cantar(`¡${despachados} pedidos despachados!`);
}

// Cartel que entra desde arriba, se queda un momento y se va.
function cartel(titulo, subtitulo, clase) {
  const aviso = document.createElement('div');
  aviso.className = `cocina-cartel ${clase}`;
  aviso.setAttribute('role', 'status');
  aviso.innerHTML = `<strong>${titulo}</strong><small>${subtitulo}</small>`;
  document.body.appendChild(aviso);
  setTimeout(() => aviso.remove(), 2600);
}

// Capa que cubre la pantalla para los efectos (no se puede tocar y se borra sola).
function capaDeEfecto(clase, duracion) {
  const capa = document.createElement('div');
  capa.className = `cocina-capa ${clase}`;
  capa.setAttribute('aria-hidden', 'true');
  document.body.appendChild(capa);
  setTimeout(() => capa.remove(), duracion);
  return capa;
}

// Caen completos, papas, hamburguesas y empanadas desde arriba.
function lluviaDeComida() {
  if (sinMovimiento()) return;
  const capa = capaDeEfecto('cocina-lluvia', 3800);
  const comidas = ['🌭', '🍟', '🍔', '🥟', '🥤', '🥪', '🧃', '🌮'];
  for (let i = 0; i < 36; i += 1) {
    const comida = document.createElement('i');
    comida.textContent = comidas[i % comidas.length];
    comida.style.left = `${Math.random() * 96}%`;
    comida.style.fontSize = `${1.6 + Math.random() * 1.6}rem`;
    comida.style.animationDelay = `${Math.random() * 1.2}s`;
    comida.style.animationDuration = `${1.8 + Math.random() * 1.2}s`;
    comida.style.setProperty('--giro', `${Math.random() * 540 - 270}deg`);
    capa.appendChild(comida);
  }
}

// Tres explosiones de chispas de colores sobre un cielo oscuro.
function fuegosArtificiales() {
  if (sinMovimiento()) return;
  const capa = capaDeEfecto('cocina-fuegos', 3200);
  const colores = ['#ffd43b', '#ff6b6b', '#74c0fc', '#69db7c', '#e599f7', '#ffa94d'];
  [[25, 35, 0], [70, 25, 0.5], [50, 50, 1]].forEach(([x, y, retraso], n) => {
    for (let i = 0; i < 26; i += 1) {
      const chispa = document.createElement('i');
      const angulo = (i / 26) * Math.PI * 2;
      const distancia = 70 + Math.random() * 70;
      chispa.style.left = `${x}%`;
      chispa.style.top = `${y}%`;
      chispa.style.background = colores[(i + n) % colores.length];
      chispa.style.color = chispa.style.background;  // el brillo toma el mismo color
      chispa.style.animationDelay = `${retraso}s`;
      chispa.style.setProperty('--x', `${Math.cos(angulo) * distancia}px`);
      chispa.style.setProperty('--y', `${Math.sin(angulo) * distancia}px`);
      capa.appendChild(chispa);
    }
  });
}

function alternarPantallaCompleta() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

// ---------- Pantalla: piezas ----------

function textoPago(venta) {
  if (!venta.pagado) return { clase: 'cocina-pago-falta', texto: '⏳ Por pagar' };
  if (venta.medioPago === 'transferencia' && !venta.verificada) return { clase: 'cocina-pago-revisar', texto: '🏦 Por verificar' };
  return { clase: 'cocina-pago-ok', texto: '✓ Pagado' };
}

function claseAtraso(minutos) {
  if (minutos >= MINUTOS_MUY_ATRASADO) return 'cocina-muy-atrasado';
  if (minutos >= MINUTOS_ATRASADO) return 'cocina-atrasado';
  return 'cocina-a-tiempo';
}

// Reloj circular: se va llenando hasta los 15 minutos. Al centro, los minutos que lleva.
function relojCircular(minutos) {
  const circunferencia = 2 * Math.PI * 20;
  const avance = Math.min(1, minutos / MINUTOS_MUY_ATRASADO);
  return `
    <span class="cocina-anillo" title="${minutos} min en la cola">
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="20" class="cocina-anillo-fondo"/>
        <circle cx="24" cy="24" r="20" class="cocina-anillo-avance"
          stroke-dasharray="${circunferencia.toFixed(1)}" stroke-dashoffset="${(circunferencia * (1 - avance)).toFixed(1)}"/>
      </svg>
      <span class="cocina-anillo-texto"><strong>${minutos}</strong><small>min</small></span>
    </span>`;
}

function dibujarItem({ productoId, cantidad }, posicion, ventaId) {
  const producto = buscarProducto(productoId);
  const tachado = tachados.get(ventaId)?.has(posicion) ?? false;
  return `
    <li>
      <button class="cocina-item ${tachado ? 'cocina-item-tachado' : ''}" data-accion="tachar" data-id="${escaparHtml(ventaId)}"
        data-item="${posicion}" aria-pressed="${tachado}">
        <span class="cocina-item-check" aria-hidden="true">✓</span>
        <span class="cocina-item-dibujo" aria-hidden="true">${producto.sinDatos ? dibujoMisterioso() : dibujoProducto(producto) ?? '🍽️'}</span>
        <strong class="cocina-item-cantidad">${cantidad}×</strong>
        <span class="cocina-item-nombre">${escaparHtml(producto.nombre)}</span>
      </button>
    </li>`;
}

// El atraso se cuenta desde que el pedido entró a la cola (no desde que se registró),
// así un pedido programado no aparece "atrasado" apenas entra.
function dibujarComanda({ venta, entrada }, posicion) {
  const minutos = minutosDesde(entrada);
  const pago = textoPago(venta);
  const esWhatsApp = venta.canal === 'whatsapp';
  const esNueva = !pedidosVistos.has(venta.id);
  const todoTachado = (tachados.get(venta.id)?.size ?? 0) === venta.items.length;
  const retiro = esWhatsApp
    ? `<span class="cocina-chip cocina-chip-retiro">🕒 ${venta.retiro ? `Retira ${escaparHtml(venta.retiro)}` : 'Lo antes posible'}</span>`
    : '';
  return `
    <article class="cocina-comanda ${posicion === 0 ? 'cocina-siguiente' : ''} ${claseAtraso(minutos)} ${esNueva ? 'cocina-nueva' : ''}"
      style="--giro: ${posicion % 2 ? 0.7 : -0.7}deg">
      <span class="cocina-pinza" aria-hidden="true"></span>
      ${posicion === 0 ? '<span class="cocina-cinta">▶ Siguiente</span>' : ''}
      <header class="cocina-comanda-cabeza">
        <div>
          <strong class="cocina-numero">#${venta.numero}</strong>
          <span class="cocina-nombre">${escaparHtml(venta.nombre)}</span>
          <small class="cocina-hora">entró ${horaCorta(entrada)}</small>
        </div>
        ${relojCircular(minutos)}
      </header>
      <p class="cocina-chips">
        <span class="cocina-chip ${esWhatsApp ? 'cocina-chip-wsp' : ''}">${esWhatsApp ? '💬 WhatsApp' : '🪟 Ventanilla'}</span>
        ${retiro}
        <span class="cocina-chip ${pago.clase}">${pago.texto}</span>
      </p>
      <ul class="cocina-items">${venta.items.map((item, i) => dibujarItem(item, i, venta.id)).join('')}</ul>
      <button class="boton cocina-listo ${todoTachado ? 'cocina-listo-todo' : ''}" data-accion="listo" data-id="${escaparHtml(venta.id)}">
        ✓ Listo
      </button>
      <span class="cocina-timbre" aria-hidden="true">LISTO</span>
    </article>`;
}

// Tablero oscuro con luces: hora, cola, espera, despachados y racha.
function dibujarTablero(cola) {
  const espera = esperaEstimada(ventas, productos);
  const { despachados, promedioMinutos, racha } = estadisticas();
  const nivelEspera = Math.min(100, (espera / 40) * 100);  // la barra se llena a los 40 min
  const luces = Array.from({ length: 14 }, () => '<i></i>').join('');
  return `
    <section class="cocina-tablero" id="cocina-tablero">
      <div class="cocina-luces" aria-hidden="true">${luces}</div>
      <div class="cocina-tablero-cabeza">
        <h2>🍳 Pase de cocina</h2>
        <span class="cocina-reloj" id="cocina-reloj">${horaConSegundos()}</span>
      </div>
      <div class="cocina-marcadores">
        <div class="cocina-marcador cocina-marcador-cola">
          <small>Por preparar</small>
          <strong>${cola.length}</strong>
        </div>
        <div class="cocina-marcador">
          <small>Espera</small>
          <strong>${textoEspera(espera)}</strong>
          <span class="cocina-barra"><i style="width: ${nivelEspera}%"></i></span>
        </div>
        <div class="cocina-marcador">
          <small>Despachados</small>
          <strong>${despachados}</strong>
          <span class="cocina-marcador-extra">${despachados ? `prom. ${promedioMinutos} min` : '—'}</span>
        </div>
        <div class="cocina-marcador ${racha >= 3 ? 'cocina-racha-viva' : ''}">
          <small>Racha a tiempo</small>
          <strong>${racha >= 3 ? '🔥' : ''}${racha}</strong>
        </div>
      </div>
      <div class="cocina-controles">
        <button class="cocina-control" data-accion="sonido" aria-pressed="${!estaEnSilencio()}">${estaEnSilencio() ? '🔇 Sin sonido' : '🔊 Sonido'}</button>
        <button class="cocina-control" data-accion="cantar" aria-pressed="${cantarActivo}">📢 Cantar pedidos ${cantarActivo ? 'ON' : 'OFF'}</button>
        <button class="cocina-control" data-accion="pantalla">⛶ Pantalla completa</button>
      </div>
    </section>`;
}

// WhatsApp con hora de retiro que todavía no entran a la cola: una línea de tiempo.
function dibujarProgramados() {
  const programados = pedidosProgramados(ventas, productos);
  if (programados.length === 0) return '';
  const filas = programados.map(({ venta, entrada }) => {
    const faltan = Math.max(1, Math.ceil((entrada - Date.now()) / 60000));
    const avance = Math.max(5, 100 - (faltan / 45) * 100);
    const manana = retiraManana(venta);
    return `
      <li class="cocina-programado ${manana ? 'cocina-programado-noche' : ''}">
        ${relojDeRetiro(venta.retiro, manana)}
        <span class="cocina-programado-numero">#${venta.numero}</span>
        <span class="cocina-programado-datos">
          <strong>${escaparHtml(venta.nombre)}</strong> · retira <strong>${escaparHtml(venta.retiro)}</strong>${manana ? ' <span class="cocina-luna">🌙 pasada la medianoche</span>' : ''}
          <span class="cocina-barra cocina-barra-azul"><i style="width: ${avance}%"></i></span>
        </span>
        <span class="cocina-programado-faltan">entra en<br><strong>${faltan} min</strong></span>
      </li>`;
  }).join('');
  return `
    <section class="cocina-zona cocina-programados">
      <h2>🕒 Programados <span class="cocina-burbuja">${programados.length}</span></h2>
      <p class="texto-suave">Pedidos de WhatsApp con hora. Entran solos a la cola unos minutos antes.</p>
      <ul>${filas}</ul>
    </section>`;
}

// Mostrador: los pedidos listos para retirar, con números grandes.
function dibujarMostrador() {
  const listos = pedidosListos();
  if (listos.length === 0) return '';
  const fichas = listos.map((venta) => {
    const avisar = venta.canal === 'whatsapp' && venta.telefono
      ? `<a class="cocina-avisar" href="${linkAvisarListo(venta)}" target="_blank" rel="noopener">💬 Avisar listo</a>`
      : '';
    return `
      <li class="cocina-ficha" data-id-listo="${escaparHtml(venta.id)}">
        <strong class="cocina-ficha-numero">#${venta.numero}</strong>
        <span class="cocina-ficha-nombre">${escaparHtml(venta.nombre)}</span>
        <small>listo ${horaCorta(venta.listo)}</small>
        ${avisar}
        <button class="cocina-deshacer" data-accion="volver" data-id="${escaparHtml(venta.id)}">↩ Volver a la cola</button>
      </li>`;
  }).join('');
  return `
    <section class="cocina-zona cocina-mostrador">
      <h2>📣 Para retirar</h2>
      <ul class="cocina-fichas">${fichas}</ul>
    </section>`;
}

// Panel de prueba: hace llegar clientes falsos para ver la cola funcionando.
// Solo aparece si la app se abre con ?simulador (ver simulador.js).
function dibujarSimulador() {
  if (!simuladorDisponible()) return '';
  const prendido = simuladorPrendido();
  const botones = Object.entries(VELOCIDADES).map(([id, { texto }]) => {
    const activo = prendido && velocidadSimulador() === id;
    return `<button class="cocina-sim-velocidad ${activo ? 'cocina-sim-activo' : ''}" data-accion="simular" data-id="${id}"
      aria-pressed="${activo}">${texto}</button>`;
  }).join('');
  return `
    <section class="cocina-zona cocina-simulador">
      <h2>🧪 Simulador de clientes <small class="texto-suave">(solo para probar)</small></h2>
      <p class="texto-suave">${prendido
        ? '<span class="efecto-luz efecto-luz-verde"></span>Están llegando pedidos falsos. Se descuentan del stock como una venta real.'
        : 'Hace llegar pedidos falsos por ventanilla y WhatsApp, para probar sin vender a mano.'}</p>
      <div class="cocina-sim-botones">
        ${botones}
        ${prendido ? '<button class="cocina-sim-apagar" data-accion="apagar-simulador">■ Detener</button>' : ''}
      </div>
    </section>`;
}

// Sartén con vapor: cuando no hay nada que preparar.
function dibujarColaVacia() {
  return `
    <div class="cocina-vacia">
      <div class="cocina-sarten" aria-hidden="true">
        <span class="cocina-vapor"></span><span class="cocina-vapor"></span><span class="cocina-vapor"></span>
        🍳
      </div>
      <p>¡Todo despachado!</p>
      <small class="texto-suave">Los pedidos nuevos de Caja aparecen aquí solos, con campanita.</small>
    </div>`;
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
    <button class="cocina-activar-sonido" data-accion="activar-sonido">
      <span class="cocina-campana" aria-hidden="true">🔔</span>
      <span><strong>Toca aquí para activar el sonido</strong>
        <small>Así suena la campanita cuando llega un pedido nuevo.</small></span>
    </button>`;
}

function dibujar() {
  firmaDibujada = firmaActual();
  if (falloLectura && !cajaEvento.iniciado) {
    raiz.innerHTML = tarjetaSinDatosDelEvento();
    return;
  }
  if (!cajaEvento.iniciado || cajaEvento.cerrado) {
    raiz.innerHTML = `
      ${dibujarAvisoSonido()}
      <section class="cocina-tablero cocina-tablero-apagado">
        <div class="cocina-tablero-cabeza"><h2>🍳 Pase de cocina</h2><span class="cocina-reloj" id="cocina-reloj">${horaConSegundos()}</span></div>
        <p>${cajaEvento.cerrado ? 'El evento ya se cerró. ¡Buen trabajo!' : 'No hay un evento en curso. Cuando la Caja inicie el evento, aquí aparecerán los pedidos.'}</p>
      </section>`;
    return;
  }
  const cola = pedidosEnCola(ventas, productos);
  raiz.innerHTML = `
    ${dibujarAvisoSonido()}
    ${dibujarTablero(cola)}
    <div class="cocina-riel" aria-hidden="true"></div>
    ${cola.length === 0 ? dibujarColaVacia() : `<div class="cocina-cola">${cola.map(dibujarComanda).join('')}</div>`}
    ${dibujarProgramados()}
    ${dibujarMostrador()}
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
  if (horaEnPantalla) horaEnPantalla.textContent = horaConSegundos();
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
  contenedor.innerHTML = `<style>${ESTILOS}${ESTILOS_EFECTOS}${ESTILOS_DECORACION}</style>`;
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

// Estilos solo de Cocina (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  /* overflow-x: clip evita la barra horizontal por las comandas inclinadas o que salen volando */
  .cocina { --papel: #fffdf5; --a-tiempo: #2f9e44; --atrasado: #f08c00; --muy-atrasado: #e03131; overflow-x: clip; padding: 0 4px; }

  /* ---------- Tablero oscuro ---------- */
  .cocina-tablero {
    position: relative; overflow: hidden; display: grid; gap: 12px; padding: 18px 16px 14px;
    border-radius: 18px; color: #f8f9fa;
    background: radial-gradient(circle at 85% -20%, rgb(232 89 12 / 0.55), transparent 55%), linear-gradient(160deg, #2b2f3a, #16181f);
    box-shadow: 0 10px 28px rgb(0 0 0 / 0.25), inset 0 1px 0 rgb(255 255 255 / 0.08);
  }
  .cocina-tablero-apagado p { margin: 0; color: #ced4da; }
  .cocina-tablero-cabeza { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .cocina-tablero h2 { margin: 0; font-size: 1.35rem; letter-spacing: 0.02em; }
  .cocina-reloj {
    padding: 4px 12px; border-radius: 10px; background: #0b0c10; color: #ffa94d;
    font: 700 1.25rem/1.2 ui-monospace, 'Cascadia Mono', Consolas, monospace; letter-spacing: 0.08em;
    text-shadow: 0 0 8px rgb(255 146 43 / 0.8); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08);
  }

  /* Fila de ampolletas tipo marquesina: brillan suave y destellan con un pedido nuevo */
  .cocina-luces { position: absolute; inset: 6px 14px auto; display: flex; justify-content: space-between; }
  .cocina-luces i {
    width: 7px; height: 7px; border-radius: 50%; background: #ffd8a8;
    box-shadow: 0 0 6px 1px rgb(255 169 77 / 0.7); animation: cocina-ampolleta 2.4s ease-in-out infinite;
  }
  .cocina-luces i:nth-child(odd) { animation-delay: 1.2s; }
  @keyframes cocina-ampolleta { 50% { opacity: 0.25; box-shadow: none; } }
  .cocina-tablero-alerta { animation: cocina-tablero-alerta 0.45s ease-in-out 4; }
  .cocina-tablero-alerta .cocina-luces i { animation: cocina-ampolleta 0.15s steps(2) infinite; background: #fff; }
  @keyframes cocina-tablero-alerta {
    50% { box-shadow: 0 0 0 4px #ff922b, 0 0 40px 6px rgb(255 146 43 / 0.75); }
  }

  .cocina-marcadores { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }
  .cocina-marcador {
    display: grid; gap: 2px; align-content: start; padding: 10px 12px; border-radius: 12px;
    background: rgb(255 255 255 / 0.06); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08);
  }
  .cocina-marcador small { color: #adb5bd; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .cocina-marcador strong { font-size: 1.6rem; line-height: 1.1; }
  .cocina-marcador-cola strong { color: #ffa94d; font-size: 2.2rem; text-shadow: 0 0 14px rgb(255 146 43 / 0.6); }
  .cocina-marcador-extra { color: #ced4da; font-size: 0.8rem; }
  .cocina-racha-viva { background: linear-gradient(135deg, rgb(255 146 43 / 0.3), rgb(224 49 49 / 0.25)); }
  .cocina-racha-viva strong { animation: cocina-llama 1s ease-in-out infinite alternate; }
  @keyframes cocina-llama { to { transform: scale(1.08); text-shadow: 0 0 12px #ff922b; } }

  .cocina-barra { display: block; height: 6px; margin-top: 4px; border-radius: 99px; background: rgb(255 255 255 / 0.12); overflow: hidden; }
  .cocina-barra i {
    display: block; height: 100%; border-radius: inherit; transition: width 0.6s ease;
    background: linear-gradient(90deg, #51cf66, #fcc419 55%, #ff6b6b);
    background-size: 250px 100%;
  }
  .cocina-barra-azul { background: #d0ebff; }
  .cocina-barra-azul i { background: linear-gradient(90deg, #74c0fc, #1c7ed6); }

  .cocina-controles { display: flex; flex-wrap: wrap; gap: 6px; }
  .cocina-control {
    min-height: 38px; padding: 0 12px; border: 1px solid rgb(255 255 255 / 0.18); border-radius: 999px;
    background: rgb(255 255 255 / 0.06); color: #f1f3f5; font: inherit; font-size: 0.85rem; font-weight: 600; cursor: pointer;
  }
  .cocina-control[aria-pressed="true"] { background: rgb(255 146 43 / 0.25); border-color: #ff922b; color: #fff; }

  /* ---------- Riel y comandas de papel ---------- */
  .cocina-riel {
    height: 12px; margin: 16px 4px -4px; border-radius: 99px;
    background: linear-gradient(#f1f3f5, #adb5bd 45%, #868e96 55%, #dee2e6);
    box-shadow: 0 3px 6px rgb(0 0 0 / 0.2);
  }
  .cocina-cola {
    display: grid; gap: 18px 14px; padding-top: 14px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr)); align-items: start;
  }
  .cocina-comanda {
    position: relative; display: grid; gap: 10px; padding: 18px 14px 16px; border-radius: 4px 4px 10px 10px;
    background: var(--papel); border-top: 6px solid var(--color-estado, var(--a-tiempo));
    box-shadow: 0 6px 16px rgb(0 0 0 / 0.12), 0 1px 0 rgb(0 0 0 / 0.04);
    transform: rotate(var(--giro)); transform-origin: top center;
    transition: transform 0.2s ease, box-shadow 0.2s ease;
    background-image: repeating-linear-gradient(transparent 0 27px, rgb(28 126 214 / 0.06) 27px 28px);
  }
  .cocina-comanda:hover { transform: rotate(0deg) translateY(-2px); box-shadow: 0 10px 22px rgb(0 0 0 / 0.16); }
  .cocina-a-tiempo { --color-estado: var(--a-tiempo); }
  .cocina-atrasado { --color-estado: var(--atrasado); }
  .cocina-muy-atrasado { --color-estado: var(--muy-atrasado); animation: cocina-alarma 1.4s ease-in-out infinite; }
  @keyframes cocina-alarma { 50% { box-shadow: 0 0 0 3px rgb(224 49 49 / 0.35), 0 0 22px 4px rgb(224 49 49 / 0.45); } }
  .cocina-siguiente { outline: 3px solid var(--color-principal); outline-offset: 3px; }

  /* Pinza metálica que sostiene la comanda del riel */
  .cocina-pinza {
    position: absolute; top: -20px; left: 50%; width: 34px; height: 22px; translate: -50% 0; border-radius: 4px 4px 8px 8px;
    background: linear-gradient(#e9ecef, #868e96); box-shadow: 0 2px 3px rgb(0 0 0 / 0.3), inset 0 1px 0 #fff;
  }
  /* Borde de abajo picado, como papel cortado */
  .cocina-comanda::after {
    content: ''; position: absolute; left: 0; right: 0; bottom: -7px; height: 8px;
    background: radial-gradient(circle at 5px 0, var(--papel) 5px, transparent 5.5px) 0 0 / 10px 8px repeat-x;
  }
  .cocina-cinta {
    position: absolute; top: -12px; right: 10px; z-index: 1; padding: 3px 10px; border-radius: 999px;
    background: var(--color-principal); color: #fff; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase;
    box-shadow: 0 3px 8px rgb(232 89 12 / 0.45);
  }

  /* La comanda nueva baja colgando y se balancea */
  .cocina-nueva { animation: cocina-cuelga 0.9s cubic-bezier(0.3, 1.4, 0.5, 1); }
  @keyframes cocina-cuelga {
    0% { transform: translateY(-60px) rotate(-8deg); opacity: 0; }
    45% { transform: translateY(4px) rotate(5deg); opacity: 1; }
    70% { transform: rotate(-3deg); }
    100% { transform: rotate(var(--giro)); }
  }

  .cocina-comanda-cabeza { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .cocina-comanda-cabeza > div { display: grid; min-width: 0; }
  .cocina-numero { font-size: 2rem; line-height: 1; font-family: ui-monospace, Consolas, monospace; }
  .cocina-nombre { font-size: 1.15rem; font-weight: 700; overflow-wrap: anywhere; }
  .cocina-hora { color: var(--color-texto-suave); font-size: 0.8rem; }

  /* Reloj circular */
  .cocina-anillo { position: relative; flex: none; width: 58px; height: 58px; }
  .cocina-anillo svg { width: 100%; height: 100%; transform: rotate(-90deg); }
  .cocina-anillo circle { fill: none; stroke-width: 5; }
  .cocina-anillo-fondo { stroke: #e9ecef; }
  .cocina-anillo-avance { stroke: var(--color-estado); stroke-linecap: round; transition: stroke-dashoffset 0.8s ease; }
  .cocina-anillo-texto { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; line-height: 1; }
  .cocina-anillo-texto strong { font-size: 1.1rem; color: var(--color-estado); }
  .cocina-anillo-texto small { font-size: 0.62rem; color: var(--color-texto-suave); }

  .cocina-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
  .cocina-chip { padding: 3px 9px; border-radius: 999px; background: #f1f3f5; font-size: 0.82rem; font-weight: 700; }
  .cocina-chip-wsp { background: #d3f9d8; color: #2b8a3e; }
  .cocina-chip-retiro { background: #e7f5ff; color: #1864ab; }
  .cocina-pago-ok { background: #ebfbee; color: #2b8a3e; }
  .cocina-pago-falta { background: #fff4e6; color: #c25e00; animation: efecto-parpadeo 2s ease-in-out infinite; }
  .cocina-pago-revisar { background: #fff9db; color: #8a6d00; }

  /* Productos: se tocan para tacharlos */
  .cocina-items { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
  .cocina-item {
    display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; padding: 4px 8px;
    border: 1px dashed transparent; border-radius: 10px; background: none; color: inherit;
    font: inherit; font-size: 1.1rem; text-align: left; cursor: pointer; transition: background 0.15s ease, opacity 0.2s ease;
  }
  .cocina-item:hover { background: rgb(0 0 0 / 0.04); border-color: var(--color-borde); }
  .cocina-item-check {
    display: grid; place-items: center; flex: none; width: 24px; height: 24px; border: 2px solid #ced4da; border-radius: 7px;
    color: transparent; font-size: 0.9rem; font-weight: 900; transition: all 0.15s ease;
  }
  .cocina-item-dibujo { display: inline-grid; place-items: center; flex: none; width: 38px; height: 38px; font-size: 1.5rem; }
  .cocina-item-dibujo svg { width: 38px; height: 38px; }
  .cocina-item-cantidad { min-width: 2rem; color: var(--color-principal); font-size: 1.3rem; }
  .cocina-item-nombre { position: relative; }
  .cocina-item-tachado { opacity: 0.5; }
  .cocina-item-tachado .cocina-item-check { background: var(--a-tiempo); border-color: var(--a-tiempo); color: #fff; transform: scale(1.1); }
  .cocina-item-tachado .cocina-item-nombre { text-decoration: line-through 3px var(--a-tiempo); }

  .cocina-listo {
    width: 100%; min-height: 54px; font-size: 1.2rem; letter-spacing: 0.03em;
    background: linear-gradient(180deg, #40c057, #2f9e44); box-shadow: 0 4px 0 #237a35;
    transition: transform 0.1s ease, box-shadow 0.1s ease;
  }
  .cocina-listo:active { transform: translateY(3px); box-shadow: 0 1px 0 #237a35; }
  .cocina-listo-todo { animation: cocina-listo-late 0.9s ease-in-out infinite; }
  @keyframes cocina-listo-late { 50% { box-shadow: 0 4px 0 #237a35, 0 0 0 6px rgb(64 192 87 / 0.35); transform: scale(1.02); } }

  /* Timbre LISTO y salida volando */
  .cocina-timbre {
    position: absolute; top: 38%; left: 50%; z-index: 2; padding: 6px 18px; border: 5px double #2f9e44; border-radius: 10px;
    color: #2f9e44; font: 900 2.2rem/1 ui-monospace, Consolas, monospace; letter-spacing: 0.15em;
    background: rgb(255 255 255 / 0.85); opacity: 0; pointer-events: none; translate: -50% -50%; rotate: -14deg; scale: 2.5;
  }
  .cocina-despachando .cocina-timbre { animation: cocina-timbrazo 0.3s ease-out forwards; }
  .cocina-despachando { animation: cocina-sale 0.75s ease-in forwards; pointer-events: none; }
  @keyframes cocina-timbrazo { to { opacity: 1; scale: 1; } }
  @keyframes cocina-sale {
    0%, 40% { transform: rotate(var(--giro)); opacity: 1; }
    100% { transform: translate(120%, -40px) rotate(18deg); opacity: 0; }
  }

  /* ---------- Cola vacía: sartén con vapor ---------- */
  .cocina-vacia { display: grid; justify-items: center; gap: 4px; padding: 30px 12px; text-align: center; }
  .cocina-vacia p { margin: 0; font-size: 1.2rem; font-weight: 800; }
  .cocina-sarten { position: relative; font-size: 3.4rem; line-height: 1; animation: cocina-meneo 2.8s ease-in-out infinite; }
  @keyframes cocina-meneo { 50% { transform: rotate(-6deg); } }
  .cocina-vapor {
    position: absolute; bottom: 70%; width: 8px; height: 26px; border-radius: 99px; background: rgb(134 142 150 / 0.35);
    filter: blur(2px); animation: cocina-vapor 2.2s ease-in infinite;
  }
  .cocina-vapor:nth-child(1) { left: 22%; }
  .cocina-vapor:nth-child(2) { left: 45%; animation-delay: 0.7s; }
  .cocina-vapor:nth-child(3) { left: 68%; animation-delay: 1.4s; }
  @keyframes cocina-vapor { 0% { transform: translateY(0) scaleY(0.6); opacity: 0; } 30% { opacity: 1; } 100% { transform: translateY(-30px) scaleY(1.2); opacity: 0; } }

  /* ---------- Zonas: programados, mostrador y simulador ---------- */
  .cocina-zona {
    margin-top: 22px; padding: 14px; border-radius: 16px; background: #fff;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.06);
  }
  .cocina-zona h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: 1.1rem; }
  .cocina-zona > p { margin: 0 0 10px; }
  .cocina-zona ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .cocina-burbuja { padding: 1px 9px; border-radius: 999px; background: #1c7ed6; color: #fff; font-size: 0.85rem; }

  .cocina-programados { background: linear-gradient(180deg, #e7f5ff, #fff 60%); }
  .cocina-programado { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; background: #fff; box-shadow: inset 0 0 0 1px #d0ebff; }
  .cocina-programado .deco-reloj { flex: none; }
  /* Retiro pasada la medianoche: fila de cielo nocturno con estrellas */
  .cocina-programado-noche {
    color: #fff; box-shadow: none;
    background: radial-gradient(#fff 1px, transparent 2px) 0 0 / 44px 30px, linear-gradient(120deg, #1e1b4b, #4c3fa8);
  }
  .cocina-programado-noche .cocina-programado-numero, .cocina-programado-noche .cocina-programado-faltan { color: #ffe066; }
  .cocina-luna { display: inline-block; font-size: 0.78rem; color: #ffe066; }
  .cocina-programado-numero { font: 800 1.2rem ui-monospace, Consolas, monospace; color: #1864ab; }
  .cocina-programado-datos { flex: 1; min-width: 0; }
  .cocina-programado-faltan { text-align: right; font-size: 0.75rem; color: #1864ab; line-height: 1.2; }
  .cocina-programado-faltan strong { font-size: 1.05rem; }

  .cocina-mostrador { background: linear-gradient(160deg, #2b8a3e, #237a35); color: #fff; }
  .cocina-mostrador h2 { color: #fff; }
  .cocina-mostrador .cocina-fichas { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
  .cocina-ficha {
    display: grid; justify-items: center; gap: 4px; padding: 12px 8px; border-radius: 14px; text-align: center;
    background: rgb(255 255 255 / 0.12); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.2);
  }
  .cocina-ficha-numero { font: 900 2rem/1 ui-monospace, Consolas, monospace; text-shadow: 0 0 12px rgb(255 255 255 / 0.5); }
  .cocina-ficha-nombre { font-weight: 700; overflow-wrap: anywhere; }
  .cocina-ficha small { color: #d3f9d8; }
  .cocina-llega-mostrador { animation: cocina-llega 0.7s cubic-bezier(0.3, 1.5, 0.5, 1); }
  @keyframes cocina-llega { 0% { transform: scale(0.3); opacity: 0; } 60% { transform: scale(1.12); background: rgb(255 255 255 / 0.4); } }
  .cocina-avisar, .cocina-deshacer {
    display: inline-flex; align-items: center; justify-content: center; min-height: 38px; width: 100%; padding: 0 10px;
    border-radius: 999px; font: inherit; font-size: 0.85rem; font-weight: 700; text-decoration: none; cursor: pointer;
  }
  .cocina-avisar { background: #25d366; color: #0b3d1e; border: none; box-shadow: 0 3px 0 #128c4a; }
  .cocina-deshacer { border: 1px solid rgb(255 255 255 / 0.35); background: transparent; color: #fff; }

  .cocina-simulador { border: 2px dashed #b197fc; background: #f8f5ff; box-shadow: none; }
  .cocina-sim-botones { display: flex; flex-wrap: wrap; gap: 6px; }
  .cocina-sim-velocidad, .cocina-sim-apagar {
    min-height: 40px; padding: 0 14px; border: 1px solid #b197fc; border-radius: 999px;
    background: #fff; color: #5f3dc4; font: inherit; font-weight: 700; cursor: pointer;
  }
  .cocina-sim-activo { background: #7048e8; border-color: #7048e8; color: #fff; box-shadow: 0 0 14px rgb(112 72 232 / 0.5); }
  .cocina-sim-apagar { border-color: var(--color-borde); color: var(--color-texto); }
  .efecto-luz-verde { background: #40c057; box-shadow: 0 0 8px 2px rgb(64 192 87 / 0.7); }

  /* ---------- Aviso para activar el sonido (la campana se mueve para llamar la atención) ---------- */
  .cocina-activar-sonido {
    position: sticky; top: 8px; z-index: 5; display: flex; align-items: center; gap: 12px; width: 100%;
    margin-bottom: 12px; padding: 14px 16px; border: none; border-radius: 16px; cursor: pointer;
    background: linear-gradient(135deg, #ff922b, #e8590c); color: #fff; font: inherit; text-align: left;
    box-shadow: 0 8px 22px rgb(232 89 12 / 0.45); animation: efecto-latido 1.2s ease-in-out infinite;
  }
  .cocina-activar-sonido strong { display: block; font-size: 1.15rem; }
  .cocina-activar-sonido small { opacity: 0.92; }
  .cocina-campana { font-size: 2.2rem; animation: cocina-campana 1.2s ease-in-out infinite; transform-origin: top center; }
  @keyframes cocina-campana { 0%, 50%, 100% { rotate: 0deg; } 10%, 30% { rotate: 18deg; } 20%, 40% { rotate: -18deg; } }

  /* ---------- Celebraciones ---------- */
  .cocina-cartel {
    position: fixed; top: 18px; left: 50%; z-index: 60; display: grid; justify-items: center; gap: 2px;
    min-width: min(88vw, 320px); padding: 14px 22px; border-radius: 18px; color: #fff; text-align: center;
    translate: -50% 0; pointer-events: none; box-shadow: 0 12px 30px rgb(0 0 0 / 0.3);
    animation: cocina-cartel 2.6s cubic-bezier(0.3, 1.4, 0.5, 1) forwards;
  }
  .cocina-cartel strong { font-size: 1.7rem; line-height: 1.1; }
  .cocina-cartel small { font-size: 0.9rem; opacity: 0.9; }
  .cocina-cartel-fuego { background: linear-gradient(135deg, #ff922b, #e03131); }
  .cocina-cartel-fuego strong { animation: cocina-llama 0.4s ease-in-out infinite alternate; }
  .cocina-cartel-dia { background: linear-gradient(135deg, #40c057, #1c7ed6); }
  .cocina-cartel-rayo { background: linear-gradient(135deg, #fab005, #f08c00); color: #2b1d00; }
  .cocina-cartel-noche { background: linear-gradient(135deg, #3b2f80, #12122a); box-shadow: 0 0 30px rgb(229 153 247 / 0.6); }
  @keyframes cocina-cartel {
    0% { transform: translateY(-120px) scale(0.8); opacity: 0; }
    15% { transform: translateY(0) scale(1.05); opacity: 1; }
    22% { transform: scale(1); }
    85% { opacity: 1; }
    100% { transform: translateY(-30px); opacity: 0; }
  }

  .cocina-capa { position: fixed; inset: 0; z-index: 55; overflow: hidden; pointer-events: none; }

  /* Lluvia de comida */
  .cocina-lluvia i { position: absolute; top: -60px; font-style: normal; animation: cocina-cae linear forwards; }
  @keyframes cocina-cae { to { transform: translateY(110vh) rotate(var(--giro)); } }

  /* Fuegos artificiales: el cielo se oscurece y explotan chispas */
  .cocina-fuegos { animation: cocina-noche 3.2s ease forwards; }
  @keyframes cocina-noche { 0%, 100% { background: transparent; } 15%, 75% { background: rgb(10 10 30 / 0.55); } }
  .cocina-fuegos i {
    position: absolute; width: 7px; height: 7px; border-radius: 50%; opacity: 0;
    box-shadow: 0 0 10px 2px currentColor; animation: cocina-chispa 1.5s ease-out forwards;
  }
  @keyframes cocina-chispa {
    0% { transform: translate(0, 0) scale(1.4); opacity: 1; }
    80% { opacity: 1; }
    100% { transform: translate(var(--x), calc(var(--y) + 40px)) scale(0.3); opacity: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .cocina *, .cocina-comanda { animation: none !important; transition: none !important; }
    .cocina-cartel { animation: efecto-aparecer 2.2s forwards; }
  }
`;
