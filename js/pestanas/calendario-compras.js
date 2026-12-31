// Lista de compras de un evento. Es una tarjeta de la pantalla del evento (calendario.js).
// Responsable: Vicente (Persona 2).
//
// Al tocar un insumo se abre su fila, para anotar cuánto se pagó o deshacer la compra.
// Muestra qué comprar para el evento (sale de lo elegido en la sugerencia de carga, menos lo que
// hay en bodega). Al marcar un insumo como comprado se anota cuánto se pagó y lo comprado entra
// a la bodega con agregarStock (js/logica/stock.js, de Simon). Los cálculos están en
// js/logica/compras.js.

import { leerEvento, leerEventos, guardarEvento, leerMenu, leerBodega, agregarStock } from '../datos.js';
import {
  listaDeCompras, revisarPrecio, marcarComprado, desmarcarComprado, resumenCompras,
  revisarDeshacer, esLaMismaCompra, conFormaDeCompra,
} from '../logica/compras.js';
import { fechaComoTexto } from '../logica/eventos.js';
import { cargaConfirmada } from '../logica/inventario.js';
import { reservado, disponible, otrosEventos } from '../logica/reservas.js';
import { textoNoSeGuardo } from './aviso-error.js';
import { icono } from '../iconos.js';
import {
  formatoPesos, formatoCantidad, escaparHtml, partesDeFecha, leerNumero, limpiarEntero,
} from './calendario-ayudantes.js';

let zona = null;           // donde se dibuja esta pantalla
let evento = null;         // el evento con su lista de compras
let insumos = [];          // los de Inventario
let preciosEscritos = {};  // { número de fila: texto escrito en "Pagaste" }
let problema = null;       // { indice, texto } si un precio está mal escrito
let mensaje = null;        // { texto, tono }: tono "" (bien) o "mal"
let abierta = null;        // número de la fila abierta
let alCambiar = () => {};
let ocupado = false;       // mientras se guarda, un segundo toque no hace nada (sumaría dos veces a la bodega)

// 42000 → "42.000" (para mostrar en el campo "Pagaste")
function comoTexto(monto) {
  return monto.toLocaleString('es-CL');
}

// Si el insumo se borró de Inventario después de armar la lista, la compra igual se puede ver.
function buscarInsumo(insumoId) {
  return insumos.find((insumo) => insumo.id === insumoId)
    ?? { nombre: `${insumoId} (ya no está en Inventario)`, unidad: '', compra: { nombre: 'compra', cantidad: 1 } };
}

// ---------- Acciones ----------

// Lee el evento de nuevo antes de cambiarlo, por si se modificó en otra ventana. Devuelve false
// (y muestra la lista al día) si esa compra ya no está como se ve en la pantalla.
async function ponerAlDia(indice) {
  const vista = evento.compras[indice];
  const actual = await leerEvento(evento.id);
  if (!actual) {
    mensaje = { texto: 'Este evento ya no existe: se eliminó en otra ventana.', tono: 'mal' };
    return false;
  }
  evento = await conListaDeCompras(actual);
  if (esLaMismaCompra(vista, evento.compras[indice])) return true;
  preciosEscritos = preciosEstimados();
  mensaje = { texto: 'La lista cambió en otra ventana. Ya está al día: revisa y vuelve a intentarlo.', tono: 'mal' };
  return false;
}

// Guarda la lista de compras y mueve la bodega. Si la bodega falla, la lista vuelve a como estaba:
// así nunca queda "comprado" algo que no entró.
async function guardarConBodega(compras, insumoId, cantidad) {
  const antes = evento.compras;
  evento = await guardarEvento({ ...evento, compras });
  try {
    await agregarStock(insumoId, cantidad);
  } catch (error) {
    evento = await guardarEvento({ ...evento, compras: antes });
    throw error;
  }
}

async function comprar(indice) {
  const precio = leerNumero(preciosEscritos[indice]);
  const texto = revisarPrecio(precio);
  if (texto) {
    problema = { indice, texto };
    return;
  }
  if (!(await ponerAlDia(indice))) return;
  const compra = evento.compras[indice];
  await guardarConBodega(marcarComprado(evento.compras, indice, precio, fechaComoTexto()), compra.insumoId, compra.cantidad);
  const insumo = buscarInsumo(compra.insumoId);
  abierta = null;
  mensaje = { texto: `${insumo.nombre}: ${formatoCantidad(compra.cantidad, insumo.unidad)} entraron a la bodega.` };
}

