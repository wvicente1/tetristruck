// Aviso que se muestra cuando no se pudieron leer los datos (ej.: sin internet y sin copia).
// Responsable: Persona 1 (Simon). Lo usan Menú, Inventario y Contabilidad.
// No se muestra el ejemplo en su lugar: se podría guardar encima de los datos reales.

import { mensajeDeError } from '../logica/cuenta.js';
import { escaparHtml } from './calendario-ayudantes.js';

export function tarjetaSinDatos(error) {
  console.error('No se pudieron leer los datos:', error);
  return `
    <section class="tarjeta error-pantalla" role="alert">
      <h2>No se pudieron leer tus datos</h2>
      <p>${escaparHtml(mensajeDeError(error))} No se borró nada. Después vuelve a abrir esta pestaña.</p>
    </section>`;
}
