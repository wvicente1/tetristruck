// "Cuánto llevar": la sugerencia de carga de un evento. Es una tarjeta de la pantalla del evento (calendario.js).
// Responsable: Vicente (Persona 2).
//
// Muestra cuánto llevar de cada producto según el modelo newsvendor (js/logica/newsvendor.js) y deja que el
// dueño elija otra cantidad. Al tocar "Sugerido" se explica de dónde sale el número, y en "Ver insumos" está
// la lista "necesitas / tienes / comprar". Al guardar, el evento recibe:
//   carga: {
//     productos: [{ productoId, sugerido, elegido }],
//     sugerida:  [{ insumoId, cantidad }],   // insumos para lo sugerido
//     elegida:   [{ insumoId, cantidad }],   // insumos para lo elegido (de aquí parte "confirmar carga")
//   }
// y también su lista de compras (evento.compras, ver js/logica/compras.js).
//
// Cuando la carga se confirma en Inventario, los insumos ya salieron de la bodega: aquí solo se
// puede mirar. Para cambiarla, primero hay que deshacerla en Inventario.
//
// Productos e insumos salen del Menú y los tipos de evento de Ajustes (Simon). El historial son los
// eventos cerrados en Caja (Matias) más los simulados (js/logica/historial.js).

import { leerEvento, leerEventos, guardarEvento, leerMenu, leerNegocio, leerBodega } from '../datos.js';
import {
  sugerirCarga, eventosParecidos, insumosNecesarios, listaDeCarga, revisarElegido, MINIMO_EVENTOS_PARECIDOS,
} from '../logica/newsvendor.js';
import { listaDeCompras, actualizarCompras, conFormaDeCompra } from '../logica/compras.js';
import { reservado, disponible, otrosEventos } from '../logica/reservas.js';
import { historialParaAprender, contarOrigen } from '../logica/historial.js';
import { duracionEnHoras, separarPorMenu, fechaComoTexto } from '../logica/eventos.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { cargaConfirmada } from '../logica/inventario.js';
import { abrirCuadro } from '../ayuda.js';
import { icono } from '../iconos.js';
import { dibujoProducto } from './caja-dibujos.js';
import { textoNoSeGuardo } from './aviso-error.js';
import {
  formatoPesos, formatoCantidad, formatoPorcentaje, escaparHtml, limpiarEntero, TEXTO_REVISAR,
} from './calendario-ayudantes.js';

let zona = null;        // donde se dibuja esta pantalla
let evento = null;      // el evento planificado
let sugerencia = null;  // resultado de sugerirCarga
let elegidos = {};      // { productoId: texto escrito por el dueño }
let productos = [];     // los del Menú
let insumos = [];       // los de Inventario
let bodega = {};        // { insumoId: cantidad } que hay en bodega y este evento puede usar
let reservas = {};      // { insumoId: cantidad } que hay en bodega, pero es para otros eventos
let guardando = false;  // mientras se guarda, un segundo toque no hace nada
let historial = [];     // eventos cerrados y simulados, para comparar
let borrados = [];      // productos del evento que ya no están en el Menú
let porRevisar = '';    // por qué hay que revisar la carga guardada (ver porQueRevisarCarga)
let mensaje = null;     // { texto, tono }: tono "" (bien), "mal" u "ojo"
let alGuardar = () => {};

function buscar(lista, id) {
  return lista.find((elemento) => elemento.id === id);
}

// ---------- Cálculos con lo elegido ----------

// Revisión de lo escrito en "Llevar" para un producto: { unidades, problema, aviso }.
function revision(productoId) {
  const { unidades: sugerido } = sugerencia.productos.find((s) => s.productoId === productoId);
  return revisarElegido(elegidos[productoId], sugerido);
}

// Unidades elegidas de cada producto. Mientras una cantidad esté mal escrita, cuenta como 0
// en la lista de insumos (igual no se deja guardar).
function unidadesElegidas() {
  return sugerencia.productos.map(({ productoId }) => {
    const { unidades, problema } = revision(productoId);
    return { productoId, unidades: problema ? 0 : unidades };
  });
}

// Lo que impide guardar: cantidades mal escritas o no llevar nada.
function problemasAlGuardar() {
  const conProblema = sugerencia.productos.filter(({ productoId }) => revision(productoId).problema);
  if (conProblema.length > 0) return 'Revisa las cantidades marcadas en rojo antes de guardar.';
  if (unidadesElegidas().every(({ unidades }) => unidades === 0)) return 'Elige llevar al menos un producto.';
  return '';
}

