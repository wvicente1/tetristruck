// Pantalla Cierre de evento (no tiene botón en la barra; se llega con "#cierre").
// Responsable: Persona 3 (Matias).
//
// 1. Ventas por medio de pago.
// 2. Conteo de lo que sobró de los insumos clave y su destino (se bota o vuelve a bodega).
// 3. Cuadratura de caja (efectivo).
// 4. Al cerrar: merma por insumo (mermas.js), ganancia y lo que vuelve a bodega.

import {
  ventas, cajaEvento, evento, productos, stock, stockInicial, insumos, MEDIOS_PAGO, formatoPesos,
  empezarNuevoEvento, noAtendidos, agotamientos, incidentes, buscarInsumo, hayCarga, buscarProducto, escaparHtml,
  tarjetaSinDatosDelEvento,
} from './evento-en-curso.js';
import { iconoSeCayo } from './caja-dibujos.js';
import { dibujarHielera, jugar, ESTILOS_DECORACION } from './caja-decoracion.js';
import { productosSinCobrar } from './caja.js';
import { leerPesos, leerCantidad, escribirCantidad } from './caja-numeros.js';
import { guardarCierre, recuperarEvento, actualizarCarga } from './evento-guardado.js';
import { devolverSobrante } from '../logica/stock.js';
import { limpiarEntero } from './calendario-ayudantes.js';
import { sonar, vibrar, animar, confeti, contarHasta, ESTILOS_EFECTOS } from './caja-efectos.js';
import {
  consumoPorVentas, calcularMermas, mermaOperacional, costoDeLoVendido, gananciaDelEvento, sobranteSinContar,
  conteoDeNoClave, resultadoPorProducto,
} from '../logica/mermas.js';

const DESTINOS = { bota: 'Se bota', proximo: 'Vuelve a bodega' };

let raiz = null;

// Lo que ya se escribió en el cierre, para no perderlo si se va a Caja y se vuelve.
// conteo: { insumoId: { texto, destino } }, solo lo que se cambió a mano.
let borrador = { eventoId: null, conteo: {}, contado: '' };

function borradorDelEvento() {
  if (borrador.eventoId !== evento.id) borrador = { eventoId: evento.id, conteo: {}, contado: '' };
  return borrador;
}

function anotarEnBorrador(insumoId, cambios) {
  const { conteo } = borradorDelEvento();
  conteo[insumoId] = { ...conteo[insumoId], ...cambios };
}

// ---------- Cálculos (sin pantalla) ----------

// Suma las ventas por medio de pago y calcula el efectivo que debería haber en la caja.
// Efectivo esperado = sencillo inicial + ventas en efectivo.
export function resumenPagos(listaVentas, sencilloInicial) {
  const totales = { efectivo: 0, tarjeta: 0, transferencia: 0 };
  const cantidad = { efectivo: 0, tarjeta: 0, transferencia: 0 };
  let transferenciasPendientes = 0;
  let anuladas = 0;
  let totalAnulado = 0;
  const validas = [];
  for (const venta of listaVentas) {
    if (venta.anulada) {           // transferencia que no llegó o cliente que no vino: no cuenta
      anuladas += 1;
      totalAnulado += venta.total;
      continue;
    }
    validas.push(venta);
  }
  let porPagar = 0;
  for (const venta of validas) {
    if (venta.pagado === false) {  // pedido de WhatsApp que todavía no se paga
      porPagar += venta.total;
      continue;
    }
    totales[venta.medioPago] += venta.total;
    cantidad[venta.medioPago] += 1;
    if (venta.medioPago === 'transferencia' && !venta.verificada) transferenciasPendientes += venta.total;
  }
  return {
    totales,
    cantidad,
    totalVendido: totales.efectivo + totales.tarjeta + totales.transferencia,
    numeroVentas: cantidad.efectivo + cantidad.tarjeta + cantidad.transferencia,
    anuladas,
    totalAnulado,
    efectivoEsperado: sencilloInicial + totales.efectivo,
    transferenciasPendientes,
    porPagar,
  };
}

// Diferencia entre lo contado y lo esperado: positiva = sobra dinero, negativa = falta.
export function diferenciaCaja(efectivoContado, efectivoEsperado) {
  return efectivoContado - efectivoEsperado;
}

function textoDiferencia(diferencia) {
  if (diferencia === 0) return { clase: 'cierre-ok', texto: '✅ La caja cuadra' };
  if (diferencia > 0) return { clase: 'cierre-aviso', texto: `⚠️ Sobran ${formatoPesos(diferencia)}` };
  return { clase: 'cierre-error', texto: `❌ Faltan ${formatoPesos(-diferencia)}` };
}

// Insumos que se cuentan al cierre: los clave que se cargaron al camión.
function insumosClave() {
  return Object.keys(stock).filter((insumoId) => stock[insumoId].clave && stockInicial[insumoId] > 0);
}

// 1500 g → "1.500 g"
function formatoCantidad(cantidad, unidad) {
  const redondeado = Math.round(cantidad * 10) / 10;
  return `${redondeado.toLocaleString('es-CL')} ${unidad}`;
}

// ---------- Acciones ----------

// Como leerCantidad, pero en blanco no vale 0: puede que se haya olvidado contar ese insumo.
function leerSobrante(texto) {
  return texto.trim() === '' ? NaN : leerCantidad(texto);
}

// Primer insumo sin contar o cuyo conteo no se entiende como número (null si están todos bien).
function campoMalEscrito() {
  return [...raiz.querySelectorAll('[data-conteo]')].find((campo) => Number.isNaN(leerSobrante(campo.value))) ?? null;
}

