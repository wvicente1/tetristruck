// Pestaña Inicio: resumen del próximo evento y qué falta para prepararlo.
// Responsable: Vicente (Persona 2).
//
// Muestra el próximo evento con sus pasos (carga, compras, cargar el camión, atender) y un botón
// para el siguiente paso; los demás eventos que vienen; y el resultado del último evento.
// Los botones abren el Calendario directo en la vista que corresponde (abrirEnCalendario).
// Los cálculos están en js/logica/inicio.js.

import { leerEventos, leerMenu, leerBodega } from '../datos.js';
import { eventosSinCerrar, fechaComoTexto, separarPorFecha, textoHorario } from '../logica/eventos.js';
import { diasHasta, textoCuandoFalta, preparacion } from '../logica/inicio.js';
import { porQueRevisarCarga } from '../logica/reservas.js';
import { historialParaAprender } from '../logica/historial.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { abrirEnCalendario } from './calendario.js';
import { crearAvisoEventos } from './aviso-eventos.js';
import { formatoPesos, escaparHtml, partesDeFecha, TEXTO_REVISAR } from './calendario-ayudantes.js';

const OTROS_EVENTOS = 3;  // cuántos de los que vienen después se muestran

let raiz = null;
let porRevisar = {};      // { eventoId: por qué hay que revisar su carga }

// ---------- Próximo evento: sus pasos ----------

// Un paso de la preparación. estado: "listo", "ahora" (el que toca) o "despues".
function paso(numero, estado, titulo, detalle, boton = '') {
  const marca = estado === 'listo' ? '✓' : numero;
  return `
    <li class="ini-paso ini-paso-${estado}">
      <span class="ini-marca" aria-hidden="true">${marca}</span>
      <div class="ini-paso-texto">
        <strong>${titulo}</strong>
        ${detalle ? `<span>${detalle}</span>` : ''}
        ${boton}
      </div>
    </li>`;
}

function boton(texto, accion, evento, principal) {
  return `<button class="boton ${principal ? '' : 'boton-secundario'} ini-boton" data-inicio="${accion}" data-id="${escaparHtml(evento.id)}">${texto}</button>`;
}

function pasoCarga(evento, estado) {
  const revisar = porRevisar[evento.id];
  if (revisar) {
    return paso(1, 'ahora', '⚠️ Revisa la carga', `${TEXTO_REVISAR[revisar]}.`, boton('Revisar la carga', 'carga', evento, true));
  }
  if (!estado.carga) {
    return paso(1, 'ahora', 'Elegir cuánto llevar', 'La app sugiere cuánto llevar de cada producto.',
      boton('Ver sugerencia de carga', 'carga', evento, true));
  }
  const unidades = evento.carga.productos.reduce((suma, { elegido }) => suma + elegido, 0);
  return paso(1, 'listo', 'Carga elegida', `${unidades} unidades en total.`, boton(estado.cargado ? 'Ver carga' : 'Ver o cambiar', 'carga', evento, false));
}

function pasoCompras(evento, estado) {
  if (!estado.carga) return paso(2, 'despues', 'Comprar', 'Después de elegir la carga.');
  if (porRevisar[evento.id]) return paso(2, 'despues', 'Comprar', 'Después de revisar la carga.');
  if (!estado.compras) {
    return paso(2, 'ahora', 'Comprar', 'La lista de compras está lista para revisar.',
      boton('Ir a la lista de compras', 'compras', evento, true));
  }
  const { total, comprados, estimadoPendiente } = estado.compras;
  // Con el camión cargado ya no se apura: lo pendiente se puede ver igual.
  if (estado.cargado && !estado.listo) {
    return paso(2, 'listo', `Comprado: ${comprados} de ${total}`, 'El camión se cargó sin esperar el resto.', boton('Ver compras', 'compras', evento, false));
  }
  if (total === 0) return paso(2, 'listo', 'Nada que comprar', 'Alcanza con lo que hay en bodega.');
  if (estado.listo) {
    return paso(2, 'listo', 'Todo comprado', `${total} de ${total} insumos.`, boton('Ver compras', 'compras', evento, false));
  }
  const barra = `
    <span class="ini-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${comprados}"
      aria-label="Insumos comprados"><span style="width: ${Math.round((comprados / total) * 100)}%"></span></span>`;
  return paso(2, 'ahora', `Comprar: ${comprados} de ${total}`,
    `Falta comprar unos ${formatoPesos(estimadoPendiente)}.${barra}`,
    boton('Ir a la lista de compras', 'compras', evento, true));
}

