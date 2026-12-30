// Pestaña Calendario: crear, ver, editar y eliminar eventos, y abrir su sugerencia de carga
// (calendario-carga.js) y su lista de compras (calendario-compras.js).
// Responsable: Vicente (Persona 2).
//
// De dónde vienen los datos:
// - Eventos creados aquí: se guardan con js/datos.js (en la cuenta del dueño o, sin sesión, en el navegador).
// - Productos y precios base: del Menú. Tipos de evento y horario habitual: de Ajustes (Simon).
//   Se leen cada vez que se abre el Calendario, para ver los cambios del dueño.
// - Eventos pasados: datos-simulados/eventos-pasados.js (15 eventos inventados, solo para ver).

import { leerEventos, leerEvento, guardarEvento, eliminarEvento, leerMenu, leerNegocio, leerBodega } from '../datos.js';
import {
  ASISTENCIAS, fechaComoTexto, productosDelTipo, revisarEvento, separarPorFecha, totalVendido,
  terminaAlDiaSiguiente, textoHorario, conCambiosDelFormulario, motivoParaNoEliminar,
  separarPorMenu, nombresDeTipos, motivoParaNoEditar,
} from '../logica/eventos.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { formatoPesos, escaparHtml, partesDeFecha, leerNumero, limpiarEntero } from './calendario-ayudantes.js';
import { mostrarCarga, ESTILOS_CARGA } from './calendario-carga.js';
import { mostrarCompras, ESTILOS_COMPRAS } from './calendario-compras.js';
import { resumenCompras } from '../logica/compras.js';
import { cargaConfirmada } from '../logica/inventario.js';
import { agruparPorCategoria } from '../logica/menu.js';
import { porQueRevisarCarga, cambiaLaSugerencia } from '../logica/reservas.js';
import { tarjetaDeError, textoNoSeGuardo } from './aviso-error.js';
import { crearAvisoEventos } from './aviso-eventos.js';

let raiz = null;
let avisoEventos = null;      // eventos de este dispositivo que no están en la cuenta (solo en la lista)
let ocupado = false;          // mientras se guarda algo, un segundo toque no hace nada
let productos = [];           // los del Menú
let eventosGuardados = [];    // para proponer el horario del último evento de cada tipo
let negocio = { tiposEvento: [] };  // lo que el dueño configuró en Ajustes
let vista = 'lista';          // "lista", "formulario", "carga" o "compras"
let borrador = null;          // el evento que se está creando o editando
let eventoAbierto = null;     // el evento cuya sugerencia de carga o lista de compras se está viendo
let productosTocados = false; // si el dueño ya cambió los productos a mano
let problemas = [];           // lo que falta para poder guardar
let mensaje = '';             // aviso arriba de la lista (ej: "Evento guardado")
let pedido = null;            // vista que pidió otra pestaña (ej.: Inicio) para cuando se abra el Calendario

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
    mensaje = `⚠️ ${motivo}`;
    return;
  }
  vista = 'formulario';
  borrador = evento ? borradorDesdeEvento(evento) : borradorNuevo();
  productosTocados = Boolean(evento);
  problemas = [];
  mensaje = '';
}

function volverALaLista(texto = '') {
  vista = 'lista';
  borrador = null;
  eventoAbierto = null;
  problemas = [];
  mensaje = texto;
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
    volverALaLista(`⚠️ ${motivo}`);
    return;
  }
  await guardarEvento(guardado ? conCambiosDelFormulario(guardado, evento) : evento);
  const revisar = guardado?.carga && !cargaConfirmada(guardado) && cambiaLaSugerencia(guardado, evento);
  volverALaLista(nuevo ? '✓ Evento creado.'
    : `✓ Cambios guardados.${revisar ? ' La sugerencia puede haber cambiado: revisa la carga.' : ''}`);
}

