// Pruebas de js/logica/cuenta.js. Se corren con: node --test
// Firestore se reemplaza por una versión de mentira en memoria, compartida por dos "dispositivos".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  elegirDestino, RUTAS, partesDeRuta, sonIguales, combinar, combinarBodega, combinarMenu, soloCambios, sinBorrados,
  tamanoDocumento, crearSincronizador, crearEspera, conLimite, resumenDeSubida, mensajeDeError, errorConCodigo, esAnterior,
} from './cuenta.js';
import { productos, insumos } from '../../datos-simulados/catalogo.js';
import { negocio } from '../../datos-simulados/negocio.js';

const copia = (valor) => structuredClone(valor);

// ---------- Firestore de mentira ----------

function nubeFalsa() {
  const documentos = new Map();
  let turno = Promise.resolve();
  return {
    documentos,
    fallarDespuesDeGuardar: false,
    leer: async (ruta) => copia(documentos.get(ruta) ?? null),
    transaccion(ruta, funcion) {
      const hacer = async () => {
        const nuevo = funcion(copia(documentos.get(ruta) ?? null));
        if (nuevo) documentos.set(ruta, copia(nuevo));
        if (this.fallarDespuesDeGuardar) { this.fallarDespuesDeGuardar = false; throw errorConCodigo('unavailable'); }
      };
      const resultado = turno.then(hacer);
      turno = resultado.catch(() => {});
      return resultado;
    },
  };
}

function dispositivo(nube, limites = {}) {
  const aparato = { internet: true, lista: [], estados: [], copias: new Map() };
  const conInternet = (funcion) => (...datos) => {
    if (!aparato.internet) return Promise.reject(errorConCodigo('unavailable'));
    return funcion(...datos);
  };
  // Cerrar y volver a abrir la app: se pierde la memoria, pero quedan los pendientes y las copias.
  // "directo" es el sincronizador tal cual; "sinc" además espera la subida, para revisar cómo quedó la cuenta.
  aparato.recargar = () => { aparato.directo = crearSincronizador({
    nube: {
      leer: conInternet((r) => nube.leer(r)),
      leerCache: async (r) => aparato.cache?.[r] ?? null,
      transaccion: conInternet((r, f) => nube.transaccion(r, f)),
    },
    copias: { leer: (r) => copia(aparato.copias.get(r)), escribir: (r, d) => aparato.copias.set(r, copia(d)) },
    pendientes: { leer: () => copia(aparato.lista), escribir: (lista) => { aparato.lista = copia(lista); } },
    enLinea: () => aparato.internet,
    alCambiar: (estado) => aparato.estados.push(estado),
    ...limites,
  });
  const { directo } = aparato;
  aparato.sinc = { ...directo, async guardar(ruta, ...datos) {
    const antes = await directo.guardar(ruta, ...datos);
    await directo.subir();
    return directo.leerConocido(ruta) ?? antes;
  } }; };
  aparato.recargar();
  return aparato;
}

const { menu: MENU, bodega: BODEGA, contabilidad: CONTABILIDAD } = RUTAS;
const contabilidad = (gastos = []) => ({ gastos, compras: [], ventas: [], estados: {}, mostrarEjemplo: false });

// ---------- Destino y rutas ----------

test('destino: la cuenta solo con sesión; si había sesión y no hay conexión, su copia', () => {
  assert.equal(elegirDestino({ conSesion: true, fallo: false, habiaSesion: true }), 'cuenta');
  assert.equal(elegirDestino({ conSesion: false, fallo: false, habiaSesion: false }), 'navegador');
  assert.equal(elegirDestino({ conSesion: false, fallo: true, habiaSesion: false }), 'navegador');
  assert.equal(elegirDestino({ conSesion: false, fallo: true, habiaSesion: true }), 'copia');
});

test('rutas: todo queda bajo negocios/{uid}, y la contabilidad en "privado"', () => {
  assert.deepEqual(partesDeRuta('abc', RUTAS.menu), ['negocios', 'abc', 'datos', 'menu']);
  assert.deepEqual(partesDeRuta('abc', RUTAS.contabilidad), ['negocios', 'abc', 'privado', 'contabilidad']);
  assert.throws(() => partesDeRuta('', RUTAS.menu));
  assert.throws(() => partesDeRuta('abc', '../otro'.replace('..', '')));
  assert.throws(() => partesDeRuta('abc', 'datos/menu/x'));
});

