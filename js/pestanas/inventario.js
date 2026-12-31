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
// Las compras van en Eventos (Vicente).

import { leerMenu, guardarMenu } from './menu-datos.js';
import { tarjetaSinDatos } from './sin-datos.js';
import { leerBodega, agregarVarios } from '../logica/stock.js';
import { leerEventos, leerEvento, guardarEvento } from '../datos.js';
import { abrirEnCalendario } from './calendario.js';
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
import { reservado } from '../logica/reservas.js';
import { icono } from '../iconos.js';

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
let eventoSinCarga = null;  // se pidió cargar este evento, pero todavía no se elige cuánto llevar
let checklist = [];         // [{ insumoId, cantidad, subido }]
let comprometido = {};      // { insumoId: cantidad } que van a sacar de la bodega los próximos eventos
let pedido = null;          // { vista, id }: qué abrir al mostrarse (ver pedirVista)

// Para abrir Inventario en una parte desde otra pantalla. Los enlaces con data-inventario lo usan
// (ver app.js): "carga" con el id del evento, "bodega", o "insumo" con el id del insumo.
export function pedirVista(vistaPedida, id = null) {
  pedido = { vista: vistaPedida, id };
}

async function atenderPedido() {
  const { vista: vistaPedida, id } = pedido;
  pedido = null;
  if (vistaPedida === 'carga') await abrirCarga(id);
  else if (vistaPedida === 'bodega') await abrirBodega();
  else if (buscarInsumo(id)) abrirEditor(buscarInsumo(id));
  else dibujar();
}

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
  if (pedido) await atenderPedido();
  else dibujar();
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
    ${mensaje ? `<p class="mensaje" role="status">${escaparHtml(mensaje)}</p>` : ''}
    ${aviso ? `<p class="mensaje mal" role="alert">${escaparHtml(aviso)}</p>` : ''}`;
}

// Cuadro para confirmar dentro de la pantalla (sin alert ni confirm).
function cajaConfirmar(texto, accionSi, textoSi) {
  return `
    <div class="confirmar" role="alertdialog" aria-label="Confirmar">
      <p>${texto}</p>
      <div class="botones">
        <button type="button" class="boton peligro" data-accion="${accionSi}">${textoSi}</button>
        <button type="button" class="boton boton-secundario" data-accion="cancelar-confirmacion">No, volver</button>
      </div>
    </div>`;
}

function selectorVista() {
  return `
    <nav class="chips" aria-label="Partes de Inventario">
      ${VISTAS_PRINCIPALES.map(({ id, nombre }) => `
        <button type="button" data-accion="ir-a" data-vista="${id}" aria-pressed="${id === vista}">${nombre}</button>`).join('')}
    </nav>`;
}

function campoBusqueda() {
  return `
    <label class="campo"><input type="search" data-buscar value="${escaparHtml(busqueda)}" autocomplete="off"
      placeholder="Buscar un insumo" aria-label="Buscar un insumo"></label>`;
}

// ---------- Vista: lista de insumos ----------

function vistaInsumos() {
  return `
    ${cajaMensajes()}
    <section class="tarjeta">
      <div class="cabecera"><h2>${menu.insumos.length} insumos</h2>
        <button type="button" class="boton-texto" data-accion="nuevo">Agregar</button></div>
      ${campoBusqueda()}
      <ul class="lista inv-lista" data-lista>${listaInsumos()}</ul>
    </section>`;
}

function listaInsumos() {
  const lista = insumosFiltrados();
  if (lista.length === 0) return '<li class="texto-suave inv-vacio">No hay insumos con ese nombre.</li>';
  return lista.map(filaInsumo).join('');
}

function filaInsumo(insumo) {
  const extra = insumo.factorRendimiento > 1 ? ` · lleva ${Math.round((insumo.factorRendimiento - 1) * 100)} % más` : '';
  return `
    <li>
      <button type="button" class="fila" data-accion="editar" data-id="${escaparHtml(insumo.id)}">
        <span class="fila-texto"><strong>${escaparHtml(insumo.nombre)}${insumo.clave ? ' <span class="etiqueta">Clave</span>' : ''}</strong>
          <small>${escaparHtml(insumo.compra?.nombre ?? 'Sin forma de compra')} · si sobra ${insumo.destino === 'bota' ? 'se bota' : 'se guarda'}${extra}</small></span>
        <span class="fila-monto">${formatoCosto(insumo.costo)}<small class="texto-suave">por ${escaparHtml(insumo.unidad)}</small></span>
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
    <div class="inv-partes">
      <section class="tarjeta">
        <h2>${b.esNuevo ? 'Nuevo insumo' : 'Editar insumo'}</h2>
        <label class="campo">Nombre
          <input type="text" data-campo="nombre" value="${escaparHtml(b.nombre)}" maxlength="60" autocomplete="off">
        </label>
        <div class="dos-campos">
          <label class="campo">Se mide en
            <input type="text" data-campo="unidad" value="${escaparHtml(b.unidad)}" list="inv-unidades" maxlength="15" autocomplete="off">
          </label>
          <label class="campo">Costo por unidad ($)
            <input type="text" inputmode="decimal" data-campo="costo" value="${numeroATexto(b.costo)}">
          </label>
        </div>
        <datalist id="inv-unidades">${UNIDADES_SUGERIDAS.map((u) => `<option value="${u}"></option>`).join('')}</datalist>
        <div class="dos-campos">
          <label class="campo">Se compra por
            <input type="text" data-campo="compraNombre" value="${escaparHtml(b.compra.nombre)}" maxlength="40"
              autocomplete="off" placeholder="bolsa de 10">
          </label>
          <label class="campo"><span>Trae (en <span data-unidad-compra>${escaparHtml(b.unidad || 'unidad')}</span>)</span>
            <input type="text" inputmode="decimal" data-campo="compraCantidad" value="${numeroATexto(b.compra.cantidad)}">
          </label>
        </div>
      </section>

      <section class="tarjeta">
        <h2>En los eventos</h2>
        <label class="campo">Si sobra
          <select data-campo="destino">
            ${DESTINOS.map((d) => `<option value="${d}" ${d === b.destino ? 'selected' : ''}>${NOMBRE_DESTINO[d]}</option>`).join('')}
          </select>
        </label>
        ${b.destino === 'proximo' ? `
          <label class="campo">Cuántos días dura (opcional)
            <input type="text" inputmode="numeric" data-campo="duraDias" value="${escaparHtml(b.duraDias ?? '')}">
          </label>` : ''}
        <label class="campo">Factor de rendimiento
          <input type="text" inputmode="decimal" data-campo="factorRendimiento" value="${numeroATexto(b.factorRendimiento)}">
          <small class="texto-suave">1 = no se pierde nada. 1,10 = lleva 10 % más</small>
        </label>
        <label class="inv-check">
          <input type="checkbox" data-campo="clave" ${b.clave ? 'checked' : ''}>
          <span>Contarlo al cerrar el evento (insumo clave)</span>
        </label>
      </section>
    </div>

    ${errores.length > 0 ? `
      <div class="mensaje mal inv-errores" role="alert"><strong>Falta corregir</strong>
        <ul>${errores.map((e) => `<li>${escaparHtml(e)}</li>`).join('')}</ul></div>` : ''}
    ${b.esNuevo ? '' : zonaEliminar()}
    <div class="acciones-fijas">
      <button type="button" class="boton" data-accion="guardar">Guardar</button>
      <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
    </div>`;
}

function zonaEliminar() {
  if (confirmar !== 'eliminar') {
    return `<button type="button" class="boton-texto mal" data-accion="pedir-eliminar">${icono('borrar')}Eliminar insumo</button>`;
  }
  const usan = productosQueUsan(borrador.id, menu.productos);
  if (usan.length > 0) {
    return `
      <div class="confirmar" role="alert">
        <p>No se puede eliminar: está en la receta de ${usan.map((p) => escaparHtml(p.nombre)).join(', ')}. Quítalo primero en el Menú.</p>
        <button type="button" class="boton boton-secundario ancho" data-accion="cancelar-confirmacion">Entendido</button>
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
    raiz.querySelector('.inv-errores')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (borrador.esNuevo) {
    insumo.id = idDesdeNombre(insumo.nombre, menu.insumos.map((i) => i.id));
    menu.insumos.push(insumo);
  } else {
    menu.insumos = menu.insumos.map((i) => (i.id === insumo.id ? insumo : i));
  }
  await guardarMenu(menu);
  mensaje = `Guardado: ${insumo.nombre}`;
  irA('insumos');
}

