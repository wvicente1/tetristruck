// Lista de compras de un evento (se abre desde el Calendario).
// Responsable: Vicente (Persona 2).
//
// Muestra qué comprar para el evento (sale de lo elegido en la sugerencia de carga, menos lo que
// hay en bodega). Al marcar un insumo como comprado se anota cuánto se pagó y lo comprado entra
// a la bodega con agregarStock (js/logica/stock.js, de Simon). Los cálculos están en
// js/logica/compras.js.

import { leerEvento, leerEventos, guardarEvento, leerMenu, leerBodega, agregarStock } from '../datos.js';
import {
  listaDeCompras, revisarPrecio, marcarComprado, desmarcarComprado, resumenCompras,
  revisarDeshacer, esLaMismaCompra, conFormaDeCompra,
} from '../logica/compras.js';
import { fechaComoTexto, textoHorario } from '../logica/eventos.js';
import { cargaConfirmada } from '../logica/inventario.js';
import { reservado, disponible, otrosEventos } from '../logica/reservas.js';
import { textoNoSeGuardo } from './aviso-error.js';
import {
  formatoPesos, formatoCantidad, escaparHtml, partesDeFecha, leerNumero, limpiarEntero,
} from './calendario-ayudantes.js';

let zona = null;           // donde se dibuja esta pantalla
let evento = null;         // el evento con su lista de compras
let insumos = [];          // los de Inventario
let preciosEscritos = {};  // { número de fila: texto escrito en "Pagaste" }
let problema = null;       // { indice, texto } si un precio está mal escrito
let mensaje = '';
let volver = () => {};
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
    mensaje = '⚠️ Este evento ya no existe: se eliminó en otra ventana.';
    return false;
  }
  evento = await conListaDeCompras(actual);
  if (esLaMismaCompra(vista, evento.compras[indice])) return true;
  preciosEscritos = preciosEstimados();
  mensaje = '⚠️ La lista cambió en otra ventana. Ya está al día: revisa y vuelve a intentarlo.';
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
  mensaje = `✓ ${escaparHtml(insumo.nombre)}: ${escaparHtml(formatoCantidad(compra.cantidad, insumo.unidad))} entraron a la bodega.`;
}

async function deshacer(indice) {
  if (!(await ponerAlDia(indice))) return;
  const compra = evento.compras[indice];
  const insumo = buscarInsumo(compra.insumoId);
  const motivo = revisarDeshacer(compra, (await leerBodega())[compra.insumoId]);
  if (motivo) {
    mensaje = `⚠️ ${escaparHtml(insumo.nombre)}: ${motivo}`;
    return;
  }
  if (!confirm(`¿Deshacer la compra de ${insumo.nombre}? Se saca de la bodega lo que se había sumado.`)) return;
  await guardarConBodega(desmarcarComprado(evento.compras, indice), compra.insumoId, -compra.cantidad);
  preciosEscritos[indice] = comoTexto(compra.precio);
  mensaje = `↩️ ${escaparHtml(insumo.nombre)} vuelve a estar pendiente.`;
}

// ---------- Pantalla ----------

function dibujarTodoComprado() {
  if (cargaConfirmada(evento)) return '<p class="compras-listo">✓ Todo comprado y ya cargado en el camión.</p>';
  return '<p class="compras-listo">✓ Todo comprado. <a href="#inventario">Cargar el camión en Inventario →</a></p>';
}

function dibujarResumen() {
  const r = resumenCompras(evento.compras);
  if (r.total === 0) {
    return '<p class="compras-listo">✓ No hay que comprar nada: alcanza con lo que hay en bodega.</p>';
  }
  const porcentaje = Math.round((r.comprados / r.total) * 100);
  const diferencia = r.pagado - r.estimadoComprado;
  const comparacion = r.comprados === 0 || diferencia === 0
    ? ''
    : ` (${formatoPesos(Math.abs(diferencia))} ${diferencia > 0 ? 'más' : 'menos'} de lo estimado)`;
  return `
    <p class="compras-avance"><strong>${r.comprados} de ${r.total}</strong> comprados</p>
    <div class="compras-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${r.total}" aria-valuenow="${r.comprados}"
      aria-label="Insumos comprados"><span style="width: ${porcentaje}%"></span></div>
    <p>Pagado: <strong>${formatoPesos(r.pagado)}</strong>${comparacion}</p>
    ${r.comprados < r.total
      ? `<p>Falta comprar (estimado): <strong>${formatoPesos(r.estimadoPendiente)}</strong></p>`
      : dibujarTodoComprado()}`;
}

