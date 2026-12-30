// Pestaña Ajustes: negocio, tipos de evento, contraseña del modo dueño y cambio de modo.
// Responsable: Persona 1 (Simon).
//
// Vistas:
// - resumen:    tarjetas con todo lo configurado.
// - negocio:    formulario con nombre, comuna y horario habitual.
// - tipo:       formulario de un tipo de evento (nuevo o existente).
// - contrasena: crear o cambiar la contraseña.
// - cuenta:     entrar o crear la cuenta del dueño en Firebase.
// - asistente:  los 5 pasos de la configuración inicial. Aparece solo la primera vez.
// Las revisiones están en js/logica/ajustes.js; leer y guardar, en ajustes-datos.js.

import {
  existeNegocio, leerNegocio, guardarNegocio, leerContrasena, guardarContrasena, leerModo, guardarModo,
  CLAVE_CONTRASENA, revisarSubida, subirDatosDelNavegador,
} from './ajustes-datos.js';
import {
  esperarConexion, volverAEsperar, recuperarContrasena, usuarioActual, iniciarSesionConCorreo, crearCuentaConCorreo, iniciarSesionConGoogle,
  enviarVerificacion, cerrarSesion, cambiosPendientes, usandoCuenta,
} from '../firebase.js';
import { mensajeDeError, MINIMO_CLAVE_CUENTA } from '../logica/cuenta.js';
import {
  revisarDatosNegocio, revisarTipo, eventosQueCuentan, motivoParaNoEliminar, eventosQueSeSeparan,
  sePuedeUsarContrasena, revisarContrasenaNueva, crearContrasena, revisarContrasena, MINIMO_CONTRASENA,
} from '../logica/ajustes.js';
import { leerMenu } from './menu-datos.js';
import { agruparPorCategoria } from '../logica/menu.js';
import { leerBodega } from '../logica/stock.js';
import { leerEventos } from '../datos.js';
import { leerEventos as leerEventosDeLaCuenta, eventosYaSubidos, borrarEventosDelNavegador } from '../eventos-datos.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { formatoPesos, escaparHtml, limpiarEntero } from './calendario-ayudantes.js';

// ¿datos.js ya entrega los eventos desde la cuenta? Mientras no, no se promete ni se ofrece subirlos.
const eventosEnCuenta = () => leerEventos === leerEventosDeLaCuenta;

const PASOS = ['Tu negocio', 'Tipos de evento', 'El menú', 'La bodega', 'Contraseña'];

// ---------- Estado de la pantalla ----------

let contenedor;
let raiz;
let negocio;                // el negocio guardado
let menu = { productos: [], insumos: [] };
let bodega = {};
let eventos = [];           // solo para saber qué tipos están en uso (ver eventosQueCuentan)
let contrasena = null;      // { sal, hash } guardada, o null
let vista = 'resumen';
let campos = null;          // lo escrito en el formulario del negocio
let borrador = null;        // tipo de evento que se está editando
let errores = [];
let confirmar = null;       // 'renombrar', 'eliminar' u 'operacion' mientras se pide confirmación
let mensaje = '';
let ocupado = false;        // evita guardar dos veces mientras se calcula la contraseña

// Cuenta del dueño (Firebase)
let firebase = 'conectando';       // 'conectando', 'sin-configurar', 'listo' o el texto del error al conectar
let conCuenta = null;              // ¿los datos que se ven son de la cuenta? null mientras se leen
let subida = { porSubir: [], yaEstan: [] };   // datos de este navegador que la cuenta no tiene
let errorDatos = null;             // por qué no se pudieron leer los datos (vista sinDatos)
let subidaRechazada = false;       // tocó "Ahora no": no se vuelve a ofrecer hasta recargar

// Asistente abierto: { paso: 0 a 4, negocio: copia con lo ya aceptado, base: el negocio al abrirlo }, o null.
// Vive en memoria: si se va a Menú o Inventario y se vuelve, sigue en el mismo paso.
let asistente = null;

export async function mostrar(elemento) {
  contenedor = elemento;
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  const miRaiz = document.createElement('div');
  raiz = miRaiz;
  raiz.className = 'aju';
  raiz.addEventListener('click', alHacerClic);
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alCambiar);
  contenedor.appendChild(raiz);

  // Ajustes solo se ve en modo dueño: si quedó guardado "operacion", ya se volvió.
  if (leerModo() !== 'dueno') guardarModo('dueno');

  // La tarjeta de la cuenta se completa sola cuando Firebase responde: no detiene la pantalla.
  conCuenta = null;
  revisarConexion(miRaiz);
  let configurado;
  let eventosCalendario;
  try {
    [configurado, negocio, menu, bodega, eventosCalendario, contrasena] = await Promise.all([
      existeNegocio(), leerNegocio(), leerMenu(), leerBodega(), leerEventos(), leerContrasena(),
    ]);
  } catch (error) {
    console.error('Ajustes no pudo leer los datos:', error);
    if (raiz !== miRaiz) return;
    errorDatos = error;
    subida = { porSubir: [], yaEstan: [] };
    irA('sinDatos');
    return;
  }
  const subidaRevisada = await buscarQueSubir();
  conCuenta = usandoCuenta();
  if (raiz !== miRaiz) return;   // se volvió a abrir la pestaña mientras se leía
  eventos = eventosQueCuentan(eventosCalendario, eventosPasados, usandoCuenta());
  mensaje = '';
  if (asistente) irA('asistente');
  // Primero se ofrece subir los datos del navegador: si no, el asistente llenaría la cuenta antes.
  else if (!configurado && subidaRevisada && !hayQueOfrecerSubida()) abrirAsistente();
  else irA('resumen');
}

function irA(nuevaVista) {
  vista = nuevaVista;
  confirmar = null;
  errores = [];
  dibujar();
  contenedor.scrollTop = 0;
}

const VISTAS = {
  resumen: vistaResumen,
  negocio: vistaNegocio,
  tipo: vistaTipo,
  contrasena: vistaContrasena,
  cuenta: vistaCuenta,
  asistente: vistaAsistente,
  sinDatos: vistaSinDatos,
};

// Vuelve a dibujar la vista, dejando abiertas las secciones que ya lo estaban.
function dibujar() {
  const abiertas = [...raiz.querySelectorAll('details[data-seccion][open]')].map((d) => d.dataset.seccion);
  raiz.innerHTML = VISTAS[vista]();
  for (const seccion of raiz.querySelectorAll('details[data-seccion]')) {
    if (abiertas.includes(seccion.dataset.seccion)) seccion.open = true;
  }
}

// ---------- Ayudantes ----------

// El negocio que se está cambiando: la copia del asistente, o el guardado.
function negocioActual() {
  return asistente ? asistente.negocio : negocio;
}

// Después de guardar o cancelar un formulario: al asistente si está abierto, o al resumen.
function volver() {
  irA(asistente ? 'asistente' : 'resumen');
}

function buscarProducto(id) {
  return menu.productos.find((producto) => producto.id === id);
}

function nombreProducto(id) {
  return buscarProducto(id)?.nombre ?? id;
}