async function eliminarInsumo() {
  // Se revisa otra vez, por si el Menú cambió mientras tanto.
  menu = await leerMenu();
  if (productosQueUsan(borrador.id, menu.productos).length > 0) { dibujar(); return; }
  menu.insumos = menu.insumos.filter((i) => i.id !== borrador.id);
  await guardarMenu(menu);
  mensaje = `Eliminado: ${borrador.nombre}`;
  irA('insumos');
}

// ---------- Vista: bodega ----------

async function abrirBodega() {
  comprometido = reservado(await leerEventos(), fechaComoTexto());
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
      <h2>Lo que hay guardado</h2>
      ${campoBusqueda()}
      <ul class="lista inv-lista" data-lista>${listaBodega()}</ul>
    </section>
    <div class="acciones-fijas inv-guardar" data-resumen-bodega>${guardarOResumen()}</div>`;
}

function listaBodega() {
  const lista = insumosFiltrados();
  if (lista.length === 0) return '<li class="texto-suave inv-vacio">No hay insumos con ese nombre.</li>';
  return lista.map(filaBodega).join('');
}

// Si los próximos eventos necesitan más de lo que hay, se avisa cuánto falta.
function filaBodega(insumo) {
  const hay = bodega[insumo.id] ?? 0;
  const texto = conteoBodega[insumo.id] ?? numeroATexto(hay);
  const falta = (comprometido[insumo.id] ?? 0) - hay;
  return `
    <li class="fila">
      <span class="fila-texto"><strong>${escaparHtml(insumo.nombre)}</strong>
        ${falta > 0 ? `<small class="mal">Faltan ${cantidadConUnidad(falta, insumo.id)} para tus eventos</small>`
    : `<small>${escaparHtml(insumo.compra?.nombre ?? '')}</small>`}</span>
      <label class="inv-cantidad">
        <input type="text" inputmode="decimal" data-bodega="${escaparHtml(insumo.id)}" value="${escaparHtml(texto)}"
          aria-label="Cantidad en bodega de ${escaparHtml(insumo.nombre)}">
        <span class="texto-suave">${escaparHtml(insumo.unidad)}</span>
      </label>
    </li>`;
}

// El botón aparece solo cuando hay algo que guardar.
function guardarOResumen() {
  const { cambios, malEscritos } = cambiosDeBodega();
  if (malEscritos.length > 0) {
    return `<p class="mal">Revisa ${malEscritos.map((id) => escaparHtml(nombreDe(id))).join(', ')}: debe ser un número, 0 o más.</p>`;
  }
  if (cambios.length === 0) return '';
  return `<button type="button" class="boton" data-accion="guardar-bodega">Guardar ${cambios.length} ${cambios.length === 1 ? 'cambio' : 'cambios'}</button>`;
}

async function guardarBodega() {
  const { cambios, malEscritos } = cambiosDeBodega();
  if (malEscritos.length > 0 || cambios.length === 0) return;
  bodega = await leerBodega();
  bodega = await agregarVarios(cambios.map(({ insumoId, nueva }) => ({
    insumoId, cantidad: diferenciaDeBodega(bodega[insumoId], nueva),
  })));
  conteoBodega = {};
  mensaje = `Bodega actualizada (${cambios.length} insumo${cambios.length === 1 ? '' : 's'})`;
  dibujar();
}

// ---------- Vista: cargar el camión ----------

// "idPedido": el evento desde el que se tocó "Cargar el camión". Si no se puede cargar se avisa: nunca se
// abre otro en su lugar sin decirlo, porque se podría confirmar la carga del evento equivocado.
async function abrirCarga(idPedido = null) {
  const [todos, bodegaActual] = await Promise.all([leerEventos(), leerBodega()]);
  eventos = eventosConCarga(todos);
  bodega = bodegaActual;
  const buscado = idPedido ?? eventoId;
  const actual = eventos.find((e) => e.id === buscado) ?? eventoPorDefecto(eventos, fechaComoTexto());
  elegirEvento(actual?.id ?? null);
  const pedidoAhora = todos.find((e) => e.id === idPedido);
  eventoSinCarga = pedidoAhora && pedidoAhora !== actual ? pedidoAhora : null;
  irA('carga');
  if (idPedido && !pedidoAhora) {
    aviso = 'Ese evento ya no existe: se eliminó en otro lugar.';
    dibujar();
  }
}

function vistaSinCarga() {
  return `
    <section class="tarjeta">
      <h2>Primero elige cuánto llevar</h2>
      <p class="texto-suave">${escaparHtml(textoEvento(eventoSinCarga))} todavía no tiene carga.</p>
      <button type="button" class="boton ancho" data-accion="elegir-carga">Elegir cuánto llevar</button>
    </section>`;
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
  return `${semana} ${dia} ${mes} · ${evento.tipo}${lugar}${cargaConfirmada(evento) ? ' (cargado)' : ''}`;
}

// "2026-12-24T22:01:02Z" → "jue 24 dic a las 19:01" (en la hora del celular)
function textoFechaHora(iso) {
  const fecha = new Date(iso);
  const dia = fecha.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '');
  const hora = fecha.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${dia} a las ${hora}`;
}

