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
import { dibujoProducto } from './caja-dibujos.js';
import { icono } from '../iconos.js';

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
  // &nbsp; es un espacio que no se corta: en un celular chico baja "(69 %)" completo, no solo el "%)".
  const porcentaje = producto.precioBase > 0 ? ` (${Math.round((queda / producto.precioBase) * 100)}&nbsp;%)` : '';
  return { queda, texto: `${formatoPesos(queda)}${porcentaje}` };
}

function cajaMensaje() {
  return mensaje ? `<p class="mensaje" role="status">${escaparHtml(mensaje)}</p>` : '';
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

// Cuadro rojo con lo que hay que corregir.
function cajaErrores(titulo, lista) {
  const visibles = lista.slice(0, MAXIMO_ERRORES_A_MOSTRAR);
  const resto = lista.length - visibles.length;
  return `
    <div class="mensaje mal menu-errores" role="alert"><strong>${titulo}</strong>
      <ul>${visibles.map((error) => `<li>${escaparHtml(error)}</li>`).join('')}
        ${resto > 0 ? `<li>… y ${resto} problema${resto === 1 ? '' : 's'} más.</li>` : ''}</ul>
    </div>`;
}

// ---------- Vista: lista ----------

function vistaLista() {
  const grupos = agruparPorCategoria(menu.productos);
  return `
    ${cajaMensaje()}
    <div class="columnas">
      ${grupos.map(tarjetaCategoria).join('')}
      <section class="tarjeta">
        <h2>Tu carta</h2>
        <button type="button" class="fila" data-accion="nuevo">${icono('mas')}<span class="fila-texto">Producto de otra categoría</span></button>
        <button type="button" class="fila" data-accion="elegir-archivo">${icono('carta')}<span class="fila-texto">Importar una carta</span></button>
        ${confirmar === 'ejemplo'
          ? cajaConfirmar('¿Volver al menú de ejemplo? Se borran los productos e insumos actuales.', 'confirmar-ejemplo', 'Sí, volver al ejemplo')
          : `<button type="button" class="fila" data-accion="pedir-ejemplo">${icono('deshacer')}<span class="fila-texto">Volver al menú de ejemplo</span></button>`}
        <input type="file" accept=".json,application/json" hidden data-archivo>
      </section>
    </div>`;
}

function tarjetaCategoria({ categoria, productos }) {
  return `
    <section class="tarjeta">
      <div class="cabecera"><h2>${escaparHtml(categoria)}</h2>
        <button type="button" class="boton-texto" data-accion="nuevo" data-categoria="${escaparHtml(categoria)}">Agregar</button></div>
      <ul class="lista">${productos.map(filaProducto).join('')}</ul>
    </section>`;
}

function filaProducto(producto) {
  const { queda, texto } = textoMargen(producto);
  return `
    <li>
      <button type="button" class="fila menu-producto" data-accion="editar" data-id="${escaparHtml(producto.id)}">
        <span class="menu-dibujo" aria-hidden="true">${dibujoProducto(producto) ?? icono('menu')}</span>
        <span class="fila-texto"><strong>${escaparHtml(producto.nombre)}</strong>
          <small class="${queda < 0 ? 'menu-negativo' : ''}">Ganancia: ${texto}</small></span>
        <span class="fila-monto">${formatoPesos(producto.precioBase)}</span>
      </button>
    </li>`;
}

// ---------- Vista: editar un producto ----------

// "categoria": la de la tarjeta donde se tocó "Agregar".
function abrirEditor(producto, categoria = '') {
  borrador = producto
    ? { ...structuredClone(producto), esNuevo: false, minutosTocados: true }
    : {
      id: null, nombre: '', categoria, precioBase: NaN, popularidad: 'normal',
      minutosPreparacion: minutosSugeridos(categoria), insumos: [], esNuevo: true, minutosTocados: false,
    };
  errores = [];
  mensaje = '';
  irA('editar');
}

function vistaEditar() {
  const b = borrador;
  const categorias = categoriasDelMenu(menu.productos);
  return `
    <div class="menu-partes">
      <section class="tarjeta">
        <h2>${b.esNuevo ? 'Nuevo producto' : 'Editar producto'}</h2>
        <label class="campo">Nombre
          <input type="text" data-campo="nombre" value="${escaparHtml(b.nombre)}" maxlength="60" autocomplete="off">
        </label>
        <label class="campo">Categoría
          <input type="text" data-campo="categoria" value="${escaparHtml(b.categoria)}" list="menu-categorias" maxlength="40" autocomplete="off">
        </label>
        <datalist id="menu-categorias">
          ${categorias.map((c) => `<option value="${escaparHtml(c)}"></option>`).join('')}
        </datalist>
        <div class="dos-campos">
          <label class="campo">Precio base ($)
            <input type="text" inputmode="numeric" data-campo="precioBase" value="${Number.isFinite(b.precioBase) ? b.precioBase : ''}">
          </label>
          <label class="campo">Minutos en cocina
            <input type="text" inputmode="numeric" data-campo="minutosPreparacion" value="${numeroATexto(b.minutosPreparacion)}">
          </label>
        </div>
        <label class="campo">¿Cuánto se vende?
          <select data-campo="popularidad">
            ${POPULARIDADES.map((p) => `<option value="${p}" ${p === b.popularidad ? 'selected' : ''}>${NOMBRE_POPULARIDAD[p]}</option>`).join('')}
          </select>
        </label>
      </section>

      <section class="tarjeta">
        <h2>Receta para 1 unidad</h2>
        ${b.insumos.length === 0 ? '<p class="texto-suave">Agrega el primer insumo.</p>' : ''}
        <ul class="lista">${b.insumos.map(filaReceta).join('')}</ul>
        ${selectorInsumo()}
        <p class="menu-totales" data-totales>${textoTotales()}</p>
      </section>
    </div>

    ${errores.length > 0 ? cajaErrores('Falta corregir', errores) : ''}
    ${b.esNuevo ? '' : confirmar === 'eliminar'
      ? cajaConfirmar(`¿Eliminar "${escaparHtml(b.nombre)}" del menú? No se puede deshacer.`, 'confirmar-eliminar', 'Sí, eliminar')
      : `<button type="button" class="boton-texto mal" data-accion="pedir-eliminar">${icono('borrar')}Eliminar producto</button>`}
    <div class="acciones-fijas">
      <button type="button" class="boton" data-accion="guardar">Guardar</button>
      <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
    </div>`;
}

function filaReceta(item, indice) {
  const insumo = buscarInsumo(item.insumoId);
  const nombre = insumo ? insumo.nombre : `${item.insumoId} (no existe)`;
  return `
    <li class="fila">
      <span class="fila-texto"><strong>${escaparHtml(nombre)}</strong>
        <small data-costo-item="${indice}">${textoCostoItem(item)}</small></span>
      <label class="menu-receta-cantidad">
        <input type="text" inputmode="decimal" data-receta="${indice}" value="${numeroATexto(item.cantidad)}"
          aria-label="Cantidad de ${escaparHtml(nombre)}">
        <span class="texto-suave">${escaparHtml(insumo?.unidad ?? '')}</span>
      </label>
      <button type="button" class="boton-redondo menu-quitar" data-accion="quitar-insumo" data-indice="${indice}"
        aria-label="Quitar ${escaparHtml(nombre)}">${icono('cerrar')}</button>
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
      <label class="campo">Agregar insumo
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
  const dato = (nombre, monto, clase = '') => `<span>${nombre}<strong class="${clase}">${formatoPesos(monto)}</strong></span>`;
  if (!Number.isFinite(borrador.precioBase)) return dato('Costo', costo);
  const queda = borrador.precioBase - costo;
  return dato('Costo', costo) + dato('Precio', borrador.precioBase) + dato('Ganancia', queda, queda < 0 ? 'mal' : 'bien');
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
    raiz.querySelector('.menu-errores')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (borrador.esNuevo) {
    producto.id = idDesdeNombre(producto.nombre, menu.productos.map((p) => p.id));
    menu.productos.push(producto);
  } else {
    menu.productos = menu.productos.map((p) => (p.id === producto.id ? producto : p));
  }
  await guardarMenu(menu);
  mensaje = `Guardado: ${producto.nombre}`;
  irA('lista');
}

async function eliminarProducto() {
  menu.productos = menu.productos.filter((p) => p.id !== borrador.id);
  await guardarMenu(menu);
  mensaje = `Eliminado: ${borrador.nombre}`;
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
      <section class="tarjeta menu-angosto">
        <h2>No se puede importar</h2>
        <p class="texto-suave">${escaparHtml(archivo)} tiene problemas. Tu menú no cambió.</p>
        ${cajaErrores('Falta corregir', problemas)}
        <div class="botones">
          <button type="button" class="boton" data-accion="elegir-archivo">Elegir otro archivo</button>
          <button type="button" class="boton boton-secundario" data-accion="volver">Volver al menú</button>
        </div>
        <input type="file" accept=".json,application/json" hidden data-archivo>
      </section>`;
  }
  return `
    <section class="tarjeta menu-angosto">
      <h2>${escaparHtml(resumen.nombre)}</h2>
      <p class="texto-suave">${resumen.productos} productos y ${resumen.insumos} insumos</p>
      <ul class="lista">${resumen.categorias.map((c) => `
        <li class="fila"><span class="fila-texto">${escaparHtml(c.categoria)}</span><span class="fila-monto">${c.cantidad}</span></li>`).join('')}</ul>
      <div class="confirmar">
        <p>Reemplaza el menú completo: se borran los ${menu.productos.length} productos y ${menu.insumos.length} insumos actuales.</p>
        <div class="botones">
          <button type="button" class="boton peligro" data-accion="confirmar-importar">Reemplazar menú</button>
          <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
        </div>
      </div>
    </section>`;
}

