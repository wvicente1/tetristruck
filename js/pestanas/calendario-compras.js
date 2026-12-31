// Lista de compras de un evento. Es una tarjeta de la pantalla del evento (calendario.js).
// Responsable: Vicente (Persona 2).
//
// Muestra qué comprar para el evento (sale de lo elegido en la sugerencia de carga, menos lo que
// hay en bodega). La casilla marca comprado con un toque, con el precio estimado, y "Marcar todo" marca
// lo que falta. Al tocar el nombre se abre la fila, para anotar o corregir cuánto se pagó.
// Lo comprado entra a la bodega con agregarVarios (js/logica/stock.js, de Simon). Los cálculos están
// en js/logica/compras.js.

import { leerEvento, leerEventos, guardarEvento, leerMenu, leerBodega, agregarVarios } from '../datos.js';
import {
  listaDeCompras, revisarPrecio, marcarComprados, desmarcarComprado, resumenCompras,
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
let orden = [];            // en qué orden se ven las filas. No cambia al marcar: así no se mueven bajo el dedo
let alCambiar = () => {};
let ocupado = false;       // mientras se guarda, un segundo toque no hace nada (sumaría dos veces a la bodega)

// 42000 → "42.000" (para el campo "¿Cuánto pagaste?"). Vacío si el insumo no tiene costo.
function comoTexto(monto) {
  return monto > 0 ? monto.toLocaleString('es-CL') : '';
}

// Si el insumo se borró de Inventario después de armar la lista, la compra igual se puede ver.
function buscarInsumo(insumoId) {
  return insumos.find((insumo) => insumo.id === insumoId)
    ?? { nombre: `${insumoId} (ya no está en Inventario)`, unidad: '', compra: { nombre: 'compra', cantidad: 1 } };
}

// ---------- Acciones ----------

// Lee el evento de nuevo antes de cambiarlo, por si se modificó en otra ventana. Devuelve false
// (y muestra la lista al día) si alguna de esas compras ya no está como se ve en la pantalla.
async function ponerAlDia(indices) {
  const vista = evento.compras;
  const actual = await leerEvento(evento.id);
  if (!actual) {
    mensaje = { texto: 'Este evento ya no existe: se eliminó en otra ventana.', tono: 'mal' };
    return false;
  }
  evento = await conListaDeCompras(actual);
  if (evento.compras.length === vista.length
    && indices.every((indice) => esLaMismaCompra(vista[indice], evento.compras[indice]))) return true;
  prepararLista();
  mensaje = { texto: 'La lista cambió en otra ventana. Ya está al día: revisa y vuelve a intentarlo.', tono: 'mal' };
  return false;
}

// Guarda la lista de compras y mueve la bodega (movimientos: [{ insumoId, cantidad }]). Si la bodega falla,
// la lista vuelve a como estaba: así nunca queda "comprado" algo que no entró.
async function guardarConBodega(compras, movimientos) {
  const antes = evento.compras;
  evento = await guardarEvento({ ...evento, compras });
  try {
    await agregarVarios(movimientos);
  } catch (error) {
    evento = await guardarEvento({ ...evento, compras: antes });
    throw error;
  }
}

// Revisa el precio escrito en una fila. Si falta (ej.: el insumo no tiene costo), abre la fila para escribirlo.
function precioDe(indice) {
  const precio = leerNumero(preciosEscritos[indice]);
  const texto = revisarPrecio(precio);
  if (!texto) return precio;
  problema = { indice, texto };
  abierta = indice;
  return null;
}

// Marca como compradas las filas de "precios" ({ número de fila: lo que se pagó }). Devuelve si se pudo.
async function marcarLasDe(precios) {
  const indices = Object.keys(precios).map(Number);
  if (!(await ponerAlDia(indices))) return false;
  const movimientos = indices.map((indice) => {
    const { insumoId, cantidad } = evento.compras[indice];
    return { insumoId, cantidad };
  });
  await guardarConBodega(marcarComprados(evento.compras, precios, fechaComoTexto()), movimientos);
  abierta = null;
  return true;
}

async function comprar(indice) {
  const precio = precioDe(indice);
  if (precio === null || !(await marcarLasDe({ [indice]: precio }))) return;
  const compra = evento.compras[indice];
  const insumo = buscarInsumo(compra.insumoId);
  mensaje = { texto: `${insumo.nombre}: ${formatoCantidad(compra.cantidad, insumo.unidad)} entraron a la bodega.` };
}

// Marca todo lo que falta, con el precio estimado o el que se haya escrito.
async function comprarTodo() {
  const pendientes = orden.filter((indice) => !evento.compras[indice].comprado);
  const conPrecio = pendientes.filter((indice) => !revisarPrecio(leerNumero(preciosEscritos[indice])));
  const sinPrecio = pendientes.filter((indice) => !conPrecio.includes(indice));
  if (conPrecio.length > 0) {
    const precios = Object.fromEntries(conPrecio.map((indice) => [indice, leerNumero(preciosEscritos[indice])]));
    const total = formatoPesos(Object.values(precios).reduce((suma, precio) => suma + precio, 0));
    const cuantos = conPrecio.length === 1 ? '1 producto' : `${conPrecio.length} productos`;
    if (!confirm(`¿Marcar ${cuantos} como comprados por ${total}? Entran a tu bodega. Si pagaste otra cosa, después corriges cada precio.`)) return;
    if (!(await marcarLasDe(precios))) return;
    mensaje = { texto: `${cuantos} por ${total}: ${conPrecio.length === 1 ? 'entró' : 'entraron'} a la bodega.` };
  }
  if (sinPrecio.length > 0) precioDe(sinPrecio[0]);
}

// Cambia lo que se pagó por algo ya comprado. La bodega no se mueve.
async function corregirPrecio(indice) {
  const precio = precioDe(indice);
  if (precio === null || !(await ponerAlDia([indice]))) return;
  const { fecha, insumoId } = evento.compras[indice];
  evento = await guardarEvento({ ...evento, compras: marcarComprados(evento.compras, { [indice]: precio }, fecha) });
  abierta = null;
  mensaje = { texto: `${buscarInsumo(insumoId).nombre}: pagaste ${formatoPesos(precio)}.` };
}

async function deshacer(indice) {
  if (!(await ponerAlDia([indice]))) return;
  const compra = evento.compras[indice];
  const insumo = buscarInsumo(compra.insumoId);
  const motivo = revisarDeshacer(compra, (await leerBodega())[compra.insumoId]);
  if (motivo) {
    mensaje = { texto: `${insumo.nombre}: ${motivo}`, tono: 'mal' };
    return;
  }
  if (!confirm(`¿Deshacer la compra de ${insumo.nombre}? Se saca de la bodega lo que se había sumado.`)) return;
  await guardarConBodega(desmarcarComprado(evento.compras, indice), [{ insumoId: compra.insumoId, cantidad: -compra.cantidad }]);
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

// Lo que se ve al tocar el nombre: anotar o corregir el precio, y deshacer la compra.
function dibujarAbierta(compra, indice, insumo) {
  const cantidad = escaparHtml(formatoCantidad(compra.cantidad, insumo.unidad));
  let botones = `<button type="button" class="boton" data-compras="comprar" data-indice="${indice}">Comprado</button>`;
  let nota = `<small class="texto-suave">Entran ${cantidad} a tu bodega.</small>`;
  if (compra.comprado) {
    const { dia, mes } = partesDeFecha(compra.fecha);
    botones = `<button type="button" class="boton" data-compras="corregir" data-indice="${indice}">Guardar</button>`;
    nota = `<small class="texto-suave">El ${dia} ${mes} entraron ${cantidad} a tu bodega.</small>
      <button type="button" class="boton-texto" data-compras="deshacer" data-indice="${indice}">Deshacer</button>`;
  }
  const conProblema = problema?.indice === indice;
  return `
    <div class="compras-abierta">
      <label class="campo">¿Cuánto pagaste?
        <input type="text" inputmode="numeric" data-precio-compra="${indice}" value="${escaparHtml(preciosEscritos[indice])}"
          ${conProblema ? 'aria-invalid="true"' : ''}></label>
      ${botones}
      ${conProblema ? `<p class="mal" role="alert">${problema.texto}</p>` : ''}
      ${nota}
    </div>`;
}

function dibujarFila(indice) {
  const compra = evento.compras[indice];
  const insumo = buscarInsumo(compra.insumoId);
  const nombre = escaparHtml(insumo.nombre);
  const monto = compra.precio ?? compra.costoEstimado;
  return `
    <li>
      <div class="compras-fila ${compra.comprado ? 'compras-lista' : ''}">
        <button type="button" class="compras-marcar" data-compras="${compra.comprado ? 'deshacer' : 'comprar'}" data-indice="${indice}"
          role="checkbox" aria-checked="${compra.comprado}" aria-label="${nombre}: comprado"><i class="compras-casilla">${compra.comprado ? icono('listo') : ''}</i></button>
        <button type="button" class="fila" data-compras="abrir" data-indice="${indice}" aria-expanded="${abierta === indice}">
          <span class="fila-texto"><strong>${nombre}</strong><small>${textoCuanto(compra, insumo)}</small></span>
          <span class="fila-monto">${monto > 0 ? formatoPesos(monto) : '<small>Sin precio</small>'}</span>${icono('editar')}
        </button>
      </div>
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

function arribaDeLaLista({ total, comprados }) {
  if (total === 0) return '';
  if (comprados === total) return '<span class="etiqueta bien">Todo comprado</span>';
  return '<button type="button" class="boton-texto" data-compras="todo">Marcar todo</button>';
}

function dibujar() {
  if (!evento.carga) {
    zona.innerHTML = '<section class="tarjeta"><h2>Compras</h2><p class="texto-suave">Guarda cuánto llevar y aquí aparece la lista.</p></section>';
    return;
  }
  const resumen = resumenCompras(evento.compras);
  const faltan = resumen.total - resumen.comprados;
  zona.innerHTML = `
    <section class="tarjeta">
      <div class="cabecera"><h2>Compras</h2>${arribaDeLaLista(resumen)}</div>
      ${faltan > 0 ? `<p class="texto-suave">Falta${faltan === 1 ? '' : 'n'} ${faltan}${resumen.estimadoPendiente > 0 ? ` · ${formatoPesos(resumen.estimadoPendiente)} estimado` : ''}</p>` : ''}
      ${mensaje ? `<p class="mensaje ${mensaje.tono ?? ''}" role="status">${escaparHtml(mensaje.texto)}</p>` : ''}
      ${resumen.total === 0 ? '<p class="texto-suave">No hay que comprar nada: alcanza con tu bodega.</p>'
        : `<ul class="lista">${orden.map(dibujarFila).join('')}</ul>`}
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
    if (accion === 'todo') await comprarTodo();
    if (accion === 'corregir') await corregirPrecio(indice);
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

// Al abrir la lista: primero lo que falta, y "¿Cuánto pagaste?" parte con lo pagado o lo estimado.
function prepararLista() {
  const compras = evento.compras ?? [];
  preciosEscritos = Object.fromEntries(compras.map((compra, i) => [i, comoTexto(compra.precio ?? compra.costoEstimado)]));
  orden = compras.map((compra, i) => i).sort((a, b) => compras[a].comprado - compras[b].comprado);
}

// Dibuja la tarjeta dentro de "contenedor". "alCambiar(evento)" se llama al marcar o deshacer una compra.
export async function mostrarCompras(contenedor, eventoPlanificado, { alCambiar: avisar = () => {} } = {}) {
  insumos = conFormaDeCompra((await leerMenu()).insumos);
  evento = eventoPlanificado.carga ? await conListaDeCompras(eventoPlanificado) : eventoPlanificado;
  alCambiar = avisar;
  mensaje = null;
  problema = null;
  abierta = null;
  prepararLista();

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
  .compras-fila { display: flex; align-items: center; }
  .compras-marcar { flex: none; display: grid; place-items: center; width: 46px; min-height: 60px; margin-left: -10px; padding: 0; border: none; background: none; cursor: pointer; }
  .compras-fila .fila { min-width: 0; gap: 10px; }
  .compras-fila .fila > .icono { flex: none; width: 16px; height: 16px; }
  .compras-abierta { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; padding: 2px 0 14px 36px; }
  .compras-abierta .campo { flex: 1 1 110px; margin: 0; }
  .compras-abierta small { flex: 1 1 150px; align-self: center; }
  .tarjeta .compras-abierta p { flex: 1 1 100%; margin: 0; font-size: 0.85rem; font-weight: 600; }
  .campo input[aria-invalid="true"] { border-color: var(--color-mal); background: var(--color-mal-suave); }
  .tarjeta .compras-pagado { margin: 6px 0 0; padding-top: 10px; border-top: 1px solid var(--color-borde); }
`;
