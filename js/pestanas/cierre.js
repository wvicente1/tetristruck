// Pantalla Cierre de evento (no tiene botón en la barra; se llega con "#cierre").
// Responsable: Persona 3 (Matias).
//
// 1. Ventas por medio de pago.
// 2. Conteo de lo que sobró de los insumos clave y su destino (se bota o vuelve a bodega).
// 3. Cuadratura de caja (efectivo).
// 4. Al cerrar: merma por insumo (mermas.js), ganancia y lo que vuelve a bodega.

import {
  ventas, cajaEvento, evento, productos, stock, stockInicial, agregarStock, MEDIOS_PAGO, formatoPesos,
  empezarNuevoEvento,
} from './evento-en-curso.js';
import {
  consumoPorVentas, calcularMermas, mermaOperacional, costoDeLoVendido, gananciaDelEvento,
} from '../logica/mermas.js';

const DESTINOS = { bota: 'Se bota', proximo: 'Vuelve a bodega' };

let raiz = null;

// ---------- Cálculos (sin pantalla) ----------

// Suma las ventas por medio de pago y calcula el efectivo que debería haber en la caja.
// Efectivo esperado = sencillo inicial + ventas en efectivo.
export function resumenPagos(listaVentas, sencilloInicial) {
  const totales = { efectivo: 0, tarjeta: 0, transferencia: 0 };
  const cantidad = { efectivo: 0, tarjeta: 0, transferencia: 0 };
  let transferenciasPendientes = 0;
  let anuladas = 0;
  let totalAnulado = 0;
  const validas = [];
  for (const venta of listaVentas) {
    if (venta.anulada) {           // transferencia que no llegó: no cuenta
      anuladas += 1;
      totalAnulado += venta.total;
      continue;
    }
    validas.push(venta);
  }
  for (const venta of validas) {
    totales[venta.medioPago] += venta.total;
    cantidad[venta.medioPago] += 1;
    if (venta.medioPago === 'transferencia' && !venta.verificada) transferenciasPendientes += venta.total;
  }
  return {
    totales,
    cantidad,
    totalVendido: totales.efectivo + totales.tarjeta + totales.transferencia,
    numeroVentas: validas.length,
    anuladas,
    totalAnulado,
    efectivoEsperado: sencilloInicial + totales.efectivo,
    transferenciasPendientes,
  };
}

// Diferencia entre lo contado y lo esperado: positiva = sobra plata, negativa = falta.
export function diferenciaCaja(efectivoContado, efectivoEsperado) {
  return efectivoContado - efectivoEsperado;
}

function textoDiferencia(diferencia) {
  if (diferencia === 0) return { clase: 'cierre-ok', texto: 'La caja cuadra ✓' };
  if (diferencia > 0) return { clase: 'cierre-aviso', texto: `Sobran ${formatoPesos(diferencia)}` };
  return { clase: 'cierre-error', texto: `Faltan ${formatoPesos(-diferencia)}` };
}

// Insumos que se cuentan al cierre: los clave que se cargaron al camión.
function insumosClave() {
  return Object.keys(stock).filter((insumoId) => stock[insumoId].clave && stockInicial[insumoId] > 0);
}

// 1500 g → "1.500 g"
function formatoCantidad(cantidad, unidad) {
  const redondeado = Math.round(cantidad * 10) / 10;
  return `${redondeado.toLocaleString('es-CL')} ${unidad}`;
}

// ---------- Acciones ----------

// Lee lo que el cajero escribió en el conteo: { insumoId: { sobrante, destino } }
function leerConteo() {
  const conteo = {};
  for (const insumoId of insumosClave()) {
    const campo = raiz.querySelector(`[data-conteo="${insumoId}"]`);
    const destino = raiz.querySelector(`[data-destino="${insumoId}"]`).value;
    conteo[insumoId] = { sobrante: Math.max(0, Number(campo.value) || 0), destino };
  }
  return conteo;
}

// Mientras se cuenta, muestra al lado la merma operacional de ese insumo.
function actualizarMerma(insumoId) {
  const consumo = consumoPorVentas(ventas, productos);
  const sobrante = Math.max(0, Number(raiz.querySelector(`[data-conteo="${insumoId}"]`).value) || 0);
  const merma = mermaOperacional(stockInicial[insumoId], consumo[insumoId] ?? 0, sobrante);
  const aviso = raiz.querySelector(`[data-merma="${insumoId}"]`);
  aviso.textContent = textoMerma(merma, stock[insumoId].unidad);
  aviso.className = merma > 0 ? 'cierre-merma cierre-merma-si' : 'cierre-merma';
}

function textoMerma(merma, unidad) {
  if (merma === 0) return 'Sin merma';
  if (merma > 0) return `Merma: ${formatoCantidad(merma, unidad)}`;
  return `Sobró ${formatoCantidad(-merma, unidad)} más de lo esperado`;
}

