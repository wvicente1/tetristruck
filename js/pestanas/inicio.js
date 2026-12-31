// Apartado Inicio: un resumen de toda la app. Cada tarjeta lleva a su apartado.
// Responsable: Vicente (Persona 2).
//
// - Próximo evento: en qué paso va (carga, compras, camión, atender) y un botón para el que toca.
// - Cifras del último mes con eventos, calendario del mes, compras, últimos eventos y lo que más deja.
// Los botones abren Eventos directo en la vista que corresponde (abrirEnCalendario).
// Los cálculos están en js/logica/inicio.js. Las explicaciones, en js/ayuda.js.

import { leerEventos, leerMenu, leerBodega } from '../datos.js';
import { eventosSinCerrar, fechaComoTexto, separarPorFecha, textoHorario } from '../logica/eventos.js';
import { diasHasta, textoCuandoFalta, pasosDelEvento, cifrasDeInicio, diasDelMes } from '../logica/inicio.js';
import { resumenCompras } from '../logica/compras.js';
import { gananciaPorProducto } from '../logica/reportes.js';
import { porQueRevisarCarga } from '../logica/reservas.js';
import { historialParaAprender } from '../logica/historial.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { abrirEnCalendario } from './calendario.js';
import { crearAvisoEventos } from './aviso-eventos.js';
import { icono, CAMION } from '../iconos.js';
import { formatoPesos, formatoPorcentaje, escaparHtml, partesDeFecha, TEXTO_REVISAR } from './calendario-ayudantes.js';

const EVENTOS_EN_GRAFICO = 8;     // en celular se ven los últimos 5 (ver ESTILOS)
const PRODUCTOS_QUE_DEJAN = 5;
const COMPRAS_A_LA_VISTA = 5;

let raiz = null;
let insumos = {};         // { insumoId: insumo del Menú }, para los nombres de las compras
let productos = {};       // { productoId: producto del Menú }
let porRevisar = {};      // { eventoId: por qué hay que revisar su carga }

// "2026-12" → "diciembre"
const nombreDelMes = (mes) => new Date(`${mes}-15T12:00:00`).toLocaleDateString('es-CL', { month: 'long' });
const conMayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

// Botón que abre un evento (o el formulario) en Eventos.
function abre(vista, evento = null) {
  return `data-inicio="${vista}" ${evento ? `data-id="${escaparHtml(evento.id)}"` : ''}`;
}

// Título de una tarjeta que se toca entera y lleva a otro apartado.
function cabecera(titulo, ruta, nombreRuta) {
  return `<div class="cabecera"><h2>${titulo}</h2><a class="toca-todo ini-ir" href="#${ruta}" aria-label="Ir a ${nombreRuta}">${icono('sigue')}</a></div>`;
}

// ---------- Avisos ----------

// Un evento de otro día que nunca se cerró: la Caja sigue vendiendo en él.
function dibujarSinCerrar(eventos) {
  return eventosSinCerrar(eventos, fechaComoTexto()).map((evento) => {
    const { dia, mes, semana } = partesDeFecha(evento.fecha);
    return `
    <section class="tarjeta ini-sin-cerrar" role="alert">
      <div><h2>Quedó un evento sin cerrar</h2>
        <p>${escaparHtml(evento.tipo)} en ${escaparHtml(evento.lugar)}, ${semana} ${dia} ${mes}</p></div>
      <a class="boton" href="#caja">Ir a Caja</a>
    </section>`;
  }).join('');
}

// ---------- Próximo evento ----------

// El botón del paso que toca ahora.
function botonDelPaso(actual, evento) {
  const boton = (texto, vista) => `<button class="boton ini-boton toca-todo" ${abre(vista, evento)}>${texto}</button>`;
  const enlace = (texto, ruta) => `<a class="boton ini-boton toca-todo" href="#${ruta}">${texto}</a>`;
  switch (actual) {
    case 'carga': return boton('Elegir cuánto llevar', 'carga');
    case 'revisar': return boton('Revisar la carga', 'carga');
    case 'compras': return boton(evento.compras?.some((c) => c.comprado) ? 'Seguir con las compras' : 'Ir a las compras', 'compras');
    case 'camion': return enlace('Cargar el camión', 'inventario');
    case 'en-curso': return enlace('Seguir en Caja', 'caja');
    default: return enlace('Ir a Caja', 'caja');
  }
}