function aNumero(texto) {
  return texto === '' ? NaN : Number(texto);
}

function numeroATexto(numero) {
  return Number.isFinite(numero) ? String(numero) : '';
}

function plural(cantidad, singular, enPlural) {
  return `${cantidad} ${cantidad === 1 ? singular : enPlural}`;
}

function cajaMensaje() {
  return mensaje ? `<p class="aju-mensaje" role="status">${escaparHtml(mensaje)}</p>` : '';
}

function cajaErrores(lista = errores) {
  if (lista.length === 0) return '';
  return `
    <section class="tarjeta aju-con-errores" role="alert">
      <h2>Falta corregir</h2>
      <ul>${lista.map((error) => `<li>${escaparHtml(error)}</li>`).join('')}</ul>
    </section>`;
}

// Muestra los problemas y baja hasta ellos.
function mostrarErrores(lista) {
  errores = lista;
  confirmar = null;
  dibujar();
  raiz.querySelector('.aju-con-errores')?.scrollIntoView({ block: 'center' });
}

// Cuadro para confirmar dentro de la pantalla (sin alert ni confirm).
function cajaConfirmar(texto, accionSi, textoSi) {
  return `
    <div class="aju-confirmar" role="alertdialog" aria-label="Confirmar">
      <p>${texto}</p>
      <div class="aju-botones">
        <button type="button" class="boton aju-peligro" data-accion="${accionSi}">${textoSi}</button>
        <button type="button" class="boton boton-secundario" data-accion="cancelar-confirmacion">No, volver</button>
      </div>
    </div>`;
}

function pedirConfirmacion(cual) {
  confirmar = cual;
  errores = [];
  dibujar();
  raiz.querySelector('.aju-confirmar button')?.focus();
}

function botonesFormulario(accionGuardar) {
  return `
    <div class="aju-botones aju-acciones">
      <button type="button" class="boton" data-accion="${accionGuardar}">${asistente ? 'Listo' : 'Guardar'}</button>
      <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
    </div>`;
}

// ---------- Vista: resumen ----------

function vistaResumen() {
  return `
    ${cajaMensaje()}
    ${tarjetaCuenta()}
    ${tarjetaNegocio()}
    <section class="tarjeta">
      <h2>Tipos de evento</h2>
      <p class="texto-suave">Cuánto vendes en total en un evento de cada tipo. Sirve para sugerir la carga
        cuando todavía hay pocos eventos parecidos.</p>
      ${listaTipos()}
    </section>
    ${tarjetaContrasena()}
    ${tarjetaModo()}
    <section class="tarjeta">
      <h2>Asistente de configuración</h2>
      <p class="texto-suave">Repasa paso a paso tu negocio, los tipos de evento y la contraseña.
        No borra el menú, la bodega, los eventos ni la contabilidad.</p>
      <button type="button" class="boton boton-secundario aju-ancho" data-accion="abrir-asistente">Volver a hacer el asistente</button>
    </section>`;
}

function tarjetaNegocio() {
  const { nombre, comuna, horario } = negocio;
  return `
    <section class="tarjeta">
      <h2>Negocio</h2>
      <p class="aju-texto"><strong>${escaparHtml(nombre)}</strong><br>${escaparHtml(comuna)}
        ${horario ? `<br>Horario habitual: ${escaparHtml(horario.inicio)} a ${escaparHtml(horario.fin)}` : ''}</p>
      <button type="button" class="boton boton-secundario aju-ancho" data-accion="editar-negocio">Cambiar datos</button>
    </section>`;
}

function listaTipos() {
  return `
    <ul class="aju-lista">
      ${negocioActual().tiposEvento.map((tipo, indice) => `
        <li>
          <button type="button" class="aju-fila" data-accion="editar-tipo" data-indice="${indice}">
            <span class="aju-nombre">${escaparHtml(tipo.nombre)}</span>
            <span class="aju-detalle">${formatoPesos(tipo.ventasMin)} a ${formatoPesos(tipo.ventasMax)}
              · ${plural(tipo.productos?.length ?? 0, 'producto', 'productos')}</span>
          </button>
        </li>`).join('')}
    </ul>
    <button type="button" class="boton boton-secundario aju-ancho" data-accion="nuevo-tipo">+ Agregar tipo de evento</button>`;
}

function tarjetaContrasena() {
  return `
    <section class="tarjeta">
      <h2>Contraseña del modo dueño</h2>
      <p>${contrasena ? '✓ Ya tienes una contraseña creada.' : 'Todavía no has creado una contraseña.'}</p>
      ${avisoHonesto()}
      ${sePuedeUsarContrasena()
        ? `<button type="button" class="boton boton-secundario aju-ancho" data-accion="abrir-contrasena">
            ${contrasena ? 'Cambiar contraseña' : 'Crear contraseña'}</button>`
        : avisoSinCifrado()}
      ${ayudaOlvido()}
    </section>`;
}

function avisoHonesto() {
  return `
    <p class="texto-suave">Evita que un trabajador entre al modo dueño por accidente o por curiosidad en este
      celular. <strong>No es seguridad de verdad:</strong> quien sepa abrir las herramientas del navegador puede ver
      los datos o borrar la contraseña, aunque hayas entrado con tu cuenta.</p>`;
}

function avisoSinCifrado() {
  return `
    <p class="aju-aviso">En esta dirección el navegador no permite crear ni revisar contraseñas. Abre la app desde
      una dirección que empiece con <strong>https://</strong>, o con <strong>localhost</strong> en el computador.</p>`;
}

function ayudaOlvido() {
  return `
    <details class="aju-detalles" data-seccion="olvido">
      <summary>¿Y si se me olvida?</summary>
      <p>Se borra solo la contraseña y después creas otra. En Chrome, en el computador:</p>
      <ol>
        <li>Abre esta app y aprieta <strong>F12</strong>.</li>
        <li>Entra a <strong>Aplicación</strong> → <strong>Almacenamiento local</strong> y elige la dirección de la app.</li>
        <li>Busca la clave <code>${CLAVE_CONTRASENA}</code>, haz clic en ella y aprieta <strong>Suprimir</strong>.</li>
        <li>Recarga la página y crea una contraseña nueva aquí.</li>
      </ol>
      <p><strong>Borra solo esa clave.</strong> Así no pierdes el menú, la bodega, los eventos ni la contabilidad.</p>
    </details>`;
}

function tarjetaModo() {
  return `
    <section class="tarjeta">
      <h2>Modo operación</h2>
      <p class="texto-suave">Deja a la vista solo Caja y Cocina, para atender.</p>
      <p class="texto-suave">Para volver, toca <strong>🔒 Dueño</strong> arriba a la derecha.
        ${contrasena ? 'Te pedirá la contraseña.' : 'Como todavía no hay contraseña, cualquiera puede volver: créala antes de atender.'}</p>
      <p class="aju-aviso"><strong>Anota tu contraseña</strong> en un lugar seguro antes de cambiar de modo. Los pasos para
        recuperarla están aquí, en Ajustes, y no se ven desde el modo operación.</p>
      ${confirmar === 'operacion'
        ? cajaConfirmar(`La página se va a recargar. Si ya iniciaste un evento en Caja, sus ventas quedan guardadas.
            ${contrasena ? '' : 'Ojo: todavía no has creado tu contraseña.'} ¿Pasar a modo operación?`,
          'confirmar-operacion', 'Sí, atender')
        : '<button type="button" class="boton aju-ancho" data-accion="pedir-operacion">Pasar a modo operación (Atender)</button>'}
    </section>`;
}

