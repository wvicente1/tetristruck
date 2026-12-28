// Contabilidad: ganancia de cada evento y balance de cada mes.
// Responsable: Persona 1 (Simon).
//
// Por ahora se abre desde Ajustes (js/pestanas/ajustes.js), porque agregar una pestaña es js/app.js (Vicente).
// Exporta mostrar(contenedor), igual que las demás pestañas.
//
// Vistas:
// - mes:    ventas, compras, otros gastos y balance del mes; al lado, el valor de la bodega hoy.
//           Abajo, los eventos del mes con su ganancia, y las listas de ventas, compras y gastos.
// - evento: ventas por día, insumos usados (y de dónde sale el número), gastos, ganancia y estado.
// - gasto, compra, ventas: formularios (en contabilidad-formularios.js).
// Los cálculos están en js/logica/contabilidad.js; leer y guardar, en contabilidad-datos.js.
// Es un control interno: no reemplaza la contabilidad para el SII.

import { leerContabilidad, guardarContabilidad, crearId, textoRespaldo } from './contabilidad-datos.js';
import { leerMenu, guardarMenu } from './menu-datos.js';
import { tarjetaSinDatos } from './sin-datos.js';
import { leerBodega, agregarStock } from '../logica/stock.js';
import { usandoCuenta } from '../firebase.js';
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
import { formatoPesos, escaparHtml } from './calendario-ayudantes.js';

const IDS_EJEMPLO = new Set(eventosPasados.map(({ evento }) => evento.id));
const NOMBRE_ORIGEN = {
  cierre: 'del cierre (receta de lo vendido + mermas)',
  ventas: 'receta de lo vendido, sin mermas, falta el cierre',
  falta: 'falta información (no hay cierre ni ventas anotadas)',
};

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

export async function mostrar(elemento) {
  contenedor = elemento;
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'cont';
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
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
  return `<strong class="${ganancia < 0 ? 'cont-negativo' : ''}">${formatoPesos(ganancia)}</strong>`;
}

function etiqueta(texto, clase = '') {
  return `<span class="cont-etiqueta ${clase}">${escaparHtml(texto)}</span>`;
}

function cajaMensaje() {
  return mensaje ? `<p class="cont-mensaje" role="status">${escaparHtml(mensaje)}</p>` : '';
}

async function guardarDatos() {
  await guardarContabilidad(datos);
}

// ---------- Vista: mes ----------

function vistaMes() {
  const balance = balanceDelMes({ mes, items, ventas: datos.ventas, compras: datos.compras, gastos: datos.gastos, idsOcultos: idsOcultos() });
  return `
    ${cajaMensaje()}
    <section class="tarjeta">
      <div class="cont-mes">
        <button type="button" class="cont-flecha" data-accion="mes-anterior" aria-label="Mes anterior">◀</button>
        <h2>${escaparHtml(nombreMes(mes))}</h2>
        <button type="button" class="cont-flecha" data-accion="mes-siguiente" aria-label="Mes siguiente">▶</button>
      </div>
      <label class="cont-interruptor">
        <input type="checkbox" data-ejemplo ${datos.mostrarEjemplo ? 'checked' : ''}>
        <span>Mostrar datos de ejemplo <span class="texto-suave">(15 eventos simulados, oct. a dic. 2026)</span></span>
      </label>
    </section>

    <div class="cont-resumen">
      <section class="tarjeta">
        <h2>Balance del mes</h2>
        <dl class="cont-cuenta">
          <dt>Ventas</dt><dd>${formatoPesos(balance.ventas)}</dd>
          <dt>− Compras de insumos
            <span class="cont-detalle">Tuyas ${formatoPesos(balance.comprasPropias)} · Calendario ${formatoPesos(balance.comprasCalendario)}</span></dt>
          <dd>${formatoPesos(balance.compras)}</dd>
          <dt>− Otros gastos</dt><dd>${formatoPesos(balance.gastos)}</dd>
          <dt class="cont-total-fila">= Balance</dt><dd class="cont-total-fila">${textoGanancia(balance.balance)}</dd>
        </dl>
        <p class="texto-suave cont-nota">Las compras se descuentan completas en el mes en que se pagan.</p>
      </section>
      ${tarjetaBodega()}
    </div>

    <div class="cont-botones cont-acciones">
      <button type="button" class="boton" data-accion="nuevo-gasto">+ Gasto</button>
      <button type="button" class="boton" data-accion="nueva-compra">+ Compra de insumos</button>
    </div>

    ${tarjetaEventosDelMes()}
    ${tarjetaVentasDelMes()}
    ${tarjetaComprasDelMes()}
    ${tarjetaGastosDelMes()}

    <section class="tarjeta">
      <h2>Descargas</h2>
      <p class="texto-suave">${textoDondeSeGuarda()}
        El Excel es una copia del mes elegido para mirar o mandar.</p>
      <div class="cont-botones">
        <button type="button" class="boton boton-secundario" data-accion="descargar-respaldo">Descargar respaldo</button>
        <button type="button" class="boton boton-secundario" data-accion="descargar-excel">Descargar Excel</button>
      </div>
      <p class="texto-suave cont-nota">Control interno: no reemplaza la contabilidad para el SII.</p>
    </section>`;
}

