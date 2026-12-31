// Pestaña Reportes: qué se aprendió de los eventos cerrados.
// Responsable: Vicente (Persona 2).
//
// Muestra, por tipo de evento: promedios de venta, ganancia y merma; los productos que más dejan; los que
// se agotan; los insumos de los que conviene llevar un poco más; y el historial. Al tocar un evento del
// historial se abre su detalle: productos (llevó, vendió, sobró), compras y mermas.
// Los cálculos están en js/logica/reportes.js.
//
// Los resultados usan los eventos cerrados en Caja (Matias) y los 15 simulados de
// datos-simulados/eventos-pasados.js, marcados como "Ejemplo" (ver js/logica/historial.js).
// El historial muestra además los eventos que ya pasaron y nunca se cerraron: no cuentan en los
// promedios, porque no se sabe cuánto vendieron.

import {
  eventosDelTipo, resumenDeEventos, productosQueSeAgotan, sugerirFactores, detalleDeProductos, totalDeCompras,
  gananciaPorProducto,
} from '../logica/reportes.js';
import { registroDesdeEvento, historialParaAprender, contarOrigen } from '../logica/historial.js';
import { leerEventos, leerMenu, leerNegocio } from '../datos.js';
import { duracionEnHoras, fechaComoTexto, nombresDeTipos, separarPorFecha, textoHorario } from '../logica/eventos.js';
import * as catalogo from '../../datos-simulados/catalogo.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { formatoPesos, formatoCantidad, formatoPorcentaje, escaparHtml, partesDeFecha } from './calendario-ayudantes.js';
import { icono } from '../iconos.js';

const MAXIMO_GANANCIA = 5;  // cuántos productos mostrar en "Lo que más te deja" antes de "Ver los demás"
const MAXIMO_AGOTADOS = 5;  // cuántos productos mostrar en "Se agotan seguido"
const MAXIMO_MERMAS = 5;    // cuántos insumos mostrar en las mermas de un evento
const MAXIMO_HISTORIAL = 8; // cuántos eventos mostrar antes de "Ver todos"

let raiz = null;
let menu = { productos: [], insumos: [] };  // del Menú y el Inventario
let negocio = { tiposEvento: [] };          // de Ajustes
let tipoElegido = '';           // "" = todos los tipos
let aprendidos = [];            // registros cerrados con ventas y los simulados: de ellos salen los promedios
let sinDatos = [];              // registros sin cierre o sin ventas: solo se ven en el historial
let abierto = null;             // id del evento cuyo detalle se está viendo
let verTodos = false;           // historial completo
let verTodosDejan = false;      // lista completa de "Lo que más te deja"
let dondeEstaba = 0;            // hasta dónde se había bajado, para volver ahí

// Un producto o insumo por su id, para mostrar su nombre. Si el dueño lo borró, se busca en el
// catálogo de los eventos simulados; si tampoco está, se muestra su id.
function buscarProducto(id) {
  const esEse = (elemento) => elemento.id === id;
  return menu.productos.find(esEse) ?? catalogo.productos.find(esEse) ?? { nombre: id };
}

function buscarInsumo(id) {
  const esEse = (elemento) => elemento.id === id;
  return menu.insumos.find(esEse) ?? catalogo.insumos.find(esEse) ?? { nombre: id };
}

// ---------- Partes de la pantalla ----------

function dibujarFiltro() {
  const eventos = [...aprendidos, ...sinDatos].map(({ evento }) => evento);
  return ['', ...nombresDeTipos(negocio, eventos)].map((tipo) => `
    <button type="button" data-accion="tipo" data-id="${escaparHtml(tipo)}" aria-pressed="${tipo === tipoElegido}">${tipo ? escaparHtml(tipo) : 'Todos'}</button>`).join('');
}

function cifra(etiqueta, valor, detalle, tono = '') {
  return `<section class="tarjeta rep-cifra"><span>${etiqueta}</span><strong class="${tono}">${valor}</strong><small>${detalle}</small></section>`;
}