// Lee lo que el cajero escribió en el conteo: { insumoId: { sobrante, destino } }
function leerConteo() {
  const conteo = {};
  for (const insumoId of insumosClave()) {
    const campo = raiz.querySelector(`[data-conteo="${CSS.escape(insumoId)}"]`);
    const destino = raiz.querySelector(`[data-destino="${CSS.escape(insumoId)}"]`).value;
    conteo[insumoId] = { sobrante: leerSobrante(campo.value), destino };
  }
  return conteo;
}

// Lo que se muestra al lado de cada insumo según lo contado: su merma operacional, o qué falta escribir.
// La merma puede existir aunque se cuente justo lo que debería quedar: por ejemplo, si una
// transferencia no llegó y el cliente igual se llevó la comida.
function avisoDeMerma(insumoId, textoContado) {
  if (textoContado.trim() === '') return { clase: 'cierre-merma cierre-merma-si', texto: '✍️ Falta contarlo. Si no quedó, escribe 0' };
  const sobrante = leerSobrante(textoContado);
  if (Number.isNaN(sobrante)) return { clase: 'cierre-merma cierre-merma-si', texto: '✍️ Escribe solo números, ej: 1.500 o 1,5' };
  const consumo = consumoPorVentas(ventas, productos)[insumoId] ?? 0;
  const merma = mermaOperacional(stockInicial[insumoId], consumo, sobrante);
  return {
    clase: merma > 0 ? 'cierre-merma cierre-merma-si' : 'cierre-merma',
    texto: textoMerma(merma, stock[insumoId].unidad),
  };
}

function actualizarMerma(insumoId) {
  const aviso = raiz.querySelector(`[data-merma="${CSS.escape(insumoId)}"]`);
  const { clase, texto } = avisoDeMerma(insumoId, raiz.querySelector(`[data-conteo="${CSS.escape(insumoId)}"]`).value);
  aviso.className = clase;
  aviso.textContent = texto;
}

function textoMerma(merma, unidad) {
  if (merma === 0) return '✓ Sin merma';
  if (merma > 0) return `▼ Merma: ${formatoCantidad(merma, unidad)}`;
  return `Sobró ${formatoCantidad(-merma, unidad)} más de lo esperado`;
}

function efectivoContado() {
  const campo = raiz.querySelector('#cierre-contado');
  return campo && campo.value !== '' ? leerPesos(campo.value) : null;
}

// Mientras se escribe lo contado, solo se actualiza el aviso (para no perder el cursor).
function actualizarDiferencia() {
  const resumen = resumenPagos(ventas, cajaEvento.sencilloInicial);
  const contado = efectivoContado();
  const aviso = raiz.querySelector('#cierre-diferencia');
  if (contado === null) {
    aviso.className = 'cierre-diferencia';
    aviso.textContent = 'Cuenta los billetes y monedas de la caja.';
    return;
  }
  const { clase, texto } = textoDiferencia(diferenciaCaja(contado, resumen.efectivoEsperado));
  aviso.className = `cierre-diferencia ${clase}`;
  aviso.textContent = texto;
}

let cerrando = false;  // evita cerrar dos veces si se toca el botón dos veces seguidas

async function cerrarEvento() {
  if (cerrando || cajaEvento.cerrado) return;
  if (firmaActual() !== firmaDibujada) {  // llegó un cambio recién: que se alcance a ver antes de cerrar
    ponerAlDia();
    alert('Acaban de cambiar las ventas del evento. Revisa los totales y vuelve a cerrar.');
    return;
  }
  const contado = efectivoContado();
  if (contado === null) {
    alert('Primero escribe cuánto efectivo contaste en la caja.');
    return;
  }
  const malEscrito = campoMalEscrito();
  if (malEscrito) {
    const { nombre } = stock[malEscrito.dataset.conteo];
    alert(malEscrito.value.trim() === ''
      ? `Falta contar ${nombre}. Si no quedó nada, escribe 0.`
      : `Revisa lo que contaste de ${nombre}: no es un número.`);
    malEscrito.focus();
    return;
  }
  const sinCobrar = productosSinCobrar();
  if (sinCobrar > 0
    && !confirm(`Hay un pedido sin cobrar en Caja (${sinCobrar} ${sinCobrar === 1 ? 'producto' : 'productos'}). No se contará como venta. ¿Cerrar igual?`)) {
    return;
  }
  const resumen = resumenPagos(ventas, cajaEvento.sencilloInicial);
  if (resumen.porPagar > 0
    && !confirm(`Hay ${formatoPesos(resumen.porPagar)} en pedidos de WhatsApp por pagar. No se contarán como venta. ¿Cerrar igual?`)) {
    return;
  }
  if (resumen.transferenciasPendientes > 0
    && !confirm(`Hay ${formatoPesos(resumen.transferenciasPendientes)} en transferencias sin verificar. ¿Cerrar igual?`)) {
    return;
  }
  // Mermas y ganancia
  const conteo = leerConteo();
  const consumo = consumoPorVentas(ventas, productos);
  const mermas = calcularMermas(stock, stockInicial, consumo, { ...conteo, ...conteoDeNoClave(stock, stockInicial) });
  const costoVendido = costoDeLoVendido(consumo, insumos);
  const { costoMermas, ganancia } = gananciaDelEvento(resumen.totalVendido, costoVendido, mermas);

  const vuelveABodega = Object.entries(conteo)
    .filter(([, { sobrante, destino }]) => destino === 'proximo' && sobrante > 0)
    .map(([insumoId, { sobrante }]) => ({ insumoId, cantidad: sobrante }))
    .concat(sobranteSinContar(stock));  // pan, papas, latas...: vuelve lo que debería quedar

  const cierre = {
    eventoId: evento.id,
    hora: new Date().toISOString(),
    sencilloInicial: cajaEvento.sencilloInicial,
    efectivoEsperado: resumen.efectivoEsperado,
    efectivoContado: contado,
    diferencia: diferenciaCaja(contado, resumen.efectivoEsperado),
    totales: resumen.totales,
    totalVendido: resumen.totalVendido,
    transferenciasPendientes: resumen.transferenciasPendientes,
    mermas,
    costoVendido,
    costoMermas,
    ganancia,
    porProducto: resultadoPorProducto(ventas, productos, insumos),  // lo muestra Vicente en Reportes
    vuelveABodega,
    noAtendidos: [...noAtendidos],        // para la sugerencia de carga de Vicente
    agotamientos: { ...agotamientos },
    incidentes: incidentes.filter((i) => i.eventoId === evento.id),
  };
  // Primero se guarda el cierre y después se devuelve a bodega: si guardar falla, no cambia nada
  // y se puede intentar de nuevo sin sumar dos veces lo que sobró.
  cerrando = true;
  mostrarCerrando(true);
  let resultado;
  try {
    resultado = await guardarCierre(cierre);
  } catch (error) {
    console.error('No se pudo guardar el cierre:', error);
    alert('No se pudo guardar el cierre en este celular. El evento sigue abierto: inténtalo de nuevo.');
    mostrarCerrando(false);
    cerrando = false;
    return;
  }
  Object.assign(cajaEvento, { cerrado: true, cierre: resultado.cierre });
  if (resultado.yaEstabaCerrado) {  // el sobrante ya volvió a la bodega con el otro cierre
    cerrando = false;
    dibujar();
    alert('Este evento ya se había cerrado en otro celular. Te mostramos ese cierre.');
    return;
  }
  try {
    await devolverSobrante(evento.id, vuelveABodega);  // una sola vez por evento, aunque cierren dos celulares
  } catch (error) {
    console.error('No se pudo devolver a bodega:', error);
    alert('El evento se cerró, pero no se pudo actualizar la bodega. Revísala en Inventario.');
  }
  cerrando = false;
  dibujar();
  celebrarCierre();
}

