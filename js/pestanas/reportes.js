// Pestaña Reportes: qué se aprendió de los eventos cerrados.
// Responsable: Vicente (Persona 2).
//
// Muestra, por tipo de evento: promedios de venta, ganancia y merma; los productos que más dejan; los que se agotan;
// la sugerencia del factor de rendimiento de cada insumo; y el historial de eventos. Al tocar un
// evento del historial se ve su detalle: productos (llevó, vendió, sobró), compras y mermas.
// Los cálculos están en js/logica/reportes.js.
//
// Los resultados usan los eventos cerrados en Caja (Matias) y los 15 simulados de
// datos-simulados/eventos-pasados.js, marcados como "Ejemplo" (ver js/logica/historial.js).
// El historial muestra además los eventos que ya pasaron y nunca se cerraron: no cuentan en los
// promedios, porque no se sabe cuánto vendieron.

import {
  eventosDelTipo, resumenDeEventos, productosQueSeAgotan, sugerirFactores, detalleDeProductos, totalDeCompras,
  productosAgotados, gananciaPorProducto,
  UMBRAL_MERMA, MINIMO_EVENTOS_FACTOR,
} from '../logica/reportes.js';
import { registroDesdeEvento, historialParaAprender, contarOrigen } from '../logica/historial.js';
import { leerEventos, leerMenu, leerNegocio } from '../datos.js';
import { duracionEnHoras, fechaComoTexto, nombresDeTipos, separarPorFecha, textoHorario } from '../logica/eventos.js';
import * as catalogo from '../../datos-simulados/catalogo.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { formatoPesos, formatoCantidad, formatoPorcentaje, escaparHtml, partesDeFecha } from './calendario-ayudantes.js';

const MAXIMO_GANANCIA = 5;  // cuántos productos mostrar en "Lo que más te deja" antes de "Ver los demás"
const MAXIMO_AGOTADOS = 8;  // cuántos productos mostrar en "Se agotan seguido"
const MAXIMO_MERMAS = 5;    // cuántos insumos mostrar en las mermas de un evento

let raiz = null;
let menu = { productos: [], insumos: [] };  // del Menú y el Inventario
let negocio = { tiposEvento: [] };          // de Ajustes
let tipoElegido = '';           // "" = todos los tipos
let aprendidos = [];            // registros cerrados con ventas y los simulados: de ellos salen los promedios
let sinDatos = [];              // registros sin cierre o sin ventas: solo se ven en el historial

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

// -12000 → "−$12.000"
function pesosConSigno(monto) {
  return monto < 0 ? `−${formatoPesos(-monto)}` : formatoPesos(monto);
}

