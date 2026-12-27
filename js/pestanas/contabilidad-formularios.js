// Formularios de la contabilidad: gastos, compras de insumos y ventas de un día.
// Responsable: Persona 1 (Simon).
//
// Aquí solo se dibujan los formularios y se pasan sus textos a datos. Guardar, borrar y
// ajustar la bodega lo hace js/pestanas/contabilidad.js. Las revisiones están en
// js/logica/contabilidad.js.
//
// Cada formulario trabaja con un "borrador": los textos tal como se escriben (ej.: "5.000"),
// para no perder lo escrito si hay que mostrar errores.

import { CATEGORIAS_GASTO, nombreEvento, preciosDelEvento } from '../logica/contabilidad.js';
import { formatoPesos, escaparHtml, leerNumero, partesDeFecha } from './calendario-ayudantes.js';

// ---------- Ayudantes ----------

// 2.5 → "2,5" (para un campo de texto; sin punto de miles, porque "2.500" se leería como 2,5)
function numeroATexto(numero) {
  return Number.isFinite(numero) ? String(Math.round(numero * 1000) / 1000).replace('.', ',') : '';
}

// "2,5" → 2.5. Vacío o con letras → NaN.
function textoANumero(texto) {
  const limpio = String(texto ?? '').trim().replace(',', '.');
  return limpio === '' ? NaN : Number(limpio);
}

// "2026-12-05" → "sáb 5 dic"
export function fechaCorta(fecha) {
  const { dia, mes, semana } = partesDeFecha(fecha);
  return `${semana} ${dia} ${mes}`;
}

function cajaErrores(errores) {
  if (errores.length === 0) return '';
  return `
    <section class="tarjeta cont-con-errores">
      <h2>Falta corregir</h2>
      <ul class="cont-errores">${errores.map((e) => `<li>${escaparHtml(e)}</li>`).join('')}</ul>
    </section>`;
}

function cajaConfirmar(texto, accionSi, textoSi) {
  return `
    <div class="cont-confirmar" role="alertdialog" aria-label="Confirmar">
      <p>${texto}</p>
      <div class="cont-botones">
        <button type="button" class="boton cont-peligro" data-accion="${accionSi}">${textoSi}</button>
        <button type="button" class="boton boton-secundario" data-accion="cancelar-confirmacion">No, volver</button>
      </div>
    </div>`;
}

// Botones de abajo: Guardar / Cancelar y, si ya existía, Borrar (con confirmación en la pantalla).
function botonesFinales({ existe, confirmar, queEs }) {
  return `
    <div class="cont-botones cont-acciones">
      <button type="button" class="boton" data-accion="guardar-formulario">Guardar</button>
      <button type="button" class="boton boton-secundario" data-accion="cancelar-formulario">Cancelar</button>
    </div>
    ${existe ? `
      <section class="tarjeta">
        ${confirmar === 'borrar'
          ? cajaConfirmar(`¿Borrar ${queEs}? No se puede deshacer.`, 'confirmar-borrar', 'Sí, borrar')
          : `<button type="button" class="boton cont-boton-borrar" data-accion="pedir-borrar">Borrar ${queEs}</button>`}
      </section>` : ''}`;
}

// Copia en el borrador lo escrito en los campos [data-campo] y [data-unidades].
export function leerCampos(raiz, borrador) {
  for (const campo of raiz.querySelectorAll('[data-campo]')) borrador[campo.dataset.campo] = campo.value;
  for (const campo of raiz.querySelectorAll('[data-unidades]')) borrador.unidades[campo.dataset.unidades] = campo.value;
}

// ---------- Gasto ----------

export function nuevoGasto(eventoId, fecha) {
  return { id: null, monto: '', fecha, categoria: '', descripcion: '', pagadoPor: '', eventoId: eventoId ?? '' };
}

export function borradorDeGasto(gasto) {
  return { ...gasto, monto: String(gasto.monto), descripcion: gasto.descripcion ?? '', pagadoPor: gasto.pagadoPor ?? '', eventoId: gasto.eventoId ?? '' };
}

export function gastoDelBorrador(b) {
  return {
    id: b.id, monto: leerNumero(b.monto), fecha: b.fecha, categoria: b.categoria,
    descripcion: b.descripcion.trim(), pagadoPor: b.pagadoPor.trim(), eventoId: b.eventoId || null,
  };
}

