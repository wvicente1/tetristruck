// Leer y guardar los eventos (con su carga, compras, ventas y cierre).
// Responsable: Persona 1 (Simon). js/datos.js los entrega a las pantallas.
//
// - Sin sesión: en el navegador (localStorage), igual que siempre.
// - Con sesión: en la cuenta del dueño, un documento por evento (negocios/{uid}/eventos/{id}). Usa el
//   mismo sincronizador que el menú o la bodega: copia, pendientes y 4 segundos de espera como máximo.
//
// Cómo se juntan los cambios de dos celulares está en combinarEvento (js/logica/cuenta.js). Aquí se
// decide lo más delicado: CON QUÉ SE COMPARA lo que guarda cada pantalla, para saber qué cambió.
// - Calendario, Inventario: leen el evento, lo cambian y lo guardan. Se compara con esa lectura.
// - Caja, Cocina, Cierre: guardan las ventas desde su memoria. Se compara con lo que esa memoria tenía:
//   lo que se leyó al recuperar el evento, o lo último que guardaron. Comparar con una lectura más nueva
//   haría parecer que Caja borró a propósito el "listo" que marcó Cocina en otro celular.

import { sesion, conAviso, olvidarError, avisarTamano, alCambiarUsuario } from './firebase.js';
import { EVENTOS, rutaDeEvento, eventoConIds, errorConCodigo, sonIguales, combinarEvento } from './logica/cuenta.js';
import { sobranteDevueltoAqui } from './logica/stock.js';
import { evento as eventoEnCaja, cajaEvento, ventas, noAtendidos, agotamientos, incidentes } from './pestanas/evento-en-curso.js';   // solo se mira, no se cambia

const CLAVE_EVENTOS = 'tetristruck-eventos';

// ---------- En el navegador (sin sesión) ----------

function leerDelNavegador() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_EVENTOS)) ?? [];
  } catch {
    return [];  // navegador sin espacio para guardar o dato dañado: se parte vacío
  }
}

function escribirEnNavegador(eventos) {
  localStorage.setItem(CLAVE_EVENTOS, JSON.stringify(eventos));
}

function guardarEnNavegador(evento) {
  const eventos = leerDelNavegador();
  const posicion = eventos.findIndex((otro) => otro.id === evento.id);
  if (posicion >= 0) eventos[posicion] = evento;
  else eventos.push(evento);
  escribirEnNavegador(eventos);
  return evento;
}

