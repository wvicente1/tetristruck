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

const DESTINOS = { bota: 'Se bota', proximo: 'A bodega' };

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
  if (diferencia === 0) return { clase: '', texto: 'La caja cuadra' };
  if (diferencia > 0) return { clase: 'ojo', texto: `Sobran ${formatoPesos(diferencia)}` };
  return { clase: 'mal', texto: `Faltan ${formatoPesos(-diferencia)}` };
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
  if (textoContado.trim() === '') return { clase: 'cierre-merma cierre-merma-si', texto: 'Falta contarlo. Si no quedó, escribe 0' };
  const sobrante = leerSobrante(textoContado);
  if (Number.isNaN(sobrante)) return { clase: 'cierre-merma cierre-merma-si', texto: 'Escribe solo números. Ej.: 1.500 o 1,5' };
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
  if (merma === 0) return 'Sin merma';
  if (merma > 0) return `Merma: ${formatoCantidad(merma, unidad)}`;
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
    aviso.hidden = true;
    return;
  }
  const { clase, texto } = textoDiferencia(diferenciaCaja(contado, resumen.efectivoEsperado));
  aviso.hidden = false;
  aviso.className = `mensaje cierre-diferencia ${clase}`;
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
  raiz.closest('main')?.scrollTo(0, 0);  // que se vea la ganancia, que está arriba
  celebrarCierre();
}

