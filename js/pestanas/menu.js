// Pestaña Menú: productos con su receta y su precio base.
// Responsable: Persona 1 (Simon).
//
// Tres vistas:
// - lista:    productos por categoría con precio, costo y cuánto queda por unidad.
// - editar:   formulario de un producto (nuevo o existente) con su receta.
// - importar: resumen de una carta (.json) antes de reemplazar el menú.
// Los cálculos y revisiones están en js/logica/menu.js; leer y guardar, en menu-datos.js.
// Los insumos se crean en Inventario: aquí solo se eligen de la lista.

import { leerMenu, guardarMenu, menuDeEjemplo } from './menu-datos.js';
import { tarjetaSinDatos } from './sin-datos.js';
import {
  POPULARIDADES, minutosSugeridos, costoDelProducto, margenPorUnidad, agruparPorCategoria,
  categoriasDelMenu, idDesdeNombre, revisarProducto, revisarCarta,
} from '../logica/menu.js';
import { formatoPesos, escaparHtml, limpiarEntero } from './calendario-ayudantes.js';
import { textoANumero, numeroATexto } from './numeros.js';

const NOMBRE_POPULARIDAD = { mucho: 'Se vende mucho', normal: 'Normal', poco: 'Se vende poco' };
const MAXIMO_ERRORES_A_MOSTRAR = 12;

// ---------- Estado de la pantalla ----------

let contenedor;
let raiz;
let menu = { productos: [], insumos: [] };
let vista = 'lista';
let borrador = null;        // copia del producto que se está editando
let errores = [];           // problemas del borrador al intentar guardar
let confirmar = null;       // 'eliminar' o 'ejemplo' mientras se pide confirmación
let cartaRevisada = null;   // { errores, menu, resumen, archivo } al importar
let mensaje = '';           // aviso verde después de guardar, eliminar o importar

export async function mostrar(elemento) {
  contenedor = elemento;
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.className = 'menu';
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
  contenedor.appendChild(raiz);
  vista = 'lista';
  confirmar = null;
  mensaje = '';
  try {
    menu = await leerMenu();
  } catch (error) {
    raiz.innerHTML = tarjetaSinDatos(error);
    return;
  }
  dibujar();
}

function irA(nuevaVista) {
  vista = nuevaVista;
  confirmar = null;
  dibujar();
  contenedor.scrollTop = 0;
}

function dibujar() {
  if (vista === 'editar') raiz.innerHTML = vistaEditar();
  else if (vista === 'importar') raiz.innerHTML = vistaImportar();
  else raiz.innerHTML = vistaLista();
}

// ---------- Ayudantes ----------

function buscarInsumo(insumoId) {
  return menu.insumos.find((insumo) => insumo.id === insumoId);
}

function textoMargen(producto) {
  const queda = margenPorUnidad(producto, menu.insumos);
  const porcentaje = producto.precioBase > 0 ? ` (${Math.round((queda / producto.precioBase) * 100)} %)` : '';
  return { queda, texto: `${formatoPesos(queda)}${porcentaje}` };
}

function cajaMensaje() {
  return mensaje ? `<p class="menu-mensaje" role="status">${escaparHtml(mensaje)}</p>` : '';
}

// Cuadro para confirmar dentro de la pantalla (sin alert ni confirm).
function cajaConfirmar(texto, accionSi, textoSi) {
  return `
    <div class="menu-confirmar" role="alertdialog" aria-label="Confirmar">
      <p>${texto}</p>
      <div class="menu-botones">
        <button type="button" class="boton menu-peligro" data-accion="${accionSi}">${textoSi}</button>
        <button type="button" class="boton boton-secundario" data-accion="cancelar-confirmacion">No, volver</button>
      </div>
    </div>`;
}

function listaErrores(lista) {
  const visibles = lista.slice(0, MAXIMO_ERRORES_A_MOSTRAR);
  const resto = lista.length - visibles.length;
  return `
    <ul class="menu-errores">
      ${visibles.map((error) => `<li>${escaparHtml(error)}</li>`).join('')}
      ${resto > 0 ? `<li>… y ${resto} problema${resto === 1 ? '' : 's'} más.</li>` : ''}
    </ul>`;
}

// ---------- Vista: lista ----------