// ¿Hay algo que guardar? No, si la carga guardada es igual a lo que se ve.
function faltaGuardar() {
  if (!evento.carga || porRevisar) return true;
  const guardados = elegidosAlPartir();
  return Object.keys(guardados).some((id) => guardados[id] !== elegidos[id]);
}

function listaElegida() {
  return listaDeCarga(insumosNecesarios(unidadesElegidas(), productos, insumos), insumos, bodega);
}

// [{ insumoId, necesitas }] → [{ insumoId, cantidad }] (formato que se guarda en el evento)
function comoCarga(lista) {
  return lista.map(({ insumoId, necesitas }) => ({ insumoId, cantidad: necesitas }));
}

// Lo que este evento puede usar de la bodega: lo que hay, menos lo que es para otros eventos.
function repartirBodega(enBodega, eventos) {
  reservas = reservado(otrosEventos(evento, eventos), fechaComoTexto());
  bodega = disponible(enBodega, reservas);
}

// Devuelve si se guardó.
async function guardarCarga() {
  const problemas = problemasAlGuardar();
  mensaje = problemas ? { texto: problemas, tono: 'mal' } : null;
  if (problemas) return false;
  // Se lee de nuevo justo antes de guardar: el evento o la bodega pueden haber cambiado en otra
  // ventana, y guardar la copia de esta pantalla borraría esos cambios (ej.: el stock inicial).
  const actual = await leerEvento(evento.id);
  if (!actual) {
    mensaje = { texto: 'Este evento ya no existe: se eliminó en otra ventana.', tono: 'mal' };
    return false;
  }
  evento = actual;
  repartirBodega(await leerBodega(), await leerEventos());
  if (cargaConfirmada(evento)) {
    elegidos = elegidosAlPartir();
    mensaje = { texto: 'No se guardó: la carga de este evento ya se confirmó en Inventario.', tono: 'mal' };
    return false;
  }
  const productosCarga = sugerencia.productos.map(({ productoId, unidades }, i) => ({
    productoId, sugerido: unidades, elegido: unidadesElegidas()[i].unidades,
  }));
  const carga = {
    productos: productosCarga,
    sugerida: comoCarga(sugerencia.insumos),
    elegida: comoCarga(listaElegida()),
  };
  // Lo que ya se compró se conserva; lo pendiente se vuelve a calcular con lo elegido ahora.
  const compras = actualizarCompras(evento.compras, listaDeCompras(carga.elegida, insumos, bodega));
  evento = await guardarEvento({ ...evento, carga, compras });
  porRevisar = '';
  return true;
}

// ---------- Explicación de cada número ----------

function lista3(numeros) {
  const redondeados = numeros.map((n) => Math.round(n));
  return redondeados.length > 1
    ? `${redondeados.slice(0, -1).join(', ')} y ${redondeados.at(-1)}`
    : String(redondeados[0] ?? '');
}

// 14.76 → "14,8" (para mostrar los rangos repartidos, que no son enteros)
function unDecimal(numero) {
  return numero.toLocaleString('es-CL', { maximumFractionDigits: 1 });
}

// "3 de ejemplo": cuántos de los eventos parecidos que tenían este producto son simulados.
function textoDeEjemplo(productoId) {
  const usados = eventosParecidos(evento, historial)
    .filter((registro) => registro.evento.productos.some((p) => p.productoId === productoId));
  const { reales, deEjemplo } = contarOrigen(usados);
  if (deEjemplo === 0) return '';
  return reales === 0 ? ' (de ejemplo)' : ` (${deEjemplo} de ejemplo)`;
}

function explicacionCorta(s) {
  if (s.metodo === 'historial') return `Según ${s.escenarios.length} eventos parecidos${textoDeEjemplo(s.productoId)}`;
  if (s.metodo === 'rango' && s.rango.origen === 'producto') return `Según tu rango de ${s.rango.min} a ${s.rango.max}`;
  if (s.metodo === 'rango') return 'Según lo que vendes en total';
  return 'Sin datos: escribe cuánto llevar';
}

