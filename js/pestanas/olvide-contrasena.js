// "Olvidé mi contraseña" del modo dueño. Lo usan el botón Dueño (js/modo.js) y Ajustes.
// Responsable: Persona 1 (Simon).
//
// La contraseña del dueño vive solo en este dispositivo, así que nadie la puede enviar por correo. Lo que se
// hace es confirmar que es el dueño con la cuenta que está abierta (Google o la clave de su correo) y dejar que
// cree otra. Necesita internet. Sin cuenta no hay cómo saber quién es: ahí quedan los pasos en el computador.

import {
  esperarConexion, volverAEsperar, usuarioActual, confirmarConGoogle, confirmarConClave, recuperarContrasena,
} from '../firebase.js';
import { mensajeDeError } from '../logica/cuenta.js';
import { crearContrasena, revisarContrasenaNueva, MINIMO_CONTRASENA } from '../logica/ajustes.js';
import { guardarContrasena, CLAVE_CONTRASENA } from './ajustes-datos.js';
import { escaparHtml } from './calendario-ayudantes.js';

const CLAVE_INCORRECTA = ['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password'];

function textoDelProblema(error) {
  if (CLAVE_INCORRECTA.includes(error?.code)) return 'Esa no es la clave de tu cuenta.';
  return mensajeDeError(error);
}

const campo = (nombre, etiqueta, autocompletar) => `
  <label class="campo">${etiqueta}
    <input type="password" name="${nombre}" autocomplete="${autocompletar}" maxlength="100" required></label>`;

const CANCELAR = '<button type="button" class="boton boton-secundario ancho" data-olvide="cancelar">Cancelar</button>';

// ---------- Lo que se ve en cada paso ----------

function pasoSinConexion(texto) {
  return `
    <h2>Necesitas internet</h2>
    <p class="texto-suave">${escaparHtml(texto)}</p>
    <button type="button" class="boton ancho" data-olvide="reintentar">Reintentar</button>${CANCELAR}`;
}

function pasoSinCuenta() {
  return `
    <h2>No se puede recuperar aquí</h2>
    <p class="texto-suave">En este dispositivo no hay una cuenta abierta para confirmar que eres tú.</p>
    <details><summary>Borrarla desde un computador</summary>
      <ol>
        <li>Abre la app en Chrome y aprieta <strong>F12</strong>.</li>
        <li>Entra a <strong>Aplicación</strong> → <strong>Almacenamiento local</strong> y elige la dirección de la app.</li>
        <li>Haz clic en <code>${CLAVE_CONTRASENA}</code> y aprieta <strong>Suprimir</strong>. Borra solo esa.</li>
        <li>Recarga la página.</li>
      </ol></details>
    ${CANCELAR}`;
}

function pasoConfirmar({ correo, conGoogle, conClave }) {
  return `
    <h2>Confirma que eres tú</h2>
    <p class="texto-suave">${escaparHtml(correo ?? '')}</p>
    ${conGoogle ? '<button type="button" class="boton ancho" data-olvide="google">Confirmar con Google</button>' : ''}
    ${conClave ? `
      <form data-olvide-form="clave">
        ${campo('clave', 'Clave de tu cuenta', 'current-password')}
        <button type="submit" class="boton ancho">Confirmar</button>
      </form>
      <button type="button" class="boton-texto" data-olvide="correo">También olvidé la clave de mi cuenta</button>` : ''}
    <p data-olvide-aviso role="alert" hidden></p>
    ${CANCELAR}`;
}

function pasoNueva() {
  return `
    <h2>Crea una contraseña nueva</h2>
    <form data-olvide-form="nueva">
      ${campo('nueva', `Contraseña nueva (mínimo ${MINIMO_CONTRASENA} caracteres)`, 'new-password')}
      ${campo('repetida', 'Escríbela otra vez', 'new-password')}
      <p data-olvide-aviso role="alert" hidden></p>
      <button type="submit" class="boton ancho">Guardar</button>
    </form>${CANCELAR}`;
}

// ---------- El recorrido ----------

// Lo dibuja dentro de "zona". Al guardar la contraseña nueva llama a alTerminar({ sal, hash }).
export function mostrarOlvide(zona, { alTerminar, alCancelar }) {
  let confirmado = false;   // solo se puede crear otra después de confirmar que es el dueño
  let ocupado = false;

  const dibujar = (html) => {
    zona.innerHTML = `<div class="olvide">${html}</div>`;
    zona.querySelector('input, button')?.focus();
  };

  const avisar = (texto, tono = 'mal') => {
    const aviso = zona.querySelector('[data-olvide-aviso]');
    if (!aviso) return;
    aviso.hidden = false;
    aviso.className = tono;
    aviso.textContent = texto;
  };

  async function empezar() {
    dibujar('<p class="texto-suave" role="status">Conectando con tu cuenta…</p>');
    try {
      await esperarConexion();
    } catch (error) {
      if (zona.isConnected) dibujar(pasoSinConexion(mensajeDeError(error)));
      return;
    }
    if (!zona.isConnected) return;   // se cerró mientras conectaba
    const usuario = usuarioActual();
    dibujar(usuario ? pasoConfirmar(usuario) : pasoSinCuenta());
  }

  // Mientras espera la respuesta se bloquean los botones, menos Cancelar.
  async function esperando(hacer) {
    if (ocupado) return;
    ocupado = true;
    const botones = [...zona.querySelectorAll('button:not([data-olvide="cancelar"])')];
    for (const boton of botones) boton.disabled = true;
    avisar('Esperando la respuesta de tu cuenta…', 'texto-suave');
    try {
      await hacer();
    } catch (error) {
      console.warn('No se pudo confirmar la cuenta:', error.code);
      avisar(textoDelProblema(error));
    } finally {
      ocupado = false;
      for (const boton of botones) boton.disabled = false;
    }
  }

  const confirmar = (pedirCuenta) => esperando(async () => {
    await pedirCuenta();
    if (!zona.isConnected) return;   // se canceló antes de terminar
    confirmado = true;
    dibujar(pasoNueva());
  });

  async function guardarNueva({ nueva, repetida }) {
    const problemas = revisarContrasenaNueva(nueva.value, repetida.value);
    if (problemas.length > 0) {
      avisar(problemas[0]);
      return;
    }
    const contrasena = await crearContrasena(nueva.value);
    await guardarContrasena(contrasena);
    alTerminar(contrasena);
  }

  zona.addEventListener('click', (clic) => {
    const accion = clic.target.closest('[data-olvide]')?.dataset.olvide;
    if (accion === 'cancelar') alCancelar();
    if (accion === 'google') confirmar(confirmarConGoogle);
    if (accion === 'reintentar') {
      volverAEsperar();
      empezar();
    }
    if (accion === 'correo') {
      esperando(async () => {
        await recuperarContrasena(usuarioActual().correo);
        avisar('Te enviamos un enlace para cambiarla. Revisa también spam, y después vuelve aquí.', 'bien');
      });
    }
  });

  zona.addEventListener('submit', (envio) => {
    envio.preventDefault();
    const formulario = envio.target;
    if (formulario.dataset.olvideForm === 'clave') confirmar(() => confirmarConClave(formulario.elements.clave.value));
    else if (confirmado) {
      guardarNueva(formulario.elements).catch((error) => {
        console.error('No se pudo guardar la contraseña:', error);
        avisar('No se pudo guardar. Revisa que el navegador permita guardar datos.');
      });
    }
  });

  empezar();
}