function efectivoContado() {
  const campo = raiz.querySelector('#cierre-contado');
  return campo && campo.value !== '' ? Math.round(Number(campo.value)) : null;
}

// Mientras se escribe lo contado, solo se actualiza el aviso (para no perder el cursor).
function actualizarDiferencia() {
  const resumen = resumenPagos(ventas, cajaEvento.sencilloInicial);
  const contado = efectivoContado();
  const aviso = raiz.querySelector('#cierre-diferencia');
  if (contado === null) {
    aviso.className = 'cierre-diferencia';
    aviso.textContent = 'Cuenta los billetes y monedas de la caja.';
    return;
  }
  const { clase, texto } = textoDiferencia(diferenciaCaja(contado, resumen.efectivoEsperado));
  aviso.className = `cierre-diferencia ${clase}`;
  aviso.textContent = texto;
}

function cerrarEvento() {
  const contado = efectivoContado();
  if (contado === null) {
    alert('Primero escribe cuánto efectivo contaste en la caja.');
    return;
  }
  const resumen = resumenPagos(ventas, cajaEvento.sencilloInicial);
  if (resumen.transferenciasPendientes > 0
    && !confirm(`Hay ${formatoPesos(resumen.transferenciasPendientes)} en transferencias sin verificar. ¿Cerrar igual?`)) {
    return;
  }
  // Mermas y ganancia
  const conteo = leerConteo();
  const consumo = consumoPorVentas(ventas, productos);
  const mermas = calcularMermas(stock, stockInicial, consumo, conteo);
  const costoVendido = costoDeLoVendido(consumo, stock);
  const { costoMermas, ganancia } = gananciaDelEvento(resumen.totalVendido, costoVendido, mermas);

  // Lo que sirve para el próximo evento vuelve a bodega (función de Simon).
  const vuelveABodega = [];
  for (const [insumoId, { sobrante, destino }] of Object.entries(conteo)) {
    if (destino === 'proximo' && sobrante > 0) {
      agregarStock(insumoId, sobrante);
      vuelveABodega.push({ insumoId, cantidad: sobrante });
    }
  }

  cajaEvento.cerrado = true;
  cajaEvento.cierre = {
    eventoId: evento.id,
    hora: new Date().toISOString(),
    sencilloInicial: cajaEvento.sencilloInicial,
    efectivoEsperado: resumen.efectivoEsperado,
    efectivoContado: contado,
    diferencia: diferenciaCaja(contado, resumen.efectivoEsperado),
    totales: resumen.totales,
    totalVendido: resumen.totalVendido,
    transferenciasPendientes: resumen.transferenciasPendientes,
    mermas,
    costoVendido,
    costoMermas,
    ganancia,
    vuelveABodega,
  };
  console.log('Cierre guardado (en memoria):', cajaEvento.cierre);
  dibujar();
}

// ---------- Pantalla ----------

function filaMedio(medio, resumen) {
  const extra = medio === 'transferencia' && resumen.transferenciasPendientes > 0
    ? `<small class="cierre-pendiente">${formatoPesos(resumen.transferenciasPendientes)} sin verificar · <a href="#caja">verificar en Caja</a></small>`
    : '';
  return `
    <li class="cierre-fila">
      <span>${MEDIOS_PAGO[medio]} <small class="texto-suave">(${resumen.cantidad[medio]} ${resumen.cantidad[medio] === 1 ? 'venta' : 'ventas'})</small>${extra}</span>
      <strong>${formatoPesos(resumen.totales[medio])}</strong>
    </li>`;
}

function dibujarResumen(resumen) {
  return `
    <section class="tarjeta cierre-tarjeta">
      <h2>📊 Ventas del evento</h2>
      <p class="cierre-grande">${formatoPesos(resumen.totalVendido)} <small class="texto-suave">en ${resumen.numeroVentas} ${resumen.numeroVentas === 1 ? 'venta' : 'ventas'}</small></p>
      <ul class="cierre-lista">${Object.keys(MEDIOS_PAGO).map((medio) => filaMedio(medio, resumen)).join('')}</ul>
      ${resumen.anuladas > 0
        ? `<p class="cierre-pendiente">❌ ${resumen.anuladas} ${resumen.anuladas === 1 ? 'venta anulada' : 'ventas anuladas'}
            (${formatoPesos(resumen.totalAnulado)}) por transferencias que no llegaron. No se suman.</p>`
        : ''}
      <p class="texto-suave">Compara el total de tarjeta con el cierre de tu terminal (Redcompra, SumUp, etc.).</p>
    </section>`;
}