function vistaLista() {
  const grupos = agruparPorCategoria(menu.productos);
  return `
    ${cajaMensaje()}
    <section class="tarjeta">
      <h2>Productos y recetas</h2>
      <p class="texto-suave">${menu.productos.length} productos · ${menu.insumos.length} insumos.
        Toca un producto para cambiar su precio o su receta.</p>
      <div class="menu-botones">
        <button type="button" class="boton" data-accion="nuevo">+ Agregar producto</button>
        <button type="button" class="boton boton-secundario" data-accion="elegir-archivo">Importar carta</button>
      </div>
      <input type="file" accept=".json,application/json" hidden data-archivo>
    </section>
    ${grupos.map(tarjetaCategoria).join('')}
    <section class="tarjeta">
      <h2>Menú de ejemplo</h2>
      <p class="texto-suave">Reemplaza todo el menú por el de ejemplo de la app. Se pierden los cambios.</p>
      ${confirmar === 'ejemplo'
        ? cajaConfirmar('¿Volver al menú de ejemplo? Se borran los productos e insumos actuales.', 'confirmar-ejemplo', 'Sí, volver al ejemplo')
        : '<button type="button" class="boton boton-secundario" data-accion="pedir-ejemplo">Volver al menú de ejemplo</button>'}
    </section>`;
}

function tarjetaCategoria({ categoria, productos }) {
  return `
    <section class="tarjeta">
      <h2>${escaparHtml(categoria)} <span class="texto-suave menu-cuenta">${productos.length}</span></h2>
      <ul class="menu-lista">${productos.map(filaProducto).join('')}</ul>
    </section>`;
}

function filaProducto(producto) {
  const costo = costoDelProducto(producto, menu.insumos);
  const { queda, texto } = textoMargen(producto);
  return `
    <li>
      <button type="button" class="menu-producto" data-accion="editar" data-id="${escaparHtml(producto.id)}">
        <span class="menu-producto-nombre">${escaparHtml(producto.nombre)}</span>
        <span class="menu-producto-precio">${formatoPesos(producto.precioBase)}</span>
        <span class="menu-producto-detalle">
          Costo ${formatoPesos(costo)} · Queda <span class="${queda < 0 ? 'menu-negativo' : ''}">${texto}</span>
        </span>
      </button>
    </li>`;
}

// ---------- Vista: editar un producto ----------

function abrirEditor(producto) {
  borrador = producto
    ? { ...structuredClone(producto), esNuevo: false, minutosTocados: true }
    : {
      id: null, nombre: '', categoria: '', precioBase: NaN, popularidad: 'normal',
      minutosPreparacion: minutosSugeridos(''), insumos: [], esNuevo: true, minutosTocados: false,
    };
  errores = [];
  mensaje = '';
  irA('editar');
}

function vistaEditar() {
  const b = borrador;
  const categorias = categoriasDelMenu(menu.productos);
  return `
    <section class="tarjeta">
      <h2>${b.esNuevo ? 'Nuevo producto' : 'Editar producto'}</h2>
      <label class="menu-campo">Nombre
        <input type="text" data-campo="nombre" value="${escaparHtml(b.nombre)}" maxlength="60" autocomplete="off">
      </label>
      <label class="menu-campo">Categoría
        <input type="text" data-campo="categoria" value="${escaparHtml(b.categoria)}" list="menu-categorias" maxlength="40" autocomplete="off">
      </label>
      <datalist id="menu-categorias">
        ${categorias.map((c) => `<option value="${escaparHtml(c)}"></option>`).join('')}
      </datalist>
      <div class="menu-dos-campos">
        <label class="menu-campo">Precio base ($)
          <input type="text" inputmode="numeric" data-campo="precioBase" value="${Number.isFinite(b.precioBase) ? b.precioBase : ''}">
        </label>
        <label class="menu-campo">Minutos de preparación
          <input type="text" inputmode="numeric" data-campo="minutosPreparacion" value="${numeroATexto(b.minutosPreparacion)}">
        </label>
      </div>
      <label class="menu-campo">Popularidad
        <select data-campo="popularidad">
          ${POPULARIDADES.map((p) => `<option value="${p}" ${p === b.popularidad ? 'selected' : ''}>${NOMBRE_POPULARIDAD[p]}</option>`).join('')}
        </select>
      </label>
    </section>

    <section class="tarjeta">
      <h2>Receta <span class="texto-suave menu-cuenta">para 1 unidad</span></h2>
      ${b.insumos.length === 0 ? '<p class="texto-suave">Todavía no tiene insumos. Agrega el primero abajo.</p>' : ''}
      <ul class="menu-receta">${b.insumos.map(filaReceta).join('')}</ul>
      ${selectorInsumo()}
      <p class="menu-totales" data-totales>${textoTotales()}</p>
    </section>

    ${errores.length > 0 ? `<section class="tarjeta menu-con-errores"><h2>Falta corregir</h2>${listaErrores(errores)}</section>` : ''}

    <div class="menu-botones menu-acciones">
      <button type="button" class="boton" data-accion="guardar">Guardar</button>
      <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
    </div>
    ${b.esNuevo ? '' : `
      <section class="tarjeta">
        ${confirmar === 'eliminar'
          ? cajaConfirmar(`¿Eliminar "${escaparHtml(b.nombre)}" del menú? No se puede deshacer.`, 'confirmar-eliminar', 'Sí, eliminar')
          : '<button type="button" class="boton menu-boton-borrar" data-accion="pedir-eliminar">Eliminar producto</button>'}
      </section>`}`;
}