// Con sesión iniciada los datos van a la cuenta del dueño; sin sesión, solo a este navegador.
function textoDondeSeGuarda() {
  return usandoCuenta()
    ? 'Tus datos de contabilidad se guardan en tu cuenta. Igual puedes descargar un respaldo de vez en cuando.'
    : 'Tus datos de contabilidad viven solo en este navegador: descarga un respaldo de vez en cuando.';
}

function tarjetaBodega() {
  const pendientes = cargasSinCierre(items);
  return `
    <section class="tarjeta cont-bodega">
      <h2>Valor de la bodega hoy</h2>
      <p class="cont-grande">${formatoPesos(valorDeBodega(bodega, menu.insumos))}</p>
      <p class="texto-suave">Lo que compraste y no usaste sigue en la bodega. Por eso el balance del mes puede ser
        menor que la suma de las ganancias de los eventos.</p>
      ${pendientes.length > 0 ? `
        <div class="cont-alerta">
          <p><strong>Carga confirmada y sin cierre:</strong></p>
          <ul>${pendientes.map(({ evento }) => `<li>${escaparHtml(`${fechaCorta(evento.fecha)} · ${nombreEvento(evento)}`)}</li>`).join('')}</ul>
          <p>Lo que sobró no vuelve solo a la bodega: cuéntalo y corrige la bodega en Inventario.</p>
        </div>` : ''}
    </section>`;
}

function tarjetaEventosDelMes() {
  const lista = eventosDelMes(items, mes, datos.ventas, gastosVisibles());
  return `
    <section class="tarjeta">
      <h2>Eventos del mes</h2>
      ${lista.length === 0 ? '<p class="texto-suave">No hay eventos este mes.</p>' : `
        <ul class="cont-lista">
          ${lista.map((e) => `
            <li>
              <button type="button" class="cont-fila-boton" data-accion="ver-evento" data-id="${escaparHtml(e.item.id)}">
                <span class="cont-nombre">${escaparHtml(nombreEvento(e.item.evento))}</span>
                <span>${textoGanancia(e.ganancia)}</span>
                <span class="cont-detalle">${escaparHtml(fechaCorta(e.item.evento.fecha))} · ventas ${formatoPesos(e.ventas)}
                  ${estadoDe(e.item, datos.estados) === 'cerrado' ? etiqueta('Cerrado') : etiqueta('Abierto', 'cont-abierto')}
                  ${e.item.ejemplo ? etiqueta('Ejemplo') : ''}
                  ${e.insumos.origen === 'ventas' ? etiqueta('sin mermas') : ''}
                  ${e.variosMeses ? etiqueta('abarca más de un mes', 'cont-aviso') : ''}</span>
              </button>
            </li>`).join('')}
        </ul>
        <p class="texto-suave cont-nota">La ganancia es la del evento completo, aunque abarque más de un mes.</p>`}
    </section>`;
}

function tarjetaVentasDelMes() {
  const filas = ventasDelMes(items, mes, datos.ventas);
  if (filas.length === 0) return '';
  return `
    <section class="tarjeta">
      <h2>Ventas del mes</h2>
      <ul class="cont-lista cont-lista-simple">
        ${filas.map((f) => `
          <li><span>${escaparHtml(fechaCorta(f.fecha))} · ${escaparHtml(nombreEvento(f.item.evento))}
            ${f.venta ? '' : etiqueta('del cierre')}</span><strong>${formatoPesos(f.monto)}</strong></li>`).join('')}
      </ul>
    </section>`;
}