function dibujarResumen(registros) {
  if (registros.length === 0) return '<section class="tarjeta"><p class="texto-suave">Todavía no hay eventos cerrados de este tipo.</p></section>';
  const r = resumenDeEventos(registros);
  return `
    <div class="rep-cifras">
      ${cifra('Venta por evento', formatoPesos(r.ventaPromedio), `${formatoPesos(r.ventaPorHora)} por hora`)}
      ${cifra('Ganancia por evento', formatoPesos(r.gananciaPromedio), `${formatoPorcentaje(r.margen)} de lo vendido`, r.gananciaPromedio < 0 ? 'mal' : 'bien')}
      ${cifra('Merma por evento', formatoPesos(r.mermaPromedio), `${formatoPorcentaje(r.mermaSobreVentas)} de lo vendido`)}
      ${cifra('Eventos', r.eventos, textoOrigen(registros))}
    </div>`;
}

// Cuántos son del dueño y cuántos de ejemplo.
function textoOrigen(registros) {
  const { reales, deEjemplo } = contarOrigen(registros);
  if (reales === 0) return 'Todos de ejemplo';
  return deEjemplo === 0 ? 'Todos tuyos' : `${reales} ${reales === 1 ? 'tuyo' : 'tuyos'}, ${deEjemplo} de ejemplo`;
}

// 12,34 → "12"; 3,46 → "3,5" (con pocas unidades importa el decimal)
function unidadesPromedio(unidades) {
  return unidades.toLocaleString('es-CL', { maximumFractionDigits: unidades < 10 ? 1 : 0 });
}

function dibujarGanancia(registros) {
  const lista = gananciaPorProducto(registros);
  if (lista.length === 0) return '<p class="texto-suave">Se verá desde el próximo evento que cierres.</p>';
  const mayor = lista[0].ganancia;
  // El nombre actual del Menú o, si el producto se borró, el que tenía al cerrar.
  const nombreDe = (p) => escaparHtml(menu.productos.find(({ id }) => id === p.productoId)?.nombre ?? p.nombre);
  const pierden = lista.filter((p) => p.ganancia < 0);
  const filas = lista.slice(0, verTodosDejan ? lista.length : MAXIMO_GANANCIA).map((p) => `
    <li class="rep-medidor" style="--parte: ${mayor > 0 ? Math.max(0, Math.round((p.ganancia / mayor) * 100)) : 0}%">
      <span>${nombreDe(p)} <small>${unidadesPromedio(p.unidades)} × ${formatoPesos(p.porUnidad)}</small></span>
      <strong class="${p.ganancia < 0 ? 'mal' : ''}">${formatoPesos(p.ganancia)}</strong>
    </li>`);
  return `
    ${pierden.length ? `<p class="mensaje mal">Se vende a menos de lo que cuesta: ${pierden.map(nombreDe).join(', ')}</p>` : ''}
    <ul class="rep-medidores">${filas.join('')}</ul>
    ${lista.length > MAXIMO_GANANCIA && !verTodosDejan ? '<button type="button" class="boton-texto" data-accion="ver-dejan">Ver todos</button>' : ''}`;
}

function dibujarAgotados(registros) {
  const lista = productosQueSeAgotan(registros).slice(0, MAXIMO_AGOTADOS);
  if (lista.length === 0) return '<p class="texto-suave">Ningún producto se agotó en estos eventos.</p>';
  return `<ul class="lista">${lista.map(({ productoId, ofrecido, agotado }) => `
    <li class="fila"><span class="fila-texto">${escaparHtml(buscarProducto(productoId).nombre)}</span>
      <span class="etiqueta ojo">${agotado} de ${ofrecido} eventos</span></li>`).join('')}</ul>`;
}

// 1.1 → "10 %"
const extraDe = (factor) => formatoPorcentaje(factor - 1);

// Insumos cuya merma se repite: conviene un factor de rendimiento. Al tocar uno se abre en Inventario.
function dibujarFactores(registros) {
  const lista = sugerirFactores(registros, menu.insumos);
  if (lista.length === 0) return '<p class="texto-suave">Ningún insumo se pierde seguido.</p>';
  return `<ul class="lista">${lista.map((factor) => {
    const listo = factor.sugerido === factor.actual;
    const cuerpo = `
      <span class="fila-texto"><strong>${escaparHtml(buscarInsumo(factor.insumoId).nombre)}</strong>
        <small>Se pierde ${formatoPorcentaje(factor.promedio)} en ${factor.conMerma} de ${factor.eventos} eventos</small></span>
      <span class="etiqueta ${listo ? 'bien' : 'ojo'}">${listo ? 'Ya llevas' : 'Lleva'} ${extraDe(factor.sugerido)} más</span>`;
    return menu.insumos.some(({ id }) => id === factor.insumoId)
      ? `<li><a class="fila" href="#inventario" data-inventario="insumo" data-id="${escaparHtml(factor.insumoId)}">${cuerpo}</a></li>`
      : `<li class="fila">${cuerpo}</li>`;
  }).join('')}</ul>`;
}