// ---------- Juntar cambios ----------

test('sonIguales no mira el orden de los campos, pero sí el de las listas', () => {
  assert.ok(sonIguales({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 }));
  assert.ok(!sonIguales([1, 2], [2, 1]));
  assert.ok(!sonIguales({ a: undefined }, { b: undefined }));
});

test('combinar: cada uno agrega, cambia y borra algo distinto, y queda todo', () => {
  const base = { lista: [{ id: 'a', n: 1 }, { id: 'b', n: 1 }, { id: 'c', n: 1 }] };
  const mio = { lista: [{ id: 'a', n: 2 }, { id: 'b', n: 1 }, { id: 'c', n: 1 }, { id: 'mio', n: 1 }] };
  const suyo = { lista: [{ id: 'a', n: 1 }, { id: 'b', n: 5 }, { id: 'suyo', n: 1 }] };
  assert.deepEqual(combinar(base, mio, suyo).lista, [
    { id: 'a', n: 2 }, { id: 'b', n: 5 }, { id: 'suyo', n: 1 }, { id: 'mio', n: 1 },
  ]);
});

test('combinar: dos campos distintos del mismo producto quedan los dos; el mismo campo, el último', () => {
  const base = [{ id: 'a', precio: 1, nombre: 'A' }];
  assert.deepEqual(combinar(base, [{ id: 'a', precio: 2, nombre: 'A' }], [{ id: 'a', precio: 1, nombre: 'B' }]),
    [{ id: 'a', precio: 2, nombre: 'B' }]);
  assert.equal(combinar(base, [{ id: 'a', precio: 2 }], [{ id: 'a', precio: 3 }])[0].precio, 2);
});

test('combinar: si uno borra algo que el otro cambió, no se pierde', () => {
  const base = [{ id: 'a', n: 1 }];
  assert.deepEqual(combinar(base, [], [{ id: 'a', n: 9 }]), [{ id: 'a', n: 9 }]);
  assert.deepEqual(combinar(base, [{ id: 'a', n: 9 }], []), [{ id: 'a', n: 9 }]);
  assert.deepEqual(combinar(base, [], base), []);
});

test('combinar: listas de textos (productos de un tipo de evento) y mínimos que se cruzan', () => {
  assert.deepEqual(combinar(['a', 'b'], ['a', 'c'], ['a', 'b', 'd']), ['a', 'd', 'c']);
  const base = { ventasMin: 10, ventasMax: 100 };
  assert.deepEqual(combinar(base, { ventasMin: 80, ventasMax: 100 }, { ventasMin: 10, ventasMax: 50 }),
    { ventasMin: 80, ventasMax: 100 });
});

test('combinarBodega suma las diferencias de los dos y no baja de 0', () => {
  assert.deepEqual(combinarBodega({ pan: 10 }, { pan: 7 }, { pan: 6, papas: 5 }), { pan: 3, papas: 5 });
  assert.deepEqual(combinarBodega({ pan: 10 }, { pan: 1 }, { pan: 4 }), { pan: 0 });
  assert.deepEqual(combinarBodega({}, { pan: 0, papas: 2 }, {}), { pan: 0, papas: 2 });
});

test('combinarMenu: un insumo borrado se queda si el otro lo acaba de usar en una receta', () => {
  const base = { productos: [], insumos: [{ id: 'palta' }, { id: 'pan' }] };
  const mio = { productos: [], insumos: [{ id: 'pan' }] };
  const suyo = { ...base, productos: [{ id: 'x', insumos: [{ insumoId: 'palta', cantidad: 1 }] }] };
  assert.deepEqual(combinarMenu(base, mio, suyo).insumos.map((i) => i.id).sort(), ['palta', 'pan']);
});

test('soloCambios ocupa poco y da el mismo resultado que comparar todo', () => {
  const base = { productos: copia(productos), insumos: copia(insumos) };
  const mio = copia(base);
  mio.productos[3].precioBase += 100;
  mio.productos.splice(5, 1);
  mio.insumos.push({ id: 'nuevo', nombre: 'Nuevo' });
  const suyo = copia(base);
  suyo.productos[3].nombre = 'Otro nombre';
  suyo.productos.push({ id: 'suyo', nombre: 'Suyo', insumos: [] });
  const cambio = soloCambios(base, mio);
  assert.deepEqual(combinar(cambio.base, cambio.mio, suyo), combinar(base, mio, suyo));
  assert.ok(JSON.stringify(cambio).length < JSON.stringify(base).length / 5);
});