// 1.1 → "×1,10"
function textoFactor(factor) {
  return `×${factor.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ---------- Partes de la pantalla ----------

function dibujarFiltro() {
  const eventos = [...aprendidos, ...sinDatos].map(({ evento }) => evento);
  const tipos = ['', ...nombresDeTipos(negocio, eventos)];
  return tipos.map((tipo) => `
    <label class="rep-opcion">
      <input type="radio" name="rep-tipo" value="${escaparHtml(tipo)}" ${tipo === tipoElegido ? 'checked' : ''}>
      <span>${tipo ? escaparHtml(tipo) : 'Todos'}</span>
    </label>`).join('');
}

function cifra(etiqueta, valor, detalle) {
  return `
    <div class="rep-cifra">
      <small>${etiqueta}</small>
      <strong>${valor}</strong>
      ${detalle ? `<span>${detalle}</span>` : ''}
    </div>`;
}

function dibujarResumen(registros) {
  const r = resumenDeEventos(registros);
  return `
    <div class="rep-cifras">
      ${cifra('Eventos', r.eventos, '')}
      ${cifra('Venta promedio', formatoPesos(r.ventaPromedio), `${formatoPesos(r.ventaPorHora)} por hora`)}
      ${cifra('Ganancia promedio', pesosConSigno(r.gananciaPromedio), `${formatoPorcentaje(r.margen)} de lo vendido`)}
      ${cifra('Merma promedio', formatoPesos(r.mermaPromedio), `${formatoPorcentaje(r.mermaSobreVentas)} de lo vendido`)}
    </div>
    <p class="texto-suave rep-nota">Ganancia = ventas − costo de los insumos vendidos − mermas.
      No descuenta permisos, gas ni sueldos.</p>`;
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
  const filas = lista.map((p) => {
    const ancho = mayor > 0 ? Math.max(0, Math.round((p.ganancia / mayor) * 100)) : 0;
    return `
      <li class="rep-medidor">
        <span class="rep-medidor-nombre">${nombreDe(p)}
          <small>${unidadesPromedio(p.unidades)} por evento · ${pesosConSigno(Math.round(p.porUnidad))} c/u</small></span>
        <span class="rep-medidor-cifra ${p.ganancia < 0 ? 'rep-pierde' : ''}">${pesosConSigno(Math.round(p.ganancia))}</span>
        <span class="rep-barra" aria-hidden="true"><span style="width: ${ancho}%"></span></span>
      </li>`;
  });
  const pierden = lista.filter((p) => p.ganancia < 0);
  const resto = filas.slice(MAXIMO_GANANCIA);
  return `
    <p class="texto-suave">Ganancia promedio por evento, sin contar mermas.</p>
    ${pierden.length ? `<p class="rep-pierde">⚠️ Se vende a menos de lo que cuesta: ${pierden.map(nombreDe).join(', ')}.</p>` : ''}
    <ul class="rep-lista">${filas.slice(0, MAXIMO_GANANCIA).join('')}</ul>
    ${resto.length ? `<details class="rep-subdetalle"><summary>Ver los demás (${resto.length})</summary><ul class="rep-lista">${resto.join('')}</ul></details>` : ''}`;
}

function dibujarAgotados(registros) {
  const lista = productosQueSeAgotan(registros).slice(0, MAXIMO_AGOTADOS);
  if (lista.length === 0) return '<p class="texto-suave">Ningún producto se agotó en estos eventos.</p>';
  const filas = lista.map(({ productoId, ofrecido, agotado }) => {
    const nombre = escaparHtml(buscarProducto(productoId).nombre);
    const porcentaje = Math.round((agotado / ofrecido) * 100);
    return `
      <li class="rep-medidor">
        <span class="rep-medidor-nombre">${nombre}</span>
        <span class="rep-medidor-cifra">${agotado} de ${ofrecido}</span>
        <span class="rep-barra" role="img" aria-label="${nombre}: se agotó en ${agotado} de ${ofrecido} eventos">
          <span style="width: ${porcentaje}%"></span>
        </span>
      </li>`;
  }).join('');
  return `
    <p class="texto-suave">En cuántos de los eventos donde se ofreció se agotó antes de terminar.
      La sugerencia de carga ya lo corrige: cuenta lo que faltó vender.</p>
    <ul class="rep-lista">${filas}</ul>`;
}

function textoEstadoFactor({ sugerido, actual }) {
  if (sugerido === actual) return '<span class="rep-factor-ok">✓ Ya lo usas</span>';
  return `<span class="rep-factor-cambio">Hoy usas ${textoFactor(actual)}</span>`;
}

function dibujarFactores(registros) {
  const lista = sugerirFactores(registros, menu.insumos);
  const filas = lista.map((factor) => `
    <li class="rep-factor">
      <div class="rep-factor-nombre">
        <strong>${escaparHtml(buscarInsumo(factor.insumoId).nombre)}</strong>
        <span class="texto-suave">Se gastó ${formatoPorcentaje(factor.promedio)} más que la receta, en promedio.
          Pasó en ${factor.conMerma} de ${factor.eventos} eventos.</span>
      </div>
      <div class="rep-factor-valor">
        <small>Sugerido</small>
        <strong>${textoFactor(factor.sugerido)}</strong>
        ${textoEstadoFactor(factor)}
      </div>
    </li>`).join('');
  const vacio = '<p class="texto-suave">Ningún insumo tiene una merma que se repita en estos eventos.</p>';
  return `
    <p class="texto-suave">Insumos que se pierden más de lo que dice la receta, evento tras evento.
      El factor hace que la sugerencia de carga lleve un poco más de ellos.</p>
    ${lista.length ? `<ul class="rep-lista">${filas}</ul>` : vacio}
    <details class="rep-como">
      <summary>¿Cómo se calcula?</summary>
      <ul>
        <li>Al cerrar cada evento: merma = lo que subió al camión − lo que piden las recetas de lo vendido − lo que sobró. Los incidentes no cuentan.</li>
        <li>Se sugiere un factor si en al menos ${MINIMO_EVENTOS_FACTOR} eventos la merma se repite: en 2 de cada 3, se gastó ${formatoPorcentaje(UMBRAL_MERMA)} o más que la receta.</li>
        <li>Factor = 1 + la merma promedio, redondeada de a 5 %. Ej.: 9 % → ×1,10 (lleva 10 % más).</li>
        <li>El factor se guarda en cada insumo, en Inventario → Insumos.</li>
      </ul>
    </details>`;
}

// ---------- Historial: cada evento y su detalle ----------

// "2026-10-03T21:40:00.000Z" → "18:40" (hora de Chile del celular)
function horaCorta(iso) {
  return new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function dibujarDetalleProductos(registro) {
  const filas = detalleDeProductos(registro).map((fila) => {
    const notas = [];
    if (fila.dejo !== null) notas.push(`Dejó ${pesosConSigno(fila.dejo)}`);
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
    <h4>Productos</h4>
    <ul class="rep-tabla">
      <li class="rep-tabla-fila rep-tabla-cabeza" aria-hidden="true"><span class="rep-tabla-nombre">Producto</span><span>Llevó</span><span>Vendió</span><span>Sobró</span></li>
      ${filas}
    </ul>`;
}