function vistaCarga() {
  if (eventoSinCarga) return vistaSinCarga();
  if (eventos.length === 0) {
    return `
      ${cajaMensajes()}
      <section class="tarjeta">
        <h2>Todavía no hay nada que cargar</h2>
        <p class="texto-suave">Primero elige cuánto llevar a un evento.</p>
        <a class="boton ancho" href="#calendario">Ir a Eventos</a>
      </section>`;
  }
  const evento = eventoElegido();
  return `
    ${cajaMensajes()}
    <div class="inv-partes inv-carga">
      <section class="tarjeta">
        <label class="campo">Evento
          <select data-evento>
            ${eventos.map((e) => `<option value="${escaparHtml(e.id)}" ${e.id === eventoId ? 'selected' : ''}>${escaparHtml(textoEvento(e))}</option>`).join('')}
          </select>
        </label>
        <p class="texto-suave">${escaparHtml(textoHorario(evento))}</p>
        ${cargaConfirmada(evento) ? `
          <p class="mensaje">Cargado el ${escaparHtml(textoFechaHora(evento.cargaConfirmadaEn))}. Ya se descontó de la bodega.</p>
          ${zonaDeshacer(evento)}` : ''}
      </section>
      ${cargaConfirmada(evento) ? vistaCargaConfirmada(evento) : vistaChecklist()}
    </div>`;
}