// Con mala señal la bodega puede demorar: el botón queda apagado para que no se toque otra vez.
function mostrarCerrando(activo) {
  const boton = raiz.querySelector('[data-accion="cerrar"]');
  if (!boton) return;
  boton.disabled = activo;
  boton.textContent = activo ? 'Cerrando…' : 'Cerrar evento';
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

// Siempre el mismo color para el mismo medio (se distinguen también con daltonismo).
const COLOR_MEDIO = { efectivo: 'var(--color-azul)', tarjeta: 'var(--color-principal)', transferencia: 'var(--color-carbon)' };

function porcentaje(parte, total) {
  return total > 0 ? Math.round((parte / total) * 100) : 0;
}


// Barra de colores con cuánto se pagó con cada medio, y debajo el monto de cada uno.
function barraPagos(totales, cantidad) {
  const total = Object.values(totales).reduce((suma, valor) => suma + valor, 0);
  const medios = Object.keys(MEDIOS_PAGO);
  const segmentos = medios.filter((medio) => totales[medio] > 0).map((medio) => `
    <span class="cierre-segmento" style="flex-grow: ${totales[medio]}; background: ${COLOR_MEDIO[medio]}"></span>`).join('');
  const leyenda = medios.map((medio) => `
    <li>
      <span class="cierre-punto" style="background: ${COLOR_MEDIO[medio]}"></span>
      <span>${MEDIOS_PAGO[medio]} <small class="texto-suave">${cantidad ? `${cantidad[medio]} ${cantidad[medio] === 1 ? 'venta' : 'ventas'}` : `${porcentaje(totales[medio], total)} %`}</small></span>
      <strong>${formatoPesos(totales[medio])}</strong>
    </li>`).join('');
  const descripcion = medios.map((medio) => `${MEDIOS_PAGO[medio]} ${porcentaje(totales[medio], total)} %`).join(', ');
  return `
    <div class="cierre-barra" role="img" aria-label="${descripcion}">${segmentos}</div>
    <ul class="cierre-leyenda">${leyenda}</ul>`;
}

// Sencillo + ventas en efectivo = lo que debería haber (y lo contado, cuando ya se cerró).
function cuentaDelEfectivo(sencillo, ventasEfectivo, esperado, contado) {
  const linea = (texto, monto, clase = '') => `<div class="${clase}"><dt>${texto}</dt><dd>${formatoPesos(monto)}</dd></div>`;
  return `
    <dl class="cierre-cuenta">
      ${linea('Sencillo inicial', sencillo)}
      ${linea('Ventas en efectivo', ventasEfectivo)}
      ${linea('Debería haber', esperado, 'cierre-cuenta-total')}
      ${contado === undefined ? '' : linea('Contaste', contado)}
    </dl>`;
}

function dibujarResumen(resumen) {
  const notas = [];
  if (resumen.transferenciasPendientes > 0) {
    notas.push(`<p class="mensaje ojo">${formatoPesos(resumen.transferenciasPendientes)} en transferencias sin verificar. <a href="#caja">Verificar en Caja</a></p>`);
  }
  if (resumen.porPagar > 0) {
    notas.push(`<p class="mensaje ojo">${formatoPesos(resumen.porPagar)} en pedidos por pagar. <a href="#caja">Cobrar en Caja</a></p>`);
  }
  if (resumen.anuladas > 0) {
    notas.push(`<p class="mensaje mal">${resumen.anuladas} ${resumen.anuladas === 1 ? 'venta anulada' : 'ventas anuladas'}
      (${formatoPesos(resumen.totalAnulado)}). No se suman.</p>`);
  }
  return `
    <section class="tarjeta" data-vivo="resumen">
      <h2>Ventas</h2>
      <p class="cierre-grande">${formatoPesos(resumen.totalVendido)}
        <small class="texto-suave">en ${resumen.numeroVentas} ${resumen.numeroVentas === 1 ? 'venta' : 'ventas'}</small></p>
      ${barraPagos(resumen.totales, resumen.cantidad)}
      <div class="cierre-notas">${notas.join('')}</div>
    </section>`;
}

// Una fila por insumo clave: lo que debería quedar (ya escrito), lo contado y su destino.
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
    <li class="cierre-conteo">
      <div class="cierre-conteo-nombre">
        <strong>${escaparHtml(insumo.nombre)}</strong>
        <small class="texto-suave" data-vivo="queda-${id}">Deberían quedar ${escaparHtml(formatoCantidad(teorico, insumo.unidad))}${dura}</small>
      </div>
      <label class="cierre-conteo-campo">
        <input type="text" inputmode="decimal" autocomplete="off" value="${escaparHtml(contado)}" data-conteo="${id}"
          aria-label="Sobrante contado de ${escaparHtml(insumo.nombre)}">
        <span>${escaparHtml(insumo.unidad)}</span>
      </label>
      <small class="${aviso.clase}" data-merma="${id}">${escaparHtml(aviso.texto)}</small>
      <select data-destino="${id}" aria-label="Qué se hace con el sobrante de ${escaparHtml(insumo.nombre)}">${opciones}</select>
    </li>`;
}

function dibujarConteo() {
  let contenido = `<ul class="cierre-lista lista">${insumosClave().map(filaConteo).join('')}</ul>`;
  if (!hayCarga()) {
    contenido = '<p class="mensaje ojo">No se confirmó la carga del camión: no se calculan las mermas ni vuelve nada a la bodega. Puedes cerrar igual.</p>';
  } else if (insumosClave().length === 0) {  // ej.: un evento donde solo se venden bebidas en lata
    contenido = '<p class="texto-suave">No hay insumos perecibles o caros que contar.</p>';
  }
  return `<section class="tarjeta"><h2>Cuenta lo que sobró</h2>${contenido}${hayCarga() ? dibujarVuelveSolo() : ''}</section>`;
}

function listaDeInsumos(lista) {
  return `<ul class="lista">${lista.map(({ insumoId, cantidad }) => {
    const { nombre, unidad } = buscarInsumo(insumoId);
    return `<li class="fila"><span class="fila-texto">${escaparHtml(nombre)}</span>
      <span class="fila-monto">${escaparHtml(formatoCantidad(cantidad, unidad))}</span></li>`;
  }).join('')}</ul>`;
}

// Lo que no se cuenta (pan, papas, latas) vuelve a bodega con lo que debería quedar.
function dibujarVuelveSolo() {
  const lista = sobranteSinContar(stock);
  if (lista.length === 0) return '';
  return `
      <details class="cierre-vuelve-solo" data-vivo="vuelve-solo">
        <summary>${lista.length} vuelven a bodega sin contarlos</summary>
        ${listaDeInsumos(lista)}
      </details>`;
}

function dibujarCuadratura(resumen) {
  return `
    <section class="tarjeta">
      <h2>Cuenta el efectivo</h2>
      <div data-vivo="efectivo">${cuentaDelEfectivo(cajaEvento.sencilloInicial, resumen.totales.efectivo, resumen.efectivoEsperado)}</div>
      <label class="campo">¿Cuánto hay en la caja?
        <input id="cierre-contado" type="text" inputmode="numeric" autocomplete="off" placeholder="Ej.: ${resumen.efectivoEsperado}"
          value="${escaparHtml(borradorDelEvento().contado)}">
      </label>
      <p id="cierre-diferencia" class="mensaje cierre-diferencia" role="status" hidden></p>
      <p id="cierre-cambio" class="mensaje ojo" role="status" hidden></p>
      <button type="button" class="boton ancho" data-accion="cerrar">Cerrar evento</button>
    </section>`;
}

// Merma por insumo como barras: la más larga es la que más dinero se perdió.
function barrasMerma(mermas) {
  const conMerma = mermas.filter((m) => m.costoMerma > 0).sort((a, b) => b.costoMerma - a.costoMerma);
  if (conMerma.length === 0) return '<p class="mensaje">Sin mermas en este evento.</p>';
  const mayor = conMerma[0].costoMerma;
  return `<ul class="cierre-barras">${conMerma.map((m) => {
    const detalle = [
      m.operacional > 0 ? `merma ${formatoCantidad(m.operacional, m.unidad)}` : '',
      m.botado > 0 ? `se botan ${formatoCantidad(m.botado, m.unidad)}` : '',
    ].filter(Boolean).join(' · ');
    return `
      <li>
        <div class="cierre-barras-texto"><span>${escaparHtml(m.nombre)} <small class="texto-suave">${escaparHtml(detalle)}</small></span>
          <strong>${formatoPesos(m.costoMerma)}</strong></div>
        <div class="cierre-barras-fondo"><span style="width: ${Math.max(3, (m.costoMerma / mayor) * 100)}%"></span></div>
      </li>`;
  }).join('')}</ul>`;
}

// Incidentes anotados en Caja: explican parte de la merma operacional.
const TEXTO_MOTIVO = { 'se-cayo': 'se cayó', 'se-quemo': 'se quemó', 'se-echo-a-perder': 'se echó a perder', otro: 'otro motivo' };

const horaCorta = (hora) => new Date(hora).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function dibujarIncidentes(lista = []) {
  if (lista.length === 0) return '';
  const filas = lista.map((i) => {
    const { nombre, unidad } = buscarInsumo(i.insumoId);
    return `
    <li class="fila"><span class="fila-texto"><strong>${escaparHtml(nombre)}</strong>
        <small>Incidente: ${escaparHtml(TEXTO_MOTIVO[i.motivo] ?? i.motivo)} · ${horaCorta(i.hora)}</small></span>
      <span class="fila-monto">${escaparHtml(formatoCantidad(i.cantidad, unidad))}</span></li>`;
  }).join('');
  return `<ul class="lista">${filas}</ul>`;
}

// Productos que se agotaron o que la gente pidió y no había. Sirve para cargar más la próxima vez.
function dibujarDemandaNoAtendida(c) {
  const productosAfectados = new Set([...Object.keys(c.agotamientos), ...c.noAtendidos.map((r) => r.productoId)]);
  if (productosAfectados.size === 0) return '<p class="mensaje">No se agotó nada: alcanzó para todos.</p>';
  const filas = [...productosAfectados].map((productoId) => {
    const pedidos = c.noAtendidos.filter((r) => r.productoId === productoId).length;
    const hora = c.agotamientos[productoId];
    return `
      <li class="fila"><span class="fila-texto"><strong>${escaparHtml(buscarProducto(productoId).nombre)}</strong>
          <small>${hora ? `Se agotó a las ${horaCorta(hora)}` : 'No se agotó, pero faltó'}</small></span>
        ${pedidos ? `<span class="etiqueta mal">${pedidos} sin atender</span>` : ''}</li>`;
  }).join('');
  return `<ul class="lista">${filas}</ul>`;
}

function dibujarCierreHecho() {
  const c = cajaEvento.cierre;
  const { clase, texto } = textoDiferencia(c.diferencia);
  const gano = c.ganancia >= 0;
  return `
    <section class="tarjeta cierre-heroe">
      <span class="texto-suave">${gano ? 'Ganancia' : 'Pérdida'} del evento</span>
      <strong class="${gano ? 'bien' : 'mal'}">${formatoPesos(c.ganancia)}</strong>
      <p class="texto-suave">Antes de gastos como permiso, gas y sueldos${hayCarga() ? '' : ', y sin contar mermas'}</p>
      <div class="cierre-cuadros">
        <div><small>Ventas</small><strong>${formatoPesos(c.totalVendido)}</strong></div>
        <div><small>Insumos</small><strong>−${formatoPesos(c.costoVendido)}</strong></div>
        <div><small>Mermas</small><strong>−${formatoPesos(c.costoMermas)}</strong></div>
      </div>
    </section>
    <div class="cierre-detalle">
      <div>
        <section class="tarjeta">
          <h2>¿Cómo te pagaron?</h2>
          ${barraPagos(c.totales)}
        </section>
        <section class="tarjeta">
          <h2>Efectivo</h2>
          ${cuentaDelEfectivo(c.sencilloInicial, c.totales.efectivo, c.efectivoEsperado, c.efectivoContado)}
          <p class="mensaje cierre-diferencia ${clase}">${texto}</p>
        </section>
      </div>
      <div>
        <section class="tarjeta">
          <h2>¿Dónde se perdió dinero?</h2>
          ${hayCarga() ? barrasMerma(c.mermas) : '<p class="mensaje ojo">No se puede saber: no se confirmó la carga del camión.</p>'}
          ${dibujarIncidentes(c.incidentes)}
        </section>
        <section class="tarjeta">
          <h2>¿Qué faltó?</h2>
          ${dibujarDemandaNoAtendida(c)}
        </section>
        <section class="tarjeta">
          <h2>Vuelve a bodega</h2>
          ${c.vuelveABodega.length === 0 ? '<p class="texto-suave">Nada vuelve a bodega.</p>' : listaDeInsumos(c.vuelveABodega)}
        </section>
      </div>
    </div>
    <button type="button" class="boton ancho cierre-nuevo" data-accion="nuevo">Empezar nuevo evento</button>`;
}

function dibujar() {
  firmaDibujada = firmaActual();
  if (!cajaEvento.iniciado) {
    raiz.innerHTML = `
      <section class="tarjeta">
        <h2>No hay un evento en curso</h2>
        <p class="texto-suave">Primero hay que iniciarlo en Caja.</p>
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
  return `<div class="cierre-partes"><div>${dibujarResumen(resumen)}${dibujarConteo()}</div>
    <div class="cierre-lado">${dibujarCuadratura(resumen)}</div></div>`;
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
  aviso.textContent = 'Cambiaron las ventas mientras cerrabas. Los totales ya están al día: revísalos.';
  sonar('billete');
  animar(raiz.querySelector('.cierre-grande'), 'cierre-grande-cambio');
  animar(aviso, 'efecto-latido');
}