// ---------- Historial: cada evento y su detalle ----------

// "2026-10-03T21:40:00.000Z" → "18:40" (hora de Chile del celular)
function horaCorta(iso) {
  return new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function dibujarDetalleProductos(registro) {
  const filas = detalleDeProductos(registro).map((fila) => {
    const notas = [];
    if (fila.dejo !== null) notas.push(`Dejó ${formatoPesos(fila.dejo)}`);
    if (fila.llevo === 0) notas.push('No se llevó');
    if (fila.agotadoA) notas.push(`Se agotó a las ${horaCorta(fila.agotadoA)}`);
    if (fila.noAtendidos) notas.push(`${fila.noAtendidos} sin atender`);
    // El nombre de la columna va oculto: solo lo lee el lector de pantalla.
    const numero = (columna, valor) => `<span><span class="rep-oculto">${columna}: </span>${valor === null ? '—' : valor}</span>`;
    return `
      <li class="rep-tabla-fila">
        <span class="rep-tabla-nombre">${escaparHtml(buscarProducto(fila.productoId).nombre)}</span>
        ${numero('Llevó', fila.llevo)}
        ${numero('Vendió', fila.vendio)}
        ${numero('Sobró', fila.sobro)}
        ${notas.length ? `<small class="rep-tabla-notas">${notas.join(' · ')}</small>` : ''}
      </li>`;
  }).join('');
  return `
    <section class="tarjeta"><h2>Productos</h2>
    <ul class="rep-tabla">
      <li class="rep-tabla-fila rep-tabla-cabeza" aria-hidden="true"><span class="rep-tabla-nombre">Producto</span><span>Llevó</span><span>Vendió</span><span>Sobró</span></li>
      ${filas}
    </ul></section>`;
}

function filaConMonto(nombre, nota, monto) {
  return `<li class="fila"><span class="fila-texto">${escaparHtml(nombre)}<small>${nota}</small></span><span class="fila-monto">${formatoPesos(monto)}</span></li>`;
}

function dibujarDetalleCompras(evento) {
  const { compradas, total, estimado, pagado } = totalDeCompras(evento.compras);
  if (total === 0) return '<section class="tarjeta"><h2>Compras</h2><p class="texto-suave">No hay compras anotadas.</p></section>';
  const diferencia = pagado - estimado;
  const comparacion = diferencia === 0 ? '' : `, ${formatoPesos(Math.abs(diferencia))} ${diferencia > 0 ? 'más' : 'menos'} de lo estimado`;
  const filas = evento.compras.filter((compra) => compra.comprado).map((compra) => {
    const insumo = buscarInsumo(compra.insumoId);
    const forma = insumo.compra?.nombre ?? insumo.unidad ?? '';
    return filaConMonto(insumo.nombre, escaparHtml(forma === 'kg' ? `${compra.unidadesDeCompra} kg` : `${compra.unidadesDeCompra} × ${forma}`), compra.precio);
  });
  return `
    <section class="tarjeta">
      <div class="cabecera"><h2>Compras</h2><strong>${formatoPesos(pagado)}</strong></div>
      <p class="texto-suave">${compradas} de ${total} insumos${comparacion}</p>
      <ul class="lista">${filas.join('')}</ul>
    </section>`;
}

function dibujarDetalleMermas(cierre) {
  const conMerma = cierre.mermas.filter((merma) => merma.costoMerma > 0)
    .sort((a, b) => b.costoMerma - a.costoMerma).slice(0, MAXIMO_MERMAS);
  const filas = conMerma.map((merma) => {
    const partes = [];
    if (merma.operacional > 0) partes.push(`Se perdieron ${escaparHtml(formatoCantidad(merma.operacional, merma.unidad))}`);
    if (merma.botado > 0) partes.push(`Se botaron ${escaparHtml(formatoCantidad(merma.botado, merma.unidad))}`);
    return filaConMonto(merma.nombre, partes.join(' · '), merma.costoMerma);
  });
  return `
    <section class="tarjeta">
      <div class="cabecera"><h2>Mermas</h2><strong>${formatoPesos(cierre.costoMermas)}</strong></div>
      ${filas.length === 0 ? '<p class="texto-suave">Sin mermas.</p>' : `<ul class="lista">${filas.join('')}</ul>`}
    </section>`;
}

const etiquetaEjemplo = ({ ejemplo }) => (ejemplo ? ' <span class="etiqueta">Ejemplo</span>' : '');
const textoSinCierre = (evento) => (evento.estado === 'en-curso' ? 'Falta cerrarlo en Caja' : 'No se atendió en Caja');

// Una fila del historial: lo vendido y lo ganado.
function dibujarEvento(registro) {
  const { evento, cierre } = registro;
  const { dia, mes } = partesDeFecha(evento.fecha);
  return `
    <li><button type="button" class="fila rep-evento" data-accion="abrir" data-id="${escaparHtml(evento.id)}">
      <span class="fecha-dia pasada">${mes}<strong>${dia}</strong></span>
      <span class="fila-texto"><strong>${escaparHtml(evento.tipo)}${etiquetaEjemplo(registro)}</strong>
        <small>${cierre ? escaparHtml(evento.lugar) : textoSinCierre(evento)}</small></span>
      ${cierre ? `<span class="fila-monto">${formatoPesos(cierre.totalVendido)}
        <small class="${cierre.ganancia < 0 ? 'mal' : 'bien'}">${cierre.ganancia < 0 ? '' : '+'}${formatoPesos(cierre.ganancia)}</small></span>` : icono('sigue')}
    </button></li>`;
}

// El detalle de un evento del historial.
function dibujarDetalle(registro) {
  const { evento, cierre } = registro;
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const dato = (nombre, valor, tono = '') => `<div><small>${nombre}</small><strong class="${tono}">${valor}</strong></div>`;
  return `
    <button type="button" class="boton-texto" data-accion="volver">${icono('vuelve')}Reportes</button>
    <section class="tarjeta">
      <h2>${escaparHtml(evento.tipo)} en ${escaparHtml(evento.lugar)}${etiquetaEjemplo(registro)}</h2>
      <p class="texto-suave">${semana} ${dia} ${mes}, ${escaparHtml(textoHorario(evento))} · asistencia ${escaparHtml(evento.asistencia)}</p>
      ${cierre ? `<div class="rep-datos">
        ${dato('Vendiste', formatoPesos(cierre.totalVendido))}
        ${dato(cierre.ganancia < 0 ? 'Perdiste' : 'Ganaste', formatoPesos(Math.abs(cierre.ganancia)), cierre.ganancia < 0 ? 'mal' : 'bien')}
        ${dato('Por hora', formatoPesos(cierre.totalVendido / duracionEnHoras(evento)))}
      </div>` : `<p class="mensaje ojo">${textoSinCierre(evento)}: no cuenta en los promedios.</p>`}
    </section>
    <div class="rep-partes">
      <div>${dibujarDetalleProductos(registro)}</div>
      <div>${cierre ? dibujarDetalleMermas(cierre) : ''}${dibujarDetalleCompras(evento)}</div>
    </div>`;
}

const historialElegido = () => eventosDelTipo([...aprendidos, ...sinDatos], tipoElegido);

function dibujar() {
  const registro = abierto && historialElegido().find(({ evento }) => evento.id === abierto);
  if (registro) {
    raiz.innerHTML = dibujarDetalle(registro);
    return;
  }
  const registros = eventosDelTipo(aprendidos, tipoElegido);
  const historial = historialElegido();
  raiz.innerHTML = `
    <div class="chips" role="group" aria-label="Tipo de evento">${dibujarFiltro()}</div>
    ${dibujarResumen(registros)}
    <div class="rep-tres">
      <section class="tarjeta"><div class="cabecera"><h2>Lo que más te deja</h2><span class="texto-suave">Por evento</span></div>${dibujarGanancia(registros)}</section>
      <section class="tarjeta"><h2>Se agota seguido</h2>${dibujarAgotados(registros)}</section>
      <section class="tarjeta"><h2>Lleva un poco más</h2>${dibujarFactores(registros)}</section>
    </div>
    <section class="tarjeta">
      <h2>Historial</h2>
      <ul class="lista">${historial.slice(0, verTodos ? historial.length : MAXIMO_HISTORIAL).map(dibujarEvento).join('')}</ul>
      ${historial.length > MAXIMO_HISTORIAL && !verTodos ? '<button type="button" class="boton-texto" data-accion="ver-todos">Ver todos</button>' : ''}
    </section>`;
}

function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-accion]');
  if (!boton) return;
  const { accion, id } = boton.dataset;
  const pantalla = document.getElementById('contenido');
  if (accion === 'abrir') dondeEstaba = pantalla?.scrollTop ?? 0;
  if (accion === 'abrir' || accion === 'volver') abierto = accion === 'abrir' ? id : null;
  if (accion === 'ver-todos') verTodos = true;
  if (accion === 'ver-dejan') verTodosDejan = true;
  if (accion === 'tipo') {
    tipoElegido = id;
    verTodos = false;
    verTodosDejan = false;
  }
  dibujar();
  if (pantalla && accion === 'abrir') pantalla.scrollTop = 0;
  if (pantalla && accion === 'volver') pantalla.scrollTop = dondeEstaba;
  if (accion === 'tipo') raiz.querySelector('.chips [aria-pressed="true"]')?.focus({ preventScroll: true });
}

