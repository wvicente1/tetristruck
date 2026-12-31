// Lógica de la cuenta en Firebase: rutas, juntar cambios de dos dispositivos, cambios pendientes
// sin internet, resumen de lo que se sube y mensajes de error. Sin pantalla y sin internet.
// Responsable: Persona 1 (Simon).
//
// Cómo se evita que un dispositivo borre lo que anotó otro:
// 1. Al guardar no se manda el documento completo, sino QUÉ CAMBIÓ: cómo estaba cuando se leyó
//    ("base") y cómo quedó ("mio"). Eso es un "cambio".
// 2. El cambio se anota primero en este dispositivo (pendientes) y después se sube con una
//    transacción: se vuelve a leer lo que hay en la cuenta ("suyo") y se le aplica solo el cambio.
// 3. Sin internet el cambio queda pendiente, y se aplica igual cuando vuelve la señal.
// 4. Cada dato leído o subido deja una copia en este dispositivo, para poder verlo sin internet.
// Si los dos cambian el MISMO dato (ej.: el precio del mismo producto), queda lo último que se sube.
// Los eventos van en un documento cada uno y se juntan con sus propias reglas: ver combinarEvento.

// ---------- ¿En la cuenta o en el navegador? ----------

// - conSesion: hay una sesión iniciada.
// - fallo: no se pudo conectar con Firebase (ej.: sin internet).
// - habiaSesion: este dispositivo ya había entrado a una cuenta.
// Si había sesión y no se puede conectar, no se usan los datos del navegador: son otros, y lo que se
// guardara ahí no llegaría a la cuenta. Se usa la copia de la cuenta que quedó en este dispositivo.
export function elegirDestino({ conSesion, fallo, habiaSesion }) {
  if (fallo) return habiaSesion ? 'copia' : 'navegador';
  return conSesion ? 'cuenta' : 'navegador';
}

// ---------- Rutas en Firestore ----------

export const RUTAS = {
  menu: 'datos/menu',
  bodega: 'datos/bodega',
  negocio: 'datos/negocio',
  contabilidad: 'privado/contabilidad',   // aparte, para poder cerrársela a Caja y Cocina en la etapa 2
};

// Los eventos no son un documento sino una lista de ellos: 'eventos/{id}'.
export const EVENTOS = 'eventos';
export const rutaDeEvento = (id) => `${EVENTOS}/${id}`;
const esEvento = (ruta) => ruta.startsWith(`${EVENTOS}/`);

// ('abc', 'datos/menu') → ['negocios', 'abc', 'datos', 'menu']
export function partesDeRuta(uid, ruta) {
  if (!uid) throw new Error('Falta el uid del dueño');
  const partes = ruta.split('/');
  if (partes.length !== 2 || partes.some((parte) => parte === '')) throw new Error(`Ruta no válida: ${ruta}`);
  return ['negocios', uid, ...partes];
}

// ---------- Comparar ----------

const esObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

// ¿Son iguales? No importa el orden de los campos (Firestore no lo conserva).
export function sonIguales(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((valor, i) => sonIguales(valor, b[i]));
  }
  if (!esObjeto(a) || !esObjeto(b)) return false;
  const campos = Object.keys(a);
  return campos.length === Object.keys(b).length && campos.every((campo) => campo in b && sonIguales(a[campo], b[campo]));
}

// Con qué campo se reconoce cada elemento de una lista (ej.: los productos, por su id).
// null = no se puede: la lista se trata como un solo dato.
const CAMPOS_CLAVE = ['id', 'insumoId', 'productoId', 'nombre'];

function claveDeListas(...listas) {
  return CAMPOS_CLAVE.find((campo) => listas.every((lista) => {
    const claves = lista.map((elemento) => (esObjeto(elemento) ? elemento[campo] : undefined));
    return claves.every((clave) => typeof clave === 'string') && new Set(claves).size === claves.length;
  })) ?? null;
}

const esListaDeTextos = (lista) => lista.every((v) => typeof v === 'string') && new Set(lista).size === lista.length;

// ---------- Juntar cambios ----------

// Aplica a "suyo" (lo que hay en la cuenta) solo lo que cambió entre "base" y "mio".
export function combinar(base, mio, suyo) {
  if (sonIguales(mio, base)) return suyo;          // yo no lo cambié
  if (sonIguales(suyo, base)) return mio;          // el otro no lo cambió
  if (mio === undefined) return suyo;              // yo lo borré, pero el otro lo cambió: no se pierde
  if (suyo === undefined) return mio;              // al revés
  if (Array.isArray(mio) && Array.isArray(suyo)) return combinarListas(Array.isArray(base) ? base : [], mio, suyo);
  if (esObjeto(mio) && esObjeto(suyo)) return combinarObjetos(esObjeto(base) ? base : {}, mio, suyo);
  return mio;                                      // los dos cambiaron el mismo dato: queda el último
}

function combinarObjetos(base, mio, suyo) {
  const resultado = {};
  for (const campo of new Set([...Object.keys(suyo), ...Object.keys(mio)])) {
    const valor = combinar(base[campo], mio[campo], suyo[campo]);
    if (valor !== undefined) resultado[campo] = valor;
  }
  // Un mínimo de un dispositivo y un máximo del otro pueden quedar cruzados: ahí quedan los dos míos.
  for (const [min, max] of [['ventasMin', 'ventasMax'], ['min', 'max']]) {
    if (resultado[min] > resultado[max] && min in mio && max in mio) {
      resultado[min] = mio[min];
      resultado[max] = mio[max];
    }
  }
  return resultado;
}

// En las compras un insumo puede estar dos veces (lo ya comprado y lo que falta, al rehacer la carga):
// se reconocen como "papas 1" y "papas 2", por su orden en la lista.
const esListaDeInsumos = (lista) => lista.every((elemento) => typeof elemento?.insumoId === 'string');

function conTurno(lista) {
  const veces = {};
  return lista.map((elemento) => {
    veces[elemento.insumoId] = (veces[elemento.insumoId] ?? 0) + 1;
    return [`${elemento.insumoId} ${veces[elemento.insumoId]}`, elemento];
  });
}

function combinarListas(base, mio, suyo) {
  if ([base, mio, suyo].every(esListaDeTextos)) {
    const queda = suyo.filter((texto) => mio.includes(texto) || !base.includes(texto));
    return [...queda, ...mio.filter((texto) => !suyo.includes(texto) && !base.includes(texto))];
  }
  const clave = claveDeListas(base, mio, suyo);
  if (!clave && ![base, mio, suyo].every(esListaDeInsumos)) return mio;
  const porClave = (lista) => new Map(clave ? lista.map((elemento) => [elemento[clave], elemento]) : conTurno(lista));
  const [enBase, enMio, enSuyo] = [base, mio, suyo].map(porClave);
  return [...new Set([...enSuyo.keys(), ...enMio.keys()])]
    .map((id) => combinar(enBase.get(id), enMio.get(id), enSuyo.get(id)))
    .filter((elemento) => elemento !== undefined);
}