async function eliminar(id) {
  const evento = await leerEvento(id);
  if (!evento) return;
  const motivo = motivoParaNoEliminar(evento);
  if (motivo) {
    mensaje = `⚠️ ${motivo}`;
    return;
  }
  const { dia, mes } = partesDeFecha(evento.fecha);
  const { comprados } = resumenCompras(evento.compras);
  const avisoCompras = comprados > 0
    ? ' Lo que ya compraste sigue en la bodega, pero esas compras dejan de contar en Contabilidad.'
    : '';
  if (!confirm(`¿Eliminar el evento "${evento.tipo}" del ${dia} de ${mes}?${avisoCompras} No se puede deshacer.`)) return;
  await eliminarEvento(id);
  mensaje = '🗑️ Evento eliminado.';
}

// ---------- Pantalla: lista ----------

// Botón de la lista de compras: solo aparece cuando ya se eligió la carga.
function botonCompras(evento, revisar) {
  if (!evento.carga) return '';
  const { total, comprados } = resumenCompras(evento.compras);
  if (revisar && total === 0) return '';   // primero hay que revisar la carga
  const listo = evento.compras && comprados === total && !revisar;
  const texto = listo ? '✓ Todo comprado · ver compras' : `🛒 Lista de compras${evento.compras ? ` · ${comprados} de ${total}` : ''}`;
  return `<button class="boton cal-boton-ancho ${listo ? 'cal-carga-lista' : ''}" data-accion="compras" data-id="${escaparHtml(evento.id)}">${texto}</button>`;
}

function textoBotonCarga(evento, revisar) {
  if (revisar) return '⚠️ Revisa la carga';   // el motivo se explica al abrirla
  if (cargaConfirmada(evento)) return '🚚 Camión cargado · ver carga';
  return evento.carga ? '✓ Carga elegida · ver o cambiar' : 'Sugerencia de carga';
}

// Un evento que se está atendiendo no se edita ni se elimina: solo se vuelve a Caja.
function botonesEditar(evento) {
  if (evento.estado === 'en-curso') return '<a class="boton boton-secundario cal-boton-ancho" href="#caja">🟢 Se está atendiendo · ir a Caja</a>';
  return `
        <button class="boton boton-secundario" data-accion="editar" data-id="${escaparHtml(evento.id)}">Editar</button>
        <button class="boton cal-boton-borrar" data-accion="eliminar" data-id="${escaparHtml(evento.id)}">Eliminar</button>`;
}

// "datos" es lo que se necesita para saber si la carga sigue sirviendo (ver porQueRevisarCarga).
function dibujarEventoProximo(evento, datos) {
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const cantidad = evento.productos.length;
  const revisar = porQueRevisarCarga(evento, datos);
  return `
    <li class="cal-evento">
      <div class="cal-fecha" aria-hidden="true"><small>${semana}</small><strong>${dia}</strong><small>${mes}</small></div>
      <div class="cal-info">
        <strong>${escaparHtml(evento.tipo)}</strong>
        <span>${escaparHtml(textoHorario(evento))} · ${escaparHtml(evento.lugar)}</span>
        <span class="texto-suave">Asistencia ${escaparHtml(evento.asistencia)} · ${cantidad} ${cantidad === 1 ? 'producto' : 'productos'}</span>
      </div>
      <div class="cal-acciones">
        <button class="boton cal-boton-ancho ${evento.carga && !revisar ? 'cal-carga-lista' : ''}" data-accion="carga" data-id="${escaparHtml(evento.id)}">${textoBotonCarga(evento, revisar)}</button>
        ${botonCompras(evento, revisar)}
        ${botonesEditar(evento)}
      </div>
    </li>`;
}