function textoCuanto(compra, insumo) {
  return `${compra.unidadesDeCompra} × ${escaparHtml(insumo.compra.nombre)} · ${escaparHtml(formatoCantidad(compra.cantidad, insumo.unidad))}`;
}

function dibujarPendiente(compra, indice) {
  const insumo = buscarInsumo(compra.insumoId);
  const conProblema = problema?.indice === indice;
  return `
    <li class="compras-fila">
      <div class="compras-nombre">
        <strong>${escaparHtml(insumo.nombre)}</strong>
        <span>${textoCuanto(compra, insumo)}</span>
        <small class="texto-suave">Estimado ${formatoPesos(compra.costoEstimado)}</small>
      </div>
      <div class="compras-marcar">
        <label class="compras-precio">
          <small>Pagaste</small>
          <span><span aria-hidden="true">$</span>
            <input type="text" inputmode="numeric" data-precio-compra="${indice}" value="${escaparHtml(preciosEscritos[indice])}"
              aria-label="Cuánto pagaste por ${escaparHtml(insumo.nombre)}" ${conProblema ? 'aria-invalid="true"' : ''}>
          </span>
        </label>
        <button class="boton compras-boton" data-compras="comprar" data-indice="${indice}">✓ Comprado</button>
      </div>
      ${conProblema ? `<p class="compras-problema" role="alert">${problema.texto}</p>` : ''}
    </li>`;
}

function dibujarComprada(compra, indice) {
  const insumo = buscarInsumo(compra.insumoId);
  const { dia, mes } = partesDeFecha(compra.fecha);
  return `
    <li class="compras-fila compras-comprada">
      <div class="compras-nombre">
        <strong>✓ ${escaparHtml(insumo.nombre)}</strong>
        <span>${textoCuanto(compra, insumo)}</span>
        <small>Pagaste ${formatoPesos(compra.precio)} · ${dia} ${mes}</small>
      </div>
      <button class="boton boton-secundario compras-deshacer" data-compras="deshacer" data-indice="${indice}">Deshacer</button>
    </li>`;
}

function dibujarLista(titulo, filas, vacio) {
  return `
    <section class="tarjeta">
      <h2>${titulo}</h2>
      ${filas.length ? `<ul class="compras-lista">${filas.join('')}</ul>` : `<p class="texto-suave">${vacio}</p>`}
    </section>`;
}

function dibujar() {
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const pendientes = [];
  const compradas = [];
  evento.compras.forEach((compra, indice) => {
    if (compra.comprado) compradas.push(dibujarComprada(compra, indice));
    else pendientes.push(dibujarPendiente(compra, indice));
  });
  const hayCompras = evento.compras.length > 0;
  zona.innerHTML = `
    ${mensaje ? `<p class="cal-mensaje ${mensaje.startsWith('⚠️') ? 'cal-mensaje-error' : ''}" role="status">${mensaje}</p>` : ''}
    <section class="tarjeta">
      <button class="boton boton-secundario carga-volver" data-compras="volver">← Volver a eventos</button>
      <h2>Lista de compras</h2>
      <p><strong>${escaparHtml(evento.tipo)}</strong> · ${semana} ${dia} ${mes} · ${textoHorario(evento)}</p>
      <p class="texto-suave">Sale de lo que elegiste llevar, menos lo que hay en bodega. Al marcar
        "Comprado", anota cuánto pagaste: lo comprado entra a la bodega.</p>
      ${dibujarResumen()}
    </section>
    ${hayCompras ? dibujarLista('Por comprar', pendientes, 'Nada pendiente.') : ''}
    ${compradas.length ? dibujarLista('Comprado', compradas, '') : ''}`;
}