function dibujarProximo(evento) {
  if (!evento) {
    return `
    <section class="tarjeta se-toca ini-proximo">${CAMION}
      <h2>¿Cuándo es tu próximo evento?</h2><p>Créalo y la app te dice cuánto llevar.</p>
      <button class="boton ini-boton toca-todo" ${abre('nuevo')}>${icono('mas')}Crear evento</button>
    </section>`;
  }
  const revisar = porRevisar[evento.id];
  const { actual, pasos } = pasosDelEvento(evento, revisar);
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const falta = actual === 'en-curso' ? 'Se está atendiendo' : textoCuandoFalta(diasHasta(evento.fecha, fechaComoTexto()));
  return `
    <section class="tarjeta se-toca ini-proximo">${CAMION}
      <strong>${falta}</strong>
      <h2>${escaparHtml(evento.tipo)} en ${escaparHtml(evento.lugar)}</h2>
      <p>${conMayuscula(semana)} ${dia} ${mes}, ${escaparHtml(textoHorario(evento))}</p>
      ${revisar && actual === 'revisar' ? `<p class="ini-revisar">${icono('aviso')}${TEXTO_REVISAR[revisar]}</p>` : ''}
      <ol class="ini-pasos">${pasos.map(({ nombre, avance }) => `
        <li style="--avance: ${Math.round(avance * 100)}%">${nombre}<span class="ini-oculto">${avance === 1 ? ': listo' : ''}</span></li>`).join('')}</ol>
      ${botonDelPaso(actual, evento)}
    </section>`;
}

// ---------- Cifras ----------

// tono: "bien", "mal" o "" · flecha: "sube", "baja" o ""
function cifra({ nombre, valor, dibujo, color, detalle, tono = '', flecha = '', ruta }) {
  return `
    <a class="tarjeta se-toca ini-cifra" href="#${ruta}">
      <span>${nombre}</span><span class="cuadro" style="--fondo: var(--color-${color})">${icono(dibujo)}</span>
      <strong>${valor}</strong><small class="${tono}">${flecha ? icono(flecha) : ''}${detalle}</small>
    </a>`;
}

function comparacionDeVenta({ cambioVenta, mesAnterior }) {
  if (cambioVenta === null) return { detalle: 'En promedio' };
  const cambio = Math.round(cambioVenta * 100);
  if (cambio === 0) return { detalle: `Igual que en ${nombreDelMes(mesAnterior)}` };
  const [palabra, tono, flecha] = cambio > 0 ? ['más', 'bien', 'sube'] : ['menos', 'mal', 'baja'];
  return { detalle: `${Math.abs(cambio)} % ${palabra} que en ${nombreDelMes(mesAnterior)}`, tono, flecha };
}

function comparacionDeMerma({ merma, mermaPromedio }) {
  if (mermaPromedio === null) return { detalle: 'De lo vendido' };
  const promedio = `Tu promedio: ${conUnDecimal(mermaPromedio)}`;
  return merma > mermaPromedio ? { detalle: promedio, tono: 'mal', flecha: 'sube' } : { detalle: promedio, tono: 'bien', flecha: 'baja' };
}

const conUnDecimal = (fraccion) => `${(fraccion * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })} %`;

// Con al menos un evento propio cerrado, son solo de los propios: nunca se suma plata de ejemplo a la del dueño.
function dibujarCifras(historial) {
  const cifras = cifrasDeInicio(historial);
  if (!cifras) return '';
  const { eventos, vendido, ganancia, margen, ventaPromedio, merma } = cifras;
  const mes = nombreDelMes(cifras.mes);
  return [
    { nombre: `Vendiste en ${mes}`, valor: formatoPesos(vendido), dibujo: 'tienda', color: 'principal',
      detalle: `${eventos} ${eventos === 1 ? 'evento' : 'eventos'}`, ruta: 'reportes' },
    { nombre: `${ganancia < 0 ? 'Perdiste' : 'Ganaste'} en ${mes}`, valor: formatoPesos(Math.abs(ganancia)), dibujo: 'dinero', color: 'carbon', ruta: 'reportes',
      ...(ganancia < 0 ? { detalle: 'Costó más que lo vendido', tono: 'mal', flecha: 'baja' } : { detalle: `${formatoPorcentaje(margen)} de lo vendido`, tono: 'bien', flecha: 'sube' }) },
    { nombre: 'Venta por evento', valor: formatoPesos(ventaPromedio), dibujo: 'recibo', color: 'azul', ruta: 'reportes', ...comparacionDeVenta(cifras) },
    { nombre: 'Última merma', valor: conUnDecimal(merma), dibujo: 'inventario', color: 'cafe', ruta: 'reportes', ...comparacionDeMerma(cifras) },
  ].map(cifra).join('');
}