function pasoCamion(estado) {
  const titulo = 'Cargar el camión';
  const enlace = (texto, principal) => `<a class="boton ${principal ? '' : 'boton-secundario'} ini-boton" href="#inventario">${texto}</a>`;
  if (estado.cargado) return paso(3, 'listo', 'Camión cargado', 'La carga está confirmada.', enlace('Ver en Inventario', false));
  if (estado.listo) return paso(3, 'ahora', titulo, 'Marca lo que sube, en Inventario → Cargar camión.', enlace('Ir a Inventario', true));
  return paso(3, 'despues', titulo, 'Después de comprar, en Inventario.');
}

function pasoAtender(evento, estado) {
  if (evento.estado === 'en-curso') {
    return paso(4, 'ahora', 'Se está atendiendo', 'Cuando termine, ciérralo desde Caja.',
      '<a class="boton ini-boton" href="#caja">Seguir en Caja</a>');
  }
  const clase = estado.cargado ? '' : 'boton-secundario';
  return paso(4, estado.cargado ? 'ahora' : 'despues', 'Atender', 'El día del evento, abre la Caja.',
    `<a class="boton ${clase} ini-boton" href="#caja">Ir a Caja</a>`);
}

function dibujarProximo(evento) {
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const estado = preparacion(evento, porRevisar[evento.id]);
  const falta = textoCuandoFalta(diasHasta(evento.fecha, fechaComoTexto()));
  return `
    <section class="tarjeta">
      <div class="ini-cabeza">
        <h2>Próximo evento</h2>
        <span class="ini-falta">${falta}</span>
      </div>
      <div class="ini-evento">
        <div class="ini-fecha" aria-hidden="true"><small>${semana}</small><strong>${dia}</strong><small>${mes}</small></div>
        <div class="ini-info">
          <strong>${escaparHtml(evento.tipo)}</strong>
          <span>${escaparHtml(textoHorario(evento))}</span>
          <span>${escaparHtml(evento.lugar)} · asistencia ${escaparHtml(evento.asistencia)}</span>
        </div>
      </div>
      <ol class="ini-pasos">
        ${pasoCarga(evento, estado)}
        ${pasoCompras(evento, estado)}
        ${pasoCamion(estado)}
        ${pasoAtender(evento, estado)}
      </ol>
    </section>`;
}

// Un evento de otro día que nunca se cerró: la Caja sigue vendiendo en él.
function dibujarSinCerrar(eventos) {
  return eventosSinCerrar(eventos, fechaComoTexto()).map((evento) => {
    const { dia, mes, semana } = partesDeFecha(evento.fecha);
    return `
    <section class="tarjeta ini-sin-cerrar" role="alert">
      <h2>⚠️ Quedó un evento sin cerrar</h2>
      <p><strong>${escaparHtml(evento.tipo)}</strong> · ${semana} ${dia} ${mes} · ${escaparHtml(evento.lugar)}</p>
      <p>Ciérralo antes de atender otro.</p>
      <a class="boton ini-boton" href="#caja">Ir a Caja</a>
    </section>`;
  }).join('');
}

function dibujarSinEventos() {
  return `
    <section class="tarjeta">
      <h2>Próximo evento</h2>
      <p class="texto-suave">No hay eventos planificados. Crea el próximo para que la app te sugiera cuánto llevar.</p>
      <button class="boton ini-boton" data-inicio="nuevo">＋ Crear evento</button>
    </section>`;
}

// ---------- Los que vienen después ----------

