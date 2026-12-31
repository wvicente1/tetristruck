// Contabilidad: ganancia de cada evento y balance de cada mes.
// Responsable: Persona 1 (Simon).
//
// Vistas:
// - mes:    el balance (al tocar Ventas, Compras u Otros gastos se ve su lista), el gráfico de los últimos
//           meses, los eventos del mes con su ganancia y el valor de la bodega hoy.
// - evento: su ganancia, sus ventas por día y sus gastos. Abierto o cerrado para anotar.
// - gasto, compra, ventas: formularios (en contabilidad-formularios.js).
// Los cálculos están en js/logica/contabilidad.js; leer y guardar, en contabilidad-datos.js.
// Es un control interno: no reemplaza la contabilidad para el SII.

import { leerContabilidad, guardarContabilidad, crearId, textoRespaldo } from './contabilidad-datos.js';
import { leerMenu, guardarMenu } from './menu-datos.js';
import { tarjetaSinDatos } from './sin-datos.js';
import { leerBodega, agregarVarios } from '../logica/stock.js';
import { leerEventos } from '../datos.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { fechaComoTexto, textoHorario } from '../logica/eventos.js';
import {
  mesDe, juntarEventos, nombreEvento, estadoDe, sePuedeAnotar, sePuedenAnotarVentas, itemsDeVenta,
  preciosDelEvento, ventasPorDia, gananciaDelEvento, gastosDelEvento, eventosDelMes, comprasDelCalendario,
  gastosDelMes, ventasDelMes, balanceDelMes, valorDeBodega, costoPromedio, movimientosDeCompra,
  faltantesEnBodega, cargasSinCierre, revisarGasto, revisarCompra, revisarVentaDelDia, textoCsv, filasDelMes,
} from '../logica/contabilidad.js';
import {
  fechaCorta, leerCampos, nuevoGasto, borradorDeGasto, gastoDelBorrador, formularioGasto, nuevaCompra,
  borradorDeCompra, compraDelBorrador, formularioCompra, nuevaVentaDelDia, borradorDeVenta, unidadesDelBorrador,
  totalDelBorrador, formularioVentas,
} from './contabilidad-formularios.js';
import { formatoPesos, escaparHtml, partesDeFecha } from './calendario-ayudantes.js';
import { dibujarBarras } from './grafico.js';
import { icono } from '../iconos.js';

const IDS_EJEMPLO = new Set(eventosPasados.map(({ evento }) => evento.id));
const NOMBRE_ORIGEN = {
  cierre: 'Con mermas',
  ventas: 'Sin mermas: falta el cierre',
  falta: 'Falta el cierre o anotar las ventas',
};
const MESES_EN_GRAFICO = 6;

// ---------- Estado de la pantalla ----------

let contenedor;
let raiz;
let datos = { gastos: [], compras: [], ventas: [], estados: {}, mostrarEjemplo: false };
let menu = { productos: [], insumos: [] };
let bodega = {};
let eventosCalendario = [];
let items = [];             // eventos visibles en la contabilidad (ver juntarEventos)
let vista = 'mes';
let mes = mesDe(fechaComoTexto());
let eventoId = null;        // evento abierto en la vista "evento"
let volverA = 'mes';        // a qué vista vuelve un formulario
let borrador = null;
let errores = [];
let faltantes = [];         // compras: lo que la bodega no alcanza a devolver
let confirmar = null;
let mensaje = '';
const abiertos = new Set();  // listas del balance que están abiertas: 'ventas', 'compras', 'gastos'

export async function mostrar(elemento) {
  contenedor = elemento;
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'cont';
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
  // Se recuerda qué listas quedaron abiertas, para que no se cierren al redibujar.
  raiz.addEventListener('toggle', ({ target: lista }) => {
    if (!lista.dataset.lista || !lista.isConnected) return;
    if (lista.open) abiertos.add(lista.dataset.lista); else abiertos.delete(lista.dataset.lista);
  }, true);
  contenedor.appendChild(raiz);
  vista = 'mes';
  mensaje = '';
  try {
    await recargar();
  } catch (error) {
    raiz.innerHTML = tarjetaSinDatos(error);
    return;
  }
  dibujar();
}