// Una fila por insumo clave: lo que debería quedar (ya escrito), lo contado y su destino.
function filaConteo(insumoId) {
  const insumo = stock[insumoId];
  const teorico = insumo.cantidad;  // stock inicial menos lo vendido según las recetas
  const opciones = Object.entries(DESTINOS)
    .map(([valor, texto]) => `<option value="${valor}" ${insumo.destino === valor ? 'selected' : ''}>${texto}</option>`)
    .join('');
  const dura = insumo.duraDias ? ` · dura ${insumo.duraDias} días` : '';
  return `
    <li class="cierre-conteo">
      <div class="cierre-conteo-nombre">
        <strong>${insumo.nombre}</strong>
        <small class="texto-suave">Debería quedar ${formatoCantidad(teorico, insumo.unidad)}${dura}</small>
      </div>
      <label class="cierre-conteo-campo">
        <input type="number" inputmode="decimal" min="0" value="${teorico}" data-conteo="${insumoId}"
          aria-label="Sobrante contado de ${insumo.nombre}">
        <span>${insumo.unidad}</span>
      </label>
      <select data-destino="${insumoId}" aria-label="Qué se hace con el sobrante de ${insumo.nombre}">${opciones}</select>
      <small class="cierre-merma" data-merma="${insumoId}">Sin merma</small>
    </li>`;
}

function dibujarConteo() {
  return `
    <section class="tarjeta cierre-tarjeta">
      <h2>📦 ¿Cuánto sobró?</h2>
      <p class="texto-suave">Solo los insumos clave (perecibles o caros). Ya viene escrito lo que debería quedar según
        lo vendido: cambia solo lo que sea distinto.</p>
      <ul class="cierre-lista">${insumosClave().map(filaConteo).join('')}</ul>
    </section>`;
}

function dibujarCuadratura(resumen) {
  return `
    <section class="tarjeta cierre-tarjeta">
      <h2>💵 Cuadratura de caja (efectivo)</h2>
      <ul class="cierre-lista">
        <li class="cierre-fila"><span>Sencillo inicial</span><span>${formatoPesos(cajaEvento.sencilloInicial)}</span></li>
        <li class="cierre-fila"><span>+ Ventas en efectivo</span><span>${formatoPesos(resumen.totales.efectivo)}</span></li>
        <li class="cierre-fila cierre-total"><span>= Debería haber</span><strong>${formatoPesos(resumen.efectivoEsperado)}</strong></li>
      </ul>
      <label class="cierre-campo">Efectivo contado
        <input id="cierre-contado" type="number" inputmode="numeric" min="0" step="10" placeholder="Ej: ${resumen.efectivoEsperado}">
      </label>
      <p id="cierre-diferencia" class="cierre-diferencia">Cuenta los billetes y monedas de la caja.</p>
      <button class="boton cierre-rojo" data-accion="cerrar">■ Cerrar evento</button>
    </section>`;
}

function dibujarCierreHecho() {
  const c = cajaEvento.cierre;
  const { clase, texto } = textoDiferencia(c.diferencia);
  const conMerma = c.mermas.filter((m) => m.operacional !== 0 || m.botado > 0);
  const filasMerma = conMerma.length === 0
    ? '<li class="cierre-fila"><span>Sin mermas 🎉</span></li>'
    : conMerma.map((m) => `
      <li class="cierre-fila">
        <span>${m.nombre}
          <small class="texto-suave">${textoMerma(m.operacional, m.unidad)}${m.botado > 0 ? ` · se botan ${formatoCantidad(m.botado, m.unidad)}` : ''}</small>
        </span>
        <span>${formatoPesos(m.costoMerma)}</span>
      </li>`).join('');
  const filasBodega = c.vuelveABodega.length === 0
    ? '<li class="cierre-fila"><span>Nada</span></li>'
    : c.vuelveABodega.map(({ insumoId, cantidad }) => `
      <li class="cierre-fila"><span>${stock[insumoId].nombre}</span><span>${formatoCantidad(cantidad, stock[insumoId].unidad)}</span></li>`).join('');

  return `
    <section class="tarjeta cierre-tarjeta">
      <h2>✅ Evento cerrado</h2>
      <ul class="cierre-lista">
        <li class="cierre-fila"><span>Ventas</span><strong>${formatoPesos(c.totalVendido)}</strong></li>
        <li class="cierre-fila"><span>− Costo de lo vendido</span><span>${formatoPesos(c.costoVendido)}</span></li>
        <li class="cierre-fila"><span>− Merma</span><span>${formatoPesos(c.costoMermas)}</span></li>
        <li class="cierre-fila cierre-total"><span>= Ganancia del evento</span><strong>${formatoPesos(c.ganancia)}</strong></li>
      </ul>
      <p class="texto-suave">Antes de gastos fijos (permiso, gas, sueldos).</p>
    </section>
    <section class="tarjeta cierre-tarjeta">
      <h2>💵 Caja</h2>
      <ul class="cierre-lista">
        ${Object.keys(MEDIOS_PAGO).map((medio) => `
          <li class="cierre-fila"><span>${MEDIOS_PAGO[medio]}</span><span>${formatoPesos(c.totales[medio])}</span></li>`).join('')}
        <li class="cierre-fila"><span>Efectivo esperado</span><span>${formatoPesos(c.efectivoEsperado)}</span></li>
        <li class="cierre-fila"><span>Efectivo contado</span><span>${formatoPesos(c.efectivoContado)}</span></li>
      </ul>
      <p class="cierre-diferencia ${clase}">${texto}</p>
    </section>
    <section class="tarjeta cierre-tarjeta">
      <h2>🗑️ Merma por insumo</h2>
      <ul class="cierre-lista">${filasMerma}</ul>
    </section>
    <section class="tarjeta cierre-tarjeta">
      <h2>📦 Vuelve a bodega</h2>
      <ul class="cierre-lista">${filasBodega}</ul>
    </section>
    <button class="boton cierre-nuevo" data-accion="nuevo">Empezar nuevo evento</button>`;
}

