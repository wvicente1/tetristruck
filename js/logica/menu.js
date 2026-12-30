// Cálculos y revisiones del Menú (productos y sus recetas). Solo cálculos, sin pantalla.
// Responsable: Persona 1 (Simon).
//
// Un producto tiene los mismos campos que datos-simulados/catalogo.js:
//   { id, categoria, nombre, precioBase, popularidad, minutosPreparacion, insumos: [{ insumoId, cantidad }] }
// "insumos" es la receta: cuánto de cada insumo lleva UNA unidad del producto.
// "minutosPreparacion" lo usa Cocina para la espera estimada (nombre propuesto por Matias).

import { costoUnitario } from './newsvendor.js';

export const POPULARIDADES = ['mucho', 'normal', 'poco'];
export const DESTINOS = ['bota', 'proximo'];

// Minutos de preparación que se sugieren si un producto no trae los suyos.
export const MINUTOS_POR_CATEGORIA = { Comida: 8, Empanadas: 4, Papas: 6, Bebidas: 1, 'Jugos naturales': 3 };
export const MINUTOS_OTRA_CATEGORIA = 5;

export function minutosSugeridos(categoria) {
  return MINUTOS_POR_CATEGORIA[categoria] ?? MINUTOS_OTRA_CATEGORIA;
}

// Copia de los productos, completando lo que falte: minutos (según la categoría) y popularidad.
export function completarProductos(productos) {
  return productos.map((producto) => ({
    ...producto,
    popularidad: producto.popularidad ?? 'normal',
    minutosPreparacion: producto.minutosPreparacion ?? minutosSugeridos(producto.categoria),
    insumos: producto.insumos.map((item) => ({ ...item })),
  }));
}

// ---------- Costos ----------

// Costo de los insumos de una unidad del producto (usa costoUnitario de newsvendor.js,
// que cuenta el factor de rendimiento). Si la receta nombra un insumo que no existe, se salta.
export function costoDelProducto(producto, insumos) {
  const ids = new Set(insumos.map((insumo) => insumo.id));
  const receta = producto.insumos.filter((item) => ids.has(item.insumoId));
  return costoUnitario({ ...producto, insumos: receta }, insumos);
}

// Lo que queda por unidad: precio base − costo de insumos. Puede ser negativo.
export function margenPorUnidad(producto, insumos) {
  return producto.precioBase - costoDelProducto(producto, insumos);
}

// ---------- Orden en pantalla ----------

// [{ categoria, productos }] en el orden en que aparece cada categoría por primera vez.
export function agruparPorCategoria(productos) {
  const grupos = new Map();
  for (const producto of productos) {
    if (!grupos.has(producto.categoria)) grupos.set(producto.categoria, []);
    grupos.get(producto.categoria).push(producto);
  }
  return [...grupos].map(([categoria, lista]) => ({ categoria, productos: lista }));
}

export function categoriasDelMenu(productos) {
  return agruparPorCategoria(productos).map((grupo) => grupo.categoria);
}