function dibujarDetalleCompras(evento) {
  const { compradas, total, estimado, pagado } = totalDeCompras(evento.compras);
  if (total === 0) return '<h4>Compras</h4><p class="texto-suave">No hay compras anotadas.</p>';
  const diferencia = pagado - estimado;
  const comparacion = diferencia === 0 ? '' : ` (${formatoPesos(Math.abs(diferencia))} ${diferencia > 0 ? 'más' : 'menos'} de lo estimado)`;
  const filas = evento.compras.filter((compra) => compra.comprado).map((compra) => {
    const insumo = buscarInsumo(compra.insumoId);
    return `
      <li class="rep-compra">
        <span>${escaparHtml(insumo.nombre)}
          <small>${compra.unidadesDeCompra} × ${escaparHtml(insumo.compra?.nombre ?? insumo.unidad ?? '')}</small></span>
        <span>${formatoPesos(compra.precio)}</span>
      </li>`;
  }).join('');
  return `
    <h4>Compras</h4>
    <p>Pagaste <strong>${formatoPesos(pagado)}</strong> por ${compradas} de ${total} insumos${comparacion}.</p>
    ${compradas ? `<details class="rep-subdetalle"><summary>Ver lo comprado</summary><ul class="rep-compras">${filas}</ul></details>` : ''}`;
}

