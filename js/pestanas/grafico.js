// Gráfico de barras: cada barra es lo vendido y la parte oscura, lo ganado.
// Responsable: Vicente (Persona 2). Lo usan Inicio y Contabilidad. Sus estilos están en css/estilos.css.

import { escaparHtml } from './calendario-ayudantes.js';

// 542200 → "542 mil", 1087200 → "1,1 M"
function montoCorto(monto) {
  if (monto < 1000000) return `${Math.round(monto / 1000)} mil`;
  return `${(monto / 1000000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`;
}

// leyenda: ['Vendido', 'Ganado'] · barras: [{ nombre: "11 dic", detalle, vendido, ganado }]
export function dibujarBarras(leyenda, barras) {
  const tope = Math.max(...barras.map(({ vendido }) => vendido), 1);
  return `
    <p class="leyenda">${leyenda.map((texto) => `<span>${texto}</span>`).join('')}</p>
    <ol class="grafico">${barras.map(({ nombre, detalle, vendido, ganado }) => `
      <li title="${escaparHtml(detalle)}"><b>${montoCorto(vendido)}</b>
        <i style="--alto: ${Math.max(0.02, vendido / tope)}; --ganado: ${vendido > 0 ? Math.min(100, Math.max(0, ganado / vendido) * 100) : 0}%"></i><span>${escaparHtml(nombre)}</span></li>`).join('')}</ol>`;
}