// "Té verde (grande)" → "te-verde-grande". Si ya existe, le agrega -2, -3…
export function idDesdeNombre(nombre, idsUsados) {
  const base = String(nombre)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // quita tildes
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'producto';
  const usados = new Set(idsUsados);
  let id = base;
  for (let n = 2; usados.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

// ---------- Revisiones ----------

function esNumero(valor) {
  return typeof valor === 'number' && Number.isFinite(valor);
}

function esTexto(valor) {
  return typeof valor === 'string' && valor.trim() !== '';
}

// Revisa un producto. Devuelve la lista de problemas (vacía si está bien).
export function revisarProducto(producto, insumos) {
  const errores = [];
  if (!esTexto(producto.nombre)) errores.push('Falta el nombre.');
  if (!esTexto(producto.categoria)) errores.push('Falta la categoría.');
  if (!Number.isInteger(producto.precioBase) || producto.precioBase < 1) {
    errores.push('El precio base debe ser un número entero de pesos, mayor que 0.');
  }
  if (!POPULARIDADES.includes(producto.popularidad)) {
    errores.push('La popularidad debe ser mucho, normal o poco.');
  }
  if (!esNumero(producto.minutosPreparacion) || producto.minutosPreparacion < 0) {
    errores.push('Los minutos de preparación deben ser 0 o más.');
  }
  if (!Array.isArray(producto.insumos) || producto.insumos.length === 0) {
    errores.push('La receta necesita al menos un insumo.');
    return errores;
  }
  const vistos = new Set();
  for (const item of producto.insumos) {
    const insumo = insumos.find((elemento) => elemento.id === item.insumoId);
    const nombre = insumo?.nombre ?? item.insumoId;   // en los mensajes, el nombre se entiende mejor que el id
    if (!insumo) errores.push(`El insumo "${item.insumoId}" no existe.`);
    else if (vistos.has(item.insumoId)) errores.push(`El insumo "${nombre}" está repetido en la receta.`);
    if (!esNumero(item.cantidad) || item.cantidad <= 0) {
      errores.push(`La cantidad de "${nombre}" debe ser mayor que 0.`);
    }
    vistos.add(item.insumoId);
  }
  return errores;
}

// Una carta importada puede venir de otra persona: no se confía en nada de lo que trae. Los ids son solo
// letras, números y guiones (terminan dentro del HTML de las pantallas) y los textos tienen un largo máximo,
// igual que los campos para escribirlos a mano.
const FORMATO_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const LARGO_MAXIMO = { nombre: 60, categoria: 40, unidad: 15, 'cómo se compra': 40 };
export const MAXIMO_EN_CARTA = 500;   // productos o insumos
// Muy por sobre lo que usa un food truck: solo frenan números absurdos, que descuadran los totales.
const NUMERO_MAXIMO = {
  costo: 10000000, 'lo que trae cada compra': 10000000, 'factor de rendimiento': 10, 'días que dura': 3650,
  'precio base': 10000000, 'minutos de preparación': 600, 'cantidad de la receta': 1000000,
};

const esIdValido = (id) => FORMATO_ID.test(id) && !(id in Object.prototype);

// Los textos de { campo: valor } que se pasan del largo máximo.
function textosLargos(textos) {
  return Object.entries(textos)
    .filter(([campo, valor]) => typeof valor === 'string' && valor.length > LARGO_MAXIMO[campo])
    .map(([campo]) => `el texto de "${campo}" es muy largo (máximo ${LARGO_MAXIMO[campo]} letras)`);
}

// Los números de [[campo, valor], ...] que se pasan del máximo.
function numerosGigantes(numeros) {
  return numeros.filter(([campo, valor]) => valor > NUMERO_MAXIMO[campo])
    .map(([campo]) => `el número de "${campo}" es demasiado grande (máximo ${NUMERO_MAXIMO[campo].toLocaleString('es-CL')})`);
}

function revisarInsumo(insumo) {
  const errores = [];
  const nombre = insumo.nombre ?? insumo.id;
  if (!esTexto(insumo.nombre)) errores.push('falta el nombre');
  if (!esTexto(insumo.unidad)) errores.push('falta la unidad');
  if (!esNumero(insumo.costo) || insumo.costo < 0) errores.push('el costo debe ser 0 o más');
  if (!insumo.compra || typeof insumo.compra !== 'object') {
    errores.push('falta cómo se compra ("compra", con "nombre" y "cantidad")');
  } else {
    if (!esTexto(insumo.compra.nombre)) errores.push('falta el nombre de cómo se compra (ej.: bolsa de 10)');
    if (!esNumero(insumo.compra.cantidad) || insumo.compra.cantidad <= 0) {
      errores.push('la cantidad que trae cada compra debe ser mayor que 0');
    }
  }
  if (insumo.factorRendimiento !== undefined
    && (!esNumero(insumo.factorRendimiento) || insumo.factorRendimiento <= 0)) {
    errores.push('el factor de rendimiento debe ser mayor que 0');
  }
  if (insumo.destino !== undefined && !DESTINOS.includes(insumo.destino)) {
    errores.push('el destino debe ser "bota" o "proximo"');
  }
  if (insumo.duraDias !== undefined && (!Number.isInteger(insumo.duraDias) || insumo.duraDias < 1)) {
    errores.push('los días que dura deben ser un número entero mayor que 0');
  }
  errores.push(...textosLargos({ nombre: insumo.nombre, unidad: insumo.unidad, 'cómo se compra': insumo.compra?.nombre }));
  errores.push(...numerosGigantes([
    ['costo', insumo.costo], ['lo que trae cada compra', insumo.compra?.cantidad],
    ['factor de rendimiento', insumo.factorRendimiento], ['días que dura', insumo.duraDias],
  ]));
  return errores.map((error) => `Insumo "${nombre}": ${error}.`);
}

// Ids vacíos, repetidos o con símbolos de una lista.
function revisarIds(lista, queEs) {
  const errores = [];
  const vistos = new Set();
  for (const elemento of lista) {
    if (!esTexto(elemento?.id)) errores.push(`Hay un ${queEs} sin id.`);
    else if (!esIdValido(elemento.id)) {
      errores.push(`El id de ${queEs} "${elemento.id.slice(0, 30)}" no sirve: solo letras, números y guiones.`);
    } else if (vistos.has(elemento.id)) errores.push(`El id de ${queEs} "${elemento.id}" está repetido.`);
    vistos.add(elemento?.id);
  }
  return errores;
}

// Copia solo los campos que la app conoce: cualquier otra cosa que traiga el archivo se descarta.
function soloCampos(objeto, campos) {
  return Object.fromEntries(campos.filter((campo) => objeto[campo] !== undefined).map((campo) => [campo, objeto[campo]]));
}

function limpiarInsumo(insumo) {
  const { nombre, cantidad } = insumo.compra;
  return {
    ...soloCampos(insumo, ['id', 'nombre', 'unidad', 'costo', 'destino', 'duraDias']),
    compra: { nombre, cantidad },
    ...(insumo.clave !== undefined && { clave: insumo.clave === true }),
    factorRendimiento: insumo.factorRendimiento ?? 1,
  };
}

function limpiarProducto(producto) {
  return {
    ...soloCampos(producto, ['id', 'categoria', 'nombre', 'precioBase', 'popularidad', 'minutosPreparacion']),
    insumos: producto.insumos.map(({ insumoId, cantidad }) => ({ insumoId, cantidad })),
  };
}

// Revisa una carta importada ({ nombre, insumos, productos }). Si un producto no trae
// popularidad o minutos, se completan (no es error). Devuelve { errores, menu, resumen }:
// menu y resumen solo vienen si no hay errores.
export function revisarCarta(carta) {
  if (!carta || !Array.isArray(carta.insumos) || !Array.isArray(carta.productos)) {
    return { errores: ['El archivo no tiene las listas "insumos" y "productos".'] };
  }
  if (carta.insumos.length === 0 || carta.productos.length === 0) {
    return { errores: ['La carta debe tener al menos un insumo y un producto.'] };
  }
  if (carta.insumos.length > MAXIMO_EN_CARTA || carta.productos.length > MAXIMO_EN_CARTA) {
    return { errores: [`La carta es muy grande: máximo ${MAXIMO_EN_CARTA} productos y ${MAXIMO_EN_CARTA} insumos.`] };
  }
  const esObjeto = (elemento) => elemento !== null && typeof elemento === 'object';
  if (!carta.insumos.every(esObjeto) || !carta.productos.every(esObjeto)) {
    return { errores: ['Hay insumos o productos vacíos en el archivo.'] };
  }
  const errores = [...revisarIds(carta.insumos, 'insumo'), ...revisarIds(carta.productos, 'producto')];
  for (const insumo of carta.insumos) errores.push(...revisarInsumo(insumo));

  for (const producto of carta.productos) {
    if (!Array.isArray(producto.insumos) || !producto.insumos.every(esObjeto)) {
      errores.push(`Producto "${producto.nombre ?? producto.id}": falta la receta.`);
      continue;
    }
    const completo = completarProductos([producto])[0];
    const largos = textosLargos({ nombre: producto.nombre, categoria: producto.categoria });
    const gigantes = numerosGigantes([
      ['precio base', producto.precioBase], ['minutos de preparación', producto.minutosPreparacion],
      ...producto.insumos.map(({ cantidad }) => ['cantidad de la receta', cantidad]),
    ]);
    for (const error of [...revisarProducto(completo, carta.insumos), ...largos, ...gigantes]) {
      errores.push(`Producto "${producto.nombre ?? producto.id}": ${error}`);
    }
  }
  if (errores.length > 0) return { errores };

  const insumos = carta.insumos.map(limpiarInsumo);
  const productos = completarProductos(carta.productos.map(limpiarProducto));
  const resumen = {
    nombre: esTexto(carta.nombre) ? carta.nombre.slice(0, LARGO_MAXIMO.nombre) : 'Carta sin nombre',
    productos: productos.length,
    insumos: insumos.length,
    categorias: agruparPorCategoria(productos).map((grupo) => ({
      categoria: grupo.categoria, cantidad: grupo.productos.length,
    })),
  };
  return { errores: [], menu: { productos, insumos }, resumen };
}
