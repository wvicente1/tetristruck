// Pasar números de un campo de texto a número y al revés, con punto de miles y coma decimal.
// Responsable: Persona 1 (Simon). Lo usan Menú, Inventario y Contabilidad.

import { leerCantidad } from './caja-numeros.js';

// "2.500" → 2500, "2,5" → 2.5, "1.250,5" → 1250.5. Vacío, con letras o negativo → NaN.
// leerCantidad (de Matias) devuelve 0 si está vacío; aquí se necesita NaN para avisar que falta.
export function textoANumero(texto) {
  const limpio = String(texto ?? '').trim();
  return limpio === '' ? NaN : leerCantidad(limpio);
}

// 2.5 → "2,5" y 2500 → "2500" (para mostrar en un campo de texto, con hasta 3 decimales).
// Va sin punto de miles. Al guardar otra vez, textoANumero lee el mismo número.
export function numeroATexto(numero) {
  return Number.isFinite(numero) ? String(Math.round(numero * 1000) / 1000).replace('.', ',') : '';
}
