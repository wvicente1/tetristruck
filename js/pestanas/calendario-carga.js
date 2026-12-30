// Sugerencia de carga de un evento (se abre desde el Calendario).
// Responsable: Vicente (Persona 2).
//
// Muestra cuánto llevar de cada producto según el modelo newsvendor (js/logica/newsvendor.js),
// explica de dónde sale cada número, deja que el dueño elija otra cantidad y arma la lista de
// insumos "necesitas / tienes / comprar". Al guardar, el evento recibe:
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
import { reservado, disponible, otrosEventos, porQueRevisarCarga } from '../logica/reservas.js';
import { historialParaAprender, contarOrigen } from '../logica/historial.js';
import { duracionEnHoras, textoHorario, separarPorMenu, fechaComoTexto } from '../logica/eventos.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { cargaConfirmada } from '../logica/inventario.js';
import { textoNoSeGuardo } from './aviso-error.js';
import {
  formatoPesos, formatoCantidad, formatoPorcentaje, escaparHtml, partesDeFecha, limpiarEntero, TEXTO_REVISAR,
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
let mensaje = '';
let volver = () => {};
let irACompras = () => {};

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
  if (conProblema.length > 0) return '⚠️ Revisa las cantidades marcadas en rojo antes de guardar.';
  if (unidadesElegidas().every(({ unidades }) => unidades === 0)) return '⚠️ Elige llevar al menos un producto.';
  return '';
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

async function guardarCarga() {
  mensaje = problemasAlGuardar();
  if (mensaje) return;
  // Se lee de nuevo justo antes de guardar: el evento o la bodega pueden haber cambiado en otra
  // ventana, y guardar la copia de esta pantalla borraría esos cambios (ej.: el stock inicial).
  const actual = await leerEvento(evento.id);
  if (!actual) {
    mensaje = '⚠️ Este evento ya no existe: se eliminó en otra ventana.';
    return;
  }
  evento = actual;
  repartirBodega(await leerBodega(), await leerEventos());
  if (cargaConfirmada(evento)) {
    elegidos = elegidosAlPartir();
    mensaje = '⚠️ No se guardó: la carga de este evento ya se confirmó en Inventario.';
    return;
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
  mensaje = '✓ Carga guardada. La lista de compras quedó lista.';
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

// Aviso bajo un producto: en rojo si impide guardar, en naranjo si solo pide revisar.
function textoRevision(productoId) {
  const { problema, aviso } = revision(productoId);
  if (problema) return `<p class="carga-problema">${problema}</p>`;
  if (aviso) return `<p class="carga-aviso">${aviso}</p>`;
  return '';
}

function dibujarProducto(s) {
  const confirmada = cargaConfirmada(evento);
  const producto = buscar(productos, s.productoId);
  const conProblema = Boolean(revision(s.productoId).problema);
  return `
    <li class="carga-producto">
      <div class="carga-producto-fila">
        <div class="carga-producto-nombre">
          <strong>${escaparHtml(producto.nombre)}</strong>
          <small class="texto-suave">${explicacionCorta(s)}</small>
        </div>
        <div class="carga-numero">
          <small>Sugerido</small>
          <strong>${s.unidades}</strong>
        </div>
        <label class="carga-numero carga-elegido">
          <small>Llevar</small>
          <input type="text" inputmode="numeric" maxlength="6"
            data-elegido="${escaparHtml(s.productoId)}" value="${escaparHtml(elegidos[s.productoId])}"
            aria-label="Unidades de ${escaparHtml(producto.nombre)} que vas a llevar" aria-invalid="${conProblema}" ${confirmada ? 'disabled' : ''}>
        </label>
      </div>
      <div data-revision="${escaparHtml(s.productoId)}">${textoRevision(s.productoId)}</div>
      <details class="carga-porque">
        <summary>¿Por qué ${s.unidades}?</summary>
        ${explicacionLarga(s)}
      </details>
    </li>`;
}

function textoComprar(fila) {
  const insumo = buscar(insumos, fila.insumoId);
  if (fila.comprar === 0) return '<span class="carga-alcanza">✓ Alcanza con la bodega</span>';
  return `<span class="carga-comprar">Comprar ${fila.unidadesDeCompra} × ${escaparHtml(insumo.compra.nombre)}</span>`;
}

// "tienes 0 g (5.000 g son para otros eventos)"
function textoTienes(fila, insumo) {
  const deOtros = reservas[fila.insumoId] ?? 0;
  const nota = deOtros > 0 ? ` (${formatoCantidad(deOtros, insumo.unidad)} son para otros eventos)` : '';
  return `tienes ${formatoCantidad(fila.tienes, insumo.unidad)}${nota}`;
}

function dibujarInsumos() {
  const lista = listaElegida();
  if (lista.length === 0) return '<p class="texto-suave">No hay nada que llevar todavía.</p>';
  const costoCompra = lista.reduce((suma, fila) => suma + fila.comprar * buscar(insumos, fila.insumoId).costo, 0);
  const filas = lista.map((fila) => {
    const insumo = buscar(insumos, fila.insumoId);
    return `
      <li class="carga-insumo">
        <strong>${escaparHtml(insumo.nombre)}</strong>
        <span class="texto-suave">Necesitas ${escaparHtml(formatoCantidad(fila.necesitas, insumo.unidad))} · ${escaparHtml(textoTienes(fila, insumo))}</span>
        ${textoComprar(fila)}
      </li>`;
  }).join('');
  return `
    <p class="carga-total">Compra estimada: <strong>${formatoPesos(costoCompra)}</strong></p>
    <ul class="carga-lista">${filas}</ul>`;
}

// Con la carga confirmada se muestra lo que subió de verdad al camión, no lo que falta comprar.
function dibujarLoQueSubio() {
  const filas = Object.entries(evento.stockInicial ?? {}).filter(([, cantidad]) => cantidad > 0);
  return `
    <section class="tarjeta">
      <h2>Lo que subió al camión</h2>
      <ul class="carga-lista">${filas.map(([insumoId, cantidad]) => {
        const insumo = buscar(insumos, insumoId);
        return `
          <li class="carga-insumo carga-subio">
            <strong>${escaparHtml(insumo?.nombre ?? insumoId)}</strong>
            <span>${formatoCantidad(cantidad, escaparHtml(insumo?.unidad ?? ''))}</span>
          </li>`;
      }).join('')}</ul>
    </section>`;
}

function dibujarAvisoBorrados() {
  if (borrados.length === 0) return '';
  const uno = borrados.length === 1;
  return `
    <div class="cal-mensaje cal-mensaje-error" role="status">
      <p>⚠️ ${uno ? 'Un producto' : `${borrados.length} productos`} de este evento ya no ${uno ? 'está' : 'están'} en el Menú
        y no ${uno ? 'entra' : 'entran'} en la sugerencia: ${escaparHtml(borrados.map(({ productoId }) => productoId).join(', '))}.
        Puedes ${uno ? 'quitarlo' : 'quitarlos'} con "Editar" en el evento.</p>
    </div>`;
}

function dibujarAvisoConfirmada() {
  return `
    <section class="tarjeta carga-confirmada">
      <h2>🚚 Carga confirmada</h2>
      <p>Los insumos ya salieron de la bodega, por eso aquí no se puede cambiar. Para corregirla,
        primero deshazla en Inventario → Cargar camión.</p>
      <a class="boton boton-secundario carga-ir-inventario" href="#inventario">Ir a Inventario</a>
    </section>`;
}

function dibujarMensaje() {
  if (!mensaje) return '';
  const botonCompras = evento.carga && mensaje.startsWith('✓')
    ? '<button class="boton carga-ir-compras" data-carga="compras">🛒 Ver lista de compras</button>'
    : '';
  const error = mensaje.startsWith('⚠️') ? 'cal-mensaje-error' : '';
  return `<div class="cal-mensaje ${error}" role="status"><p>${mensaje}</p>${botonCompras}</div>`;
}

function dibujar() {
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const confirmada = cargaConfirmada(evento);
  zona.innerHTML = `
    ${dibujarMensaje()}
    ${dibujarAvisoBorrados()}
    <section class="tarjeta">
      <button class="boton boton-secundario carga-volver" data-carga="volver">← Volver a eventos</button>
      <h2>Sugerencia de carga</h2>
      <p><strong>${escaparHtml(evento.tipo)}</strong> · ${semana} ${dia} ${mes} · ${escaparHtml(textoHorario(evento))}
        · asistencia ${escaparHtml(evento.asistencia)}</p>
      <p class="texto-suave">Cuánto llevar de cada producto para no quedarte corto ni botar de más.
        ${confirmada ? '' : 'Puedes cambiar la cantidad en "Llevar".'}</p>
    </section>
    ${confirmada ? dibujarAvisoConfirmada() : ''}
    <section class="tarjeta">
      <h2>Productos</h2>
      <ul class="carga-lista">${sugerencia.productos.map(dibujarProducto).join('')}</ul>
      ${confirmada ? '' : '<button class="boton boton-secundario carga-restaurar" data-carga="restaurar">Volver a lo sugerido</button>'}
    </section>
    ${confirmada ? dibujarLoQueSubio() : `
    <section class="tarjeta">
      <h2>Insumos</h2>
      <p class="texto-suave">Según lo que vas a llevar. Se resta lo que hay en bodega y se redondea a como se compra.</p>
      <div id="carga-insumos">${dibujarInsumos()}</div>
    </section>
    <div class="cal-botones">
      <button class="boton" data-carga="guardar">Guardar carga</button>
    </div>`}`;
}

// ---------- Escuchar ----------

async function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-carga]');
  if (!boton) return;
  const accion = boton.dataset.carga;
  if (accion === 'volver') {
    volver();
    return;
  }
  if (accion === 'compras') {
    irACompras(evento);
    return;
  }
  if (accion === 'restaurar') {
    elegidos = Object.fromEntries(sugerencia.productos.map(({ productoId, unidades }) => [productoId, String(unidades)]));
    mensaje = '';
  }
  if (accion === 'guardar') {
    if (guardando) return;
    guardando = true;
    try {
      await guardarCarga();
    } catch (error) {
      console.error('No se pudo guardar la carga:', error);
      mensaje = `⚠️ ${escaparHtml(textoNoSeGuardo(error))}`;
    } finally {
      guardando = false;
    }
  }
  dibujar();
  if (accion !== 'guardar') return;
  // Si algo quedó mal escrito, se lleva el cursor al primer campo en rojo.
  const primeroConProblema = zona.querySelector('input[aria-invalid="true"]');
  if (primeroConProblema) primeroConProblema.focus();
  else document.getElementById('contenido')?.scrollTo(0, 0);
}

// Al escribir en "Llevar" quedan solo números enteros: sin "-", letras ni ceros al inicio.
function dejarSoloEntero(campo) {
  const limpio = limpiarEntero(campo.value);
  if (limpio !== campo.value) campo.value = limpio;
}

// Al cambiar una cantidad, solo se recalcula la lista de insumos (para no perder el cursor).
function alEscribir(evento) {
  const id = evento.target.dataset.elegido;
  if (!id) return;
  dejarSoloEntero(evento.target);
  elegidos[id] = evento.target.value;
  evento.target.setAttribute('aria-invalid', String(Boolean(revision(id).problema)));
  zona.querySelector(`[data-revision="${CSS.escape(id)}"]`).innerHTML = textoRevision(id);
  zona.querySelector('#carga-insumos').innerHTML = dibujarInsumos();
}

// Si ya se había guardado una carga, se parte de lo elegido esa vez; si no, de lo sugerido.
function elegidosAlPartir() {
  const guardados = Object.fromEntries((evento.carga?.productos ?? []).map((p) => [p.productoId, p.elegido]));
  return Object.fromEntries(sugerencia.productos.map(({ productoId, unidades }) =>
    [productoId, String(guardados[productoId] ?? unidades)]));
}

// Muestra la sugerencia de carga de un evento dentro de "contenedor".
// "alVolver" se llama cuando el dueño toca "Volver a eventos" y "alIrACompras(evento)" cuando toca
// "Ver lista de compras" después de guardar.
export async function mostrarCarga(contenedor, eventoPlanificado, alVolver, alIrACompras) {
  evento = eventoPlanificado;
  volver = alVolver;
  irACompras = alIrACompras;
  mensaje = '';
  const [menu, negocio, enBodega, eventos] = await Promise.all([
    leerMenu(), leerNegocio(), leerBodega(), leerEventos(),
  ]);
  historial = historialParaAprender(eventos, eventosPasados);
  productos = menu.productos;
  insumos = conFormaDeCompra(menu.insumos);
  repartirBodega(enBodega, eventos);
  const revisar = porQueRevisarCarga(evento, {
    eventos, bodega: enBodega, hoy: fechaComoTexto(), idsDelMenu: new Set(productos.map((producto) => producto.id)),
  });
  if (revisar) mensaje = `⚠️ ${TEXTO_REVISAR[revisar]}. Revisa las cantidades y guarda la carga otra vez.`;
  // Un producto borrado del Menú ya no tiene receta ni costo: queda fuera de la sugerencia.
  const separados = separarPorMenu(evento.productos, productos);
  borrados = separados.borrados;
  sugerencia = sugerirCarga({
    evento: { ...evento, productos: separados.vigentes }, historial, productos, insumos, negocio, bodega,
  });
  elegidos = elegidosAlPartir();

  zona = document.createElement('div');
  zona.className = 'carga';
  zona.addEventListener('click', alHacerClic);
  zona.addEventListener('input', alEscribir);
  contenedor.appendChild(zona);
  dibujar();
}

// Estilos de esta pantalla (los usa calendario.js dentro de su <style>).
export const ESTILOS_CARGA = `
  .carga-volver { min-height: 40px; margin-bottom: 12px; padding: 0 14px; }
  .cal-mensaje p { margin: 0; }
  .cal-mensaje.cal-mensaje-error { background: #fff5f5; color: #8a1c1c; border: 1px solid #f1aeb5; }
  .carga-elegido input[aria-invalid="true"] { border-color: #b71c1c; background: #fff5f5; }
  .carga-problema, .carga-aviso { margin: 4px 0 0; font-size: 0.85rem; font-weight: 600; text-align: right; }
  .carga-problema { color: #b71c1c; }
  .carga-aviso { color: var(--color-principal-oscuro); }
  .carga-ir-compras { width: 100%; margin-top: 10px; }
  .tarjeta .carga-lista { list-style: none; margin: 0; padding: 0; }
  .carga-producto { padding: 10px 0; border-top: 1px solid var(--color-borde); }
  .carga-producto-fila {
    display: grid; grid-template-columns: minmax(0, 1fr) 58px 76px; gap: 8px; align-items: center;
  }
  .carga-producto-nombre { display: grid; min-width: 0; overflow-wrap: anywhere; line-height: 1.3; }
  .carga-producto-nombre small { font-size: 0.8rem; }
  .carga-numero { display: grid; justify-items: center; line-height: 1.2; }
  .carga-numero small { font-size: 0.75rem; color: var(--color-texto-suave); }
  .carga-numero strong { font-size: 1.3rem; }
  .carga-elegido input {
    width: 100%; min-width: 0; min-height: 44px; padding: 0 6px; text-align: center;
    border: 2px solid var(--color-principal); border-radius: var(--radio); font: inherit; font-size: 1.1rem; font-weight: 700;
  }
  .carga-porque { margin-top: 6px; font-size: 0.9rem; }
  .carga-porque summary { color: var(--color-principal-oscuro); font-weight: 600; cursor: pointer; min-height: 32px; }
  .carga-porque ul { margin: 6px 0 0; padding-left: 1.2rem; }
  .carga-porque li { margin-bottom: 4px; }
  .carga-restaurar { width: 100%; margin-top: 12px; }
  .carga-elegido input:disabled { border-color: var(--color-borde); background: var(--color-fondo); color: var(--color-texto); opacity: 1; }
  .carga-confirmada { background: #e6f4ea; }
  .carga-ir-inventario { display: grid; place-items: center; width: 100%; }
  .carga-subio { grid-template-columns: minmax(0, 1fr) auto; }
  .carga-total { margin: 8px 0; font-size: 1.05rem; }
  .carga-insumo { display: grid; gap: 2px; padding: 8px 0; border-top: 1px solid var(--color-borde); overflow-wrap: anywhere; }
  .carga-insumo .texto-suave { font-size: 0.9rem; }
  .carga-comprar { color: var(--color-principal-oscuro); font-weight: 700; }
  .carga-alcanza { color: #1e5631; font-weight: 600; }
`;
