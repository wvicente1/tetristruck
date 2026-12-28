// Sugerencia de carga por evento (modelo newsvendor). Solo cálculos, sin pantalla.
// Responsable: Vicente (Persona 2).
//
// La pregunta: ¿cuánto llevar de cada producto? Si llevo poco, pierdo ventas (Cu por unidad).
// Si llevo mucho, pierdo lo que se bota (Co por unidad). El modelo newsvendor dice: lleva la
// cantidad que alcanza en el Cu / (Cu + Co) de los casos (la "fracción crítica").
//
// Pasos (sección 5 del CLAUDE.md), una función por paso:
// 1. Eventos parecidos (mismo tipo, asistencia, tipo de día y horario) → ventas por hora.
// 2. Demanda real: vendido + lo que faltó al agotarse (corrige la "censura").
// 3. Cu = precio del evento − costo de insumos; Co = costo de los insumos que se botan si sobra.
// 4. Fracción crítica = Cu / (Cu + Co) → cuantil empírico de la demanda.
// 5. Con menos de 3 eventos parecidos: el rango mínimo–máximo que dio el dueño.
// 6. Pasar a insumos con la receta (× factor de rendimiento), sumar los compartidos,
//    restar bodega y redondear hacia arriba a la unidad de compra.
//
// Son funciones puras: reciben datos y devuelven resultados. Se prueban en newsvendor.test.js.

import { duracionEnHoras } from './eventos.js';

export const MINIMO_EVENTOS_PARECIDOS = 3;
const MILISEGUNDOS_POR_HORA = 60 * 60 * 1000;
// Si algo se agota apenas parte el evento, el ritmo no se puede medir en tan poco tiempo (5 vendidos
// en 1 minuto no son 300 por hora). Se calcula como si hubiera durado al menos media hora.
const MINIMO_HORAS_DE_RITMO = 0.5;

// ---------- Paso 1: eventos parecidos ----------

// "semana" (lunes a viernes) o "fin de semana" (sábado y domingo).
export function tipoDeDia(fecha) {
  const dia = new Date(`${fecha}T12:00:00`).getDay();  // 0 = domingo, 6 = sábado
  return dia === 0 || dia === 6 ? 'fin de semana' : 'semana';
}

// "día" si parte antes de las 17:00; si no, "noche".
export function franjaHoraria(horaInicio) {
  return horaInicio < '17:00' ? 'día' : 'noche';
}

export function sonParecidos(a, b) {
  return a.tipo === b.tipo
    && a.asistencia === b.asistencia
    && tipoDeDia(a.fecha) === tipoDeDia(b.fecha)
    && franjaHoraria(a.horaInicio) === franjaHoraria(b.horaInicio);
}

// Del historial ([{ evento, ventas, noAtendidos, agotamientos }]), los parecidos al evento nuevo.
export function eventosParecidos(evento, historial) {
  return historial.filter((registro) => sonParecidos(evento, registro.evento));
}

// ---------- Paso 2: demanda real por hora ----------

function unidadesVendidas(ventas, productoId) {
  let unidades = 0;
  for (const venta of ventas) {
    if (venta.anulada) continue;
    for (const item of venta.items) if (item.productoId === productoId) unidades += item.cantidad;
  }
  return unidades;
}

// Horas desde que partió el evento hasta una hora guardada (ISO), p. ej. la de agotamiento.
function horasDesdeElInicio(evento, horaISO) {
  const inicio = new Date(`${evento.fecha}T${evento.horaInicio}:00`);
  return (new Date(horaISO) - inicio) / MILISEGUNDOS_POR_HORA;
}

// Demanda real de un producto en un evento pasado, en unidades por hora.
// - Si no se agotó: lo vendido.
// - Si se agotó: lo vendido + lo que faltó. Lo que faltó se estima de dos formas y se usa la mayor:
//   a) al ritmo al que se vendía, durante el tiempo que estuvo agotado;
//   b) los pedidos no atendidos que anotó el cajero.
//   No se suman, porque las dos miden a los mismos clientes (los que llegaron tarde).
// Devuelve null si el producto no se ofreció en ese evento, o si estaba agotado desde el principio
// (no se subió al camión) y nadie lo pidió: que no se vendiera no dice cuánto se habría vendido.
export function demandaPorHora(registro, productoId) {
  const { evento, ventas, noAtendidos = [], agotamientos = [] } = registro;
  if (!evento.productos.some((p) => p.productoId === productoId)) return null;
  const horas = duracionEnHoras(evento);
  const vendido = unidadesVendidas(ventas, productoId);
  const noAtendido = noAtendidos.filter((n) => n.productoId === productoId).length;
  const agotamiento = agotamientos.find((a) => a.productoId === productoId);

  if (agotamiento && vendido === 0 && noAtendido === 0) return null;

  let faltante = noAtendido;
  if (agotamiento) {
    const horasConStock = horasDesdeElInicio(evento, agotamiento.hora);
    if (horasConStock > 0) {
      const porRitmo = (vendido / Math.max(horasConStock, MINIMO_HORAS_DE_RITMO)) * (horas - horasConStock);
      faltante = Math.max(porRitmo, noAtendido);
    }
  }
  return (vendido + faltante) / horas;
}