function dibujarDetalleMermas(cierre) {
  const conMerma = cierre.mermas.filter((merma) => merma.costoMerma > 0)
    .sort((a, b) => b.costoMerma - a.costoMerma).slice(0, MAXIMO_MERMAS);
  if (conMerma.length === 0) return '<h4>Mermas</h4><p class="texto-suave">Sin mermas.</p>';
  const filas = conMerma.map((merma) => {
    const partes = [];
    if (merma.operacional > 0) partes.push(`se perdieron ${escaparHtml(formatoCantidad(merma.operacional, merma.unidad))}`);
    if (merma.botado > 0) partes.push(`se botaron ${escaparHtml(formatoCantidad(merma.botado, merma.unidad))}`);
    return `
      <li class="rep-compra">
        <span>${escaparHtml(merma.nombre)}<small>${partes.join(' y ')}</small></span>
        <span>${formatoPesos(merma.costoMerma)}</span>
      </li>`;
  }).join('');
  return `<h4>Mermas</h4><ul class="rep-compras">${filas}</ul>`;
}

function dibujarEvento(registro) {
  const { evento, cierre } = registro;
  const { dia, mes } = partesDeFecha(evento.fecha);
  const sinCierre = evento.estado === 'en-curso'
    ? 'Sin cerrar: ciérralo en Caja para que cuente aquí.'
    : 'No se atendió en Caja: no hay ventas anotadas.';
  let resumen = `<small class="texto-suave">${sinCierre}</small>`;
  if (cierre) {
    const agotados = productosAgotados(registro).length;
    const porHora = cierre.totalVendido / duracionEnHoras(evento);
    resumen = `
      <small class="texto-suave">Asistencia ${escaparHtml(evento.asistencia)} · ${formatoPesos(porHora)} por hora
        · ${agotados === 0 ? 'nada agotado' : `${agotados} ${agotados === 1 ? 'agotado' : 'agotados'}`}</small>
      <small class="texto-suave">Ganancia ${pesosConSigno(cierre.ganancia)} · merma ${formatoPesos(cierre.costoMermas)}</small>`;
  }
  return `
    <li>
      <details class="rep-evento-detalle">
        <summary class="rep-evento">
          <span class="rep-evento-fecha">${dia} ${mes}</span>
          <span class="rep-evento-info">
            <strong>${escaparHtml(evento.tipo)}</strong> · ${escaparHtml(evento.lugar)}
            ${registro.ejemplo ? '<span class="rep-ejemplo">Ejemplo</span>' : ''}
            ${resumen}
          </span>
          <span class="rep-evento-total">${cierre ? formatoPesos(cierre.totalVendido) : '—'}</span>
        </summary>
        <div class="rep-detalle">
          <p class="texto-suave">${escaparHtml(textoHorario(evento))} · asistencia ${escaparHtml(evento.asistencia)}</p>
          ${dibujarDetalleProductos(registro)}
          ${dibujarDetalleCompras(evento)}
          ${cierre ? dibujarDetalleMermas(cierre) : ''}
        </div>
      </details>
    </li>`;
}

// "Cuenta 2 eventos tuyos y 15 de ejemplo."
function textoOrigen() {
  const { reales, deEjemplo } = contarOrigen(aprendidos);
  const ejemplo = `<strong>${deEjemplo} de ejemplo</strong> (inventados, de octubre a diciembre de 2026)`;
  if (reales === 0) return `Todavía no cierras eventos en Caja: por ahora se usan ${ejemplo}.`;
  return `Cuenta <strong>${reales} ${reales === 1 ? 'evento tuyo' : 'eventos tuyos'}</strong> y ${ejemplo}.`;
}