function pasarAOperacion() {
  guardarModo('operacion');
  location.href = '?modo=operacion#caja';
}

// ---------- Cuenta del dueño (Firebase) ----------

async function revisarConexion(miRaiz) {
  if (firebase !== 'listo') firebase = 'conectando';
  try {
    firebase = await esperarConexion() ? 'listo' : 'sin-configurar';
  } catch (error) {
    firebase = mensajeDeError(error);
  }
  if (raiz !== miRaiz || conCuenta === null) return;   // todavía no se dibuja, o ya se cambió de pestaña
  // Resultó que la sesión no era la que se creía: los datos que se ven son de otro lado.
  if (vista === 'resumen' && usandoCuenta() !== conCuenta) mostrar(contenedor);
  else actualizarCuenta();
}

// Cambia solo la parte de la cuenta, sin tocar lo que se esté escribiendo en el resto.
function actualizarCuenta() {
  const tarjeta = raiz.querySelector('[data-zona-cuenta]');
  if (tarjeta) tarjeta.innerHTML = cuerpoCuenta();
  const entrada = raiz.querySelector('[data-zona-entrar]');
  if (entrada) entrada.innerHTML = botonYaTengoCuenta();
}

// Devuelve false si no se pudo saber (ej.: sin internet y sin copia de algún dato).
async function buscarQueSubir() {
  subida = { porSubir: [], yaEstan: [] };
  if (!usandoCuenta()) return true;
  try {
    subida = await revisarSubida(eventosEnCuenta());
    return true;
  } catch (error) {
    console.warn('No se pudo revisar qué falta subir:', error);
    return false;
  }
}

function hayQueOfrecerSubida() {
  return subida.porSubir.length > 0 && !subidaRechazada;
}

function tarjetaCuenta() {
  return `
    <section class="tarjeta">
      <h2>Cuenta del dueño</h2>
      <div data-zona-cuenta>${cuerpoCuenta()}</div>
    </section>`;
}

function cuerpoCuenta() {
  if (firebase === 'sin-configurar') {
    return `<p class="texto-suave">En este computador no está la configuración de Firebase. Los datos se guardan solo
      en este navegador.</p>`;
  }
  if (firebase === 'conectando') {
    return `<p class="texto-suave">Conectando con tu cuenta… Con mala señal puede demorar.
      ${usandoCuenta() ? 'Mientras tanto ves la copia que quedó en este dispositivo.' : ''}</p>`;
  }
  if (firebase !== 'listo') {
    return `<p class="aju-aviso">${escaparHtml(firebase)}</p>
      <button type="button" class="boton boton-secundario aju-ancho" data-accion="reintentar">Reintentar</button>`;
  }
  const usuario = usuarioActual();
  if (!usuario) {
    return `<p class="texto-suave">Todavía no has entrado: los datos se guardan solo en este navegador. Con tu cuenta
      quedan en internet y los ves en todos tus dispositivos.</p>
      <button type="button" class="boton aju-ancho" data-accion="abrir-cuenta">Entrar o crear cuenta</button>`;
  }
  return `
    <p class="aju-texto">Entraste como <strong>${escaparHtml(usuario.correo ?? 'dueño')}</strong></p>
    ${usuario.verificado === false ? avisoSinVerificar() : ''}
    <p class="texto-suave">${eventosEnCuenta() ? 'Tus datos se guardan en tu cuenta.'
      : 'Los eventos y las ventas todavía quedan solo en este dispositivo.'}</p>
    ${hayQueOfrecerSubida() ? cajaSubida() : ''}
    ${detallesCuenta()}
    ${confirmar === 'salir'
      ? cajaConfirmar(textoSalir(), 'confirmar-salir', 'Sí, cerrar sesión')
      : '<button type="button" class="boton boton-secundario aju-ancho" data-accion="pedir-salir">Cerrar sesión</button>'}`;
}

// Sin confirmar el correo la cuenta funciona igual. Sirve para no equivocarse de correo: si está mal escrito, no
// se podría recuperar la contraseña.
function avisoSinVerificar() {
  return `
    <p class="texto-suave">✉️ Falta confirmar tu correo.
      <button type="button" class="aju-saltar" data-accion="enviar-verificacion">Enviarme el enlace</button></p>`;
}

async function pedirVerificacion() {
  try {
    await enviarVerificacion();
    mensaje = '✓ Te enviamos el enlace. Revisa también spam.';
  } catch (error) {
    mensaje = `No se pudo enviar. ${mensajeDeError(error)}`;
  }
  dibujar();
}

function cajaSubida() {
  const { porSubir, yaEstan } = subida;
  return `
    <div class="aju-subida">
      ${yaEstan.length > 0
        ? `<p><strong>Tu cuenta ya tiene:</strong> ${yaEstan.join(', ')}. Eso no se toca.</p>
          <p>En este navegador hay datos que a tu cuenta le faltan. ¿Los subo?</p>`
        : '<p><strong>Tu cuenta está vacía</strong> y en este navegador hay datos:</p>'}
      <ul>${porSubir.map(({ nombre, detalle }) => `<li><strong>${nombre}:</strong> ${escaparHtml(detalle)}</li>`).join('')}</ul>
      <p class="texto-suave">Súbelos solo si son de este negocio. La copia de este navegador no se borra.</p>
      <div class="aju-botones">
        <button type="button" class="boton" data-accion="subir-datos">${yaEstan.length > 0
          ? 'Subir solo lo que falta' : 'Subir los datos de este navegador a mi cuenta'}</button>
        <button type="button" class="boton boton-secundario" data-accion="no-subir">Ahora no</button>
      </div>
    </div>`;
}

function detallesCuenta() {
  return `
    <details class="aju-detalles" data-seccion="cuenta">
      <summary>Lo que conviene saber</summary>
      <ul>
        <li><strong>Trabajadores:</strong> quien use este dispositivo usa tu sesión. El modo operación solo esconde
          pantallas: no impide de verdad ver la contabilidad.</li>
        <li><strong>Dos dispositivos a la vez:</strong> lo que guardas en uno no borra lo que anotas en el otro. Si cambian
          el mismo dato, queda lo último que se sube.</li>
        <li><strong>Sin internet:</strong> los cambios quedan en este dispositivo y se suben cuando vuelve la señal y la app
          está abierta. Hasta entonces no se ven en los otros.</li>
      </ul>
    </details>`;
}

let idsYaSubidos = [];   // eventos de este navegador que también están en la cuenta