// Bodega { insumoId: cantidad }: se suma la diferencia, así dos dispositivos pueden descontar a la vez.
export function combinarBodega(base, mio, suyo) {
  const resultado = { ...suyo };
  for (const id of new Set([...Object.keys(base ?? {}), ...Object.keys(mio)])) {
    const diferencia = (mio[id] ?? 0) - (base?.[id] ?? 0);
    if (diferencia !== 0 || id in resultado) resultado[id] = Math.max(0, (resultado[id] ?? 0) + diferencia);
    else if (id in mio) resultado[id] = 0;
  }
  return resultado;
}

// Suma a la bodega una lista de insumos: [{ insumoId, cantidad }].
export function sumarABodega(bodega, lista) {
  const resultado = { ...bodega };
  for (const { insumoId, cantidad } of lista) resultado[insumoId] = (resultado[insumoId] ?? 0) + cantidad;
  return resultado;
}

// Menú: si uno borró un insumo y el otro lo acaba de usar en una receta, el insumo se queda.
export function combinarMenu(base, mio, suyo) {
  const menu = combinar(base, mio, suyo);
  const estan = new Set(menu.insumos?.map((insumo) => insumo.id));
  const usados = new Set((menu.productos ?? []).flatMap((p) => (p.insumos ?? []).map((item) => item.insumoId)));
  const conocidos = [suyo, mio, base].flatMap((version) => version?.insumos ?? []);
  const faltan = [...usados].filter((id) => !estan.has(id))
    .map((id) => conocidos.find((insumo) => insumo.id === id)).filter(Boolean);
  return faltan.length > 0 ? { ...menu, insumos: [...menu.insumos, ...faltan] } : menu;
}

// ---------- Juntar un evento ----------
// Caja guarda siempre su lista completa, desde su memoria. Que ahí falte una venta no significa que se
// borró: la anotó otro celular. Por eso ventas, no atendidos e incidentes nunca se borran al juntar.

const LISTAS_DE_CAJA = { noAtendidos: 'no-atendido', incidentes: 'incidente' };   // campo → prefijo de su id
const ORDEN_ESTADOS = ['planificado', 'en-curso', 'cerrado'];

// Los eventos antiguos no traen ids. Se ponen según el lugar en la lista, igual que conIds en
// js/pestanas/evento-guardado.js (Matias): así la misma venta tiene el mismo id en todos lados.
export function eventoConIds(evento) {
  const conIds = (lista, prefijo) => lista.map((dato, i) => (dato.id ? dato : { ...dato, id: `${prefijo}-antiguo-${i + 1}` }));
  const resultado = { ...evento };
  if (Array.isArray(evento.ventas)) resultado.ventas = conIds(evento.ventas, 'venta');
  for (const parte of ['enCurso', 'cierre']) {
    if (!esObjeto(evento[parte])) continue;
    resultado[parte] = { ...evento[parte] };
    for (const [campo, prefijo] of Object.entries(LISTAS_DE_CAJA)) {
      if (Array.isArray(evento[parte][campo])) resultado[parte][campo] = conIds(evento[parte][campo], prefijo);
    }
  }
  return resultado;
}

// Une dos listas por id, sin borrar nada. De cada elemento se toma solo lo que "mio" cambió.
function unirPorId(base, mio, suyo) {
  if (!mio) return suyo;
  if (!suyo) return mio;
  const [enBase, enMio] = [base ?? [], mio].map((lista) => new Map(lista.map((dato) => [dato.id, dato])));
  const unidos = suyo.map((dato) => {
    const propio = enMio.get(dato.id);
    enMio.delete(dato.id);
    if (!propio) return dato;
    const antes = enBase.get(dato.id);
    if (antes) return combinar(antes, propio, dato);
    // No se sabe cómo estaba: un campo vacío no borra uno con dato (ej.: el "listo" de Cocina).
    const conDato = Object.fromEntries(Object.entries(propio).filter(([campo, valor]) => valor !== null || !(campo in dato)));
    return { ...dato, ...conDato };
  });
  return [...unidos, ...enMio.values()];
}

// { productoId: hora }. Borrar uno sí cuenta (volvió a haber stock); si los dos lo anotaron, la primera hora.
function combinarAgotamientos(base = {}, mio = {}, suyo = {}) {
  const resultado = combinar(base, mio, suyo);
  return Object.fromEntries(Object.entries(resultado).map(([id, hora]) => (
    [id, !(id in base) && id in suyo && suyo[id] < hora ? suyo[id] : hora]
  )));
}

function combinarEnCurso(base = {}, mio, suyo, ventas) {
  if (!mio || !suyo) return mio ?? suyo;
  const junto = { ...combinar(base, mio, suyo), agotamientos: combinarAgotamientos(base.agotamientos, mio.agotamientos, suyo.agotamientos) };
  for (const campo of Object.keys(LISTAS_DE_CAJA)) junto[campo] = unirPorId(base[campo], mio[campo], suyo[campo]);
  // El próximo pedido parte desde el número más alto.
  junto.ultimoNumero = Math.max(mio.ultimoNumero ?? 0, suyo.ultimoNumero ?? 0, ...(ventas ?? []).map((venta) => venta.numero ?? 0));
  return junto;
}

// Vale el primer cierre que llegó. Lo que otro celular anotó y no alcanzó a entrar se suma a sus listas,
// que son las que usa la sugerencia de carga. Los totales no se tocan: ver diferenciaConCierre.
function combinarCierre(base, mio, suyo, enCurso) {
  const cierre = suyo.cierre ?? mio.cierre;
  if (!cierre || !enCurso) return cierre;
  const yaEstaban = base.enCurso?.agotamientos ?? {};
  const nuevos = Object.entries(enCurso.agotamientos ?? {}).filter(([id]) => !(id in yaEstaban));
  const resultado = { ...cierre, agotamientos: { ...Object.fromEntries(nuevos), ...cierre.agotamientos } };
  for (const campo of Object.keys(LISTAS_DE_CAJA)) resultado[campo] = unirPorId([], cierre[campo], enCurso[campo]) ?? [];
  return resultado;
}