async function deshacer(indice) {
  if (!(await ponerAlDia(indice))) return;
  const compra = evento.compras[indice];
  const insumo = buscarInsumo(compra.insumoId);
  const motivo = revisarDeshacer(compra, (await leerBodega())[compra.insumoId]);
  if (motivo) {
    mensaje = { texto: `${insumo.nombre}: ${motivo}`, tono: 'mal' };
    return;
  }
  if (!confirm(`¿Deshacer la compra de ${insumo.nombre}? Se saca de la bodega lo que se había sumado.`)) return;
  await guardarConBodega(desmarcarComprado(evento.compras, indice), compra.insumoId, -compra.cantidad);
  preciosEscritos[indice] = comoTexto(compra.precio);
  abierta = null;
  mensaje = { texto: `${insumo.nombre} vuelve a estar pendiente.` };
}

// ---------- Pantalla ----------

// "3 kg" o "4 × bolsa de 2,5 kg"
function textoCuanto(compra, insumo) {
  const { nombre } = insumo.compra;
  return escaparHtml(nombre === 'kg' ? `${compra.unidadesDeCompra} kg` : `${compra.unidadesDeCompra} × ${nombre}`);
}

// Lo que se ve al tocar una fila: anotar el precio o deshacer la compra.
function dibujarAbierta(compra, indice, insumo) {
  const cantidad = escaparHtml(formatoCantidad(compra.cantidad, insumo.unidad));
  if (compra.comprado) {
    const { dia, mes } = partesDeFecha(compra.fecha);
    return `
      <div class="compras-abierta"><small class="texto-suave">El ${dia} ${mes} entraron ${cantidad} a tu bodega.</small>
        <button type="button" class="boton boton-secundario" data-compras="deshacer" data-indice="${indice}">Deshacer</button></div>`;
  }
  const conProblema = problema?.indice === indice;
  return `
    <div class="compras-abierta">
      <label class="campo">¿Cuánto pagaste?
        <input type="text" inputmode="numeric" data-precio-compra="${indice}" value="${escaparHtml(preciosEscritos[indice])}"
          ${conProblema ? 'aria-invalid="true"' : ''}></label>
      <button type="button" class="boton" data-compras="comprar" data-indice="${indice}">Comprado</button>
      ${conProblema ? `<p class="mal" role="alert">${problema.texto}</p>` : ''}
      <small class="texto-suave">Entran ${cantidad} a tu bodega.</small>
    </div>`;
}

function dibujarFila([compra, indice]) {
  const insumo = buscarInsumo(compra.insumoId);
  return `
    <li>
      <button type="button" class="fila ${compra.comprado ? 'compras-lista' : ''}" data-compras="abrir" data-indice="${indice}" aria-expanded="${abierta === indice}">
        <i class="compras-casilla">${compra.comprado ? icono('listo') : ''}</i>
        <span class="fila-texto"><strong>${escaparHtml(insumo.nombre)}</strong><small>${textoCuanto(compra, insumo)}</small></span>
        <span class="fila-monto">${formatoPesos(compra.comprado ? compra.precio : compra.costoEstimado)}</span>
      </button>
      ${abierta === indice ? dibujarAbierta(compra, indice, insumo) : ''}
    </li>`;
}

// "Pagaste $36.000 ($1.000 más de lo estimado)"
function textoPagado({ comprados, pagado, estimadoComprado }) {
  if (comprados === 0) return '';
  const diferencia = pagado - estimadoComprado;
  const comparacion = diferencia === 0 ? '' : ` (${formatoPesos(Math.abs(diferencia))} ${diferencia > 0 ? 'más' : 'menos'} de lo estimado)`;
  return `<p class="compras-pagado">Pagaste <strong>${formatoPesos(pagado)}</strong>${comparacion}</p>`;
}

function textoResumen({ total, comprados, estimadoPendiente }) {
  if (total === 0) return '';
  if (comprados === total) return '<span class="etiqueta bien">Todo comprado</span>';
  return `<span class="texto-suave">Faltan ${total - comprados} · ${formatoPesos(estimadoPendiente)}</span>`;
}

function dibujar() {
  if (!evento.carga) {
    zona.innerHTML = '<section class="tarjeta"><h2>Compras</h2><p class="texto-suave">Guarda cuánto llevar y aquí aparece la lista.</p></section>';
    return;
  }
  const resumen = resumenCompras(evento.compras);
  // Primero lo que falta. Cada fila recuerda su lugar en la lista guardada.
  const filas = evento.compras.map((compra, indice) => [compra, indice]).sort(([a], [b]) => a.comprado - b.comprado);
  zona.innerHTML = `
    <section class="tarjeta">
      <div class="cabecera"><h2>Compras</h2>${textoResumen(resumen)}</div>
      ${mensaje ? `<p class="mensaje ${mensaje.tono ?? ''}" role="status">${escaparHtml(mensaje.texto)}</p>` : ''}
      ${resumen.total === 0 ? '<p class="texto-suave">No hay que comprar nada: alcanza con tu bodega.</p>'
        : `<ul class="lista">${filas.map(dibujarFila).join('')}</ul>`}
      ${textoPagado(resumen)}
    </section>`;
}