// Con mala señal la bodega puede demorar: el botón queda apagado para que no se toque otra vez.
function mostrarCerrando(activo) {
  const boton = raiz.querySelector('[data-accion="cerrar"]');
  if (!boton) return;
  boton.disabled = activo;
  boton.textContent = activo ? 'Cerrando…' : '■ Cerrar evento';
}

// Al cerrar: la ganancia sube como un marcador y, si se ganó, fanfarria y confeti.
function celebrarCierre() {
  const { ganancia } = cajaEvento.cierre;
  contarHasta(raiz.querySelector('.cierre-heroe strong'), ganancia, formatoPesos);
  if (ganancia > 0) {
    sonar('fanfarria');
    vibrar([40, 60, 40, 60, 120]);
    confeti();
  }
}

// ---------- Pantalla ----------

// Color y emoji de cada medio de pago. Siempre el mismo color para el mismo medio.
// Colores de una paleta pensada para distinguirse también con daltonismo.
const COLOR_MEDIO = { efectivo: '#257de0', tarjeta: '#f47230', transferencia: '#00b894' };
const EMOJI_MEDIO = { efectivo: '💵', tarjeta: '💳', transferencia: '🏦' };

function porcentaje(parte, total) {
  return total > 0 ? Math.round((parte / total) * 100) : 0;
}

function tituloPaso(numero, texto) {
  return `<h2 class="cierre-paso"><span class="cierre-numero">${numero}</span>${texto}</h2>`;
}

// Barra de colores con cuánto se pagó con cada medio, y debajo la leyenda con monto y %.
function barraPagos(totales, cantidad) {
  const total = Object.values(totales).reduce((suma, valor) => suma + valor, 0);
  const medios = Object.keys(MEDIOS_PAGO);
  const segmentos = medios.filter((medio) => totales[medio] > 0).map((medio) => `
    <span class="cierre-segmento" style="flex-grow: ${totales[medio]}; background: ${COLOR_MEDIO[medio]}"
      title="${MEDIOS_PAGO[medio]}: ${formatoPesos(totales[medio])} (${porcentaje(totales[medio], total)} %)"></span>`).join('');
  const leyenda = medios.map((medio) => `
    <li>
      <span class="cierre-punto" style="background: ${COLOR_MEDIO[medio]}"></span>
      <span>${EMOJI_MEDIO[medio]} ${MEDIOS_PAGO[medio]}${cantidad ? ` <small class="texto-suave">· ${cantidad[medio]} ${cantidad[medio] === 1 ? 'venta' : 'ventas'}</small>` : ''}</span>
      <strong>${formatoPesos(totales[medio])}</strong>
      <small class="texto-suave cierre-porcentaje">${porcentaje(totales[medio], total)} %</small>
    </li>`).join('');
  const descripcion = medios.map((medio) => `${MEDIOS_PAGO[medio]} ${porcentaje(totales[medio], total)} %`).join(', ');
  return `
    <div class="cierre-barra" role="img" aria-label="${descripcion}">
      ${total > 0 ? segmentos : '<span class="cierre-segmento cierre-vacio"></span>'}
    </div>
    <ul class="cierre-leyenda">${leyenda}</ul>`;
}

// Sencillo + ventas en efectivo = lo que debería haber, en tres cajitas.
function ecuacionEfectivo(sencillo, ventasEfectivo, esperado) {
  return `
    <div class="cierre-ecuacion">
      <div><small>Sencillo</small><strong>${formatoPesos(sencillo)}</strong></div>
      <span>+</span>
      <div><small>Ventas en efectivo</small><strong>${formatoPesos(ventasEfectivo)}</strong></div>
      <span>=</span>
      <div class="cierre-ecuacion-total"><small>Debería haber</small><strong>${formatoPesos(esperado)}</strong></div>
    </div>`;
}

