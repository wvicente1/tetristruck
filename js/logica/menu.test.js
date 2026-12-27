// Pruebas de js/logica/menu.js. Se corren con: node --test
// Todos los datos son inventados (un carrito de sándwiches de prueba).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  minutosSugeridos, completarProductos, costoDelProducto, margenPorUnidad, agruparPorCategoria,
  categoriasDelMenu, idDesdeNombre, revisarProducto, revisarCarta,
} from './menu.js';

const insumos = [
  { id: 'pan', nombre: 'Pan', unidad: 'unid.', costo: 100, factorRendimiento: 1 },
  { id: 'queso', nombre: 'Queso', unidad: 'g', costo: 10, factorRendimiento: 1 },
  { id: 'tomate', nombre: 'Tomate', unidad: 'g', costo: 2, factorRendimiento: 1.5 },
  { id: 'vaso', nombre: 'Vaso', unidad: 'unid.', costo: 50, factorRendimiento: 1 },
];

function sandwich(cambios = {}) {
  return {
    id: 'sandwich', categoria: 'Sándwiches', nombre: 'Sándwich de prueba', precioBase: 3000,
    popularidad: 'normal', minutosPreparacion: 4,
    insumos: [{ insumoId: 'pan', cantidad: 1 }, { insumoId: 'queso', cantidad: 50 }, { insumoId: 'tomate', cantidad: 20 }],
    ...cambios,
  };
}

// ---------- Minutos ----------

test('minutosSugeridos según la categoría, y 5 en una categoría que no conoce', () => {
  assert.equal(minutosSugeridos('Comida'), 8);
  assert.equal(minutosSugeridos('Empanadas'), 4);
  assert.equal(minutosSugeridos('Papas'), 6);
  assert.equal(minutosSugeridos('Bebidas'), 1);
  assert.equal(minutosSugeridos('Jugos naturales'), 3);
  assert.equal(minutosSugeridos('Sándwiches'), 5);
});

test('completarProductos agrega minutos y popularidad que falten, sin tocar los que vienen', () => {
  const originales = [
    { id: 'a', categoria: 'Papas', nombre: 'A', precioBase: 1000, insumos: [{ insumoId: 'pan', cantidad: 1 }] },
    { id: 'b', categoria: 'Papas', nombre: 'B', precioBase: 1000, popularidad: 'poco', minutosPreparacion: 0, insumos: [] },
  ];
  const [a, b] = completarProductos(originales);
  assert.equal(a.minutosPreparacion, 6);
  assert.equal(a.popularidad, 'normal');
  assert.equal(b.minutosPreparacion, 0);
  assert.equal(b.popularidad, 'poco');
});

test('completarProductos trabaja con copias: no cambia los originales', () => {
  const originales = [{ id: 'a', categoria: 'Papas', nombre: 'A', precioBase: 1000, insumos: [{ insumoId: 'pan', cantidad: 1 }] }];
  const [copia] = completarProductos(originales);
  copia.insumos[0].cantidad = 99;
  assert.equal(originales[0].insumos[0].cantidad, 1);
  assert.equal(originales[0].minutosPreparacion, undefined);
});

// ---------- Costos ----------

test('costoDelProducto suma la receta con el factor de rendimiento', () => {
  // pan 100 + queso 50 × 10 + tomate 20 × 1,5 × 2 = 100 + 500 + 60
  assert.equal(costoDelProducto(sandwich(), insumos), 660);
});

test('costoDelProducto acepta costos con decimales', () => {
  const producto = sandwich({ insumos: [{ insumoId: 'queso', cantidad: 3 }] });
  const conDecimales = [{ id: 'queso', costo: 1.05, factorRendimiento: 1 }];
  assert.ok(Math.abs(costoDelProducto(producto, conDecimales) - 3.15) < 1e-9);
});

test('costoDelProducto salta un insumo que ya no existe', () => {
  const producto = sandwich({ insumos: [{ insumoId: 'pan', cantidad: 2 }, { insumoId: 'borrado', cantidad: 5 }] });
  assert.equal(costoDelProducto(producto, insumos), 200);
});