// ---------- Dos dispositivos ----------

test('dos dispositivos con internet: ninguno borra lo que anotó el otro', async () => {
  const nube = nubeFalsa();
  const [celular, notebook] = [dispositivo(nube), dispositivo(nube)];
  await celular.sinc.guardar(CONTABILIDAD, contabilidad(), contabilidad());
  const [enCelular, enNotebook] = [await celular.sinc.leer(CONTABILIDAD), await notebook.sinc.leer(CONTABILIDAD)];
  // Los dos tienen la pantalla abierta con lo mismo y guardan a la vez.
  await Promise.all([
    celular.sinc.guardar(CONTABILIDAD, contabilidad([{ id: 'g1', monto: 100 }]), enCelular),
    notebook.sinc.guardar(CONTABILIDAD, contabilidad([{ id: 'g2', monto: 200 }]), enNotebook),
  ]);
  const { gastos } = nube.documentos.get(CONTABILIDAD).contenido;
  assert.deepEqual(gastos.map((g) => g.id).sort(), ['g1', 'g2']);
  assert.equal(celular.lista.length + notebook.lista.length, 0);
});

test('un dispositivo sin internet: al volver la señal se junta con lo del otro', async () => {
  const nube = nubeFalsa();
  const [celular, notebook] = [dispositivo(nube), dispositivo(nube)];
  await celular.sinc.guardar(BODEGA, { pan: 10, papas: 100 }, {});
  const base = await celular.sinc.leer(BODEGA);
  celular.internet = false;
  const vista = await celular.sinc.guardar(BODEGA, { ...base, pan: 7 }, base);
  assert.equal(vista.pan, 7);
  assert.equal((await celular.sinc.leer(BODEGA)).pan, 7);   // se ve aunque no se haya subido
  assert.equal(celular.lista.length, 1);
  assert.equal(celular.estados.at(-1).error.code, 'sin-conexion');

  const enNotebook = await notebook.sinc.leer(BODEGA);
  await notebook.sinc.guardar(BODEGA, { ...enNotebook, pan: 8, papas: 50 }, enNotebook);
  celular.internet = true;
  await celular.sinc.subir();
  assert.deepEqual(nube.documentos.get(BODEGA).contenido, { pan: 5, papas: 50 });
  assert.deepEqual(celular.estados.at(-1), { pendientes: 0, error: null });
});

test('si se corta la señal después de guardar, el cambio no se aplica dos veces', async () => {
  const nube = nubeFalsa();
  const { sinc } = dispositivo(nube);
  await sinc.guardar(BODEGA, { pan: 10 }, {});
  nube.fallarDespuesDeGuardar = true;
  await sinc.guardar(BODEGA, { pan: 7 }, { pan: 10 });
  assert.equal(sinc.cuantosPendientes(), 1);
  await sinc.subir();
  assert.equal(sinc.cuantosPendientes(), 0);
  assert.equal(nube.documentos.get(BODEGA).contenido.pan, 7);
  assert.equal((await sinc.leer(BODEGA)).pan, 7);
});

test('sin internet y sin copia, leer falla: nunca dice que la cuenta está vacía', async () => {
  const aparato = dispositivo(nubeFalsa());
  aparato.internet = false;
  await assert.rejects(aparato.sinc.leer(MENU), { code: 'sin-copia' });
  await assert.rejects(aparato.sinc.guardar(MENU, { productos: [], insumos: [] }, {}));
  assert.equal(aparato.lista.length, 0);
});