// ---------- Paso 3: costos Cu y Co ----------

function buscar(lista, id) {
  return lista.find((elemento) => elemento.id === id);
}

// Cuánto de cada insumo hay que llevar por unidad, contando el factor de rendimiento.
function cantidadConRendimiento(itemReceta, insumo) {
  return itemReceta.cantidad * (insumo.factorRendimiento ?? 1);
}

// Costo de los insumos de una unidad del producto.
export function costoUnitario(producto, insumos) {
  return producto.insumos.reduce((suma, item) => {
    const insumo = buscar(insumos, item.insumoId);
    return suma + cantidadConRendimiento(item, insumo) * insumo.costo;
  }, 0);
}

// Cu: lo que se deja de ganar por cada unidad que falta. Co: lo que se pierde por cada unidad
// que sobra (solo los insumos que se botan; lo que "sirve para el próximo evento" no se pierde).
export function costosNewsvendor(producto, precio, insumos) {
  const cu = Math.max(0, precio - costoUnitario(producto, insumos));
  const co = producto.insumos.reduce((suma, item) => {
    const insumo = buscar(insumos, item.insumoId);
    return insumo.destino === 'bota' ? suma + cantidadConRendimiento(item, insumo) * insumo.costo : suma;
  }, 0);
  return { cu, co };
}

// ---------- Paso 4: fracción crítica y cuantil ----------

// Cu / (Cu + Co). Si no se pierde nada al sobrar (Co = 0), es 1: conviene llevar el máximo.
export function fraccionCritica(cu, co) {
  if (cu + co === 0) return 0.5;
  return cu / (cu + co);
}

// La cantidad más chica que alcanza en al menos esa fracción de los escenarios.
// Ej.: escenarios [10, 20, 30] y fracción 0,6 → 20 alcanza en 2 de 3 (67 %) → 20.
export function cuantilEmpirico(escenarios, fraccion) {
  const ordenados = [...escenarios].sort((a, b) => a - b);
  const posicion = Math.min(ordenados.length - 1, Math.max(0, Math.ceil(fraccion * ordenados.length) - 1));
  return ordenados[posicion];
}

// ---------- Paso 5: rango del dueño ----------

// Cuánto pesa cada producto al repartir las ventas totales, según su popularidad.
export const PESO_POPULARIDAD = { mucho: 3, normal: 2, poco: 1 };

function pesoDe(producto) {
  return PESO_POPULARIDAD[producto?.popularidad] ?? PESO_POPULARIDAD.normal;
}

// Reparte las ventas totales de un tipo de evento (en pesos) entre los productos del evento:
// un producto "mucho" vende 3 veces lo que uno "poco". Devuelve el rango de un producto en unidades.
//   unidades = total × peso del producto ÷ suma de (peso × precio del evento) de todos los productos
// Así, si se venden esas unidades de cada producto, la suma en pesos da justo el total.
export function rangoDesdeTotal({ ventasMin, ventasMax }, evento, productoId, productos) {
  const pesoPorPrecio = evento.productos.reduce(
    (suma, { productoId: id, precio }) => suma + pesoDe(buscar(productos, id)) * precio, 0);
  if (pesoPorPrecio === 0) return null;
  const peso = pesoDe(buscar(productos, productoId));
  return { min: (ventasMin * peso) / pesoPorPrecio, max: (ventasMax * peso) / pesoPorPrecio };
}

// El rango que dio el dueño para un producto, o null si no hay.
// Si el dueño escribió el rango de ese producto, se usa ese (origen "producto"). Si no, se reparte
// lo que vende en total en ese tipo de evento (origen "total").
export function rangoDelDueno({ evento, productoId, productos, negocio }) {
  const tipo = negocio.tiposEvento.find((t) => t.nombre === evento.tipo);
  if (!tipo) return null;
  const propio = tipo.rangos?.[productoId];
  if (propio) return { ...propio, origen: 'producto' };
  if (tipo.ventasMin === undefined || tipo.ventasMax === undefined) return null;
  const repartido = rangoDesdeTotal(tipo, evento, productoId, productos);
  return repartido && { ...repartido, origen: 'total', ventasMin: tipo.ventasMin, ventasMax: tipo.ventasMax };
}

// Si no hay historial suficiente: un punto entre el mínimo y el máximo según la fracción crítica
// (como si cualquier valor del rango fuera igual de probable).
export function cantidadDesdeRango({ min, max }, fraccion) {
  return min + fraccion * (max - min);
}

// ---------- Sugerencia por producto (pasos 1 a 5) ----------