function filaReceta(item, indice) {
  const insumo = buscarInsumo(item.insumoId);
  const nombre = insumo ? insumo.nombre : `${item.insumoId} (no existe)`;
  return `
    <li class="menu-receta-fila">
      <span class="menu-receta-nombre">${escaparHtml(nombre)}</span>
      <label class="menu-receta-cantidad">
        <input type="text" inputmode="decimal" data-receta="${indice}" value="${numeroATexto(item.cantidad)}"
          aria-label="Cantidad de ${escaparHtml(nombre)}">
        <span class="texto-suave">${escaparHtml(insumo?.unidad ?? '')}</span>
      </label>
      <button type="button" class="menu-quitar" data-accion="quitar-insumo" data-indice="${indice}"
        aria-label="Quitar ${escaparHtml(nombre)}">✕</button>
      <span class="menu-receta-costo texto-suave" data-costo-item="${indice}">${textoCostoItem(item)}</span>
    </li>`;
}

function textoCostoItem(item) {
  const insumo = buscarInsumo(item.insumoId);
  if (!insumo || !Number.isFinite(item.cantidad)) return '';
  return formatoPesos(costoDelProducto({ insumos: [item] }, menu.insumos));
}

function selectorInsumo() {
  const usados = new Set(borrador.insumos.map((item) => item.insumoId));
  const disponibles = menu.insumos
    .filter((insumo) => !usados.has(insumo.id))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (disponibles.length === 0) return '<p class="texto-suave">Ya están todos los insumos en la receta.</p>';
  return `
    <div class="menu-agregar">
      <label class="menu-campo">Agregar insumo
        <select data-nuevo-insumo>
          ${disponibles.map((insumo) => `<option value="${escaparHtml(insumo.id)}">${escaparHtml(insumo.nombre)} (${escaparHtml(insumo.unidad)})</option>`).join('')}
        </select>
      </label>
      <button type="button" class="boton boton-secundario" data-accion="agregar-insumo">Agregar</button>
    </div>`;
}

// Costo, precio y cuánto queda del borrador. Solo cuenta las filas con cantidad válida.
function textoTotales() {
  const receta = borrador.insumos.filter((item) => Number.isFinite(item.cantidad));
  const costo = costoDelProducto({ insumos: receta }, menu.insumos);
  if (!Number.isFinite(borrador.precioBase)) return `Costo de insumos: <strong>${formatoPesos(costo)}</strong>`;
  const queda = borrador.precioBase - costo;
  return `Costo <strong>${formatoPesos(costo)}</strong> · Precio <strong>${formatoPesos(borrador.precioBase)}</strong>
    · Queda <strong class="${queda < 0 ? 'menu-negativo' : ''}">${formatoPesos(queda)}</strong>`;
}

