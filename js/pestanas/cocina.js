// Pestaña Cocina (modo operación).
// Responsable: Persona 3 (Matias).
//
// Una sola cola de pedidos en orden de llegada (FIFO), sin importar si llegaron por la
// ventanilla o por WhatsApp. Cada pedido muestra número, nombre, canal, hora de retiro,
// estado de pago y lo que hay que preparar. Al terminarlo se toca "Listo".
//
// Los pedidos son las mismas ventas que registra Caja (evento-en-curso.js).
// Un pedido está listo cuando tiene "listo" con la hora en que se terminó.

import { dibujoProducto } from './caja-dibujos.js';
import { sonar, vibrar, ESTILOS_EFECTOS } from './caja-efectos.js';
import { ventas, productos, cajaEvento, escaparHtml } from './evento-en-curso.js';

const MINUTOS_ATRASADO = 10;   // desde aquí el pedido se pone naranjo
const MINUTOS_MUY_ATRASADO = 15;  // y desde aquí, rojo
const LISTOS_A_MOSTRAR = 5;

let raiz = null;
let reloj = null;  // redibuja cada 30 s para que los minutos de espera se actualicen

// ---------- Cálculos ----------

function buscarProducto(productoId) {
  return productos.find((producto) => producto.id === productoId);
}

// Pedidos por preparar, en orden de llegada (las ventas ya se guardan en ese orden).
function pedidosEnCola() {
  return ventas
    .map((venta, indice) => ({ venta, indice }))
    .filter(({ venta }) => !venta.anulada && !venta.listo);
}

// Los últimos pedidos terminados, el más reciente primero (por si se marcó uno por error).
function pedidosListos() {
  return ventas
    .map((venta, indice) => ({ venta, indice }))
    .filter(({ venta }) => !venta.anulada && venta.listo)
    .sort((a, b) => b.venta.listo.localeCompare(a.venta.listo))
    .slice(0, LISTOS_A_MOSTRAR);
}

function minutosDesde(horaIso) {
  return Math.floor((Date.now() - new Date(horaIso).getTime()) / 60000);
}

function horaCorta(horaIso) {
  return new Date(horaIso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
}

// ---------- Acciones ----------

function marcarListo(indice) {
  ventas[indice].listo = new Date().toISOString();
}

function volverALaCola(indice) {
  ventas[indice].listo = null;
}

// ---------- Pantalla ----------

function textoPago(venta) {
  if (!venta.pagado) return { clase: 'cocina-pago-falta', texto: '⏳ Por pagar' };
  if (venta.medioPago === 'transferencia' && !venta.verificada) return { clase: 'cocina-pago-revisar', texto: '🏦 Transferencia por verificar' };
  return { clase: 'cocina-pago-ok', texto: '✓ Pagado' };
}

function textoEspera(minutos) {
  if (minutos < 1) return 'recién';
  return `hace ${minutos} min`;
}

function claseAtraso(minutos) {
  if (minutos >= MINUTOS_MUY_ATRASADO) return 'cocina-muy-atrasado';
  if (minutos >= MINUTOS_ATRASADO) return 'cocina-atrasado';
  return '';
}

function dibujarItem({ productoId, cantidad }) {
  const producto = buscarProducto(productoId);
  return `
    <li class="cocina-item">
      <span class="cocina-item-dibujo" aria-hidden="true">${dibujoProducto(producto) ?? '🍽️'}</span>
      <strong class="cocina-item-cantidad">${cantidad} ×</strong>
      <span>${escaparHtml(producto.nombre)}</span>
    </li>`;
}

function dibujarPedido({ venta, indice }, posicion) {
  const minutos = minutosDesde(venta.hora);
  const pago = textoPago(venta);
  const esWhatsApp = venta.canal === 'whatsapp';
  const retiro = esWhatsApp
    ? `<span class="cocina-chip cocina-chip-retiro">🕒 ${venta.retiro ? `Retira ${venta.retiro}` : 'Lo antes posible'}</span>`
    : '';
  return `
    <article class="cocina-pedido ${posicion === 0 ? 'cocina-siguiente' : ''} ${claseAtraso(minutos)}">
      ${posicion === 0 ? '<span class="cocina-cinta">Siguiente</span>' : ''}
      <header class="cocina-pedido-cabeza">
        <strong class="cocina-numero">#${venta.numero}</strong>
        <span class="cocina-nombre">${escaparHtml(venta.nombre)}</span>
        <span class="cocina-espera" title="Pedido a las ${horaCorta(venta.hora)}">${textoEspera(minutos)}</span>
      </header>
      <p class="cocina-chips">
        <span class="cocina-chip">${esWhatsApp ? '💬 WhatsApp' : '🪟 Ventanilla'}</span>
        ${retiro}
        <span class="cocina-chip ${pago.clase}">${pago.texto}</span>
      </p>
      <ul class="cocina-items">${venta.items.map(dibujarItem).join('')}</ul>
      <button class="boton cocina-listo" data-accion="listo" data-id="${indice}">✓ Listo</button>
    </article>`;
}

function dibujarListos() {
  const listos = pedidosListos();
  if (listos.length === 0) return '';
  const filas = listos.map(({ venta, indice }) => `
    <li>
      <span><strong>#${venta.numero}</strong> ${escaparHtml(venta.nombre)} <small class="texto-suave">· listo ${horaCorta(venta.listo)}</small></span>
      <button class="cocina-deshacer" data-accion="volver" data-id="${indice}">↩ Volver a la cola</button>
    </li>`).join('');
  return `
    <section class="tarjeta cocina-listos">
      <h2>✅ Listos recién</h2>
      <ul>${filas}</ul>
    </section>`;
}

function dibujar() {
  if (!cajaEvento.iniciado || cajaEvento.cerrado) {
    raiz.innerHTML = `
      <section class="tarjeta">
        <h2>🍳 Cocina</h2>
        <p class="texto-suave">No hay un evento en curso. Cuando la Caja inicie el evento, aquí aparecerán los pedidos.</p>
      </section>`;
    return;
  }
  const cola = pedidosEnCola();
  const pedidos = cola.length === 0
    ? `<div class="cocina-vacia"><span aria-hidden="true">🧑‍🍳</span><p>Sin pedidos por preparar.</p><small class="texto-suave">Los pedidos nuevos de Caja aparecen aquí solos.</small></div>`
    : `<div class="cocina-cola">${cola.map(dibujarPedido).join('')}</div>`;
  raiz.innerHTML = `
    <div class="cocina-titulo">
      <h2>🍳 Por preparar</h2>
      <span class="cocina-contador">${cola.length}</span>
    </div>
    ${pedidos}
    ${dibujarListos()}`;
}

function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-accion]');
  if (!boton) return;
  const indice = Number(boton.dataset.id);
  if (boton.dataset.accion === 'listo') {
    marcarListo(indice);
    sonar('listo');
    vibrar(20);
  }
  if (boton.dataset.accion === 'volver') volverALaCola(indice);
  dibujar();
}

