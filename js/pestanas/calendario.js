// Apartado Eventos: el calendario del mes, los eventos que vienen y los pasados.
// Al tocar un evento se abre con todo lo suyo: sus pasos, cuánto llevar (calendario-carga.js) y sus compras
// (calendario-compras.js). También crea, edita y elimina eventos.
// Responsable: Vicente (Persona 2). En la pantalla se llama "Eventos"; su dirección sigue siendo #calendario.
//
// De dónde vienen los datos:
// - Eventos creados aquí: se guardan con js/datos.js (en la cuenta del dueño o, sin sesión, en el navegador).
// - Productos y precios base: del Menú. Tipos de evento y horario habitual: de Ajustes (Simon).
//   Se leen cada vez que se abre, para ver los cambios del dueño.
// - Eventos pasados: datos-simulados/eventos-pasados.js (15 eventos inventados, marcados como "Ejemplo").

import { leerEventos, leerEvento, guardarEvento, eliminarEvento, leerMenu, leerNegocio, leerBodega } from '../datos.js';
import {
  ASISTENCIAS, fechaComoTexto, productosDelTipo, revisarEvento, separarPorFecha, totalVendido,
  terminaAlDiaSiguiente, textoHorario, conCambiosDelFormulario, motivoParaNoEliminar,
  separarPorMenu, nombresDeTipos, motivoParaNoEditar,
} from '../logica/eventos.js';
import { pasosDelEvento } from '../logica/inicio.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { formatoPesos, escaparHtml, partesDeFecha, leerNumero, limpiarEntero } from './calendario-ayudantes.js';
import { mostrarCarga, ponerAlDiaLaBodega, ESTILOS_CARGA } from './calendario-carga.js';
import { mostrarCompras, ESTILOS_COMPRAS } from './calendario-compras.js';
import { dibujarMes, nombreDelMes, conMayuscula, sumarMeses } from './mes.js';
import { resumenCompras } from '../logica/compras.js';
import { cargaConfirmada } from '../logica/inventario.js';
import { agruparPorCategoria } from '../logica/menu.js';
import { porQueRevisarCarga, cambiaLaSugerencia } from '../logica/reservas.js';
import { tarjetaDeError, textoNoSeGuardo } from './aviso-error.js';
import { crearAvisoEventos } from './aviso-eventos.js';
import { icono } from '../iconos.js';

const PASADOS_A_LA_VISTA = 4;

let raiz = null;
let avisoEventos = null;      // eventos de este dispositivo que no están en la cuenta (solo en la lista)
let ocupado = false;          // mientras se guarda algo, un segundo toque no hace nada
let productos = [];           // los del Menú
let eventosGuardados = [];    // para proponer el horario del último evento de cada tipo
let negocio = { tiposEvento: [] };  // lo que el dueño configuró en Ajustes
let vista = 'lista';          // "lista", "evento" o "formulario"
let mesALaVista = null;       // "2027-01", el mes del calendario. null: el del próximo evento
let todosLosPasados = false;  // si se tocó "Ver todos"
let borrador = null;          // el evento que se está creando o editando
let eventoAbierto = null;     // el evento que se está viendo
let revisarAbierto = '';      // por qué hay que revisar su carga (ver porQueRevisarCarga)
let productosTocados = false; // si el dueño ya cambió los productos a mano
let problemas = [];           // lo que falta para poder guardar
let mensaje = null;           // aviso arriba: { texto, tono }, con tono "" (bien), "mal" u "ojo"
let pedido = null;            // vista que pidió otra pestaña (ej.: Inicio) para cuando se abra Eventos

// ---------- Ayudantes ----------

function buscarProducto(productoId) {
  return productos.find((producto) => producto.id === productoId);
}

// Horario que se propone para un tipo de evento, lo primero que haya de:
// 1. el último evento de ese tipo que creó el dueño;
// 2. el horario habitual que escribió en Ajustes;
// 3. los eventos de ejemplo (ej: Feria de 12:00 a 20:00).
function horarioHabitual(nombreTipo) {
  const propio = eventosGuardados.findLast((evento) => evento.tipo === nombreTipo);
  if (propio) return { horaInicio: propio.horaInicio, horaFin: propio.horaFin };
  if (negocio.horario) return { horaInicio: negocio.horario.inicio, horaFin: negocio.horario.fin };
  const ejemplo = eventosPasados.find(({ evento }) => evento.tipo === nombreTipo);
  return ejemplo ? { horaInicio: ejemplo.evento.horaInicio, horaFin: ejemplo.evento.horaFin } : null;
}

// ---------- Borrador del formulario ----------

