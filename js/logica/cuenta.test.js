// Pruebas de js/logica/cuenta.js. Se corren con: node --test
// Firestore se reemplaza por una versión de mentira en memoria, compartida por dos "dispositivos".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  elegirDestino, RUTAS, partesDeRuta, sonIguales, combinar, combinarBodega, combinarMenu, soloCambios, sinBorrados,
  tamanoDocumento, crearSincronizador, resumenDeSubida, mensajeDeError, errorConCodigo,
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

function dispositivo(nube) {
  const aparato = { internet: true, lista: [], estados: [], copias: new Map() };
  const conInternet = (funcion) => (...datos) => {
    if (!aparato.internet) return Promise.reject(errorConCodigo('unavailable'));
    return funcion(...datos);
  };
  // Cerrar y volver a abrir la app: se pierde la memoria, pero quedan los pendientes y las copias.
  aparato.recargar = () => { aparato.sinc = crearSincronizador({
    nube: {
      leer: conInternet((r) => nube.leer(r)),
      leerCache: async (r) => aparato.cache?.[r] ?? null,
      transaccion: conInternet((r, f) => nube.transaccion(r, f)),
    },
    copias: { leer: (r) => copia(aparato.copias.get(r)), escribir: (r, d) => aparato.copias.set(r, copia(d)) },
    pendientes: { leer: () => copia(aparato.lista), escribir: (lista) => { aparato.lista = copia(lista); } },
    enLinea: () => aparato.internet,
    alCambiar: (estado) => aparato.estados.push(estado),
  }); };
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