function dibujarEventoPasado({ evento, ventas, cierre }) {
  const { dia, mes } = partesDeFecha(evento.fecha);
  let vendido = 'sin ventas';
  if (cierre) vendido = formatoPesos(cierre.totalVendido);  // no cuenta los pedidos que quedaron por pagar
  else if (ventas) vendido = `${formatoPesos(totalVendido(ventas))} · sin cerrar`;
  return `
    <li class="cal-pasado">
      <span class="cal-pasado-fecha">${dia} ${mes}</span>
      <span class="cal-pasado-info"><strong>${escaparHtml(evento.tipo)}</strong> · ${escaparHtml(evento.lugar)}
        <small class="texto-suave">Asistencia ${escaparHtml(evento.asistencia)}</small></span>
      <span class="cal-pasado-total">${vendido}</span>
    </li>`;
}

async function dibujarLista() {
  const hoy = fechaComoTexto();
  const [eventos, bodega] = await Promise.all([leerEventos(), leerBodega()]);
  eventosGuardados = eventos;
  const guardados = separarPorFecha(eventos, hoy);
  const datos = { eventos, bodega, hoy, idsDelMenu: new Set(productos.map((producto) => producto.id)) };
  // Pasados: los 15 simulados y los creados aquí que ya pasaron o se cerraron en Caja (con sus ventas).
  const pasados = [
    ...eventosPasados,
    ...guardados.pasados.map((evento) => ({ evento, ventas: evento.ventas ?? null, cierre: evento.cierre ?? null })),
  ].sort((a, b) => b.evento.fecha.localeCompare(a.evento.fecha));

  const proximos = guardados.proximos.length
    ? `<ul class="cal-lista">${guardados.proximos.map((evento) => dibujarEventoProximo(evento, datos)).join('')}</ul>`
    : '<p class="texto-suave">No hay eventos planificados. Crea el próximo para preparar la carga.</p>';

  raiz.innerHTML = `
    ${mensaje ? `<p class="cal-mensaje ${mensaje.startsWith('⚠️') ? 'cal-mensaje-error' : ''}" role="status">${mensaje}</p>` : ''}
    <section class="tarjeta">
      <div class="cal-cabeza">
        <h2>Próximos eventos</h2>
        <button class="boton" data-accion="nuevo">＋ Crear evento</button>
      </div>
      ${proximos}
    </section>
    <section class="tarjeta">
      <h2>Eventos pasados</h2>
      <p class="texto-suave">Los de octubre a diciembre son simulados, para probar la sugerencia de carga.</p>
      <ul class="cal-lista">${pasados.map(dibujarEventoPasado).join('')}</ul>
    </section>`;
}

// ---------- Pantalla: formulario ----------

function dibujarProblemas() {
  if (problemas.length === 0) return '';
  return `
    <div class="cal-problemas" role="alert">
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
    <div class="cal-problemas">
      <strong>Ya no están en el Menú</strong>
      <p>No entran en la sugerencia de carga. Quítalos, o vuelve a crearlos en el Menú.</p>
      <ul class="cal-productos">${borrados.map(({ productoId }) => `
        <li class="cal-borrado">
          <span>${escaparHtml(productoId)}</span>
          <button class="boton cal-boton-borrar" data-accion="quitar-producto" data-id="${escaparHtml(productoId)}">Quitar</button>
        </li>`).join('')}</ul>
    </div>`;
}

function dibujarProductos() {
  if (productos.length === 0) return '<p>Tu Menú está vacío. <a href="#menu">Agrega productos en el Menú →</a></p>';
  return dibujarBorrados() + agruparPorCategoria(productos).map(({ categoria, productos: deLaCategoria }) => `
      <h3 class="cal-categoria">${escaparHtml(categoria)}</h3>
      <ul class="cal-productos">${deLaCategoria.map(dibujarProducto).join('')}</ul>`).join('');
}

// Aviso bajo el horario cuando el evento termina después de la medianoche.
function notaHorario() {
  if (!borrador.horaInicio || !borrador.horaFin || !terminaAlDiaSiguiente(borrador)) return '';
  return '🌙 Termina al día siguiente, después de la medianoche.';
}