function borradorNuevo() {
  return {
    tipo: '', fecha: '', horaInicio: '', horaFin: '', lugar: '', asistencia: 'media',
    estado: 'planificado', precios: {},  // precios: { productoId: precio } de los productos elegidos
  };
}

function borradorDesdeEvento(evento) {
  const precios = Object.fromEntries(evento.productos.map(({ productoId, precio }) => [productoId, precio]));
  return { ...evento, precios };
}

// Convierte el borrador en el evento que se guarda (formato acordado en el PR #5).
function eventoDesdeBorrador() {
  const { precios, ...datos } = borrador;
  return {
    ...datos,
    lugar: datos.lugar.trim(),
    productos: Object.entries(precios).map(([productoId, precio]) => ({ productoId, precio: leerNumero(precio) })),
  };
}

// Al elegir el tipo: se marcan sus productos habituales (si el dueño no los cambió a mano)
// y se propone su horario habitual (si todavía no hay horario).
function alElegirTipo(nombreTipo) {
  borrador.tipo = nombreTipo;
  if (!productosTocados) {
    borrador.precios = Object.fromEntries(
      productosDelTipo(nombreTipo, negocio).map(buscarProducto).filter(Boolean)
        .map((producto) => [producto.id, producto.precioBase]),
    );
  }
  const horario = horarioHabitual(nombreTipo);
  if (horario && !borrador.horaInicio && !borrador.horaFin) Object.assign(borrador, horario);
}

// ---------- Acciones ----------

function abrirFormulario(evento = null) {
  const motivo = evento ? motivoParaNoEditar(evento) : '';
  if (motivo) {
    mensaje = { texto: motivo, tono: 'mal' };
    return;
  }
  vista = 'formulario';
  borrador = evento ? borradorDesdeEvento(evento) : borradorNuevo();
  productosTocados = Boolean(evento);
  problemas = [];
  mensaje = null;
}

function volverALaLista(aviso = null) {
  vista = 'lista';
  borrador = null;
  eventoAbierto = null;
  problemas = [];
  mensaje = aviso;
}

function abrirEvento(evento, aviso = null) {
  if (!evento) {
    volverALaLista({ texto: 'Este evento ya no existe: se eliminó en otra ventana.', tono: 'mal' });
    return;
  }
  vista = 'evento';
  eventoAbierto = evento;
  borrador = null;
  mensaje = aviso;
}

async function guardar() {
  const evento = eventoDesdeBorrador();
  problemas = revisarEvento(evento, fechaComoTexto());
  if (problemas.length > 0) return;
  const nuevo = !evento.id;
  // Se lee de nuevo el evento: otra pantalla pudo guardarle la carga o las compras mientras se editaba.
  const guardado = nuevo ? null : await leerEvento(evento.id);
  const motivo = guardado ? motivoParaNoEditar(guardado) : '';   // pudo abrirse en Caja mientras se editaba
  if (motivo) {
    volverALaLista({ texto: motivo, tono: 'mal' });
    return;
  }
  const listo = await guardarEvento(guardado ? conCambiosDelFormulario(guardado, evento) : evento);
  const revisar = guardado?.carga && !cargaConfirmada(guardado) && cambiaLaSugerencia(guardado, evento);
  if (nuevo) abrirEvento(listo, { texto: 'Evento creado. Ahora elige cuánto llevar.' });
  else abrirEvento(listo, { texto: `Cambios guardados.${revisar ? ' La sugerencia puede haber cambiado: revisa la carga.' : ''}`, tono: revisar ? 'ojo' : '' });
}

async function eliminar(id) {
  const evento = await leerEvento(id);
  if (!evento) {
    volverALaLista();
    return;
  }
  const motivo = motivoParaNoEliminar(evento);
  if (motivo) {
    mensaje = { texto: motivo, tono: 'mal' };
    return;
  }
  const { dia, mes } = partesDeFecha(evento.fecha);
  const { comprados } = resumenCompras(evento.compras);
  const avisoCompras = comprados > 0
    ? ' Lo que ya compraste sigue en la bodega, pero esas compras dejan de contar en Contabilidad.'
    : '';
  if (!confirm(`¿Eliminar el evento "${evento.tipo}" del ${dia} de ${mes}?${avisoCompras} No se puede deshacer.`)) return;
  await eliminarEvento(id);
  volverALaLista({ texto: 'Evento eliminado.' });
}

// ---------- Pantalla: lista ----------

function dibujarMensaje() {
  return mensaje ? `<p class="mensaje ${mensaje.tono ?? ''}" role="status">${escaparHtml(mensaje.texto)}</p>` : '';
}