async function pedirSalir() {
  mensaje = '';
  idsYaSubidos = [];
  pedirConfirmacion('salir');
  // Puede demorar con mala señal, así que se agrega después. Si no se sabe, no se ofrece borrar nada.
  idsYaSubidos = await eventosYaSubidos().catch(() => []);
  if (idsYaSubidos.length > 0 && confirmar === 'salir') dibujar();
}

function textoSalir() {
  const faltan = cambiosPendientes();
  const aviso = faltan > 0
    ? `Hay ${plural(faltan, 'cambio', 'cambios')} sin subir: se subirá${faltan === 1 ? '' : 'n'} cuando vuelvas a entrar con esta cuenta en este dispositivo. ` : '';
  const cuantos = idsYaSubidos.length;
  // Tienen el nombre y el teléfono de los clientes: por eso viene marcado.
  const borrar = cuantos === 0 ? '' : `
    <label class="aju-borrar-copia"><input type="checkbox" data-borrar-eventos checked>
      Borrar de este dispositivo ${cuantos === 1 ? 'el evento que ya está' : `los ${cuantos} eventos que ya están`} en tu cuenta</label>`;
  return `${aviso}Al salir vuelves a ver los datos guardados en este navegador. ¿Cerrar sesión?${borrar}`;
}

// Cuando no se pueden leer los datos no se muestra el ejemplo: se podría guardar encima de lo real.
// La tarjeta de la cuenta se ve igual: ahí está si hay sesión y cómo cerrarla.
function vistaSinDatos() {
  return `
    <section class="tarjeta aju-con-errores" role="alert">
      <h2>No se pudieron leer tus datos</h2>
      <p>${escaparHtml(mensajeDeError(errorDatos))} No se borró nada.</p>
      <button type="button" class="boton aju-ancho" data-accion="reintentar">Reintentar</button>
    </section>
    ${tarjetaCuenta()}`;
}

function botonYaTengoCuenta() {
  return firebase === 'listo' && !usuarioActual()
    ? '<button type="button" class="boton boton-secundario aju-ancho aju-ya-tengo" data-accion="abrir-cuenta">Ya tengo cuenta: entrar</button>' : '';
}

// Lo escrito queda solo en los campos de la pantalla, igual que con la contraseña local.
function vistaCuenta() {
  return `
    <section class="tarjeta" data-entrar>
      <h2>Entrar a tu cuenta</h2>
      <button type="button" class="boton boton-secundario aju-ancho" data-accion="entrar-google">Entrar con Google</button>
      <p class="aju-separador texto-suave">o con tu correo</p>
      <label class="aju-campo">Correo
        <input type="email" data-cuenta="correo" autocomplete="username" maxlength="120">
      </label>
      <label class="aju-campo">Contraseña de la cuenta
        <input type="password" data-cuenta="contrasena" autocomplete="current-password" maxlength="100">
      </label>
      <button type="button" class="aju-saltar" data-accion="olvide-cuenta">Olvidé la contraseña de la cuenta</button>
      <p class="texto-suave">No es la misma que la contraseña del modo dueño. Para crear una cuenta, usa al menos ${MINIMO_CLAVE_CUENTA} caracteres.</p>
      <div data-errores-cuenta aria-live="polite"></div>
      <div class="aju-botones">
        <button type="button" class="boton" data-accion="entrar-correo">Entrar</button>
        <button type="button" class="boton boton-secundario" data-accion="crear-cuenta">Crear cuenta</button>
      </div>
    </section>
    <button type="button" class="boton boton-secundario aju-ancho" data-accion="volver">Cancelar</button>`;
}

// Hace algo con la cuenta y muestra cómo va: puede demorar hasta 20 segundos con mala señal.
// Mientras tanto se bloquean los botones, para no crear dos cuentas. Devuelve si resultó.
async function conCuentaOcupada(hacer) {
  const zona = raiz.querySelector('[data-errores-cuenta]');
  const botones = [...raiz.querySelectorAll('[data-entrar] button')];
  const bloquear = (si) => { for (const boton of botones) boton.disabled = si; };
  bloquear(true);
  zona.innerHTML = '<p class="texto-suave">Esperando la respuesta de tu cuenta…</p>';
  try {
    await hacer();
    zona.innerHTML = '';
    return true;
  } catch (error) {
    console.warn('La cuenta no respondió bien:', error.code);
    zona.innerHTML = `<p class="aju-aviso">${escaparHtml(mensajeDeError(error))}</p>`;
    return false;
  } finally {
    bloquear(false);
  }
}

// Entra y vuelve a abrir Ajustes con los datos de la cuenta.
async function entrar(iniciar) {
  const miRaiz = raiz;
  const zona = raiz.querySelector('[data-errores-cuenta]');
  if (!await conCuentaOcupada(iniciar) || !miRaiz.isConnected) return;   // pudo irse a otra pestaña
  // Si tocó "Cancelar" y ya está llenando otro formulario, no se lo borra.
  if (zona.isConnected || vista === 'resumen') await reabrir();
}

// Para las acciones que pueden demorar: no se espera aquí, así "Cancelar" sigue funcionando.
function porDetras(accion) {
  return () => {
    accion().catch((error) => {
      console.error('Error en la cuenta:', error);
      mostrarErrorGeneral();
    });
  };
}

const escritoEnCuenta = (id) => raiz.querySelector(`[data-cuenta="${id}"]`).value;

function entrarConCorreo(iniciar) {
  return entrar(() => iniciar(escritoEnCuenta('correo'), escritoEnCuenta('contrasena')));
}

// El mensaje es el mismo exista o no la cuenta.
async function olvideContrasenaCuenta() {
  const zona = raiz.querySelector('[data-errores-cuenta]');
  if (await conCuentaOcupada(() => recuperarContrasena(escritoEnCuenta('correo')))) {
    zona.innerHTML = '<p class="aju-texto">Si ese correo tiene una cuenta, te enviamos un enlace. Revisa también spam.</p>';
  }
}

// Después de salir se recarga la app: así no queda nada de la cuenta en la pantalla ni en la memoria (ej.: los
// pedidos de Caja), y al partir de nuevo se borra la copia de Firestore (ver js/firebase.js).
async function salir() {
  const borrar = raiz.querySelector('[data-borrar-eventos]')?.checked;
  await cerrarSesion();
  if (borrar) borrarEventosDelNavegador(idsYaSubidos);
  location.reload();
}

// Al entrar o salir cambian todos los datos: lo que quedó a medias era de la otra sesión.
async function reabrir() {
  asistente = null;
  subidaRechazada = false;
  await mostrar(contenedor);
  contenedor.scrollTop = 0;
}

async function subirDatos() {
  const boton = raiz.querySelector('[data-accion="subir-datos"]');
  boton.disabled = true;
  boton.textContent = 'Subiendo…';
  try {
    await esperarConexion();
    await subirDatosDelNavegador(subida.porSubir.map(({ parte }) => parte));
  } catch (error) {
    dibujar();
    raiz.querySelector('.aju-subida').insertAdjacentHTML('beforeend',
      `<p class="aju-aviso" role="alert">No se subió todo. ${escaparHtml(mensajeDeError(error))}</p>`);
    return;
  }
  await mostrar(contenedor);
  mensaje = '✓ Datos subidos a tu cuenta';
  dibujar();
  contenedor.scrollTop = 0;
}