// "base" es lo que esa pantalla conocía, no lo que hay ahora en la cuenta: así un "listo" vacío que
// siempre estuvo vacío en Caja no borra el que marcó Cocina, pero quitarlo a propósito sí funciona.
export function combinarEvento(base, mio, suyoComoEsta) {
  const suyo = eventoConIds(suyoComoEsta);
  const separar = ({ ventas, enCurso, cierre, estado, ...resto }) => resto;
  const evento = { ...combinar(separar(base), separar(mio), separar(suyo)) };

  const ventas = unirPorId(base.ventas, mio.ventas, suyo.ventas);
  // En orden de hora: dos celulares sin señal suben sus ventas en bloques.
  if (ventas) evento.ventas = ventas.every((venta) => venta.hora) ? [...ventas].sort((a, b) => a.hora.localeCompare(b.hora)) : ventas;

  // El estado solo avanza: un cambio atrasado no reabre un evento cerrado.
  const lugar = Math.max(...[mio, suyo].map(({ estado }) => ORDEN_ESTADOS.indexOf(estado)));
  const estado = ORDEN_ESTADOS[lugar] ?? mio.estado ?? suyo.estado;
  if (estado !== undefined) evento.estado = estado;

  const enCurso = combinarEnCurso(base.enCurso, mio.enCurso, suyo.enCurso, ventas);
  const cierre = combinarCierre(base, mio, suyo, enCurso);
  if (cierre) evento.cierre = cierre;
  else if (enCurso) evento.enCurso = enCurso;

  // "sobranteDevuelto" solo lo pone la cuenta, junto con la suma a la bodega: ninguna pantalla lo cambia.
  if (suyo.sobranteDevuelto) evento.sobranteDevuelto = true;
  else delete evento.sobranteDevuelto;
  return evento;
}

// Lo que hay que recordar de un evento para saber después si alguien lo usó.
function resumenDeUso({ ventas, estado, cargaConfirmadaEn }) {
  return { ventas: (ventas ?? []).map((venta) => venta.id), estado, cargaConfirmadaEn };
}

// ¿Desde "antes" le anotaron ventas, lo iniciaron, lo cerraron o cargaron el camión? Entonces no se elimina.
function seUsoDespues(antes, evento) {
  const conocidas = new Set(antes.ventas);
  return (evento.ventas ?? []).some((venta) => !conocidas.has(venta.id))
    || ORDEN_ESTADOS.indexOf(evento.estado) > Math.max(0, ORDEN_ESTADOS.indexOf(antes.estado))
    || Boolean(evento.cargaConfirmadaEn && evento.cargaConfirmadaEn !== antes.cargaConfirmadaEn);
}

// Cuánto suman las ventas que el cierre no contó (0 si calza). Pasa si llega una venta atrasada.
export function diferenciaConCierre({ ventas = [], cierre }) {
  if (!Number.isFinite(cierre?.totalVendido)) return 0;
  const cuentan = ventas.filter((venta) => !venta.anulada && venta.pagado !== false);
  return cuentan.reduce((suma, venta) => suma + venta.total, 0) - cierre.totalVendido;
}

// ¿"documento" es de antes que "conocido"? Los dos son { contenido, cambios } del mismo documento.
// "cambios" solo crece por el final: si el último de uno está en el otro, ese otro es igual o más nuevo.
export function esAnterior(documento, conocido) {
  const [ultimo, ultimoConocido] = [documento, conocido].map(({ cambios }) => cambios.at(-1));
  // La devolución del sobrante marca el evento sin agregar un cambio.
  if (ultimo === ultimoConocido) return Boolean(conocido.contenido.sobranteDevuelto && !documento.contenido.sobranteDevuelto);
  if (ultimoConocido === undefined || documento.cambios.includes(ultimoConocido)) return false;
  return ultimo === undefined || conocido.cambios.includes(ultimo);
}

function combinadorDe(ruta) {
  if (esEvento(ruta)) return combinarEvento;
  if (ruta === RUTAS.bodega) return combinarBodega;
  if (ruta === RUTAS.menu) return combinarMenu;
  return combinar;
}

// Quita de "base" y "mio" lo que es igual en los dos: queda solo el cambio, que ocupa poco.
export function soloCambios(base, mio) {
  const cambio = { base: {}, mio: {} };
  for (const campo of new Set([...Object.keys(base), ...Object.keys(mio)])) {
    const [antes, ahora] = [base[campo], mio[campo]];
    if (sonIguales(antes, ahora)) continue;
    let parte = { base: antes, mio: ahora };
    if (esObjeto(antes) && esObjeto(ahora)) parte = soloCambios(antes, ahora);
    else if (Array.isArray(antes) && Array.isArray(ahora)) parte = soloCambiosDeLista(antes, ahora);
    if (parte.base !== undefined) cambio.base[campo] = parte.base;
    if (parte.mio !== undefined) cambio.mio[campo] = parte.mio;
  }
  return cambio;
}

function soloCambiosDeLista(base, mio) {
  const clave = claveDeListas(base, mio);
  if (!clave) return { base, mio };
  const distintoEn = (otra) => {
    const porClave = new Map(otra.map((elemento) => [elemento[clave], elemento]));
    return (elemento) => !sonIguales(elemento, porClave.get(elemento[clave]));
  };
  return { base: base.filter(distintoEn(mio)), mio: mio.filter(distintoEn(base)) };
}

// "base" sin lo que "mio" borró: al juntar, eso ya no cuenta como borrado. Se usa cuando la base era
// el ejemplo y otro dispositivo ya había creado el documento: borrar un producto del ejemplo no debe
// borrar el del otro.
export function sinBorrados(base, mio) {
  if (Array.isArray(base) && Array.isArray(mio)) {
    if (esListaDeTextos(base) && esListaDeTextos(mio)) return base.filter((texto) => mio.includes(texto));
    const clave = claveDeListas(base, mio);
    if (!clave) return base;
    const enMio = new Map(mio.map((elemento) => [elemento[clave], elemento]));
    return base.filter((elemento) => enMio.has(elemento[clave]))
      .map((elemento) => sinBorrados(elemento, enMio.get(elemento[clave])));
  }
  if (!esObjeto(base) || !esObjeto(mio)) return base;
  return Object.fromEntries(Object.entries(base)
    .filter(([campo]) => campo in mio)
    .map(([campo, valor]) => [campo, sinBorrados(valor, mio[campo])]));
}

// ---------- Tamaño (Firestore no acepta documentos de más de 1 MB) ----------

export const TAMANO_MAXIMO = 1000000;   // un poco menos que el límite real (1.048.576 bytes)
export const TAMANO_AVISO = 800000;

// Tamaño aproximado en Firestore: texto = sus bytes + 1, número = 8, sí/no o vacío = 1.
export function tamanoDocumento(valor) {
  const deTexto = (texto) => new TextEncoder().encode(texto).length + 1;
  if (typeof valor === 'string') return deTexto(valor);
  if (typeof valor === 'number') return 8;
  if (Array.isArray(valor)) return valor.reduce((suma, v) => suma + tamanoDocumento(v), 0);
  if (esObjeto(valor)) return Object.entries(valor).reduce((suma, [campo, v]) => suma + deTexto(campo) + tamanoDocumento(v), 0);
  return 1;
}