// Explicación cuando se reparte lo que el dueño vende en total en ese tipo de evento.
function explicacionTotal(s, costos) {
  const { min, max, ventasMin, ventasMax } = s.rango;
  const popularidad = buscar(productos, s.productoId).popularidad ?? 'normal';
  const parecidos = s.escenarios.length === 1 ? 'evento parecido' : 'eventos parecidos';
  return `
    <ul>
      <li>Hay ${s.escenarios.length} ${parecidos}; se necesitan ${MINIMO_EVENTOS_PARECIDOS}. Por eso se usa lo que
        dijiste que vendes en total en un evento de este tipo: de <strong>${formatoPesos(ventasMin)}</strong> a
        <strong>${formatoPesos(ventasMax)}</strong>.</li>
      <li>Ese total se reparte entre los productos del evento según cuánto se vende cada uno
        (mucho = 3, normal = 2, poco = 1) y su precio. Este se vende "${escaparHtml(popularidad)}": le tocan de
        <strong>${unDecimal(min)}</strong> a <strong>${unDecimal(max)}</strong> unidades.</li>
      ${costos}
      <li>${unDecimal(min)} + ${formatoPorcentaje(s.fraccion)} × (${unDecimal(max)} − ${unDecimal(min)}),
        redondeado hacia arriba = <strong>${s.unidades}</strong>.</li>
    </ul>`;
}

function explicacionLarga(s) {
  const horas = duracionEnHoras(evento);
  const costos = s.co === 0
    ? `<li>Si falta uno, dejas de ganar ${formatoPesos(s.cu)}. Si sobra, <strong>no se pierde nada</strong>: sus insumos sirven para el próximo evento. Por eso conviene llevar el caso más alto.</li>`
    : `<li>Si falta uno, dejas de ganar <strong>${formatoPesos(s.cu)}</strong> (precio − costo). Si sobra uno, pierdes <strong>${formatoPesos(s.co)}</strong> (lo que se bota).</li>
       <li>Fracción crítica = ${formatoPesos(s.cu)} / (${formatoPesos(s.cu)} + ${formatoPesos(s.co)}) = <strong>${formatoPorcentaje(s.fraccion)}</strong>.</li>`;
  if (s.metodo === 'historial') {
    return `
      <ul>
        <li>Demanda real en los ${s.escenarios.length} eventos parecidos, llevada a ${unDecimal(horas)} horas: <strong>${lista3(s.escenarios)}</strong> unidades (incluye lo que faltó cuando se agotó).</li>
        ${costos}
        <li>Se lleva la cantidad que alcanza en el ${formatoPorcentaje(s.fraccion)} de esos casos: <strong>${s.unidades}</strong>.</li>
      </ul>`;
  }
  if (s.metodo === 'rango' && s.rango.origen === 'total') return explicacionTotal(s, costos);
  if (s.metodo === 'rango') {
    return `
      <ul>
        <li>Hay ${s.escenarios.length} ${s.escenarios.length === 1 ? 'evento parecido' : 'eventos parecidos'}; se necesitan ${MINIMO_EVENTOS_PARECIDOS}. Por eso se usa el rango que diste: de ${s.rango.min} a ${s.rango.max}.</li>
        ${costos}
        <li>${s.rango.min} + ${formatoPorcentaje(s.fraccion)} × (${s.rango.max} − ${s.rango.min}) = <strong>${s.unidades}</strong>.</li>
      </ul>`;
  }
  return '<p>No hay eventos parecidos ni ventas del dueño para este tipo de evento.</p>';
}

// ---------- Pantalla ----------

// Aviso bajo un producto: en rojo si impide guardar, en amarillo si solo pide revisar.
function textoRevision(productoId) {
  const { problema, aviso } = revision(productoId);
  if (problema) return `<p class="mal">${problema}</p>`;
  if (aviso) return `<p class="carga-aviso">${aviso}</p>`;
  return '';
}