test('margenPorUnidad = precio base − costo, y puede ser negativo', () => {
  assert.equal(margenPorUnidad(sandwich(), insumos), 2340);
  assert.equal(margenPorUnidad(sandwich({ precioBase: 500 }), insumos), -160);
});

// ---------- Orden ----------

test('agruparPorCategoria respeta el orden en que aparece cada categoría', () => {
  const productos = [
    { id: 'a', categoria: 'Bebidas' }, { id: 'b', categoria: 'Sándwiches' }, { id: 'c', categoria: 'Bebidas' },
  ];
  assert.deepEqual(agruparPorCategoria(productos), [
    { categoria: 'Bebidas', productos: [productos[0], productos[2]] },
    { categoria: 'Sándwiches', productos: [productos[1]] },
  ]);
  assert.deepEqual(categoriasDelMenu(productos), ['Bebidas', 'Sándwiches']);
});

test('idDesdeNombre quita tildes y signos, y no repite ids', () => {
  assert.equal(idDesdeNombre('Té verde (grande)', []), 'te-verde-grande');
  assert.equal(idDesdeNombre('Ñoquis', []), 'noquis');
  assert.equal(idDesdeNombre('Té', ['te']), 'te-2');
  assert.equal(idDesdeNombre('Té', ['te', 'te-2']), 'te-3');
  assert.equal(idDesdeNombre('¡¡!!', []), 'producto');
});

// ---------- Revisar un producto ----------

test('revisarProducto: un producto bien hecho no tiene errores', () => {
  assert.deepEqual(revisarProducto(sandwich(), insumos), []);
});

test('revisarProducto detecta nombre, categoría, precio, popularidad y minutos malos', () => {
  const errores = revisarProducto(sandwich({
    nombre: '  ', categoria: '', precioBase: 2500.5, popularidad: 'harto', minutosPreparacion: -1,
  }), insumos);
  assert.equal(errores.length, 5);
});

test('revisarProducto pide al menos un insumo en la receta', () => {
  assert.deepEqual(revisarProducto(sandwich({ insumos: [] }), insumos), ['La receta necesita al menos un insumo.']);
});

test('revisarProducto detecta insumos que no existen, repetidos y cantidades malas', () => {
  const errores = revisarProducto(sandwich({
    insumos: [
      { insumoId: 'pan', cantidad: 1 }, { insumoId: 'pan', cantidad: 1 },
      { insumoId: 'jamon', cantidad: 2 }, { insumoId: 'queso', cantidad: 0 },
    ],
  }), insumos);
  assert.equal(errores.length, 3);
  assert.match(errores.join(' '), /repetido/);
  assert.match(errores.join(' '), /"jamon" no existe/);
  assert.match(errores.join(' '), /"Queso" debe ser mayor que 0/);
  assert.match(errores.join(' '), /"Pan" está repetido/);
});

test('revisarProducto acepta 0 minutos de preparación', () => {
  assert.deepEqual(revisarProducto(sandwich({ minutosPreparacion: 0 }), insumos), []);
});

// ---------- Revisar una carta importada ----------

function cartaDePrueba() {
  return {
    version: 1,
    nombre: 'Carrito de prueba',
    insumos: [
      { id: 'pan', nombre: 'Pan', unidad: 'unid.', costo: 100, compra: { nombre: 'bolsa de 10', cantidad: 10 }, destino: 'proximo' },
      { id: 'queso', nombre: 'Queso', unidad: 'g', costo: 9.5, compra: { nombre: 'kg', cantidad: 1000 }, factorRendimiento: 1, destino: 'bota' },
      { id: 'vaso', nombre: 'Vaso', unidad: 'unid.', costo: 50, compra: { nombre: 'paquete de 50', cantidad: 50 } },
    ],
    productos: [
      { id: 'sandwich', categoria: 'Sándwiches', nombre: 'Sándwich', precioBase: 3000, insumos: [{ insumoId: 'pan', cantidad: 1 }, { insumoId: 'queso', cantidad: 40 }] },
      { id: 'agua', categoria: 'Bebidas', nombre: 'Agua', precioBase: 1000, popularidad: 'mucho', minutosPreparacion: 0, insumos: [{ insumoId: 'vaso', cantidad: 1 }] },
    ],
  };
}