test('sin internet se lee la copia al volver a abrir la app, y los pendientes no se aplican dos veces', async () => {
  const nube = nubeFalsa();
  const celular = dispositivo(nube);
  await celular.sinc.guardar(BODEGA, { pan: 10 }, {});
  celular.internet = false;
  celular.recargar();
  assert.equal((await celular.sinc.leer(BODEGA)).pan, 10);   // se guardó, aunque nunca se leyó
  await celular.sinc.guardar(BODEGA, { pan: 7 }, { pan: 10 });
  celular.recargar();
  assert.equal((await celular.sinc.leer(BODEGA)).pan, 7);
  assert.equal(celular.copias.get(BODEGA).contenido.pan, 10);   // la copia no incluye lo pendiente
  celular.internet = true;
  await celular.sinc.subir();
  assert.equal(nube.documentos.get(BODEGA).contenido.pan, 7);
  celular.internet = false;
  celular.recargar();
  assert.equal((await celular.sinc.leer(BODEGA)).pan, 7);
});

test('sin internet gana la copia; la de Firestore se usa solo si no hay otra', async () => {
  const aparato = dispositivo(nubeFalsa());
  aparato.internet = false;
  aparato.cache = { [BODEGA]: { contenido: { pan: 1 }, cambios: [] } };
  assert.equal((await aparato.sinc.leer(BODEGA)).pan, 1);
  aparato.copias.set(BODEGA, { contenido: { pan: 5 }, cambios: [] });
  assert.equal((await aparato.sinc.leer(BODEGA)).pan, 5);
});

test('si se leyó con internet y no existía, sin internet se responde lo mismo, también al recargar', async () => {
  const aparato = dispositivo(nubeFalsa());
  assert.equal(await aparato.sinc.leer(MENU), null);
  aparato.internet = false;
  assert.equal(await aparato.sinc.leer(MENU), null);
  aparato.recargar();
  assert.equal(await aparato.sinc.leer(MENU), null);
  await assert.rejects(aparato.sinc.leer(BODEGA), { code: 'sin-copia' });   // esta nunca se leyó
});

// ---------- Sin internet, partiendo de "no existe" ----------

// Un celular que leyó la cuenta vacía y se quedó sin internet, y un notebook con internet.
async function celularSinInternet(ruta) {
  const nube = nubeFalsa();
  const [celular, notebook] = [dispositivo(nube), dispositivo(nube)];
  await celular.sinc.leer(ruta);
  celular.internet = false;
  celular.recargar();
  await celular.sinc.leer(ruta);
  const volver = async () => { celular.internet = true; await celular.sinc.subir(); return nube.documentos.get(ruta).contenido; };
  return { celular, notebook, volver };
}

const EJEMPLO = { productos: copia(productos), insumos: copia(insumos) };

test('si nadie más creó el documento, se sube entero, con lo que se borró sin internet', async () => {
  const { celular, volver } = await celularSinInternet(MENU);
  const uno = { ...EJEMPLO, productos: EJEMPLO.productos.slice(1) };
  await celular.sinc.guardar(MENU, uno, EJEMPLO);
  const dos = { ...uno, productos: uno.productos.slice(1) };
  await celular.sinc.guardar(MENU, dos, uno);
  assert.ok(sonIguales(await celular.sinc.leer(MENU), dos));
  assert.ok(sonIguales(await volver(), dos));
  assert.equal(celular.lista.length, 0);
});

test('si otro dispositivo ya creó el menú, borrar el del ejemplo no borra el suyo', async () => {
  const { celular, notebook, volver } = await celularSinInternet(MENU);
  // El celular reemplaza el ejemplo por otra carta, en dos pasos.
  const carta = { productos: [{ id: 'mio', nombre: 'Mío', insumos: [] }], insumos: copia(insumos) };
  const uno = { ...EJEMPLO, productos: [...EJEMPLO.productos.slice(5), ...carta.productos] };
  await celular.sinc.guardar(MENU, uno, EJEMPLO);
  await celular.sinc.guardar(MENU, carta, uno);
  // El notebook crea el menú con el ejemplo, un cambio y un producto suyo.
  const suyo = copia(EJEMPLO);
  suyo.productos[0].precioBase = 1234;
  suyo.productos.push({ id: 'suyo', nombre: 'Suyo', insumos: [] });
  await notebook.sinc.leer(MENU);
  await notebook.sinc.guardar(MENU, suyo, EJEMPLO);

  const final = await volver();
  for (const producto of suyo.productos) {
    assert.ok(sonIguales(final.productos.find((p) => p.id === producto.id), producto), producto.id);
  }
  assert.ok(final.productos.some((p) => p.id === 'mio'));
  assert.equal(final.productos.length, suyo.productos.length + 1);
  assert.equal(final.insumos.length, insumos.length);
});

