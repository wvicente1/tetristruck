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
// Datos PROVISORIOS de datos-simulados/ (catálogo, tipos de evento e historial) y bodega de prueba
// (bodega-prueba.js), hasta que existan Menú, Inventario y Ajustes (Simon) y los eventos cerrados
// de verdad (Caja, Matias).

import { guardarEvento } from '../datos.js';
import { sugerirCarga, insumosNecesarios, listaDeCarga, MINIMO_EVENTOS_PARECIDOS } from '../logica/newsvendor.js';
import { listaDeCompras, actualizarCompras } from '../logica/compras.js';
import { duracionEnHoras, textoHorario } from '../logica/eventos.js';
import { productos, insumos } from '../../datos-simulados/catalogo.js';
import { negocio } from '../../datos-simulados/negocio.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { leerBodega } from './bodega-prueba.js';
import {
  formatoPesos, formatoCantidad, formatoPorcentaje, escaparHtml, partesDeFecha, leerNumero,
} from './calendario-ayudantes.js';

let zona = null;        // donde se dibuja esta pantalla
let evento = null;      // el evento planificado
let sugerencia = null;  // resultado de sugerirCarga
let elegidos = {};      // { productoId: texto escrito por el dueño }
let bodega = {};        // { insumoId: cantidad } que hay en bodega
let mensaje = '';
let volver = () => {};
let irACompras = () => {};

function buscar(lista, id) {
  return lista.find((elemento) => elemento.id === id);
}

// ---------- Cálculos con lo elegido ----------

// Unidades elegidas de cada producto (lo vacío o inválido cuenta como 0).
function unidadesElegidas() {
  return sugerencia.productos.map(({ productoId }) => {
    const unidades = leerNumero(elegidos[productoId]);
    return { productoId, unidades: Number.isNaN(unidades) ? 0 : unidades };
  });
}

function listaElegida() {
  return listaDeCarga(insumosNecesarios(unidadesElegidas(), productos, insumos), insumos, bodega);
}

// [{ insumoId, necesitas }] → [{ insumoId, cantidad }] (formato que se guarda en el evento)
function comoCarga(lista) {
  return lista.map(({ insumoId, necesitas }) => ({ insumoId, cantidad: necesitas }));
}