// Lo que le falta a un evento, en pocas palabras: [texto, tono].
function estadoDelEvento(evento, revisar) {
  const { comprados, total } = resumenCompras(evento.compras);
  return {
    'en-curso': ['Atendiendo', 'bien'],
    revisar: ['Revisa la carga', 'mal'],
    carga: ['Elegir carga', ''],
    compras: [evento.compras ? `Compras ${comprados} de ${total}` : 'Ver compras', 'ojo'],
    camion: ['Cargar camión', 'ojo'],
    atender: ['Listo', 'bien'],
  }[pasosDelEvento(evento, revisar).actual];
}

function dibujarFecha(evento, clase = '') {
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  return `<span class="fecha-dia ${clase}">${clase ? mes : semana}<strong>${dia}</strong></span>`;
}

function dibujarEventoProximo(evento, revisar) {
  const [texto, tono] = estadoDelEvento(evento, revisar);
  return `
    <li><button type="button" class="fila" data-accion="abrir" data-id="${escaparHtml(evento.id)}">
      ${dibujarFecha(evento)}
      <span class="fila-texto"><strong>${escaparHtml(evento.tipo)}</strong>
        <small>${escaparHtml(evento.lugar)}</small><small>${escaparHtml(textoHorario(evento))}</small></span>
      <span class="etiqueta ${tono}">${texto}</span>
    </button></li>`;
}

function dibujarEventoPasado({ evento, ventas, cierre, ejemplo }) {
  let monto = '<small>Sin ventas</small>';
  if (cierre) {   // no cuenta los pedidos que quedaron por pagar
    monto = `${formatoPesos(cierre.totalVendido)}<small class="${cierre.ganancia < 0 ? 'mal' : 'bien'}">${cierre.ganancia < 0 ? '−' : '+'}${formatoPesos(Math.abs(cierre.ganancia))}</small>`;
  } else if (ventas) monto = `${formatoPesos(totalVendido(ventas))}<small class="mal">Sin cerrar</small>`;
  return `
    <li class="fila">
      ${dibujarFecha(evento, 'pasada')}
      <span class="fila-texto"><strong>${escaparHtml(evento.tipo)}${ejemplo ? ' <span class="etiqueta">Ejemplo</span>' : ''}</strong>
        <small>${escaparHtml(evento.lugar)}</small></span>
      <span class="fila-monto">${monto}</span>
    </li>`;
}

// Pasados: los 15 simulados y los creados aquí que ya pasaron o se cerraron en Caja (con sus ventas).
function juntarPasados(guardados) {
  return [
    ...eventosPasados.map((registro) => ({ ...registro, ejemplo: true })),
    ...guardados.map((evento) => ({ evento, ventas: evento.ventas ?? null, cierre: evento.cierre ?? null })),
  ].sort((a, b) => b.evento.fecha.localeCompare(a.evento.fecha));
}

async function dibujarLista() {
  const hoy = fechaComoTexto();
  const [eventos, bodega] = await Promise.all([leerEventos(), leerBodega()]);
  eventosGuardados = eventos;
  const guardados = separarPorFecha(eventos, hoy);
  const datos = { eventos, bodega, hoy, idsDelMenu: idsDelMenu() };
  const revisar = Object.fromEntries(guardados.proximos.map((evento) => [evento.id, porQueRevisarCarga(evento, datos)]));
  const pasados = juntarPasados(guardados.pasados);
  const mes = mesALaVista ?? (guardados.proximos[0]?.fecha ?? hoy).slice(0, 7);
  const [ano] = mes.split('-');

  raiz.innerHTML = `
    ${dibujarMensaje()}
    <div class="cal-columnas">
      <section class="tarjeta cal-mes">
        <div class="cabecera">
          <button type="button" class="boton-redondo" data-accion="mes" data-id="-1" aria-label="Mes anterior">${icono('vuelve')}</button>
          <h2>${conMayuscula(nombreDelMes(mes))} ${ano}</h2>
          <button type="button" class="boton-redondo" data-accion="mes" data-id="1" aria-label="Mes siguiente">${icono('sigue')}</button>
        </div>
        ${dibujarMes({ mes, hoy, proximos: guardados.proximos, pasados: pasados.map(({ evento }) => evento),
          conAviso: (evento) => estadoDelEvento(evento, revisar[evento.id])[1] === 'mal',
          alTocar: (evento) => `data-accion="abrir" data-id="${escaparHtml(evento.id)}"` })}
        <button type="button" class="boton ancho" data-accion="nuevo">${icono('mas')}Crear evento</button>
      </section>
      <section class="tarjeta">
        <h2>Próximos</h2>
        ${guardados.proximos.length
          ? `<ul class="lista">${guardados.proximos.map((evento) => dibujarEventoProximo(evento, revisar[evento.id])).join('')}</ul>`
          : '<p class="texto-suave">No hay eventos planificados.</p>'}
      </section>
    </div>
    <section class="tarjeta">
      <div class="cabecera"><h2>Pasados</h2>
        <button type="button" class="boton-texto" data-accion="ver-pasados">${todosLosPasados ? 'Ver menos' : 'Ver todos'}</button></div>
      <ul class="lista">${pasados.slice(0, todosLosPasados ? pasados.length : PASADOS_A_LA_VISTA).map(dibujarEventoPasado).join('')}</ul>
    </section>`;
}