test('si otro dispositivo ya creó la bodega o el negocio, tampoco se borra lo suyo', async () => {
  const enBodega = await celularSinInternet(BODEGA);
  await enBodega.celular.sinc.guardar(BODEGA, { pan: 27 }, { pan: 30 });   // vendió 3 partiendo del ejemplo
  await enBodega.notebook.sinc.guardar(BODEGA, { pan: 20, papas: 50 }, {});
  assert.deepEqual(await enBodega.volver(), { pan: 17, papas: 50 });

  const enNegocio = await celularSinInternet(RUTAS.negocio);
  const sinTipos = { ...negocio, comuna: 'Maipú', tiposEvento: negocio.tiposEvento.slice(0, 1) };
  await enNegocio.celular.sinc.guardar(RUTAS.negocio, sinTipos, negocio);
  await enNegocio.notebook.sinc.leer(RUTAS.negocio);
  await enNegocio.notebook.sinc.guardar(RUTAS.negocio, { ...negocio, nombre: 'Carrito suyo' }, negocio);
  const final = await enNegocio.volver();
  assert.equal(final.nombre, 'Carrito suyo');
  assert.equal(final.comuna, 'Maipú');
  assert.equal(final.tiposEvento.length, negocio.tiposEvento.length);
});

test('sinBorrados quita de la base lo que se borró, también dentro de una receta', () => {
  const base = { a: 1, b: 2, lista: [{ id: 'x', insumos: [{ insumoId: 'pan' }, { insumoId: 'queso' }] }, { id: 'y' }], textos: ['p', 'q'] };
  const mio = { a: 5, lista: [{ id: 'x', insumos: [{ insumoId: 'pan' }] }], textos: ['q'] };
  assert.deepEqual(sinBorrados(base, mio), { a: 1, lista: [{ id: 'x', insumos: [{ insumoId: 'pan' }] }], textos: ['q'] });
});

test('sin permiso no se usa la copia: se informa el error', async () => {
  const nube = nubeFalsa();
  const aparato = dispositivo(nube);
  aparato.copias.set(BODEGA, { contenido: { pan: 5 }, cambios: [] });
  nube.leer = () => Promise.reject(errorConCodigo('permission-denied'));
  await assert.rejects(aparato.sinc.leer(BODEGA), { code: 'permission-denied' });
});

test('dos cuentas nuevas parten del ejemplo: lo editado en una no lo pisa el ejemplo de la otra', async () => {
  const nube = nubeFalsa();
  const [celular, notebook] = [dispositivo(nube), dispositivo(nube)];
  const ejemplo = { productos: copia(productos), insumos: copia(insumos) };
  await Promise.all([celular.sinc.leer(MENU), notebook.sinc.leer(MENU)]);   // null en los dos
  const uno = copia(ejemplo); uno.productos[0].precioBase = 1;
  const dos = copia(ejemplo); dos.productos[1].precioBase = 2;
  await celular.sinc.guardar(MENU, uno, ejemplo);
  await notebook.sinc.guardar(MENU, dos, ejemplo);
  const final = nube.documentos.get(MENU).contenido;
  assert.equal(final.productos.length, productos.length);
  assert.equal(final.productos[0].precioBase, 1);
  assert.equal(final.productos[1].precioBase, 2);
});

test('un error de permisos deja el cambio pendiente y lo informa', async () => {
  const nube = nubeFalsa();
  const aparato = dispositivo(nube);
  nube.transaccion = () => Promise.reject(errorConCodigo('permission-denied'));
  await aparato.sinc.guardar(BODEGA, { pan: 1 }, {});
  assert.equal(aparato.lista.length, 1);
  assert.equal(aparato.estados.at(-1).error.code, 'permission-denied');
});

test('crearSiFalta nunca pisa lo que ya hay en la cuenta', async () => {
  const nube = nubeFalsa();
  const { sinc } = dispositivo(nube);
  assert.equal(await sinc.crearSiFalta(BODEGA, { pan: 1 }), true);
  assert.equal(await sinc.crearSiFalta(BODEGA, { pan: 99 }), false);
  assert.deepEqual(nube.documentos.get(BODEGA).contenido, { pan: 1 });
});