// Id nuevo y único, p. ej. "evento-lq3x9k2a-4f7h".
function crearId(prefijo) {
  return `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- Qué leyó cada pantalla ----------

const esObjeto = (valor) => valor !== null && typeof valor === 'object';

// Cada evento entregado, y cada una de sus partes → { origen, base, orden }. Las pantallas guardan una
// copia ({ ...evento, carga }), pero las partes que no cambiaron siguen siendo las mismas: así se sabe
// de qué lectura viene. "origen" es la cuenta, o null si era el navegador.
const lecturas = new WeakMap();
let ultimaLectura = null;

// Lo que tiene en memoria Caja (o Cocina o Cierre) de cada evento: id → { origen, base, guardada }.
const enMemoria = new Map();

// Caja se queda con una copia nueva del evento, así que lecturas no la reconoce. Por eso cada evento de
// la cuenta se entrega con el número de su lectura en el campo "lectura", que nunca se guarda. Sin él,
// si Inicio leía los eventos mientras Caja abría el suyo, se comparaba con la lectura equivocada.
const LECTURAS_RECORDADAS = 100;
const porNumero = new Map();

function numerar(evento, lectura) {
  porNumero.set(lectura.orden, lectura);
  if (porNumero.size > LECTURAS_RECORDADAS) porNumero.delete(porNumero.keys().next().value);
  evento.lectura = lectura.orden;
}

function sinNumero({ lectura, ...evento }) {
  return evento;
}

// Con qué se compara lo que guarda Caja: lo último que guardó o, si es la primera vez, la lectura que tomó.
function memoriaDeCaja(id) {
  const ultima = enMemoria.get(id);
  if (ultima?.guardada || eventoEnCaja.id !== id) return ultima;
  return porNumero.get(eventoEnCaja.lectura) ?? ultima;
}

function loAtiendeEstaPagina(id) {
  return cajaEvento.iniciado && eventoEnCaja.id === id;
}

function entregar(evento, origen) {
  if (!evento) return evento;
  delete evento.lectura;
  ultimaLectura = { origen, base: origen && structuredClone(evento), orden: (ultimaLectura?.orden ?? 0) + 1 };
  for (const parte of [evento, ...Object.values(evento)]) if (esObjeto(parte)) lecturas.set(parte, ultimaLectura);
  // Mientras no se atiende, la próxima lectura es la que Caja va a tomar. Después ya no se cambia.
  if (!loAtiendeEstaPagina(evento.id)) enMemoria.set(evento.id, ultimaLectura);
  if (origen && evento.estado !== 'cerrado') numerar(evento, ultimaLectura);
  return evento;
}

// La lectura más nueva de la que salió este evento, o undefined si no salió de ninguna.
function lecturaDe(evento) {
  return [evento, ...Object.values(evento)].filter(esObjeto).map((parte) => lecturas.get(parte)).filter(Boolean)
    .sort((a, b) => b.orden - a.orden)[0];
}

// ---------- Las 4 funciones ----------

// Todos los eventos guardados, del más antiguo al más nuevo por fecha y hora de inicio.
// Si no se pudieron leer, falla: nunca devuelve una lista vacía que parezca real.
export async function leerEventos() {
  olvidarError();
  const porFecha = (a, b) => `${a.fecha} ${a.horaInicio}`.localeCompare(`${b.fecha} ${b.horaInicio}`);
  const cuenta = await conAviso(() => sesion());
  const eventos = cuenta ? await conAviso(() => cuenta.leerLista(EVENTOS)) : leerDelNavegador();
  return eventos.map((evento) => entregar(evento, cuenta)).sort(porFecha);
}

// Un evento por su id, o null si no existe.
export function leerEvento(id) {
  // Antes de guardar, Caja siempre lee: desde aquí los avisos esperan (ver "Escuchar un evento").
  return loAtiendeEstaPagina(id) ? ocupando(() => leerUno(id)) : leerUno(id);
}

async function leerUno(id) {
  olvidarError();
  const rapida = await conAviso(() => sesion({ rapida: true }));
  if (!rapida) return entregar(leerDelNavegador().find((evento) => evento.id === id) ?? null, null);

  // Mientras se atiende no se espera a internet: cada venta lee el evento antes de guardarlo.
  // En la pantalla de Cierre sí se pregunta (4 segundos como máximo): otro celular pudo cerrarlo recién.
  const conocido = rapida.leerConocido(rutaDeEvento(id));
  const porCerrar = loAtiendeEstaPagina(id) && location.hash === '#cierre' && !haySinGuardar(id);
  if (conocido && !porCerrar && (conocido.estado === 'en-curso' || loAtiendeEstaPagina(id))) {
    return entregar(paraSeguirVendiendo(conocido), rapida);
  }
  const cuenta = await conAviso(() => sesion());
  if (!cuenta) throw errorConCodigo('sesion-cambiada');
  const leido = await conAviso(() => cuenta.leer(rutaDeEvento(id)));
  return entregar(leido && paraSeguirVendiendo(leido), cuenta);
}

// ¿Caja tiene en memoria algo que todavía no guarda? (ej.: la venta que se está cobrando)
function haySinGuardar(id) {
  const base = eventoConIds(memoriaDeCaja(id)?.base ?? {});
  const porId = (lista) => Object.fromEntries(lista.map((dato) => [dato.id, dato]));   // no importa el orden
  const cambio = (lista, antes) => !sonIguales(porId(lista), porId(antes ?? []));
  return cambio(ventas, base.ventas) || cambio(noAtendidos, base.enCurso?.noAtendidos) || cambio(incidentes, base.enCurso?.incidentes);
}

// Si otro celular cerró el evento y aquí hay una venta sin guardar, Caja la perdería sin decir nada
// (guardarAvance no toca un evento cerrado). Se le entrega como "en curso" para no perder esas ventas:
// en la cuenta sigue cerrado (combinarEvento) y sale el aviso de ventas después del cierre.
function paraSeguirVendiendo(evento) {
  const cerradoEnOtro = evento.estado === 'cerrado' && loAtiendeEstaPagina(evento.id) && !cajaEvento.cerrado && haySinGuardar(evento.id);
  return cerradoEnOtro ? { ...evento, estado: 'en-curso' } : evento;
}

// Guarda un evento. Si no tiene id, es nuevo y se le crea uno; si ya existe, se reemplaza.
// Devuelve el evento guardado (con su id). Con sesión no espera la subida.
export function guardarEvento(evento) {
  return ocupando(() => guardarUno(evento));
}

async function guardarUno(evento) {
  olvidarError();
  const guardado = { ...sinNumero(evento), id: evento.id ?? crearId('evento') };
  const cuenta = await conAviso(() => sesion({ rapida: true }));
  const lectura = lecturaDe(evento) ?? (evento.id ? undefined : ultimaLectura);
  // Las ventas de Caja no salen de una lectura: son la lista que tiene en memoria.
  const memoria = esObjeto(evento.ventas) && !lecturas.has(evento.ventas) ? memoriaDeCaja(guardado.id) : undefined;
  for (const visto of [lectura, memoria]) {
    // Se leyó de un lado y se guardaría en otro (alguien entró o salió de la cuenta).
    if (visto && visto.origen !== cuenta) await conAviso(() => { throw errorConCodigo('sesion-cambiada'); });
  }
  if (!cuenta) return entregar(guardarEnNavegador(guardado), null);

  return conAviso(async () => {
    const ruta = rutaDeEvento(guardado.id);
    const recienCreado = !evento.id;
    let base = lecturaDe(evento)?.base;
    if (!base && !recienCreado) base = cuenta.leerConocido(ruta) ?? (memoria ? guardado : await cuenta.leer(ruta));
    base = { ...base };
    if (memoria) Object.assign(base, { ventas: memoria.base.ventas, enCurso: memoria.base.enCurso });
    const mio = structuredClone(eventoConIds(guardado));
    const resultado = await cuenta.guardar(ruta, mio, eventoConIds(base), { recienCreado });
    if (memoria) enMemoria.set(guardado.id, { origen: cuenta, base: mio, guardada: true });
    avisarTamano(resultado);
    return entregar(resultado, cuenta);
  });
}

// Borra un evento por su id. No hace nada si no existe.
// En la cuenta queda marcado como eliminado. Si otro celular ya le anotó ventas, vuelve a aparecer.
export async function eliminarEvento(id) {
  olvidarError();
  const cuenta = await conAviso(() => sesion({ rapida: true }));
  if (cuenta) await conAviso(() => cuenta.eliminar(rutaDeEvento(id)));
  else escribirEnNavegador(leerDelNavegador().filter((evento) => evento.id !== id));
}

// ---------- Escuchar un evento (Cocina en vivo, ver docs/cocina-en-vivo.md) ----------
// Lo que llega de la cuenta se junta con lo que Caja tiene en memoria y se le entrega ya junto. Todo eso
// pasa de una vez, sin "await": en el medio no puede entrar una venta.
// Caja nunca espera a un aviso. Es al revés: si se está guardando, el aviso espera a que termine. Si no,
// se cambiaría la memoria de Caja o su referencia a mitad de camino.

let guardando = 0;                // cuántas lecturas y guardados de Caja hay en marcha
const enEspera = new Set();       // avisos que llegaron mientras tanto

async function ocupando(hacer) {
  guardando += 1;
  try {
    return await hacer();
  } finally {
    guardando -= 1;
    if (enEspera.size > 0) setTimeout(entregarEnEspera, 0);   // después de lo que siga a esta lectura (ej.: guardar)
  }
}

function entregarEnEspera() {
  if (guardando > 0) return;   // empezó otro: se entregan cuando ese termine
  const avisos = [...enEspera];
  enEspera.clear();
  for (const avisar of avisos) avisar();
}

// Escucha en la cuenta mientras haya sesión. Al salir o cambiar de cuenta se corta en el momento, y si
// alguien vuelve a entrar se escucha de nuevo. "escuchar(cuenta)" devuelve cómo dejar de escuchar.
function mientrasHayaSesion(escuchar) {
  let terminado = false;
  let vez = 0;
  let cortar = () => {};
  async function partir() {
    cortar();
    cortar = () => {};
    const miVez = vez += 1;
    const cuenta = await sesion({ rapida: true }).catch(() => null);
    if (cuenta && !terminado && miVez === vez) cortar = escuchar(cuenta);
  }
  const olvidar = alCambiarUsuario(partir);
  partir();
  return () => {
    terminado = true;
    olvidar();
    cortar();
  };
}

// Avisa cada vez que cambia este evento en la cuenta. Devuelve una función para dejar de escuchar.
// alLlegar(evento) recibe el evento completo, incluido lo que este celular todavía no guarda o no sube.
// Debe ser sin "await" y devolver true si dejó esos datos en la memoria de Caja, o false si no los usó.
export function escucharEvento(eventoId, alLlegar) {
  return mientrasHayaSesion((cuenta) => {
    const visto = { evento: null };
    const avisar = () => {
      if (guardando > 0 || !entregarAviso(cuenta, eventoId, alLlegar, visto)) enEspera.add(avisar);
    };
    const cortar = cuenta.escuchar(rutaDeEvento(eventoId), avisar);
    return () => { enEspera.delete(avisar); cortar(); };
  });
}

// Avisa si hay un evento en curso en la cuenta. Puede avisar más de una vez, hasta que se deje de escuchar.
export function escucharEnCurso(alAparecer) {
  return mientrasHayaSesion((cuenta) => cuenta.escucharEnCurso(alAparecer));
}

// Devuelve false si todavía no se puede entregar. "visto" recuerda lo último que se entregó.
function entregarAviso(cuenta, id, alLlegar, visto) {
  const enCuenta = cuenta.leerConocido(rutaDeEvento(id));   // con lo que falta por subir
  if (!enCuenta) return true;
  const memoria = memoriaDeCaja(id);
  if (memoria && memoria.origen !== cuenta) return true;    // lo de la memoria es de otra cuenta, o del navegador
  const vendiendo = loAtiendeEstaPagina(id) && !cajaEvento.cerrado;
  // Si otro celular lo cerró y aquí hay una venta sin guardar, primero se guarda: Caja cerrada ya no guarda.
  if (vendiendo && enCuenta.estado === 'cerrado' && haySinGuardar(id)) return false;

  const enCaja = vendiendo && enCuenta.estado !== 'cerrado' ? loDeCaja() : null;
  const { ventas: antes, enCurso } = eventoConIds(memoria?.base ?? {});
  const evento = enCaja
    ? combinarEvento({ ...enCuenta, ventas: antes, enCurso }, { ...enCuenta, ...enCaja }, enCuenta)
    : eventoConIds(enCuenta);

  // La cuenta también avisa de lo que subió este mismo celular: si Caja ya lo tiene, no se la molesta.
  if (!sonIguales(evento, { ...visto.evento, ...enCaja }) && !loUso(alLlegar, evento)) return true;
  visto.evento = structuredClone(evento);
  // La referencia es lo de la cuenta, no lo junto: lo que Caja todavía no guarda tiene que seguir contando como cambio.
  enMemoria.set(id, { origen: cuenta, base: eventoConIds(enCuenta), guardada: true });
  return true;
}

// Se entrega una copia: lo que Caja cambie después en ella no puede cambiar la referencia.
function loUso(alLlegar, evento) {
  try {
    return alLlegar(structuredClone(evento)) === true;
  } catch (error) {
    console.error('No se pudo mostrar lo que llegó de la cuenta:', error);
    return false;
  }
}

// Lo que Caja tiene en memoria, con la forma en que se guarda (igual que eventoEnCurso, de Matias).
function loDeCaja() {
  const { sencilloInicial, ultimoNumero } = cajaEvento;
  return eventoConIds(structuredClone({
    estado: 'en-curso', ventas, enCurso: { sencilloInicial, ultimoNumero, noAtendidos, agotamientos, incidentes },
  }));
}

// ---------- Subir los eventos de este navegador a la cuenta (Ajustes) ----------

// { faltan: [eventos de este navegador que la cuenta no tiene], enCuenta: cuántos tiene la cuenta }.
// Uno que se eliminó en la cuenta no se ofrece de nuevo. Los de ejemplo no están aquí: viven en
// datos-simulados/ y nunca se guardan.
export async function revisarEventosPorSubir() {
  const cuenta = await conAviso(() => sesion());
  if (!cuenta) throw errorConCodigo('sesion-cambiada');
  const enCuenta = await cuenta.leerLista(EVENTOS);
  const conocidas = new Set(cuenta.rutasConocidas(EVENTOS));
  return { faltan: leerDelNavegador().filter(({ id }) => !conocidas.has(rutaDeEvento(id))), enCuenta: enCuenta.length };
}

// ¿Todo lo de la copia de este navegador está también en la cuenta? Si después de subirlo se siguió usando sin
// sesión (ej.: se vendió algo), no: borrar la copia perdería esas ventas.
function estaCompletoEnLaCuenta(copia, enCuenta) {
  if (!enCuenta) return false;
  const { ventas = [], enCurso, cierre, estado, ...resto } = eventoConIds(copia);
  const conocidas = new Set((enCuenta.ventas ?? []).map((venta) => venta.id));
  return ventas.every((venta) => conocidas.has(venta.id))
    && (!cierre || Boolean(enCuenta.cierre))
    && (estado === 'planificado' || enCuenta.estado !== 'planificado')
    && Object.entries(resto).every(([campo, valor]) => sonIguales(valor, enCuenta[campo]));
}

// Los ids de los eventos de este navegador cuya copia ya no hace falta, porque la cuenta los tiene completos.
export async function eventosYaSubidos() {
  const cuenta = await sesion();
  if (!cuenta) return [];
  const enCuenta = new Map((await cuenta.leerLista(EVENTOS)).map((evento) => [evento.id, evento]));
  return leerDelNavegador().filter((copia) => estaCompletoEnLaCuenta(copia, enCuenta.get(copia.id))).map((copia) => copia.id);
}

// Borra eventos de este navegador. No toca la cuenta.
export function borrarEventosDelNavegador(ids) {
  escribirEnNavegador(leerDelNavegador().filter((evento) => !ids.includes(evento.id)));
}

// Sube solo los que faltan. La copia del navegador no se borra.
export async function subirEventosDelNavegador() {
  const { faltan } = await revisarEventosPorSubir();
  const cuenta = await sesion({ rapida: true });
  for (const evento of faltan) {
    const marca = sobranteDevueltoAqui(evento.id) ? { sobranteDevuelto: true } : {};
    await cuenta.crearSiFalta(rutaDeEvento(evento.id), { ...eventoConIds(evento), ...marca });
  }
}
