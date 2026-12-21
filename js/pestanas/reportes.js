// Pestaña Reportes: qué se aprendió de los eventos cerrados.
// Responsable: Vicente (Persona 2).
//
// Muestra, por tipo de evento: promedios de venta, ganancia y merma; los productos que se agotan;
// la sugerencia del factor de rendimiento de cada insumo; y el historial de eventos.
// Los cálculos están en js/logica/reportes.js.
//
// PROVISORIO: usa los 15 eventos simulados de datos-simulados/eventos-pasados.js. Cuando el
// Cierre de Matias guarde los eventos cerrados (con js/datos.js), se suman aquí.

import {
  eventosDelTipo, resumenDeEventos, productosQueSeAgotan, sugerirFactores,
  UMBRAL_MERMA, MINIMO_EVENTOS_FACTOR,
} from '../logica/reportes.js';
import { duracionEnHoras } from '../logica/eventos.js';
import { productos, insumos } from '../../datos-simulados/catalogo.js';
import { negocio } from '../../datos-simulados/negocio.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { formatoPesos, formatoPorcentaje, escaparHtml, partesDeFecha } from './calendario-ayudantes.js';

const MAXIMO_AGOTADOS = 8;  // cuántos productos mostrar en "Se agotan seguido"

let raiz = null;
let tipoElegido = '';  // "" = todos los tipos

function nombreDe(lista, id) {
  return lista.find((elemento) => elemento.id === id)?.nombre ?? id;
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
  const tipos = ['', ...negocio.tiposEvento.map(({ nombre }) => nombre)];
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

function dibujarAgotados(registros) {
  const lista = productosQueSeAgotan(registros).slice(0, MAXIMO_AGOTADOS);
  if (lista.length === 0) return '<p class="texto-suave">Ningún producto se agotó en estos eventos.</p>';
  const filas = lista.map(({ productoId, ofrecido, agotado }) => {
    const nombre = escaparHtml(nombreDe(productos, productoId));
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
  const lista = sugerirFactores(registros, insumos);
  const filas = lista.map((factor) => `
    <li class="rep-factor">
      <div class="rep-factor-nombre">
        <strong>${escaparHtml(nombreDe(insumos, factor.insumoId))}</strong>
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
        <li>Al cerrar cada evento: merma = lo que subió al camión − lo que piden las recetas de lo vendido − lo que sobró.</li>
        <li>Se sugiere un factor si en al menos ${MINIMO_EVENTOS_FACTOR} eventos la merma se repite: en 2 de cada 3, se gastó ${formatoPorcentaje(UMBRAL_MERMA)} o más que la receta.</li>
        <li>Factor = 1 + la merma promedio, redondeada de a 5 %. Ej.: 9 % → ×1,10 (lleva 10 % más).</li>
        <li>El factor se guarda en cada insumo, en Inventario (Simon), que todavía no existe.</li>
      </ul>
    </details>`;
}

function dibujarEvento({ evento, cierre, agotamientos }) {
  const { dia, mes } = partesDeFecha(evento.fecha);
  const agotados = new Set(agotamientos.map(({ productoId }) => productoId)).size;
  const porHora = cierre.totalVendido / duracionEnHoras(evento);
  return `
    <li class="rep-evento">
      <span class="rep-evento-fecha">${dia} ${mes}</span>
      <span class="rep-evento-info">
        <strong>${escaparHtml(evento.tipo)}</strong> · ${escaparHtml(evento.lugar)}
        <small class="texto-suave">Asistencia ${evento.asistencia} · ${formatoPesos(porHora)} por hora
          · ${agotados === 0 ? 'nada agotado' : `${agotados} ${agotados === 1 ? 'agotado' : 'agotados'}`}</small>
        <small class="texto-suave">Ganancia ${pesosConSigno(cierre.ganancia)} · merma ${formatoPesos(cierre.costoMermas)}</small>
      </span>
      <span class="rep-evento-total">${formatoPesos(cierre.totalVendido)}</span>
    </li>`;
}

function dibujar() {
  const registros = eventosDelTipo(eventosPasados, tipoElegido);
  const titulo = tipoElegido ? escaparHtml(tipoElegido) : 'todos los eventos';
  raiz.innerHTML = `
    <section class="tarjeta">
      <h2>Aprender de tus eventos</h2>
      <p class="texto-suave">Lo que se aprende de los eventos cerrados.
        <strong>Datos simulados:</strong> 15 eventos inventados de octubre a diciembre de 2026.</p>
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
      <h2>Se agotan seguido</h2>
      ${dibujarAgotados(registros)}
    </section>
    <section class="tarjeta">
      <h2>Factor de rendimiento</h2>
      ${dibujarFactores(registros)}
    </section>
    <section class="tarjeta">
      <h2>Historial</h2>
      <ul class="rep-lista">${registros.map(dibujarEvento).join('')}</ul>
    </section>`;
}

// Al cambiar el tipo de evento se redibuja todo con ese filtro.
function alCambiar(evento) {
  if (evento.target.name !== 'rep-tipo') return;
  tipoElegido = evento.target.value;
  dibujar();
  raiz.querySelector(`input[name="rep-tipo"][value="${CSS.escape(tipoElegido)}"]`)?.focus();
}

export function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'reportes';
  raiz.addEventListener('change', alCambiar);
  contenedor.appendChild(raiz);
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
  .rep-medidor-cifra { font-weight: 700; }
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
  .rep-evento {
    display: grid; grid-template-columns: 50px minmax(0, 1fr) auto; gap: 8px; align-items: baseline;
    padding: 8px 0; border-top: 1px solid var(--color-borde); font-size: 0.9rem;
  }
  .rep-evento-fecha { color: var(--color-texto-suave); }
  .rep-evento-info { min-width: 0; overflow-wrap: anywhere; }
  .rep-evento-info small { display: block; }
  .rep-evento-total { font-weight: 700; }
`;