function dibujar() {
  const registros = eventosDelTipo(aprendidos, tipoElegido);
  const historial = eventosDelTipo([...aprendidos, ...sinDatos], tipoElegido);
  const titulo = tipoElegido ? escaparHtml(tipoElegido) : 'todos los eventos';
  raiz.innerHTML = `
    <section class="tarjeta">
      <h2>Aprender de tus eventos</h2>
      <p class="texto-suave">Lo que se aprende de los eventos cerrados. ${textoOrigen()}</p>
      <fieldset class="rep-filtro">
        <legend>Tipo de evento</legend>
        ${dibujarFiltro()}
      </fieldset>
    </section>
    <section class="tarjeta">
      <h2>Resultados · ${titulo}</h2>
      ${dibujarResumen(registros)}
    </section>
    <section class="tarjeta">
      <h2>Lo que más te deja</h2>
      ${dibujarGanancia(registros)}
    </section>
    <section class="tarjeta">
      <h2>Se agotan seguido</h2>
      ${dibujarAgotados(registros)}
    </section>
    <section class="tarjeta">
      <h2>Factor de rendimiento</h2>
      ${dibujarFactores(registros)}
    </section>
    <section class="tarjeta">
      <h2>Historial</h2>
      <p class="texto-suave">Toca un evento para ver qué se llevó, qué se vendió, qué se compró y las mermas.</p>
      <ul class="rep-lista">${historial.map(dibujarEvento).join('')}</ul>
    </section>`;
}

// Al cambiar el tipo de evento se redibuja todo con ese filtro.
function alCambiar(evento) {
  if (evento.target.name !== 'rep-tipo') return;
  tipoElegido = evento.target.value;
  dibujar();
  raiz.querySelector(`input[name="rep-tipo"][value="${CSS.escape(tipoElegido)}"]`)?.focus();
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
  raiz.addEventListener('change', alCambiar);
  contenedor.appendChild(raiz);
  // Si no se pueden leer, el error lo muestra app.js: sin eventos parecería que nunca se cerró ninguno.
  let eventos;
  [menu, negocio, eventos] = await Promise.all([leerMenu(), leerNegocio(), leerEventos()]);
  prepararHistorial(eventos);
  dibujar();
}