function dibujarResumen(resumen) {
  const pendientes = resumen.transferenciasPendientes > 0
    ? `<p class="cierre-nota cierre-nota-aviso">⚠️ ${formatoPesos(resumen.transferenciasPendientes)} en transferencias sin verificar ·
        <a href="#caja">verificar en Caja</a></p>`
    : '';
  const anuladas = resumen.anuladas > 0
    ? `<p class="cierre-nota cierre-nota-error">❌ ${resumen.anuladas} ${resumen.anuladas === 1 ? 'venta anulada' : 'ventas anuladas'}
        (${formatoPesos(resumen.totalAnulado)}) por transferencias que no llegaron o clientes que no vinieron. No se suman.</p>`
    : '';
  return `
    <section class="tarjeta cierre-tarjeta" data-vivo="resumen">
      ${tituloPaso(1, 'Revisa las ventas')}
      <p class="cierre-grande">${formatoPesos(resumen.totalVendido)}
        <small class="texto-suave">en ${resumen.numeroVentas} ${resumen.numeroVentas === 1 ? 'venta' : 'ventas'}</small></p>
      ${barraPagos(resumen.totales, resumen.cantidad)}
      ${pendientes}
      ${resumen.porPagar > 0
        ? `<p class="cierre-nota cierre-nota-aviso">⏳ ${formatoPesos(resumen.porPagar)} en pedidos de WhatsApp por pagar ·
            <a href="#caja">cobrar en Caja</a></p>`
        : ''}
      ${anuladas}
      <p class="texto-suave">💳 Compara el total de tarjeta con el cierre de tu terminal (Redcompra, SumUp, etc.).</p>
    </section>`;
}

// Una fila por insumo clave: lo que debería quedar (ya escrito), lo contado y su destino.
// La franja de la izquierda es roja si se bota y verde si vuelve a bodega.
function filaConteo(insumoId) {
  const insumo = stock[insumoId];
  const teorico = insumo.cantidad;  // stock inicial menos lo vendido según las recetas
  const escrito = borradorDelEvento().conteo[insumoId] ?? {};
  const contado = escrito.texto ?? escribirCantidad(teorico);
  const elegido = escrito.destino ?? insumo.destino;
  const opciones = Object.entries(DESTINOS)
    .map(([valor, texto]) => `<option value="${valor}" ${elegido === valor ? 'selected' : ''}>${texto}</option>`)
    .join('');
  const dura = insumo.duraDias ? ` · dura ${escaparHtml(insumo.duraDias)} días` : '';
  const id = escaparHtml(insumoId);
  const aviso = avisoDeMerma(insumoId, contado);
  return `
    <li class="cierre-conteo cierre-destino-${elegido}">
      <div class="cierre-conteo-nombre">
        <strong>${escaparHtml(insumo.nombre)}</strong>
        <small class="texto-suave" data-vivo="queda-${id}">Debería quedar ${escaparHtml(formatoCantidad(teorico, insumo.unidad))}${dura}</small>
      </div>
      <label class="cierre-conteo-campo">
        <input type="text" inputmode="decimal" autocomplete="off" value="${escaparHtml(contado)}" data-conteo="${id}"
          aria-label="Sobrante contado de ${escaparHtml(insumo.nombre)}">
        <span>${escaparHtml(insumo.unidad)}</span>
      </label>
      <select data-destino="${id}" aria-label="Qué se hace con el sobrante de ${escaparHtml(insumo.nombre)}">${opciones}</select>
      <small class="${aviso.clase}" data-merma="${id}">${escaparHtml(aviso.texto)}</small>
    </li>`;
}

function dibujarConteo() {
  if (!hayCarga()) {
    return `
    <section class="tarjeta cierre-tarjeta">
      ${tituloPaso(2, 'Cuenta lo que sobró')}
      <p class="cierre-nota cierre-nota-aviso">📦 No se confirmó la carga del camión en Inventario: no se pueden
        calcular las mermas y nada vuelve solo a la bodega. Puedes cerrar igual.</p>
    </section>`;
  }
  // Ej: un evento donde solo se venden bebidas en lata.
  if (insumosClave().length === 0) {
    return `
    <section class="tarjeta cierre-tarjeta">
      ${tituloPaso(2, 'Cuenta lo que sobró')}
      ${dibujarHielera()}
      <p class="cierre-nota cierre-nota-ok">✓ ¡Te salvaste! Aquí no hay insumos perecibles o caros que contar.</p>
      ${dibujarVuelveSolo()}
    </section>`;
  }
  return `
    <section class="tarjeta cierre-tarjeta">
      ${tituloPaso(2, 'Cuenta lo que sobró')}
      <p class="texto-suave">Solo los insumos clave (perecibles o caros). Ya viene escrito lo que debería quedar:
        cambia solo lo que sea distinto.</p>
      <p class="cierre-claves"><span class="cierre-clave cierre-destino-bota">🗑️ Se bota</span>
        <span class="cierre-clave cierre-destino-proximo">📦 Vuelve a bodega</span></p>
      <ul class="cierre-lista">${insumosClave().map(filaConteo).join('')}</ul>
      ${dibujarVuelveSolo()}
    </section>`;
}

// Etiquetas "Pan frica · 12 unid."
function chipsDeInsumos(lista) {
  return `<p class="cierre-chips">${lista.map(({ insumoId, cantidad }) => {
    const { nombre, unidad } = buscarInsumo(insumoId);
    return `<span class="cierre-chip">${escaparHtml(`${nombre} · ${formatoCantidad(cantidad, unidad)}`)}</span>`;
  }).join('')}</p>`;
}

// Lo que no se cuenta (pan, papas, latas) vuelve a bodega con lo que debería quedar.
function dibujarVuelveSolo() {
  const lista = sobranteSinContar(stock);
  if (lista.length === 0) return '';
  return `
      <details class="cierre-vuelve-solo" data-vivo="vuelve-solo">
        <summary>📦 Vuelven solos a bodega, sin contarlos (${lista.length})</summary>
        ${chipsDeInsumos(lista)}
      </details>`;
}

