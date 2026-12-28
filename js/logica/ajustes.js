// Cálculos y revisiones de Ajustes: negocio, tipos de evento y contraseña del modo dueño.
// Responsable: Persona 1 (Simon).
//
// No dibuja ni guarda nada: recibe datos y devuelve un resultado (se prueba con "node --test").
// El negocio tiene la misma forma que datos-simulados/negocio.js:
//   { nombre, comuna, tiposEvento: [{ nombre, ventasMin, ventasMax, productos, rangos }] }
// más un campo opcional: horario = { inicio: '12:00', fin: '20:00' }.

import { duracionEnHoras, MAXIMO_HORAS } from './eventos.js';

// ---------- Datos del negocio ----------

// Revisa nombre, comuna y horario. Devuelve la lista de problemas (vacía si está todo bien).
export function revisarDatosNegocio({ nombre, comuna, horario }) {
  const problemas = [];
  if (!nombre?.trim()) problemas.push('Escribe el nombre del negocio.');
  if (!comuna?.trim()) problemas.push('Escribe la comuna.');
  if (horario) problemas.push(...revisarHorario(horario));
  return problemas;
}

// Puede terminar después de la medianoche (22:00 a 02:00), igual que un evento del Calendario.
function revisarHorario({ inicio, fin }) {
  if (!inicio || !fin) return ['Completa las dos horas del horario, o deja las dos en blanco.'];
  if (inicio === fin) return ['La hora de término debe ser distinta de la de inicio.'];
  const horas = duracionEnHoras({ horaInicio: inicio, horaFin: fin });
  if (horas > MAXIMO_HORAS) return [`El horario dura más de ${MAXIMO_HORAS} horas: revísalo.`];
  return [];
}

// ---------- Tipos de evento ----------

