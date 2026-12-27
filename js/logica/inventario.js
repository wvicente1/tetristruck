// Cálculos de Inventario: insumos, bodega y confirmar carga. Solo cálculos, sin pantalla.
// Responsable: Persona 1 (Simon).
//
// Un insumo tiene los mismos campos que datos-simulados/catalogo.js:
//   { id, nombre, unidad, costo, compra: { nombre, cantidad }, factorRendimiento, clave, destino, duraDias }
// La bodega es { insumoId: cantidad }, en la unidad del insumo.
// Confirmar carga deja en el evento:
//   stockInicial:      { insumoId: cantidad }   lo que subió al camión (lo usa Cierre, de Matias)
//   cargaConfirmadaEn: fecha y hora en que se confirmó (texto ISO)

import { DESTINOS } from './menu.js';

// ---------- Insumos ----------

function esNumero(valor) {
  return typeof valor === 'number' && Number.isFinite(valor);
}

function esTexto(valor) {
  return typeof valor === 'string' && valor.trim() !== '';
}

// Productos cuya receta usa el insumo. Sirve para no eliminar un insumo que se está usando.
export function productosQueUsan(insumoId, productos) {
  return productos.filter((producto) => producto.insumos.some((item) => item.insumoId === insumoId));
}

// Revisa un insumo antes de guardarlo. "insumos" es la lista completa (para no repetir nombres).
// Devuelve la lista de problemas (vacía si está bien).
export function revisarInsumo(insumo, insumos) {
  const errores = [];
  if (!esTexto(insumo.nombre)) errores.push('Falta el nombre.');
  else {
    const nombre = insumo.nombre.trim().toLowerCase();
    const repetido = insumos.some((otro) => otro.id !== insumo.id && otro.nombre.trim().toLowerCase() === nombre);
    if (repetido) errores.push(`Ya existe un insumo llamado "${insumo.nombre.trim()}".`);
  }
  if (!esTexto(insumo.unidad)) errores.push('Falta la unidad (ej.: g, unid., lámina).');
  if (!esNumero(insumo.costo) || insumo.costo < 0) errores.push('El costo por unidad debe ser 0 o más.');
  if (!esTexto(insumo.compra?.nombre)) errores.push('Falta cómo se compra (ej.: bolsa de 10).');
  if (!esNumero(insumo.compra?.cantidad) || insumo.compra.cantidad <= 0) {
    errores.push('La cantidad que trae cada compra debe ser mayor que 0.');
  }
  if (!esNumero(insumo.factorRendimiento) || insumo.factorRendimiento < 1) {
    errores.push('El factor de rendimiento debe ser 1 o más (1 = nada extra, 1,10 = +10 %).');
  }
  if (!DESTINOS.includes(insumo.destino)) errores.push('Elige qué pasa si sobra.');
  if (insumo.duraDias !== undefined && (!Number.isInteger(insumo.duraDias) || insumo.duraDias < 1)) {
    errores.push('Los días que dura deben ser un número entero mayor que 0, o quedar vacío.');
  }
  return errores;
}

// ---------- Bodega ----------

// Lo que hay que pasarle a agregarStock para que la bodega quede en "nueva".
// Ej.: hay 6 y se cuentan 10 → +4. Hay 6 y se cuentan 2 → −4.
export function diferenciaDeBodega(actual, nueva) {
  return nueva - (actual ?? 0);
}

// ---------- Confirmar carga ----------

// Eventos que ya tienen carga elegida en el Calendario (los únicos que se pueden cargar).
export function eventosConCarga(eventos) {
  return eventos.filter((evento) => Array.isArray(evento.carga?.elegida) && evento.carga.elegida.length > 0);
}

// Evento que se muestra al abrir: el primero desde hoy que falta cargar; si no hay, el primero desde
// hoy; si todos ya pasaron, el último. "eventos" va ordenado por fecha; "hoy" es "AAAA-MM-DD".
export function eventoPorDefecto(eventos, hoy) {
  const desdeHoy = eventos.filter((evento) => evento.fecha >= hoy);
  return desdeHoy.find((evento) => !evento.cargaConfirmadaEn) ?? desdeHoy[0] ?? eventos.at(-1) ?? null;
}