// Actualiza solo los costos, sin volver a dibujar el formulario (así no se pierde el cursor).
function actualizarCostos() {
  borrador.insumos.forEach((item, indice) => {
    const celda = raiz.querySelector(`[data-costo-item="${indice}"]`);
    if (celda) celda.textContent = textoCostoItem(item);
  });
  raiz.querySelector('[data-totales]').innerHTML = textoTotales();
}

// Producto listo para guardar (sin los datos que solo usa el formulario).
function productoDelBorrador() {
  const { esNuevo, minutosTocados, ...producto } = borrador;
  return {
    ...producto,
    nombre: producto.nombre.trim(),
    categoria: producto.categoria.trim(),
    insumos: producto.insumos.map((item) => ({ ...item })),
  };
}

async function guardarProducto() {
  const producto = productoDelBorrador();
  errores = revisarProducto(producto, menu.insumos);
  if (errores.length > 0) {
    dibujar();
    raiz.querySelector('.menu-con-errores')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (borrador.esNuevo) {
    producto.id = idDesdeNombre(producto.nombre, menu.productos.map((p) => p.id));
    menu.productos.push(producto);
  } else {
    menu.productos = menu.productos.map((p) => (p.id === producto.id ? producto : p));
  }
  await guardarMenu(menu);
  mensaje = `✓ Guardado: ${producto.nombre}`;
  irA('lista');
}

async function eliminarProducto() {
  menu.productos = menu.productos.filter((p) => p.id !== borrador.id);
  await guardarMenu(menu);
  mensaje = `✓ Eliminado: ${borrador.nombre}`;
  irA('lista');
}

// ---------- Vista: importar carta ----------

const TAMANO_MAXIMO_CARTA = 1000000;   // 1 MB: una carta de verdad pesa mucho menos

async function leerArchivo(archivo) {
  if (archivo.size > TAMANO_MAXIMO_CARTA) {
    cartaRevisada = { errores: ['El archivo es muy grande para ser una carta (máximo 1 MB).'], archivo: archivo.name };
    irA('importar');
    return;
  }
  let carta;
  try {
    carta = JSON.parse(await archivo.text());
  } catch {
    cartaRevisada = { errores: ['El archivo no es un JSON válido.'], archivo: archivo.name };
    irA('importar');
    return;
  }
  cartaRevisada = { ...revisarCarta(carta), archivo: archivo.name };
  irA('importar');
}

function vistaImportar() {
  const { errores: problemas, resumen, archivo } = cartaRevisada;
  if (problemas.length > 0) {
    return `
      <section class="tarjeta menu-con-errores">
        <h2>No se puede importar</h2>
        <p class="texto-suave">Archivo: ${escaparHtml(archivo)}. Corrige estos problemas y vuelve a intentarlo.
          El menú actual no cambió.</p>
        ${listaErrores(problemas)}
      </section>
      <div class="menu-botones menu-acciones">
        <button type="button" class="boton" data-accion="elegir-archivo">Elegir otro archivo</button>
        <button type="button" class="boton boton-secundario" data-accion="volver">Volver al menú</button>
      </div>
      <input type="file" accept=".json,application/json" hidden data-archivo>`;
  }
  return `
    <section class="tarjeta">
      <h2>${escaparHtml(resumen.nombre)}</h2>
      <p class="texto-suave">Archivo: ${escaparHtml(archivo)}</p>
      <p><strong>${resumen.productos}</strong> productos y <strong>${resumen.insumos}</strong> insumos.</p>
      <ul class="menu-lista-simple">
        ${resumen.categorias.map((c) => `<li>${escaparHtml(c.categoria)}: ${c.cantidad}</li>`).join('')}
      </ul>
    </section>
    <section class="tarjeta">
      <p><strong>Esto reemplaza el menú completo.</strong> Se borran los ${menu.productos.length} productos
        y ${menu.insumos.length} insumos actuales.</p>
      <div class="menu-botones">
        <button type="button" class="boton menu-peligro" data-accion="confirmar-importar">Reemplazar menú</button>
        <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
      </div>
    </section>`;
}

async function aplicarCarta() {
  menu = cartaRevisada.menu;
  await guardarMenu(menu);
  mensaje = `✓ Carta importada: ${cartaRevisada.resumen.nombre} (${menu.productos.length} productos)`;
  cartaRevisada = null;
  irA('lista');
}

// ---------- Eventos ----------

async function alHacerClic(evento) {
  const boton = evento.target.closest('[data-accion]');
  if (!boton) return;
  const accion = boton.dataset.accion;

  if (accion === 'nuevo') abrirEditor(null);
  else if (accion === 'editar') abrirEditor(menu.productos.find((p) => p.id === boton.dataset.id));
  else if (accion === 'volver') { mensaje = ''; irA('lista'); }
  else if (accion === 'guardar') await guardarProducto();
  else if (accion === 'agregar-insumo') agregarInsumo();
  else if (accion === 'quitar-insumo') {
    borrador.insumos.splice(Number(boton.dataset.indice), 1);
    dibujar();
  }
  else if (accion === 'pedir-eliminar' || accion === 'pedir-ejemplo') {
    confirmar = accion === 'pedir-eliminar' ? 'eliminar' : 'ejemplo';
    dibujar();
    raiz.querySelector('.menu-confirmar button')?.focus();
  }
  else if (accion === 'cancelar-confirmacion') { confirmar = null; dibujar(); }
  else if (accion === 'confirmar-eliminar') await eliminarProducto();
  else if (accion === 'confirmar-ejemplo') {
    menu = menuDeEjemplo();
    await guardarMenu(menu);
    mensaje = '✓ Se volvió al menú de ejemplo';
    irA('lista');
  }
  else if (accion === 'elegir-archivo') raiz.querySelector('[data-archivo]').click();
  else if (accion === 'confirmar-importar') await aplicarCarta();
}

function agregarInsumo() {
  const insumoId = raiz.querySelector('[data-nuevo-insumo]')?.value;
  if (!insumoId) return;
  borrador.insumos.push({ insumoId, cantidad: NaN });
  dibujar();
  // Deja el cursor en la cantidad del insumo recién agregado.
  raiz.querySelector(`[data-receta="${borrador.insumos.length - 1}"]`)?.focus();
}

function alEscribir(evento) {
  const campo = evento.target;
  if (vista !== 'editar') return;

  if (campo.dataset.receta !== undefined) {
    borrador.insumos[Number(campo.dataset.receta)].cantidad = textoANumero(campo.value);
    actualizarCostos();
    return;
  }
  const nombreCampo = campo.dataset.campo;
  if (nombreCampo === 'nombre' || nombreCampo === 'categoria') {
    borrador[nombreCampo] = campo.value;
    if (nombreCampo === 'categoria' && !borrador.minutosTocados) {
      // Producto nuevo: los minutos siguen la categoría hasta que el dueño los cambie.
      borrador.minutosPreparacion = minutosSugeridos(campo.value.trim());
      raiz.querySelector('[data-campo="minutosPreparacion"]').value = borrador.minutosPreparacion;
    }
  } else if (nombreCampo === 'precioBase' || nombreCampo === 'minutosPreparacion') {
    campo.value = limpiarEntero(campo.value);   // solo números enteros
    borrador[nombreCampo] = campo.value === '' ? NaN : Number(campo.value);
    if (nombreCampo === 'minutosPreparacion') borrador.minutosTocados = true;
    actualizarCostos();
  }
}

function alCambiar(evento) {
  const campo = evento.target;
  if (campo.dataset.campo === 'popularidad') borrador.popularidad = campo.value;
  if (campo.matches('[data-archivo]') && campo.files.length > 0) {
    leerArchivo(campo.files[0]);
    campo.value = '';   // para poder elegir el mismo archivo otra vez
  }
}

// ---------- Estilos (solo del Menú, para no tocar css/estilos.css, que es compartido) ----------
// Se usa minmax(0, 1fr) y min-width: 0 para que nada se salga en celulares de 320 px.

const ESTILOS = `
  .menu {
    --menu-rojo: #b42318;
    --menu-rojo-fondo: #fff5f5;
    --menu-rojo-borde: #f1aeb5;
    --menu-verde: #1e5631;
    --menu-verde-fondo: #e6f4ea;
  }
  .menu .menu-cuenta { font-size: 0.85rem; font-weight: 400; }
  .menu-mensaje {
    margin: 0 0 var(--espacio); padding: 10px 14px; border-radius: var(--radio);
    background: var(--menu-verde-fondo); color: var(--menu-verde); font-weight: 600;
  }
  .menu-botones { display: flex; flex-wrap: wrap; gap: 8px; }
  .menu-botones .boton { flex: 1 1 140px; min-width: 0; }
  .menu-acciones { margin-bottom: var(--espacio); }
  .menu-negativo { color: var(--menu-rojo); font-weight: 700; }

  /* Lista de productos */
  .tarjeta .menu-lista, .tarjeta .menu-receta { list-style: none; margin: 0; padding: 0; }
  .menu-lista li + li { border-top: 1px solid var(--color-borde); }
  .menu-producto {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px;
    width: 100%; padding: 10px 2px; border: none; background: none;
    font: inherit; color: inherit; text-align: left; cursor: pointer;
  }
  .menu-producto:active { background: var(--color-principal-suave); }
  .menu-producto:focus-visible { outline: 3px solid var(--color-principal-oscuro); outline-offset: 2px; }
  .menu-producto-nombre { font-weight: 600; overflow-wrap: anywhere; }
  .menu-producto-precio { font-weight: 700; }
  .menu-producto-detalle { grid-column: 1 / -1; font-size: 0.85rem; color: var(--color-texto-suave); }

  /* Formulario */
  .menu-campo { display: block; margin-bottom: 12px; font-size: 0.9rem; font-weight: 600; }
  .menu-campo input, .menu-campo select, .menu-receta-cantidad input {
    display: block; width: 100%; min-width: 0; min-height: 44px; margin-top: 4px; padding: 8px 10px;
    border: 1px solid var(--color-borde); border-radius: 8px; background: #fff;
    font: inherit; font-weight: 400; color: inherit;
  }
  .menu-dos-campos { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .menu-dos-campos .menu-campo { display: flex; flex-direction: column; justify-content: flex-end; }

  /* Receta: nombre | cantidad | ✕, y el costo debajo del nombre */
  .menu-receta-fila {
    display: grid; grid-template-columns: minmax(0, 1fr) 104px 40px; gap: 0 8px; align-items: center;
    padding: 8px 0; border-bottom: 1px solid var(--color-borde);
  }
  .menu-receta-nombre { overflow-wrap: anywhere; font-weight: 600; font-size: 0.95rem; }
  .menu-receta-costo { grid-column: 1; font-size: 0.8rem; }
  .menu-receta-cantidad { grid-row: span 2; display: flex; align-items: center; gap: 4px; }
  .menu-receta-cantidad input { margin: 0; text-align: right; }
  .menu-receta-cantidad span { flex: none; max-width: 40px; font-size: 0.8rem; overflow-wrap: anywhere; }
  .menu-quitar {
    grid-row: span 2; width: 40px; height: 40px; border: none; border-radius: 8px;
    background: var(--menu-rojo-fondo); color: var(--menu-rojo); font: inherit; font-weight: 700; cursor: pointer;
  }
  .menu-agregar {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: end; margin-top: 12px;
  }
  .menu-agregar .menu-campo { margin: 0; }
  .menu-agregar .boton { padding: 0 14px; min-height: 44px; }
  .tarjeta .menu-totales {
    margin: 12px 0 0; padding: 10px 12px; border-radius: 8px; background: var(--color-principal-suave);
  }

  /* Errores y confirmaciones */
  .menu-con-errores { border-color: var(--menu-rojo-borde); background: var(--menu-rojo-fondo); }
  .menu-con-errores h2 { color: var(--menu-rojo); }
  .tarjeta .menu-errores { margin: 0; padding-left: 1.25rem; overflow-wrap: anywhere; }
  .menu-confirmar {
    padding: 12px; border: 2px solid var(--menu-rojo-borde); border-radius: var(--radio); background: var(--menu-rojo-fondo);
  }
  .menu-confirmar p { font-weight: 600; overflow-wrap: anywhere; }
  .boton.menu-peligro { background: var(--menu-rojo); }
  .boton.menu-boton-borrar { width: 100%; background: var(--menu-rojo-fondo); color: var(--menu-rojo); }
  .tarjeta .menu-lista-simple { margin: 0; padding-left: 1.25rem; }
`;