// ---------- Calendario del mes ----------

// El mes del próximo evento; sin eventos, el de hoy. Los días con evento se pueden tocar, y los que
// tienen que revisar su carga llevan un punto rojo.
function dibujarMes(proximos) {
  const hoy = fechaComoTexto();
  const mes = (proximos[0]?.fecha ?? hoy).slice(0, 7);
  const casillas = diasDelMes(mes).map((dia) => {
    if (dia === null) return '<li></li>';
    const fecha = `${mes}-${String(dia).padStart(2, '0')}`;
    const delDia = proximos.filter((evento) => evento.fecha === fecha);
    if (delDia.length === 0) return `<li class="${fecha === hoy ? 'ini-hoy' : ''}">${dia}</li>`;
    const conAviso = delDia.find((evento) => pasosDelEvento(evento, porRevisar[evento.id]).actual === 'revisar');
    const nombres = delDia.map((evento) => `${evento.tipo} en ${evento.lugar}`).join(' y ') + (conAviso ? '. Revisa la carga' : '');
    return `<li><button class="${delDia.includes(proximos[0]) ? 'ini-siguiente' : ''} ${conAviso ? 'ini-ojo' : ''}" ${abre('carga', conAviso ?? delDia[0])}
      title="${escaparHtml(nombres)}" aria-label="${dia}: ${escaparHtml(nombres)}">${dia}</button></li>`;
  });
  return `
    <section class="tarjeta se-toca ini-calendario">${cabecera(conMayuscula(nombreDelMes(mes)), 'calendario', 'Eventos')}
      <div class="ini-semana" aria-hidden="true">${[...'LMMJVSD'].map((letra) => `<span>${letra}</span>`).join('')}</div>
      <ol class="ini-dias">${casillas.join('')}</ol>
      <button class="boton boton-secundario ini-boton" ${abre('nuevo')}>${icono('mas')}Crear evento</button>
    </section>`;
}

// ---------- Compras del próximo evento (no se ve en celular: el próximo evento ya lleva a ellas) ----------

function dibujarCompras(evento) {
  const compras = evento?.compras ?? [];
  const { total, comprados, estimadoPendiente } = resumenCompras(compras);
  const cuerpo = () => {
    if (!evento?.carga) return '<p class="texto-suave">Aparecen al elegir la carga del próximo evento.</p>';
    if (total === 0) return '<p class="texto-suave">Nada que comprar: alcanza con tu bodega.</p>';
    const primeroLoQueFalta = [...compras].sort((a, b) => a.comprado - b.comprado).slice(0, COMPRAS_A_LA_VISTA);
    return `<p class="texto-suave">${comprados === total ? 'Todo comprado' : `Faltan ${total - comprados} · ${formatoPesos(estimadoPendiente)}`}</p>
      <ul class="ini-compras">${primeroLoQueFalta.map(({ insumoId, comprado, precio, costoEstimado }) => `
        <li class="${comprado ? 'ini-comprado' : ''}"><i>${comprado ? icono('listo') : ''}</i>
          <span>${escaparHtml(insumos[insumoId]?.nombre ?? insumoId)}</span><b>${formatoPesos(precio ?? costoEstimado)}</b></li>`).join('')}</ul>`;
  };
  const ir = evento?.carga
    ? `<button class="toca-todo ini-ir" ${abre('compras', evento)} aria-label="Ir a las compras">${icono('sigue')}</button>` : '';
  return `<section class="tarjeta ${ir ? 'se-toca' : ''} ini-lista-compras"><div class="cabecera"><h2>Compras</h2>${ir}</div>${cuerpo()}</section>`;
}

// ---------- Últimos eventos y lo que más deja ----------

// 542200 → "542 mil", 1087200 → "1,1 M"
function montoCorto(monto) {
  if (monto < 1000000) return `${Math.round(monto / 1000)} mil`;
  return `${(monto / 1000000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`;
}