// Estilos solo de Reportes (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  .tarjeta .rep-lista { list-style: none; margin: 0; padding: 0; }
  .rep-nota { margin: 10px 0 0; font-size: 0.85rem; }

  /* Filtro por tipo: una fila de botones */
  .rep-filtro { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 0; padding: 0; border: none; }
  .rep-filtro legend { margin-bottom: 6px; padding: 0; font-weight: 600; }
  .rep-opcion { position: relative; }
  .rep-opcion input { position: absolute; opacity: 0; }
  .rep-opcion span {
    display: grid; place-items: center; min-height: 40px; padding: 0 14px; border-radius: 20px;
    border: 1px solid var(--color-borde); background: #fff; font-weight: 600; cursor: pointer;
  }
  .rep-opcion input:checked + span { background: var(--color-principal); border-color: var(--color-principal); color: #fff; }
  .rep-opcion input:focus-visible + span { outline: 2px solid var(--color-principal); outline-offset: 2px; }

  /* Cifras: 2 por fila */
  .rep-cifras { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .rep-cifra {
    display: grid; gap: 2px; align-content: start; min-width: 0; padding: 10px 12px;
    border-radius: var(--radio); background: var(--color-fondo); overflow-wrap: anywhere;
  }
  .rep-cifra small { color: var(--color-texto-suave); font-size: 0.8rem; }
  .rep-cifra strong { font-size: 1.25rem; line-height: 1.2; }
  .rep-cifra span { color: var(--color-texto-suave); font-size: 0.8rem; }

  /* Productos que se agotan: nombre, cifra y barra delgada */
  .rep-medidor {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 8px; align-items: baseline;
    padding: 8px 0; border-top: 1px solid var(--color-borde);
  }
  .rep-medidor-nombre { min-width: 0; overflow-wrap: anywhere; }
  .rep-medidor-nombre small { display: block; color: var(--color-texto-suave); font-size: 0.8rem; }
  .rep-medidor-cifra { font-weight: 700; font-variant-numeric: tabular-nums; }
  .rep-pierde { color: #b3261e; font-weight: 600; }
  .rep-barra { grid-column: 1 / -1; height: 8px; border-radius: 4px; background: var(--color-principal-suave); overflow: hidden; }
  .rep-barra span { display: block; height: 100%; border-radius: 4px; background: var(--color-principal); }

  /* Factor de rendimiento */
  .rep-factor {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center;
    padding: 10px 0; border-top: 1px solid var(--color-borde);
  }
  .rep-factor-nombre { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
  .rep-factor-nombre span { font-size: 0.85rem; }
  .rep-factor-valor { display: grid; justify-items: end; text-align: right; line-height: 1.25; }
  .rep-factor-valor small { color: var(--color-texto-suave); font-size: 0.75rem; }
  .rep-factor-valor strong { font-size: 1.25rem; }
  .rep-factor-ok { color: #1e5631; font-size: 0.8rem; font-weight: 600; }
  .rep-factor-cambio { color: var(--color-principal-oscuro); font-size: 0.8rem; font-weight: 600; }
  .rep-como { margin-top: 10px; font-size: 0.9rem; }
  .rep-como summary { color: var(--color-principal-oscuro); font-weight: 600; cursor: pointer; min-height: 32px; }
  .rep-como ul { margin: 6px 0 0; padding-left: 1.2rem; }
  .rep-como li { margin-bottom: 4px; }

  /* Historial */
  .rep-evento-detalle { border-top: 1px solid var(--color-borde); }
  .rep-evento {
    display: grid; grid-template-columns: 50px minmax(0, 1fr) auto; gap: 8px; align-items: baseline;
    padding: 8px 0; font-size: 0.9rem; cursor: pointer; list-style: none;
  }
  .rep-evento::-webkit-details-marker { display: none; }
  .rep-evento-detalle[open] > .rep-evento { color: var(--color-principal-oscuro); }
  .rep-evento-total::after { content: ' ▸'; color: var(--color-texto-suave); }
  .rep-evento-detalle[open] .rep-evento-total::after { content: ' ▾'; }
  .rep-detalle { margin: 0 0 12px; padding: 4px 12px 10px; border-radius: var(--radio); background: var(--color-fondo); font-size: 0.9rem; }
  .rep-detalle h4 { margin: 12px 0 4px; font-size: 0.95rem; }
  .rep-detalle p { margin: 4px 0; }
  .tarjeta .rep-tabla, .tarjeta .rep-compras { list-style: none; margin: 0; padding: 0; }
  .rep-tabla-fila {
    position: relative;  /* sin esto, los textos ocultos (.rep-oculto) alargan la página entera */
    display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, 44px); gap: 6px; align-items: baseline;
    padding: 5px 0; border-top: 1px solid var(--color-borde);
  }
  .rep-tabla-fila > span:not(.rep-tabla-nombre) { text-align: right; font-variant-numeric: tabular-nums; }
  .rep-oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .rep-tabla-cabeza { border-top: none; color: var(--color-texto-suave); font-size: 0.75rem; }
  .rep-tabla-nombre { min-width: 0; overflow-wrap: anywhere; }
  .rep-compra small { display: block; color: var(--color-texto-suave); font-size: 0.8rem; }
  .rep-tabla-notas { grid-column: 1 / -1; margin-top: -4px; color: var(--color-texto-suave); font-size: 0.8rem; }
  .rep-compra {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: baseline;
    padding: 5px 0; border-top: 1px solid var(--color-borde); overflow-wrap: anywhere;
  }
  .rep-compra > span:last-child { font-variant-numeric: tabular-nums; }
  .rep-subdetalle summary { color: var(--color-principal-oscuro); font-weight: 600; cursor: pointer; min-height: 32px; }
  .rep-evento-fecha { color: var(--color-texto-suave); }
  .rep-evento-info { min-width: 0; overflow-wrap: anywhere; }
  .rep-evento-info small { display: block; }
  .rep-ejemplo {
    display: inline-block; padding: 0 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 600;
    background: var(--color-principal-suave); color: var(--color-principal-oscuro);
  }
  .rep-evento-total { font-weight: 700; }
`;