test('más de 1 MB no se guarda ni queda pendiente', async () => {
  const aparato = dispositivo(nubeFalsa());
  const enorme = contabilidad([{ id: 'g', descripcion: 'x'.repeat(1100000) }]);
  assert.ok(tamanoDocumento(enorme) > 1100000);
  await assert.rejects(aparato.sinc.guardar(CONTABILIDAD, enorme, contabilidad()), { code: 'muy-grande' });
  assert.equal(aparato.lista.length, 0);
});

// ---------- Subir datos y mensajes ----------

// ---------- Mala señal: internet no responde, o responde tarde ----------

const NUNCA = new Promise(() => {});
const dormir = (ms) => new Promise((seguir) => { setTimeout(seguir, ms); });

test('esperas: el límite es uno solo para todas las seguidas, y después no se espera', async () => {
  const espera = crearEspera({ limite: 80, pausa: 200 });
  const partio = Date.now();
  await espera.esperar(dormir(50));                                             // gasta parte del límite
  await assert.rejects(espera.esperar(NUNCA), { code: 'sin-respuesta' });       // usa solo lo que quedaba
  for (let i = 0; i < 5; i += 1) await assert.rejects(espera.esperar(NUNCA), { code: 'sin-respuesta' });
  assert.ok(Date.now() - partio < 180, `demoró ${Date.now() - partio} ms`);
  espera.reanudar();
  assert.equal(await espera.esperar(Promise.resolve('ok')), 'ok');
});

test('conLimite deja pasar la respuesta y los errores reales', async () => {
  assert.equal(await conLimite(Promise.resolve(3), 50), 3);
  await assert.rejects(conLimite(Promise.reject(errorConCodigo('permission-denied')), 50), { code: 'permission-denied' });
  await assert.rejects(conLimite(NUNCA, 5, 'otro'), { code: 'otro' });
});

test('una lectura que llega tarde no detiene la pantalla y se ve la próxima vez', async () => {
  const nube = nubeFalsa();
  nube.documentos.set(BODEGA, { contenido: { pan: 50 }, cambios: ['x'] });
  const leerNube = nube.leer;
  nube.leer = async (ruta) => { await dormir(60); return leerNube(ruta); };
  const aparato = dispositivo(nube, { limitar: (promesa) => conLimite(promesa, 20) });
  aparato.copias.set(BODEGA, { contenido: { pan: 10 }, cambios: [] });
  assert.deepEqual(await aparato.directo.leer(BODEGA), { pan: 10 });
  await dormir(80);
  assert.deepEqual(aparato.directo.leerConocido(BODEGA), { pan: 50 });
  assert.equal(aparato.copias.get(BODEGA).contenido.pan, 50);
});

test('una lectura atrasada no reemplaza algo más nuevo', async () => {
  const nube = nubeFalsa();
  nube.documentos.set(BODEGA, { contenido: { pan: 10 }, cambios: [] });
  let responder;
  const aparato = dispositivo(nube);
  await aparato.directo.leer(BODEGA);
  nube.leer = () => new Promise((seguir) => { responder = () => seguir({ contenido: { pan: 10 }, cambios: [] }); });
  const lectura = aparato.directo.leer(BODEGA);
  await aparato.sinc.guardar(BODEGA, { pan: 7 }, { pan: 10 });
  responder();
  assert.deepEqual(await lectura, { pan: 7 });
  assert.equal(aparato.copias.get(BODEGA).contenido.pan, 7);
});

test('guardar no espera la subida, y muchos guardados con mala señal no se pierden ni se duplican', async () => {
  const nube = nubeFalsa();
  nube.documentos.set(BODEGA, { contenido: { pan: 100, papas: 5 }, cambios: [] });
  const buena = nube.transaccion.bind(nube);
  nube.transaccion = () => NUNCA;
  const aparato = dispositivo(nube, { limiteSubida: 40, avisarA: 10 });
  await aparato.directo.leer(BODEGA);
  const partio = Date.now();
  for (let i = 0; i < 10; i += 1) {
    const bodega = aparato.directo.leerConocido(BODEGA);
    await aparato.directo.guardar(BODEGA, { ...bodega, pan: bodega.pan - 3 }, bodega);
  }
  assert.ok(Date.now() - partio < 30, `demoró ${Date.now() - partio} ms`);
  assert.equal(aparato.directo.leerConocido(BODEGA).pan, 70);
  assert.equal(aparato.lista.length, 10);
  await dormir(20);
  assert.equal(aparato.estados.at(-1).pendientes, 10);   // avisa aunque la subida siga pegada
  await dormir(50);
  nube.transaccion = buena;
  await aparato.directo.subir();
  assert.deepEqual(nube.documentos.get(BODEGA).contenido, { pan: 70, papas: 5 });
  assert.equal(aparato.lista.length, 0);
  assert.equal(aparato.estados.at(-1).pendientes, 0);
});