// Cada barra es lo vendido; la parte oscura, lo ganado.
function dibujarGrafico(historial) {
  const ultimos = historial.slice(0, EVENTOS_EN_GRAFICO).reverse();
  if (ultimos.length === 0) return '';
  const tope = Math.max(...ultimos.map(({ cierre }) => cierre.totalVendido), 1);
  const barras = ultimos.map(({ evento, cierre: { totalVendido, ganancia } }) => {
    const { dia, mes } = partesDeFecha(evento.fecha);
    const ganado = totalVendido > 0 ? Math.max(0, ganancia / totalVendido) * 100 : 0;
    const detalle = `${evento.tipo}, ${dia} ${mes}: vendiste ${formatoPesos(totalVendido)} y ${ganancia < 0 ? 'perdiste' : 'ganaste'} ${formatoPesos(Math.abs(ganancia))}`;
    return `<li title="${escaparHtml(detalle)}"><b>${montoCorto(totalVendido)}</b>
      <i style="--alto: ${Math.max(0.02, totalVendido / tope)}; --ganado: ${ganado}%"></i><span>${dia} ${mes}</span></li>`;
  });
  return `
    <section class="tarjeta se-toca ini-ultimos">${cabecera('Tus últimos eventos', 'reportes', 'Reportes')}
      <p class="ini-leyenda"><span>Vendido</span><span>Ganado</span></p>
      <ol class="ini-grafico">${barras.join('')}</ol>
    </section>`;
}

function dibujarLoQueDeja(historial) {
  const mejores = gananciaPorProducto(historial).slice(0, PRODUCTOS_QUE_DEJAN).filter(({ ganancia }) => ganancia > 0);
  if (mejores.length === 0) return '';
  return `
    <section class="tarjeta se-toca ini-deja">${cabecera('Lo que más te deja', 'reportes', 'Reportes')}
      <ol>${mejores.map(({ productoId, nombre, ganancia }) => `
        <li style="--parte: ${(ganancia / mejores[0].ganancia) * 100}%"><span>${escaparHtml(productos[productoId]?.nombre ?? nombre ?? productoId)}</span><b>${formatoPesos(ganancia)}</b></li>`).join('')}</ol>
    </section>`;
}

// ---------- Dibujar y escuchar ----------

async function dibujar() {
  const eventos = await leerEventos();
  const { proximos } = separarPorFecha(eventos, fechaComoTexto());
  const historial = historialParaAprender(eventos, eventosPasados);
  const propios = historial.filter(({ ejemplo }) => !ejemplo);
  raiz.innerHTML = `
    ${dibujarSinCerrar(eventos)}
    ${dibujarProximo(proximos[0])}
    ${dibujarCifras(propios.length > 0 ? propios : historial)}
    ${dibujarMes(proximos)}
    ${dibujarCompras(proximos[0])}
    ${dibujarGrafico(historial)}
    ${dibujarLoQueDeja(historial)}
    <p class="ini-ejemplo">${propios.length > 0 ? 'Los gráficos incluyen eventos de ejemplo' : 'Las cifras son de eventos de ejemplo'}</p>`;
}

// Completa los nombres del Menú y busca los eventos cuya carga hay que revisar. Con la cuenta, el Menú y
// la bodega pueden tardar o fallar: por eso Inicio se dibuja antes, y si no se puede saber, sigue sin ellos.
async function completar() {
  const miRaiz = raiz;
  try {
    const [eventos, menu, bodega] = await Promise.all([leerEventos(), leerMenu(), leerBodega()]);
    const porId = (lista) => Object.fromEntries(lista.map((dato) => [dato.id, dato]));
    [productos, insumos] = [porId(menu.productos), porId(menu.insumos)];
    const datos = { eventos, bodega, hoy: fechaComoTexto(), idsDelMenu: new Set(menu.productos.map((p) => p.id)) };
    porRevisar = Object.fromEntries(eventos.map((evento) => [evento.id, porQueRevisarCarga(evento, datos)]));
    if (raiz === miRaiz) await dibujar();
  } catch (error) {
    console.warn('Inicio: no se pudo leer el Menú o la bodega:', error);
  }
}

function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-inicio]');
  if (!boton) return;
  abrirEnCalendario(boton.dataset.inicio, boton.dataset.id);
}

// Con los eventos recién subidos a la cuenta.
function volverADibujar() {
  dibujar().then(completar).catch((error) => console.error('Error en Inicio:', error));
}

export async function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'inicio';
  raiz.addEventListener('click', alHacerClic);
  contenedor.append(crearAvisoEventos(volverADibujar), raiz);
  porRevisar = {};
  completar();
  await dibujar();   // si no se pueden leer los eventos, el error lo muestra app.js con "Reintentar"
}

