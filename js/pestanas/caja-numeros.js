// Leer números como se escriben en Chile: punto para los miles y coma para los decimales.
// Responsable: Persona 3 (Matias). Lo usan Caja y Cierre.
//
// Los campos type="number" leen "30.000" como 30. Por eso esos campos son de texto (con teclado
// numérico) y el número se saca con estas funciones.

import { leerNumero } from './calendario-ayudantes.js';

// Pesos, siempre enteros: "30.000", "$30.000" o "30000" → 30000. Vacío → 0.
export function leerPesos(texto) {
  return leerNumero(texto) || 0;
}

// Cantidad de un insumo, puede llevar decimales: "31.500" → 31500, "1,5" → 1.5, "1.234,5" → 1234.5.
// Un punto que no separa miles se toma como decimal: "1.5" → 1.5 y "0.250" → 0.25.
// Vacío → 0. Si no es una cantidad ("abc", "-5"), NaN.
export function leerCantidad(texto) {
  const limpio = String(texto ?? '').trim();
  if (limpio === '') return 0;
  const conMiles = /^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(limpio);
  const normal = (conMiles ? limpio.replace(/\./g, '') : limpio).replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(normal) ? Number(normal) : NaN;
}

// Lo contrario, para dejar una cantidad escrita en un campo: 31500 → "31.500", 1.5 → "1,5".
export function escribirCantidad(cantidad) {
  const [entero, decimales] = String(Math.round(cantidad * 100) / 100).split('.');
  const conPuntos = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimales ? `${conPuntos},${decimales}` : conPuntos;
}
