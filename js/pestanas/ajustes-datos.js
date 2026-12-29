// Leer y guardar lo de Ajustes: el negocio, la contraseña del modo dueño y el modo actual.
// Responsable: Persona 1 (Simon).
//
// - El negocio: con sesión iniciada, en la cuenta del dueño (Firestore); sin sesión, en el navegador
//   (localStorage). Lo decide crearAlmacen, en js/firebase.js.
// - La contraseña y el modo: siempre en el navegador, porque son de cada dispositivo.
// También junta los datos de este navegador para subirlos a la cuenta la primera vez.

import { negocio as negocioDeEjemplo } from '../../datos-simulados/negocio.js';
import { RUTAS, resumenDeSubida } from '../logica/cuenta.js';
import { crearAlmacen, leerClave } from '../firebase.js';
import { almacenBodega } from '../logica/stock.js';
import { almacenMenu } from './menu-datos.js';
import { almacenContabilidad } from './contabilidad-datos.js';
import { revisarEventosPorSubir, subirEventosDelNavegador } from '../eventos-datos.js';

const CLAVE_MODO = 'tetristruck-modo';
export const CLAVE_CONTRASENA = 'tetristruck-contrasena';   // se muestra en la ayuda de Ajustes

// ---------- Negocio ----------

const almacenNegocio = crearAlmacen({
  ruta: RUTAS.negocio,
  clave: 'tetristruck-negocio',
  validar: (guardado) => (Array.isArray(guardado?.tiposEvento) ? guardado : null),
  porDefecto: () => structuredClone(negocioDeEjemplo),
});

// ¿El dueño ya configuró su negocio? Si no, Ajustes muestra el asistente.
export async function existeNegocio() {
  return almacenNegocio.existe();
}

// El negocio guardado, o una copia del de ejemplo (misma forma que datos-simulados/negocio.js).
export async function leerNegocio() {
  return almacenNegocio.leer();
}

// "base" (opcional) es el negocio como estaba al empezar a editarlo: así se guarda solo lo que cambió.
export async function guardarNegocio(negocio, base) {
  await almacenNegocio.guardar(negocio, base);
}

// ---------- Subir los datos de este navegador a la cuenta ----------

const ALMACENES = { negocio: almacenNegocio, menu: almacenMenu, bodega: almacenBodega, contabilidad: almacenContabilidad };

// { porSubir: [{ parte, nombre, detalle }], yaEstan: [nombres] }. Necesita una sesión iniciada.
// "conEventos": si los eventos ya se guardan en la cuenta (ver eventosEnCuenta en ajustes.js).
export async function revisarSubida(conEventos = false) {
  const partes = Object.keys(ALMACENES);
  const enCuenta = await Promise.all(partes.map((parte) => ALMACENES[parte].existe()));
  const juntar = (valor) => Object.fromEntries(partes.map((parte, i) => [parte, valor(parte, i)]));
  const resumen = resumenDeSubida(juntar((parte) => ALMACENES[parte].delNavegador()), juntar((_, i) => enCuenta[i]));
  if (!conEventos) return resumen;
  const { faltan, enCuenta: cuantos } = await revisarEventosPorSubir();
  if (faltan.length > 0) resumen.porSubir.push({ parte: 'eventos', nombre: 'Eventos', detalle: `${faltan.length} por subir` });
  else if (cuantos > 0) resumen.yaEstan.push('Eventos');
  return resumen;
}

// Sube solo lo que la cuenta no tiene. La copia del navegador no se borra.
export async function subirDatosDelNavegador(partes) {
  for (const parte of partes) {
    if (parte === 'eventos') await subirEventosDelNavegador();
    else await ALMACENES[parte].subirDelNavegador();
  }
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