function dibujarProducto(s) {
  const producto = buscar(productos, s.productoId);
  const id = escaparHtml(s.productoId);
  const nombre = escaparHtml(producto.nombre);
  const cantidad = cargaConfirmada(evento) ? `<strong class="carga-fija">${escaparHtml(elegidos[s.productoId])}</strong>` : `
        <div class="cantidad">
          <button type="button" data-carga="menos" data-id="${id}" aria-label="Llevar uno menos de ${nombre}">${icono('menos')}</button>
          <input type="text" inputmode="numeric" maxlength="6" data-elegido="${id}" value="${escaparHtml(elegidos[s.productoId])}"
            aria-label="Unidades de ${nombre} que vas a llevar" aria-invalid="${Boolean(revision(s.productoId).problema)}">
          <button type="button" data-carga="mas" data-id="${id}" aria-label="Llevar uno más de ${nombre}">${icono('mas')}</button>
        </div>`;
  return `
    <li>
      <div class="fila">
        <span class="carga-dibujo" aria-hidden="true">${dibujoProducto(producto) ?? icono('menu')}</span>
        <div class="fila-texto"><strong>${nombre}</strong>
          <button type="button" class="boton-texto carga-porque" data-carga="porque" data-id="${id}">${s.metodo === 'sin datos' ? 'Sin sugerencia' : `Sugerido: ${s.unidades}`}${icono('ayuda')}</button></div>
        ${cantidad}
      </div>
      <div class="carga-revision" data-revision="${id}">${textoRevision(s.productoId)}</div>
    </li>`;
}

// Cuadro que explica de dónde sale el número sugerido de un producto.
function explicar(productoId) {
  const s = sugerencia.productos.find((otro) => otro.productoId === productoId);
  abrirCuadro(s.metodo === 'sin datos' ? 'Sin sugerencia' : `¿Por qué ${s.unidades}?`, `
    <p class="texto-suave">${escaparHtml(buscar(productos, productoId).nombre)} · ${explicacionCorta(s)}</p>
    <div class="carga-explicacion">${explicacionLarga(s)}</div>`);
}

function textoComprar(fila) {
  if (fila.comprar === 0) return '<span class="bien">Alcanza</span>';
  return `Comprar ${fila.unidadesDeCompra} × ${escaparHtml(buscar(insumos, fila.insumoId).compra.nombre)}`;
}

// "tienes 0 g (5.000 g son para otros eventos)"
function textoTienes(fila, insumo) {
  const deOtros = reservas[fila.insumoId] ?? 0;
  const nota = deOtros > 0 ? ` (${formatoCantidad(deOtros, insumo.unidad)} son para otros eventos)` : '';
  return `tienes ${formatoCantidad(fila.tienes, insumo.unidad)}${nota}`;
}

// Cuadro con los insumos de lo que se va a llevar: cuánto se necesita, cuánto hay y cuánto comprar.
function verInsumos() {
  const filas = listaElegida().map((fila) => {
    const insumo = buscar(insumos, fila.insumoId);
    return `
      <li class="fila">
        <span class="fila-texto"><strong>${escaparHtml(insumo.nombre)}</strong>
          <small>Necesitas ${escaparHtml(formatoCantidad(fila.necesitas, insumo.unidad))} · ${escaparHtml(textoTienes(fila, insumo))}</small></span>
        <span class="carga-comprar">${textoComprar(fila)}</span>
      </li>`;
  });
  abrirCuadro('Insumos', filas.length > 0 ? `<ul class="lista carga-insumos">${filas.join('')}</ul>` : '<p class="texto-suave">No hay nada que llevar todavía.</p>');
}

// Con la carga confirmada: lo que subió de verdad al camión.
function verLoQueSubio() {
  const filas = Object.entries(evento.stockInicial ?? {}).filter(([, cantidad]) => cantidad > 0).map(([insumoId, cantidad]) => {
    const insumo = buscar(insumos, insumoId);
    return `<li class="fila"><span class="fila-texto"><strong>${escaparHtml(insumo?.nombre ?? insumoId)}</strong></span>
      <span class="fila-monto">${escaparHtml(formatoCantidad(cantidad, insumo?.unidad ?? ''))}</span></li>`;
  });
  abrirCuadro('Lo que subió al camión', `<ul class="lista carga-insumos">${filas.join('')}</ul>`);
}

function dibujarAvisoBorrados() {
  if (borrados.length === 0) return '';
  const uno = borrados.length === 1;
  return `<p class="mensaje ojo" role="status">${uno ? 'Un producto ya no está' : `${borrados.length} productos ya no están`} en el Menú y no
    ${uno ? 'entra' : 'entran'} en la carga: ${escaparHtml(borrados.map(({ productoId }) => productoId).join(', '))}. Quítalo${uno ? '' : 's'} al editar el evento.</p>`;
}

function dibujarMensaje() {
  return mensaje ? `<p class="mensaje ${mensaje.tono ?? ''}" role="status">${escaparHtml(mensaje.texto)}</p>` : '';
}