function dibujarFormulario() {
  const hoy = fechaComoTexto();
  const opcionesTipo = nombresDeTipos(negocio, [borrador]).map((nombre) =>
    `<option value="${escaparHtml(nombre)}" ${borrador.tipo === nombre ? 'selected' : ''}>${escaparHtml(nombre)}</option>`).join('');
  const elegidos = Object.keys(borrador.precios).length;

  raiz.innerHTML = `
    <section class="tarjeta">
      <h2>${borrador.id ? 'Editar evento' : 'Nuevo evento'}</h2>
      ${dibujarProblemas()}
      ${cargaConfirmada(borrador)
        ? '<p class="cal-nota">🚚 El camión ya está cargado. Si agregas productos, sus insumos no van en la carga.</p>' : ''}
      <label class="cal-campo">Tipo de evento
        <select data-campo="tipo"><option value="">Elige un tipo…</option>${opcionesTipo}</select>
      </label>
      <label class="cal-campo">Fecha
        <input type="date" data-campo="fecha" min="${hoy}" value="${escaparHtml(borrador.fecha)}">
      </label>
      <div class="cal-horario">
        <label class="cal-campo">Desde <input type="time" data-campo="horaInicio" value="${escaparHtml(borrador.horaInicio)}"></label>
        <label class="cal-campo">Hasta <input type="time" data-campo="horaFin" value="${escaparHtml(borrador.horaFin)}"></label>
      </div>
      <p class="cal-nota" id="cal-nota-horario">${notaHorario()}</p>
      <label class="cal-campo">Lugar
        <input type="text" data-campo="lugar" maxlength="80" placeholder="Ej: Plaza Ñuñoa" value="${escaparHtml(borrador.lugar)}">
      </label>
      <fieldset class="cal-asistencia">
        <legend>Asistencia esperada</legend>
        ${dibujarAsistencia()}
      </fieldset>
    </section>
    <section class="tarjeta">
      <h2>Productos y precios</h2>
      <p class="texto-suave">El precio parte del precio base. Cambiarlo afecta solo a este evento.</p>
      <p class="cal-contador"><strong>${elegidos}</strong> ${elegidos === 1 ? 'producto elegido' : 'productos elegidos'}</p>
      ${dibujarProductos()}
    </section>
    <div class="cal-botones">
      <button class="boton" data-accion="guardar">Guardar evento</button>
      <button class="boton boton-secundario" data-accion="cancelar">Cancelar</button>
    </div>`;
}

// ---------- Pantallas: sugerencia de carga y lista de compras ----------

function volverDesdeOtraPantalla() {
  volverALaLista();
  dibujar();
  document.getElementById('contenido')?.scrollTo(0, 0);
}

function abrirCompras(evento) {
  vista = 'compras';
  eventoAbierto = evento;
  dibujar();
  document.getElementById('contenido')?.scrollTo(0, 0);
}

async function dibujarCarga() {
  raiz.innerHTML = '';
  await mostrarCarga(raiz, eventoAbierto, volverDesdeOtraPantalla, abrirCompras);
}

async function dibujarCompras() {
  raiz.innerHTML = '';
  await mostrarCompras(raiz, eventoAbierto, volverDesdeOtraPantalla);
}

// ---------- Dibujar y escuchar ----------