async function recargar() {
  [datos, menu, bodega, eventosCalendario] = await Promise.all([leerContabilidad(), leerMenu(), leerBodega(), leerEventos()]);
  items = juntarEventos(eventosCalendario, eventosPasados, datos.mostrarEjemplo);
}

function irA(nuevaVista) {
  vista = nuevaVista;
  confirmar = null;
  dibujar();
  (contenedor.closest('#contenido') ?? contenedor).scrollTop = 0;
}

function dibujar() {
  if (vista === 'evento' && buscarItem(eventoId)) raiz.innerHTML = vistaEvento();
  else if (vista === 'gasto') raiz.innerHTML = formularioGasto({ borrador, eventos: eventosParaGasto(), errores, confirmar });
  else if (vista === 'compra') raiz.innerHTML = formularioCompra({ borrador, insumos: menu.insumos, errores, confirmar, faltantes });
  else if (vista === 'ventas') raiz.innerHTML = formularioVentas({ borrador, item: buscarItem(borrador.eventoId), productos: menu.productos, errores, confirmar });
  else { vista = 'mes'; raiz.innerHTML = vistaMes(); }
}

// ---------- Ayudantes ----------

function buscarItem(id) {
  return items.find((item) => item.id === id) ?? null;
}

function nombreInsumo(id) {
  return menu.insumos.find((i) => i.id === id)?.nombre ?? id;
}

function unidadInsumo(id) {
  return menu.insumos.find((i) => i.id === id)?.unidad ?? '';
}

function idsOcultos() {
  return datos.mostrarEjemplo ? new Set() : IDS_EJEMPLO;
}

// Gastos que se ven: los de eventos de ejemplo ocultos no aparecen.
function gastosVisibles() {
  const ocultos = idsOcultos();
  return datos.gastos.filter((gasto) => !ocultos.has(gasto.eventoId));
}

function eventosParaGasto() {
  return items.map((item) => ({ item, abierto: sePuedeAnotar(item, datos.estados) }));
}

// 2026-12 → "Diciembre de 2026"
function nombreMes(textoMes) {
  const texto = new Date(`${textoMes}-15T12:00:00`).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// "2026-12" + 1 → "2027-01"
function moverMes(textoMes, pasos) {
  const [anio, numero] = textoMes.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, numero - 1 + pasos, 1));
  return fecha.toISOString().slice(0, 7);
}

// Fecha por defecto de un formulario: hoy si es de este mes; si no, el primer día del mes elegido.
function fechaPorDefecto() {
  const hoy = fechaComoTexto();
  return mesDe(hoy) === mes ? hoy : `${mes}-01`;
}

function formatoCantidad(cantidad, insumoId) {
  return `${Number(cantidad).toLocaleString('es-CL', { maximumFractionDigits: 2 })} ${escaparHtml(unidadInsumo(insumoId))}`;
}

function formatoCosto(costo) {
  return Number.isInteger(costo) ? formatoPesos(costo) : `$${costo.toLocaleString('es-CL', { maximumFractionDigits: 2 })}`;
}

function textoGanancia(ganancia) {
  if (ganancia === null) return '<span class="cont-falta">Falta información</span>';
  return `<span class="${ganancia < 0 ? 'mal' : 'bien'}">${formatoPesos(ganancia)}</span>`;
}

function etiqueta(texto, clase = '') {
  return `<span class="etiqueta ${clase}">${escaparHtml(texto)}</span>`;
}

// "Feria en Plaza Ñuñoa" con la fecha a la izquierda.
function cuadroFecha(fecha) {
  const { dia, mes: nombre } = partesDeFecha(fecha);
  return `<span class="fecha-dia pasada">${nombre}<strong>${dia}</strong></span>`;
}

function cajaMensaje() {
  return mensaje ? `<p class="mensaje" role="status">${escaparHtml(mensaje)}</p>` : '';
}

async function guardarDatos() {
  await guardarContabilidad(datos);
}

// ---------- Vista: mes ----------

const balanceDe = (textoMes) => balanceDelMes({
  mes: textoMes, items, ventas: datos.ventas, compras: datos.compras, gastos: datos.gastos, idsOcultos: idsOcultos(),
});