// Mientras se está en Cocina, la pantalla se redibuja cada 30 s (minutos de espera y pedidos nuevos).
function prenderReloj() {
  clearInterval(reloj);
  reloj = setInterval(() => {
    if (location.hash !== '#cocina') {
      clearInterval(reloj);
      return;
    }
    dibujar();
  }, 30000);
}

export function mostrar(contenedor) {
  contenedor.innerHTML = `<style>${ESTILOS}${ESTILOS_EFECTOS}</style>`;
  raiz = document.createElement('div');
  raiz.addEventListener('click', alHacerClic);
  contenedor.appendChild(raiz);
  dibujar();
  prenderReloj();
}

// Estilos solo de Cocina (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  .cocina-titulo { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
  .cocina-titulo h2 { margin: 0; }
  .cocina-contador {
    min-width: 34px; padding: 2px 10px; border-radius: 999px; text-align: center;
    background: var(--color-principal); color: #fff; font-weight: 800; font-size: 1.1rem;
  }

  /* Una columna en celular; varias en tablet o pantalla grande */
  .cocina-cola { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); }

  .cocina-pedido {
    position: relative; display: grid; gap: 8px; padding: 14px; border-radius: var(--radio);
    background: #fff; border: 2px solid var(--color-borde); border-left: 8px solid #2f9e44;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.06);
  }
  .cocina-siguiente {
    border-top-color: var(--color-principal); border-right-color: var(--color-principal); border-bottom-color: var(--color-principal);
    box-shadow: 0 4px 16px rgb(232 89 12 / 0.25);
  }
  /* Franja izquierda: verde a tiempo, naranja atrasado, rojo muy atrasado */
  .cocina-atrasado { border-left-color: #f08c00; }
  .cocina-muy-atrasado { border-left-color: #e03131; }
  .cocina-cinta {
    position: absolute; top: -10px; right: 12px; padding: 2px 10px; border-radius: 999px;
    background: var(--color-principal); color: #fff; font-size: 0.75rem; font-weight: 800; text-transform: uppercase;
  }

  .cocina-pedido-cabeza { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .cocina-numero { font-size: 1.6rem; line-height: 1; }
  .cocina-nombre { flex: 1; min-width: 0; font-size: 1.15rem; font-weight: 700; overflow-wrap: anywhere; }
  .cocina-espera { color: var(--color-texto-suave); font-size: 0.9rem; }
  .cocina-atrasado .cocina-espera { color: #c25e00; font-weight: 700; }
  .cocina-muy-atrasado .cocina-espera { color: #c92a2a; font-weight: 800; }

  .cocina-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
  .cocina-chip { padding: 3px 9px; border-radius: 999px; background: #f1f3f5; font-size: 0.85rem; font-weight: 600; }
  .cocina-chip-retiro { background: #e7f5ff; color: #1864ab; }
  .cocina-pago-ok { background: #ebfbee; color: #2b8a3e; }
  .cocina-pago-falta { background: #fff4e6; color: #c25e00; }
  .cocina-pago-revisar { background: #fff9db; color: #8a6d00; }

  .cocina-items { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
  .cocina-item { display: flex; align-items: center; gap: 8px; font-size: 1.1rem; }
  .cocina-item-dibujo { display: inline-grid; place-items: center; width: 38px; height: 38px; font-size: 1.5rem; }
  .cocina-item-dibujo svg { width: 38px; height: 38px; }
  .cocina-item-cantidad { min-width: 2.2rem; color: var(--color-principal); font-size: 1.25rem; }

  .cocina-listo { width: 100%; min-height: 52px; font-size: 1.15rem; background: #2f9e44; }
  .cocina-listo:active { background: #237a35; }

  .cocina-vacia { display: grid; justify-items: center; gap: 4px; padding: 28px 12px; text-align: center; }
  .cocina-vacia span { font-size: 3rem; }
  .cocina-vacia p { margin: 0; font-size: 1.1rem; font-weight: 700; }

  .cocina-listos { margin-top: var(--espacio); }
  .cocina-listos h2 { margin-top: 0; font-size: 1.05rem; }
  .cocina-listos ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .cocina-listos li { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .cocina-deshacer {
    min-height: 40px; padding: 0 12px; border: 1px solid var(--color-borde); border-radius: var(--radio);
    background: #fff; font: inherit; font-size: 0.9rem; cursor: pointer;
  }
`;