test('revisarCarta acepta una carta bien hecha y arma el resumen', () => {
  const { errores, menu, resumen } = revisarCarta(cartaDePrueba());
  assert.deepEqual(errores, []);
  assert.deepEqual(resumen, {
    nombre: 'Carrito de prueba', productos: 2, insumos: 3,
    categorias: [{ categoria: 'Sándwiches', cantidad: 1 }, { categoria: 'Bebidas', cantidad: 1 }],
  });
  assert.equal(menu.productos[0].minutosPreparacion, 5);   // no lo traía: se sugiere
  assert.equal(menu.productos[0].popularidad, 'normal');
  assert.equal(menu.productos[1].minutosPreparacion, 0);
  assert.equal(menu.insumos[0].factorRendimiento, 1);      // no lo traía: 1
});

test('revisarCarta no cambia la carta original', () => {
  const carta = cartaDePrueba();
  revisarCarta(carta);
  assert.deepEqual(carta, cartaDePrueba());
});

test('revisarCarta rechaza un archivo sin las listas', () => {
  assert.equal(revisarCarta(null).errores.length, 1);
  assert.equal(revisarCarta({ productos: [] }).errores.length, 1);
  assert.equal(revisarCarta({ insumos: [], productos: [] }).errores.length, 1);
});

test('revisarCarta detecta ids repetidos y vacíos', () => {
  const carta = cartaDePrueba();
  carta.insumos.push({ ...carta.insumos[0] });
  carta.productos.push({ ...carta.productos[1], id: '' });
  const { errores, menu } = revisarCarta(carta);
  assert.match(errores.join(' '), /insumo "pan" está repetido/);
  assert.match(errores.join(' '), /producto sin id/);
  assert.equal(menu, undefined);
});

test('revisarCarta detecta recetas con insumos que no existen', () => {
  const carta = cartaDePrueba();
  carta.productos[0].insumos.push({ insumoId: 'jamon', cantidad: 2 });
  assert.match(revisarCarta(carta).errores.join(' '), /Sándwich.*"jamon" no existe/);
});

test('revisarCarta detecta números malos en insumos y productos', () => {
  const carta = cartaDePrueba();
  carta.insumos[0].costo = '100';
  carta.insumos[1].compra = { nombre: 'kg', cantidad: 0 };
  carta.insumos[2].destino = 'regalar';
  carta.productos[1].precioBase = -1000;
  carta.productos[1].minutosPreparacion = 'rápido';
  const { errores } = revisarCarta(carta);
  assert.equal(errores.length, 5);
});

test('revisarCarta exige cómo se compra cada insumo', () => {
  const erroresCon = (compra) => {
    const carta = cartaDePrueba();
    carta.insumos[2].compra = compra;
    return revisarCarta(carta).errores;
  };
  for (const compra of [undefined, null, 'paquete']) {
    assert.equal(erroresCon(compra).length, 1);
    assert.match(erroresCon(compra)[0], /"Vaso": falta cómo se compra/);
  }
  assert.match(erroresCon({ nombre: ' ', cantidad: 50 }).join(' '), /falta el nombre de cómo se compra/);
  assert.match(erroresCon({ nombre: 'paquete' }).join(' '), /cantidad que trae cada compra/);
  assert.match(erroresCon({ nombre: 'paquete', cantidad: 0 }).join(' '), /cantidad que trae cada compra/);
  assert.equal(erroresCon({}).length, 2);
});

test('revisarCarta no se cae con elementos vacíos', () => {
  const carta = cartaDePrueba();
  carta.insumos.push(null);
  carta.productos.push(null);
  assert.ok(revisarCarta(carta).errores.length > 0);
});