// ---------- Sincronizador ----------

const CAMBIOS_RECORDADOS = 100;
const REPETIR_LECTURA = 20000;   // si una lectura no responde en este tiempo, se pide otra vez
const LIMITE_CACHE = 1000;
const REINTENTAR_ESCUCHA = [3000, 10000, 30000];   // si se corta por un error: cada vez espera un poco más
const SIN_COPIAS = { leer: () => undefined, escribir: () => {} };
const SIN_PERMISO = ['permission-denied', 'unauthenticated'];
const copiar = (valor) => JSON.parse(JSON.stringify(valor));   // también quita los campos undefined

// Id al azar para cada cambio. (crypto.randomUUID no existe si la app se abre con http en la red.)
const idNuevo = () => [...crypto.getRandomValues(new Uint32Array(3))].map((n) => n.toString(36)).join('');

export function errorConCodigo(codigo) {
  return Object.assign(new Error(codigo), { code: codigo });
}

export function esSinInternet(error) {
  return ['sin-conexion', 'sin-respuesta', 'unavailable'].includes(error?.code);
}

// ---------- Esperar a internet, con límite ----------
// Con mala señal el celular dice que hay internet, pero la respuesta puede no llegar nunca.

// La promesa, o un error si no responde en "ms". La promesa no se cancela: sigue por detrás.
export function conLimite(promesa, ms, codigo = 'sin-respuesta') {
  let reloj;
  const limite = new Promise((_, fallar) => { reloj = setTimeout(() => fallar(errorConCodigo(codigo)), Math.max(0, ms)); });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
}

const MISMA_ESPERA = 1000;

// Reparte un solo límite entre todas las esperas seguidas de una pantalla (conectar, leer el menú, leer
// la bodega…), para que no se sumen. Si se vence, durante "pausa" ya no se espera nada.
export function crearEspera({ limite, pausa }) {
  let inicio = 0;         // cuándo partió la primera espera del grupo
  let ultima = 0;         // cuándo terminó la última
  let activas = 0;
  let enPausaHasta = 0;
  return {
    async esperar(promesa) {
      promesa.catch(() => {});   // si falla después del límite, ya nadie la está mirando
      if (Date.now() < enPausaHasta) throw errorConCodigo('sin-respuesta');
      if (activas === 0 && Date.now() - ultima > MISMA_ESPERA) inicio = Date.now();
      activas += 1;
      try {
        return await conLimite(promesa, inicio + limite - Date.now());
      } catch (error) {
        if (error.code === 'sin-respuesta') enPausaHasta = Date.now() + pausa;
        throw error;
      } finally {
        activas -= 1;
        ultima = Date.now();
      }
    },
    // Volvió internet, o el dueño tocó "Reintentar".
    reanudar() { enPausaHasta = 0; inicio = Date.now(); },
  };
}