// ---------- Vista: datos del negocio ----------

// Copia lo guardado a los campos del formulario.
function llenarCampos({ nombre, comuna, horario }) {
  campos = { nombre, comuna, inicio: horario?.inicio ?? '', fin: horario?.fin ?? '' };
}

function vistaNegocio() {
  return `
    <section class="tarjeta">
      <h2>Datos del negocio</h2>
      ${camposNegocio()}
    </section>
    ${cajaErrores()}
    ${botonesFormulario('guardar-negocio')}`;
}

function camposNegocio() {
  return `
    <label class="aju-campo">Nombre del food truck
      <input type="text" data-negocio="nombre" value="${escaparHtml(campos.nombre)}" maxlength="60" autocomplete="off">
    </label>
    <label class="aju-campo">Comuna
      <input type="text" data-negocio="comuna" value="${escaparHtml(campos.comuna)}" maxlength="40" autocomplete="off">
    </label>
    <p class="aju-subtitulo">Horario habitual (opcional)</p>
    <div class="aju-dos-campos">
      <label class="aju-campo">Desde
        <input type="time" data-negocio="inicio" value="${escaparHtml(campos.inicio)}">
      </label>
      <label class="aju-campo">Hasta
        <input type="time" data-negocio="fin" value="${escaparHtml(campos.fin)}">
      </label>
    </div>`;
}

// El negocio con lo escrito en el formulario. Los tipos de evento quedan igual.
function negocioConCampos() {
  const { horario, ...resto } = negocioActual();
  const nuevo = { ...resto, nombre: campos.nombre.trim(), comuna: campos.comuna.trim() };
  if (campos.inicio || campos.fin) nuevo.horario = { inicio: campos.inicio, fin: campos.fin };
  return nuevo;
}

async function guardarDatosNegocio() {
  const nuevo = negocioConCampos();
  const problemas = revisarDatosNegocio(nuevo);
  if (problemas.length > 0) { mostrarErrores(problemas); return; }
  await aplicarNegocio(nuevo, '✓ Datos del negocio guardados');
  volver();
}

// Con el asistente abierto solo cambia su copia: se guarda al terminar o al saltar.
async function aplicarNegocio(nuevo, texto) {
  if (asistente) {
    asistente.negocio = nuevo;
    return;
  }
  await guardarNegocio(nuevo, negocio);
  negocio = nuevo;
  mensaje = texto;
}

// ---------- Vista: un tipo de evento ----------

function abrirTipo(indice) {
  const tipo = indice === null
    ? { nombre: '', ventasMin: NaN, ventasMax: NaN, productos: [], rangos: {} }
    : structuredClone(negocioActual().tiposEvento[indice]);
  const productos = tipo.productos ?? [];
  borrador = {
    ...tipo,
    indice,
    nombreOriginal: indice === null ? null : tipo.nombre,
    productos: productos.filter(buscarProducto),
    borrados: productos.filter((id) => !buscarProducto(id)).length,   // ya no están en el Menú
    rangos: tipo.rangos ?? {},
  };
  mensaje = '';
  irA('tipo');
}

function vistaTipo() {
  const b = borrador;
  return `
    <section class="tarjeta">
      <h2>${b.indice === null ? 'Nuevo tipo de evento' : 'Editar tipo de evento'}</h2>
      <label class="aju-campo">Nombre
        <input type="text" data-tipo="nombre" value="${escaparHtml(b.nombre)}" maxlength="40" autocomplete="off"
          placeholder="Ej.: Matrimonio">
      </label>
      <div data-aviso-nombre>${avisoNombre()}</div>
      <p class="aju-subtitulo">¿Cuánto vendes en total en UN evento de este tipo?</p>
      <div class="aju-dos-campos">
        ${campoVentas('ventasMin', 'En uno flojo ($)')}
        ${campoVentas('ventasMax', 'En uno muy bueno ($)')}
      </div>
    </section>

    <section class="tarjeta">
      <h2>Productos habituales <span class="texto-suave aju-cuenta" data-cuenta>${textoCuenta()}</span></h2>
      <p class="texto-suave">Vienen marcados al crear un evento de este tipo.</p>
      ${b.borrados > 0 ? `<p class="aju-aviso">${plural(b.borrados, 'producto ya no está', 'productos ya no están')}
        en el Menú: al guardar se quita${b.borrados === 1 ? '' : 'n'} de esta lista.</p>` : ''}
      ${agruparPorCategoria(menu.productos).map(grupoProductos).join('')}
    </section>

    <section class="tarjeta">
      <details class="aju-detalles aju-avanzado" data-seccion="rangos">
        <summary>Avanzado: rango por producto</summary>
        <p class="texto-suave">Opcional. Si sabes cuántas unidades vendes de un producto en un evento, escríbelo.
          Si no, la app reparte el total según cuánto se vende cada uno.</p>
        <div data-rangos>${filasRangos()}</div>
      </details>
    </section>

    ${cajaErrores()}
    ${confirmar === 'renombrar'
      ? `<section class="tarjeta">${cajaConfirmar(`${textoRenombrar()} ¿Cambiar el nombre igual?`,
        'confirmar-renombrar', 'Sí, cambiar nombre')}</section>`
      : botonesFormulario('guardar-tipo')}
    ${b.indice === null || confirmar === 'renombrar' ? '' : `<section class="tarjeta">${zonaEliminar()}</section>`}`;
}

function campoVentas(campo, etiqueta) {
  return `
    <label class="aju-campo">${etiqueta}
      <input type="text" inputmode="numeric" data-ventas="${campo}" value="${numeroATexto(borrador[campo])}" maxlength="10">
      <span class="aju-pesos" data-pesos="${campo}">${textoPesos(borrador[campo])}</span>
    </label>`;
}

function textoPesos(monto) {
  return Number.isFinite(monto) ? formatoPesos(monto) : '&nbsp;';
}

function textoCuenta() {
  return plural(borrador.productos.length, 'elegido', 'elegidos');
}

function grupoProductos({ categoria, productos }) {
  return `
    <fieldset class="aju-grupo">
      <legend>${escaparHtml(categoria)}</legend>
      ${productos.map((producto) => `
        <label class="aju-check">
          <input type="checkbox" data-producto="${escaparHtml(producto.id)}"
            ${borrador.productos.includes(producto.id) ? 'checked' : ''}>
          <span>${escaparHtml(producto.nombre)}</span>
        </label>`).join('')}
    </fieldset>`;
}

function filasRangos() {
  if (borrador.productos.length === 0) return '<p class="texto-suave">Primero elige productos habituales.</p>';
  return borrador.productos.map((id) => {
    const nombre = escaparHtml(nombreProducto(id));
    const campo = (extremo, texto) => `
      <input type="text" inputmode="numeric" maxlength="6" data-rango="${escaparHtml(id)}" data-extremo="${extremo}"
        value="${numeroATexto(borrador.rangos[id]?.[extremo])}" placeholder="${texto}" aria-label="${nombre}: ${texto} de unidades">`;
    return `<div class="aju-rango"><span class="aju-nombre">${nombre}</span>${campo('min', 'mín.')}${campo('max', 'máx.')}</div>`;
  }).join('');
}