function vistaMes() {
  return `
    ${cajaMensaje()}
    <div class="cont-partes">
      <div>${tarjetaBalance()}</div>
      <div>${tarjetaPorMes()}${tarjetaBodega()}</div>
    </div>
    ${tarjetaEventosDelMes()}
    ${tarjetaDatos()}`;
}

function tarjetaBalance() {
  const balance = balanceDe(mes);
  return `
    <section class="tarjeta">
      <div class="cabecera cont-mes">
        <button type="button" class="boton-redondo" data-accion="mes-anterior" aria-label="Mes anterior">${icono('vuelve')}</button>
        <h2>${escaparHtml(nombreMes(mes))}</h2>
        <button type="button" class="boton-redondo" data-accion="mes-siguiente" aria-label="Mes siguiente">${icono('sigue')}</button>
      </div>
      <p class="cont-grande"><small>Balance</small>${textoGanancia(balance.balance)}</p>
      ${listaDelBalance('ventas', 'Ventas', balance.ventas, filasVentas())}
      ${listaDelBalance('compras', 'Compras de insumos', -balance.compras, filasCompras())}
      ${listaDelBalance('gastos', 'Otros gastos', -balance.gastos, gastosDelMes(datos.gastos, mes, idsOcultos()).map(filaGasto))}
      <div class="botones">
        <button type="button" class="boton boton-secundario" data-accion="nuevo-gasto">${icono('mas')}Gasto</button>
        <button type="button" class="boton boton-secundario" data-accion="nueva-compra">${icono('mas')}Compra</button>
      </div>
    </section>`;
}

// Una línea del balance. Al tocarla se ve de dónde sale.
function listaDelBalance(id, titulo, monto, filas) {
  return `
    <details class="cont-lista" data-lista="${id}" ${abiertos.has(id) ? 'open' : ''}>
      <summary class="fila"><span class="fila-texto">${titulo}</span><span class="fila-monto">${formatoPesos(monto)}</span>${icono('sigue')}</summary>
      ${filas.length === 0 ? '<p class="texto-suave">Nada este mes.</p>' : `<ul class="lista">${filas.join('')}</ul>`}
    </details>`;
}

// Lo vendido y el balance de los últimos meses. Con un solo mes no hay qué comparar.
function tarjetaPorMes() {
  const barras = Array.from({ length: MESES_EN_GRAFICO }, (_, i) => moverMes(mes, i + 1 - MESES_EN_GRAFICO))
    .map((textoMes) => ({ textoMes, ...balanceDe(textoMes) }))
    .filter(({ ventas }) => ventas > 0)
    .map(({ textoMes, ventas, balance }) => ({
      nombre: partesDeFecha(`${textoMes}-15`).mes, vendido: ventas, ganado: balance ?? 0,
      detalle: `${nombreMes(textoMes)}: ventas ${formatoPesos(ventas)}, balance ${formatoPesos(balance ?? 0)}`,
    }));
  if (barras.length < 2) return '';
  return `<section class="tarjeta"><h2>Por mes</h2>${dibujarBarras(['Ventas', 'Balance'], barras)}</section>`;
}

function tarjetaBodega() {
  const pendientes = cargasSinCierre(items);
  return `
    <section class="tarjeta">
      <div class="cabecera"><h2>Tienes en bodega</h2>
        <a class="boton-texto" href="#inventario" data-inventario="bodega">Ver bodega</a></div>
      <p class="cont-grande">${formatoPesos(valorDeBodega(bodega, menu.insumos))}</p>
      ${pendientes.length > 0 ? `
        <div class="mensaje ojo cont-pendientes">
          <strong>Eventos cargados y sin cerrar</strong>
          <ul>${pendientes.map(({ evento }) => `<li>${escaparHtml(`${fechaCorta(evento.fecha)} · ${nombreEvento(evento)}`)}</li>`).join('')}</ul>
          Si sobró algo, súmalo a la bodega.
        </div>` : ''}
    </section>`;
}

// Mostrar u ocultar el ejemplo y las descargas.
function tarjetaDatos() {
  return `
    <section class="tarjeta cont-datos">
      <label class="cont-interruptor">
        <input type="checkbox" data-ejemplo ${datos.mostrarEjemplo ? 'checked' : ''}><span>Mostrar eventos de ejemplo</span>
      </label>
      <button type="button" class="boton-texto" data-accion="descargar-excel">${icono('descargar')}Excel del mes</button>
      <button type="button" class="boton-texto" data-accion="descargar-respaldo">${icono('descargar')}Respaldo</button>
    </section>`;
}