// Lee y guarda en la cuenta sin pisar a otros dispositivos. Recibe de afuera todo lo que usa internet
// o el navegador, así se puede probar con versiones de mentira:
// - nube.leer(ruta) → { contenido, cambios } o null si el documento no existe. Falla si no hay internet.
// - nube.leerCache(ruta) → lo mismo, desde la copia que guarda Firestore, o null si no tiene.
// - copias.leer(ruta) y copias.escribir(ruta, documento): la copia de la cuenta en este dispositivo.
//   Es el documento como está en la cuenta, SIN los pendientes: si no, se aplicarían dos veces.
//   leer devuelve null si se leyó con internet y no existe, y undefined si nunca se leyó.
// - nube.transaccion(ruta, funcion): vuelve a leer, llama a funcion(documento o null) y guarda lo que
//   devuelve (null = no guardar nada).
// - nube.transaccionDoble(ruta1, ruta2, funcion): igual, con dos documentos a la vez. "funcion" recibe los
//   dos y devuelve [nuevo1, nuevo2] (o null). Se guardan los dos o ninguno.
// - pendientes.leer() y pendientes.escribir(lista): los cambios que faltan por subir.
// - enLinea(): ¿hay internet?   alCambiar({ pendientes, error }): avisa cómo va la subida.
// - nube.leerLista(coleccion) → Map de ruta → documento, con todos los de esa lista (los eventos).
// - alVer(documento, anterior): cada vez que se conoce un documento de la cuenta (ver recordar).
// - alFaltar(cantidad): sin internet, eventos que existen pero ya no tienen copia en este dispositivo.
// - nube.escuchar(ruta, alLlegar, alFallar) y nube.escucharEnCurso(alLlegar, alFallar): la cuenta avisa cuando
//   cambia un documento, o los eventos en curso (Map de ruta → documento). Devuelven cómo dejar de escuchar.
// - limitar(promesa): cuánto se espera una lectura antes de usar la copia (ver crearEspera).
//
// En Firestore cada documento es { contenido, cambios }. "cambios" son los ids de los últimos ya
// aplicados: si se corta la señal justo después de guardar, el mismo cambio no se aplica dos veces.
// Un evento eliminado queda con "eliminado: true" y su contenido: así un cambio atrasado no lo revive, y
// si otro celular le anotó ventas se puede recuperar completo.
//
// En los eventos, los cambios seguidos que todavía no se intentan subir se agrupan en uno (muchas ventas
// sin señal). Uno que ya partió ("enviado") no se toca más: la cuenta pudo recibirlo aunque no
// respondiera, y con el mismo id no volvería a aplicarse.
//
// El sobrante de un evento vuelve a la bodega UNA vez, aunque lo cierren dos celulares. Es un cambio de la
// bodega con "devolucion" (la ruta del evento). Al subirlo, en la misma transacción se mira el evento: si ya
// tiene "sobranteDevuelto" no se suma nada; si no, se suma lo del cierre que quedó guardado y se marca.
export function crearSincronizador({
  nube, pendientes, copias = SIN_COPIAS, enLinea, alCambiar = () => {}, alVer = () => {}, alFaltar = () => {}, limitar = (promesa) => promesa,
  limiteSubida = 30000, limiteDirecto = 20000, avisarA = 4000,
}) {
  const enNube = new Map();      // ruta → último documento visto en la cuenta (o null si no existe)
  const vistoEn = new Map();     // ruta → turno de lo que hay en enNube
  const enCamino = new Map();    // ruta → { promesa, desde }: lectura que todavía no responde
  const listasVistas = new Set();   // listas leídas al menos una vez desde que se abrió la app
  const creados = new Map();     // ruta → id del cambio con que este dispositivo creó el documento
  let turno = 0;
  let subiendo = null;           // la subida en curso, o null
  let lenta = false;             // la subida en curso ya se demoró: se avisa cuánto falta

  // "documento" es el de la cuenta (o null) y "contenido", lo que lleva hasta ahora.
  function aplicar(cambio, contenido, documento) {
    const juntar = combinadorDe(cambio.ruta);
    if (contenido) {
      // Este cambio partió del ejemplo, porque el documento no existía. Si lo creó otro dispositivo
      // (el primer cambio anotado no es el nuestro), no se le borra nada.
      const creador = cambio.completo ? cambio.id : cambio.creador;
      const loCreoOtro = creador && documento && documento.cambios[0] !== creador;
      const { base = {}, mio = cambio.completo } = cambio;
      return juntar(loCreoOtro ? sinBorrados(base, mio) : base, mio, contenido);
    }
    if (cambio.completo) return juntar({}, cambio.completo, {});
    // Alguien borró el documento en la consola: se rehace con lo último que se vio.
    return juntar(cambio.base, cambio.mio, enNube.get(cambio.ruta)?.contenido ?? {});
  }

  // Lo que un cambio de devolución suma a la bodega. "evento" es su documento en la cuenta, o null.
  function loQueVuelve(cambio, evento) {
    if (evento?.contenido.sobranteDevuelto) return [];
    return evento?.contenido.cierre?.vuelveABodega ?? cambio.lista;
  }

  function avanzarDevolucion(cambio, actual, evento) {
    return { contenido: sumarABodega(actual?.contenido ?? cambio.partida, loQueVuelve(cambio, evento)), eliminado: false };
  }

  // Lo mismo, pero también con eventos eliminados. "actual" y el resultado son { contenido, eliminado } o null.
  function avanzar(cambio, actual, documento) {
    if (cambio.devolucion) return avanzarDevolucion(cambio, actual, seConoce(cambio.devolucion) ? enNube.get(cambio.devolucion) : null);
    if (cambio.eliminar) {
      return actual && { contenido: actual.contenido, eliminado: actual.eliminado || !seUsoDespues(cambio.visto, actual.contenido) };
    }
    const contenido = aplicar(cambio, actual?.contenido ?? null, documento);
    const eliminado = Boolean(actual?.eliminado) && !seUsoDespues(resumenDeUso(actual.contenido), contenido);
    return { contenido, eliminado };
  }

  // Cómo está un documento en este dispositivo: lo de la cuenta más los cambios de "lista" sin subir.
  function estadoLocal(ruta, lista = pendientes.leer()) {
    const documento = enNube.get(ruta) ?? null;
    const partida = documento && { contenido: documento.contenido, eliminado: documento.eliminado === true };
    return lista.filter((c) => c.ruta === ruta && !documento?.cambios.includes(c.id))
      .reduce((actual, cambio) => avanzar(cambio, actual, documento), partida);
  }

  // Lo que se ve en este dispositivo, o null si no existe o se eliminó.
  function conPendientes(ruta, lista) {
    const estado = estadoLocal(ruta, lista);
    return estado && !estado.eliminado ? copiar(estado.contenido) : null;
  }

  // Recuerda lo que hay en la cuenta, en memoria y en la copia de este dispositivo.
  // Las respuestas pueden llegar desordenadas: una lectura atrasada no reemplaza algo más nuevo.
  function recordar(ruta, documento, miTurno = turno += 1, anterior = enNube.get(ruta)) {
    const conocido = enNube.get(ruta);
    const masNuevo = documento && conocido && esAnterior(conocido, documento);   // esto sí se sabe seguro
    if (miTurno < (vistoEn.get(ruta) ?? 0) && !masNuevo) return;
    vistoEn.set(ruta, Math.max(miTurno, vistoEn.get(ruta) ?? 0));
    enNube.set(ruta, documento);
    copias.escribir(ruta, documento);
    if (!documento) return;
    if (esEvento(ruta)) agregarALaLista(ruta);
    alVer(documento, anterior);
  }

  // Para lo que llega sin haberlo pedido (un aviso) o tarde (la respuesta de una subida): ahí el turno no
  // dice qué es más nuevo. Devuelve false si ya se conocía algo más nuevo, y entonces no se cambia nada.
  function recordarSiEsNuevo(ruta, documento, anterior = enNube.get(ruta)) {
    const conocido = enNube.get(ruta);
    if (documento && conocido && esAnterior(documento, conocido)) {
      alVer(conocido, anterior);
      return false;
    }
    recordar(ruta, documento, undefined, anterior);
    return true;
  }

  // ---------- Escuchar ----------

  // Llama a "abrir" y, si se corta por un error, lo vuelve a intentar. Devuelve cómo terminar.
  function mantener(abrir) {
    let terminado = false;
    let fallas = 0;
    let reloj;
    let cortar = () => {};
    function partir() {
      try {
        cortar = abrir((hacer) => { if (!terminado) { fallas = 0; hacer(); } }, alFallar);
      } catch (error) {
        alFallar(error);
      }
    }
    function alFallar(error) {
      cortar = () => {};
      if (terminado || error?.code === 'sesion-cambiada') return;
      reloj = setTimeout(partir, REINTENTAR_ESCUCHA[Math.min(fallas, REINTENTAR_ESCUCHA.length - 1)]);
      fallas += 1;
    }
    partir();
    return () => {
      terminado = true;
      clearTimeout(reloj);
      cortar();
    };
  }

  // Llama a "alCambiarAlgo" cada vez que la cuenta avisa algo que no es viejo. Lo nuevo ya queda recordado:
  // se ve con leerConocido, junto con lo que este dispositivo todavía no sube.
  function escuchar(ruta, alCambiarAlgo) {
    return mantener((recibir, alFallar) => nube.escuchar(ruta, (documento) => recibir(() => {
      if (documento && recordarSiEsNuevo(ruta, documento)) alCambiarAlgo();
    }), alFallar));
  }

  // Llama a "alAparecer" si hay un evento en curso. Se mira con los pendientes: uno que se cerró aquí
  // sin señal sigue "en curso" en la cuenta, pero para este dispositivo ya no.
  function escucharEnCurso(alAparecer) {
    return mantener((recibir, alFallar) => nube.escucharEnCurso((documentos) => recibir(() => {
      for (const [ruta, documento] of documentos) recordarSiEsNuevo(ruta, documento);
      const hay = [...documentos.keys()].map((ruta) => conPendientes(ruta))
        .some((evento) => evento?.estado === 'en-curso' && evento.enCurso);
      if (hay) alAparecer();
    }), alFallar));
  }

  // ---------- Lista de eventos ----------
  // La copia de la lista son solo sus rutas; cada evento tiene su propia copia. Si no hay copia de la
  // lista es porque nunca se leyó: no se responde "vacía".

  const rutasDeLaCopia = (coleccion) => copias.leer(coleccion)?.contenido.rutas;
  const guardarRutas = (coleccion, rutas) => copias.escribir(coleccion, { contenido: { rutas }, cambios: [] });

  function agregarALaLista(ruta) {
    const rutas = rutasDeLaCopia(EVENTOS);
    if (rutas && !rutas.includes(ruta)) guardarRutas(EVENTOS, [...rutas, ruta]);
  }

  // Todas las rutas que este dispositivo conoce, también las de eventos eliminados o sin subir.
  function rutasConocidas(coleccion, lista = pendientes.leer()) {
    const enMemoria = [...enNube].filter(([ruta, documento]) => documento && ruta.startsWith(`${coleccion}/`)).map(([ruta]) => ruta);
    const sinSubir = lista.map((cambio) => cambio.ruta).filter((ruta) => ruta.startsWith(`${coleccion}/`));
    return [...new Set([...(rutasDeLaCopia(coleccion) ?? []), ...enMemoria, ...sinSubir])];
  }

  function recordarLista(coleccion, documentos, miTurno) {
    const conocidas = rutasConocidas(coleccion);
    guardarRutas(coleccion, [...documentos.keys()]);
    for (const [ruta, documento] of documentos) recordar(ruta, documento, miTurno);
    // Los que ya no vienen se borraron en la consola (o se crearon recién aquí: esos tienen un turno mayor).
    for (const ruta of conocidas) if (!documentos.has(ruta)) recordar(ruta, null, miTurno);
    for (const ruta of conocidas) if (enNube.get(ruta)) agregarALaLista(ruta);
    listasVistas.add(coleccion);
  }

  async function leerLista(coleccion) {
    try {
      await limitar(pedir(coleccion, async (miTurno) => recordarLista(coleccion, await nube.leerLista(coleccion), miTurno)));
    } catch (error) {
      if (SIN_PERMISO.includes(error?.code)) throw error;
      if (!listasVistas.has(coleccion) && !rutasDeLaCopia(coleccion)) throw esSinInternet(error) ? errorConCodigo('sin-copia') : error;
    }
    const lista = pendientes.leer();
    const rutas = rutasConocidas(coleccion, lista);
    const seSabe = rutas.filter((ruta) => sabeDe(ruta, lista));
    alFaltar(rutas.length - seSabe.length);
    return seSabe.map((ruta) => conPendientes(ruta, lista)).filter(Boolean);
  }

  // Pide el documento. Aunque nadie siga esperando, si llega queda recordado para la próxima vez.
  function pedir(ruta, traer = async (miTurno) => recordar(ruta, await nube.leer(ruta), miTurno)) {
    const anterior = enCamino.get(ruta);
    if (anterior && Date.now() - anterior.desde < REPETIR_LECTURA) return anterior.promesa;
    const miTurno = turno += 1;
    const pedido = { desde: Date.now() };
    pedido.promesa = traer(miTurno).finally(() => {
      if (enCamino.get(ruta) === pedido) enCamino.delete(ruta);
    });
    enCamino.set(ruta, pedido);
    return pedido.promesa;
  }

  async function leer(ruta) {
    try {
      await limitar(pedir(ruta));
    } catch (error) {
      const copia = await leerCopia(ruta, error);
      if (copia !== undefined) enNube.set(ruta, copia);
      // Si nunca se leyó, no se responde "vacío": se mostraría el ejemplo sin saber si hay datos.
      else if (!pendientes.leer().some((c) => c.ruta === ruta && c.completo)) {
        throw esSinInternet(error) ? errorConCodigo('sin-copia') : error;
      }
    }
    return conPendientes(ruta);
  }

  // Lo último que se vio de la cuenta: el documento, null si no existía o undefined si nunca se leyó.
  // Primero la copia, que se actualiza también al guardar;
  // la de Firestore solo se actualiza al leer, así que puede ser más vieja.
  async function leerCopia(ruta, error) {
    if (SIN_PERMISO.includes(error?.code)) return enNube.get(ruta);
    const copia = copias.leer(ruta);
    if (copia !== undefined) return copia;
    if (enNube.has(ruta)) return enNube.get(ruta);
    const cache = nube.leerCache && await conLimite(nube.leerCache(ruta), LIMITE_CACHE).catch(() => null);
    return enNube.has(ruta) ? enNube.get(ruta) : cache ?? undefined;   // pudo llegar mientras tanto
  }

  // ¿Se sabe qué hay en la cuenta, sin preguntarle? Sirve lo ya visto o la copia.
  function seConoce(ruta) {
    if (!enNube.has(ruta)) {
      const copia = copias.leer(ruta);
      if (copia !== undefined) enNube.set(ruta, copia);
    }
    return enNube.has(ruta);
  }

  // Igual, pero un evento creado aquí sin señal también se conoce: está entero en los pendientes.
  function sabeDe(ruta, lista = pendientes.leer()) {
    return seConoce(ruta) || (esEvento(ruta) && lista.some((c) => c.ruta === ruta && c.completo));
  }

  // Vuelve apenas el cambio queda anotado en este dispositivo; se sube por detrás. Si no se pudo anotar
  // (ej.: sin espacio), falla. "nuevo": lo que se editó partió del ejemplo, porque no había documento.
  // "recienCreado": es un evento con un id nuevo, así que en la cuenta no puede estar.
  async function guardar(ruta, valor, base, { nuevo = false, recienCreado = false } = {}) {
    if (recienCreado) enNube.set(ruta, null);
    if (!sabeDe(ruta)) await leer(ruta);
    if (esEvento(ruta)) return guardarEvento(ruta, copiar(valor), copiar(base ?? {}));
    const antes = conPendientes(ruta);
    const mio = copiar(valor);
    if (antes && sonIguales(mio, base)) return antes;   // no cambió nada

    const cambio = { id: idNuevo(), ruta, ...soloCambios(copiar(base ?? {}), mio) };
    if (!antes) cambio.completo = mio;   // el documento todavía no existe: se crea entero
    else {
      // El documento lo va a crear un cambio pendiente, o apareció mientras se editaba el ejemplo.
      const porCrear = pendientes.leer().find((c) => c.ruta === ruta && c.completo)?.id;
      const creador = porCrear ?? (nuevo ? creados.get(ruta) ?? 'otro' : null);
      if (creador) cambio.creador = creador;
    }
    if (tamanoDocumento(aplicar(cambio, antes, enNube.get(ruta) ?? null)) > TAMANO_MAXIMO) throw errorConCodigo('muy-grande');

    pendientes.escribir([...pendientes.leer(), cambio]);
    if (cambio.completo) creados.set(ruta, cambio.id);
    const resultado = conPendientes(ruta);
    subir();
    if (lenta) avisarEstado(errorConCodigo('sin-respuesta'));
    return resultado;
  }

  function guardarEvento(ruta, mio, base) {
    const lista = pendientes.leer();
    const antes = estadoLocal(ruta, lista);
    const documento = enNube.get(ruta) ?? null;
    let cambio = { id: idNuevo(), ruta, enviado: false, ...(antes ? soloCambios(base, mio) : { completo: mio }) };
    if (antes && !antes.eliminado && estaVacio(cambio)) return copiar(antes.contenido);
    const despues = avanzar(cambio, antes, documento);
    if (tamanoDocumento(despues.contenido) > TAMANO_MAXIMO) throw errorConCodigo('muy-grande');

    let nueva = [...lista, cambio];
    const ultimo = lista.filter((c) => c.ruta === ruta).at(-1);
    if (ultimo && ultimo.enviado === false && !ultimo.eliminar && !antes?.eliminado) {
      // Se agrupa: queda un solo cambio, desde como estaba antes del pendiente hasta como quedó ahora.
      // Conserva su lugar en la fila: el cierre tiene que subir antes que la devolución del sobrante.
      const sinUltimo = lista.filter((c) => c !== ultimo);
      const partida = estadoLocal(ruta, sinUltimo);
      if (!partida?.eliminado) {
        const contenido = copiar(despues.contenido);
        cambio = { id: ultimo.id, ruta, enviado: false, ...(partida ? soloCambios(eventoConIds(partida.contenido), contenido) : { completo: contenido }) };
        nueva = estaVacio(cambio) ? sinUltimo : lista.map((c) => (c === ultimo ? cambio : c));
      }
    }
    anotar(nueva);
    return copiar(despues.contenido);
  }

  const estaVacio = ({ completo, base, mio }) => !completo && Object.keys({ ...base, ...mio }).length === 0;

  function anotar(lista) {
    pendientes.escribir(lista);
    subir();
    if (lenta) avisarEstado(errorConCodigo('sin-respuesta'));
  }

  // Anota que el sobrante de un evento vuelve a la bodega. No hace nada si ya se anotó o ya se devolvió.
  // "partida": con qué parte la bodega si la cuenta todavía no la tiene.
  function devolver(rutaEvento, sobrante, partida) {
    const lista = pendientes.leer();
    if (lista.some((c) => c.devolucion === rutaEvento)) return;
    if (seConoce(rutaEvento) && enNube.get(rutaEvento)?.contenido.sobranteDevuelto) return;
    anotar([...lista, { id: idNuevo(), ruta: RUTAS.bodega, devolucion: rutaEvento, lista: copiar(sobrante), partida }]);
  }

  // Elimina un evento. Al subir se revisa de nuevo: si otro celular ya lo usó, no se elimina.
  async function eliminar(ruta) {
    if (!sabeDe(ruta)) await leer(ruta);
    const lista = pendientes.leer();
    const estado = estadoLocal(ruta, lista);
    if (!estado || estado.eliminado) return;
    anotar([...lista, { id: idNuevo(), ruta, enviado: false, eliminar: true, visto: resumenDeUso(estado.contenido) }]);
  }

  // Sube los pendientes en orden y de a uno. Si ya se está subiendo, esa misma subida toma los nuevos.
  function subir() {
    subiendo ??= vaciarPendientes();
    return subiendo;
  }

  async function vaciarPendientes() {
    await null;   // para que "subiendo" ya esté anotado
    const reloj = setTimeout(() => { lenta = true; avisarEstado(errorConCodigo('sin-respuesta')); }, avisarA);
    let error = null;
    while (pendientes.leer().length > 0 && !error) {
      if (!enLinea()) error = errorConCodigo('sin-conexion');
      else error = await subirUno(pendientes.leer()[0]);
    }
    clearTimeout(reloj);
    lenta = false;
    subiendo = null;
    avisarEstado(error);
  }

  function avisarEstado(error) {
    alCambiar({ pendientes: pendientes.leer().length, error });
  }

  // Devuelve null si salió bien, o el error. Si falla, el cambio sigue pendiente.
  // Tiene un límite para que una subida pegada no detenga a las demás. Si la pegada igual llega
  // después, no se aplica dos veces: su id ya está en "cambios".
  async function subirUno(cambio) {
    try {
      if (cambio.devolucion) {
        await subirDevolucion(cambio);
        pendientes.escribir(pendientes.leer().filter((c) => c.id !== cambio.id));
        return null;
      }
      // Se anota antes de partir, para que ya no se le agrupen más ventas aunque se cierre la app.
      if (cambio.enviado === false) {
        pendientes.escribir(pendientes.leer().map((c) => (c.id === cambio.id ? { ...c, enviado: true } : c)));
      }
      let final;
      let anterior = enNube.get(cambio.ruta);
      await conLimite(nube.transaccion(cambio.ruta, (documento) => {
        final = documento;
        if (cambio.eliminar || documento?.eliminado) anterior = { eliminado: true };
        if (documento?.cambios.includes(cambio.id)) return null;   // ya se había aplicado
        const estado = avanzar(cambio, documento, documento);
        if (!estado) return null;   // eliminar algo que nunca llegó a la cuenta
        const { contenido, eliminado } = estado;
        if (tamanoDocumento(contenido) > TAMANO_MAXIMO) throw errorConCodigo('muy-grande');
        final = { contenido, ...(eliminado && { eliminado }), cambios: [...(documento?.cambios ?? []), cambio.id].slice(-CAMBIOS_RECORDADOS) };
        return final;
      }), limiteSubida);
      recordarSiEsNuevo(cambio.ruta, final, anterior);   // antes de quitarlo de pendientes: así nunca deja de verse
      pendientes.escribir(pendientes.leer().filter((c) => c.id !== cambio.id));
      return null;
    } catch (error) {
      return error;
    }
  }

  async function subirDevolucion(cambio) {
    let bodegaFinal;
    let eventoFinal;
    await conLimite(nube.transaccionDoble(cambio.ruta, cambio.devolucion, (bodega, evento) => {
      [bodegaFinal, eventoFinal] = [bodega, evento];
      if (evento?.contenido.sobranteDevuelto || bodega?.cambios.includes(cambio.id)) return null;
      bodegaFinal = {
        contenido: avanzarDevolucion(cambio, bodega, evento).contenido,
        cambios: [...(bodega?.cambios ?? []), cambio.id].slice(-CAMBIOS_RECORDADOS),
      };
      if (evento) eventoFinal = { ...evento, contenido: { ...evento.contenido, sobranteDevuelto: true } };
      return [bodegaFinal, eventoFinal];
    }), limiteSubida);
    recordarSiEsNuevo(cambio.ruta, bodegaFinal);
    recordarSiEsNuevo(cambio.devolucion, eventoFinal);
  }

  // Crea el documento solo si no existe (subir los datos del navegador). Devuelve si lo creó.
  // Va directo, sin pendientes: necesita internet.
  async function crearSiFalta(ruta, valor) {
    const contenido = copiar(valor);
    if (tamanoDocumento(contenido) > TAMANO_MAXIMO) throw errorConCodigo('muy-grande');
    let creado = false;
    let final;
    await conLimite(nube.transaccion(ruta, (documento) => {
      creado = documento === null;
      final = documento ?? { contenido, cambios: [] };
      return creado ? final : null;
    }), limiteDirecto);
    recordar(ruta, final);
    return creado;
  }

  return {
    leer, leerLista, guardar, eliminar, devolver, subir, crearSiFalta, rutasConocidas, escuchar, escucharEnCurso,
    // Lo último conocido, sin volver a preguntar a la cuenta: null si no existe, undefined si no se sabe.
    leerConocido: (ruta) => (sabeDe(ruta) ? conPendientes(ruta) : undefined),
    cuantosPendientes: () => pendientes.leer().length,
  };
}

