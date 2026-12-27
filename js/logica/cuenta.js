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

function combinarListas(base, mio, suyo) {
  if ([base, mio, suyo].every(esListaDeTextos)) {
    const queda = suyo.filter((texto) => mio.includes(texto) || !base.includes(texto));
    return [...queda, ...mio.filter((texto) => !suyo.includes(texto) && !base.includes(texto))];
  }
  const clave = claveDeListas(base, mio, suyo);
  if (!clave) return mio;
  const porClave = (lista) => new Map(lista.map((elemento) => [elemento[clave], elemento]));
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

function combinadorDe(ruta) {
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
  const distintoEn = (otra) => (elemento) => !sonIguales(elemento, otra.find((o) => o[clave] === elemento[clave]));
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
// - pendientes.leer() y pendientes.escribir(lista): los cambios que faltan por subir.
// - enLinea(): ¿hay internet?   alCambiar({ pendientes, error }): avisa cómo va la subida.
// - limitar(promesa): cuánto se espera una lectura antes de usar la copia (ver crearEspera).
//
// En Firestore cada documento es { contenido, cambios }. "cambios" son los ids de los últimos ya
// aplicados: si se corta la señal justo después de guardar, el mismo cambio no se aplica dos veces.
export function crearSincronizador({
  nube, pendientes, copias = SIN_COPIAS, enLinea, alCambiar = () => {}, limitar = (promesa) => promesa,
  limiteSubida = 30000, limiteDirecto = 20000, avisarA = 4000,
}) {
  const enNube = new Map();      // ruta → último documento visto en la cuenta (o null si no existe)
  const vistoEn = new Map();     // ruta → turno de lo que hay en enNube
  const enCamino = new Map();    // ruta → { promesa, desde }: lectura que todavía no responde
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
      return juntar(loCreoOtro ? sinBorrados(cambio.base, cambio.mio) : cambio.base, cambio.mio, contenido);
    }
    if (cambio.completo) return juntar({}, cambio.completo, {});
    // Alguien borró el documento en la consola: se rehace con lo último que se vio.
    return juntar(cambio.base, cambio.mio, enNube.get(cambio.ruta)?.contenido ?? {});
  }

  // Lo que se ve en este dispositivo: lo de la cuenta más los cambios que faltan por subir.
  function conPendientes(ruta) {
    const documento = enNube.get(ruta) ?? null;
    const faltan = pendientes.leer().filter((c) => c.ruta === ruta && !documento?.cambios.includes(c.id));
    const contenido = faltan.reduce((actual, cambio) => aplicar(cambio, actual, documento), documento?.contenido ?? null);
    return contenido && copiar(contenido);
  }

  // Recuerda lo que hay en la cuenta, en memoria y en la copia de este dispositivo.
  // Las respuestas pueden llegar desordenadas: una lectura atrasada no reemplaza algo más nuevo.
  function recordar(ruta, documento, miTurno = turno += 1) {
    if (miTurno < (vistoEn.get(ruta) ?? 0)) return;
    vistoEn.set(ruta, miTurno);
    enNube.set(ruta, documento);
    copias.escribir(ruta, documento);
  }

  // Pide el documento. Aunque nadie siga esperando, si llega queda recordado para la próxima vez.
  function pedir(ruta) {
    const anterior = enCamino.get(ruta);
    if (anterior && Date.now() - anterior.desde < REPETIR_LECTURA) return anterior.promesa;
    const miTurno = turno += 1;
    const pedido = { desde: Date.now() };
    pedido.promesa = nube.leer(ruta).then((documento) => recordar(ruta, documento, miTurno)).finally(() => {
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

  // Vuelve apenas el cambio queda anotado en este dispositivo; se sube por detrás. Si no se pudo anotar
  // (ej.: sin espacio), falla. "nuevo": lo que se editó partió del ejemplo, porque no había documento.
  async function guardar(ruta, valor, base, { nuevo = false } = {}) {
    if (!seConoce(ruta)) await leer(ruta);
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
      let final;
      await conLimite(nube.transaccion(cambio.ruta, (documento) => {
        final = documento;
        if (documento?.cambios.includes(cambio.id)) return null;   // ya se había aplicado
        const contenido = aplicar(cambio, documento?.contenido ?? null, documento);
        if (tamanoDocumento(contenido) > TAMANO_MAXIMO) throw errorConCodigo('muy-grande');
        final = { contenido, cambios: [...(documento?.cambios ?? []), cambio.id].slice(-CAMBIOS_RECORDADOS) };
        return final;
      }), limiteSubida);
      recordar(cambio.ruta, final);   // antes de quitarlo de pendientes: así nunca deja de verse
      pendientes.escribir(pendientes.leer().filter((c) => c.id !== cambio.id));
      return null;
    } catch (error) {
      return error;
    }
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
    leer, guardar, subir, crearSiFalta,
    // Lo último conocido, sin volver a preguntar a la cuenta: null si no existe, undefined si no se sabe.
    leerConocido: (ruta) => (seConoce(ruta) ? conPendientes(ruta) : undefined),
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
  'auth/weak-password': 'La contraseña es muy corta o muy fácil. Usa al menos 6 caracteres.',
  'auth/password-does-not-meet-requirements': 'La contraseña no cumple lo que pide la cuenta. Prueba con una más larga.',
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
