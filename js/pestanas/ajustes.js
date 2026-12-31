// Apartado Ajustes: negocio, tipos de evento, cuenta, contraseña del dueño y preguntas frecuentes.
// Responsable: Persona 1 (Simon).
//
// Es una lista corta de opciones (listaDeAjustes); cada una abre su vista. En celular se ve la lista o la
// vista; en computador, la lista a la izquierda y la vista a la derecha.
//
// Vistas:
// - resumen:    la lista. En computador, al lado se ve la cuenta.
// - miCuenta:   con qué cuenta se entró, y cerrar sesión.
// - tipos:      los tipos de evento.
// - preguntas:  todas las explicaciones de js/ayuda.js.
// - negocio:    formulario con nombre, comuna y horario habitual.
// - tipo:       formulario de un tipo de evento (nuevo o existente).
// - contrasena: crear o cambiar la contraseña.
// - olvide:     crear otra si se olvidó (olvide-contrasena.js).
// - cuenta:     entrar o crear la cuenta del dueño en Firebase.
// - asistente:  los 5 pasos de la configuración inicial. Aparece solo la primera vez.
// Las revisiones están en js/logica/ajustes.js; leer y guardar, en ajustes-datos.js.

import {
  existeNegocio, leerNegocio, guardarNegocio, leerContrasena, guardarContrasena, leerModo, guardarModo,
  revisarSubida, subirDatosDelNavegador,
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
import { AYUDA, NOMBRES } from '../ayuda.js';
import { mostrarOlvide } from './olvide-contrasena.js';
import { icono } from '../iconos.js';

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
let confirmar = null;       // 'renombrar', 'eliminar' o 'salir' mientras se pide confirmación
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
  resumen: tarjetaCuenta,
  miCuenta: tarjetaCuenta,
  tipos: vistaTipos,
  preguntas: vistaPreguntas,
  negocio: vistaNegocio,
  tipo: vistaTipo,
  contrasena: vistaContrasena,
  olvide: () => '<section class="tarjeta"><div data-zona-olvide></div></section>',
  cuenta: vistaCuenta,
  asistente: vistaAsistente,
  sinDatos: vistaSinDatos,
};

// Vuelve a dibujar la vista, dejando abiertas las secciones que ya lo estaban.
function dibujar() {
  const abiertas = [...raiz.querySelectorAll('details[data-seccion][open]')].map((d) => d.dataset.seccion);
  raiz.innerHTML = conLista() ? conListaAlLado(VISTAS[vista]()) : `<div class="aju-al-centro">${VISTAS[vista]()}</div>`;
  for (const seccion of raiz.querySelectorAll('details[data-seccion]')) {
    if (abiertas.includes(seccion.dataset.seccion)) seccion.open = true;
  }
}

// ---------- Ayudantes ----------

// El negocio que se está cambiando: la copia del asistente, o el guardado.
function negocioActual() {
  return asistente ? asistente.negocio : negocio;
}