// ---------- Escuchar ----------

async function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-compras]');
  if (!boton) return;
  const accion = boton.dataset.compras;
  const indice = Number(boton.dataset.indice);
  if (accion === 'volver') {
    volver();
    return;
  }
  if (ocupado) return;
  ocupado = true;
  problema = null;
  mensaje = '';
  try {
    if (accion === 'comprar') await comprar(indice);
    if (accion === 'deshacer') await deshacer(indice);
  } catch (error) {
    console.error('No se pudo guardar la compra:', error);
    mensaje = `⚠️ ${escaparHtml(textoNoSeGuardo(error))}`;
  } finally {
    ocupado = false;
  }
  dibujar();
  if (mensaje.startsWith('⚠️')) document.getElementById('contenido')?.scrollTo(0, 0);  // el aviso sale arriba
  if (problema) zona.querySelector(`[data-precio-compra="${problema.indice}"]`)?.focus();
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

// Muestra la lista de compras de un evento dentro de "contenedor".
// "alVolver" se llama cuando el dueño toca "Volver a eventos".
export async function mostrarCompras(contenedor, eventoPlanificado, alVolver) {
  insumos = conFormaDeCompra((await leerMenu()).insumos);
  evento = await conListaDeCompras(eventoPlanificado);
  volver = alVolver;
  mensaje = '';
  problema = null;
  preciosEscritos = preciosEstimados();

  zona = document.createElement('div');
  zona.className = 'compras';
  zona.addEventListener('click', alHacerClic);
  zona.addEventListener('input', alEscribir);
  contenedor.appendChild(zona);
  dibujar();
}

// Estilos de esta pantalla (los usa calendario.js dentro de su <style>).
export const ESTILOS_COMPRAS = `
  .compras-avance { margin: 12px 0 6px; font-size: 1.05rem; }
  .compras-barra { height: 10px; margin-bottom: 10px; border-radius: 5px; background: var(--color-borde); overflow: hidden; }
  .compras-barra span { display: block; height: 100%; background: #2e7d32; }
  .compras-listo { color: #1e5631; font-weight: 600; }
  .tarjeta .compras-lista { list-style: none; margin: 0; padding: 0; }
  .compras-fila {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center;
    padding: 10px 0; border-top: 1px solid var(--color-borde);
  }
  .compras-nombre { display: grid; min-width: 0; overflow-wrap: anywhere; line-height: 1.35; }
  .compras-nombre span { font-size: 0.9rem; }
  .compras-marcar { display: grid; grid-template-columns: 92px auto; gap: 6px; align-items: end; }
  .compras-precio { display: grid; gap: 2px; }
  .compras-precio small { font-size: 0.75rem; color: var(--color-texto-suave); }
  .compras-precio > span { display: flex; align-items: center; gap: 3px; }
  .compras-precio input {
    width: 100%; min-width: 0; min-height: 44px; padding: 0 6px; text-align: right;
    border: 1px solid var(--color-borde); border-radius: var(--radio); font: inherit;
  }
  .compras-precio input[aria-invalid="true"] { border: 2px solid #b71c1c; }
  .compras-boton { min-height: 44px; padding: 0 10px; white-space: nowrap; }
  .compras-problema { grid-column: 1 / -1; margin: 0; color: #b71c1c; font-size: 0.9rem; font-weight: 600; }
  .compras-comprada .compras-nombre strong { color: #1e5631; }
  .compras-comprada small { color: var(--color-texto-suave); }
  .compras-deshacer { min-height: 40px; padding: 0 12px; }
  /* En celulares angostos, "Pagaste" y el botón bajan bajo el nombre */
  @media (max-width: 420px) {
    .compras-fila:not(.compras-comprada) { grid-template-columns: minmax(0, 1fr); }
    .compras-marcar { grid-template-columns: minmax(0, 1fr) auto; }
  }
`;