// Abajo de los productos: cuánto cuesta lo que falta comprar y los botones. Cambia al escribir una cantidad.
function dibujarPie() {
  if (cargaConfirmada(evento)) {
    return `
      <p class="texto-suave">Para cambiarla, deshazla en Inventario → Cargar camión.</p>
      <div class="carga-botones"><button type="button" class="boton boton-secundario" data-carga="subio">Ver lo que subió</button>
        <a class="boton boton-secundario" href="#inventario" data-inventario="carga" data-id="${escaparHtml(evento.id)}">Ir a Inventario</a></div>`;
  }
  const compra = listaElegida().reduce((suma, fila) => suma + fila.comprar * buscar(insumos, fila.insumoId).costo, 0);
  const cambiado = sugerencia.productos.some(({ productoId, unidades }) => elegidos[productoId] !== String(unidades));
  return `
    <div class="cabecera carga-costo"><span>${compra > 0 ? `Falta comprar unos <strong>${formatoPesos(compra)}</strong>` : 'Alcanza con tu bodega'}</span>
      <button type="button" class="boton-texto" data-carga="insumos">Ver insumos</button></div>
    ${faltaGuardar() ? '<button type="button" class="boton ancho carga-guardar" data-carga="guardar">Guardar carga</button>' : ''}
    ${cambiado ? '<button type="button" class="boton-texto" data-carga="restaurar">Volver a lo sugerido</button>' : ''}`;
}

function etiquetaDeEstado() {
  if (cargaConfirmada(evento)) return '<span class="etiqueta bien">Camión cargado</span>';
  return evento.carga && !faltaGuardar() ? '<span class="etiqueta bien">Guardada</span>' : '';
}

function dibujar() {
  zona.innerHTML = `
    <section class="tarjeta">
      <div class="cabecera"><h2>Cuánto llevar</h2><span data-estado>${etiquetaDeEstado()}</span></div>
      ${dibujarMensaje()}
      ${dibujarAvisoBorrados()}
      <ul class="lista">${sugerencia.productos.map(dibujarProducto).join('')}</ul>
      <div class="carga-pie" data-pie>${dibujarPie()}</div>
    </section>`;
}

// ---------- Escuchar ----------

async function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-carga]');
  if (!boton) return;
  const { carga: accion, id } = boton.dataset;
  if (accion === 'porque') explicar(id);
  if (accion === 'insumos') verInsumos();
  if (accion === 'subio') verLoQueSubio();
  if (accion === 'mas' || accion === 'menos') sumar(id, accion === 'mas' ? 1 : -1);
  if (accion === 'restaurar') {
    elegidos = Object.fromEntries(sugerencia.productos.map(({ productoId, unidades }) => [productoId, String(unidades)]));
    mensaje = null;
    dibujar();
  }
  if (accion === 'guardar') await tocarGuardar();
}

async function tocarGuardar() {
  if (guardando) return;
  guardando = true;
  let listo = false;
  try {
    listo = await guardarCarga();
  } catch (error) {
    console.error('No se pudo guardar la carga:', error);
    mensaje = { texto: textoNoSeGuardo(error), tono: 'mal' };
  } finally {
    guardando = false;
  }
  dibujar();
  if (listo) {
    await alGuardar(evento);
    return;
  }
  // Si algo quedó mal escrito, se lleva el cursor al primer campo en rojo; si no, al aviso.
  const primeroConProblema = zona.querySelector('input[aria-invalid="true"]');
  if (primeroConProblema) primeroConProblema.focus();
  else zona.querySelector('.mensaje')?.scrollIntoView({ block: 'center' });
}

function sumar(id, cuanto) {
  const { unidades } = revision(id);
  const campo = zona.querySelector(`[data-elegido="${CSS.escape(id)}"]`);
  campo.value = String(Math.max(0, (Number.isFinite(unidades) ? unidades : 0) + cuanto));
  alCambiarCantidad(campo);
}

// Al escribir en "Llevar" quedan solo números enteros: sin "-", letras ni ceros al inicio.
function dejarSoloEntero(campo) {
  const limpio = limpiarEntero(campo.value);
  if (limpio !== campo.value) campo.value = limpio;
}

// Al cambiar una cantidad se actualiza solo lo que depende de ella (para no perder el cursor).
function alCambiarCantidad(campo) {
  const id = campo.dataset.elegido;
  elegidos[id] = campo.value;
  campo.setAttribute('aria-invalid', String(Boolean(revision(id).problema)));
  zona.querySelector(`[data-revision="${CSS.escape(id)}"]`).innerHTML = textoRevision(id);
  dibujarLoQueCambia();
}