// Después de guardar o cancelar: al asistente si está abierto; desde un tipo, a los tipos; si no, a la lista.
function volver() {
  if (asistente) irA('asistente');
  else irA({ tipo: 'tipos', olvide: 'contrasena' }[vista] ?? 'resumen');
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
  return mensaje ? `<p class="mensaje" role="status">${escaparHtml(mensaje)}</p>` : '';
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
    <div class="acciones-fijas">
      <button type="button" class="boton" data-accion="${accionGuardar}">${asistente ? 'Listo' : 'Guardar'}</button>
      <button type="button" class="boton boton-secundario" data-accion="volver">Cancelar</button>
    </div>`;
}

// ---------- La lista de opciones ----------

// El asistente y el error al leer los datos usan toda la pantalla.
const conLista = () => !asistente && vista !== 'sinDatos';

function conListaAlLado(cuerpo) {
  const enLista = vista === 'resumen';
  return `
    ${cajaMensaje()}
    ${enLista && usuarioActual() && hayQueOfrecerSubida() ? cajaSubida() : ''}
    <div class="aju-partes ${enLista ? 'aju-en-lista' : ''}">
      <div class="aju-opciones">${listaDeAjustes()}</div>
      <div class="aju-vista">
        ${enLista ? '' : `<button type="button" class="boton-texto aju-solo-chico" data-accion="volver">${icono('vuelve')}${{ tipo: 'Tipos de evento', olvide: 'Contraseña' }[vista] ?? 'Ajustes'}</button>`}
        ${cuerpo}
      </div>
    </div>`;
}

function opcion({ accion, dibujo, color, nombre, detalle, vistas = [] }) {
  return `
    <li><button type="button" class="fila" data-accion="${accion}" ${vistas.includes(vista) ? 'aria-current="true"' : ''}>
      <span class="cuadro" style="--fondo: var(--color-${color})">${icono(dibujo)}</span>
      <span class="fila-texto"><strong>${nombre}</strong><small>${detalle}</small></span>${icono('sigue')}</button></li>`;
}

function listaDeAjustes() {
  const tipos = negocio.tiposEvento.map((tipo) => tipo.nombre).join(', ');
  return `
    <section class="tarjeta"><h2>Tu negocio</h2><ul class="lista">
      ${opcion({ accion: 'editar-negocio', dibujo: 'negocio', color: 'principal', nombre: 'Negocio', vistas: ['negocio'],
        detalle: escaparHtml([negocio.nombre, negocio.comuna].filter(Boolean).join(' · ')) })}
      ${opcion({ accion: 'ver-tipos', dibujo: 'calendario', color: 'azul', nombre: 'Tipos de evento', vistas: ['tipos', 'tipo'],
        detalle: escaparHtml(tipos) || 'Todavía no hay' })}
    </ul></section>
    <section class="tarjeta"><h2>Tu cuenta</h2><ul class="lista">
      ${opcion({ accion: 'ver-cuenta', dibujo: 'persona', color: 'carbon', nombre: 'Cuenta', vistas: ['resumen', 'miCuenta', 'cuenta'],
        detalle: `<span data-zona-estado>${estadoDeLaCuenta()}</span>` })}
      ${opcion({ accion: 'abrir-contrasena', dibujo: 'candado', color: 'cafe', nombre: 'Contraseña del dueño', vistas: ['contrasena', 'olvide'],
        detalle: contrasena ? 'Creada' : 'Todavía no la creas' })}
    </ul></section>
    <section class="tarjeta"><h2>Ayuda</h2><ul class="lista">
      ${opcion({ accion: 'ver-preguntas', dibujo: 'ayuda', color: 'principal', nombre: 'Preguntas frecuentes', vistas: ['preguntas'], detalle: 'Todo explicado en un lugar' })}
      ${opcion({ accion: 'abrir-asistente', dibujo: 'varita', color: 'azul', nombre: 'Asistente', detalle: 'Configura tu negocio paso a paso' })}
    </ul></section>`;
}

function estadoDeLaCuenta() {
  if (firebase === 'sin-configurar') return 'Solo en este navegador';
  if (firebase === 'conectando') return 'Conectando…';
  if (firebase !== 'listo') return '<span class="mal">Sin conexión</span>';
  const usuario = usuarioActual();
  if (!usuario) return 'Entrar o crear cuenta';
  return `${escaparHtml(usuario.correo ?? 'Sesión iniciada')}${usuario.verificado === false ? ' · falta confirmar tu correo' : ''}`;
}

// ---------- Vista: preguntas frecuentes ----------

function vistaPreguntas() {
  return Object.entries(AYUDA).map(([pantalla, preguntas]) => `
    <section class="tarjeta"><h2>${NOMBRES[pantalla]}</h2>
      ${preguntas.map(({ pregunta, respuesta }) => `<details class="aju-pregunta"><summary>${pregunta}</summary><p>${respuesta}</p></details>`).join('')}
    </section>`).join('');
}

// ---------- Vista: tipos de evento ----------

function vistaTipos() {
  return `<section class="tarjeta"><h2>Tipos de evento</h2>${listaTipos()}</section>`;
}

function listaTipos() {
  return `
    <ul class="lista">
      ${negocioActual().tiposEvento.map((tipo, indice) => `
        <li><button type="button" class="fila" data-accion="editar-tipo" data-indice="${indice}">
          <span class="fila-texto"><strong>${escaparHtml(tipo.nombre)}</strong>
            <small>Vendes ${formatoPesos(tipo.ventasMin)} a ${formatoPesos(tipo.ventasMax)} · ${plural(tipo.productos?.length ?? 0, 'producto', 'productos')}</small></span>
          ${icono('sigue')}</button></li>`).join('')}
    </ul>
    <button type="button" class="boton boton-secundario ancho aju-agregar" data-accion="nuevo-tipo">${icono('mas')}Agregar tipo de evento</button>`;
}

function avisoSinCifrado() {
  return `
    <p class="aju-aviso">En esta dirección el navegador no permite crear ni revisar contraseñas. Abre la app desde
      una dirección que empiece con <strong>https://</strong>, o con <strong>localhost</strong> en el computador.</p>`;
}