const idsDelMenu = () => new Set(productos.map((producto) => producto.id));

// ---------- Pantalla: un evento ----------

const ETAPAS = { Carga: 'menu', Compras: 'carro', Camión: 'camion', Atender: 'tienda' };

// Los 4 pasos. Carga y Compras bajan a su parte de la pantalla; Camión y Atender llevan a su apartado.
function dibujarEtapas({ actual, pasos }) {
  const lugar = { revisar: 0, carga: 0, compras: 1, camion: 2 }[actual] ?? 3;
  return `<ol class="cal-etapas">${pasos.map(({ nombre, avance }, i) => {
    const dibujo = `<i>${icono(avance === 1 ? 'listo' : ETAPAS[nombre])}</i>${nombre}`;
    const clase = avance === 1 ? 'hecha' : i === lugar ? 'ahora' : '';
    const destino = { Camión: `href="#inventario" ${abreCarga()}`, Atender: 'href="#caja"' }[nombre];
    return `<li class="${clase}">${destino ? `<a ${destino}>${dibujo}</a>`
      : `<button type="button" data-accion="ir-a" data-id="${nombre.toLowerCase()}">${dibujo}</button>`}</li>`;
  }).join('')}</ol>`;
}

// Los enlaces a Inventario abren "Cargar camión" con este evento (los atiende app.js).
function abreCarga() {
  return `data-inventario="carga" data-id="${escaparHtml(eventoAbierto.id)}"`;
}

function botonSiguiente(actual) {
  const [texto, ruta] = {
    camion: ['Cargar el camión', 'inventario'], atender: ['Ir a Caja', 'caja'], 'en-curso': ['Seguir en Caja', 'caja'],
  }[actual] ?? [];
  return texto ? `<a class="boton ancho cal-siguiente" href="#${ruta}" ${actual === 'camion' ? abreCarga() : ''}>${texto}</a>` : '';
}

function dibujarCabeza() {
  const evento = eventoAbierto;
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const pasos = pasosDelEvento(evento, revisarAbierto);
  const cantidad = evento.productos.length;
  const id = escaparHtml(evento.id);
  raiz.querySelector('[data-zona="cabeza"]').innerHTML = `
    ${dibujarMensaje()}
    <section class="tarjeta">
      <div class="cabecera cal-titulo">
        <h2>${escaparHtml(evento.tipo)} en ${escaparHtml(evento.lugar)}</h2>
        ${pasos.actual === 'en-curso' ? '<span class="etiqueta bien">Atendiendo</span>' : `
        <button type="button" class="boton-redondo" data-accion="editar" data-id="${id}" aria-label="Editar evento" title="Editar">${icono('editar')}</button>
        <button type="button" class="boton-redondo" data-accion="eliminar" data-id="${id}" aria-label="Eliminar evento" title="Eliminar">${icono('borrar')}</button>`}
      </div>
      <p class="texto-suave">${conMayuscula(semana)} ${dia} ${mes}, ${escaparHtml(textoHorario(evento))} · asistencia ${escaparHtml(evento.asistencia)}
        · ${cantidad} ${cantidad === 1 ? 'producto' : 'productos'}</p>
      ${dibujarEtapas(pasos)}
      ${botonSiguiente(pasos.actual)}
    </section>`;
}

// Por qué hay que revisar la carga del evento abierto, con los datos de este momento.
async function revisarEventoAbierto() {
  const [eventos, bodega] = await Promise.all([leerEventos(), leerBodega()]);
  revisarAbierto = porQueRevisarCarga(eventoAbierto, { eventos, bodega, hoy: fechaComoTexto(), idsDelMenu: idsDelMenu() });
}