async function guardarCarga() {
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

function explicacionCorta(s) {
  if (s.metodo === 'historial') return `Según ${s.escenarios.length} eventos parecidos`;
  if (s.metodo === 'rango') return `Según tu rango de ${s.rango.min} a ${s.rango.max}`;
  return 'Sin datos: escribe cuánto llevar';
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
        <li>Demanda real en los ${s.escenarios.length} eventos parecidos, llevada a ${horas} horas: <strong>${lista3(s.escenarios)}</strong> unidades (incluye lo que faltó cuando se agotó).</li>
        ${costos}
        <li>Se lleva la cantidad que alcanza en el ${formatoPorcentaje(s.fraccion)} de esos casos: <strong>${s.unidades}</strong>.</li>
      </ul>`;
  }
  if (s.metodo === 'rango') {
    return `
      <ul>
        <li>Hay ${s.escenarios.length} ${s.escenarios.length === 1 ? 'evento parecido' : 'eventos parecidos'}; se necesitan ${MINIMO_EVENTOS_PARECIDOS}. Por eso se usa el rango que diste: de ${s.rango.min} a ${s.rango.max}.</li>
        ${costos}
        <li>${s.rango.min} + ${formatoPorcentaje(s.fraccion)} × (${s.rango.max} − ${s.rango.min}) = <strong>${s.unidades}</strong>.</li>
      </ul>`;
  }
  return '<p>No hay eventos parecidos ni un rango para este producto en este tipo de evento.</p>';
}

// ---------- Pantalla ----------

function dibujarProducto(s) {
  const producto = buscar(productos, s.productoId);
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
          <input type="text" inputmode="numeric" data-elegido="${s.productoId}" value="${escaparHtml(elegidos[s.productoId])}"
            aria-label="Unidades de ${escaparHtml(producto.nombre)} que vas a llevar">
        </label>
      </div>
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

function dibujarInsumos() {
  const lista = listaElegida();
  if (lista.length === 0) return '<p class="texto-suave">No hay nada que llevar todavía.</p>';
  const costoCompra = lista.reduce((suma, fila) => suma + fila.comprar * buscar(insumos, fila.insumoId).costo, 0);
  const filas = lista.map((fila) => {
    const insumo = buscar(insumos, fila.insumoId);
    return `
      <li class="carga-insumo">
        <strong>${escaparHtml(insumo.nombre)}</strong>
        <span class="texto-suave">Necesitas ${formatoCantidad(fila.necesitas, insumo.unidad)} · tienes ${formatoCantidad(fila.tienes, insumo.unidad)}</span>
        ${textoComprar(fila)}
      </li>`;
  }).join('');
  return `
    <p class="carga-total">Compra estimada: <strong>${formatoPesos(costoCompra)}</strong></p>
    <ul class="carga-lista">${filas}</ul>`;
}

function dibujarMensaje() {
  if (!mensaje) return '';
  const botonCompras = evento.carga && mensaje.startsWith('✓')
    ? '<button class="boton carga-ir-compras" data-carga="compras">🛒 Ver lista de compras</button>'
    : '';
  return `<div class="cal-mensaje" role="status"><p>${mensaje}</p>${botonCompras}</div>`;
}

function dibujar() {
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  zona.innerHTML = `
    ${dibujarMensaje()}
    <section class="tarjeta">
      <button class="boton boton-secundario carga-volver" data-carga="volver">← Volver a eventos</button>
      <h2>Sugerencia de carga</h2>
      <p><strong>${escaparHtml(evento.tipo)}</strong> · ${semana} ${dia} ${mes} · ${textoHorario(evento)}
        · asistencia ${evento.asistencia}</p>
      <p class="texto-suave">Cuánto llevar de cada producto para no quedarte corto ni botar de más.
        Puedes cambiar la cantidad en "Llevar".</p>
    </section>
    <section class="tarjeta">
      <h2>Productos</h2>
      <ul class="carga-lista">${sugerencia.productos.map(dibujarProducto).join('')}</ul>
      <button class="boton boton-secundario carga-restaurar" data-carga="restaurar">Volver a lo sugerido</button>
    </section>
    <section class="tarjeta">
      <h2>Insumos</h2>
      <p class="texto-suave">Según lo que vas a llevar. Se resta lo que hay en bodega y se redondea a como se compra.</p>
      <div id="carga-insumos">${dibujarInsumos()}</div>
    </section>
    <div class="cal-botones">
      <button class="boton" data-carga="guardar">Guardar carga</button>
    </div>`;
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
    try {
      await guardarCarga();
    } catch (error) {
      console.error('No se pudo guardar la carga:', error);
      mensaje = '⚠️ No se pudo guardar en este navegador. Revisa que no esté en modo incógnito.';
    }
  }
  dibujar();
  if (accion === 'guardar') document.getElementById('contenido')?.scrollTo(0, 0);
}

// Al cambiar una cantidad, solo se recalcula la lista de insumos (para no perder el cursor).
function alEscribir(evento) {
  const id = evento.target.dataset.elegido;
  if (!id) return;
  elegidos[id] = evento.target.value;
  mensaje = '';
  zona.querySelector('#carga-insumos').innerHTML = dibujarInsumos();
}

// Muestra la sugerencia de carga de un evento dentro de "contenedor".
// "alVolver" se llama cuando el dueño toca "Volver a eventos" y "alIrACompras(evento)" cuando toca
// "Ver lista de compras" después de guardar.
export async function mostrarCarga(contenedor, eventoPlanificado, alVolver, alIrACompras) {
  evento = eventoPlanificado;
  volver = alVolver;
  irACompras = alIrACompras;
  mensaje = '';
  bodega = await leerBodega();
  sugerencia = sugerirCarga({ evento, historial: eventosPasados, productos, insumos, negocio, bodega });
  // Si ya se había guardado una carga, se parte de lo elegido esa vez; si no, de lo sugerido.
  const guardados = Object.fromEntries((evento.carga?.productos ?? []).map((p) => [p.productoId, p.elegido]));
  elegidos = Object.fromEntries(sugerencia.productos.map(({ productoId, unidades }) =>
    [productoId, String(guardados[productoId] ?? unidades)]));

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
  .carga-total { margin: 8px 0; font-size: 1.05rem; }
  .carga-insumo { display: grid; gap: 2px; padding: 8px 0; border-top: 1px solid var(--color-borde); overflow-wrap: anywhere; }
  .carga-insumo .texto-suave { font-size: 0.9rem; }
  .carga-comprar { color: var(--color-principal-oscuro); font-weight: 700; }
  .carga-alcanza { color: #1e5631; font-weight: 600; }
`;