function tarjetaEventosDelMes() {
  const lista = eventosDelMes(items, mes, datos.ventas, gastosVisibles());
  const filas = lista.map((e) => `
    <li><button type="button" class="fila" data-accion="ver-evento" data-id="${escaparHtml(e.item.id)}">
      ${cuadroFecha(e.item.evento.fecha)}
      <span class="fila-texto"><strong>${escaparHtml(nombreEvento(e.item.evento))}</strong>
        <span class="cont-etiquetas">
          ${estadoDe(e.item, datos.estados) === 'cerrado' ? '' : etiqueta('Abierto', 'bien')}
          ${e.item.ejemplo ? etiqueta('Ejemplo') : ''}
          ${e.insumos.origen === 'ventas' ? etiqueta('Sin mermas') : ''}
          ${e.variosMeses ? etiqueta('Más de un mes', 'ojo') : ''}</span></span>
      <span class="fila-monto">${formatoPesos(e.ventas)}<small>${textoGanancia(e.ganancia)}</small></span>
    </button></li>`);
  return `
    <section class="tarjeta">
      <h2>Eventos del mes</h2>
      ${lista.length === 0 ? '<p class="texto-suave">No hay eventos este mes.</p>' : `<ul class="lista cont-eventos">${filas.join('')}</ul>`}
    </section>`;
}

function filasVentas() {
  return ventasDelMes(items, mes, datos.ventas).map((f) => `
    <li class="fila"><span class="fila-texto">${escaparHtml(nombreEvento(f.item.evento))}<small>${escaparHtml(fechaCorta(f.fecha))}</small></span>
      <span class="fila-monto">${formatoPesos(f.monto)}</span></li>`);
}

// Una fila que se puede tocar para corregirla, o fija.
function filaEditable(cuerpo, accion, id) {
  return accion
    ? `<li><button type="button" class="fila" data-accion="${accion}" data-id="${escaparHtml(id)}">${cuerpo}</button></li>`
    : `<li class="fila">${cuerpo}</li>`;
}

// Las compras anotadas aquí se pueden corregir; las de un evento se cambian en Eventos.
function filasCompras() {
  const propias = datos.compras.filter((c) => mesDe(c.fecha) === mes).map((c) => ({ ...c, propia: true, monto: c.pagado }));
  return [...propias, ...comprasDelCalendario(items, mes)].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((c) => filaEditable(`
    <span class="fila-texto">${escaparHtml(nombreInsumo(c.insumoId))}
      <small>${escaparHtml(fechaCorta(c.fecha))} · ${formatoCantidad(c.cantidad, c.insumoId)}${c.propia ? '' : ' · de un evento'}${c.sinPrecio ? ' · costo estimado' : ''}</small></span>
    <span class="fila-monto">${formatoPesos(c.monto)}</span>`, c.propia && 'editar-compra', c.id));
}

function filaGasto(gasto) {
  const item = gasto.eventoId ? buscarItem(gasto.eventoId) : null;
  const editable = !item || sePuedeAnotar(item, datos.estados);
  return filaEditable(`
    <span class="fila-texto">${escaparHtml(gasto.categoria)}${gasto.descripcion ? ` · ${escaparHtml(gasto.descripcion)}` : ''}
      <small>${escaparHtml(fechaCorta(gasto.fecha))} · ${item ? escaparHtml(nombreEvento(item.evento)) : 'General'}${gasto.pagadoPor ? ` · pagó ${escaparHtml(gasto.pagadoPor)}` : ''}</small></span>
    <span class="fila-monto">${formatoPesos(gasto.monto)}</span>`, editable && 'editar-gasto', gasto.id);
}

// ---------- Vista: evento ----------