// Sin una cuenta no hay cómo confirmar quién es el dueño: mejor saberlo antes de olvidarla.
function avisoRecuperar() {
  if (usandoCuenta()) return '';
  return `<p class="mensaje ojo">Entra con tu cuenta para poder recuperarla si la olvidas.
    ${asistente ? '' : '<button type="button" class="boton-texto" data-accion="ver-cuenta">Entrar</button>'}</p>`;
}

function abrirOlvide() {
  mensaje = '';
  irA('olvide');
  mostrarOlvide(raiz.querySelector('[data-zona-olvide]'), {
    alCancelar: () => irA('contrasena'),
    alTerminar: (nueva) => {
      contrasena = nueva;
      mensaje = '✓ Contraseña cambiada';
      irA('resumen');
    },
  });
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
  if (['resumen', 'miCuenta'].includes(vista) && usandoCuenta() !== conCuenta) mostrar(contenedor);
  else actualizarCuenta();
}

// Cambia solo la parte de la cuenta, sin tocar lo que se esté escribiendo en el resto.
function actualizarCuenta() {
  const tarjeta = raiz.querySelector('[data-zona-cuenta]');
  if (tarjeta) tarjeta.innerHTML = cuerpoCuenta();
  const estado = raiz.querySelector('[data-zona-estado]');
  if (estado) estado.innerHTML = estadoDeLaCuenta();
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
      <h2>Cuenta</h2>
      <div data-zona-cuenta>${cuerpoCuenta()}</div>
    </section>`;
}

function cuerpoCuenta() {
  if (firebase === 'sin-configurar') {
    return '<p class="texto-suave">Falta la configuración de Firebase: los datos se guardan solo en este navegador.</p>';
  }
  if (firebase === 'conectando') {
    return `<p class="texto-suave">Conectando con tu cuenta…${usandoCuenta() ? ' Mientras tanto ves la copia de este dispositivo.' : ''}</p>`;
  }
  if (firebase !== 'listo') {
    return `<p class="aju-aviso">${escaparHtml(firebase)}</p>
      <button type="button" class="boton boton-secundario aju-ancho" data-accion="reintentar">Reintentar</button>`;
  }
  const usuario = usuarioActual();
  if (!usuario) {
    return `<p class="texto-suave">Tus datos están solo en este navegador. Con una cuenta los ves en todos tus dispositivos.</p>
      <button type="button" class="boton aju-ancho" data-accion="abrir-cuenta">Entrar o crear cuenta</button>`;
  }
  return `
    <p class="aju-texto">Entraste como <strong>${escaparHtml(usuario.correo ?? 'dueño')}</strong></p>
    ${usuario.verificado === false ? avisoSinVerificar() : ''}
    ${eventosEnCuenta() ? '' : '<p class="texto-suave">Los eventos y las ventas todavía quedan solo en este dispositivo.</p>'}
    ${vista !== 'resumen' && hayQueOfrecerSubida() ? cajaSubida() : ''}
    ${confirmar === 'salir'
      ? cajaConfirmar(textoSalir(), 'confirmar-salir', 'Sí, cerrar sesión')
      : '<button type="button" class="boton boton-secundario aju-ancho" data-accion="pedir-salir">Cerrar sesión</button>'}`;
}

// Sin confirmar el correo la cuenta funciona igual. Sirve para no equivocarse de correo: si está mal escrito, no
// se podría recuperar la contraseña.
function avisoSinVerificar() {
  return `
    <p class="aju-sin-verificar">Falta confirmar tu correo.
      <button type="button" class="boton-texto" data-accion="enviar-verificacion">Enviarme el enlace</button></p>`;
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
          <p>En este navegador hay datos que le faltan. ¿Los subo?</p>`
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
      <button type="button" class="boton-texto" data-accion="olvide-cuenta">Olvidé mi contraseña</button>
      <p class="texto-suave">Para crear una cuenta, usa al menos ${MINIMO_CLAVE_CUENTA} caracteres.</p>
      <div data-errores-cuenta aria-live="polite"></div>
      <div class="aju-botones">
        <button type="button" class="boton" data-accion="entrar-correo">Entrar</button>
        <button type="button" class="boton boton-secundario" data-accion="crear-cuenta">Crear cuenta</button>
      </div>
    </section>
    ${asistente ? '<button type="button" class="boton boton-secundario ancho" data-accion="volver">Cancelar</button>' : ''}`;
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
  if (zona.isConnected || ['resumen', 'miCuenta'].includes(vista)) await reabrir();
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
      <h2>Negocio</h2>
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
      <p class="aju-subtitulo">¿Cuánto vendes en un evento de este tipo?</p>
      <div class="aju-dos-campos">
        ${campoVentas('ventasMin', 'En uno flojo')}
        ${campoVentas('ventasMax', 'En uno muy bueno')}
      </div>
    </section>

    <section class="tarjeta">
      <div class="cabecera"><h2>Productos habituales</h2>
        ${menu.productos.length > 0 ? `<button type="button" class="boton-texto" data-accion="todos-productos">${textoMarcarTodo()}</button>` : ''}</div>
      <p class="texto-suave" data-cuantos>${textoCuenta()}</p>
      ${b.borrados > 0 ? `<p class="aju-aviso">${plural(b.borrados, 'producto ya no está', 'productos ya no están')}
        en el Menú: al guardar se quita${b.borrados === 1 ? '' : 'n'} de esta lista.</p>` : ''}
      ${agruparPorCategoria(menu.productos).map(grupoProductos).join('')}
    </section>

    <section class="tarjeta">
      <details class="aju-detalles aju-avanzado" data-seccion="rangos">
        <summary>Cuántas unidades de cada uno (opcional)</summary>
        <div data-rangos>${filasRangos()}</div>
      </details>
    </section>

    ${cajaErrores()}
    ${confirmar === 'renombrar'
      ? `<section class="tarjeta">${cajaConfirmar(`${textoRenombrar()} ¿Cambiar el nombre igual?`,
        'confirmar-renombrar', 'Sí, cambiar nombre')}</section>`
      : `${b.indice === null ? '' : zonaEliminar()}${botonesFormulario('guardar-tipo')}`}`;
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

const todosElegidos = () => menu.productos.every(({ id }) => borrador.productos.includes(id));
const textoMarcarTodo = () => (todosElegidos() ? 'Quitar todo' : 'Marcar todo');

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
      <h2>${contrasena ? 'Cambiar la contraseña del dueño' : 'Crear la contraseña del dueño'}</h2>
      ${sePuedeUsarContrasena() ? camposContrasena() : avisoSinCifrado()}
      ${contrasena ? '<button type="button" class="boton-texto" data-accion="abrir-olvide">Olvidé mi contraseña</button>' : ''}
      <p class="texto-suave">La pide el botón Dueño para salir de Caja y Cocina.</p>
      ${avisoRecuperar()}
    </section>
    <div class="aju-botones aju-acciones" ${sePuedeUsarContrasena() ? '' : 'hidden'}>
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
    <div class="cabecera aju-progreso"><h2>Configura tu negocio</h2><span>Paso ${paso + 1} de ${PASOS.length}</span></div>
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
    <button type="button" class="aju-saltar" data-accion="saltar">Saltar y configurar después</button>
    ${usandoCuenta() ? tarjetaCuenta() : ''}`;
}

function pasoNegocio() {
  return `
    <div data-zona-entrar>${botonYaTengoCuenta()}</div>
    ${camposNegocio()}`;
}

function pasoTipos() {
  return `
    <p class="texto-suave">¿En qué eventos vendes? Toca uno para cambiarlo.</p>
    ${listaTipos()}`;
}

function pasoMenu() {
  return `
    <p>Tu menú tiene <strong>${plural(menu.productos.length, 'producto', 'productos')}</strong>.</p>
    <p class="texto-suave">Cuando vuelvas a Ajustes, sigues en este paso.</p>
    <a class="boton boton-secundario aju-ancho aju-enlace" href="#menu">Ir al Menú</a>`;
}

function pasoBodega() {
  const conStock = menu.insumos.filter((insumo) => bodega[insumo.id] > 0).length;
  return `
    <p>Hay stock anotado de <strong>${conStock} de ${plural(menu.insumos.length, 'insumo', 'insumos')}</strong>.</p>
    <p class="texto-suave">Es opcional. Cuando vuelvas a Ajustes, sigues en este paso.</p>
    <a class="boton boton-secundario aju-ancho aju-enlace" href="#inventario" data-inventario="bodega">Ir a Inventario</a>`;
}

function pasoContrasena() {
  if (!sePuedeUsarContrasena()) return avisoSinCifrado();
  return `
    <p>${contrasena ? 'Ya tienes una. Para dejarla igual, no escribas nada.'
      : 'Para volver al modo dueño desde Caja y Cocina. Si prefieres hacerlo después, déjala en blanco.'}</p>
    ${camposContrasena()}
    ${avisoRecuperar()}`;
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
  'ver-cuenta': () => { mensaje = ''; irA(firebase === 'listo' && !usuarioActual() ? 'cuenta' : 'miCuenta'); },
  'ver-tipos': () => { mensaje = ''; irA('tipos'); },
  'ver-preguntas': () => { mensaje = ''; irA('preguntas'); },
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
  'todos-productos': marcarTodos,
  'pedir-eliminar': () => pedirConfirmacion('eliminar'),
  'confirmar-eliminar': eliminarTipo,
  'cancelar-confirmacion': () => { confirmar = null; dibujar(); },
  'abrir-contrasena': () => { mensaje = ''; irA('contrasena'); },
  'abrir-olvide': abrirOlvide,
  'guardar-contrasena': guardarNuevaContrasena,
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
  alCambiarProductos();
}

function marcarTodos() {
  const todos = menu.productos.map(({ id }) => id);
  borrador.productos = todosElegidos() ? [] : todos;
  for (const casilla of raiz.querySelectorAll('[data-producto]')) casilla.checked = borrador.productos.length > 0;
  alCambiarProductos();
}

function alCambiarProductos() {
  raiz.querySelector('[data-cuantos]').textContent = textoCuenta();
  raiz.querySelector('[data-accion="todos-productos"]').textContent = textoMarcarTodo();
  raiz.querySelector('[data-rangos]').innerHTML = filasRangos();
}

// ---------- Estilos (solo de Ajustes, para no tocar css/estilos.css, que es compartido) ----------
// Se usa minmax(0, 1fr) y min-width: 0 para que nada se salga en celulares de 320 px.

const ESTILOS = `
  .aju {
    --aju-rojo: var(--color-mal);
    --aju-rojo-fondo: var(--color-mal-suave);
    --aju-rojo-borde: #f1aeb5;
    overflow-wrap: anywhere;
  }
  /* Celular: la lista o la vista. Computador: lado a lado */
  .aju-en-lista .aju-vista, .aju-partes:not(.aju-en-lista) .aju-opciones { display: none; }
  .aju .aju-aviso {
    margin: 0 0 12px; padding: 10px 12px; border-radius: 10px;
    background: var(--aju-rojo-fondo); color: var(--aju-rojo); font-size: 0.9rem;
  }
  .aju-botones { display: flex; flex-wrap: wrap; gap: 8px; }
  .aju-botones .boton { flex: 1 1 120px; min-width: 0; }
  .aju-acciones { margin-bottom: var(--espacio); }
  .boton.aju-ancho { width: 100%; padding: 8px 12px; text-align: center; }
  .aju-agregar { margin-top: 10px; }
  .aju code { font-size: 0.9em; }
  .aju .aju-ya-tengo { margin-bottom: 12px; }
  .aju .aju-separador { margin: 10px 0; text-align: center; }
  .aju-sin-verificar { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; }
  .aju-subida {
    margin-bottom: var(--espacio); padding: 14px; border-radius: var(--radio-tarjeta); background: var(--color-principal-suave);
  }
  .aju-subida p { margin: 0 0 8px; }
  .aju-subida ul { margin: 0 0 8px; padding-left: 1.2rem; }
  .aju-subida .boton-secundario { background: #fff; }
  .aju-subida .boton { padding: 8px 12px; }

  /* Formularios */
  .aju-campo { display: block; margin-bottom: 12px; font-size: 0.9rem; font-weight: 600; }
  .aju-campo input, .aju-rango input {
    display: block; width: 100%; min-width: 0; min-height: 46px; margin-top: 5px; padding: 8px 12px;
    border: 1px solid var(--color-borde); border-radius: 10px; background: #fff;
    font: inherit; font-size: 1rem; font-weight: 400; color: inherit;
  }
  :is(.aju-campo, .aju-rango) input:focus-visible { outline: 2px solid var(--color-principal); outline-offset: 1px; }
  .aju-dos-campos { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: end; }
  .tarjeta .aju-subtitulo { margin: 4px 0 8px; font-weight: 600; }
  .aju-pesos { display: block; margin-top: 2px; font-size: 0.85rem; font-weight: 400; color: var(--color-texto-suave); }
  .aju-grupo { min-width: 0; margin: 0 0 8px; padding: 0; border: none; }
  .aju-grupo legend { padding: 6px 0 2px; font-size: 0.85rem; font-weight: 600; color: var(--color-texto-suave); }
  .aju-check { display: flex; gap: 10px; align-items: center; min-height: 44px; cursor: pointer; }
  .aju-check input { flex: none; width: 22px; height: 22px; margin: 0; accent-color: var(--color-principal); }
  .aju-check span { min-width: 0; }
  .aju-nombre { min-width: 0; font-weight: 600; }
  .aju-rango {
    display: grid; grid-template-columns: minmax(0, 1fr) 68px 68px; gap: 6px; align-items: center;
    padding: 6px 0; border-top: 1px solid var(--color-borde); font-size: 0.95rem;
  }
  .aju-rango input { margin: 0; text-align: right; }

  /* Lo que se abre al tocarlo */
  .aju-detalles { margin-top: 8px; }
  .aju-avanzado { margin: 0; }
  :is(.aju-detalles, .aju-pregunta) summary { padding: 10px 0; font-weight: 600; cursor: pointer; }
  .aju-detalles summary { color: var(--color-principal-oscuro); }
  .aju-pregunta + .aju-pregunta { border-top: 1px solid var(--color-borde); }
  .tarjeta .aju-pregunta p { margin: 0 0 12px; color: var(--color-texto-suave); }

  /* Asistente */
  .aju-progreso { margin: 0 0 6px; }
  .aju-progreso h2 { margin: 0; font-size: 1.25rem; }
  .aju-progreso span { color: var(--color-texto-suave); font-size: 0.9rem; font-weight: 600; }
  .aju-barra { display: block; width: 100%; height: 8px; margin-bottom: var(--espacio); accent-color: var(--color-principal); }
  .aju-saltar {
    display: block; width: 100%; min-height: 44px; border: none; background: none;
    font: inherit; font-weight: 600; color: var(--color-principal-oscuro); cursor: pointer;
  }

  /* Errores y confirmaciones */
  .aju-con-errores { border-color: var(--aju-rojo-borde); background: var(--aju-rojo-fondo); }
  .aju-con-errores h2 { color: var(--aju-rojo); }
  .aju-confirmar { padding: 14px; border-radius: var(--radio); background: var(--aju-rojo-fondo); }
  .aju-confirmar p { margin: 0 0 10px; font-weight: 600; }
  .aju-confirmar .boton-secundario { background: #fff; }
  .aju-borrar-copia { display: flex; gap: 10px; align-items: center; min-height: 44px; margin-top: 8px; font-weight: 400; }
  .aju-borrar-copia input { flex: none; width: 22px; height: 22px; accent-color: var(--aju-rojo); }
  .boton.aju-peligro { background: var(--aju-rojo); }
  .boton.aju-boton-borrar { width: 100%; background: var(--aju-rojo-fondo); color: var(--aju-rojo); }

  @media (min-width: 1000px) {
    .aju-partes { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--espacio); align-items: start; }
    .aju-en-lista .aju-vista, .aju-partes:not(.aju-en-lista) .aju-opciones { display: block; }
    .aju-solo-chico { display: none; }
    .aju-opciones .fila[aria-current] strong { color: var(--color-principal-oscuro); }
    .aju .tarjeta { padding: 18px 20px; }
    .aju-al-centro { max-width: 640px; margin: 0 auto; }
  }
`;