// Para comparar nombres: "  Feria " y "feria" cuentan como el mismo.
function nombreParaComparar(nombre) {
  return String(nombre ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

const esEnteroDesdeCero = (numero) => Number.isInteger(numero) && numero >= 0;

// Revisa un tipo de evento. "otrosTipos" son los demás tipos del negocio (sin este).
// "nombreDe" convierte el id de un producto en su nombre, para que el mensaje se entienda.
export function revisarTipo(tipo, otrosTipos, nombreDe = (id) => id) {
  const problemas = [];
  const nombre = nombreParaComparar(tipo.nombre);
  if (!nombre) problemas.push('Escribe el nombre del tipo de evento.');
  else if (otrosTipos.some((otro) => nombreParaComparar(otro.nombre) === nombre)) {
    problemas.push(`Ya existe un tipo de evento llamado "${tipo.nombre.trim()}".`);
  }

  if (!esEnteroDesdeCero(tipo.ventasMin)) problemas.push('Escribe las ventas mínimas, en pesos.');
  if (!esEnteroDesdeCero(tipo.ventasMax) || tipo.ventasMax === 0) {
    problemas.push('Escribe las ventas máximas, en pesos (más de $0).');
  }
  if (tipo.ventasMin > tipo.ventasMax) problemas.push('Las ventas mínimas no pueden ser mayores que las máximas.');

  for (const [productoId, { min, max }] of Object.entries(tipo.rangos ?? {})) {
    if (!esEnteroDesdeCero(min) || !esEnteroDesdeCero(max)) {
      problemas.push(`${nombreDe(productoId)}: completa el mínimo y el máximo, o deja los dos en blanco.`);
    } else if (min > max) {
      problemas.push(`${nombreDe(productoId)}: el mínimo no puede ser mayor que el máximo.`);
    }
  }
  return problemas;
}

// Junta los eventos del Calendario con los del historial simulado en una sola lista.
// En el historial cada elemento es { evento, ventas, cierre, … }: el tipo está dentro de "evento".
export function juntarEventos(eventosCalendario, historial) {
  return [...eventosCalendario, ...historial.map(({ evento }) => evento)];
}

// Los eventos que cuentan para saber si un tipo está en uso.
// Con sesión iniciada, solo los del Calendario: el historial simulado no es del negocio del dueño.
// Sin sesión (ej.: la feria) también cuenta el simulado, que es el que se ve en Reportes.
export function eventosQueCuentan(eventosCalendario, historialSimulado, conSesion) {
  return juntarEventos(eventosCalendario, conSesion ? [] : historialSimulado);
}

// Cuántos eventos usan un tipo. Los eventos guardan el tipo por su nombre exacto.
export function eventosDelTipo(nombreTipo, eventos) {
  return eventos.filter((evento) => evento.tipo === nombreTipo).length;
}

// ¿Por qué no se puede eliminar este tipo? Devuelve el motivo, o null si se puede.
export function motivoParaNoEliminar(nombreTipo, tiposEvento, eventos) {
  const cuantos = eventosDelTipo(nombreTipo, eventos);
  if (cuantos > 0) {
    return `No se puede eliminar "${nombreTipo}": lo usa${cuantos === 1 ? '' : 'n'} ${cuantos} evento${cuantos === 1 ? '' : 's'}.`;
  }
  if (tiposEvento.length <= 1) return 'No se puede eliminar: tiene que quedar al menos un tipo de evento.';
  return null;
}

// ¿Cuántos eventos quedarían con el nombre antiguo si se cambia el nombre del tipo?
export function eventosQueSeSeparan(nombreAntiguo, nombreNuevo, eventos) {
  if (!nombreAntiguo || nombreAntiguo === nombreNuevo.trim()) return 0;
  return eventosDelTipo(nombreAntiguo, eventos);
}

// ---------- Contraseña del modo dueño ----------
// Se guarda un "hash" (un resultado del que no se puede volver a la contraseña) y su "sal"
// (datos al azar, para que dos contraseñas iguales den hashes distintos). Nunca la contraseña.
// OJO: no es seguridad de verdad. Quien abra las herramientas del navegador puede borrarla.
// La protección real llega con Firebase Authentication.

export const MINIMO_CONTRASENA = 4;
const REPETICIONES = 600000;   // hace lento probar muchas contraseñas; si cambia, las ya creadas no sirven
const BYTES_SAL = 16;

// crypto.subtle solo existe en https o en localhost. En http://192.168.x.x no está.
export function sePuedeUsarContrasena() {
  return Boolean(globalThis.crypto?.subtle);
}

// Revisa una contraseña nueva, escrita dos veces.
export function revisarContrasenaNueva(texto, repetida) {
  if (texto.length < MINIMO_CONTRASENA) return [`La contraseña debe tener al menos ${MINIMO_CONTRASENA} caracteres.`];
  if (texto !== repetida) return ['Las dos contraseñas no son iguales.'];
  return [];
}

// "mi clave" → { sal, hash }, los dos como texto. Es asíncrona (se usa con await).
export async function crearContrasena(texto) {
  if (texto.length < MINIMO_CONTRASENA) throw new Error('Contraseña demasiado corta');
  const sal = aHexadecimal(crypto.getRandomValues(new Uint8Array(BYTES_SAL)));
  return { sal, hash: await calcularHash(texto, sal) };
}

// ¿Es la contraseña correcta? "guardada" es lo que devolvió crearContrasena.
export async function revisarContrasena(texto, guardada) {
  if (!guardada?.sal || !guardada?.hash) return false;
  return (await calcularHash(texto, guardada.sal)) === guardada.hash;
}

async function calcularHash(texto, sal) {
  // normalize: "ñ" o "á" dan lo mismo aunque cada teclado las escriba de otra forma.
  const bytes = new TextEncoder().encode(texto.normalize('NFC'));
  const clave = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
  const resultado = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: REPETICIONES }, clave, 256);
  return aHexadecimal(new Uint8Array(resultado));
}

function aHexadecimal(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