function vistaEvento() {
  const item = buscarItem(eventoId);
  const { evento } = item;
  const resultado = gananciaDelEvento(item, datos.ventas, gastosVisibles());
  const abierto = sePuedeAnotar(item, datos.estados);
  const linea = (nombre, monto, nota = '') => `
    <li class="fila"><span class="fila-texto">${nombre}${nota ? `<small>${nota}</small>` : ''}</span><span class="fila-monto">${monto}</span></li>`;
  const { monto, origen } = resultado.insumos;
  return `
    <button type="button" class="boton-texto" data-accion="volver-mes">${icono('vuelve')}${escaparHtml(nombreMes(mes))}</button>
    ${cajaMensaje()}
    <div class="cont-partes">
      <section class="tarjeta">
        <h2>${escaparHtml(nombreEvento(evento))}</h2>
        <p class="texto-suave">${escaparHtml(fechaCorta(evento.fecha))}, ${escaparHtml(textoHorario(evento))}</p>
        <p class="cont-etiquetas">${abierto ? etiqueta('Abierto', 'bien') : etiqueta('Cerrado')}${item.ejemplo ? etiqueta('Ejemplo') : ''}</p>
        <p class="cont-grande"><small>Ganancia</small>${textoGanancia(resultado.ganancia)}</p>
        <ul class="lista">
          ${linea('Ventas', formatoPesos(resultado.ventas))}
          ${linea('Insumos usados', monto === null ? '–' : formatoPesos(-monto), NOMBRE_ORIGEN[origen])}
          ${linea('Otros gastos', formatoPesos(-resultado.gastos))}
        </ul>
        <button type="button" class="boton boton-secundario ancho" data-accion="cambiar-estado">
          ${abierto ? 'Cerrar para no anotar más' : 'Reabrir para anotar'}</button>
      </section>
      <div>
        ${tarjetaVentasDelEvento(item)}
        ${tarjetaGastosDelEvento(item, abierto)}
      </div>
    </div>`;
}

function tarjetaConLista({ titulo, filas, vacio, accion }) {
  return `
    <section class="tarjeta">
      <div class="cabecera"><h2>${titulo}</h2>
        ${accion ? `<button type="button" class="boton-texto" data-accion="${accion}">Agregar</button>` : ''}</div>
      ${filas.length === 0 ? `<p class="texto-suave">${vacio}</p>` : `<ul class="lista">${filas.join('')}</ul>`}
    </section>`;
}

function tarjetaGastosDelEvento(item, abierto) {
  return tarjetaConLista({
    titulo: 'Otros gastos', filas: gastosDelEvento(item, datos.gastos).map(filaGasto),
    vacio: 'Sin gastos anotados.', accion: abierto && 'nuevo-gasto-evento',
  });
}

// Con cierre, las ventas salen de la Caja. Sin cierre se anotan a mano, por día.
function tarjetaVentasDelEvento(item) {
  const anotar = sePuedenAnotarVentas(item, datos.estados);
  if (item.cierre) {
    return tarjetaConLista({
      titulo: 'Ventas', filas: [`<li class="fila"><span class="fila-texto">Cierre de Caja</span><span class="fila-monto">${formatoPesos(item.cierre.totalVendido)}</span></li>`],
    });
  }
  const filas = ventasPorDia(item, datos.ventas).map(({ fecha, monto, venta }) => filaEditable(`
    <span class="fila-texto">${escaparHtml(fechaCorta(fecha))}<small>${venta.items.reduce((suma, it) => suma + it.unidades, 0)} unidades</small></span>
    <span class="fila-monto">${formatoPesos(monto)}</span>`, anotar && 'editar-ventas', venta.id));
  return tarjetaConLista({ titulo: 'Ventas por día', filas, vacio: 'Sin ventas anotadas.', accion: anotar && 'nuevas-ventas' });
}

async function cambiarEstado() {
  const item = buscarItem(eventoId);
  const cerrar = sePuedeAnotar(item, datos.estados);
  datos.estados[item.id] = cerrar ? 'cerrado' : 'abierto';
  await guardarDatos();
  mensaje = cerrar
    ? 'Evento cerrado. Si sobró algo, súmalo a la bodega en Inventario.'
    : 'Evento reabierto: ya puedes anotar ventas y gastos.';
  irA('evento');
}

// ---------- Abrir formularios ----------

function abrirFormulario(tipo, nuevoBorrador) {
  volverA = vista === 'evento' ? 'evento' : 'mes';
  borrador = nuevoBorrador;
  errores = [];
  faltantes = [];
  mensaje = '';
  irA(tipo);
}

function volver() {
  irA(volverA);
}

