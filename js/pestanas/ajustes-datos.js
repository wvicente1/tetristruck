// Leer y guardar lo de Ajustes: el negocio, la contraseña del modo dueño y el modo actual.
// Responsable: Persona 1 (Simon).
//
// Mientras no haya Firebase, se guarda en el navegador (localStorage). Cuando llegue Firebase,
// solo se cambia este archivo. Cada dato tiene su propia clave: aquí no se toca el menú, la bodega,
// los eventos ni la contabilidad.

import { negocio as negocioDeEjemplo } from '../../datos-simulados/negocio.js';

const CLAVE_NEGOCIO = 'tetristruck-negocio';
const CLAVE_MODO = 'tetristruck-modo';
export const CLAVE_CONTRASENA = 'tetristruck-contrasena';   // se muestra en la ayuda de Ajustes

// Lo guardado con esa clave, o null si no hay nada o el dato está dañado.
function leerClave(clave) {
  try {
    return JSON.parse(localStorage.getItem(clave));
  } catch {
    return null;
  }
}

// ---------- Negocio ----------

function leerNegocioGuardado() {
  const guardado = leerClave(CLAVE_NEGOCIO);
  return Array.isArray(guardado?.tiposEvento) ? guardado : null;
}

// ¿El dueño ya configuró su negocio? Si no, Ajustes muestra el asistente.
export async function existeNegocio() {
  return leerNegocioGuardado() !== null;
}

// El negocio guardado, o una copia del de ejemplo (misma forma que datos-simulados/negocio.js).
export async function leerNegocio() {
  return leerNegocioGuardado() ?? structuredClone(negocioDeEjemplo);
}

export async function guardarNegocio(negocio) {
  localStorage.setItem(CLAVE_NEGOCIO, JSON.stringify(negocio));
}

// ---------- Contraseña ({ sal, hash }, ver js/logica/ajustes.js) ----------

export async function leerContrasena() {
  const guardada = leerClave(CLAVE_CONTRASENA);
  return guardada?.sal && guardada?.hash ? guardada : null;
}

export async function guardarContrasena({ sal, hash }) {
  localStorage.setItem(CLAVE_CONTRASENA, JSON.stringify({ sal, hash }));
}

// ---------- Modo: "dueno" u "operacion" ----------
// No son asíncronas, para que app.js (Vicente) sepa el modo antes de dibujar la barra.
// Se guarda el texto tal cual, sin comillas de JSON.

export function leerModo() {
  return localStorage.getItem(CLAVE_MODO) === 'operacion' ? 'operacion' : 'dueno';
}

export function guardarModo(modo) {
  localStorage.setItem(CLAVE_MODO, modo === 'operacion' ? 'operacion' : 'dueno');
}
