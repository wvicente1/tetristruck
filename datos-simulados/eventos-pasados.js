// Historial de prueba: 15 eventos ya cerrados, con sus ventas, pedidos no atendidos y agotamientos.
// Responsable: Vicente (Persona 2). Lo usa la sugerencia de carga (newsvendor) y sirve para la feria.
//
// Las ventas tienen el MISMO formato que guarda Caja (Matias), para que newsvendor funcione igual
// con estos datos y con los de eventos reales. Ver CLAUDE.md y PR #5.
//
// Cómo se inventan las ventas (para que se parezcan a la realidad):
// 1. Cada producto tiene una "demanda verdadera" por hora, según el tipo de evento y la asistencia.
//    La app NO conoce este número: solo ve lo que se vendió. Es lo que newsvendor intenta estimar.
// 2. Los clientes llegan al azar durante el evento a ese ritmo.
// 3. El camión llevó una cantidad fija de cada producto (el dueño la adivinó, todavía sin sugerencia).
//    Si se acaba, el producto queda AGOTADO: desde ahí no se vende más, y a veces el cajero
//    anota el pedido como "no atendido" (demanda censurada, CLAUDE.md sección 5, paso 2).
//
// 4. Al cerrar, se "cuenta" el sobrante de los insumos clave y se calcula la merma con las mismas
//    funciones del Cierre de Matias (js/logica/mermas.js). Algunos insumos se pierden más de lo
//    que dice la receta (MERMA_REAL): Reportes lo descubre y sugiere un factor de rendimiento.
//
// El azar usa una "semilla": cada vez que se carga la página da exactamente los mismos números.

import { productos, insumos } from './catalogo.js';
import {
  consumoPorVentas, calcularMermas, costoDeLoVendido, gananciaDelEvento, resultadoPorProducto,
} from '../js/logica/mermas.js';
import { listaDeCompras } from '../js/logica/compras.js';

// ---------- Los 15 eventos ----------
// Ferias: sábado o domingo de 12:00 a 20:00. Conciertos: viernes o sábado de 19:00 a 23:00.
// Eventos privados: jueves de 13:00 a 17:00. "recargo": cuánto más caro que el precio base.
const EVENTOS = [
  { id: 'feria-2026-10-03', tipo: 'Feria', fecha: '2026-10-03', horaInicio: '12:00', horaFin: '20:00', lugar: 'Parque Bicentenario, Vitacura', asistencia: 'alta' },
  { id: 'feria-2026-10-11', tipo: 'Feria', fecha: '2026-10-11', horaInicio: '12:00', horaFin: '20:00', lugar: 'Plaza Ñuñoa', asistencia: 'media' },
  { id: 'feria-2026-10-24', tipo: 'Feria', fecha: '2026-10-24', horaInicio: '12:00', horaFin: '20:00', lugar: 'Parque Bicentenario, Vitacura', asistencia: 'alta' },
  { id: 'feria-2026-11-08', tipo: 'Feria', fecha: '2026-11-08', horaInicio: '12:00', horaFin: '20:00', lugar: 'Plaza de Maipú', asistencia: 'baja' },
  { id: 'feria-2026-11-21', tipo: 'Feria', fecha: '2026-11-21', horaInicio: '12:00', horaFin: '20:00', lugar: 'Parque Araucano, Las Condes', asistencia: 'alta' },
  { id: 'feria-2026-12-06', tipo: 'Feria', fecha: '2026-12-06', horaInicio: '12:00', horaFin: '20:00', lugar: 'Plaza Ñuñoa', asistencia: 'media' },
  { id: 'concierto-2026-10-09', tipo: 'Concierto', fecha: '2026-10-09', horaInicio: '19:00', horaFin: '23:00', lugar: 'Teatro Caupolicán, Santiago', asistencia: 'media', recargo: 0.1 },
  { id: 'concierto-2026-10-30', tipo: 'Concierto', fecha: '2026-10-30', horaInicio: '19:00', horaFin: '23:00', lugar: 'Estadio Nacional, Ñuñoa', asistencia: 'alta', recargo: 0.1 },
  { id: 'concierto-2026-11-13', tipo: 'Concierto', fecha: '2026-11-13', horaInicio: '19:00', horaFin: '23:00', lugar: 'Teatro Caupolicán, Santiago', asistencia: 'media', recargo: 0.1 },
  { id: 'concierto-2026-11-28', tipo: 'Concierto', fecha: '2026-11-28', horaInicio: '19:00', horaFin: '23:00', lugar: 'Estadio Nacional, Ñuñoa', asistencia: 'alta', recargo: 0.1 },
  { id: 'concierto-2026-12-11', tipo: 'Concierto', fecha: '2026-12-11', horaInicio: '19:00', horaFin: '23:00', lugar: 'Teatro Caupolicán, Santiago', asistencia: 'media', recargo: 0.1 },
  { id: 'privado-2026-10-15', tipo: 'Evento privado', fecha: '2026-10-15', horaInicio: '13:00', horaFin: '17:00', lugar: 'Oficinas en Las Condes', asistencia: 'media' },
  { id: 'privado-2026-11-05', tipo: 'Evento privado', fecha: '2026-11-05', horaInicio: '13:00', horaFin: '17:00', lugar: 'Universidad en Santiago Centro', asistencia: 'media' },
  { id: 'privado-2026-11-19', tipo: 'Evento privado', fecha: '2026-11-19', horaInicio: '13:00', horaFin: '17:00', lugar: 'Oficinas en Providencia', asistencia: 'baja' },
  { id: 'privado-2026-12-03', tipo: 'Evento privado', fecha: '2026-12-03', horaInicio: '13:00', horaFin: '17:00', lugar: 'Oficinas en Las Condes', asistencia: 'media' },
];