// ---------- Guardar y borrar: gastos ----------

async function guardarGasto() {
  const gasto = gastoDelBorrador(borrador);
  errores = revisarGasto(gasto);
  const item = gasto.eventoId ? buscarItem(gasto.eventoId) : null;
  if (item && !sePuedeAnotar(item, datos.estados)) errores.push('Ese evento está cerrado: reábrelo para anotarle gastos.');
  if (errores.length > 0) { dibujar(); mostrarErrores(); return; }
  if (gasto.id) datos.gastos = datos.gastos.map((g) => (g.id === gasto.id ? gasto : g));
  else datos.gastos.push({ ...gasto, id: crearId('gasto') });
  await guardarDatos();
  mensaje = `Gasto ${borrador.id ? 'corregido' : 'anotado'}: ${gasto.categoria} ${formatoPesos(gasto.monto)}`;
  volver();
}

async function borrarGasto() {
  datos.gastos = datos.gastos.filter((g) => g.id !== borrador.id);
  await guardarDatos();
  mensaje = 'Gasto borrado';
  volver();
}

// ---------- Guardar y borrar: compras (con la bodega) ----------

// Revisa que la bodega alcance para los movimientos; si no, deja los avisos en "faltantes".
function revisarBodega(movimientos) {
  faltantes = faltantesEnBodega(movimientos, bodega).map(({ insumoId, sacar, enBodega }) => (
    `${nombreInsumo(insumoId)}: hay que sacar ${formatoCantidad(sacar, insumoId)} y en bodega hay ${formatoCantidad(enBodega, insumoId)}`
  ));
  return faltantes.length === 0;
}

async function aplicarMovimientos(movimientos) {
  if (movimientos.length > 0) bodega = await agregarVarios(movimientos);
}

async function guardarCompra() {
  const compra = compraDelBorrador(borrador);
  errores = revisarCompra(compra, menu.insumos);
  faltantes = [];
  if (errores.length > 0) { dibujar(); mostrarErrores(); return; }
  bodega = await leerBodega();
  const anterior = compra.id ? datos.compras.find((c) => c.id === compra.id) : null;
  const movimientos = movimientosDeCompra(anterior, compra);
  if (!revisarBodega(movimientos)) { dibujar(); mostrarErrores(); return; }

  if (anterior) {
    // SIMPLIFICACIÓN: al corregir una compra el costo del insumo no se recalcula hacia atrás.
    datos.compras = datos.compras.map((c) => (c.id === compra.id ? compra : c));
    mensaje = `Compra corregida: ${nombreInsumo(compra.insumoId)}`;
  } else {
    // Costo promedio entre lo que había en bodega (antes de sumar) y lo comprado.
    menu = await leerMenu();
    const insumo = menu.insumos.find((i) => i.id === compra.insumoId);
    const costoAntes = insumo.costo;
    insumo.costo = costoPromedio(bodega[compra.insumoId], costoAntes, compra.cantidad, compra.pagado);
    await guardarMenu(menu);
    datos.compras.push({ ...compra, id: crearId('compra') });
    mensaje = `Compra anotada. Costo de ${insumo.nombre}: ${formatoCosto(costoAntes)} → ${formatoCosto(insumo.costo)} por ${insumo.unidad}`;
  }
  await guardarDatos();
  await aplicarMovimientos(movimientos);
  volver();
}

async function borrarCompra() {
  bodega = await leerBodega();
  const anterior = datos.compras.find((c) => c.id === borrador.id);
  const movimientos = movimientosDeCompra(anterior, null);
  if (!revisarBodega(movimientos)) { confirmar = null; dibujar(); mostrarErrores(); return; }
  // SIMPLIFICACIÓN: al borrar una compra el costo del insumo no se recalcula hacia atrás.
  datos.compras = datos.compras.filter((c) => c.id !== borrador.id);
  await guardarDatos();
  await aplicarMovimientos(movimientos);
  mensaje = 'Compra borrada y descontada de la bodega';
  volver();
}

// ---------- Guardar y borrar: ventas del día ----------