test('señal que va y viene a mitad de una subida: el descuento queda una sola vez', async () => {
  // Se corta después de que la cuenta guardó (la respuesta se pierde), o antes (la subida llega tarde).
  for (const corte of ['despues', 'antes']) {
    const nube = nubeFalsa();
    nube.documentos.set(BODEGA, { contenido: { pan: 10 }, cambios: [] });
    const buena = nube.transaccion.bind(nube);
    let atrasada = null;
    let cortada = true;
    nube.transaccion = async (ruta, funcion) => {
      if (!cortada) return buena(ruta, funcion);
      if (corte === 'despues') await buena(ruta, funcion);
      else atrasada = () => buena(ruta, funcion);
      return NUNCA;
    };
    const aparato = dispositivo(nube, { limiteSubida: 20 });
    await aparato.directo.leer(BODEGA);
    await aparato.directo.guardar(BODEGA, { pan: 7 }, { pan: 10 });
    await aparato.directo.subir();
    assert.equal(aparato.lista.length, 1, corte);                // no se sabe si llegó: sigue pendiente
    assert.equal(aparato.directo.leerConocido(BODEGA).pan, 7, corte);
    aparato.internet = false;
    await aparato.directo.subir();
    aparato.internet = true;
    cortada = false;
    await aparato.directo.subir();
    await atrasada?.();                                          // la que estaba pegada llega al final
    assert.equal(nube.documentos.get(BODEGA).contenido.pan, 7, corte);
    assert.equal(aparato.lista.length, 0, corte);
    assert.equal((await aparato.directo.leer(BODEGA)).pan, 7, corte);
  }
});

test('si no se puede anotar en el navegador, guardar falla y no queda nada a medias', async () => {
  const nube = nubeFalsa();
  nube.documentos.set(BODEGA, { contenido: { pan: 10 }, cambios: [] });
  const sinc = crearSincronizador({
    nube, enLinea: () => true,
    pendientes: { leer: () => [], escribir: () => { throw Object.assign(new Error('lleno'), { name: 'QuotaExceededError' }); } },
  });
  await sinc.leer(BODEGA);
  await assert.rejects(sinc.guardar(BODEGA, { pan: 7 }, { pan: 10 }), { name: 'QuotaExceededError' });
  assert.equal(sinc.leerConocido(BODEGA).pan, 10);
  assert.equal(nube.documentos.get(BODEGA).contenido.pan, 10);
});

test('si el menú de otro llega mientras se edita el ejemplo, no se borra lo suyo', async () => {
  const nube = nubeFalsa();
  const aparato = dispositivo(nube);
  await aparato.directo.leer(MENU);
  nube.documentos.set(MENU, { contenido: copia(EJEMPLO), cambios: ['del-otro'] });
  await aparato.directo.leer(MENU);                              // llegó por detrás
  await aparato.directo.guardar(MENU, { ...EJEMPLO, productos: EJEMPLO.productos.slice(1) }, EJEMPLO, { nuevo: true });
  await aparato.directo.subir();
  assert.equal(nube.documentos.get(MENU).contenido.productos.length, EJEMPLO.productos.length);
});

test('resumen de lo que se sube: solo lo que falta en la cuenta', () => {
  const navegador = { menu: { productos, insumos }, bodega: { pan: 1, papas: 0 }, negocio, contabilidad: null };
  const { porSubir, yaEstan } = resumenDeSubida(navegador, { menu: { productos: [], insumos: [] } });
  assert.deepEqual(porSubir.map((p) => p.parte), ['negocio', 'bodega']);
  assert.match(porSubir[0].detalle, /3 tipos de evento/);
  assert.equal(porSubir[1].detalle, '1 insumo con stock');
  assert.deepEqual(yaEstan, ['Menú']);
});