async function dibujarEvento() {
  await revisarEventoAbierto();
  const { actual } = pasosDelEvento(eventoAbierto, revisarAbierto);
  const primero = ['carga', 'revisar'].includes(actual) ? '' : 'cal-compras-primero';   // en celular, arriba lo que toca
  raiz.innerHTML = `
    <button type="button" class="boton-texto" data-accion="lista">${icono('vuelve')}Eventos</button>
    <div data-zona="cabeza"></div>
    <div class="cal-columnas cal-evento ${primero}"><div data-zona="carga"></div><div data-zona="compras"></div></div>`;
  dibujarCabeza();
  await mostrarCarga(raiz.querySelector('[data-zona="carga"]'), eventoAbierto, { revisar: revisarAbierto, alGuardar: alGuardarCarga });
  await dibujarCompras();
}

function dibujarCompras() {
  return mostrarCompras(raiz.querySelector('[data-zona="compras"]'), eventoAbierto, { alCambiar: alCambiarCompras });
}

// La carga nueva cambia los pasos y la lista de compras.
async function alGuardarCarga(evento) {
  eventoAbierto = evento;
  revisarAbierto = '';
  mensaje = null;
  dibujarCabeza();
  await dibujarCompras();
  if (evento.compras?.some((compra) => !compra.comprado)) bajarA('compras');
}

// Lo comprado entró a la bodega: cambian los pasos y lo que falta comprar para la carga.
async function alCambiarCompras(evento) {
  eventoAbierto = evento;
  mensaje = null;
  await revisarEventoAbierto();
  dibujarCabeza();
  await ponerAlDiaLaBodega();
}

