// Lista de compras de un evento: qué comprar, marcar comprado y cuánto se pagó.
// Responsable: Vicente (Persona 2). Solo cálculos, sin pantalla (la pantalla está en
// js/pestanas/calendario-compras.js).
//
// La lista se arma con lo ELEGIDO en la sugerencia de carga, menos lo que hay en bodega,
// redondeado a como se compra (bolsas, kilos). Se guarda en el evento:
//   compras: [{
//     insumoId,
//     unidadesDeCompra,  // ej.: 3 (bolsas)
//     cantidad,          // ej.: 30 (en la unidad del insumo: lo que entra a bodega)
//     costoEstimado,     // cantidad × costo del insumo, en pesos
//     comprado,          // true / false
//     precio,            // lo que se pagó de verdad, en pesos (null si no se ha comprado)
//     fecha,             // día en que se compró, "2027-01-08" (null si no se ha comprado)
//   }]

import { listaDeCarga } from './newsvendor.js';

function buscar(lista, id) {
  return lista.find((elemento) => elemento.id === id);
}

// Insumos listos para calcular compras. Si uno no dice cómo se compra (ej.: una carta importada
// sin ese dato), se compra de a una unidad (1 g, 1 unid.).
export function conFormaDeCompra(insumos) {
  return insumos.map((insumo) => (
    insumo.compra?.cantidad > 0 ? insumo : { ...insumo, compra: { nombre: insumo.unidad, cantidad: 1 } }
  ));
}

// Lista de compras desde lo elegido en la carga ([{ insumoId, cantidad }]) y la bodega.
// Solo quedan los insumos que hay que comprar (los que alcanzan con la bodega no aparecen).
export function listaDeCompras(elegida, insumos, bodega) {
  const necesarios = Object.fromEntries(elegida.map(({ insumoId, cantidad }) => [insumoId, cantidad]));
  return listaDeCarga(necesarios, insumos, bodega)
    .filter((fila) => fila.comprar > 0)
    .map(({ insumoId, unidadesDeCompra, comprar }) => ({
      insumoId,
      unidadesDeCompra,
      cantidad: comprar,
      costoEstimado: Math.round(comprar * buscar(insumos, insumoId).costo),
      comprado: false,
      precio: null,
      fecha: null,
    }));
}

// Al volver a guardar la carga: lo ya comprado se conserva y lo pendiente se reemplaza
// por la lista nueva. (La lista nueva ya cuenta lo comprado, porque entró a la bodega.)
export function actualizarCompras(anteriores = [], nuevas) {
  return [...anteriores.filter((compra) => compra.comprado), ...nuevas];
}

// Revisa el precio escrito. Devuelve el problema en palabras, o '' si está bien.
export function revisarPrecio(precio) {
  if (!Number.isInteger(precio) || precio <= 0) return 'Escribe cuánto pagaste (en pesos, sin decimales).';
  return '';
}

// Devuelve una lista nueva con la compra número "indice" marcada como comprada.
export function marcarComprado(compras, indice, precio, fecha) {
  return compras.map((compra, i) => (i === indice ? { ...compra, comprado: true, precio, fecha } : compra));
}

// Lo mismo con varias a la vez. precios: { número de la compra: lo que se pagó }.
export function marcarComprados(compras, precios, fecha) {
  return Object.entries(precios).reduce((lista, [indice, precio]) => marcarComprado(lista, Number(indice), precio, fecha), compras);
}

// Devuelve una lista nueva con la compra número "indice" otra vez pendiente.
export function desmarcarComprado(compras, indice) {
  return compras.map((compra, i) => (i === indice ? { ...compra, comprado: false, precio: null, fecha: null } : compra));
}

// ¿Se puede deshacer esta compra? Devuelve el problema en palabras, o '' si se puede.
// Deshacer saca de la bodega lo que entró al comprar. Si ya no está (subió al camión o se usó),
// no se deja: la bodega no baja de 0 y quedaría descuadrada.
export function revisarDeshacer(compra, enBodega = 0) {
  if (enBodega >= compra.cantidad) return '';
  return 'No se puede deshacer: lo comprado ya no está completo en la bodega (subió al camión o se usó).';
}

// ¿La compra sigue igual que cuando se abrió la pantalla? Si cambió en otra ventana,
// marcarla de nuevo sumaría dos veces a la bodega.
export function esLaMismaCompra(vista, guardada) {
  return Boolean(vista && guardada) && vista.insumoId === guardada.insumoId
    && vista.cantidad === guardada.cantidad && vista.comprado === guardada.comprado;
}

// Totales para mostrar arriba de la lista.
export function resumenCompras(compras = []) {
  const compradas = compras.filter((compra) => compra.comprado);
  const pendientes = compras.filter((compra) => !compra.comprado);
  const sumar = (lista, campo) => lista.reduce((suma, compra) => suma + compra[campo], 0);
  return {
    total: compras.length,
    comprados: compradas.length,
    pagado: sumar(compradas, 'precio'),
    estimadoComprado: sumar(compradas, 'costoEstimado'),  // para comparar con lo pagado
    estimadoPendiente: sumar(pendientes, 'costoEstimado'),
  };
}