// Explica qué pasa con los eventos al cambiar el nombre. Vacío si no afecta a ninguno.
function textoRenombrar() {
  const cuantos = eventosQueSeSeparan(borrador.nombreOriginal, borrador.nombre, eventos);
  if (cuantos === 0) return '';
  return `${plural(cuantos, 'evento va', 'eventos van')} a quedar con el nombre antiguo
    ("${escaparHtml(borrador.nombreOriginal)}"), y el historial de este tipo vuelve a partir de cero.`;
}

function avisoNombre() {
  const texto = textoRenombrar();
  return texto ? `<p class="aju-aviso">${texto}</p>` : '';
}

// Tipo listo para guardar, sin los datos que solo usa el formulario.
// Se guardan los rangos de los productos elegidos que tengan algo escrito.
function tipoDelBorrador() {
  const { indice, nombreOriginal, borrados, ...tipo } = borrador;
  const conAlgo = ([id, { min, max }]) => tipo.productos.includes(id) && !(Number.isNaN(min) && Number.isNaN(max));
  return {
    ...tipo,
    nombre: tipo.nombre.trim(),
    rangos: Object.fromEntries(Object.entries(tipo.rangos).filter(conAlgo)),
  };
}

async function guardarTipo(nombreConfirmado = false) {
  const tipo = tipoDelBorrador();
  const tipos = negocioActual().tiposEvento;
  const problemas = revisarTipo(tipo, tipos.filter((_, i) => i !== borrador.indice), nombreProducto);
  if (problemas.length > 0) { mostrarErrores(problemas); return; }
  if (!nombreConfirmado && textoRenombrar()) { pedirConfirmacion('renombrar'); return; }

  const nuevos = borrador.indice === null ? [...tipos, tipo] : tipos.map((t, i) => (i === borrador.indice ? tipo : t));
  await aplicarNegocio({ ...negocioActual(), tiposEvento: nuevos }, `✓ Guardado: ${tipo.nombre}`);
  volver();
}

function zonaEliminar() {
  if (confirmar !== 'eliminar') {
    return '<button type="button" class="boton aju-boton-borrar" data-accion="pedir-eliminar">Eliminar tipo de evento</button>';
  }
  const nombre = borrador.nombreOriginal;
  const motivo = motivoParaNoEliminar(nombre, negocioActual().tiposEvento, eventos);
  if (motivo) {
    return `
      <div class="aju-confirmar" role="alert">
        <p>${escaparHtml(motivo)}</p>
        <button type="button" class="boton boton-secundario aju-ancho" data-accion="cancelar-confirmacion">Entendido</button>
      </div>`;
  }
  return cajaConfirmar(`¿Eliminar "${escaparHtml(nombre)}"? No se puede deshacer.`, 'confirmar-eliminar', 'Sí, eliminar');
}

async function eliminarTipo() {
  // Se leen los eventos de nuevo, por si se creó uno de este tipo en otra ventana.
  eventos = eventosQueCuentan(await leerEventos(), eventosPasados, usandoCuenta());
  const actual = negocioActual();
  if (motivoParaNoEliminar(borrador.nombreOriginal, actual.tiposEvento, eventos)) { dibujar(); return; }
  const tiposEvento = actual.tiposEvento.filter((_, i) => i !== borrador.indice);
  await aplicarNegocio({ ...actual, tiposEvento }, `✓ Eliminado: ${borrador.nombreOriginal}`);
  volver();
}

// ---------- Vista: contraseña ----------
// Lo escrito queda solo en los campos de la pantalla: nunca pasa a las variables de este archivo.

function vistaContrasena() {
  return `
    <section class="tarjeta">
      <h2>${contrasena ? 'Cambiar contraseña' : 'Crear contraseña'}</h2>
      ${camposContrasena()}
    </section>
    <div class="aju-botones aju-acciones">
      <button type="button" class="boton" data-accion="guardar-contrasena">Guardar</button>
      <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
    </div>`;
}

function camposContrasena() {
  const campo = (id, etiqueta, autocompletar) => `
    <label class="aju-campo">${etiqueta}
      <input type="password" data-contrasena="${id}" autocomplete="${autocompletar}" maxlength="64">
    </label>`;
  return `
    ${contrasena ? campo('actual', 'Contraseña actual', 'current-password') : ''}
    ${campo('nueva', `Contraseña nueva (mínimo ${MINIMO_CONTRASENA} caracteres)`, 'new-password')}
    ${campo('repetida', 'Escríbela otra vez', 'new-password')}
    <div data-errores-contrasena></div>`;
}

// Revisa lo escrito. Devuelve { problemas } o { nueva: { sal, hash } }.
async function prepararContrasena() {
  const escrito = (id) => raiz.querySelector(`[data-contrasena="${id}"]`)?.value ?? '';
  const [actual, nueva, repetida] = [escrito('actual'), escrito('nueva'), escrito('repetida')];
  // Se lee de nuevo, por si se cambió en otra ventana.
  const guardada = await leerContrasena();
  if (guardada && !(await revisarContrasena(actual, guardada))) {
    return { problemas: ['La contraseña actual no es correcta.'] };
  }
  const problemas = revisarContrasenaNueva(nueva, repetida);
  return problemas.length > 0 ? { problemas } : { nueva: await crearContrasena(nueva) };
}

// Muestra los problemas sin redibujar, para no borrar lo que se escribió.
function mostrarErroresContrasena(problemas) {
  const zona = raiz.querySelector('[data-errores-contrasena]');
  zona.innerHTML = `<p class="aju-aviso" role="alert">${problemas.map(escaparHtml).join('<br>')}</p>`;
}

async function guardarNuevaContrasena() {
  const { problemas, nueva } = await prepararContrasena();
  if (problemas) { mostrarErroresContrasena(problemas); return; }
  const cambio = contrasena !== null;
  await guardarContrasena(nueva);
  contrasena = nueva;
  mensaje = cambio ? '✓ Contraseña cambiada' : '✓ Contraseña creada';
  irA('resumen');
}

// ---------- Vista: asistente ----------

function abrirAsistente() {
  asistente = { paso: 0, negocio: structuredClone(negocio), base: structuredClone(negocio) };
  llenarCampos(asistente.negocio);
  mensaje = '';
  irA('asistente');
}