function textoEstado(evento) {
  const estado = preparacion(evento, porRevisar[evento.id]);
  if (!estado.carga) return 'Falta elegir la carga';
  if (porRevisar[evento.id]) return '⚠️ Revisa la carga';
  if (estado.cargado) return '🚚 Camión cargado';
  if (estado.listo) return '✓ Todo comprado';
  if (!estado.compras) return 'Falta revisar las compras';
  return `Compras: ${estado.compras.comprados} de ${estado.compras.total}`;
}

function dibujarOtros(otros) {
  if (otros.length === 0) return '';
  const filas = otros.slice(0, OTROS_EVENTOS).map((evento) => {
    const { dia, mes } = partesDeFecha(evento.fecha);
    return `
      <li class="ini-otro">
        <span class="ini-otro-fecha">${dia} ${mes}</span>
        <span class="ini-otro-info"><strong>${escaparHtml(evento.tipo)}</strong> · ${escaparHtml(evento.lugar)}
          <small class="texto-suave">${textoEstado(evento)}</small></span>
      </li>`;
  }).join('');
  return `
    <section class="tarjeta">
      <h2>Después</h2>
      <ul class="ini-lista">${filas}</ul>
      <a class="ini-enlace" href="#calendario">Ver todos en el Calendario →</a>
    </section>`;
}

// ---------- Último evento (Aprender) ----------

// El último evento cerrado en Caja. Si todavía no hay ninguno, el último simulado.
function dibujarUltimo(eventos) {
  const historial = historialParaAprender(eventos, eventosPasados);
  const ultimo = historial.find((registro) => !registro.ejemplo) ?? historial[0];
  if (!ultimo) return '';
  const { evento, cierre, ejemplo } = ultimo;
  const { dia, mes } = partesDeFecha(evento.fecha);
  return `
    <section class="tarjeta">
      <h2>Último evento</h2>
      <p><strong>${escaparHtml(evento.tipo)}</strong> · ${dia} ${mes} · ${escaparHtml(evento.lugar)}</p>
      <div class="ini-cifras">
        <div><small>Vendiste</small><strong>${formatoPesos(cierre.totalVendido)}</strong></div>
        <div><small>${cierre.ganancia < 0 ? 'Perdiste' : 'Ganaste'}</small><strong>${formatoPesos(Math.abs(cierre.ganancia))}</strong></div>
      </div>
      <p class="texto-suave ini-nota">${ejemplo ? 'Evento de ejemplo. Aquí verás el tuyo al cerrarlo en Caja.' : 'Antes de permisos, gas y sueldos.'}</p>
      <a class="ini-enlace" href="#reportes">Ver reportes →</a>
    </section>`;
}

// ---------- Dibujar y escuchar ----------

async function dibujar() {
  const eventos = await leerEventos();
  const { proximos } = separarPorFecha(eventos, fechaComoTexto());
  const [proximo, ...otros] = proximos;
  raiz.innerHTML = `
    ${dibujarSinCerrar(eventos)}
    ${proximo ? dibujarProximo(proximo) : dibujarSinEventos()}
    ${dibujarOtros(otros)}
    ${dibujarUltimo(eventos)}`;
}

// Busca los eventos cuya carga hay que revisar. Necesita el Menú y la bodega, que con la cuenta pueden
// tardar o fallar: por eso Inicio se dibuja antes, y si no se puede saber, sigue sin ese aviso.
async function buscarPorRevisar() {
  const miRaiz = raiz;
  try {
    const [eventos, menu, bodega] = await Promise.all([leerEventos(), leerMenu(), leerBodega()]);
    const datos = { eventos, bodega, hoy: fechaComoTexto(), idsDelMenu: new Set(menu.productos.map((p) => p.id)) };
    porRevisar = Object.fromEntries(eventos.map((evento) => [evento.id, porQueRevisarCarga(evento, datos)]));
    if (raiz === miRaiz && Object.values(porRevisar).some(Boolean)) await dibujar();
  } catch (error) {
    console.warn('Inicio: no se pudo revisar la carga de los eventos:', error);
  }
}