// ---------- Demanda verdadera (la app no la conoce) ----------
// Clientes por hora que piden cada producto, con asistencia media. Con asistencia baja o alta
// se multiplica. Cada cliente pide 1 unidad, o 2 a veces (15 % de las veces).
const DEMANDA_POR_HORA = {
  Feria: {
    'completo-italiano': 4, 'churrasco-italiano': 2, hamburguesa: 3, chacarero: 1.5,
    'empanada-queso': 3, 'empanada-mechada-queso': 2, 'empanada-napolitana': 1.5,
    'papas-medianas': 3, 'papas-grandes': 1.5, 'bebida-coca': 3.5, 'bebida-coca-zero': 2,
    'bebida-sprite': 1.5, 'jugo-frutilla': 2, 'jugo-naranja': 1.5,
  },
  Concierto: {
    'completo-italiano': 7, hamburguesa: 6, 'churrasco-italiano': 3, 'barros-luco': 2.5,
    'papas-medianas': 5, 'papas-grandes': 3, 'bebida-coca': 6, 'bebida-coca-zero': 3,
    'bebida-red-bull': 2.5, 'bebida-monster': 2, 'bebida-agua-sin-gas': 3,
  },
  'Evento privado': {
    'churrasco-italiano': 4, 'barros-jarpa': 3, 'barros-luco': 3, 'empanada-queso': 4,
    'empanada-napolitana': 3, 'papas-chicas': 3.5, 'bebida-coca': 3.5, 'bebida-agua-sin-gas': 3.5,
    cafe: 4, te: 2, 'jugo-naranja': 3,
  },
};
const FACTOR_ASISTENCIA = { baja: 0.6, media: 1, alta: 1.5 };
const PROBABILIDAD_PEDIR_DOS = 0.15;
const UNIDADES_POR_CLIENTE = 1 + PROBABILIDAD_PEDIR_DOS;  // 1,15 unidades en promedio

// De cada 10 clientes que llegan a pedir algo agotado, el cajero anota unos 5 como "no atendido"
// (los demás ven el cartel de agotado y piden otra cosa o se van sin decir nada).
const PROBABILIDAD_ANOTAR_NO_ATENDIDO = 0.5;

// ---------- Merma verdadera (la app no la conoce) ----------
// Cuánto más de lo que dice la receta se gasta de verdad en cada insumo: 0,10 = un 10 % más
// (al pelar la palta, hojas de lechuga que se botan, porciones más grandes). En cada evento varía
// un poco (± 2 %). Los insumos que no están aquí no tienen merma de verdad: solo esa variación.
const MERMA_REAL = { palta: 0.10, lechuga: 0.12, tomate: 0.06, carne: 0.05 };
const VARIACION_MERMA = 0.02;
// El camión lleva un 15 % más de cada insumo de lo que piden las recetas de lo que carga,
// para que alcance aunque haya merma.
const MARGEN_DE_INSUMOS = 0.15;

const NOMBRES = [
  'Camila', 'Benjamín', 'Javiera', 'Matías', 'Valentina', 'Vicente', 'Catalina', 'Simón',
  'Fernanda', 'Tomás', 'Antonia', 'Diego', 'Isidora', 'Joaquín', 'Martina', 'Cristóbal',
];

// ---------- Azar con semilla ----------

// Convierte un texto (el id del evento) en un número, para usarlo de semilla.
function semillaDeTexto(texto) {
  let semilla = 0;
  for (const letra of texto) semilla = (semilla * 31 + letra.charCodeAt(0)) >>> 0;
  return semilla;
}