// ---------- Escuchar ----------

async function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-compras]');
  if (!boton || ocupado) return;
  const accion = boton.dataset.compras;
  const indice = Number(boton.dataset.indice);
  problema = null;
  mensaje = null;
  if (accion === 'abrir') {
    abierta = abierta === indice ? null : indice;
    dibujar();
    return;
  }
  ocupado = true;
  const antes = evento;
  try {
    if (accion === 'comprar') await comprar(indice);
    if (accion === 'deshacer') await deshacer(indice);
  } catch (error) {
    console.error('No se pudo guardar la compra:', error);
    mensaje = { texto: textoNoSeGuardo(error), tono: 'mal' };
  } finally {
    ocupado = false;
  }
  dibujar();
  if (mensaje?.tono === 'mal') zona.querySelector('.mensaje')?.scrollIntoView({ block: 'center' });
  if (problema) zona.querySelector(`[data-precio-compra="${problema.indice}"]`)?.focus();
  if (evento !== antes) await alCambiar(evento);
}

// Al escribir un precio solo se anota (sin redibujar, para no perder el cursor).
function alEscribir(evento) {
  const campo = evento.target;
  const indice = campo.dataset.precioCompra;
  if (indice === undefined) return;
  const limpio = limpiarEntero(campo.value);  // solo números: sin "-", letras ni ceros al inicio
  if (limpio !== campo.value) campo.value = limpio;
  preciosEscritos[indice] = campo.value;
}

// Arma la lista de compras de un evento que tiene carga pero todavía no tiene lista
// (por ejemplo, si la carga se guardó antes de que existiera esta pantalla).
async function conListaDeCompras(eventoPlanificado) {
  if (eventoPlanificado.compras) return eventoPlanificado;
  // Con el camión ya cargado no falta comprar nada (la bodega está vacía porque ya se usó).
  // De la bodega solo cuenta lo que no es para otros eventos.
  const reservas = reservado(otrosEventos(eventoPlanificado, await leerEventos()), fechaComoTexto());
  const bodega = disponible(await leerBodega(), reservas);
  const compras = cargaConfirmada(eventoPlanificado) ? [] : listaDeCompras(eventoPlanificado.carga.elegida, insumos, bodega);
  return guardarEvento({ ...eventoPlanificado, compras });
}

// "Pagaste" parte con lo estimado; el dueño lo cambia si pagó otra cosa.
function preciosEstimados() {
  return Object.fromEntries(evento.compras.map((compra, i) => [i, comoTexto(compra.costoEstimado)]));
}

// Dibuja la tarjeta dentro de "contenedor". "alCambiar(evento)" se llama al marcar o deshacer una compra.
export async function mostrarCompras(contenedor, eventoPlanificado, { alCambiar: avisar = () => {} } = {}) {
  insumos = conFormaDeCompra((await leerMenu()).insumos);
  evento = eventoPlanificado.carga ? await conListaDeCompras(eventoPlanificado) : eventoPlanificado;
  alCambiar = avisar;
  mensaje = null;
  problema = null;
  abierta = null;
  preciosEscritos = evento.compras ? preciosEstimados() : {};

  contenedor.innerHTML = '';
  zona = document.createElement('div');
  zona.className = 'compras';
  zona.addEventListener('click', alHacerClic);
  zona.addEventListener('input', alEscribir);
  contenedor.appendChild(zona);
  dibujar();
}

// Estilos de esta tarjeta (los usa calendario.js dentro de su <style>).
export const ESTILOS_COMPRAS = `
  .compras-casilla { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; box-shadow: inset 0 0 0 2px #c4c8ce; color: #fff; }
  .compras-casilla .icono { width: 17px; height: 17px; stroke-width: 3; }
  .compras-lista .compras-casilla { background: var(--color-bien); box-shadow: none; }
  .compras-lista strong { color: var(--color-texto-suave); text-decoration: line-through; }
  .compras-abierta { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; padding: 2px 0 14px 38px; }
  .compras-abierta .campo { flex: 1 1 110px; margin: 0; }
  .compras-abierta small { flex: 1 1 100%; }
  .compras-abierta .boton-secundario { min-height: 42px; }
  .tarjeta .compras-abierta p { flex: 1 1 100%; margin: 0; font-size: 0.85rem; font-weight: 600; }
  .campo input[aria-invalid="true"] { border-color: var(--color-mal); background: var(--color-mal-suave); }
  .tarjeta .compras-pagado { margin: 6px 0 0; padding-top: 10px; border-top: 1px solid var(--color-borde); }
`;
