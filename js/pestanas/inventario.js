// Pestaña Inventario: insumos, stock en bodega y confirmar la carga del camión.
// Responsable: Persona 1 (Simon).
//
// Cuatro vistas (las tres primeras se eligen con los botones de arriba):
// - insumos: lista de insumos (los mismos que usa Menú en sus recetas).
// - editar:  formulario de un insumo (nuevo o existente).
// - bodega:  cuánto hay de cada insumo, y corregirlo.
// - carga:   checklist de lo que sube al camión para un evento (paso D del ciclo).
// Los cálculos están en js/logica/inventario.js. Los insumos se leen y guardan con menu-datos.js
// y la bodega con js/logica/stock.js (aquí nunca se escribe en localStorage directo).
// Las compras van en el Calendario (Vicente).

import { leerMenu, guardarMenu } from './menu-datos.js';
import { tarjetaSinDatos } from './sin-datos.js';
import { leerBodega, agregarStock, agregarVarios } from '../logica/stock.js';
import { leerEventos, leerEvento, guardarEvento } from '../datos.js';
import { idDesdeNombre, DESTINOS } from '../logica/menu.js';
import { textoHorario, fechaComoTexto } from '../logica/eventos.js';
import {
  productosQueUsan, revisarInsumo, diferenciaDeBodega, eventosConCarga, eventoPorDefecto,
  checklistDesdeCarga, revisarChecklist, stockInicialDesdeChecklist, movimientosAlConfirmar,
  movimientosAlDeshacer, sePuedeConfirmar, sePuedeDeshacer, cargaConfirmada,
  conCargaConfirmada, sinCargaConfirmada,
} from '../logica/inventario.js';
import { formatoPesos, escaparHtml, partesDeFecha } from './calendario-ayudantes.js';
import { textoANumero, numeroATexto } from './numeros.js';

const NOMBRE_DESTINO = { bota: 'Se bota', proximo: 'Sirve para el próximo evento' };
const UNIDADES_SUGERIDAS = ['g', 'ml', 'unid.', 'lámina'];
const VISTAS_PRINCIPALES = [
  { id: 'insumos', nombre: 'Insumos' },
  { id: 'bodega', nombre: 'Bodega' },
  { id: 'carga', nombre: 'Cargar camión' },
];

// ---------- Estado de la pantalla ----------

let contenedor;
let raiz;
let menu = { productos: [], insumos: [] };
let bodega = {};            // { insumoId: cantidad }
let vista = 'insumos';
let busqueda = '';          // filtro de las listas de insumos y bodega
let borrador = null;        // copia del insumo que se está editando
let errores = [];           // problemas del borrador al intentar guardar
let confirmar = null;       // 'eliminar' o 'deshacer' mientras se pide confirmación
let mensaje = '';           // aviso verde después de guardar
let aviso = '';             // aviso rojo (ej.: no se pudo confirmar)
let conteoBodega = {};      // { insumoId: texto escrito } en la vista Bodega
let eventos = [];           // eventos con carga elegida
let eventoId = null;        // evento elegido en "Cargar camión"
let checklist = [];         // [{ insumoId, cantidad, subido }]

export async function mostrar(elemento) {
  contenedor = elemento;
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'inv';
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
  contenedor.appendChild(raiz);
  vista = 'insumos';
  busqueda = '';
  confirmar = null;
  mensaje = '';
  aviso = '';
  try {
    [menu, bodega] = await Promise.all([leerMenu(), leerBodega()]);
  } catch (error) {
    raiz.innerHTML = tarjetaSinDatos(error);
    return;
  }
  dibujar();
}

function irA(nuevaVista) {
  vista = nuevaVista;
  confirmar = null;
  aviso = '';
  dibujar();
  contenedor.scrollTop = 0;
}

function dibujar() {
  if (vista === 'editar') raiz.innerHTML = vistaEditar();
  else if (vista === 'bodega') raiz.innerHTML = selectorVista() + vistaBodega();
  else if (vista === 'carga') raiz.innerHTML = selectorVista() + vistaCarga();
  else raiz.innerHTML = selectorVista() + vistaInsumos();
}

// ---------- Ayudantes ----------

function buscarInsumo(insumoId) {
  return menu.insumos.find((insumo) => insumo.id === insumoId);
}

function nombreDe(insumoId) {
  return buscarInsumo(insumoId)?.nombre ?? `${insumoId} (no está en Insumos)`;
}

function unidadDe(insumoId) {
  return buscarInsumo(insumoId)?.unidad ?? '';
}

// 2500 → "2.500"; 1.2 → "1,2" (solo para mostrar: en los campos se usa numeroATexto).
function formatoNumero(numero) {
  return Number(numero).toLocaleString('es-CL', { maximumFractionDigits: 2 });
}

// El costo puede tener decimales (ej.: azúcar a $1,2 el gramo): no se redondea a pesos enteros.
function formatoCosto(costo) {
  return Number.isInteger(costo) ? formatoPesos(costo) : `$${formatoNumero(costo)}`;
}

function cantidadConUnidad(cantidad, insumoId) {
  return `${formatoNumero(cantidad)} ${escaparHtml(unidadDe(insumoId))}`;
}