// Separa los eventos guardados en los que enseñan algo (junto a los simulados) y los que no.
function prepararHistorial(eventos) {
  aprendidos = historialParaAprender(eventos, eventosPasados);
  const queEnsenan = new Set(aprendidos.map(({ evento }) => evento.id));
  sinDatos = separarPorFecha(eventos, fechaComoTexto()).pasados
    .filter(({ id }) => !queEnsenan.has(id)).map(registroDesdeEvento);
}

export async function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'reportes';
  raiz.addEventListener('click', alHacerClic);
  abierto = null;
  verTodos = false;
  verTodosDejan = false;
  contenedor.appendChild(raiz);
  // Si no se pueden leer, el error lo muestra app.js: sin eventos parecería que nunca se cerró ninguno.
  let eventos;
  [menu, negocio, eventos] = await Promise.all([leerMenu(), leerNegocio(), leerEventos()]);
  prepararHistorial(eventos);
  dibujar();
}

// Estilos solo de Reportes. Lo que se repite en otros apartados está en css/estilos.css.
const ESTILOS = `
  .reportes .fila-texto .etiqueta, .reportes h2 .etiqueta { margin-left: 2px; padding: 1px 8px; font-size: 0.75rem; }

  .rep-cifras { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: var(--espacio); }
  .rep-cifras .tarjeta { display: grid; align-content: start; gap: 2px; margin: 0; }
  .rep-cifra span, .rep-cifra small { color: var(--color-texto-suave); font-size: 0.85rem; }
  .rep-cifra strong { font-size: 1.3rem; letter-spacing: -0.02em; }

  /* Lo que más te deja: nombre, monto y una barra */
  .tarjeta .rep-medidores { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
  .rep-medidor { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 8px; }
  .rep-medidor > span { flex: 1; min-width: 0; font-weight: 550; overflow-wrap: anywhere; }
  .rep-medidor small { color: var(--color-texto-suave); font-weight: 400; }
  .rep-medidor strong { font-variant-numeric: tabular-nums; }
  .rep-medidor::after { content: ''; width: 100%; height: 7px; border-radius: 4px; background: linear-gradient(90deg, var(--color-principal) var(--parte), var(--color-gris) var(--parte)); }

  /* Detalle de un evento */
  .rep-datos { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 10px; }
  .rep-datos small { display: block; color: var(--color-texto-suave); }
  .rep-datos strong { font-size: 1.15rem; letter-spacing: -0.02em; }
  .tarjeta .rep-tabla { margin: 0; padding: 0; list-style: none; }
  .rep-tabla-fila {
    position: relative;  /* sin esto, los textos ocultos (.rep-oculto) alargan la página entera */
    display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, 46px); gap: 0 6px; align-items: baseline;
    padding: 9px 0; border-top: 1px solid var(--color-borde);
  }
  .rep-tabla-fila > span:not(.rep-tabla-nombre) { text-align: right; font-variant-numeric: tabular-nums; }
  .rep-oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .rep-tabla-cabeza { padding-top: 0; border-top: none; color: var(--color-texto-suave); font-size: 0.75rem; }
  .rep-tabla-nombre { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  .rep-tabla-cabeza .rep-tabla-nombre { font-weight: 400; }
  .rep-tabla-notas { grid-column: 1 / -1; color: var(--color-texto-suave); font-size: 0.85rem; }

  @media (min-width: 640px) { .rep-cifras { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  @media (min-width: 1000px) {
    .rep-tres { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 var(--espacio); align-items: start; }
    .rep-partes { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 0 var(--espacio); align-items: start; }
    .rep-cifra strong { font-size: 1.55rem; }
  }
`;