function dibujar() {
  if (!cajaEvento.iniciado) {
    raiz.innerHTML = `
      <section class="tarjeta">
        <h2>No hay un evento en curso</h2>
        <p class="texto-suave">Inicia el evento desde Caja para poder cerrarlo después.</p>
        <a class="boton" href="#caja">Ir a Caja</a>
      </section>`;
    return;
  }
  if (cajaEvento.cerrado) {
    raiz.innerHTML = dibujarCierreHecho();
    return;
  }
  const resumen = resumenPagos(ventas, cajaEvento.sencilloInicial);
  raiz.innerHTML = dibujarResumen(resumen) + dibujarConteo() + dibujarCuadratura(resumen);
}

export function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.addEventListener('click', (clic) => {
    if (clic.target.closest('[data-accion="cerrar"]')) cerrarEvento();
    if (clic.target.closest('[data-accion="nuevo"]')) {
      empezarNuevoEvento();
      location.hash = '#caja';  // la Caja pide el sencillo del evento nuevo
    }
  });
  raiz.addEventListener('input', (escritura) => {
    if (escritura.target.id === 'cierre-contado') actualizarDiferencia();
    if (escritura.target.dataset.conteo) actualizarMerma(escritura.target.dataset.conteo);
  });
  contenedor.appendChild(raiz);
  dibujar();
}

// Estilos solo de Cierre (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  .cierre-tarjeta { border-top: 4px solid var(--color-principal); }
  .tarjeta .cierre-lista { list-style: none; padding: 0; margin: 8px 0 12px; }
  .cierre-fila {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
    padding: 8px 0; border-bottom: 1px solid var(--color-borde);
  }
  .cierre-fila > span:first-child { display: grid; }
  .cierre-total { border-bottom: none; font-size: 1.1rem; }
  .cierre-grande { font-size: 1.8rem; font-weight: 700; }
  .cierre-grande small { font-size: 0.9rem; font-weight: 400; }
  .cierre-pendiente { color: #9a3f0b; }
  .cierre-campo { display: grid; gap: 6px; margin: 12px 0; font-weight: 600; }
  .cierre-campo input {
    min-height: 48px; padding: 0 12px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    font: inherit; font-size: 1.2rem;
  }
  .cierre-diferencia {
    padding: 12px var(--espacio); border-radius: var(--radio);
    background: var(--color-fondo); font-weight: 600;
  }
  .cierre-conteo {
    display: grid; grid-template-columns: 1fr auto; gap: 6px 10px; align-items: center;
    padding: 10px 0; border-bottom: 1px solid var(--color-borde);
  }
  .cierre-conteo-nombre { grid-column: 1 / -1; display: grid; }
  .cierre-conteo-campo { display: flex; align-items: center; gap: 6px; }
  .cierre-conteo-campo input, .cierre-conteo select {
    min-height: 44px; padding: 0 10px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    font: inherit; background: #fff;
  }
  .cierre-conteo-campo input { width: 100%; min-width: 0; }
  .cierre-merma { grid-column: 1 / -1; color: var(--color-texto-suave); }
  .cierre-merma-si { color: #b71c1c; font-weight: 600; }
  .cierre-nuevo { width: 100%; margin-bottom: var(--espacio); }
  .cierre-rojo { width: 100%; background: #c62828; }
  .cierre-rojo:active { background: #8e1b1b; }
  .cierre-ok { background: #e8f5e9; color: #1b5e20; }
  .cierre-aviso { background: #fff8d6; color: #7a5a00; }
  .cierre-error { background: #ffebee; color: #b71c1c; }
`;