function vistaAsistente() {
  const { paso } = asistente;
  const ultimo = paso === PASOS.length - 1;
  const cuerpos = [pasoNegocio, pasoTipos, pasoMenu, pasoBodega, pasoContrasena];
  return `
    ${cajaMensaje()}
    <p class="aju-progreso">Paso ${paso + 1} de ${PASOS.length}</p>
    <progress class="aju-barra" value="${paso + 1}" max="${PASOS.length}" aria-label="Avance del asistente"></progress>
    <section class="tarjeta">
      <h2>${PASOS[paso]}</h2>
      ${cuerpos[paso]()}
    </section>
    ${cajaErrores()}
    <div class="aju-botones aju-acciones">
      ${paso > 0 ? '<button type="button" class="boton boton-secundario" data-accion="paso-atras">Atrás</button>' : ''}
      <button type="button" class="boton" data-accion="${ultimo ? 'terminar' : 'paso-siguiente'}">${ultimo ? 'Terminar' : 'Siguiente'}</button>
    </div>
    <button type="button" class="aju-saltar" data-accion="saltar">Saltar el asistente</button>
    <p class="texto-suave aju-nota">Al saltar se guarda lo que ya aceptaste. Lo escrito a medias en este paso no se guarda.
      Todo se puede cambiar después en Ajustes.</p>
    ${usandoCuenta() ? tarjetaCuenta() : ''}`;
}

function pasoNegocio() {
  return `
    <div data-zona-entrar>${botonYaTengoCuenta()}</div>
    <p class="texto-suave">Partimos con lo que ya hay en la app. Cámbialo por lo tuyo.</p>
    ${camposNegocio()}`;
}

function pasoTipos() {
  return `
    <p class="texto-suave">¿En qué eventos vendes? Toca uno para cambiar cuánto vendes y qué productos llevas.</p>
    ${listaTipos()}`;
}

function pasoMenu() {
  return `
    <p>Tu menú tiene <strong>${plural(menu.productos.length, 'producto', 'productos')}</strong>.</p>
    <p class="texto-suave">Las recetas y los precios se cambian en Menú. Cuando vuelvas a Ajustes, sigues en este paso.</p>
    <a class="boton boton-secundario aju-ancho aju-enlace" href="#menu">Ir al Menú</a>`;
}

function pasoBodega() {
  const conStock = menu.insumos.filter((insumo) => bodega[insumo.id] > 0).length;
  return `
    <p>Hay stock anotado de <strong>${conStock} de ${plural(menu.insumos.length, 'insumo', 'insumos')}</strong>.</p>
    <p class="texto-suave">Es opcional. Lo que tienes guardado se anota en Inventario. Cuando vuelvas a Ajustes,
      sigues en este paso.</p>
    <a class="boton boton-secundario aju-ancho aju-enlace" href="#inventario">Ir a Inventario</a>`;
}

function pasoContrasena() {
  if (!sePuedeUsarContrasena()) return avisoHonesto() + avisoSinCifrado();
  return `
    <p>${contrasena ? 'Ya tienes una contraseña. Para dejarla igual, no escribas nada.'
      : 'Crea la contraseña del modo dueño. Si prefieres hacerlo después, deja los campos en blanco.'}</p>
    ${avisoHonesto()}
    ${camposContrasena()}
    ${ayudaOlvido()}`;
}

function cambiarPaso(cambio) {
  mensaje = '';
  asistente.paso += cambio;
  irA('asistente');
}

function pasoSiguiente() {
  if (asistente.paso === 0) {
    const nuevo = negocioConCampos();
    const problemas = revisarDatosNegocio(nuevo);
    if (problemas.length > 0) { mostrarErrores(problemas); return; }
    asistente.negocio = nuevo;
  }
  cambiarPaso(1);
}

// La contraseña se revisa primero: si tiene un problema, todavía no se guarda nada.
async function terminarAsistente() {
  const escribioAlgo = [...raiz.querySelectorAll('[data-contrasena]')].some((campo) => campo.value !== '');
  if (!escribioAlgo) { await cerrarAsistente('✓ Configuración guardada'); return; }
  const { problemas, nueva } = await prepararContrasena();
  if (problemas) { mostrarErroresContrasena(problemas); return; }
  await guardarContrasena(nueva);
  contrasena = nueva;
  await cerrarAsistente('✓ Configuración y contraseña guardadas');
}

async function cerrarAsistente(texto) {
  await guardarNegocio(asistente.negocio, asistente.base);
  negocio = asistente.negocio;
  asistente = null;
  mensaje = texto;
  irA('resumen');
}

// ---------- Eventos de la pantalla ----------

const ACCIONES = {
  'abrir-cuenta': () => { mensaje = ''; irA('cuenta'); },
  'entrar-google': porDetras(() => entrar(iniciarSesionConGoogle)),
  'entrar-correo': porDetras(() => entrarConCorreo(iniciarSesionConCorreo)),
  'olvide-cuenta': porDetras(olvideContrasenaCuenta),
  'crear-cuenta': porDetras(() => entrarConCorreo(crearCuentaConCorreo)),
  'pedir-salir': pedirSalir,
  'enviar-verificacion': pedirVerificacion,
  'confirmar-salir': salir,
  'subir-datos': subirDatos,
  'no-subir': () => { subidaRechazada = true; return mostrar(contenedor); },
  reintentar: () => { volverAEsperar(); mostrar(contenedor); },
  'editar-negocio': () => { mensaje = ''; llenarCampos(negocio); irA('negocio'); },
  'guardar-negocio': guardarDatosNegocio,
  'nuevo-tipo': () => abrirTipo(null),
  'editar-tipo': (boton) => abrirTipo(Number(boton.dataset.indice)),
  'guardar-tipo': () => guardarTipo(),
  'confirmar-renombrar': () => guardarTipo(true),
  'pedir-eliminar': () => pedirConfirmacion('eliminar'),
  'confirmar-eliminar': eliminarTipo,
  'cancelar-confirmacion': () => { confirmar = null; dibujar(); },
  'abrir-contrasena': () => { mensaje = ''; irA('contrasena'); },
  'guardar-contrasena': guardarNuevaContrasena,
  'pedir-operacion': () => { mensaje = ''; pedirConfirmacion('operacion'); },
  'confirmar-operacion': pasarAOperacion,
  'abrir-asistente': abrirAsistente,
  'paso-atras': () => cambiarPaso(-1),
  'paso-siguiente': pasoSiguiente,
  terminar: terminarAsistente,
  saltar: () => cerrarAsistente('✓ Listo. Puedes completar lo que falte cuando quieras.'),
  volver: () => { mensaje = ''; volver(); },
};

async function alHacerClic(evento) {
  const boton = evento.target.closest('[data-accion]');
  if (!boton || ocupado) return;
  ocupado = true;
  try {
    await ACCIONES[boton.dataset.accion](boton);
  } catch (error) {
    console.error('Error en Ajustes:', error);
    mostrarErrorGeneral();
  } finally {
    ocupado = false;
  }
}

// Ej.: el navegador no tiene espacio o no deja guardar.
function mostrarErrorGeneral() {
  raiz.querySelector('[data-error-general]')?.remove();
  raiz.insertAdjacentHTML('afterbegin',
    '<p class="aju-aviso" role="alert" data-error-general>No se pudo completar. Revisa que el navegador permita guardar datos.</p>');
  contenedor.scrollTop = 0;
}