function dibujarCuadratura(resumen) {
  return `
    <section class="tarjeta cierre-tarjeta">
      ${tituloPaso(3, 'Cuenta el dinero')}
      <div data-vivo="efectivo">${ecuacionEfectivo(cajaEvento.sencilloInicial, resumen.totales.efectivo, resumen.efectivoEsperado)}</div>
      <label class="cierre-campo">💵 Efectivo contado
        <input id="cierre-contado" type="text" inputmode="numeric" autocomplete="off" placeholder="Ej: ${resumen.efectivoEsperado}"
          value="${escaparHtml(borradorDelEvento().contado)}">
      </label>
      <p id="cierre-diferencia" class="cierre-diferencia">Cuenta los billetes y monedas de la caja.</p>
      <p id="cierre-cambio" class="cierre-nota cierre-nota-aviso" role="status" hidden></p>
      <button class="boton cierre-rojo" data-accion="cerrar">■ Cerrar evento</button>
    </section>`;
}

// Merma por insumo como barras: la más larga es la que más dinero se perdió.
function barrasMerma(mermas) {
  const conMerma = mermas.filter((m) => m.costoMerma > 0).sort((a, b) => b.costoMerma - a.costoMerma);
  if (conMerma.length === 0) return '<p class="cierre-nota cierre-nota-ok">🎉 Sin mermas en este evento.</p>';
  const mayor = conMerma[0].costoMerma;
  return `<ul class="cierre-barras">${conMerma.map((m) => {
    const detalle = [
      m.operacional > 0 ? `merma ${formatoCantidad(m.operacional, m.unidad)}` : '',
      m.botado > 0 ? `se botan ${formatoCantidad(m.botado, m.unidad)}` : '',
    ].filter(Boolean).join(' · ');
    return `
      <li title="${escaparHtml(m.nombre)}: ${formatoPesos(m.costoMerma)}">
        <div class="cierre-barras-texto"><span>${escaparHtml(m.nombre)} <small class="texto-suave">${escaparHtml(detalle)}</small></span>
          <strong>${formatoPesos(m.costoMerma)}</strong></div>
        <div class="cierre-barras-fondo"><span style="width: ${Math.max(3, (m.costoMerma / mayor) * 100)}%"></span></div>
      </li>`;
  }).join('')}</ul>`;
}

// Incidentes anotados en Caja: explican parte de la merma operacional.
const EMOJI_MOTIVO = { 'se-cayo': iconoSeCayo(26), 'se-quemo': '🔥', 'se-echo-a-perder': '🤢', otro: '❓' };
const TEXTO_MOTIVO = { 'se-cayo': 'se cayó', 'se-quemo': 'se quemó', 'se-echo-a-perder': 'se echó a perder', otro: 'otro motivo' };

function dibujarIncidentes(lista = []) {
  if (lista.length === 0) return '';
  const filas = lista.map((i) => `
    <li class="cierre-incidente">
      <span class="cierre-incidente-emoji" aria-hidden="true">${EMOJI_MOTIVO[i.motivo] ?? '❓'}</span>
      <span><strong>${escaparHtml(`${formatoCantidad(i.cantidad, buscarInsumo(i.insumoId).unidad)} de ${buscarInsumo(i.insumoId).nombre}`)}</strong>
        <small class="texto-suave">· ${escaparHtml(TEXTO_MOTIVO[i.motivo] ?? i.motivo)} ·
          ${new Date(i.hora).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</small></span>
    </li>`).join('');
  return `
    <p class="cierre-incidentes-titulo">💥 Incidentes anotados en Caja <small class="texto-suave">(ya incluidos en la merma)</small></p>
    <ul class="cierre-incidentes">${filas}</ul>`;
}

// Productos que se agotaron o que la gente pidió y no había. Sirve para cargar más la próxima vez.
function dibujarDemandaNoAtendida(c) {
  const productosAfectados = new Set([...Object.keys(c.agotamientos), ...c.noAtendidos.map((r) => r.productoId)]);
  if (productosAfectados.size === 0) {
    return '<p class="cierre-nota cierre-nota-ok">🎉 No se agotó nada: alcanzó para todos.</p>';
  }
  const filas = [...productosAfectados].map((productoId) => {
    const producto = buscarProducto(productoId);
    const pedidos = c.noAtendidos.filter((r) => r.productoId === productoId).length;
    const hora = c.agotamientos[productoId]
      ? `se agotó a las ${new Date(c.agotamientos[productoId]).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}`
      : '';
    // Una figurita por cliente que se fue sin su pedido.
    const personas = '🙋'.repeat(Math.min(pedidos, 8)) + (pedidos > 8 ? ' …' : '');
    return `
      <li class="cierre-falto">
        <span class="cierre-falto-sello" aria-hidden="true">AGOTADO</span>
        <strong>${escaparHtml(producto.nombre)}</strong>
        <small class="texto-suave">${hora || 'no se agotó, pero faltó'}</small>
        <span class="cierre-falto-gente">${personas}
          <b>${pedidos} ${pedidos === 1 ? 'pedido' : 'pedidos'} sin atender</b></span>
      </li>`;
  }).join('');
  return `
    <ul class="cierre-faltos">${filas}</ul>
    <p class="texto-suave">💡 La sugerencia de carga usará esto para que la próxima vez alcance.</p>`;
}