function ordenarPorNombre(lista) {
  return [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function insumosFiltrados() {
  const texto = busqueda.trim().toLowerCase();
  const lista = texto ? menu.insumos.filter((i) => i.nombre.toLowerCase().includes(texto)) : menu.insumos;
  return ordenarPorNombre(lista);
}

function cajaMensajes() {
  return `
    ${mensaje ? `<p class="inv-mensaje" role="status">${escaparHtml(mensaje)}</p>` : ''}
    ${aviso ? `<p class="inv-aviso" role="alert">${escaparHtml(aviso)}</p>` : ''}`;
}

// Cuadro para confirmar dentro de la pantalla (sin alert ni confirm).
function cajaConfirmar(texto, accionSi, textoSi) {
  return `
    <div class="inv-confirmar" role="alertdialog" aria-label="Confirmar">
      <p>${texto}</p>
      <div class="inv-botones">
        <button type="button" class="boton inv-peligro" data-accion="${accionSi}">${textoSi}</button>
        <button type="button" class="boton boton-secundario" data-accion="cancelar-confirmacion">No, volver</button>
      </div>
    </div>`;
}

function selectorVista() {
  return `
    <nav class="inv-vistas" aria-label="Partes de Inventario">
      ${VISTAS_PRINCIPALES.map(({ id, nombre }) => `
        <button type="button" data-accion="ir-a" data-vista="${id}"
          class="${id === vista ? 'inv-vista-activa' : ''}" ${id === vista ? 'aria-current="page"' : ''}>${nombre}</button>`).join('')}
    </nav>`;
}

function campoBusqueda() {
  return `
    <label class="inv-campo inv-buscar">Buscar insumo
      <input type="search" data-buscar value="${escaparHtml(busqueda)}" autocomplete="off" placeholder="Ej.: palta">
    </label>`;
}

// ---------- Vista: lista de insumos ----------

function vistaInsumos() {
  return `
    ${cajaMensajes()}
    <section class="tarjeta">
      <h2>Insumos</h2>
      <p class="texto-suave">${menu.insumos.length} insumos. Son los mismos que usan las recetas del Menú.
        Toca uno para cambiar su costo, cómo se compra o qué pasa si sobra.</p>
      <button type="button" class="boton inv-ancho" data-accion="nuevo">+ Agregar insumo</button>
    </section>
    <section class="tarjeta">
      ${campoBusqueda()}
      <ul class="inv-lista" data-lista>${listaInsumos()}</ul>
    </section>`;
}

function listaInsumos() {
  const lista = insumosFiltrados();
  if (lista.length === 0) return '<li class="texto-suave inv-vacio">No hay insumos con ese nombre.</li>';
  return lista.map(filaInsumo).join('');
}

function filaInsumo(insumo) {
  const extra = insumo.factorRendimiento > 1 ? ` · +${Math.round((insumo.factorRendimiento - 1) * 100)} %` : '';
  return `
    <li>
      <button type="button" class="inv-fila-boton" data-accion="editar" data-id="${escaparHtml(insumo.id)}">
        <span class="inv-nombre">${escaparHtml(insumo.nombre)}${insumo.clave ? ' <span class="inv-etiqueta">Clave</span>' : ''}</span>
        <span class="inv-costo">${formatoCosto(insumo.costo)} / ${escaparHtml(insumo.unidad)}</span>
        <span class="inv-detalle">Se compra: ${escaparHtml(insumo.compra?.nombre ?? '—')}
          · Si sobra: ${insumo.destino === 'bota' ? 'se bota' : 'se guarda'}${extra}</span>
      </button>
    </li>`;
}

// ---------- Vista: editar un insumo ----------

function abrirEditor(insumo) {
  const compraVacia = { nombre: '', cantidad: NaN };
  // Un insumo guardado sin "compra" (ej.: de una carta antigua) parte con esos campos vacíos:
  // al guardar, revisarInsumo pide completarlos.
  borrador = insumo
    ? { ...structuredClone(insumo), compra: { ...compraVacia, ...insumo.compra }, esNuevo: false }
    : {
      id: null, nombre: '', unidad: 'g', costo: NaN, compra: compraVacia,
      factorRendimiento: 1, clave: false, destino: 'proximo', esNuevo: true,
    };
  errores = [];
  mensaje = '';
  irA('editar');
}

function vistaEditar() {
  const b = borrador;
  return `
    <section class="tarjeta">
      <h2>${b.esNuevo ? 'Nuevo insumo' : 'Editar insumo'}</h2>
      <label class="inv-campo">Nombre
        <input type="text" data-campo="nombre" value="${escaparHtml(b.nombre)}" maxlength="60" autocomplete="off">
      </label>
      <div class="inv-dos-campos">
        <label class="inv-campo">Unidad
          <input type="text" data-campo="unidad" value="${escaparHtml(b.unidad)}" list="inv-unidades" maxlength="15" autocomplete="off">
        </label>
        <label class="inv-campo">Costo por unidad ($)
          <input type="text" inputmode="decimal" data-campo="costo" value="${numeroATexto(b.costo)}">
        </label>
      </div>
      <datalist id="inv-unidades">${UNIDADES_SUGERIDAS.map((u) => `<option value="${u}"></option>`).join('')}</datalist>
      <p class="texto-suave inv-ayuda">Ej.: si el kilo de palta cuesta $6.000 y la unidad es "g", el costo es 6.</p>
    </section>

    <section class="tarjeta">
      <h2>Cómo se compra</h2>
      <div class="inv-dos-campos">
        <label class="inv-campo">Se compra por
          <input type="text" data-campo="compraNombre" value="${escaparHtml(b.compra.nombre)}" maxlength="40"
            autocomplete="off" placeholder="bolsa de 10">
        </label>
        <label class="inv-campo"><span>Trae (en <span data-unidad-compra>${escaparHtml(b.unidad || 'unidad')}</span>)</span>
          <input type="text" inputmode="decimal" data-campo="compraCantidad" value="${numeroATexto(b.compra.cantidad)}">
        </label>
      </div>
      <label class="inv-campo">Factor de rendimiento
        <input type="text" inputmode="decimal" data-campo="factorRendimiento" value="${numeroATexto(b.factorRendimiento)}">
      </label>
      <p class="texto-suave inv-ayuda">1 = no se pierde nada. 1,10 = se lleva un 10 % extra (ej.: la palta al pelarla).</p>
    </section>

    <section class="tarjeta">
      <h2>Al cierre del evento</h2>
      <label class="inv-check">
        <input type="checkbox" data-campo="clave" ${b.clave ? 'checked' : ''}>
        <span>Insumo clave (perecible o caro): se cuenta al cerrar el evento.</span>
      </label>
      <label class="inv-campo">Si sobra
        <select data-campo="destino">
          ${DESTINOS.map((d) => `<option value="${d}" ${d === b.destino ? 'selected' : ''}>${NOMBRE_DESTINO[d]}</option>`).join('')}
        </select>
      </label>
      ${b.destino === 'proximo' ? `
        <label class="inv-campo">Cuántos días dura (opcional)
          <input type="text" inputmode="numeric" data-campo="duraDias" value="${escaparHtml(b.duraDias ?? '')}">
        </label>` : ''}
    </section>

    ${errores.length > 0 ? `
      <section class="tarjeta inv-con-errores">
        <h2>Falta corregir</h2>
        <ul class="inv-errores">${errores.map((e) => `<li>${escaparHtml(e)}</li>`).join('')}</ul>
      </section>` : ''}

    <div class="inv-botones inv-acciones">
      <button type="button" class="boton" data-accion="guardar">Guardar</button>
      <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
    </div>
    ${b.esNuevo ? '' : `<section class="tarjeta">${zonaEliminar()}</section>`}`;
}

function zonaEliminar() {
  const usan = productosQueUsan(borrador.id, menu.productos);
  if (confirmar !== 'eliminar') {
    return '<button type="button" class="boton inv-boton-borrar" data-accion="pedir-eliminar">Eliminar insumo</button>';
  }
  if (usan.length > 0) {
    return `
      <div class="inv-confirmar" role="alert">
        <p>No se puede eliminar "${escaparHtml(borrador.nombre)}": lo usa${usan.length === 1 ? '' : 'n'}
          ${usan.map((p) => escaparHtml(p.nombre)).join(', ')}. Quítalo primero de esa${usan.length === 1 ? '' : 's'} receta${usan.length === 1 ? '' : 's'} en el Menú.</p>
        <button type="button" class="boton boton-secundario inv-ancho" data-accion="cancelar-confirmacion">Entendido</button>
      </div>`;
  }
  return cajaConfirmar(`¿Eliminar "${escaparHtml(borrador.nombre)}"? No se puede deshacer.`, 'confirmar-eliminar', 'Sí, eliminar');
}

// Insumo listo para guardar (sin los datos que solo usa el formulario).
function insumoDelBorrador() {
  const { esNuevo, ...insumo } = borrador;
  const limpio = {
    ...insumo,
    nombre: insumo.nombre.trim(),
    unidad: insumo.unidad.trim(),
    compra: { nombre: insumo.compra.nombre.trim(), cantidad: insumo.compra.cantidad },
  };
  // Si se bota, no tiene sentido cuántos días dura.
  if (limpio.destino === 'bota' || limpio.duraDias === undefined) delete limpio.duraDias;
  return limpio;
}

async function guardarInsumo() {
  const insumo = insumoDelBorrador();
  errores = revisarInsumo(insumo, menu.insumos);
  if (errores.length > 0) {
    dibujar();
    raiz.querySelector('.inv-con-errores')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (borrador.esNuevo) {
    insumo.id = idDesdeNombre(insumo.nombre, menu.insumos.map((i) => i.id));
    menu.insumos.push(insumo);
  } else {
    menu.insumos = menu.insumos.map((i) => (i.id === insumo.id ? insumo : i));
  }
  await guardarMenu(menu);
  mensaje = `✓ Guardado: ${insumo.nombre}`;
  irA('insumos');
}

async function eliminarInsumo() {
  // Se revisa otra vez, por si el Menú cambió mientras tanto.
  menu = await leerMenu();
  if (productosQueUsan(borrador.id, menu.productos).length > 0) { dibujar(); return; }
  menu.insumos = menu.insumos.filter((i) => i.id !== borrador.id);
  await guardarMenu(menu);
  mensaje = `✓ Eliminado: ${borrador.nombre}`;
  irA('insumos');
}

// ---------- Vista: bodega ----------

function abrirBodega() {
  conteoBodega = {};
  irA('bodega');
}

// Insumos cuyo número escrito es distinto de lo que hay. Los mal escritos van aparte.
function cambiosDeBodega() {
  const cambios = [];
  const malEscritos = [];
  for (const [insumoId, texto] of Object.entries(conteoBodega)) {
    const nueva = textoANumero(texto);
    if (!Number.isFinite(nueva) || nueva < 0) malEscritos.push(insumoId);
    else if (diferenciaDeBodega(bodega[insumoId], nueva) !== 0) cambios.push({ insumoId, nueva });
  }
  return { cambios, malEscritos };
}

function vistaBodega() {
  return `
    ${cajaMensajes()}
    <section class="tarjeta">
      <h2>Bodega</h2>
      <p class="texto-suave">Cuánto hay guardado de cada insumo. Sube al marcar comprado en el Calendario
        y baja al cargar el camión. Si contaste otra cantidad, escríbela y guarda.</p>
      ${campoBusqueda()}
      <ul class="inv-lista" data-lista>${listaBodega()}</ul>
    </section>
    <div class="inv-acciones">
      <p class="texto-suave inv-resumen" data-resumen-bodega>${textoResumenBodega()}</p>
      <button type="button" class="boton inv-ancho" data-accion="guardar-bodega">Guardar cambios de bodega</button>
    </div>`;
}

function listaBodega() {
  const lista = insumosFiltrados();
  if (lista.length === 0) return '<li class="texto-suave inv-vacio">No hay insumos con ese nombre.</li>';
  return lista.map(filaBodega).join('');
}

function filaBodega(insumo) {
  const texto = conteoBodega[insumo.id] ?? numeroATexto(bodega[insumo.id] ?? 0);
  return `
    <li class="inv-fila-cantidad">
      <span class="inv-nombre">${escaparHtml(insumo.nombre)}
        <span class="inv-detalle">Se compra: ${escaparHtml(insumo.compra?.nombre ?? '—')}</span></span>
      <label class="inv-cantidad">
        <input type="text" inputmode="decimal" data-bodega="${escaparHtml(insumo.id)}" value="${escaparHtml(texto)}"
          aria-label="Cantidad en bodega de ${escaparHtml(insumo.nombre)}">
        <span class="texto-suave">${escaparHtml(insumo.unidad)}</span>
      </label>
    </li>`;
}

function textoResumenBodega() {
  const { cambios, malEscritos } = cambiosDeBodega();
  if (malEscritos.length > 0) {
    return `<span class="inv-rojo">Revisa: ${malEscritos.map((id) => escaparHtml(nombreDe(id))).join(', ')}
      (debe ser un número, 0 o más).</span>`;
  }
  if (cambios.length === 0) return 'Sin cambios por guardar.';
  return `${cambios.length} insumo${cambios.length === 1 ? '' : 's'} con cambios por guardar.`;
}

async function guardarBodega() {
  const { cambios, malEscritos } = cambiosDeBodega();
  if (malEscritos.length > 0 || cambios.length === 0) return;
  bodega = await leerBodega();
  for (const { insumoId, nueva } of cambios) {
    bodega = await agregarStock(insumoId, diferenciaDeBodega(bodega[insumoId], nueva));
  }
  conteoBodega = {};
  mensaje = `✓ Bodega actualizada (${cambios.length} insumo${cambios.length === 1 ? '' : 's'})`;
  dibujar();
}

// ---------- Vista: cargar el camión ----------

async function abrirCarga() {
  [eventos, bodega] = await Promise.all([leerEventos().then(eventosConCarga), leerBodega()]);
  const actual = eventos.find((e) => e.id === eventoId) ?? eventoPorDefecto(eventos, fechaComoTexto());
  elegirEvento(actual?.id ?? null);
  irA('carga');
}

function eventoElegido() {
  return eventos.find((e) => e.id === eventoId) ?? null;
}

function elegirEvento(id) {
  eventoId = id;
  const evento = eventoElegido();
  checklist = evento ? checklistDesdeCarga(evento.carga.elegida) : [];
}

function textoEvento(evento) {
  const { dia, mes, semana } = partesDeFecha(evento.fecha);
  const lugar = evento.lugar ? ` · ${evento.lugar}` : '';
  return `${semana} ${dia} ${mes} · ${evento.tipo}${lugar}${cargaConfirmada(evento) ? ' ✓' : ''}`;
}

// "2026-12-24T22:01:02Z" → "jue 24 dic a las 19:01" (en la hora del celular)
function textoFechaHora(iso) {
  const fecha = new Date(iso);
  const dia = fecha.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '');
  const hora = fecha.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${dia} a las ${hora}`;
}

function vistaCarga() {
  if (eventos.length === 0) {
    return `
      ${cajaMensajes()}
      <section class="tarjeta">
        <h2>Cargar el camión</h2>
        <p class="texto-suave">Todavía no hay eventos con carga guardada. Primero crea el evento y
          guarda su sugerencia de carga en el Calendario.</p>
        <a class="boton inv-ancho" href="#calendario">Ir al Calendario</a>
      </section>`;
  }
  const evento = eventoElegido();
  return `
    ${cajaMensajes()}
    <section class="tarjeta">
      <h2>Cargar el camión</h2>
      <label class="inv-campo">Evento
        <select data-evento>
          ${eventos.map((e) => `<option value="${escaparHtml(e.id)}" ${e.id === eventoId ? 'selected' : ''}>${escaparHtml(textoEvento(e))}</option>`).join('')}
        </select>
      </label>
      <p class="texto-suave">${escaparHtml(textoHorario(evento))}</p>
    </section>
    ${cargaConfirmada(evento) ? vistaCargaConfirmada(evento) : vistaChecklist()}`;
}

function vistaCargaConfirmada(evento) {
  const lineas = Object.entries(evento.stockInicial ?? {});
  return `
    <section class="tarjeta inv-confirmada">
      <h2>✓ Carga confirmada</h2>
      <p class="texto-suave">El ${escaparHtml(textoFechaHora(evento.cargaConfirmadaEn))}. Esto es el stock inicial
        del evento y ya se descontó de la bodega.</p>
      <ul class="inv-lista-simple">
        ${lineas.map(([insumoId, cantidad]) => `
          <li class="${cantidad === 0 ? 'texto-suave' : ''}"><span>${escaparHtml(nombreDe(insumoId))}</span>
            <strong>${cantidadConUnidad(cantidad, insumoId)}</strong></li>`).join('')}
      </ul>
    </section>
    <section class="tarjeta">
      ${zonaDeshacer(evento)}
    </section>`;
}

function motivoNoDeshacer(evento) {
  if (!cargaConfirmada(evento)) return 'La carga ya no está confirmada.';
  if (evento.estado === 'en-curso') return 'No se puede deshacer: Caja ya empezó a vender con esta carga.';
  return 'El evento ya se cerró: la carga no se puede deshacer.';
}

function zonaDeshacer(evento) {
  if (!sePuedeDeshacer(evento)) {
    return `<p class="texto-suave">${motivoNoDeshacer(evento)}</p>`;
  }
  if (confirmar === 'deshacer') {
    return cajaConfirmar('¿Deshacer la carga? Todo lo cargado vuelve a la bodega y se borra el stock inicial del evento.',
      'confirmar-deshacer', 'Sí, deshacer');
  }
  return `
    <p class="texto-suave">¿Te equivocaste? Deshacer devuelve lo cargado a la bodega y te deja confirmar de nuevo.</p>
    <button type="button" class="boton inv-boton-borrar" data-accion="pedir-deshacer">Deshacer carga</button>`;
}

function vistaChecklist() {
  const subidos = checklist.filter((item) => item.subido && item.cantidad > 0).length;
  return `
    <section class="tarjeta">
      <div class="cabecera"><h2>Lo que sube al camión</h2>
        <button type="button" class="boton-texto" data-accion="marcar-todo">${textoMarcarTodo()}</button></div>
      <p class="texto-suave">Parte de lo elegido en el Calendario. Marca cada insumo al subirlo y corrige
        la cantidad si llevas otra. Si no llevas algo, déjalo en 0.</p>
      <ul class="inv-checklist">${checklist.map(filaChecklist).join('')}</ul>
      <p class="texto-suave inv-cuenta-subidos" data-subidos>${subidos} de ${checklist.length} marcados</p>
    </section>
    <div class="inv-acciones" data-revision>${zonaConfirmar()}</div>`;
}

const todoSubido = () => checklist.every((item) => item.subido);
const textoMarcarTodo = () => (todoSubido() ? 'Quitar todo' : 'Marcar todo');

function filaChecklist(item, indice) {
  const nombre = nombreDe(item.insumoId);
  return `
    <li class="inv-check-fila ${item.subido ? 'inv-subido' : ''}" data-fila="${indice}">
      <label class="inv-check-marca">
        <input type="checkbox" data-subido="${indice}" ${item.subido ? 'checked' : ''}
          aria-label="Subido: ${escaparHtml(nombre)}">
        <span class="inv-nombre">${escaparHtml(nombre)}</span>
      </label>
      <label class="inv-cantidad">
        <input type="text" inputmode="decimal" data-cargar="${indice}" value="${numeroATexto(item.cantidad)}"
          aria-label="Cantidad que sube de ${escaparHtml(nombre)}">
        <span class="texto-suave">${escaparHtml(unidadDe(item.insumoId))}</span>
      </label>
      <span class="inv-detalle inv-fila-aviso" data-aviso-fila="${indice}">${avisoDeFila(item, indice)}</span>
    </li>`;
}

// Bajo cada insumo: cuánto hay en bodega, o en rojo si no alcanza (con un botón para usar lo que hay).
function avisoDeFila(item, indice) {
  const enBodega = bodega[item.insumoId] ?? 0;
  if (!Number.isFinite(item.cantidad) || item.cantidad < 0) {
    return '<span class="inv-rojo">Escribe un número, 0 o más.</span>';
  }
  if (item.cantidad > enBodega) {
    return `
      <span class="inv-rojo">No alcanza: hay ${cantidadConUnidad(enBodega, item.insumoId)} en bodega.</span>
      <button type="button" class="inv-mini" data-accion="usar-bodega" data-indice="${indice}">Dejar en ${numeroATexto(enBodega)}</button>`;
  }
  return `En bodega: ${cantidadConUnidad(enBodega, item.insumoId)}`;
}

function zonaConfirmar() {
  const { problemas } = revisarChecklist(checklist, bodega, nombreDe);
  return `
    ${problemas.length > 0 ? `
      <div class="inv-pendientes">
        <p><strong>Antes de confirmar:</strong></p>
        <ul class="inv-errores">${problemas.map((p) => `<li>${escaparHtml(p)}</li>`).join('')}</ul>
        ${problemas.some((p) => p.startsWith('No alcanza'))
          ? '<p class="texto-suave">Baja la cantidad o corrige la bodega (si contaste más) en la parte "Bodega".</p>' : ''}
      </div>` : ''}
    <button type="button" class="boton inv-ancho" data-accion="confirmar-carga" ${problemas.length > 0 ? 'disabled' : ''}>
      Confirmar carga</button>`;
}

// Actualiza avisos y el botón sin volver a dibujar las filas (así no se pierde el cursor).
function actualizarRevision() {
  checklist.forEach((item, indice) => {
    raiz.querySelector(`[data-aviso-fila="${indice}"]`).innerHTML = avisoDeFila(item, indice);
    raiz.querySelector(`[data-fila="${indice}"]`).classList.toggle('inv-subido', item.subido);
    raiz.querySelector(`[data-subido="${indice}"]`).checked = item.subido;
  });
  raiz.querySelector('[data-accion="marcar-todo"]').textContent = textoMarcarTodo();
  const subidos = checklist.filter((item) => item.subido && item.cantidad > 0).length;
  raiz.querySelector('[data-subidos]').textContent = `${subidos} de ${checklist.length} marcados`;
  raiz.querySelector('[data-revision]').innerHTML = zonaConfirmar();
}

async function confirmarCarga() {
  // Se lee todo de nuevo justo antes, por si cambió la bodega o el evento en otra pestaña.
  const [evento, bodegaActual] = await Promise.all([leerEvento(eventoId), leerBodega()]);
  bodega = bodegaActual;
  if (!sePuedeConfirmar(evento)) {
    aviso = 'Esta carga ya estaba confirmada. Para cambiarla, primero deshazla.';
    await recargarEventos();
    return;
  }
  if (revisarChecklist(checklist, bodega, nombreDe).problemas.length > 0) { dibujar(); return; }

  const stockInicial = stockInicialDesdeChecklist(checklist);
  // Primero se marca el evento como cargado (así no se puede confirmar dos veces) y después se descuenta.
  await guardarEvento(conCargaConfirmada(evento, stockInicial));
  bodega = await agregarVarios(movimientosAlConfirmar(stockInicial));
  mensaje = '✓ Carga confirmada. Se descontó de la bodega.';
  await recargarEventos();
}

async function deshacerCarga() {
  const evento = await leerEvento(eventoId);
  if (!sePuedeDeshacer(evento)) {
    aviso = motivoNoDeshacer(evento);
    await recargarEventos();
    return;
  }
  await guardarEvento(sinCargaConfirmada(evento));
  bodega = await agregarVarios(movimientosAlDeshacer(evento.stockInicial));
  mensaje = '✓ Carga deshecha. Lo cargado volvió a la bodega.';
  await recargarEventos();
}

async function recargarEventos() {
  [eventos, bodega] = await Promise.all([leerEventos().then(eventosConCarga), leerBodega()]);
  elegirEvento(eventos.some((e) => e.id === eventoId) ? eventoId : null);
  confirmar = null;
  dibujar();
  contenedor.scrollTop = 0;
}

// ---------- Eventos de la pantalla ----------

async function alHacerClic(evento) {
  const boton = evento.target.closest('[data-accion]');
  if (!boton) return;
  const accion = boton.dataset.accion;

  if (accion === 'ir-a') {
    mensaje = '';
    busqueda = '';
    const destino = boton.dataset.vista;
    if (destino === 'carga') await abrirCarga();
    else if (destino === 'bodega') abrirBodega();
    else irA('insumos');
  }
  else if (accion === 'nuevo') abrirEditor(null);
  else if (accion === 'editar') abrirEditor(buscarInsumo(boton.dataset.id));
  else if (accion === 'volver') { mensaje = ''; irA('insumos'); }
  else if (accion === 'guardar') await guardarInsumo();
  else if (accion === 'pedir-eliminar' || accion === 'pedir-deshacer') {
    confirmar = accion === 'pedir-eliminar' ? 'eliminar' : 'deshacer';
    dibujar();
    raiz.querySelector('.inv-confirmar button')?.focus();
  }
  else if (accion === 'cancelar-confirmacion') { confirmar = null; dibujar(); }
  else if (accion === 'confirmar-eliminar') await eliminarInsumo();
  else if (accion === 'guardar-bodega') await guardarBodega();
  else if (accion === 'usar-bodega') {
    const indice = Number(boton.dataset.indice);
    checklist[indice].cantidad = bodega[checklist[indice].insumoId] ?? 0;
    raiz.querySelector(`[data-cargar="${indice}"]`).value = numeroATexto(checklist[indice].cantidad);
    actualizarRevision();
  }
  else if (accion === 'marcar-todo') {
    const marcar = !todoSubido();
    for (const item of checklist) item.subido = marcar;
    actualizarRevision();
  }
  else if (accion === 'confirmar-carga') { mensaje = ''; aviso = ''; await confirmarCarga(); }
  else if (accion === 'confirmar-deshacer') { mensaje = ''; aviso = ''; await deshacerCarga(); }
}

function alEscribir(evento) {
  const campo = evento.target;

  if (campo.matches('[data-buscar]')) {
    busqueda = campo.value;
    raiz.querySelector('[data-lista]').innerHTML = vista === 'bodega' ? listaBodega() : listaInsumos();
    return;
  }
  if (campo.dataset.bodega !== undefined) {
    conteoBodega[campo.dataset.bodega] = campo.value;
    raiz.querySelector('[data-resumen-bodega]').innerHTML = textoResumenBodega();
    return;
  }
  if (campo.dataset.cargar !== undefined) {
    checklist[Number(campo.dataset.cargar)].cantidad = textoANumero(campo.value);
    actualizarRevision();
    return;
  }
  if (vista !== 'editar') return;
  const nombreCampo = campo.dataset.campo;
  if (nombreCampo === 'nombre') borrador.nombre = campo.value;
  else if (nombreCampo === 'unidad') {
    borrador.unidad = campo.value;
    raiz.querySelector('[data-unidad-compra]').textContent = campo.value.trim() || 'unidad';
  }
  else if (nombreCampo === 'compraNombre') borrador.compra.nombre = campo.value;
  else if (nombreCampo === 'compraCantidad') borrador.compra.cantidad = textoANumero(campo.value);
  else if (nombreCampo === 'costo' || nombreCampo === 'factorRendimiento') {
    borrador[nombreCampo] = textoANumero(campo.value);
  }
  else if (nombreCampo === 'duraDias') {
    borrador.duraDias = campo.value.trim() === '' ? undefined : textoANumero(campo.value);
  }
}

function alCambiar(evento) {
  const campo = evento.target;
  if (campo.matches('[data-evento]')) {
    elegirEvento(campo.value);
    mensaje = '';
    aviso = '';
    confirmar = null;
    dibujar();
    return;
  }
  if (campo.dataset.subido !== undefined) {
    checklist[Number(campo.dataset.subido)].subido = campo.checked;
    actualizarRevision();
    return;
  }
  if (vista !== 'editar') return;
  if (campo.dataset.campo === 'clave') borrador.clave = campo.checked;
  if (campo.dataset.campo === 'destino') {
    borrador.destino = campo.value;
    dibujar();   // muestra u oculta "cuántos días dura"
  }
}

// ---------- Estilos (solo de Inventario, para no tocar css/estilos.css, que es compartido) ----------
// Se usa minmax(0, 1fr) y min-width: 0 para que nada se salga en celulares de 320 px.

const ESTILOS = `
  .inv {
    --inv-rojo: #b42318;
    --inv-rojo-fondo: #fff5f5;
    --inv-rojo-borde: #f1aeb5;
    --inv-verde: #1e5631;
    --inv-verde-fondo: #e6f4ea;
  }
  .inv-mensaje, .inv-aviso {
    margin: 0 0 var(--espacio); padding: 10px 14px; border-radius: var(--radio); font-weight: 600;
  }
  .inv-mensaje { background: var(--inv-verde-fondo); color: var(--inv-verde); }
  .inv-aviso { background: var(--inv-rojo-fondo); color: var(--inv-rojo); }
  .inv-botones { display: flex; flex-wrap: wrap; gap: 8px; }
  .inv-botones .boton { flex: 1 1 140px; min-width: 0; }
  .inv-acciones { margin-bottom: var(--espacio); }
  .boton.inv-ancho { display: block; width: 100%; text-align: center; text-decoration: none; }
  .boton:disabled { opacity: 0.5; cursor: not-allowed; }
  .inv-rojo { color: var(--inv-rojo); font-weight: 600; }

  /* Botones para elegir la parte de Inventario */
  .inv-vistas {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; margin-bottom: var(--espacio);
    padding: 4px; border-radius: var(--radio); background: var(--color-principal-suave);
  }
  .inv-vistas button {
    min-height: 44px; padding: 4px; border: none; border-radius: 8px; background: none;
    font: inherit; font-size: 0.9rem; font-weight: 600; color: inherit; cursor: pointer; overflow-wrap: anywhere;
  }
  .inv-vistas .inv-vista-activa { background: #fff; color: var(--color-principal-oscuro); box-shadow: 0 1px 3px rgb(0 0 0 / 15%); }

  /* Listas */
  .tarjeta .inv-lista, .tarjeta .inv-checklist { list-style: none; margin: 0; padding: 0; }
  .inv-lista > li + li { border-top: 1px solid var(--color-borde); }
  .inv-vacio { padding: 10px 2px; }
  .inv-fila-boton {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px;
    width: 100%; padding: 10px 2px; border: none; background: none;
    font: inherit; color: inherit; text-align: left; cursor: pointer;
  }
  .inv-fila-boton:active { background: var(--color-principal-suave); }
  .inv-fila-boton:focus-visible { outline: 3px solid var(--color-principal-oscuro); outline-offset: 2px; }
  .inv-nombre { font-weight: 600; overflow-wrap: anywhere; min-width: 0; }
  .inv-costo { font-weight: 700; white-space: nowrap; }
  .inv-detalle { display: block; grid-column: 1 / -1; font-size: 0.85rem; font-weight: 400; color: var(--color-texto-suave); }
  .inv-etiqueta {
    display: inline-block; padding: 0 6px; border-radius: 6px; font-size: 0.75rem; font-weight: 700;
    background: var(--color-principal-suave); color: var(--color-principal-oscuro); vertical-align: middle;
  }

  /* Formulario */
  .inv-campo { display: block; margin-bottom: 12px; font-size: 0.9rem; font-weight: 600; }
  .inv-campo input, .inv-campo select, .inv-cantidad input {
    display: block; width: 100%; min-width: 0; min-height: 44px; margin-top: 4px; padding: 8px 10px;
    border: 1px solid var(--color-borde); border-radius: 8px; background: #fff;
    font: inherit; font-weight: 400; color: inherit;
  }
  .inv-dos-campos { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .inv-dos-campos .inv-campo { display: flex; flex-direction: column; justify-content: flex-end; }
  .tarjeta .inv-ayuda { margin: -4px 0 0; font-size: 0.85rem; }
  .inv-check { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 12px; cursor: pointer; }
  .inv-check input, .inv-check-marca input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--color-principal); }

  /* Fila con cantidad (bodega y checklist): nombre | cantidad */
  .inv-fila-cantidad, .inv-check-fila {
    display: grid; grid-template-columns: minmax(0, 1fr) 118px; gap: 4px 8px; align-items: center; padding: 8px 0;
  }
  .inv-check-fila { border-bottom: 1px solid var(--color-borde); }
  .inv-cantidad { display: flex; align-items: center; gap: 4px; min-width: 0; }
  .inv-cantidad input { margin: 0; text-align: right; }
  .inv-cantidad span { flex: none; width: 38px; font-size: 0.8rem; overflow-wrap: anywhere; }
  .inv-check-marca { display: flex; gap: 10px; align-items: center; min-width: 0; min-height: 44px; cursor: pointer; }
  .inv-subido .inv-nombre { color: var(--inv-verde); }
  .inv-fila-aviso { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
  .inv-mini {
    min-height: 32px; padding: 2px 10px; border: 1px solid var(--inv-rojo-borde); border-radius: 8px;
    background: #fff; font: inherit; font-size: 0.85rem; font-weight: 600; color: var(--inv-rojo); cursor: pointer;
  }
  .tarjeta .inv-cuenta-subidos { margin: 10px 0 0; }
  .inv-resumen { margin: 0 0 8px; }
  .inv-pendientes {
    margin-bottom: 10px; padding: 10px 12px; border: 1px solid var(--inv-rojo-borde); border-radius: var(--radio);
    background: var(--inv-rojo-fondo); overflow-wrap: anywhere;
  }
  .inv-pendientes p { margin: 0 0 4px; }

  /* Carga confirmada */
  .inv-confirmada { border-color: var(--inv-verde); background: var(--inv-verde-fondo); }
  .inv-confirmada h2 { color: var(--inv-verde); }
  .tarjeta .inv-lista-simple { list-style: none; margin: 0; padding: 0; }
  .inv-lista-simple li {
    display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; border-top: 1px solid rgb(0 0 0 / 8%);
  }
  .inv-lista-simple span { min-width: 0; overflow-wrap: anywhere; }
  .inv-lista-simple strong { white-space: nowrap; }

  /* Errores y confirmaciones */
  .inv-con-errores { border-color: var(--inv-rojo-borde); background: var(--inv-rojo-fondo); }
  .inv-con-errores h2 { color: var(--inv-rojo); }
  .tarjeta .inv-errores, .inv-errores { margin: 0; padding-left: 1.25rem; overflow-wrap: anywhere; }
  .inv-confirmar {
    padding: 12px; border: 2px solid var(--inv-rojo-borde); border-radius: var(--radio); background: var(--inv-rojo-fondo);
  }
  .inv-confirmar p { font-weight: 600; overflow-wrap: anywhere; }
  .boton.inv-peligro { background: var(--inv-rojo); }
  .boton.inv-boton-borrar { width: 100%; background: var(--inv-rojo-fondo); color: var(--inv-rojo); }
`;
