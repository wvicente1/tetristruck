// Aviso de eventos que están en este dispositivo y no en la cuenta del dueño, con un botón para subirlos.
// Responsable: Vicente (Persona 2). Lo muestran Inicio y el Calendario.
//
// Con sesión iniciada los eventos se leen de la cuenta. Los que se crearon antes, sin sesión, siguen en el
// navegador: sin este aviso parecería que se borraron. No se suben solos, porque podrían ser de otro food
// truck (ej.: alguien entra a su cuenta en un celular prestado).

import { sesion, esperarConexion } from '../firebase.js';
import { mensajeDeError } from '../logica/cuenta.js';
import { revisarEventosPorSubir, subirEventosDelNavegador } from '../eventos-datos.js';
import { escaparHtml } from './calendario-ayudantes.js';

let postergado = null;   // la cuenta en que se tocó "Ahora no": no se insiste hasta volver a abrir la app

// Devuelve un elemento vacío, que se llena solo si hay algo que avisar. Así la pantalla no espera.
// "alSubir" se llama cuando ya están en la cuenta, para volver a dibujar la pantalla.
export function crearAvisoEventos(alSubir) {
  const aviso = document.createElement('div');
  buscar(aviso, alSubir);
  return aviso;
}

async function buscar(aviso, alSubir) {
  try {
    const cuenta = await sesion();
    if (!cuenta || cuenta === postergado) return;
    const { faltan } = await revisarEventosPorSubir();
    if (faltan.length > 0) dibujar(aviso, faltan.length, cuenta, alSubir);
  } catch (error) {
    // Si no se pudo revisar (ej.: sin internet), la pantalla ya muestra lo que pasa con sus datos.
    console.warn('No se pudo revisar si faltan eventos por subir:', error);
  }
}

export function textoEventosPorSubir(cantidad) {
  return cantidad === 1 ? '1 evento no está en tu cuenta' : `${cantidad} eventos no están en tu cuenta`;
}

function dibujar(aviso, cantidad, cuenta, alSubir) {
  aviso.innerHTML = `
    <section class="tarjeta" role="status">
      <h2>☁️ ${textoEventosPorSubir(cantidad)}</h2>
      <p>${cantidad === 1 ? 'Está guardado en este dispositivo. Súbelo si es' : 'Están guardados en este dispositivo. Súbelos si son'} de este food truck.</p>
      <div style="display: flex; flex-wrap: wrap; gap: 8px">
        <button type="button" class="boton" data-eventos="subir">Subir a mi cuenta</button>
        <button type="button" class="boton boton-secundario" data-eventos="despues">Ahora no</button>
      </div>
      <p data-eventos="problema" role="alert" hidden></p>
    </section>`;
  const [subir, despues, problema] = ['subir', 'despues', 'problema'].map((parte) => aviso.querySelector(`[data-eventos="${parte}"]`));

  despues.addEventListener('click', () => {
    postergado = cuenta;
    aviso.innerHTML = '';
  });

  subir.addEventListener('click', async () => {
    subir.disabled = true;
    subir.textContent = 'Subiendo…';
    problema.hidden = true;
    try {
      await esperarConexion();
      await subirEventosDelNavegador();
    } catch (error) {
      console.error('No se pudieron subir los eventos:', error);
      problema.innerHTML = `⚠️ No se subió todo. ${escaparHtml(mensajeDeError(error))}`;
      problema.hidden = false;
      subir.disabled = false;
      subir.textContent = 'Subir a mi cuenta';
      return;
    }
    aviso.innerHTML = '';
    if (aviso.isConnected) alSubir();   // si no, ya se está en otra pestaña
  });
}