function tarjetaComprasDelMes() {
  const propias = datos.compras.filter((c) => mesDe(c.fecha) === mes).map((c) => ({ ...c, propia: true, monto: c.pagado }));
  const delCalendario = comprasDelCalendario(items, mes);
  const todas = [...propias, ...delCalendario].sort((a, b) => a.fecha.localeCompare(b.fecha));
  return `
    <section class="tarjeta">
      <h2>Compras de insumos</h2>
      ${todas.length === 0 ? '<p class="texto-suave">No hay compras este mes.</p>' : `
        <ul class="cont-lista">
          ${todas.map((c) => {
            const cuerpo = `
              <span class="cont-nombre">${escaparHtml(nombreInsumo(c.insumoId))}</span>
              <span><strong>${formatoPesos(c.monto)}</strong></span>
              <span class="cont-detalle">${escaparHtml(fechaCorta(c.fecha))} · ${formatoCantidad(c.cantidad, c.insumoId)}
                ${c.propia ? '' : etiqueta('desde el Calendario (se editan allá)')}
                ${c.sinPrecio ? etiqueta('sin precio: costo estimado', 'cont-aviso') : ''}</span>`;
            return c.propia
              ? `<li><button type="button" class="cont-fila-boton" data-accion="editar-compra" data-id="${escaparHtml(c.id)}">${cuerpo}</button></li>`
              : `<li><div class="cont-fila-boton cont-fila-fija">${cuerpo}</div></li>`;
          }).join('')}
        </ul>`}
    </section>`;
}

function filaGasto(gasto) {
  const item = gasto.eventoId ? buscarItem(gasto.eventoId) : null;
  const editable = !item || sePuedeAnotar(item, datos.estados);
  const cuerpo = `
    <span class="cont-nombre">${escaparHtml(gasto.categoria)}${gasto.descripcion ? ` · ${escaparHtml(gasto.descripcion)}` : ''}</span>
    <span><strong>${formatoPesos(gasto.monto)}</strong></span>
    <span class="cont-detalle">${escaparHtml(fechaCorta(gasto.fecha))} · ${item ? escaparHtml(nombreEvento(item.evento)) : 'General'}
      ${gasto.pagadoPor ? ` · pagó ${escaparHtml(gasto.pagadoPor)}` : ''}
      ${editable ? '' : etiqueta('evento cerrado')}</span>`;
  return editable
    ? `<li><button type="button" class="cont-fila-boton" data-accion="editar-gasto" data-id="${escaparHtml(gasto.id)}">${cuerpo}</button></li>`
    : `<li><div class="cont-fila-boton cont-fila-fija">${cuerpo}</div></li>`;
}

function tarjetaGastosDelMes() {
  const lista = gastosDelMes(datos.gastos, mes, idsOcultos());
  return `
    <section class="tarjeta">
      <h2>Otros gastos</h2>
      ${lista.length === 0 ? '<p class="texto-suave">No hay gastos este mes.</p>' : `<ul class="cont-lista">${lista.map(filaGasto).join('')}</ul>`}
    </section>`;
}

// ---------- Vista: evento ----------