// Checklist para cargar el camión, a partir de lo elegido en el Calendario.
// [{ insumoId, cantidad, subido }]. Al partir nada está marcado como subido.
export function checklistDesdeCarga(elegida) {
  return elegida.map(({ insumoId, cantidad }) => ({ insumoId, cantidad, subido: false }));
}

// Revisa el checklist antes de confirmar. Devuelve:
// - problemas: textos de lo que impide confirmar (vacío si se puede).
// - faltantes: [{ insumoId, pedido, enBodega }] de los insumos que la bodega no alcanza a cubrir.
// Reglas: cada cantidad debe ser 0 o más; lo que lleva más de 0 debe estar marcado como subido
// (lo que queda en 0 no se lleva y no hace falta marcarlo); y la bodega debe alcanzar, porque
// agregarStock nunca la deja bajo 0 y entonces "deshacer" devolvería más de lo que se descontó.
export function revisarChecklist(checklist, bodega, nombreDe = (id) => id) {
  const problemas = [];
  const faltantes = [];
  for (const item of checklist) {
    const nombre = nombreDe(item.insumoId);
    if (!esNumero(item.cantidad) || item.cantidad < 0) {
      problemas.push(`La cantidad de "${nombre}" debe ser 0 o más.`);
      continue;
    }
    if (item.cantidad === 0) continue;
    if (!item.subido) problemas.push(`Falta marcar como subido: ${nombre}.`);
    const enBodega = bodega[item.insumoId] ?? 0;
    if (item.cantidad > enBodega) {
      faltantes.push({ insumoId: item.insumoId, pedido: item.cantidad, enBodega });
      problemas.push(`No alcanza "${nombre}" en bodega.`);
    }
  }
  if (checklist.length > 0 && checklist.every((item) => item.cantidad === 0)) {
    problemas.push('Todo quedó en 0: no se carga nada.');
  }
  return { problemas, faltantes };
}

// { insumoId: cantidad } con lo que sube al camión. Los que quedaron en 0 también se guardan,
// para que el Cierre sepa que no se llevaron.
export function stockInicialDesdeChecklist(checklist) {
  return Object.fromEntries(checklist.map(({ insumoId, cantidad }) => [insumoId, cantidad]));
}

// Lo que se descuenta de la bodega al confirmar: [{ insumoId, cantidad }] con cantidad negativa.
export function movimientosAlConfirmar(stockInicial) {
  return Object.entries(stockInicial)
    .filter(([, cantidad]) => cantidad > 0)
    .map(([insumoId, cantidad]) => ({ insumoId, cantidad: -cantidad }));
}

// Lo que vuelve a la bodega al deshacer: lo mismo que se descontó, ahora positivo.
export function movimientosAlDeshacer(stockInicial) {
  return movimientosAlConfirmar(stockInicial).map(({ insumoId, cantidad }) => ({ insumoId, cantidad: -cantidad }));
}

export function cargaConfirmada(evento) {
  return Boolean(evento?.cargaConfirmadaEn);
}

// Una carga confirmada no se confirma de nuevo (se descontaría dos veces de la bodega).
export function sePuedeConfirmar(evento) {
  return Array.isArray(evento?.carga?.elegida) && !cargaConfirmada(evento);
}

// Se puede deshacer si está confirmada y Caja todavía no inicia ni cierra el evento (los estados los
// guarda js/pestanas/evento-guardado.js). Si no, volvería a la bodega algo que ya se vendió.
export function sePuedeDeshacer(evento) {
  return cargaConfirmada(evento) && !['en-curso', 'cerrado'].includes(evento.estado) && !evento.cierre;
}

// El evento con la carga confirmada (copia, sin cambiar el original).
export function conCargaConfirmada(evento, stockInicial, ahora = new Date()) {
  return { ...evento, stockInicial, cargaConfirmadaEn: ahora.toISOString() };
}

// El evento sin la carga confirmada (copia, sin cambiar el original).
export function sinCargaConfirmada(evento) {
  const { stockInicial, cargaConfirmadaEn, ...resto } = evento;
  return resto;
}
