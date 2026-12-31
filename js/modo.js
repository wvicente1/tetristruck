// Modo dueño u operación: el botón del encabezado y la contraseña para volver a modo dueño.
// Archivo compartido: lo cambia Vicente (Persona 2). La contraseña y dónde se guarda el modo son de
// Simon (js/logica/ajustes.js y js/pestanas/ajustes-datos.js).
//
// - Modo dueño: el botón dice "Atender" y pasa a operación sin preguntar nada.
// - Modo operación: el botón dice "Dueño" y pide la contraseña (si el dueño creó una). Si se le olvidó, puede
//   crear otra confirmando que es él con su cuenta (js/pestanas/olvide-contrasena.js).
// El modo queda guardado en el dispositivo: al recargar la página se mantiene.
//
// OJO: evita que un trabajador entre por accidente, pero no es seguridad de verdad. Quien sepa abrir
// las herramientas del navegador puede saltárselo. Eso llega con Firebase Authentication (Simon).

import { leerModo, guardarModo, leerContrasena } from './pestanas/ajustes-datos.js';
import { revisarContrasena, sePuedeUsarContrasena } from './logica/ajustes.js';
import { icono } from './iconos.js';
import { mostrarOlvide } from './pestanas/olvide-contrasena.js';

let modo = 'dueno';
let boton;
let dialogo;
let alCambiar = () => {};

// ---------- Cálculos (sin pantalla) ----------

// El modo al abrir la app: "?modo=operacion" en la dirección manda (sirve para dejar un segundo
// celular fijo en Cocina); si no viene, el que quedó guardado.
export function modoInicial(parametros, guardado) {
  return new URLSearchParams(parametros).get('modo') === 'operacion' ? 'operacion' : guardado;
}

// La misma dirección sin "modo=operacion", para que al recargar no vuelva a operación.
// Los demás parámetros (ej.: "simulador") y la pestaña (#caja) se mantienen.
export function direccionSinModo(direccion) {
  const url = new URL(direccion);
  url.searchParams.delete('modo');
  return url.href;
}

// ---------- Cambiar de modo ----------

export function modoActual() {
  return modo;
}

function cambiarModo(nuevo) {
  modo = nuevo;
  try {
    guardarModo(nuevo);
  } catch (error) {
    console.error('No se pudo guardar el modo:', error);  // sigue funcionando hasta recargar
  }
  if (nuevo === 'dueno') history.replaceState(null, '', direccionSinModo(location.href));
  dibujarBoton();
  alCambiar();
}

function dibujarBoton() {
  const enOperacion = modo === 'operacion';
  boton.innerHTML = enOperacion ? `${icono('candado')}<span>Dueño</span>` : `${icono('tienda')}<span>Atender</span>`;
  boton.setAttribute('aria-label', enOperacion
    ? 'Volver al modo dueño (pide la contraseña)' : 'Pasar a modo operación: solo Caja y Cocina');
}

// ---------- Volver a modo dueño ----------

function mostrarProblema(texto) {
  dialogo.querySelector('[data-problema]').textContent = texto;
}

async function pedirVolver() {
  const hayContrasena = Boolean(await leerContrasena());
  dialogo.innerHTML = `
    <form class="modo-formulario">
      <h2>Volver al modo dueño</h2>
      ${hayContrasena
        ? `<label>Contraseña del dueño
            <input type="password" name="contrasena" autocomplete="current-password" maxlength="64" required>
          </label>
          <button type="button" class="boton-texto" data-olvide-abrir>Olvidé mi contraseña</button>`
        : '<p>Todavía no hay una contraseña, así que cualquiera puede entrar. Puedes crearla en Ajustes.</p>'}
      <p class="modo-problema" role="alert" data-problema></p>
      <div class="modo-botones">
        <button type="submit" class="boton">Entrar</button>
        <button type="button" class="boton boton-secundario" data-cancelar>Cancelar</button>
      </div>
    </form>`;
  dialogo.querySelector('[data-cancelar]').addEventListener('click', () => dialogo.close());
  dialogo.querySelector('[data-olvide-abrir]')?.addEventListener('click', olvideLaContrasena);
  dialogo.querySelector('form').addEventListener('submit', (envio) => {
    envio.preventDefault();
    intentarEntrar(envio.target);
  });
  dialogo.showModal();
}

function olvideLaContrasena() {
  const zona = document.createElement('div');
  dialogo.replaceChildren(zona);
  mostrarOlvide(zona, {
    alCancelar: () => dialogo.close(),
    alTerminar: () => {
      dialogo.close();
      cambiarModo('dueno');
    },
  });
}

async function intentarEntrar(formulario) {
  const guardada = await leerContrasena();  // se lee de nuevo, por si cambió en otra ventana
  if (guardada) {
    if (!sePuedeUsarContrasena()) {
      mostrarProblema('Aquí no se puede revisar la contraseña. Abre la app desde una dirección que empiece con https://');
      return;
    }
    const enviar = formulario.querySelector('[type="submit"]');
    const campo = formulario.elements.contrasena;
    if (!campo) { dialogo.close(); return; }  // se creó una contraseña con el cuadro ya abierto
    enviar.disabled = true;                   // revisarla demora un poco
    mostrarProblema('Revisando…');
    const correcta = await revisarContrasena(campo.value, guardada);
    enviar.disabled = false;
    if (!dialogo.open) return;                // se canceló mientras se revisaba
    if (!correcta) {
      mostrarProblema('Contraseña incorrecta.');
      campo.value = '';
      campo.focus();
      return;
    }
  }
  dialogo.close();
  cambiarModo('dueno');
}

// ---------- Arranque ----------

// Lo llama app.js una vez. "avisar" se ejecuta cada vez que cambia el modo, para redibujar la app.
export function prepararModo(avisar) {
  alCambiar = avisar;
  boton = document.getElementById('boton-modo');
  dialogo = document.getElementById('dialogo-modo');
  try {
    modo = modoInicial(location.search, leerModo());
    guardarModo(modo);
  } catch (error) {
    console.error('No se pudo leer el modo guardado:', error);
  }
  dibujarBoton();
  boton.addEventListener('click', () => {
    if (modo === 'dueno') cambiarModo('operacion');
    else pedirVolver();
  });
  dialogo.addEventListener('close', () => { dialogo.innerHTML = ''; });  // no deja la contraseña escrita
}