function vistaEvento() {
  const item = buscarItem(eventoId);
  const { evento } = item;
  const resultado = gananciaDelEvento(item, datos.ventas, gastosVisibles());
  const abierto = sePuedeAnotar(item, datos.estados);
  return `
    ${cajaMensaje()}
    <button type="button" class="boton boton-secundario cont-volver" data-accion="volver-mes">← Volver al mes</button>
    <section class="tarjeta">
      <h2>${escaparHtml(nombreEvento(evento))}</h2>
      <p class="texto-suave">${escaparHtml(fechaCorta(evento.fecha))} · ${escaparHtml(textoHorario(evento))}
        ${item.ejemplo ? etiqueta('Ejemplo') : ''}</p>
      <p>Estado: ${abierto ? etiqueta('Abierto', 'cont-abierto') : etiqueta('Cerrado')}</p>
      <p class="texto-suave">${abierto
        ? 'Mientras está abierto puedes seguir anotando ventas y gastos, también en días nuevos.'
        : 'Cerrado: no se anotan ni cambian sus ventas y gastos. Puedes reabrirlo.'}</p>
      <button type="button" class="boton ${abierto ? '' : 'boton-secundario'} cont-ancho" data-accion="cambiar-estado">
        ${abierto ? 'Cerrar evento' : 'Reabrir evento'}</button>
    </section>

    <section class="tarjeta">
      <h2>Ganancia del evento</h2>
      <dl class="cont-cuenta">
        <dt>Ventas</dt><dd>${formatoPesos(resultado.ventas)}</dd>
        <dt>− Insumos usados <span class="cont-detalle">${escaparHtml(NOMBRE_ORIGEN[resultado.insumos.origen])}</span></dt>
        <dd>${resultado.insumos.monto === null ? '<span class="cont-falta">—</span>' : formatoPesos(resultado.insumos.monto)}</dd>
        <dt>− Otros gastos del evento</dt><dd>${formatoPesos(resultado.gastos)}</dd>
        <dt class="cont-total-fila">= Ganancia</dt><dd class="cont-total-fila">${textoGanancia(resultado.ganancia)}</dd>
      </dl>
    </section>

    ${tarjetaVentasDelEvento(item, abierto)}

    <section class="tarjeta">
      <h2>Otros gastos del evento</h2>
      ${(() => {
        const lista = gastosDelEvento(item, datos.gastos);
        return lista.length === 0 ? '<p class="texto-suave">Sin gastos anotados.</p>' : `<ul class="cont-lista">${lista.map(filaGasto).join('')}</ul>`;
      })()}
      ${abierto ? '<button type="button" class="boton cont-ancho" data-accion="nuevo-gasto-evento">+ Gasto del evento</button>' : ''}
    </section>`;
}

function tarjetaVentasDelEvento(item, abierto) {
  const dias = ventasPorDia(item, datos.ventas);
  const anotar = sePuedenAnotarVentas(item, datos.estados);
  let cuerpo;
  if (item.cierre) {
    cuerpo = `<p>Ventas del cierre: <strong>${formatoPesos(item.cierre.totalVendido)}</strong></p>
      <p class="texto-suave">Este evento tiene cierre: sus ventas salen de ahí y no se anotan a mano.</p>`;
  } else if (dias.length === 0) {
    cuerpo = '<p class="texto-suave">Todavía no hay ventas anotadas. Mientras Caja no las guarde, anótalas aquí por día.</p>';
  } else {
    cuerpo = `<ul class="cont-lista">${dias.map(({ fecha, monto, venta }) => {
      const unidades = venta.items.reduce((suma, it) => suma + it.unidades, 0);
      const texto = `
        <span class="cont-nombre">${escaparHtml(fechaCorta(fecha))}</span>
        <span><strong>${formatoPesos(monto)}</strong></span>
        <span class="cont-detalle">${unidades} unidades</span>`;
      return anotar
        ? `<li><button type="button" class="cont-fila-boton" data-accion="editar-ventas" data-id="${escaparHtml(venta.id)}">${texto}</button></li>`
        : `<li><div class="cont-fila-boton cont-fila-fija">${texto}</div></li>`;
    }).join('')}</ul>`;
  }
  return `
    <section class="tarjeta">
      <h2>Ventas por día</h2>
      ${cuerpo}
      ${anotar ? '<button type="button" class="boton cont-ancho" data-accion="nuevas-ventas">+ Ventas de un día</button>' : ''}
      ${!abierto && !item.cierre ? '<p class="texto-suave cont-nota">Reabre el evento para anotar o corregir ventas.</p>' : ''}
    </section>`;
}

async function cambiarEstado() {
  const item = buscarItem(eventoId);
  const cerrar = sePuedeAnotar(item, datos.estados);
  datos.estados[item.id] = cerrar ? 'cerrado' : 'abierto';
  await guardarDatos();
  mensaje = cerrar
    ? `✓ Evento cerrado. Recuerda contar lo que sobró y corregir la bodega en Inventario${item.evento.cargaConfirmadaEn ? ' (la carga ya se descontó de la bodega)' : ''}.`
    : '✓ Evento reabierto: ya puedes anotar ventas y gastos.';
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
  mensaje = `✓ Gasto ${borrador.id ? 'corregido' : 'anotado'}: ${gasto.categoria} ${formatoPesos(gasto.monto)}`;
  volver();
}