function bajarA(zona) {
  raiz.querySelector(`[data-zona="${zona}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Pantalla: formulario ----------

function dibujarProblemas() {
  if (problemas.length === 0) return '';
  return `
    <div class="mensaje mal" role="alert">
      <strong>Falta completar:</strong>
      <ul>${problemas.map((problema) => `<li>${problema}</li>`).join('')}</ul>
    </div>`;
}

function dibujarAsistencia() {
  return ASISTENCIAS.map((nivel) => `
    <label class="cal-opcion">
      <input type="radio" name="cal-asistencia" data-campo="asistencia" value="${nivel}" ${borrador.asistencia === nivel ? 'checked' : ''}>
      <span>${nivel[0].toUpperCase()}${nivel.slice(1)}</span>
    </label>`).join('');
}

// Aviso bajo el precio cuando es distinto del precio base.
function textoPrecioBase(producto, precio) {
  return leerNumero(precio) === producto.precioBase ? '' : `base ${formatoPesos(producto.precioBase)}`;
}

function dibujarProducto(producto) {
  const elegido = producto.id in borrador.precios;
  const precio = elegido ? borrador.precios[producto.id] : producto.precioBase;
  return `
    <li class="cal-producto ${elegido ? 'cal-producto-elegido' : ''}">
      <label class="cal-producto-nombre">
        <input type="checkbox" data-producto="${escaparHtml(producto.id)}" ${elegido ? 'checked' : ''}>
        <span>${escaparHtml(producto.nombre)}</span>
      </label>
      <label class="cal-precio">
        <span aria-hidden="true">$</span>
        <input type="text" inputmode="numeric" data-precio="${escaparHtml(producto.id)}" value="${escaparHtml(precio)}"
          aria-label="Precio de ${escaparHtml(producto.nombre)} en este evento" ${elegido ? '' : 'disabled'}>
      </label>
      <small class="cal-base" data-base="${escaparHtml(producto.id)}">${elegido ? textoPrecioBase(producto, precio) : ''}</small>
    </li>`;
}

// Productos de este evento que el dueño ya borró del Menú: solo se pueden quitar.
function dibujarBorrados() {
  const elegidos = Object.keys(borrador.precios).map((productoId) => ({ productoId }));
  const { borrados } = separarPorMenu(elegidos, productos);
  if (borrados.length === 0) return '';
  return `
    <div class="mensaje ojo">
      <strong>Ya no están en el Menú: no entran en la carga</strong>
      <ul class="cal-productos">${borrados.map(({ productoId }) => `
        <li class="cal-borrado">
          <span>${escaparHtml(productoId)}</span>
          <button type="button" class="boton boton-secundario" data-accion="quitar-producto" data-id="${escaparHtml(productoId)}">Quitar</button>
        </li>`).join('')}</ul>
    </div>`;
}

const todosElegidos = () => productos.every(({ id }) => id in borrador.precios);

function dibujarProductos() {
  if (productos.length === 0) return '<p>Tu Menú está vacío. <a href="#menu">Agrega productos en el Menú →</a></p>';
  return dibujarBorrados() + agruparPorCategoria(productos).map(({ categoria, productos: deLaCategoria }) => `
      <h3 class="cal-categoria">${escaparHtml(categoria)}</h3>
      <ul class="cal-productos">${deLaCategoria.map(dibujarProducto).join('')}</ul>`).join('');
}

// Aviso bajo el horario cuando el evento termina después de la medianoche.
function notaHorario() {
  if (!borrador.horaInicio || !borrador.horaFin || !terminaAlDiaSiguiente(borrador)) return '';
  return 'Termina al día siguiente, después de la medianoche.';
}

function dibujarFormulario() {
  const hoy = fechaComoTexto();
  const opcionesTipo = nombresDeTipos(negocio, [borrador]).map((nombre) =>
    `<option value="${escaparHtml(nombre)}" ${borrador.tipo === nombre ? 'selected' : ''}>${escaparHtml(nombre)}</option>`).join('');
  const elegidos = Object.keys(borrador.precios).length;

  raiz.innerHTML = `
    ${dibujarProblemas()}
    <div class="cal-columnas cal-formulario">
      <section class="tarjeta">
        <h2>${borrador.id ? 'Editar evento' : 'Nuevo evento'}</h2>
        <label class="campo">Tipo
          <select data-campo="tipo"><option value="">Elige un tipo…</option>${opcionesTipo}</select>
        </label>
        <label class="campo">Fecha
          <input type="date" data-campo="fecha" min="${hoy}" value="${escaparHtml(borrador.fecha)}">
        </label>
        <div class="cal-horario">
          <label class="campo">Desde <input type="time" data-campo="horaInicio" value="${escaparHtml(borrador.horaInicio)}"></label>
          <label class="campo">Hasta <input type="time" data-campo="horaFin" value="${escaparHtml(borrador.horaFin)}"></label>
        </div>
        <p class="cal-nota" id="cal-nota-horario">${notaHorario()}</p>
        <label class="campo">Lugar
          <input type="text" data-campo="lugar" maxlength="80" placeholder="Ej.: Plaza Ñuñoa" value="${escaparHtml(borrador.lugar)}">
        </label>
        <fieldset class="cal-asistencia">
          <legend>Asistencia esperada</legend>
          ${dibujarAsistencia()}
        </fieldset>
      </section>
      <section class="tarjeta">
        <div class="cabecera"><h2>Productos y precios</h2>
          ${productos.length > 0 ? `<button type="button" class="boton-texto" data-accion="todos-productos">${todosElegidos() ? 'Quitar todo' : 'Marcar todo'}</button>` : ''}</div>
        <p class="texto-suave">${elegidos} ${elegidos === 1 ? 'elegido' : 'elegidos'}</p>
        ${cargaConfirmada(borrador)
          ? '<p class="cal-nota">El camión ya está cargado. Si agregas productos, sus insumos no van en la carga.</p>' : ''}
        ${dibujarProductos()}
      </section>
      <div class="acciones-fijas cal-botones">
        <button type="button" class="boton" data-accion="guardar">Guardar evento</button>
        <button type="button" class="boton boton-secundario" data-accion="cancelar">Cancelar</button>
      </div>
    </div>`;
}

// ---------- Dibujar y escuchar ----------

async function dibujar() {
  avisoEventos.hidden = vista !== 'lista';
  try {
    if (vista === 'formulario') dibujarFormulario();
    else if (vista === 'evento') await dibujarEvento();
    else await dibujarLista();
  } catch (error) {
    console.error('Error en Eventos:', error);
    raiz.innerHTML = tarjetaDeError(error);
  }
}

async function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-accion]');
  if (!boton || ocupado) return;
  ocupado = true;   // sin esto, tocar dos veces "Guardar evento" creaba dos eventos
  try {
    await hacer(boton.dataset);
  } finally {
    ocupado = false;
  }
}

const irArriba = () => document.getElementById('contenido')?.scrollTo(0, 0);

async function hacer({ accion, id }) {
  // Estas no suben al principio: se sigue donde estaba.
  if (accion === 'ir-a') { bajarA(id); return; }
  if (accion === 'mes') {
    const { proximos } = separarPorFecha(eventosGuardados, fechaComoTexto());
    mesALaVista = sumarMeses(mesALaVista ?? (proximos[0]?.fecha ?? fechaComoTexto()).slice(0, 7), Number(id));
    await dibujar();
    return;
  }
  if (accion === 'ver-pasados') {
    todosLosPasados = !todosLosPasados;
    await dibujar();
    return;
  }
  if (accion === 'quitar-producto') {
    delete borrador.precios[id];
    await dibujar();
    return;
  }
  if (accion === 'todos-productos') {
    const quitar = todosElegidos();
    productosTocados = true;
    for (const producto of productos) {
      if (quitar) delete borrador.precios[producto.id];
      else borrador.precios[producto.id] ??= producto.precioBase;   // los que ya estaban conservan su precio
    }
    await dibujar();
    return;
  }
  if (accion === 'nuevo') abrirFormulario();
  if (accion === 'editar') abrirFormulario(await leerEvento(id));
  if (accion === 'abrir') abrirEvento(await leerEvento(id));
  if (accion === 'eliminar') await eliminar(id);
  if (accion === 'lista') volverALaLista();
  if (accion === 'cancelar') {
    if (borrador.id) abrirEvento(await leerEvento(borrador.id)); else volverALaLista();
  }
  if (accion === 'guardar') {
    try {
      await guardar();
    } catch (error) {
      console.error('No se pudo guardar el evento:', error);
      problemas = [textoNoSeGuardo(error)];
    }
  }
  await dibujar();
  irArriba();
}

// Al escribir: se guarda en el borrador sin redibujar, para no perder el cursor.
function alEscribir(evento) {
  const campo = evento.target;
  if (campo.dataset.campo && campo.dataset.campo !== 'tipo') borrador[campo.dataset.campo] = campo.value;
  if (campo.dataset.campo === 'horaInicio' || campo.dataset.campo === 'horaFin') {
    raiz.querySelector('#cal-nota-horario').textContent = notaHorario();
  }
  if (campo.dataset.precio) {
    const id = campo.dataset.precio;
    const limpio = limpiarEntero(campo.value);  // solo números: sin "-", letras ni ceros al inicio
    if (limpio !== campo.value) campo.value = limpio;
    borrador.precios[id] = campo.value;
    raiz.querySelector(`[data-base="${CSS.escape(id)}"]`).textContent = textoPrecioBase(buscarProducto(id), campo.value);
  }
}

// Al cambiar el tipo o marcar un producto sí se redibuja (cambian otras partes del formulario).
function alCambiar(evento) {
  const campo = evento.target;
  if (campo.dataset.campo === 'tipo') {
    alElegirTipo(campo.value);
    dibujar();
  }
  if (campo.dataset.producto) {
    const id = campo.dataset.producto;
    productosTocados = true;
    if (campo.checked) borrador.precios[id] = buscarProducto(id).precioBase;
    else delete borrador.precios[id];
    dibujar();
  }
}

// Abre Eventos directo en un evento o en el formulario. Lo usa Inicio para sus botones, por ejemplo:
//   abrirEnCalendario('carga', evento.id)     → ese evento, en cuánto llevar
//   abrirEnCalendario('compras', evento.id)   → ese evento, en sus compras
//   abrirEnCalendario('nuevo')                → formulario para crear un evento
// Se anota el pedido y se cambia de apartado; al mostrarse, Eventos lo atiende.
export function abrirEnCalendario(vistaPedida, eventoId = null) {
  pedido = { vista: vistaPedida, eventoId };
  location.hash = '#calendario';
}

async function atenderPedido() {
  const { vista: vistaPedida, eventoId } = pedido;
  pedido = null;
  if (vistaPedida === 'nuevo') {
    abrirFormulario();
    await dibujar();
    return;
  }
  abrirEvento(await leerEvento(eventoId));
  await dibujar();
  if (vista === 'evento') bajarA(vistaPedida);
}

export async function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}${ESTILOS_CARGA}${ESTILOS_COMPRAS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'calendario';
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
  avisoEventos = crearAvisoEventos(() => {
    if (vista !== 'lista') return;   // se verán al volver a la lista
    mensaje = { texto: 'Eventos subidos a tu cuenta.' };
    dibujar();
  });
  contenedor.append(avisoEventos, raiz);
  volverALaLista();
  mesALaVista = null;
  todosLosPasados = false;
  // Si no se pueden leer, el error lo muestra app.js: no se usa el ejemplo en vez de los datos reales.
  [{ productos }, negocio, eventosGuardados] = await Promise.all([leerMenu(), leerNegocio(), leerEventos()]);
  if (pedido) await atenderPedido();
  else await dibujar();
}

// Estilos solo de Eventos. Lo que se repite en otros apartados está en css/estilos.css.
// Todo usa minmax(0, 1fr) y min-width: 0 para que nada se salga en celulares de 320 px.
const ESTILOS = `
  .cal-columnas { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 var(--espacio); align-items: start; }
  .cal-mes .cabecera h2 { flex: 1; text-align: center; }

  /* Un evento */
  .cal-titulo { gap: 0; margin-bottom: 2px; }
  .cal-titulo h2 { flex: 1; min-width: 0; font-size: 1.25rem; overflow-wrap: anywhere; }
  .cal-siguiente { margin-top: 16px; }
  .cal-compras-primero > [data-zona="compras"] { order: -1; }
  .tarjeta .cal-etapas { display: flex; margin: 16px 0 0; padding: 0; list-style: none; }
  .cal-etapas li { position: relative; flex: 1; }
  .cal-etapas li + li::before { content: ''; position: absolute; top: 17px; right: 50%; width: 100%; height: 3px; background: var(--color-gris); }
  .cal-etapas :is(a, button) {
    position: relative; z-index: 1; display: grid; justify-items: center; gap: 6px; width: 100%; padding: 0; border: none; background: none;
    color: var(--color-texto-suave); font: inherit; font-size: 0.8rem; font-weight: 600; text-decoration: none; cursor: pointer;
  }
  .cal-etapas i { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--color-gris); }
  .cal-etapas .icono { width: 18px; height: 18px; }
  .cal-etapas .hecha + li::before, .cal-etapas .hecha i { background: var(--color-bien); color: #fff; }
  .cal-etapas .ahora :is(a, button) { color: var(--color-principal-oscuro); }
  .cal-etapas .ahora i { background: var(--color-principal); color: #fff; }

  /* Formulario */
  .calendario .mensaje ul { margin: 4px 0 0; padding-left: 1.2rem; font-weight: 500; }
  .calendario .mensaje .cal-productos { padding: 0; list-style: none; }
  .cal-borrado { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 4px 0; }
  .cal-borrado .boton { min-height: 40px; padding: 0 14px; background: #fff; }
  .cal-horario { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .tarjeta .cal-nota { margin: -6px 0 12px; color: var(--color-principal-oscuro); font-size: 0.85rem; font-weight: 600; }
  .tarjeta .cal-nota:empty { display: none; }
  .cal-asistencia { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; padding: 0; border: none; }
  .cal-asistencia legend { margin-bottom: 5px; padding: 0; font-size: 0.9rem; font-weight: 600; }
  .cal-opcion { position: relative; }
  .cal-opcion input { position: absolute; opacity: 0; }
  .cal-opcion span {
    display: grid; place-items: center; min-height: 44px; border: 1px solid var(--color-borde); border-radius: 10px; font-weight: 600; cursor: pointer;
  }
  .cal-opcion input:checked + span { background: var(--color-principal); border-color: var(--color-principal); color: #fff; }
  .cal-opcion input:focus-visible + span { outline: 2px solid var(--color-principal); outline-offset: 2px; }

  /* Productos y precios */
  .tarjeta .cal-productos { margin: 0; padding: 0; list-style: none; }
  .tarjeta .cal-categoria { margin: 14px 0 2px; color: var(--color-texto-suave); font-size: 0.85rem; }
  .cal-producto { display: grid; grid-template-columns: minmax(0, 1fr) 96px; gap: 0 8px; align-items: center; padding: 5px 0; border-top: 1px solid var(--color-borde); }
  .cal-producto-nombre { display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 44px; cursor: pointer; }
  .cal-producto-nombre input { width: 22px; height: 22px; flex: none; margin: 0; accent-color: var(--color-principal); }
  .cal-producto-nombre span { min-width: 0; overflow-wrap: anywhere; }
  .cal-producto:not(.cal-producto-elegido) .cal-producto-nombre span { color: var(--color-texto-suave); }
  .cal-precio { display: flex; align-items: center; gap: 4px; }
  .cal-precio input {
    width: 100%; min-width: 0; min-height: 44px; padding: 0 8px; border: 1px solid var(--color-borde); border-radius: 10px;
    background: #fff; font: inherit; text-align: right;
  }
  .cal-precio input:focus-visible { outline: 2px solid var(--color-principal); outline-offset: 1px; }
  .cal-precio input:disabled { border-color: transparent; background: none; color: var(--color-texto-suave); }
  .cal-base { grid-column: 2; color: var(--color-principal-oscuro); font-size: 0.8rem; text-align: right; }
  .cal-base:empty { display: none; }

  @media (min-width: 1000px) {
    .cal-columnas { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); }
    .cal-evento { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
    .cal-compras-primero > [data-zona="compras"] { order: 0; }
    .calendario .tarjeta { padding: 18px 20px; }
    .cal-siguiente.ancho { width: auto; }
    /* Los botones van bajo los datos, al lado de los productos */
    .cal-formulario { grid-template-rows: auto 1fr; }
    .cal-formulario > section + section { grid-area: 1 / 2 / 3 / 3; }
    .cal-botones { top: 0; bottom: auto; align-self: start; padding: 0; }
  }
`;