test('mensajes de error en español', () => {
  assert.match(mensajeDeError({ code: 'auth/wrong-password' }), /no son correctos/);
  assert.match(mensajeDeError({ code: 'auth/internal-error', message: 'x INVALID_LOGIN_CREDENTIALS' }), /no son correctos/);
  assert.match(mensajeDeError({ code: 'auth/network-request-failed' }), /internet/);
  assert.equal(mensajeDeError({ code: 'sin-copia' }),
    'Sin internet y sin copia en este celular: conéctate una vez para descargar tus datos.');
  assert.match(mensajeDeError({ code: 'auth/popup-blocked' }), /ventana/);
  assert.match(mensajeDeError({ code: 'otra-cosa' }), /Vuelve a intentarlo/);
  assert.match(mensajeDeError(undefined), /Vuelve a intentarlo/);
});

// ---------- Avisos de la cuenta ----------

test('esAnterior reconoce un documento viejo por sus cambios', () => {
  const doc = (cambios, contenido = {}) => ({ contenido, cambios });
  assert.equal(esAnterior(doc(['a']), doc(['a', 'b'])), true);
  assert.equal(esAnterior(doc([]), doc(['a'])), true);
  assert.equal(esAnterior(doc(['a', 'b']), doc(['a'])), false);
  assert.equal(esAnterior(doc(['a']), doc(['a'])), false);
  assert.equal(esAnterior(doc(['a']), doc([])), false);
  assert.equal(esAnterior(doc(['b', 'c', 'd']), doc(['a', 'b'])), false);   // solo se guardan los últimos
  assert.equal(esAnterior(doc(['x']), doc(['a', 'b'])), false);             // no se sabe: se acepta
  // La devolución del sobrante no agrega un cambio, pero tampoco se pierde.
  assert.equal(esAnterior(doc(['a']), doc(['a'], { sobranteDevuelto: true })), true);
  assert.equal(esAnterior(doc(['a'], { sobranteDevuelto: true }), doc(['a'])), false);
});

test('una subida que responde tarde no tapa un aviso más nuevo, y una lectura más nueva sí entra', async () => {
  const ruta = 'eventos/x';
  const venta = (id) => ({ id, hora: id });
  const cuenta = { contenido: { id: 'x', estado: 'en-curso', ventas: [], enCurso: {} }, cambios: ['inicio'] };
  let lista = [];
  let avisar;
  let responderLectura;
  let lento = false;
  const uno = crearSincronizador({
    enLinea: () => true,
    pendientes: { leer: () => structuredClone(lista), escribir: (nueva) => { lista = structuredClone(nueva); } },
    nube: {
      leer: () => (lento ? new Promise((responder) => { responderLectura = responder; }) : Promise.resolve(structuredClone(cuenta))),
      async transaccion(_, funcion) {
        Object.assign(cuenta, structuredClone(funcion(structuredClone(cuenta))));
        cuenta.contenido.ventas.push(venta('2'));       // otro celular vende justo después…
        cuenta.cambios.push('del-otro');
        avisar(structuredClone(cuenta));                // …y ese aviso llega antes que la respuesta
      },
      escuchar: (_, alLlegar) => { avisar = alLlegar; return () => {}; },
    },
  });
  const base = await uno.leer(ruta);
  let avisos = 0;
  uno.escuchar(ruta, () => { avisos += 1; });
  await uno.guardar(ruta, { ...base, ventas: [venta('1')] }, base);
  await uno.subir();
  const ids = () => uno.leerConocido(ruta).ventas.map((v) => v.id);
  assert.deepEqual(ids(), ['1', '2']);
  assert.equal(avisos, 1);

  // Se pide una lectura; antes de que responda llega un aviso viejo. La lectura trae algo más nuevo.
  lento = true;
  const antes = structuredClone(cuenta);
  const leyendo = uno.leer(ruta);
  avisar(antes);
  responderLectura({ contenido: { ...antes.contenido, ventas: [...antes.contenido.ventas, venta('3')] }, cambios: [...antes.cambios, 'nuevo'] });
  await leyendo;
  assert.deepEqual(ids(), ['1', '2', '3']);
  avisar(antes);   // repetido y viejo: no cambia nada ni avisa
  assert.deepEqual(ids(), ['1', '2', '3']);
  assert.equal(avisos, 2);
});