export function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}${ESTILOS_EFECTOS}</style>`;
  raiz = document.createElement('div');
  raiz.addEventListener('click', (clic) => {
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
  raiz.addEventListener('change', (cambio) => {
    const insumoId = cambio.target.dataset.destino;
    if (insumoId) anotarEnBorrador(insumoId, { destino: cambio.target.value });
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

// Estilos solo de Cierre. Lo que se repite en otras pantallas está en css/estilos.css.
const ESTILOS = `
  .cierre-grande { margin: 0 0 12px; font-size: 1.9rem; font-weight: 700; letter-spacing: -0.02em; }
  .cierre-grande small { font-size: 0.9rem; font-weight: 400; letter-spacing: 0; }
  .cierre-grande-cambio { animation: efecto-rebote 0.35s ease-out; transform-origin: left; }

  /* Con qué se pagó */
  .cierre-barra { display: flex; gap: 2px; height: 12px; border-radius: 6px; overflow: hidden; background: var(--color-gris); }
  .cierre-segmento { min-width: 4px; }
  .tarjeta :is(.cierre-leyenda, .cierre-barras, .cierre-lista) { margin: 8px 0 0; padding: 0; list-style: none; }
  .cierre-leyenda li { display: flex; align-items: center; gap: 8px; min-height: 34px; }
  .cierre-leyenda li > span:nth-child(2) { flex: 1; min-width: 0; }
  .cierre-punto { flex: none; width: 10px; height: 10px; border-radius: 3px; }
  .cierre-leyenda strong { font-variant-numeric: tabular-nums; }
  .cierre-notas { display: grid; gap: 8px; }
  .cierre-notas:not(:empty) { margin-top: 12px; }
  .cierre-notas .mensaje { margin: 0; font-weight: 500; }

  /* Conteo de lo que sobró */
  .cierre-conteo { display: grid; grid-template-columns: minmax(0, 1fr) 128px; gap: 6px 10px; align-items: center; padding: 12px 0; }
  .cierre-conteo + .cierre-conteo { border-top: 1px solid var(--color-borde); }
  .cierre-conteo-nombre strong { display: block; font-weight: 600; overflow-wrap: anywhere; }
  .cierre-conteo-campo { position: relative; }
  .cierre-conteo :is(input, select) {
    width: 100%; min-height: 48px; padding: 8px 12px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    background: var(--color-tarjeta); color: inherit; font: inherit; font-size: 1rem;
  }
  .cierre-conteo input { padding-right: 46px; font-weight: 650; }
  .cierre-conteo-campo span { position: absolute; right: 12px; top: 50%; translate: 0 -50%; color: var(--color-texto-suave); font-size: 0.85rem; pointer-events: none; }
  .cierre-merma { color: var(--color-bien); font-weight: 600; }
  .cierre-merma-si { color: var(--color-mal); }
  .cierre-vuelve-solo summary { padding: 12px 0; color: var(--color-principal); font-weight: 600; cursor: pointer; }

  /* Efectivo */
  .cierre-cuenta { margin: 0 0 14px; }
  .cierre-cuenta div { display: flex; justify-content: space-between; gap: 10px; padding: 4px 0; }
  .cierre-cuenta dt { color: var(--color-texto-suave); }
  .cierre-cuenta dd { margin: 0; font-weight: 600; }
  .cierre-cuenta .cierre-cuenta-total { margin-top: 4px; padding-top: 10px; border-top: 1px solid var(--color-borde); }
  .cierre-cuenta-total :is(dt, dd) { color: var(--color-texto); font-size: 1.1rem; font-weight: 700; }
  .cierre-diferencia { font-weight: 650; text-align: center; }

  /* Evento cerrado */
  .cierre-heroe { text-align: center; }
  .cierre-heroe strong { display: block; font-size: 2.6rem; line-height: 1.2; letter-spacing: -0.03em; }
  .cierre-heroe .texto-suave { margin: 0; }
  .cierre-cuadros { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--color-borde); }
  .cierre-cuadros small { display: block; color: var(--color-texto-suave); font-size: 0.8rem; }
  .cierre-cuadros strong { font-size: 1.05rem; letter-spacing: -0.02em; }
  .cierre-barras li { padding: 6px 0; }
  .cierre-barras-texto { display: flex; justify-content: space-between; gap: 10px; }
  .cierre-barras-fondo { height: 8px; margin-top: 4px; border-radius: 4px; background: var(--color-gris); }
  .cierre-barras-fondo span { display: block; height: 100%; border-radius: 4px; background: var(--color-mal); }
  .cierre-nuevo { max-width: 420px; margin: 0 auto; }

  /* Computador y tablet: dos columnas */
  @media (min-width: 900px) {
    .cierre-partes { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 0 20px; align-items: start; }
    .cierre-lado { position: sticky; top: 0; }
    .cierre-detalle { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 20px; align-items: start; }
  }
`;