async function borrarGasto() {
  datos.gastos = datos.gastos.filter((g) => g.id !== borrador.id);
  await guardarDatos();
  mensaje = '✓ Gasto borrado';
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
  for (const { insumoId, cantidad } of movimientos) bodega = await agregarStock(insumoId, cantidad);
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
    mensaje = `✓ Compra corregida: ${nombreInsumo(compra.insumoId)}`;
  } else {
    // Costo promedio entre lo que había en bodega (antes de sumar) y lo comprado.
    menu = await leerMenu();
    const insumo = menu.insumos.find((i) => i.id === compra.insumoId);
    const costoAntes = insumo.costo;
    insumo.costo = costoPromedio(bodega[compra.insumoId], costoAntes, compra.cantidad, compra.pagado);
    await guardarMenu(menu);
    datos.compras.push({ ...compra, id: crearId('compra') });
    mensaje = `✓ Compra anotada. Costo de ${insumo.nombre}: ${formatoCosto(costoAntes)} → ${formatoCosto(insumo.costo)} por ${insumo.unidad}`;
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
  mensaje = '✓ Compra borrada y descontada de la bodega';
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
  mensaje = `✓ Ventas del ${fechaCorta(venta.fecha)} guardadas`;
  volver();
}

async function borrarVentas() {
  datos.ventas = datos.ventas.filter((v) => v.id !== borrador.id);
  await guardarDatos();
  mensaje = '✓ Ventas del día borradas';
  volver();
}

function mostrarErrores() {
  raiz.querySelector('.cont-con-errores')?.scrollIntoView({ block: 'center' });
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
  mensaje = '✓ Respaldo descargado. Guárdalo en un lugar seguro (no en el repositorio).';
  dibujar();
}