function dibujarLoQueCambia() {
  zona.querySelector('[data-pie]').innerHTML = dibujarPie();
  zona.querySelector('[data-estado]').innerHTML = etiquetaDeEstado();
}

function alEscribir({ target: campo }) {
  if (!campo.dataset.elegido) return;
  dejarSoloEntero(campo);
  alCambiarCantidad(campo);
}

// Si ya se había guardado una carga, se parte de lo elegido esa vez; si no, de lo sugerido.
function elegidosAlPartir() {
  const guardados = Object.fromEntries((evento.carga?.productos ?? []).map((p) => [p.productoId, p.elegido]));
  return Object.fromEntries(sugerencia.productos.map(({ productoId, unidades }) =>
    [productoId, String(guardados[productoId] ?? unidades)]));
}

// Después de una compra la bodega cambió: se vuelve a calcular lo que falta comprar, sin perder lo escrito.
export async function ponerAlDiaLaBodega() {
  const [enBodega, eventos, actual] = await Promise.all([leerBodega(), leerEventos(), leerEvento(evento.id)]);
  evento = actual ?? evento;
  repartirBodega(enBodega, eventos);
  dibujarLoQueCambia();
}

// Dibuja la tarjeta dentro de "contenedor". "revisar": por qué hay que revisar la carga guardada, o "".
// "alGuardar(evento)" se llama cuando la carga ya se guardó.
export async function mostrarCarga(contenedor, eventoPlanificado, { revisar = '', alGuardar: avisar = () => {} } = {}) {
  evento = eventoPlanificado;
  alGuardar = avisar;
  porRevisar = revisar;
  mensaje = revisar ? { texto: `${TEXTO_REVISAR[revisar]}. Revisa las cantidades y guarda la carga otra vez.`, tono: 'ojo' } : null;
  const [menu, negocio, enBodega, eventos] = await Promise.all([
    leerMenu(), leerNegocio(), leerBodega(), leerEventos(),
  ]);
  historial = historialParaAprender(eventos, eventosPasados);
  productos = menu.productos;
  insumos = conFormaDeCompra(menu.insumos);
  repartirBodega(enBodega, eventos);
  // Un producto borrado del Menú ya no tiene receta ni costo: queda fuera de la sugerencia.
  const separados = separarPorMenu(evento.productos, productos);
  borrados = separados.borrados;
  sugerencia = sugerirCarga({
    evento: { ...evento, productos: separados.vigentes }, historial, productos, insumos, negocio, bodega,
  });
  elegidos = elegidosAlPartir();

  contenedor.innerHTML = '';
  zona = document.createElement('div');
  zona.className = 'carga';
  zona.addEventListener('click', alHacerClic);
  zona.addEventListener('input', alEscribir);
  contenedor.appendChild(zona);
  dibujar();
}

// Estilos de esta tarjeta (los usa calendario.js dentro de su <style>).
export const ESTILOS_CARGA = `
  .carga-dibujo { flex: none; display: grid; place-items: center; width: 44px; color: var(--color-texto-suave); }
  .carga-dibujo svg:not(.icono) { width: 44px; height: 36px; }
  .carga .fila { gap: 10px; }
  .carga .carga-porque { min-height: 32px; color: var(--color-texto-suave); font-size: 0.85rem; font-weight: 500; }
  .carga-porque .icono { width: 15px; height: 15px; }
  .carga-fija { font-size: 1.15rem; }
  .tarjeta .carga-revision p { margin: 0 0 8px; font-size: 0.85rem; font-weight: 600; text-align: right; }
  .carga-aviso { color: var(--color-ojo); }
  .carga-pie { margin-top: 6px; padding-top: 10px; border-top: 1px solid var(--color-borde); }
  .carga .carga-costo { margin: 0; }
  .carga-botones { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .carga-botones .boton { flex: 1 1 140px; padding: 0 12px; }
  .carga-guardar { margin: 6px 0 4px; }
  .carga-explicacion ul { margin: 10px 0 0; padding-left: 1.1rem; }
  .carga-explicacion li { margin-bottom: 8px; }
  .carga-insumos { margin: 0; padding: 0; list-style: none; }
  .carga-comprar { flex: none; max-width: 42%; font-size: 0.9rem; font-weight: 600; text-align: right; }
  @media (max-width: 379px) { .carga-dibujo { display: none; } }
`;