function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-inicio]');
  if (!boton) return;
  abrirEnCalendario(boton.dataset.inicio, boton.dataset.id);
}

// Con los eventos recién subidos a la cuenta.
function volverADibujar() {
  dibujar().then(buscarPorRevisar).catch((error) => console.error('Error en Inicio:', error));
}

export async function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'inicio';
  raiz.addEventListener('click', alHacerClic);
  contenedor.append(crearAvisoEventos(volverADibujar), raiz);
  porRevisar = {};
  buscarPorRevisar();
  await dibujar();   // si no se pueden leer los eventos, el error lo muestra app.js con "Reintentar"
}

// Estilos solo de Inicio (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  .ini-cabeza { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
  .ini-cabeza h2 { margin: 0; }
  .ini-sin-cerrar { background: #fff5f5; border-color: #f1aeb5; }
  .ini-falta {
    padding: 4px 12px; border-radius: 14px; background: var(--color-principal-suave);
    color: var(--color-principal-oscuro); font-weight: 700;
  }
  .ini-evento { display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 12px; align-items: center; }
  .ini-fecha {
    display: grid; justify-items: center; padding: 6px 0; border-radius: var(--radio); line-height: 1.1;
    background: var(--color-principal-suave); color: var(--color-principal-oscuro);
  }
  .ini-fecha strong { font-size: 1.5rem; }
  .ini-fecha small { font-size: 0.75rem; text-transform: uppercase; }
  .ini-info { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .ini-info strong { font-size: 1.1rem; }

  /* Pasos de la preparación (".tarjeta .ini-pasos" para ganarle a ".tarjeta ol" de estilos.css) */
  .tarjeta .ini-pasos { list-style: none; margin: 14px 0 0; padding: 0; }
  .ini-paso {
    display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 10px;
    padding: 10px 0; border-top: 1px solid var(--color-borde);
  }
  .ini-marca {
    display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%;
    border: 2px solid var(--color-borde); color: var(--color-texto-suave); font-weight: 700; font-size: 0.9rem;
  }
  .ini-paso-listo .ini-marca { border-color: #2e7d32; background: #2e7d32; color: #fff; }
  .ini-paso-ahora .ini-marca { border-color: var(--color-principal); color: var(--color-principal-oscuro); }
  .ini-paso-texto { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
  .ini-paso-texto > span { color: var(--color-texto-suave); font-size: 0.9rem; }
  .ini-paso-despues strong { color: var(--color-texto-suave); }
  .ini-boton { justify-self: start; min-height: 44px; margin-top: 6px; padding: 0 16px; text-decoration: none; }
  .ini-barra { display: block; height: 8px; margin-top: 6px; border-radius: 4px; background: var(--color-principal-suave); overflow: hidden; }
  .ini-barra span { display: block; height: 100%; border-radius: 4px; background: var(--color-principal); }

  /* Los que vienen después */
  .tarjeta .ini-lista { list-style: none; margin: 0; padding: 0; }
  .ini-otro {
    display: grid; grid-template-columns: 54px minmax(0, 1fr); gap: 8px; align-items: baseline;
    padding: 8px 0; border-top: 1px solid var(--color-borde);
  }
  .ini-otro-fecha { color: var(--color-texto-suave); }
  .ini-otro-info { min-width: 0; overflow-wrap: anywhere; }
  .ini-otro-info small { display: block; }
  .ini-enlace {
    display: inline-flex; align-items: center; min-height: 44px; margin-top: 4px;
    color: var(--color-principal-oscuro); font-weight: 600; text-decoration: none;
  }

  /* Último evento */
  .ini-cifras { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .ini-cifras div { display: grid; gap: 2px; padding: 10px 12px; border-radius: var(--radio); background: var(--color-fondo); min-width: 0; }
  .ini-cifras small { color: var(--color-texto-suave); font-size: 0.8rem; }
  .ini-cifras strong { font-size: 1.25rem; overflow-wrap: anywhere; }
  .ini-nota { margin: 8px 0 0; font-size: 0.85rem; }
`;