function vistaCargaConfirmada(evento) {
  return `
    <section class="tarjeta">
      <h2>Lo que subió al camión</h2>
      <ul class="lista">${Object.entries(evento.stockInicial ?? {}).map(([insumoId, cantidad]) => `
        <li class="fila ${cantidad === 0 ? 'texto-suave' : ''}"><span class="fila-texto">${escaparHtml(nombreDe(insumoId))}</span>
          <span class="fila-monto">${cantidadConUnidad(cantidad, insumoId)}</span></li>`).join('')}</ul>
    </section>`;
}

function motivoNoDeshacer(evento) {
  if (!cargaConfirmada(evento)) return 'La carga ya no está confirmada.';
  if (evento.estado === 'en-curso') return 'No se puede deshacer: Caja ya empezó a vender con esta carga.';
  return 'El evento ya se cerró: la carga no se puede deshacer.';
}

function zonaDeshacer(evento) {
  if (!sePuedeDeshacer(evento)) return `<p class="texto-suave">${motivoNoDeshacer(evento)}</p>`;
  if (confirmar === 'deshacer') {
    return cajaConfirmar('¿Deshacer la carga? Todo vuelve a la bodega y puedes confirmar de nuevo.', 'confirmar-deshacer', 'Sí, deshacer');
  }
  return `<button type="button" class="boton-texto mal" data-accion="pedir-deshacer">${icono('deshacer')}Deshacer la carga</button>`;
}