function descargarExcel() {
  const filas = filasDelMes({
    mes, items, ventas: datos.ventas, compras: datos.compras, gastos: datos.gastos, idsOcultos: idsOcultos(),
    insumos: menu.insumos, productos: menu.productos, valorBodega: valorDeBodega(bodega, menu.insumos),
  });
  descargar(`contabilidad-${mes}.csv`, textoCsv(filas), 'text/csv;charset=utf-8');
  mensaje = `✓ Excel de ${nombreMes(mes)} descargado.`;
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
    raiz.querySelector('.cont-confirmar button')?.focus();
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

// ---------- Estilos (solo de la contabilidad, para no tocar css/estilos.css, que es compartido) ----------
// Se usa minmax(0, 1fr) y min-width: 0 para que nada se salga en celulares de 320 px.

const ESTILOS = `
  .cont {
    --cont-rojo: #b42318;
    --cont-rojo-fondo: #fff5f5;
    --cont-rojo-borde: #f1aeb5;
    --cont-verde: #1e5631;
    --cont-verde-fondo: #e6f4ea;
    --cont-amarillo-fondo: #fff8e1;
    --cont-amarillo-borde: #f0d48a;
  }
  .cont-mensaje {
    margin: 0 0 var(--espacio); padding: 10px 14px; border-radius: var(--radio); font-weight: 600;
    background: var(--cont-verde-fondo); color: var(--cont-verde); overflow-wrap: anywhere;
  }
  .cont-botones { display: flex; flex-wrap: wrap; gap: 8px; }
  .cont-botones .boton { flex: 1 1 140px; min-width: 0; }
  .cont-acciones { margin-bottom: var(--espacio); }
  .boton.cont-ancho, .boton.cont-volver { display: block; width: 100%; margin-top: 8px; }
  .boton.cont-volver { margin: 0 0 var(--espacio); }
  .cont-negativo { color: var(--cont-rojo); }
  .cont-falta { color: var(--cont-rojo); font-weight: 600; }
  .tarjeta .cont-nota { margin: 8px 0 0; font-size: 0.85rem; }
  .tarjeta .cont-ayuda {
    padding: 8px 10px; border-radius: 8px; background: var(--color-principal-suave); font-size: 0.9rem;
  }

  /* Mes y datos de ejemplo */
  .cont-mes { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 8px; align-items: center; }
  .cont-mes h2 { margin: 0; text-align: center; }
  .cont-flecha {
    height: 44px; border: none; border-radius: 8px; background: var(--color-principal-suave);
    color: var(--color-principal-oscuro); font: inherit; font-weight: 700; cursor: pointer;
  }
  .cont-interruptor { display: flex; gap: 10px; align-items: flex-start; margin-top: 12px; cursor: pointer; }
  .cont-interruptor input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--color-principal); }

  /* Balance y bodega: uno sobre otro en celular, lado a lado si hay ancho */
  .cont-resumen { display: grid; grid-template-columns: minmax(0, 1fr); }
  @media (min-width: 600px) {
    .cont-resumen { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: var(--espacio); }
  }
  .cont-cuenta { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 0; margin: 0; }
  .cont-cuenta dt { min-width: 0; overflow-wrap: anywhere; }
  .cont-cuenta dd { margin: 0; padding-left: 10px; text-align: right; white-space: nowrap; }
  .cont-total-fila { padding-top: 6px; border-top: 2px solid var(--color-borde); font-weight: 700; font-size: 1.1rem; }
  .cont-grande { margin: 0 0 6px; font-size: 1.5rem; font-weight: 700; }
  .cont-alerta {
    margin-top: 10px; padding: 10px 12px; border: 1px solid var(--cont-amarillo-borde); border-radius: var(--radio);
    background: var(--cont-amarillo-fondo); font-size: 0.9rem; overflow-wrap: anywhere;
  }
  .cont-alerta p { margin: 0 0 4px; }
  .cont-alerta ul { margin: 0 0 4px; padding-left: 1.25rem; }

  /* Listas */
  .tarjeta .cont-lista { list-style: none; margin: 0; padding: 0; }
  .cont-lista > li + li { border-top: 1px solid var(--color-borde); }
  .cont-fila-boton {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px;
    width: 100%; padding: 10px 2px; border: none; background: none;
    font: inherit; color: inherit; text-align: left; cursor: pointer;
  }
  .cont-fila-fija { cursor: default; }
  button.cont-fila-boton:active { background: var(--color-principal-suave); }
  .cont-fila-boton:focus-visible { outline: 3px solid var(--color-principal-oscuro); outline-offset: 2px; }
  .cont-nombre { font-weight: 600; overflow-wrap: anywhere; min-width: 0; }
  .cont-detalle { display: block; grid-column: 1 / -1; font-size: 0.85rem; font-weight: 400; color: var(--color-texto-suave); }
  .cont-cuenta .cont-detalle { grid-column: auto; }
  .cont-etiqueta {
    display: inline-block; margin: 2px 2px 0 0; padding: 0 6px; border-radius: 6px; font-size: 0.75rem; font-weight: 700;
    background: #eee; color: #444; white-space: nowrap;
  }
  .cont-etiqueta.cont-abierto { background: var(--cont-verde-fondo); color: var(--cont-verde); }
  .cont-etiqueta.cont-aviso { background: var(--cont-amarillo-fondo); color: #7a5a00; }
  .cont-lista-simple li { display: flex; justify-content: space-between; gap: 8px; padding: 8px 0; }
  .cont-lista-simple span { min-width: 0; overflow-wrap: anywhere; }
  .cont-lista-simple strong { white-space: nowrap; }

  /* Formularios */
  .cont-campo { display: block; margin-bottom: 12px; font-size: 0.9rem; font-weight: 600; }
  .cont-campo input, .cont-campo select, .cont-fila-unidades input {
    display: block; width: 100%; min-width: 0; min-height: 44px; margin-top: 4px; padding: 8px 10px;
    border: 1px solid var(--color-borde); border-radius: 8px; background: #fff;
    font: inherit; font-weight: 400; color: inherit;
  }
  .cont-dos-campos { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .cont-dos-campos .cont-campo { display: flex; flex-direction: column; justify-content: flex-end; }
  .cont-fila-unidades {
    display: grid; grid-template-columns: minmax(0, 1fr) 84px; gap: 8px; align-items: center; padding: 8px 0;
  }
  .cont-fila-unidades input { margin: 0; text-align: right; }
  .tarjeta .cont-total { margin: 12px 0 0; padding: 10px 12px; border-radius: 8px; background: var(--color-principal-suave); }

  /* Errores y confirmaciones */
  .cont-con-errores { border-color: var(--cont-rojo-borde); background: var(--cont-rojo-fondo); }
  .cont-con-errores h2 { color: var(--cont-rojo); }
  .tarjeta .cont-errores { margin: 0; padding-left: 1.25rem; overflow-wrap: anywhere; }
  .cont-confirmar {
    padding: 12px; border: 2px solid var(--cont-rojo-borde); border-radius: var(--radio); background: var(--cont-rojo-fondo);
  }
  .cont-confirmar p { font-weight: 600; overflow-wrap: anywhere; }
  .boton.cont-peligro { background: var(--cont-rojo); }
  .boton.cont-boton-borrar { width: 100%; background: var(--cont-rojo-fondo); color: var(--cont-rojo); }
`;