async function guardarVentas() {
  const item = buscarItem(borrador.eventoId);
  const unidades = unidadesDelBorrador(borrador);
  errores = revisarVentaDelDia({ id: borrador.id, eventoId: item.id, fecha: borrador.fecha, unidades }, item, datos.ventas);
  if (!sePuedenAnotarVentas(item, datos.estados)) errores.push('El evento está cerrado o tiene cierre: no se anotan ventas.');
  if (errores.length > 0) { dibujar(); mostrarErrores(); return; }
  const venta = {
    id: borrador.id ?? crearId('venta'), eventoId: item.id, fecha: borrador.fecha,
    items: itemsDeVenta(unidades, borrador.itemsAnteriores, preciosDelEvento(item.evento), menu.productos, menu.insumos),
  };
  if (borrador.id) datos.ventas = datos.ventas.map((v) => (v.id === venta.id ? venta : v));
  else datos.ventas.push(venta);
  await guardarDatos();
  mensaje = `Ventas del ${fechaCorta(venta.fecha)} guardadas`;
  volver();
}

async function borrarVentas() {
  datos.ventas = datos.ventas.filter((v) => v.id !== borrador.id);
  await guardarDatos();
  mensaje = 'Ventas del día borradas';
  volver();
}

function mostrarErrores() {
  raiz.querySelector('.cont-errores')?.scrollIntoView({ block: 'center' });
}

// ---------- Descargas ----------

function descargar(nombreArchivo, texto, tipo) {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}

function descargarRespaldo() {
  descargar(`respaldo-contabilidad-${fechaComoTexto()}.json`, textoRespaldo(datos), 'application/json');
  mensaje = 'Respaldo descargado. Guárdalo en un lugar seguro.';
  dibujar();
}

function descargarExcel() {
  const filas = filasDelMes({
    mes, items, ventas: datos.ventas, compras: datos.compras, gastos: datos.gastos, idsOcultos: idsOcultos(),
    insumos: menu.insumos, productos: menu.productos, valorBodega: valorDeBodega(bodega, menu.insumos),
  });
  descargar(`contabilidad-${mes}.csv`, textoCsv(filas), 'text/csv;charset=utf-8');
  mensaje = `Excel de ${nombreMes(mes)} descargado.`;
  dibujar();
}

// ---------- Eventos de la pantalla ----------

const ACCIONES_GUARDAR = { gasto: guardarGasto, compra: guardarCompra, ventas: guardarVentas };
const ACCIONES_BORRAR = { gasto: borrarGasto, compra: borrarCompra, ventas: borrarVentas };

async function alHacerClic(evento) {
  const boton = evento.target.closest('[data-accion]');
  if (!boton) return;
  const accion = boton.dataset.accion;
  const id = boton.dataset.id;

  if (accion === 'mes-anterior' || accion === 'mes-siguiente') {
    mes = moverMes(mes, accion === 'mes-anterior' ? -1 : 1);
    mensaje = '';
    dibujar();
  }
  else if (accion === 'ver-evento') { eventoId = id; mensaje = ''; irA('evento'); }
  else if (accion === 'volver-mes') { mensaje = ''; irA('mes'); }
  else if (accion === 'cambiar-estado') await cambiarEstado();
  else if (accion === 'nuevo-gasto') abrirFormulario('gasto', nuevoGasto(null, fechaPorDefecto()));
  else if (accion === 'nuevo-gasto-evento') abrirFormulario('gasto', nuevoGasto(eventoId, fechaComoTexto()));
  else if (accion === 'editar-gasto') abrirFormulario('gasto', borradorDeGasto(datos.gastos.find((g) => g.id === id)));
  else if (accion === 'nueva-compra') abrirFormulario('compra', nuevaCompra(fechaPorDefecto()));
  else if (accion === 'editar-compra') abrirFormulario('compra', borradorDeCompra(datos.compras.find((c) => c.id === id)));
  else if (accion === 'nuevas-ventas') {
    const item = buscarItem(eventoId);
    const hoy = fechaComoTexto();
    abrirFormulario('ventas', nuevaVentaDelDia(item, hoy < item.evento.fecha ? item.evento.fecha : hoy));
  }
  else if (accion === 'editar-ventas') {
    abrirFormulario('ventas', borradorDeVenta(datos.ventas.find((v) => v.id === id), buscarItem(eventoId)));
  }
  else if (accion === 'guardar-formulario') { leerCampos(raiz, borrador); await ACCIONES_GUARDAR[vista](); }
  else if (accion === 'cancelar-formulario') { mensaje = ''; volver(); }
  else if (accion === 'pedir-borrar') {
    leerCampos(raiz, borrador);
    confirmar = 'borrar';
    dibujar();
    raiz.querySelector('.confirmar button')?.focus();
  }
  else if (accion === 'cancelar-confirmacion') { confirmar = null; dibujar(); }
  else if (accion === 'confirmar-borrar') await ACCIONES_BORRAR[vista]();
  else if (accion === 'descargar-respaldo') descargarRespaldo();
  else if (accion === 'descargar-excel') descargarExcel();
}