// eventos: [{ item, abierto }] para elegir a qué evento pertenece.
export function formularioGasto({ borrador: b, eventos, errores, confirmar }) {
  return `
    <section class="tarjeta">
      <h2>${b.id ? 'Corregir gasto' : 'Anotar gasto'}</h2>
      <p class="texto-suave">Permiso, bencina, gas, sueldos… Las compras de insumos se anotan aparte.</p>
      <div class="cont-dos-campos">
        <label class="cont-campo">Monto ($)
          <input type="text" inputmode="numeric" data-campo="monto" value="${escaparHtml(b.monto)}" autocomplete="off">
        </label>
        <label class="cont-campo">Fecha
          <input type="date" data-campo="fecha" value="${escaparHtml(b.fecha)}">
        </label>
      </div>
      <label class="cont-campo">Categoría
        <select data-campo="categoria">
          <option value="" ${b.categoria ? '' : 'selected'}>Elige…</option>
          ${CATEGORIAS_GASTO.map((c) => `<option value="${c}" ${c === b.categoria ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
      </label>
      <label class="cont-campo">Evento
        <select data-campo="eventoId">
          <option value="" ${b.eventoId ? '' : 'selected'}>General (no es de un evento)</option>
          ${eventos.map(({ item, abierto }) => `
            <option value="${escaparHtml(item.id)}" ${item.id === b.eventoId ? 'selected' : ''}>
              ${escaparHtml(`${fechaCorta(item.evento.fecha)} · ${nombreEvento(item.evento)}${abierto ? '' : ' (cerrado)'}`)}
            </option>`).join('')}
        </select>
      </label>
      <label class="cont-campo">Descripción (opcional)
        <input type="text" data-campo="descripcion" value="${escaparHtml(b.descripcion)}" maxlength="80" autocomplete="off">
      </label>
      <label class="cont-campo">Quién pagó (opcional)
        <input type="text" data-campo="pagadoPor" value="${escaparHtml(b.pagadoPor)}" maxlength="40" autocomplete="off">
      </label>
    </section>
    ${cajaErrores(errores)}
    ${botonesFinales({ existe: Boolean(b.id), confirmar, queEs: 'este gasto' })}`;
}

// ---------- Compra de insumos ----------

export function nuevaCompra(fecha) {
  return { id: null, insumoId: '', cantidad: '', pagado: '', fecha };
}

export function borradorDeCompra(compra) {
  return { ...compra, cantidad: numeroATexto(compra.cantidad), pagado: String(compra.pagado) };
}

export function compraDelBorrador(b) {
  return { id: b.id, insumoId: b.insumoId, cantidad: textoANumero(b.cantidad), pagado: leerNumero(b.pagado), fecha: b.fecha };
}

// faltantes: textos de lo que la bodega no alcanza a devolver (no deja guardar ni borrar).
export function formularioCompra({ borrador: b, insumos, errores, confirmar, faltantes }) {
  const ordenados = [...insumos].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  const insumo = insumos.find((i) => i.id === b.insumoId);
  return `
    <section class="tarjeta">
      <h2>${b.id ? 'Corregir compra' : 'Anotar compra de insumos'}</h2>
      <p class="cont-ayuda">Si compraste para un evento, márcalo en su lista de compras del Calendario.
        Aquí anota solo lo que compraste por fuera.</p>
      <label class="cont-campo">Insumo
        <select data-campo="insumoId" data-redibujar>
          <option value="" ${b.insumoId ? '' : 'selected'}>Elige…</option>
          ${ordenados.map((i) => `<option value="${escaparHtml(i.id)}" ${i.id === b.insumoId ? 'selected' : ''}>${escaparHtml(i.nombre)} (${escaparHtml(i.unidad)})</option>`).join('')}
        </select>
      </label>
      <div class="cont-dos-campos">
        <label class="cont-campo"><span>Cantidad${insumo ? ` (${escaparHtml(insumo.unidad)})` : ''}</span>
          <input type="text" inputmode="decimal" data-campo="cantidad" value="${escaparHtml(b.cantidad)}" autocomplete="off">
        </label>
        <label class="cont-campo">Pagado ($)
          <input type="text" inputmode="numeric" data-campo="pagado" value="${escaparHtml(b.pagado)}" autocomplete="off">
        </label>
      </div>
      <label class="cont-campo">Fecha de pago
        <input type="date" data-campo="fecha" value="${escaparHtml(b.fecha)}">
      </label>
      <p class="texto-suave cont-nota">Al guardar, la cantidad entra a la bodega.${b.id ? ''
        : ' El costo del insumo pasa a ser el promedio entre lo que había en bodega y lo comprado.'}</p>
    </section>
    ${faltantes.length > 0 ? `
      <section class="tarjeta cont-con-errores">
        <h2>No alcanza la bodega</h2>
        <ul class="cont-errores">${faltantes.map((f) => `<li>${escaparHtml(f)}</li>`).join('')}</ul>
        <p class="texto-suave">Ya se usó o se cargó al camión. Si contaste más, corrige la bodega en Inventario.</p>
      </section>` : ''}
    ${cajaErrores(errores)}
    ${botonesFinales({ existe: Boolean(b.id), confirmar, queEs: 'esta compra' })}`;
}

// ---------- Ventas de un día ----------

// Productos que se muestran: los del evento y, si la venta ya tenía otros, también esos.
function productosDelFormulario(borrador, item) {
  const ids = (item.evento.productos ?? []).map((p) => p.productoId);
  for (const it of borrador.itemsAnteriores) if (!ids.includes(it.productoId)) ids.push(it.productoId);
  return ids;
}

export function nuevaVentaDelDia(item, fecha) {
  const unidades = Object.fromEntries((item.evento.productos ?? []).map((p) => [p.productoId, '']));
  return { id: null, eventoId: item.id, fecha, unidades, itemsAnteriores: [] };
}

export function borradorDeVenta(venta, item) {
  const borrador = nuevaVentaDelDia(item, venta.fecha);
  for (const it of venta.items) borrador.unidades[it.productoId] = String(it.unidades);
  return { ...borrador, id: venta.id, itemsAnteriores: venta.items };
}

// { productoId: unidades } con números (vacío = 0).
export function unidadesDelBorrador(borrador) {
  return Object.fromEntries(Object.entries(borrador.unidades).map(([id, texto]) => {
    const limpio = String(texto).trim();
    return [id, limpio === '' ? 0 : Number(limpio.replace(',', '.'))];
  }));
}

// Precio de cada producto en este formulario: el guardado en la venta, o el del evento.
function precioEnFormulario(borrador, item, productoId, productos) {
  const anterior = borrador.itemsAnteriores.find((it) => it.productoId === productoId);
  if (anterior) return anterior.precio;
  return preciosDelEvento(item.evento)[productoId] ?? productos.find((p) => p.id === productoId)?.precioBase ?? 0;
}

export function totalDelBorrador(borrador, item, productos) {
  return Object.entries(unidadesDelBorrador(borrador)).reduce((suma, [id, unidades]) => (
    Number.isFinite(unidades) && unidades > 0 ? suma + unidades * precioEnFormulario(borrador, item, id, productos) : suma
  ), 0);
}

export function formularioVentas({ borrador: b, item, productos, errores, confirmar }) {
  const ids = productosDelFormulario(b, item);
  return `
    <section class="tarjeta">
      <h2>${b.id ? 'Corregir ventas del día' : 'Anotar ventas de un día'}</h2>
      <p class="texto-suave">${escaparHtml(nombreEvento(item.evento))}. Se cobra con el precio del evento.
        Puedes anotar cualquier día desde el inicio del evento.</p>
      <label class="cont-campo">Fecha
        <input type="date" data-campo="fecha" value="${escaparHtml(b.fecha)}" min="${escaparHtml(item.evento.fecha)}">
      </label>
    </section>
    <section class="tarjeta">
      <h2>Unidades vendidas</h2>
      ${ids.length === 0 ? '<p class="texto-suave">Este evento no tiene productos. Agrégalos en el Calendario.</p>' : ''}
      <ul class="cont-lista">
        ${ids.map((id) => {
          const nombre = productos.find((p) => p.id === id)?.nombre ?? id;
          return `
            <li class="cont-fila-unidades">
              <span class="cont-nombre">${escaparHtml(nombre)}
                <span class="cont-detalle">${formatoPesos(precioEnFormulario(b, item, id, productos))} c/u</span></span>
              <input type="text" inputmode="numeric" data-unidades="${escaparHtml(id)}" value="${escaparHtml(b.unidades[id] ?? '')}"
                placeholder="0" aria-label="Unidades vendidas de ${escaparHtml(nombre)}" autocomplete="off">
            </li>`;
        }).join('')}
      </ul>
      <p class="cont-total">Total del día: <strong data-total-venta>${formatoPesos(totalDelBorrador(b, item, productos))}</strong></p>
      ${b.id ? '<p class="texto-suave cont-nota">Si cambias solo las unidades, se mantienen el precio y los costos con que se anotó.</p>' : ''}
    </section>
    ${cajaErrores(errores)}
    ${botonesFinales({ existe: Boolean(b.id), confirmar, queEs: 'las ventas de este día' })}`;
}