function alEscribir(evento) {
  const campo = evento.target;
  const { negocio: campoNegocio, tipo, ventas, rango, extremo } = campo.dataset;
  if (campoNegocio) campos[campoNegocio] = campo.value;
  else if (tipo) {
    borrador[tipo] = campo.value;
    raiz.querySelector('[data-aviso-nombre]').innerHTML = avisoNombre();
  } else if (ventas) {
    campo.value = limpiarEntero(campo.value);   // solo números enteros
    borrador[ventas] = aNumero(campo.value);
    raiz.querySelector(`[data-pesos="${ventas}"]`).innerHTML = textoPesos(borrador[ventas]);
  } else if (rango) {
    campo.value = limpiarEntero(campo.value);
    borrador.rangos[rango] = { min: NaN, max: NaN, ...borrador.rangos[rango], [extremo]: aNumero(campo.value) };
  }
}

function alCambiar(evento) {
  const { producto } = evento.target.dataset;
  if (!producto) return;
  if (evento.target.checked) borrador.productos.push(producto);
  else borrador.productos = borrador.productos.filter((id) => id !== producto);
  raiz.querySelector('[data-cuenta]').textContent = textoCuenta();
  raiz.querySelector('[data-rangos]').innerHTML = filasRangos();
}

// ---------- Estilos (solo de Ajustes, para no tocar css/estilos.css, que es compartido) ----------
// Se usa minmax(0, 1fr) y min-width: 0 para que nada se salga en celulares de 320 px.

const ESTILOS = `
  .aju {
    --aju-rojo: #b42318;
    --aju-rojo-fondo: #fff5f5;
    --aju-rojo-borde: #f1aeb5;
    --aju-verde: #1e5631;
    --aju-verde-fondo: #e6f4ea;
    overflow-wrap: anywhere;
  }
  .aju-mensaje {
    margin: 0 0 var(--espacio); padding: 10px 14px; border-radius: var(--radio);
    background: var(--aju-verde-fondo); color: var(--aju-verde); font-weight: 600;
  }
  .aju .aju-aviso {
    margin: 0 0 12px; padding: 10px 12px; border: 1px solid var(--aju-rojo-borde); border-radius: 8px;
    background: var(--aju-rojo-fondo); color: var(--aju-rojo); font-size: 0.9rem;
  }
  .aju-botones { display: flex; flex-wrap: wrap; gap: 8px; }
  .aju-botones .boton { flex: 1 1 120px; min-width: 0; }
  .aju-acciones { margin-bottom: var(--espacio); }
  .boton.aju-ancho { width: 100%; padding: 8px 12px; text-align: center; }
  .aju-cuenta { font-size: 0.85rem; font-weight: 400; }
  .aju code { font-size: 0.9em; }
  .aju-separador { text-align: center; }
  .aju .aju-ya-tengo { margin-bottom: 12px; }
  .aju .aju-separador { margin: 10px 0; }
  .aju-subida {
    margin-bottom: 12px; padding: 12px; border: 2px solid var(--color-principal); border-radius: var(--radio);
    background: var(--color-principal-suave);
  }
  .aju-subida ul { margin-bottom: 8px; }
  .aju-subida .boton-secundario { background: #fff; }
  .aju-subida .boton { padding: 8px 12px; }
  .boton:disabled { opacity: 0.6; }

  /* Lista de tipos de evento */
  .tarjeta .aju-lista { list-style: none; margin: 0 0 12px; padding: 0; }
  .aju-lista li + li { border-top: 1px solid var(--color-borde); }
  .aju-fila {
    display: block; width: 100%; min-height: 48px; padding: 10px 2px; border: none; background: none;
    font: inherit; color: inherit; text-align: left; cursor: pointer;
  }
  .aju-fila:active { background: var(--color-principal-suave); }
  .aju-fila:focus-visible { outline: 3px solid var(--color-principal-oscuro); outline-offset: 2px; }
  .aju-nombre { font-weight: 600; min-width: 0; }
  .aju-detalle { display: block; font-size: 0.85rem; color: var(--color-texto-suave); }

  /* Formularios */
  .aju-campo { display: block; margin-bottom: 12px; font-size: 0.9rem; font-weight: 600; }
  .aju-campo input, .aju-rango input {
    display: block; width: 100%; min-width: 0; min-height: 44px; margin-top: 4px; padding: 8px 10px;
    border: 1px solid var(--color-borde); border-radius: 8px; background: #fff;
    font: inherit; font-size: 1rem; font-weight: 400; color: inherit;
  }
  .aju-dos-campos { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: end; }
  .tarjeta .aju-subtitulo { margin: 4px 0 8px; font-weight: 600; }
  .aju-pesos { display: block; margin-top: 2px; font-size: 0.85rem; font-weight: 400; color: var(--color-texto-suave); }
  .aju-grupo { min-width: 0; margin: 0 0 8px; padding: 0; border: none; }
  .aju-grupo legend { padding: 6px 0 2px; font-weight: 700; color: var(--color-principal-oscuro); }
  .aju-check { display: flex; gap: 10px; align-items: center; min-height: 44px; cursor: pointer; }
  .aju-check input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--color-principal); }
  .aju-check span { min-width: 0; }
  .aju-rango {
    display: grid; grid-template-columns: minmax(0, 1fr) 64px 64px; gap: 6px; align-items: center;
    padding: 6px 0; border-top: 1px solid var(--color-borde); font-size: 0.95rem;
  }
  .aju-rango input { margin: 0; text-align: right; }

  /* Secciones que se abren */
  .aju-detalles { margin-top: 8px; }
  .aju-detalles summary { padding: 10px 0; font-weight: 600; color: var(--color-principal-oscuro); cursor: pointer; }
  .aju-avanzado { margin: 0; }

  /* Asistente */
  .aju-progreso { margin: 0 0 4px; font-weight: 600; }
  .aju-barra { display: block; width: 100%; height: 8px; margin-bottom: var(--espacio); accent-color: var(--color-principal); }
  .aju-saltar {
    display: block; width: 100%; min-height: 44px; border: none; background: none;
    font: inherit; font-weight: 600; color: var(--color-principal-oscuro); text-decoration: underline; cursor: pointer;
  }
  .aju-nota { margin: 0; font-size: 0.85rem; text-align: center; }

  /* Errores y confirmaciones */
  .aju-con-errores { border-color: var(--aju-rojo-borde); background: var(--aju-rojo-fondo); }
  .aju-con-errores h2 { color: var(--aju-rojo); }
  .aju-confirmar {
    padding: 12px; border: 2px solid var(--aju-rojo-borde); border-radius: var(--radio); background: var(--aju-rojo-fondo);
  }
  .aju-confirmar p { font-weight: 600; }
  .aju-borrar-copia { display: flex; gap: 10px; align-items: center; min-height: 44px; margin-top: 8px; font-weight: 400; }
  .aju-borrar-copia input { flex: none; width: 22px; height: 22px; accent-color: var(--aju-rojo); }
  .boton.aju-peligro { background: var(--aju-rojo); }
  .boton.aju-boton-borrar { width: 100%; background: var(--aju-rojo-fondo); color: var(--aju-rojo); }
`;