function vistaChecklist() {
  return `
    <div>
      <section class="tarjeta">
        <div class="cabecera"><h2>Marca lo que sube</h2>
          <button type="button" class="boton-texto" data-accion="marcar-todo">${textoMarcarTodo()}</button></div>
        <ul class="lista inv-checklist">${checklist.map(filaChecklist).join('')}</ul>
      </section>
      <div class="acciones-fijas inv-guardar" data-revision>${zonaConfirmar()}</div>
    </div>`;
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
      <span class="inv-fila-aviso" data-aviso-fila="${indice}">${avisoDeFila(item, indice)}</span>
    </li>`;
}

// Bajo cada insumo: cuánto hay en bodega, o en rojo si no alcanza (con un botón para usar lo que hay).
function avisoDeFila(item, indice) {
  const enBodega = bodega[item.insumoId] ?? 0;
  if (!Number.isFinite(item.cantidad) || item.cantidad < 0) {
    return '<span class="mal">Escribe un número, 0 o más.</span>';
  }
  if (item.cantidad > enBodega) {
    return `
      <span class="mal">Hay solo ${cantidadConUnidad(enBodega, item.insumoId)}</span>
      <button type="button" class="boton-texto" data-accion="usar-bodega" data-indice="${indice}">Llevar ${formatoNumero(enBodega)}</button>`;
  }
  return `Hay ${cantidadConUnidad(enBodega, item.insumoId)}`;
}

// Mientras falta algo, el botón dice qué. Lo que no alcanza se puede arreglar de una vez.
function zonaConfirmar() {
  const { problemas, faltantes } = revisarChecklist(checklist, bodega, nombreDe);
  const sinMarcar = checklist.filter((item) => item.cantidad > 0 && !item.subido).length;
  if (checklist.every((item) => item.cantidad === 0)) {
    return `<p>Todo está en 0. Marca tus compras o corrige la bodega.</p>
      <button type="button" class="boton" disabled>No hay nada que cargar</button>`;
  }
  let texto = 'Confirmar carga';
  if (problemas.length > 0) texto = 'Revisa las cantidades';
  if (faltantes.length > 0) texto = faltantes.length === 1 ? 'No alcanza 1 insumo' : `No alcanzan ${faltantes.length} insumos`;
  else if (sinMarcar > 0) texto = sinMarcar === 1 ? 'Falta marcar 1' : `Falta marcar ${sinMarcar}`;
  return `
    <button type="button" class="boton" data-accion="confirmar-carga" ${problemas.length > 0 ? 'disabled' : ''}>${texto}</button>
    ${faltantes.length > 0 ? '<button type="button" class="boton boton-secundario" data-accion="usar-bodega-todo">Llevar lo que hay</button>' : ''}`;
}

// Actualiza avisos y el botón sin volver a dibujar las filas (así no se pierde el cursor).
function actualizarRevision() {
  checklist.forEach((item, indice) => {
    raiz.querySelector(`[data-aviso-fila="${indice}"]`).innerHTML = avisoDeFila(item, indice);
    raiz.querySelector(`[data-fila="${indice}"]`).classList.toggle('inv-subido', item.subido);
    raiz.querySelector(`[data-subido="${indice}"]`).checked = item.subido;
  });
  raiz.querySelector('[data-accion="marcar-todo"]').textContent = textoMarcarTodo();
  raiz.querySelector('[data-revision]').innerHTML = zonaConfirmar();
}

// Baja la cantidad a lo que hay en bodega en las filas donde no alcanza.
function llevarLoQueHay(indices) {
  for (const indice of indices) {
    const item = checklist[indice];
    const enBodega = bodega[item.insumoId] ?? 0;
    if (!(item.cantidad > enBodega)) continue;
    item.cantidad = enBodega;
    raiz.querySelector(`[data-cargar="${indice}"]`).value = numeroATexto(enBodega);
  }
  actualizarRevision();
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
  mensaje = 'Carga confirmada. Se descontó de la bodega.';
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
  mensaje = 'Carga deshecha. Lo cargado volvió a la bodega.';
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
    else if (destino === 'bodega') await abrirBodega();
    else irA('insumos');
  }
  else if (accion === 'nuevo') abrirEditor(null);
  else if (accion === 'editar') abrirEditor(buscarInsumo(boton.dataset.id));
  else if (accion === 'volver') { mensaje = ''; irA('insumos'); }
  else if (accion === 'guardar') await guardarInsumo();
  else if (accion === 'pedir-eliminar' || accion === 'pedir-deshacer') {
    confirmar = accion === 'pedir-eliminar' ? 'eliminar' : 'deshacer';
    dibujar();
    raiz.querySelector('.confirmar button')?.focus();
  }
  else if (accion === 'cancelar-confirmacion') { confirmar = null; dibujar(); }
  else if (accion === 'confirmar-eliminar') await eliminarInsumo();
  else if (accion === 'guardar-bodega') await guardarBodega();
  else if (accion === 'elegir-carga') abrirEnCalendario('carga', eventoSinCarga.id);
  else if (accion === 'usar-bodega') llevarLoQueHay([Number(boton.dataset.indice)]);
  else if (accion === 'usar-bodega-todo') llevarLoQueHay([...checklist.keys()]);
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
    raiz.querySelector('[data-resumen-bodega]').innerHTML = guardarOResumen();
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

// Estilos solo de Inventario. Lo que se repite en otros apartados está en css/estilos.css.
const ESTILOS = `
  .inv .boton:disabled { cursor: not-allowed; }
  .inv-vacio { padding: 12px 0; }
  .campo > small { font-weight: 400; }
  .fila-texto .etiqueta { display: inline-block; padding: 0 8px; }
  .fila-texto small.mal { color: var(--color-mal); font-weight: 600; }
  .inv-errores ul { margin: 4px 0 0; padding-left: 1.25rem; font-weight: 500; }
  .inv-guardar { flex-wrap: wrap; }
  .inv-guardar p { flex: 1 1 100%; margin: 0; font-weight: 600; }
  .inv-guardar:empty { display: none; }
  .inv-carga .mensaje { margin: 0 0 8px; }
  .inv-check { display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
  .inv-check input, .inv-check-marca input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--color-principal); }

  .inv-cantidad { flex: none; display: flex; align-items: center; gap: 6px; }
  .inv-cantidad input {
    width: 84px; min-height: 44px; padding: 0 10px; border: 1px solid var(--color-borde); border-radius: 10px;
    background: var(--color-tarjeta); color: inherit; font: inherit; font-size: 1rem; font-weight: 600; text-align: right;
  }
  .inv-cantidad span { width: 46px; font-size: 0.85rem; overflow-wrap: anywhere; }

  /* Lo que sube al camión: casilla, nombre y cantidad; abajo, lo que hay */
  .inv-check-fila { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; align-items: center; padding: 8px 0; }
  .inv-check-marca { display: flex; gap: 10px; align-items: center; min-width: 0; min-height: 44px; cursor: pointer; }
  .inv-nombre { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  .inv-fila-aviso { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; grid-column: 1 / -1; padding-left: 34px; color: var(--color-texto-suave); font-size: 0.85rem; }
  .inv-fila-aviso .mal { color: var(--color-mal); font-weight: 600; }

  /* Computador: las listas en dos columnas, y los formularios lado a lado */
  @media (min-width: 1000px) {
    .inv-partes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 var(--espacio); align-items: start; }
    .inv-carga { grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); }
    .tarjeta .inv-lista { columns: 2; column-gap: 40px; }
    .inv-lista > li { break-inside: avoid; }
    .inv-guardar { justify-content: flex-end; }
    .inv-guardar .boton { flex: none; min-width: 240px; }
  }
`;