// Generador de números al azar entre 0 y 1 que siempre da la misma serie para la misma semilla
// (algoritmo "mulberry32", de dominio público).
function crearAzar(semilla) {
  let estado = semilla;
  return function azar() {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Minutos hasta el próximo cliente si llegan "porHora" clientes por hora, en promedio
// (llegadas al azar, como en la cola de un banco: proceso de Poisson).
function minutosHastaElProximo(azar, porHora) {
  return (-Math.log(1 - azar()) / porHora) * 60;
}

// ---------- Horas ----------

// "12:00" → 720 minutos desde la medianoche.
function aMinutos(hora) {
  const [horas, minutos] = hora.split(':').map(Number);
  return horas * 60 + minutos;
}

// Hora de un momento del evento, en el mismo formato que guarda Caja (ISO).
// Los eventos son de octubre a diciembre: Chile está en horario de verano (UTC−3).
function horaISO(fecha, minutosDesdeMedianoche) {
  const inicioDelDia = new Date(`${fecha}T00:00:00-03:00`);
  return new Date(inicioDelDia.getTime() + Math.round(minutosDesdeMedianoche * 60000)).toISOString();
}

// ---------- Un evento ----------

function precioDelEvento(producto, recargo = 0) {
  return Math.round((producto.precioBase * (1 + recargo)) / 100) * 100;
}

// Clientes que llegan a pedir cada producto, en orden de llegada: [{ minuto, productoId, cantidad }].
function llegadasDeClientes(definicion, azar) {
  const inicio = aMinutos(definicion.horaInicio);
  const fin = aMinutos(definicion.horaFin);
  const llegadas = [];
  for (const [productoId, porHora] of Object.entries(DEMANDA_POR_HORA[definicion.tipo])) {
    const ritmo = porHora * FACTOR_ASISTENCIA[definicion.asistencia];
    let minuto = inicio + minutosHastaElProximo(azar, ritmo);
    while (minuto < fin) {
      const cantidad = azar() < PROBABILIDAD_PEDIR_DOS ? 2 : 1;
      llegadas.push({ minuto, productoId, cantidad });
      minuto += minutosHastaElProximo(azar, ritmo);
    }
  }
  return llegadas.sort((a, b) => a.minuto - b.minuto);
}

// Cuánto llevó el camión de cada producto: entre 20 % menos y 50 % más de lo que se esperaba vender.
// Así, en cada evento algunos productos se agotan y de otros sobra.
function cargaDelCamion(definicion, azar) {
  const horas = (aMinutos(definicion.horaFin) - aMinutos(definicion.horaInicio)) / 60;
  const carga = {};
  for (const [productoId, porHora] of Object.entries(DEMANDA_POR_HORA[definicion.tipo])) {
    const esperado = porHora * FACTOR_ASISTENCIA[definicion.asistencia] * horas * UNIDADES_POR_CLIENTE;
    carga[productoId] = Math.round(esperado * (0.8 + azar() * 0.7));
  }
  return carga;
}

function medioDePagoAlAzar(azar) {
  const numero = azar();
  if (numero < 0.45) return 'efectivo';
  if (numero < 0.85) return 'tarjeta';
  return 'transferencia';
}

// Una venta con el mismo formato que Caja (ver evento-en-curso.js de Matias).
function crearVenta(definicion, llegada, numero, precio, azar) {
  const esWhatsApp = azar() < 0.15;
  return {
    eventoId: definicion.id,
    hora: horaISO(definicion.fecha, llegada.minuto),
    numero,
    canal: esWhatsApp ? 'whatsapp' : 'ventanilla',
    nombre: NOMBRES[Math.floor(azar() * NOMBRES.length)],
    telefono: esWhatsApp ? '9 1234 5678' : null,
    retiro: null,
    items: [{ productoId: llegada.productoId, cantidad: llegada.cantidad, precio }],
    total: precio * llegada.cantidad,
    medioPago: medioDePagoAlAzar(azar),
    pagado: true,
    verificada: true,
    anulada: false,
    listo: horaISO(definicion.fecha, llegada.minuto + 4 + azar() * 8),
  };
}

// ---------- El cierre ----------

const insumosPorId = Object.fromEntries(insumos.map((insumo) => [insumo.id, insumo]));

// Redondea como se cuenta al cierre: gramos de a 10 g; unidades y láminas enteras.
function comoSeCuenta(cantidad, insumoId) {
  return insumosPorId[insumoId].unidad === 'g' ? Math.round(cantidad / 10) * 10 : Math.round(cantidad);
}

// Cierre con el mismo formato que guarda el Cierre de Matias (solo los campos que usa Reportes).
// Usa su propio azar, para no cambiar las ventas ya inventadas.
function generarCierre(definicion, carga, ventas) {
  const azar = crearAzar(semillaDeTexto(`${definicion.id}-cierre`));
  const deLaCarga = consumoPorVentas([{ items: Object.entries(carga).map(([productoId, cantidad]) => ({ productoId, cantidad })) }], productos);
  const vendido = consumoPorVentas(ventas, productos);
  const stockInicial = {};
  const conteo = {};
  for (const [insumoId, cantidad] of Object.entries(deLaCarga)) {
    const insumo = insumosPorId[insumoId];
    if (!insumo.clave || cantidad === 0) continue;  // al cierre solo se cuentan los insumos clave
    stockInicial[insumoId] = comoSeCuenta(cantidad * (1 + MARGEN_DE_INSUMOS), insumoId);
    const merma = (MERMA_REAL[insumoId] ?? 0) + (azar() * 2 - 1) * VARIACION_MERMA;
    const gastado = (vendido[insumoId] ?? 0) * (1 + merma);
    conteo[insumoId] = { sobrante: comoSeCuenta(Math.max(0, stockInicial[insumoId] - gastado), insumoId), destino: insumo.destino };
  }
  const totalVendido = ventas.reduce((suma, venta) => suma + venta.total, 0);
  const mermas = calcularMermas(insumosPorId, stockInicial, vendido, conteo);
  const costoVendido = costoDeLoVendido(vendido, insumosPorId);
  const { costoMermas, ganancia } = gananciaDelEvento(totalVendido, costoVendido, mermas);
  return {
    eventoId: definicion.id, totalVendido, mermas, costoVendido, costoMermas, ganancia,
    porProducto: resultadoPorProducto(ventas, productos, insumosPorId),
  };
}

// ---------- Lo que se llevó y lo que se compró ----------
// Con el mismo formato que guarda el Calendario (carga y compras del evento), para ver el detalle
// de cada evento en Reportes. Estos eventos son de antes de la sugerencia de carga: no hay "sugerido".

// El día antes de una fecha ("2026-10-03" → "2026-10-02").
function diaAnterior(fecha) {
  const dia = new Date(`${fecha}T12:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() - 1);
  return dia.toISOString().slice(0, 10);
}

function generarCargaYCompras(definicion, carga) {
  const azar = crearAzar(semillaDeTexto(`${definicion.id}-compras`));
  const itemsDeLaCarga = Object.entries(carga).map(([productoId, cantidad]) => ({ productoId, cantidad }));
  const elegida = Object.entries(consumoPorVentas([{ items: itemsDeLaCarga }], productos))
    .map(([insumoId, cantidad]) => ({ insumoId, cantidad: Math.ceil(cantidad) }));
  // Todo se compró el día anterior; lo pagado varía hasta un 10 % de lo estimado, en pesos redondos.
  const compras = listaDeCompras(elegida, insumos, {}).map((compra) => ({
    ...compra,
    comprado: true,
    precio: Math.round((compra.costoEstimado * (0.9 + azar() * 0.2)) / 10) * 10,
    fecha: diaAnterior(definicion.fecha),
  }));
  return {
    carga: {
      productos: itemsDeLaCarga.map(({ productoId, cantidad }) => ({ productoId, sugerido: null, elegido: cantidad })),
      sugerida: null,
      elegida,
    },
    compras,
  };
}

// Arma un evento cerrado completo: { evento, ventas, noAtendidos, agotamientos, cierre },
// con la carga y las compras dentro del evento.
function generarEvento(definicion) {
  const azar = crearAzar(semillaDeTexto(definicion.id));
  const { recargo, ...datosDelEvento } = definicion;
  const productosDelEvento = Object.keys(DEMANDA_POR_HORA[definicion.tipo]).map((productoId) => {
    const producto = productos.find((p) => p.id === productoId);
    return { productoId, precio: precioDelEvento(producto, recargo) };
  });
  const carga = cargaDelCamion(definicion, azar);
  const evento = {
    ...datosDelEvento, estado: 'cerrado', productos: productosDelEvento, ...generarCargaYCompras(definicion, carga),
  };

  const quedan = { ...carga };
  const ventas = [];
  const noAtendidos = [];
  const agotamientos = [];
  for (const llegada of llegadasDeClientes(definicion, azar)) {
    const { productoId, cantidad, minuto } = llegada;
    if (quedan[productoId] >= cantidad) {
      quedan[productoId] -= cantidad;
      const { precio } = productosDelEvento.find((p) => p.productoId === productoId);
      ventas.push(crearVenta(definicion, llegada, ventas.length + 1, precio, azar));
      if (quedan[productoId] === 0) {
        agotamientos.push({ eventoId: definicion.id, productoId, hora: horaISO(definicion.fecha, minuto) });
      }
    } else if (azar() < PROBABILIDAD_ANOTAR_NO_ATENDIDO) {
      noAtendidos.push({ eventoId: definicion.id, productoId, hora: horaISO(definicion.fecha, minuto) });
    }
  }
  return { evento, ventas, noAtendidos, agotamientos, cierre: generarCierre(definicion, carga, ventas) };
}

// El historial completo, ya calculado. Siempre da lo mismo.
export const eventosPasados = EVENTOS.map(generarEvento);