function alEscribir(evento) {
  // Ventas del día: actualiza el total sin volver a dibujar (así no se pierde el cursor).
  if (vista === 'ventas' && evento.target.dataset.unidades !== undefined) {
    borrador.unidades[evento.target.dataset.unidades] = evento.target.value;
    raiz.querySelector('[data-total-venta]').textContent = formatoPesos(totalDelBorrador(borrador, buscarItem(borrador.eventoId), menu.productos));
  }
}

async function alCambiar(evento) {
  const campo = evento.target;
  if (campo.matches('[data-ejemplo]')) {
    datos.mostrarEjemplo = campo.checked;
    await guardarDatos();
    items = juntarEventos(eventosCalendario, eventosPasados, datos.mostrarEjemplo);
    mensaje = '';
    dibujar();
    return;
  }
  // Compra: al elegir el insumo se vuelve a dibujar para mostrar su unidad.
  if (campo.matches('[data-redibujar]')) {
    leerCampos(raiz, borrador);
    dibujar();
  }
}

// Estilos solo de Contabilidad. Lo que se repite en otros apartados está en css/estilos.css.
const ESTILOS = `
  .cont-mes h2 { text-align: center; }
  .tarjeta .cont-grande { margin: 0 0 8px; font-size: 2rem; font-weight: 700; line-height: 1.2; letter-spacing: -0.02em; }
  .cont-grande small { display: block; color: var(--color-texto-suave); font-size: 0.9rem; font-weight: 400; letter-spacing: 0; }
  .cont-falta { color: var(--color-ojo); font-weight: 600; }
  .cont-grande .cont-falta { font-size: 1.1rem; }

  /* Líneas del balance: al tocarlas se ve su lista */
  .cont-lista { border-top: 1px solid var(--color-borde); }
  .cont-lista summary { min-height: 54px; list-style: none; cursor: pointer; }
  .cont-lista summary::-webkit-details-marker { display: none; }
  .cont-lista summary .fila-texto { font-weight: 550; }
  .cont-lista summary > .icono { transition: transform 0.16s; }
  .cont-lista[open] summary > .icono { transform: rotate(90deg); }
  .cont-lista .lista { margin: 0 0 10px; padding: 0 12px; border-radius: 10px; background: var(--color-fondo); }
  .cont-lista + .botones { padding-top: 12px; border-top: 1px solid var(--color-borde); }

  .cont-etiquetas { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
  .cont-pendientes { margin: 0; font-weight: 500; }
  .cont-pendientes ul { margin: 2px 0; padding-left: 1.25rem; }
  .cont-datos { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; }
  .cont-interruptor { display: flex; flex: 1 1 240px; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
  .cont-interruptor input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--color-principal); }

  /* Formularios */
  .cont-formulario { max-width: 640px; margin-inline: auto; }
  .cont-errores ul { margin: 4px 0 0; padding-left: 1.25rem; font-weight: 500; }
  .cont-unidades {
    flex: none; width: 84px; min-height: 44px; padding: 0 10px; border: 1px solid var(--color-borde); border-radius: 10px;
    background: var(--color-tarjeta); color: inherit; font: inherit; font-size: 1rem; text-align: right;
  }
  .tarjeta .cont-total { display: flex; justify-content: space-between; margin: 0; padding-top: 12px; border-top: 1px solid var(--color-borde); font-weight: 600; }
  .cont-total strong { font-size: 1.2rem; }

  @media (min-width: 1000px) {
    .cont-partes { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 0 var(--espacio); align-items: start; }
    .cont-eventos { columns: 2; column-gap: 40px; }
    .cont-eventos > li { break-inside: avoid; }
  }
`;