// ---------- Subir los datos del navegador ----------

const contar = (cantidad, singular, plural) => `${cantidad} ${cantidad === 1 ? singular : plural}`;

const PARTES = {
  negocio: ['Negocio', (d) => `${d.nombre}, ${contar(d.tiposEvento.length, 'tipo', 'tipos')} de evento`],
  menu: ['Menú', (d) => `${contar(d.productos.length, 'producto', 'productos')} y ${contar(d.insumos.length, 'insumo', 'insumos')}`],
  bodega: ['Bodega', (d) => `${contar(Object.values(d).filter((c) => c > 0).length, 'insumo', 'insumos')} con stock`],
  contabilidad: ['Contabilidad', (d) => `${contar(d.gastos.length, 'gasto', 'gastos')}, ${contar(d.compras.length, 'compra', 'compras')} y ventas de ${contar(d.ventas.length, 'evento', 'eventos')}`],
};

// "navegador" y "cuenta" son { menu, bodega, negocio, contabilidad }, con null en lo que no hay.
// Devuelve lo que se puede subir y lo que la cuenta ya tiene (eso no se toca).
export function resumenDeSubida(navegador, cuenta) {
  const partes = Object.keys(PARTES).filter((parte) => navegador[parte]);
  const describir = (parte) => ({ parte, nombre: PARTES[parte][0], detalle: PARTES[parte][1](navegador[parte]) });
  return {
    porSubir: partes.filter((parte) => !cuenta[parte]).map(describir),
    yaEstan: Object.keys(PARTES).filter((parte) => cuenta[parte]).map((parte) => PARTES[parte][0]),
  };
}