function dibujarCierreHecho() {
  const c = cajaEvento.cierre;
  const { clase, texto } = textoDiferencia(c.diferencia);
  const gano = c.ganancia >= 0;
  const bodega = c.vuelveABodega.length === 0
    ? '<p class="texto-suave">Nada vuelve a bodega.</p>'
    : chipsDeInsumos(c.vuelveABodega);

  return `
    <section class="cierre-heroe ${gano ? 'cierre-heroe-gano' : 'cierre-heroe-perdio'}">
      <small>${gano ? '🎉 Ganancia del evento' : '⚠️ Pérdida del evento'}</small>
      <strong>${formatoPesos(c.ganancia)}</strong>
      <small>Antes de gastos fijos (permiso, gas, sueldos)${hayCarga() ? '' : ' y sin contar mermas'}</small>
    </section>
    <div class="cierre-cuadros">
      <div class="cierre-cuadro"><span>🧾</span><small>Ventas</small><strong>${formatoPesos(c.totalVendido)}</strong></div>
      <div class="cierre-cuadro"><span>🥩</span><small>Costo de lo vendido</small><strong>−${formatoPesos(c.costoVendido)}</strong></div>
      <div class="cierre-cuadro"><span>🗑️</span><small>Merma</small><strong>−${formatoPesos(c.costoMermas)}</strong></div>
    </div>
    <section class="tarjeta cierre-tarjeta">
      <h2>💳 ¿Cómo te pagaron?</h2>
      ${barraPagos(c.totales)}
    </section>
    <section class="tarjeta cierre-tarjeta">
      <h2>💵 Caja</h2>
      ${ecuacionEfectivo(c.sencilloInicial, c.totales.efectivo, c.efectivoEsperado)}
      <p class="cierre-contado-final">Contaste <strong>${formatoPesos(c.efectivoContado)}</strong></p>
      <p class="cierre-diferencia ${clase}">${texto}</p>
    </section>
    <section class="tarjeta cierre-tarjeta">
      <h2>🗑️ ¿Dónde se perdió dinero?</h2>
      ${hayCarga() ? barrasMerma(c.mermas)
    : '<p class="cierre-nota cierre-nota-aviso">No se puede saber: no se confirmó la carga del camión.</p>'}
      ${dibujarIncidentes(c.incidentes)}
    </section>
    <section class="tarjeta cierre-tarjeta">
      <h2>🙋 ¿Qué faltó?</h2>
      ${dibujarDemandaNoAtendida(c)}
    </section>
    <section class="tarjeta cierre-tarjeta">
      <h2>📦 Vuelve a bodega</h2>
      ${bodega}
    </section>
    <button class="boton cierre-nuevo" data-accion="nuevo">▶ Empezar nuevo evento</button>`;
}

function dibujar() {
  firmaDibujada = firmaActual();
  if (!cajaEvento.iniciado) {
    raiz.innerHTML = `
      <section class="tarjeta">
        <h2>No hay un evento en curso</h2>
        <p class="texto-suave">Inicia el evento desde Caja para poder cerrarlo después.</p>
        <a class="boton" href="#caja">Ir a Caja</a>
      </section>`;
    return;
  }
  if (cajaEvento.cerrado) {
    raiz.innerHTML = dibujarCierreHecho();
    return;
  }
  raiz.innerHTML = pantallaDeConteo();
  actualizarDiferencia();
}

function pantallaDeConteo() {
  const resumen = resumenPagos(ventas, cajaEvento.sencilloInicial);
  return dibujarResumen(resumen) + dibujarConteo() + dibujarCuadratura(resumen);
}

// ---------- Ventas que llegan mientras se está en Cierre (ej.: de otro celular) ----------

let firmaDibujada = '';
let reloj = null;

// Resumen de lo que cambia los totales. Si no cambió, no hace falta tocar la pantalla.
function firmaActual() {
  if (!cajaEvento.iniciado || cajaEvento.cerrado) return [cajaEvento.iniciado, cajaEvento.cierre?.hora].join('|');
  return [
    evento.id, cajaEvento.sencilloInicial,
    ventas.map((v) => [v.id, v.total, v.medioPago, v.pagado, v.verificada, v.anulada].join(' ')).join(','),
    Object.entries(stock).map(([insumoId, { cantidad }]) => `${insumoId} ${cantidad}`).join(','),
    Object.entries(stockInicial).join(' '),
  ].join('|');
}

function alPasarUnSegundo() {
  if (location.hash !== '#cierre') {
    clearInterval(reloj);
    return;
  }
  if (!cerrando && firmaActual() !== firmaDibujada) ponerAlDia();
}

// Cambia solo los números (lo marcado con data-vivo), sin tocar los campos: así no se cierra el
// teclado ni se pierde lo que se está escribiendo.
function ponerAlDia() {
  const enPantalla = [...raiz.querySelectorAll('[data-vivo]')];
  if (!cajaEvento.iniciado || cajaEvento.cerrado || enPantalla.length === 0) {
    dibujar();
    return;
  }
  const nueva = document.createElement('template');
  nueva.innerHTML = pantallaDeConteo();
  const nuevas = [...nueva.content.querySelectorAll('[data-vivo]')];
  const nombres = (partes) => partes.map((parte) => parte.dataset.vivo).join(',');
  if (nombres(nuevas) !== nombres(enPantalla)) {  // cambió la carga: hay otros insumos que contar
    dibujar();
  } else {
    enPantalla.forEach((parte, i) => { parte.innerHTML = nuevas[i].innerHTML; });
    for (const campo of raiz.querySelectorAll('[data-conteo]')) {
      const { conteo: insumoId } = campo.dataset;
      // Lo que se contó a mano se respeta; lo demás es lo que debería quedar.
      if (borradorDelEvento().conteo[insumoId]?.texto === undefined) campo.value = escribirCantidad(stock[insumoId].cantidad);
      actualizarMerma(insumoId);
    }
    actualizarDiferencia();
    firmaDibujada = firmaActual();
  }
  const aviso = raiz.querySelector('#cierre-cambio');
  aviso.hidden = false;
  aviso.textContent = '🔄 Cambiaron las ventas mientras cerrabas. Los totales ya están al día: revísalos.';
  sonar('billete');
  animar(raiz.querySelector('.cierre-grande'), 'cierre-grande-cambio');
  animar(aviso, 'efecto-latido');
}