async function dibujar() {
  avisoEventos.hidden = vista !== 'lista';
  try {
    if (vista === 'formulario') dibujarFormulario();
    else if (vista === 'carga') await dibujarCarga();
    else if (vista === 'compras') await dibujarCompras();
    else await dibujarLista();
  } catch (error) {
    console.error('Error en Calendario:', error);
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

async function hacer({ accion, id }) {
  if (accion === 'nuevo') abrirFormulario();
  if (accion === 'editar') abrirFormulario(await leerEvento(id));
  if (accion === 'carga' || accion === 'compras') {
    vista = accion;
    eventoAbierto = await leerEvento(id);
  }
  if (accion === 'eliminar') await eliminar(id);
  if (accion === 'quitar-producto') {
    delete borrador.precios[id];
    await dibujar();
    return;  // sin subir: se sigue donde estaba
  }
  if (accion === 'cancelar') volverALaLista();
  if (accion === 'guardar') {
    try {
      await guardar();
    } catch (error) {
      console.error('No se pudo guardar el evento:', error);
      problemas = [textoNoSeGuardo(error)];
    }
  }
  await dibujar();
  if (accion !== 'eliminar' || mensaje.startsWith('⚠️')) document.getElementById('contenido')?.scrollTo(0, 0);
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

// Abre el Calendario directo en una vista. Lo usa Inicio para sus botones, por ejemplo:
//   abrirEnCalendario('compras', evento.id)   → lista de compras de ese evento
//   abrirEnCalendario('carga', evento.id)     → sugerencia de carga de ese evento
//   abrirEnCalendario('nuevo')                → formulario para crear un evento
// Se anota el pedido y se cambia de pestaña; al mostrarse, el Calendario lo atiende.
export function abrirEnCalendario(vistaPedida, eventoId = null) {
  pedido = { vista: vistaPedida, eventoId };
  location.hash = '#calendario';
}

async function atenderPedido() {
  const { vista: vistaPedida, eventoId } = pedido;
  pedido = null;
  if (vistaPedida === 'nuevo') abrirFormulario();
  if (vistaPedida === 'carga' || vistaPedida === 'compras') {
    const evento = await leerEvento(eventoId);
    if (evento) {
      vista = vistaPedida;
      eventoAbierto = evento;
    }
  }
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
    mensaje = '✓ Eventos subidos a tu cuenta.';
    dibujar();
  });
  contenedor.append(avisoEventos, raiz);
  volverALaLista();
  // Si no se pueden leer, el error lo muestra app.js: no se usa el ejemplo en vez de los datos reales.
  [{ productos }, negocio, eventosGuardados] = await Promise.all([leerMenu(), leerNegocio(), leerEventos()]);
  if (pedido) await atenderPedido();
  await dibujar();
}

// Estilos solo del Calendario (para no tocar css/estilos.css, que es compartido).
// Todo usa minmax(0, 1fr) y min-width: 0 para que nada se salga en celulares de 320 px.
const ESTILOS = `
  .calendario h3 { margin: 16px 0 4px; font-size: 0.95rem; }
  .cal-mensaje {
    margin: 0 0 var(--espacio); padding: 10px 14px; border-radius: var(--radio);
    background: #e6f4ea; color: #1e5631; font-weight: 600;
  }
  .cal-cabeza { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .cal-cabeza h2 { margin: 0; }
  /* ".tarjeta .cal-lista" para ganarle a ".tarjeta ul" de estilos.css, que agrega sangría */
  .tarjeta .cal-lista, .tarjeta .cal-productos { list-style: none; margin: 0; padding: 0; }

  /* Próximos eventos */
  .cal-evento {
    display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 8px 12px;
    padding: 12px 0; border-top: 1px solid var(--color-borde);
  }
  .cal-fecha {
    display: grid; justify-items: center; align-content: center; padding: 6px 0;
    border-radius: var(--radio); background: var(--color-principal-suave); color: var(--color-principal-oscuro);
    line-height: 1.1;
  }
  .cal-fecha strong { font-size: 1.4rem; }
  .cal-fecha small { font-size: 0.75rem; text-transform: uppercase; }
  .cal-info { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .cal-acciones { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .cal-acciones .boton { min-height: 44px; padding: 0 12px; }
  .cal-boton-ancho { grid-column: 1 / -1; }
  .cal-carga-lista { background: #e6f4ea; color: #1e5631; }
  .cal-boton-borrar { background: #fff; color: #b71c1c; border: 1px solid #f1aeb5; }
  .cal-boton-borrar:active { background: #fff5f5; }

  /* Eventos pasados */
  .cal-pasado {
    display: grid; grid-template-columns: 54px minmax(0, 1fr) auto; gap: 8px; align-items: baseline;
    padding: 8px 0; border-top: 1px solid var(--color-borde); font-size: 0.9rem;
  }
  .cal-pasado-fecha { color: var(--color-texto-suave); }
  .cal-pasado-info { min-width: 0; overflow-wrap: anywhere; }
  .cal-pasado-info small { display: block; }
  .cal-pasado-total { max-width: 110px; font-weight: 700; text-align: right; }

  /* Formulario */
  .cal-problemas {
    margin-bottom: 12px; padding: 10px 14px; border-radius: var(--radio);
    background: #fff5f5; border: 1px solid #f1aeb5; color: #8a1c1c;
  }
  .cal-problemas ul { margin: 4px 0 0; padding-left: 1.2rem; }
  .cal-problemas p { margin: 4px 0; }
  .cal-borrado { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 4px 0; overflow-wrap: anywhere; }
  .cal-borrado .boton { min-height: 40px; padding: 0 14px; }
  .cal-campo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin-bottom: 12px; font-weight: 600; }
  .cal-campo input, .cal-campo select, .cal-precio input {
    width: 100%; min-width: 0; min-height: 44px; padding: 0 10px;
    border: 1px solid var(--color-borde); border-radius: var(--radio); background: #fff; font: inherit; font-weight: 400;
  }
  .cal-campo input:focus, .cal-campo select:focus, .cal-precio input:focus {
    outline: 2px solid var(--color-principal); outline-offset: 1px;
  }
  .cal-horario { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .cal-nota { margin: -4px 0 12px; color: var(--color-principal-oscuro); font-size: 0.9rem; font-weight: 600; }
  .cal-nota:empty { display: none; }
  .cal-asistencia { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; padding: 0; border: none; }
  .cal-asistencia legend { margin-bottom: 4px; padding: 0; font-weight: 600; }
  .cal-opcion { position: relative; }
  .cal-opcion input { position: absolute; opacity: 0; }
  .cal-opcion span {
    display: grid; place-items: center; min-height: 44px; border-radius: var(--radio);
    border: 1px solid var(--color-borde); background: #fff; font-weight: 600; cursor: pointer;
  }
  .cal-opcion input:checked + span { background: var(--color-principal); border-color: var(--color-principal); color: #fff; }
  .cal-opcion input:focus-visible + span { outline: 2px solid var(--color-principal); outline-offset: 2px; }

  /* Productos y precios */
  .cal-contador { margin: 8px 0 0; }
  .cal-categoria { color: var(--color-texto-suave); text-transform: uppercase; letter-spacing: 0.03em; }
  .cal-producto {
    display: grid; grid-template-columns: minmax(0, 1fr) 96px; gap: 0 8px; align-items: center;
    padding: 6px 0; border-top: 1px solid var(--color-borde);
  }
  .cal-producto-nombre { display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 44px; cursor: pointer; }
  .cal-producto-nombre input { width: 22px; height: 22px; flex: none; accent-color: var(--color-principal); }
  .cal-producto-nombre span { overflow-wrap: anywhere; }
  .cal-producto:not(.cal-producto-elegido) .cal-producto-nombre span { color: var(--color-texto-suave); }
  .cal-precio { display: flex; align-items: center; gap: 4px; }
  .cal-precio input { text-align: right; padding: 0 8px; }
  .cal-precio input:disabled { background: var(--color-fondo); color: var(--color-texto-suave); }
  .cal-base { grid-column: 2; text-align: right; color: var(--color-principal-oscuro); font-size: 0.8rem; }
  .cal-base:empty { display: none; }

  .cal-botones { display: grid; gap: 10px; margin-bottom: var(--espacio); }
`;
