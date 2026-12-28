// Avisos cuando una pantalla no pudo leer o guardar sus datos.
// Responsable: Vicente (Persona 2). Lo usan app.js y el Calendario.
//
// Con la cuenta del dueño (Firebase, Simon) leer puede fallar: por ejemplo, sin internet y sin haber
// abierto antes la app en ese celular. Esos errores traen un "code" y se explican con mensajeDeError.
// Un error sin "code" es una falla del programa.

import { mensajeDeError } from '../logica/cuenta.js';
import { escaparHtml } from './calendario-ayudantes.js';

function esDeLosDatos(error) {
  return typeof error?.code === 'string';
}

// Tarjeta con lo que pasó y un botón para volver a abrir la pantalla (lo atiende app.js).
export function tarjetaDeError(error) {
  const [titulo, texto] = esDeLosDatos(error)
    ? ['No se pudieron leer tus datos', `${mensajeDeError(error)} No se borró nada.`]
    : ['Esta pantalla tuvo un problema', 'Vuelve a intentarlo. Si se repite, revisa la consola del navegador (F12).'];
  return `
    <section class="tarjeta error-pantalla" role="alert">
      <h2>${titulo}</h2>
      <p>${escaparHtml(texto)}</p>
      <button type="button" class="boton" data-reintentar>Reintentar</button>
    </section>`;
}

// Por qué no se pudo guardar, en palabras.
export function textoNoSeGuardo(error) {
  if (esDeLosDatos(error)) return `No se guardó. ${mensajeDeError(error)}`;
  return 'No se pudo guardar en este navegador. Revisa que tenga espacio y que no esté en modo incógnito.';
}