export function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}${ESTILOS_EFECTOS}${ESTILOS_DECORACION}</style>`;
  raiz = document.createElement('div');
  raiz.addEventListener('click', (clic) => {
    const decoracion = clic.target.closest('[data-accion="deco"]');
    if (decoracion) jugar(decoracion);
    if (clic.target.closest('[data-accion="cerrar"]')) cerrarEvento();
    if (clic.target.closest('[data-accion="reintentar"]')) abrirCierre();
    if (clic.target.closest('[data-accion="nuevo"]')) {
      empezarNuevoEvento();
      location.hash = '#caja';  // la Caja pide el sencillo del evento nuevo
    }
  });
  raiz.addEventListener('input', (escritura) => {
    if (escritura.target.id === 'cierre-contado') {
      const limpio = limpiarEntero(escritura.target.value);  // "30.000" → "30000"
      if (limpio !== escritura.target.value) escritura.target.value = limpio;
      borradorDelEvento().contado = escritura.target.value;
      actualizarDiferencia();
    }
    const insumoId = escritura.target.dataset.conteo;
    if (insumoId) {
      anotarEnBorrador(insumoId, { texto: escritura.target.value });
      actualizarMerma(insumoId);
    }
  });
  // Al cambiar el destino, la franja de la fila cambia de color (rojo = se bota, verde = bodega).
  raiz.addEventListener('change', (cambio) => {
    const destino = cambio.target.dataset.destino ? cambio.target.value : null;
    if (!destino) return;
    anotarEnBorrador(cambio.target.dataset.destino, { destino });
    const fila = cambio.target.closest('.cierre-conteo');
    fila.classList.remove('cierre-destino-bota', 'cierre-destino-proximo');
    fila.classList.add(`cierre-destino-${destino}`);
  });
  contenedor.appendChild(raiz);
  firmaDibujada = firmaActual();  // mientras se lee el evento, el reloj no dibuja nada
  abrirCierre();
  clearInterval(reloj);
  reloj = setInterval(alPasarUnSegundo, 1000);
}

// Si la página se recargó a mitad del evento, primero se recupera lo guardado.
async function abrirCierre() {
  try {
    if (!await recuperarEvento()) await actualizarCarga();
  } catch (error) {
    console.error('No se pudo recuperar el evento:', error);
    if (!cajaEvento.iniciado) {
      raiz.innerHTML = tarjetaSinDatosDelEvento();
      return;
    }
  }
  dibujar();
}

// Estilos solo de Cierre (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  .cierre-tarjeta { border-top: 4px solid var(--color-principal); }
  .tarjeta .cierre-lista { list-style: none; padding: 0; margin: 8px 0 12px; }
  .cierre-fila {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
    padding: 8px 0; border-bottom: 1px solid var(--color-borde);
  }
  .cierre-fila > span:first-child { display: grid; }
  .cierre-total { border-bottom: none; font-size: 1.1rem; }
  .cierre-grande { font-size: 1.8rem; font-weight: 700; }
  .cierre-grande small { font-size: 0.9rem; font-weight: 400; }
  .cierre-pendiente { color: #9a3f0b; }
  /* minmax(0, 1fr) y min-width: 0 evitan que el campo se salga en celulares de 320 px */
  .cierre-campo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin: 12px 0; font-weight: 600; }
  .cierre-campo input {
    width: 100%; min-width: 0;
    min-height: 48px; padding: 0 12px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    font: inherit; font-size: 1.2rem;
  }
  .cierre-diferencia {
    padding: 12px var(--espacio); border-radius: var(--radio);
    background: var(--color-fondo); font-weight: 600;
  }
  /* flex-wrap: si no cabe todo en una línea, el select de destino baja en vez de achicar el campo */
  .cierre-conteo {
    display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center;
    padding: 10px 0; border-bottom: 1px solid var(--color-borde);
  }
  .cierre-conteo-nombre { flex-basis: 100%; display: grid; }
  .cierre-conteo-campo { display: flex; align-items: center; gap: 6px; }
  .cierre-conteo select { flex: 1 1 auto; min-width: 0; }  /* auto: si su texto no cabe entero al lado, baja */
  .cierre-conteo-campo input, .cierre-conteo select {
    min-height: 44px; padding: 0 10px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    font: inherit; background: #fff;
  }
  .cierre-conteo-campo input { width: 7rem; }  /* ancho fijo para que siempre se lea el número */
  .cierre-merma { flex-basis: 100%; color: var(--color-texto-suave); }
  .cierre-merma-si { color: #b71c1c; font-weight: 600; }
  /* Pasos numerados */
  .tarjeta .cierre-paso { display: flex; align-items: center; gap: 10px; }
  .cierre-numero {
    display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%;
    background: var(--color-principal); color: #fff; font-size: 1rem;
  }

  /* Barra de medios de pago y su leyenda */
  .cierre-barra { display: flex; gap: 2px; height: 22px; margin: 8px 0 10px; }
  .cierre-segmento { min-width: 4px; border-radius: 4px; }
  .cierre-vacio { flex-grow: 1; background: var(--color-borde); }
  .tarjeta .cierre-leyenda { list-style: none; padding: 0; margin: 0 0 10px; }
  .cierre-leyenda li {
    display: grid; grid-template-columns: 12px 1fr auto 44px; align-items: center; gap: 8px; padding: 6px 0;
  }
  .cierre-punto { width: 12px; height: 12px; border-radius: 3px; }
  .cierre-porcentaje { text-align: right; }

  /* Avisos */
  .cierre-nota { padding: 10px 12px; border-radius: var(--radio); font-weight: 600; }
  .cierre-grande-cambio { animation: cierre-grande-cambio 0.9s ease-out; }  /* el total nuevo se nota un momento */
  @keyframes cierre-grande-cambio { 30% { color: #2b8a3e; transform: translateX(6px); } 60% { color: #2b8a3e; transform: none; } }
  .cierre-nota-aviso { background: #fff8d6; color: #7a5a00; }
  /* Incidentes dentro de la sección de merma */
  .cierre-incidentes-titulo { margin: 16px 0 6px; font-weight: 700; color: #a34700; }
  .tarjeta .cierre-incidentes { display: grid; gap: 6px; padding: 0; list-style: none; }
  .cierre-incidente {
    display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: var(--radio);
    background: #fff4e6; border-left: 5px solid #f08c00;
  }
  .cierre-incidente-emoji {
    display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 50%;
    background: #fff; font-size: 1.2rem;
  }
  /* ¿Qué faltó?: tarjetas con sello de agotado y una figurita por cliente no atendido */
  .tarjeta .cierre-faltos { display: grid; gap: 10px; padding: 0; list-style: none; }
  .cierre-falto {
    position: relative; display: grid; gap: 2px; padding: 12px 14px; border-radius: var(--radio);
    border: 2px dashed #f1a7a7; background: #fff5f5;
  }
  .cierre-falto-sello {
    position: absolute; top: 10px; right: 12px; transform: rotate(8deg);
    padding: 1px 8px; border: 3px double #c62828; border-radius: 6px;
    color: #c62828; font-weight: 900; font-size: 0.75rem; letter-spacing: 1px;
  }
  .cierre-falto-gente { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; font-size: 1.1rem; }
  .cierre-falto-gente b { font-size: 0.9rem; color: #b71c1c; }
  .cierre-nota-error { background: #ffebee; color: #b71c1c; }
  .cierre-nota-ok { background: #e8f5e9; color: #1b5e20; }

  /* Conteo: franja de color según el destino */
  .cierre-conteo { padding-left: 10px; border-left: 5px solid var(--color-borde); }
  .cierre-destino-bota { border-left-color: #dc3c3d; }
  .cierre-destino-proximo { border-left-color: #0aac23; }
  .cierre-claves { display: flex; flex-wrap: wrap; gap: 8px; }
  .cierre-clave {
    padding: 2px 10px; border-left: 5px solid; border-radius: 6px; background: var(--color-fondo);
    font-size: 0.85rem; font-weight: 600;
  }

  /* Sencillo + ventas = debería haber */
  .cierre-ecuacion {
    display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; align-items: center; gap: 6px; margin: 8px 0;
  }
  .cierre-ecuacion > div {
    display: grid; gap: 2px; padding: 8px; border-radius: var(--radio); background: var(--color-fondo); text-align: center;
  }
  .cierre-ecuacion small { font-size: 0.72rem; color: var(--color-texto-suave); line-height: 1.2; }
  .cierre-ecuacion strong { font-size: 0.95rem; }
  .cierre-ecuacion > span { font-weight: 700; color: var(--color-texto-suave); }
  .cierre-ecuacion .cierre-ecuacion-total { background: var(--color-principal-suave); }
  .cierre-contado-final { text-align: center; }

  /* Resultado después de cerrar */
  .cierre-heroe {
    display: grid; gap: 2px; margin-bottom: var(--espacio); padding: 20px var(--espacio);
    border-radius: var(--radio); text-align: center; color: #fff;
  }
  .cierre-heroe strong { font-size: 2.4rem; line-height: 1.1; }
  .cierre-heroe small { opacity: 0.9; }
  .cierre-heroe-gano { background: linear-gradient(135deg, #0a8a1e, #0aac23); }
  .cierre-heroe-perdio { background: linear-gradient(135deg, #b02a2b, #dc3c3d); }
  .cierre-cuadros { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: var(--espacio); }
  .cierre-cuadro {
    display: grid; gap: 2px; padding: 10px 8px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    background: var(--color-tarjeta); text-align: center;
  }
  .cierre-cuadro span { font-size: 1.4rem; }
  .cierre-cuadro small { font-size: 0.75rem; color: var(--color-texto-suave); line-height: 1.2; }

  /* Barras de merma */
  .tarjeta .cierre-barras { list-style: none; padding: 0; margin: 0; }
  .cierre-barras li { padding: 6px 0; }
  .cierre-barras-texto { display: flex; justify-content: space-between; gap: 8px; }
  .cierre-barras-texto span { display: grid; }
  .cierre-barras-fondo { height: 10px; margin-top: 4px; border-radius: 4px; background: var(--color-fondo); }
  .cierre-barras-fondo span { display: block; height: 100%; border-radius: 4px; background: #ec4647; }

  /* Lo que vuelve a bodega */
  .cierre-chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .cierre-chip {
    padding: 4px 10px; border-radius: 999px; background: #e8f5e9; color: #1b5e20; font-size: 0.85rem; font-weight: 600;
  }

  .cierre-vuelve-solo { margin-top: 12px; }
  .cierre-vuelve-solo summary { padding: 8px 0; font-weight: 600; cursor: pointer; }

  .cierre-nuevo { width: 100%; margin-bottom: var(--espacio); }
  .cierre-rojo { width: 100%; background: #c62828; }
  .cierre-rojo:active { background: #8e1b1b; }
  .cierre-ok { background: #e8f5e9; color: #1b5e20; }
  .cierre-aviso { background: #fff8d6; color: #7a5a00; }
  .cierre-error { background: #ffebee; color: #b71c1c; }
`;