// Devuelve, para un producto del evento:
// { productoId, metodo, escenarios, cu, co, fraccion, unidades }
// metodo: "historial" (3 o más eventos parecidos), "rango" (rango del dueño) o "sin datos".
export function sugerirProducto({ evento, productoId, precio, historial, productos, insumos, negocio }) {
  const producto = buscar(productos, productoId);
  const { cu, co } = costosNewsvendor(producto, precio, insumos);
  const fraccion = fraccionCritica(cu, co);
  const horas = duracionEnHoras(evento);

  const escenarios = eventosParecidos(evento, historial)
    .map((registro) => demandaPorHora(registro, productoId))
    .filter((porHora) => porHora !== null)
    .map((porHora) => porHora * horas);

  const base = { productoId, escenarios, cu, co, fraccion };
  if (escenarios.length >= MINIMO_EVENTOS_PARECIDOS) {
    return { ...base, metodo: 'historial', unidades: Math.ceil(cuantilEmpirico(escenarios, fraccion)) };
  }
  const rango = rangoDelDueno({ evento, productoId, productos, negocio });
  if (rango) {
    return { ...base, metodo: 'rango', rango, unidades: Math.ceil(cantidadDesdeRango(rango, fraccion)) };
  }
  return { ...base, metodo: 'sin datos', unidades: 0 };
}

// ---------- Paso 6: de productos a insumos ----------

// Suma lo que necesitan todos los productos: { insumoId: cantidad }.
export function insumosNecesarios(sugerencias, productos, insumos) {
  const necesarios = {};
  for (const { productoId, unidades } of sugerencias) {
    for (const item of buscar(productos, productoId).insumos) {
      const insumo = buscar(insumos, item.insumoId);
      necesarios[item.insumoId] = (necesarios[item.insumoId] ?? 0) + unidades * cantidadConRendimiento(item, insumo);
    }
  }
  return necesarios;
}

// Lista "necesitas / tienes / comprar" de cada insumo.
// comprar = lo que falta después de usar la bodega, redondeado hacia arriba a la unidad de compra.
// Los insumos que no se necesitan (cantidad 0) no aparecen.
export function listaDeCarga(necesarios, insumos, bodega) {
  return Object.entries(necesarios).filter(([, cantidad]) => cantidad > 0).map(([insumoId, cantidad]) => {
    const insumo = buscar(insumos, insumoId);
    const necesitas = Math.ceil(cantidad);
    const tienes = bodega[insumoId] ?? 0;
    const falta = Math.max(0, necesitas - tienes);
    const unidadesDeCompra = Math.ceil(falta / insumo.compra.cantidad);
    return {
      insumoId,
      necesitas,
      tienes,
      unidadesDeCompra,                                      // ej.: 3 (bolsas)
      comprar: unidadesDeCompra * insumo.compra.cantidad,    // ej.: 30 (unidades)
    };
  });
}

// ---------- Todo junto ----------

// La sugerencia completa de un evento planificado:
// { productos: [sugerencia por producto], insumos: [lista necesitas / tienes / comprar] }
export function sugerirCarga({ evento, historial, productos, insumos, negocio, bodega }) {
  const porProducto = evento.productos.map(({ productoId, precio }) =>
    sugerirProducto({ evento, productoId, precio, historial, productos, insumos, negocio }));
  const necesarios = insumosNecesarios(porProducto, productos, insumos);
  return { productos: porProducto, insumos: listaDeCarga(necesarios, insumos, bodega) };
}

// ---------- Lo que el dueño elige llevar ----------

// Tope de unidades por producto, para evitar errores de tipeo (ej.: 5000 en vez de 50). Se puede
// cambiar si el equipo lo decide. Si la sugerencia es mayor (ej.: una feria que vende un solo
// producto), el tope es la sugerencia: sale de lo que el dueño dijo que vende.
export const MAXIMO_POR_PRODUCTO = 500;

export function maximoPara(sugerido) {
  return Math.max(MAXIMO_POR_PRODUCTO, sugerido);
}

// Revisa lo escrito en "Llevar". Devuelve:
// { unidades, problema, aviso }: "problema" impide guardar; "aviso" solo pide revisar.
export function revisarElegido(texto, sugerido) {
  const limpio = String(texto ?? '').trim();
  if (limpio === '') return { unidades: null, problema: 'Escribe cuántas llevar (0 si no llevas).', aviso: '' };
  if (!/^\d+$/.test(limpio)) return { unidades: null, problema: 'Solo números enteros, sin signos.', aviso: '' };
  const unidades = Number(limpio);
  if (unidades > maximoPara(sugerido)) {
    return { unidades, problema: `Máximo ${maximoPara(sugerido)} por producto.`, aviso: '' };
  }
  const aviso = sugerido > 0 && unidades > 2 * sugerido
    ? `Es más del doble de lo sugerido (${sugerido}). Revisa que esté bien.`
    : '';
  return { unidades, problema: '', aviso };
}