// ---------- Mensajes de error ----------

const SIN_INTERNET = 'No hay conexión con tu cuenta. Revisa internet y vuelve a intentarlo.';
const DATOS_INCORRECTOS = 'El correo o la contraseña no son correctos.';
// Para crear una cuenta. Las que ya existen con una más corta siguen entrando igual.
export const MINIMO_CLAVE_CUENTA = 8;

const MENSAJES = {
  'sin-conexion': SIN_INTERNET,
  'sin-copia': 'Sin internet y sin copia en este celular: conéctate una vez para descargar tus datos.',
  'sin-respuesta': 'Tu cuenta no respondió a tiempo. Revisa la señal y vuelve a intentarlo.',
  'crear-sin-respuesta': 'No llegó la respuesta. Quizás la cuenta sí se creó: cuando tengas mejor señal, prueba primero con "Entrar".',
  'auth/network-request-failed': SIN_INTERNET,
  unavailable: SIN_INTERNET,
  'auth/invalid-credential': DATOS_INCORRECTOS,
  'auth/invalid-login-credentials': DATOS_INCORRECTOS,
  'auth/wrong-password': DATOS_INCORRECTOS,
  'auth/user-not-found': DATOS_INCORRECTOS,
  'auth/missing-password': 'Escribe la contraseña.',
  'auth/missing-email': 'Escribe el correo.',
  'auth/invalid-email': 'El correo no está bien escrito.',
  'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Prueba con "Entrar".',
  'auth/weak-password': `La contraseña es muy corta o muy fácil. Usa al menos ${MINIMO_CLAVE_CUENTA} caracteres.`,
  'auth/password-does-not-meet-requirements': 'La contraseña no cumple lo que pide la cuenta. Prueba con una más larga.',
  'auth/user-mismatch': 'Esa no es la cuenta que está abierta en este dispositivo.',
  'sin-sesion': 'La sesión de tu cuenta se cerró. Vuelve a entrar en Ajustes.',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
  'auth/user-disabled': 'Esta cuenta está desactivada.',
  'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes y prueba de nuevo.',
  'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.',
  'auth/cancelled-popup-request': 'Se cerró la ventana de Google antes de terminar.',
  'auth/account-exists-with-different-credential': 'Ese correo ya tiene cuenta con otra forma de entrar. Entra con correo y contraseña.',
  'auth/unauthorized-domain': 'Esta dirección no está autorizada en Firebase (Authentication → Configuración → Dominios autorizados).',
  'auth/operation-not-allowed': 'Esta forma de entrar no está activada en Firebase (Authentication → Método de acceso).',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'La configuración de Firebase no es correcta. Revisa js/firebase-config.js.',
  'config-mala': 'La configuración de Firebase no es correcta. Revisa js/firebase-config.js.',
  'permission-denied': 'Firestore no dio permiso. Revisa que las reglas estén publicadas.',
  'resource-exhausted': 'Se llegó al límite gratis de Firebase por hoy. Los cambios quedan en este dispositivo.',
  'muy-grande': 'No se guardó: estos datos ya no caben en un solo documento de Firestore (1 MB).',
  'sesion-cambiada': 'No se guardó: la sesión cambió mientras tenías esta pantalla abierta. Recarga la página.',
  QuotaExceededError: 'No se guardó: el navegador no tiene espacio.',
};

export function mensajeDeError(error) {
  // Con la protección de correos de Firebase, el detalle puede venir dentro del mensaje.
  if (/INVALID_LOGIN_CREDENTIALS/.test(error?.message ?? '')) return DATOS_INCORRECTOS;
  return MENSAJES[error?.code] ?? MENSAJES[error?.name] ?? 'Algo salió mal con tu cuenta. Vuelve a intentarlo.';
}