async function aplicarCarta() {
  menu = cartaRevisada.menu;
  await guardarMenu(menu);
  mensaje = `Carta importada: ${cartaRevisada.resumen.nombre} (${menu.productos.length} productos)`;
  cartaRevisada = null;
  irA('lista');
}

// ---------- Eventos ----------

async function alHacerClic(evento) {
  const boton = evento.target.closest('[data-accion]');
  if (!boton) return;
  const accion = boton.dataset.accion;

  if (accion === 'nuevo') abrirEditor(null, boton.dataset.categoria);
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
    raiz.querySelector('.confirmar button')?.focus();
  }
  else if (accion === 'cancelar-confirmacion') { confirmar = null; dibujar(); }
  else if (accion === 'confirmar-eliminar') await eliminarProducto();
  else if (accion === 'confirmar-ejemplo') {
    menu = menuDeEjemplo();
    await guardarMenu(menu);
    mensaje = 'Se volvió al menú de ejemplo';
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

// Estilos solo del Menú. Lo que se repite en otros apartados está en css/estilos.css.
const ESTILOS = `
  .menu-dibujo { flex: none; display: grid; place-items: center; width: 40px; height: 40px; }
  .menu-dibujo svg { width: 40px; height: 40px; }
  .fila-texto .menu-negativo { color: var(--color-mal); font-weight: 600; }
  .menu-errores ul { margin: 4px 0 0; padding-left: 1.25rem; font-weight: 500; }
  .menu-angosto { max-width: 640px; margin-inline: auto; }
  .menu-angosto .confirmar, .menu-angosto .botones { margin-top: 12px; }

  /* Receta: nombre, cantidad y quitar */
  .menu-receta-cantidad { flex: none; display: flex; align-items: center; gap: 6px; }
  .menu-receta-cantidad input {
    width: 76px; min-height: 44px; padding: 0 10px; border: 1px solid var(--color-borde); border-radius: 10px;
    background: var(--color-tarjeta); color: inherit; font: inherit; font-size: 1rem; text-align: right;
  }
  .menu-receta-cantidad span { min-width: 34px; font-size: 0.85rem; }
  .menu-quitar { flex: none; margin-left: -8px; }
  .menu-agregar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: end; margin: 12px 0; }
  .menu-agregar .campo { margin: 0; }
  .menu-agregar .boton { padding: 0 16px; min-height: 46px; }
  .tarjeta .menu-totales { display: flex; gap: 8px; margin: 0; padding-top: 12px; border-top: 1px solid var(--color-borde); }
  .menu-totales span { flex: 1; color: var(--color-texto-suave); font-size: 0.85rem; }
  .menu-totales strong { display: block; color: var(--color-texto); font-size: 1.1rem; }
  .menu-totales .bien { color: var(--color-bien); }
  .menu-totales .mal { color: var(--color-mal); }
  @media (min-width: 1000px) { .menu-partes { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 0 var(--espacio); align-items: start; } }
`;