// Estilos solo de Inicio. Lo que se repite en otros apartados está en css/estilos.css.
const ESTILOS = `
  /* Celular: 2 columnas. Las cifras ocupan una; lo demás, las dos. */
  .inicio { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .inicio > * { grid-column: 1 / -1; margin: 0; }
  .inicio > .ini-cifra { grid-column: span 1; }
  .inicio > .ini-lista-compras { display: none; }
  .inicio ol, .inicio ul { list-style: none; margin: 0; padding: 0; }
  .inicio button:not(.boton) { border: none; background: none; font: inherit; color: inherit; cursor: pointer; }
  .inicio .boton { position: relative; }
  .inicio .ini-boton { width: 100%; }
  .inicio .cabecera .ini-ir.ini-ir { display: grid; place-items: center; padding: 0; color: var(--color-principal-oscuro); }
  .ini-oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ini-ejemplo { color: var(--color-texto-suave); font-size: 0.8rem; text-align: center; }

  .ini-sin-cerrar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; background: var(--color-mal-suave); }
  .ini-sin-cerrar h2, .ini-sin-cerrar p { margin: 0; overflow-wrap: anywhere; }

  /* Próximo evento */
  .ini-proximo { display: flex; flex-direction: column; background: var(--color-principal); color: #fff; }
  .ini-proximo .dibujo-camion { position: absolute; top: 12px; right: 12px; width: 100px; }
  .ini-proximo > strong, .ini-proximo h2 { margin-right: 108px; font-weight: 600; }
  .ini-proximo h2 { margin-block: 2px 4px; font-size: 1.35rem; font-weight: 700; letter-spacing: -0.02em; overflow-wrap: anywhere; }
  .ini-proximo p { margin: 0; }
  .ini-proximo .ini-revisar { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-weight: 600; }
  .ini-proximo .ini-pasos { display: flex; gap: 6px; margin: auto 0 14px; padding-top: 16px; }
  .ini-pasos li { flex: 1; font-size: 0.78rem; font-weight: 550; }
  .ini-pasos li::before {
    content: ''; display: block; height: 5px; margin-bottom: 6px; border-radius: 3px;
    background: linear-gradient(90deg, #fff var(--avance), rgb(255 255 255 / 0.32) var(--avance));
  }
  .ini-proximo .boton { position: static; background: #fff; color: var(--color-principal-oscuro); }

  /* Cifras */
  .inicio .ini-cifra { display: grid; align-content: start; gap: 4px; color: inherit; text-decoration: none; }
  .ini-cifra > span:first-child { min-height: 2.6em; padding-right: 42px; color: var(--color-texto-suave); font-size: 0.85rem; line-height: 1.3; }
  .ini-cifra .cuadro { position: absolute; top: 12px; right: 12px; width: 34px; height: 34px; border-radius: 10px; }
  .ini-cifra .cuadro .icono { width: 18px; height: 18px; }
  .ini-cifra strong { font-size: 1.25rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  .ini-cifra small { display: flex; align-items: center; gap: 5px; color: var(--color-texto-suave); font-size: 0.8rem; font-weight: 550; line-height: 1.3; }
  .ini-cifra .bien { color: var(--color-bien); }
  .ini-cifra .mal { color: var(--color-mal); }
  .ini-cifra small .icono { width: 15px; height: 15px; }

  /* Calendario */
  .ini-calendario { display: flex; flex-direction: column; }
  .ini-calendario .boton { margin-top: auto; }
  .ini-semana, .ini-dias { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); text-align: center; }
  .ini-semana { color: var(--color-texto-suave); font-size: 0.75rem; font-weight: 600; }
  .inicio .ini-dias { gap: 2px; margin: 4px 0 12px; font-size: 0.95rem; font-variant-numeric: tabular-nums; }
  .ini-dias li { display: grid; place-items: center; height: 42px; border-radius: 10px; }
  .ini-dias .ini-hoy { box-shadow: inset 0 0 0 1px var(--color-borde); font-weight: 700; }
  .inicio .ini-dias button { position: relative; width: 100%; height: 100%; padding: 0; border-radius: 10px; background: var(--color-principal-suave); color: var(--color-principal-oscuro); font-weight: 700; }
  .inicio .ini-dias button:hover, .inicio .ini-dias .ini-siguiente { background: var(--color-principal); color: #fff; }

  .inicio .ini-dias .ini-ojo::after { content: ''; position: absolute; top: 4px; right: 4px; width: 9px; height: 9px; border: 1.5px solid #fff; border-radius: 50%; background: var(--color-mal); }

  /* Compras */
  .ini-compras li { display: flex; align-items: center; gap: 10px; min-height: 50px; border-top: 1px solid var(--color-borde); font-weight: 550; }
  .ini-compras li:first-child { border-top: none; }
  .ini-compras i { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 8px; box-shadow: inset 0 0 0 2px #c4c8ce; color: #fff; }
  .ini-compras i .icono { width: 16px; height: 16px; stroke-width: 3; }
  .ini-compras span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .ini-comprado i { background: var(--color-bien); box-shadow: none; }
  .ini-comprado span { color: var(--color-texto-suave); text-decoration: line-through; }

  /* Últimos eventos */
  .ini-leyenda { display: flex; gap: 14px; color: var(--color-texto-suave); font-size: 0.8rem; }
  .ini-leyenda span::before { content: ''; display: inline-block; width: 11px; height: 11px; margin-right: 6px; border-radius: 3px; background: var(--color-principal-claro); }
  .ini-leyenda span + span::before { background: var(--color-principal); }
  .inicio .ini-grafico { display: flex; gap: 6px; height: 180px; }
  .ini-grafico li { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; min-width: 0; }
  .ini-grafico b { font-size: 0.75rem; font-weight: 600; white-space: nowrap; }
  .ini-grafico i { flex: none; display: flex; align-items: end; width: 100%; height: calc((100% - 46px) * var(--alto)); max-width: 52px; border-radius: 7px; overflow: hidden; background: var(--color-principal-claro); }
  .ini-grafico i::after { content: ''; width: 100%; height: var(--ganado); background: var(--color-principal); }
  .ini-grafico span { color: var(--color-texto-suave); font-size: 0.75rem; white-space: nowrap; }

  /* Lo que más te deja */
  .inicio .ini-deja ol { display: grid; gap: 12px; }
  .ini-deja li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 8px; font-weight: 550; }
  .ini-deja li::after { content: ''; width: 100%; height: 7px; border-radius: 4px; background: linear-gradient(90deg, var(--color-principal) var(--parte), var(--color-gris) var(--parte)); }
  .ini-deja b, .ini-compras b { font-weight: 650; font-variant-numeric: tabular-nums; }

  @media (max-width: 379px) { .ini-cifra > span:first-child { padding-right: 36px; font-size: 0.8rem; } }
  @media (max-width: 639px) { .ini-grafico li:nth-last-child(n + 6) { display: none; } }
  /* Tablet: el calendario y las compras quedan lado a lado */
  @media (min-width: 640px) {
    .inicio { gap: 14px; }
    .inicio > .ini-calendario, .inicio > .ini-lista-compras { display: flex; flex-direction: column; grid-column: span 1; }
    .ini-cifra > span:first-child { min-height: 0; }
  }
  /* Computador: 12 columnas. Primero las cifras, como en un panel */
  @media (min-width: 1000px) {
    .inicio { grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; }
    .inicio .tarjeta { padding: 18px 20px; }
    .inicio > .ini-sin-cerrar { order: -2; }
    .inicio > .ini-cifra { grid-column: span 3; order: -1; }
    .ini-cifra strong { font-size: 1.55rem; }
    .inicio > .ini-proximo { grid-column: span 5; min-height: 380px; }
    .inicio > .ini-calendario { grid-column: span 4; }
    .inicio > .ini-lista-compras { grid-column: span 3; }
    .inicio > .ini-ultimos { grid-column: span 8; }
    .inicio > .ini-deja { grid-column: span 4; }
    .ini-proximo .dibujo-camion { position: static; order: 1; align-self: flex-end; width: min(240px, 62%); margin: auto 0; }
    .ini-proximo > strong, .ini-proximo h2 { margin-right: 0; }
    .ini-proximo h2 { font-size: 1.6rem; }
    .ini-proximo .ini-pasos { order: 2; margin-top: 0; }
    .ini-proximo .boton { order: 3; }
    .inicio .ini-grafico { height: 220px; }
  }
  /* Monitor grande: el gráfico y el camión crecen con la pantalla */
  @media (min-width: 1600px) {
    .ini-grafico i { max-width: 84px; }
    .inicio .ini-grafico { height: 250px; }
    .ini-proximo .dibujo-camion { width: min(280px, 62%); }
  }
`;
