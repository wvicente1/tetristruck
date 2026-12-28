// Pruebas de js/firebase.js: que cada dato se lea y se guarde en el lugar correcto (cuenta o navegador).
// Se corren con: node --test. Firebase de verdad se prueba en el navegador.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { crearSincronizador } from './logica/cuenta.js';

const guardado = new Map();
globalThis.localStorage = {
  getItem: (clave) => (guardado.has(clave) ? guardado.get(clave) : null),
  setItem: (clave, valor) => guardado.set(clave, String(valor)),
};

const { conectarFirebase, usuarioActual, cambiosPendientes, crearAlmacen } = await import('./firebase.js');

let sesion;       // null = sin sesión
let documentos;   // la cuenta de mentira

function abrirSesion() {
  let pendientes = [];
  return crearSincronizador({
    nube: {
      leer: async (ruta) => structuredClone(documentos.get(ruta) ?? null),
      transaccion: async (ruta, funcion) => {
        const nuevo = funcion(structuredClone(documentos.get(ruta) ?? null));
        if (nuevo) documentos.set(ruta, structuredClone(nuevo));
      },
    },
    pendientes: { leer: () => pendientes, escribir: (lista) => { pendientes = lista; } },
    enLinea: () => true,
  });
}

const crear = () => crearAlmacen({
  ruta: 'datos/menu',
  clave: 'prueba-menu',
  validar: (dato) => (Array.isArray(dato?.productos) ? dato : null),
  porDefecto: () => ({ productos: [{ id: 'ejemplo', precio: 1 }] }),
  soloCampos: ['productos'],
  obtenerSesion: async () => sesion,
});

beforeEach(() => {
  guardado.clear();
  documentos = new Map();
  sesion = null;
});

test('sin configuración (como en Node) no hay Firebase, y nada falla', async () => {
  assert.equal(await conectarFirebase(), null);
  assert.equal(usuarioActual(), null);
  assert.equal(cambiosPendientes(), 0);
});

test('sin sesión se usa solo el navegador', async () => {
  const almacen = crear();
  assert.equal(await almacen.existe(), false);
  const menu = await almacen.leer();
  menu.productos[0].precio = 2;
  await almacen.guardar({ ...menu, otro: 'no se guarda' });
  assert.deepEqual(JSON.parse(guardado.get('prueba-menu')), { productos: [{ id: 'ejemplo', precio: 2 }] });
  assert.equal(await almacen.existe(), true);
  assert.equal(documentos.size, 0);
});

test('con sesión se lee lo de la cuenta, no el ejemplo ni lo del navegador', async () => {
  guardado.set('prueba-menu', JSON.stringify({ productos: [{ id: 'navegador', precio: 1 }] }));
  documentos.set('datos/menu', { contenido: { productos: [{ id: 'cuenta', precio: 5 }] }, cambios: [] });
  sesion = abrirSesion();
  const almacen = crear();
  assert.equal(await almacen.existe(), true);
  assert.deepEqual((await almacen.leer()).productos, [{ id: 'cuenta', precio: 5 }]);
  assert.deepEqual((await almacen.leer({ conocido: true })).productos, [{ id: 'cuenta', precio: 5 }]);
});

test('con sesión se guarda en la cuenta, sin tocar el navegador ni lo que cambió otro dispositivo', async () => {
  documentos.set('datos/menu', { contenido: { productos: [{ id: 'a', precio: 1 }, { id: 'b', precio: 1 }] }, cambios: [] });
  sesion = abrirSesion();
  const almacen = crear();
  const menu = await almacen.leer();
  documentos.get('datos/menu').contenido.productos[1].precio = 9;   // otro dispositivo
  menu.productos[0].precio = 2;
  await almacen.guardar(menu);
  await sesion.subir();   // guardar no espera la subida
  assert.deepEqual(documentos.get('datos/menu').contenido.productos, [{ id: 'a', precio: 2 }, { id: 'b', precio: 9 }]);
  menu.productos[0].precio = 3;   // guardar otra vez desde la misma pantalla tampoco pisa al otro
  await almacen.guardar(menu);
  await sesion.subir();
  assert.deepEqual(documentos.get('datos/menu').contenido.productos, [{ id: 'a', precio: 3 }, { id: 'b', precio: 9 }]);
  assert.equal(guardado.size, 0);
});

test('con la cuenta vacía se parte del ejemplo, y leer no crea nada', async () => {
  sesion = abrirSesion();
  const almacen = crear();
  assert.equal(await almacen.existe(), false);
  assert.equal((await almacen.leer()).productos[0].id, 'ejemplo');
  assert.equal(documentos.size, 0);
});

test('si la sesión cambia con la pantalla abierta, no se guarda en el lado equivocado', async () => {
  const almacen = crear();
  const menu = await almacen.leer();
  sesion = abrirSesion();
  await assert.rejects(almacen.guardar(menu), { code: 'sesion-cambiada' });
  assert.equal(documentos.size + guardado.size, 0);
});

test('subir los datos del navegador: solo si la cuenta no los tiene, y sin borrar la copia', async () => {
  const texto = JSON.stringify({ productos: [{ id: 'navegador', precio: 1 }] });
  guardado.set('prueba-menu', texto);
  const almacen = crear();
  await assert.rejects(almacen.subirDelNavegador(), { code: 'sesion-cambiada' });
  sesion = abrirSesion();
  assert.equal(await almacen.subirDelNavegador(), true);
  assert.equal((await almacen.leer()).productos[0].id, 'navegador');
  assert.equal(await almacen.subirDelNavegador(), false);
  assert.equal(guardado.get('prueba-menu'), texto);
});
