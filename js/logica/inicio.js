// Cálculos de Inicio: cuánto falta para el próximo evento y qué tan preparado está.
// Responsable: Vicente (Persona 2). Solo cálculos, sin pantalla (la pantalla está en
// js/pestanas/inicio.js).

import { resumenCompras } from './compras.js';
import { resumenDeEventos } from './reportes.js';

// Días entre hoy y la fecha del evento ("2027-01-09"). 0 = hoy, 1 = mañana, -1 = ayer.
export function diasHasta(fecha, hoy) {
  // Se cuentan en UTC para que el cambio de horario de verano no mueva un día.
  const enDias = (texto) => Date.parse(`${texto}T00:00:00Z`) / 86400000;
  return Math.round(enDias(fecha) - enDias(hoy));
}

// 0 → "Hoy", 1 → "Mañana", 5 → "En 5 días". Negativo: empezó ayer y termina hoy (después de medianoche).
export function textoCuandoFalta(dias) {
  if (dias < 0) return 'Empezó ayer';
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  return `En ${dias} días`;
}

// Qué tan preparado está un evento planificado:
// { carga: true/false, compras: { total, comprados, estimadoPendiente } o null, listo: true/false,
//   cargado: true/false }
// "listo" = carga elegida y todo comprado (lo que sigue es cargar el camión, en Inventario).
// "cargado" = la carga ya se confirmó en Inventario (lo que sigue es atender).
// "revisar" (opcional) = por qué hay que revisar la carga (porQueRevisarCarga): entonces no está listo.
export function preparacion(evento, revisar = '') {
  const carga = Boolean(evento.carga);
  const cargado = Boolean(evento.cargaConfirmadaEn);
  if (!carga) return { carga, compras: null, listo: false, cargado };
  // Una carga guardada antes de que existiera la lista de compras todavía no tiene lista.
  if (!evento.compras) return { carga, compras: null, listo: false, cargado };
  const { total, comprados, estimadoPendiente } = resumenCompras(evento.compras);
  return { carga, compras: { total, comprados, estimadoPendiente }, listo: comprados === total && !revisar, cargado };
}

// Los 4 pasos de un evento y cuál toca ahora. "revisar": lo mismo que en preparacion().
// { actual, pasos: [{ nombre, avance }] }, con avance de 0 (falta) a 1 (listo).
// actual: "revisar", "carga", "compras", "camion", "atender" o "en-curso" (se está atendiendo).
export function pasosDelEvento(evento, revisar = '') {
  const estado = preparacion(evento, revisar);
  const actual = pasoQueToca(evento, estado, revisar);
  const orden = ['carga', 'compras', 'camion', 'atender'];
  const lugar = orden.indexOf({ revisar: 'carga', 'en-curso': 'atender' }[actual] ?? actual);
  const { total = 0, comprados = 0 } = estado.compras ?? {};
  const avanceDe = (i) => {
    if (i < lugar) return 1;
    return actual === 'compras' && i === lugar && total > 0 ? comprados / total : 0;
  };
  return { actual, pasos: ['Carga', 'Compras', 'Camión', 'Atender'].map((nombre, i) => ({ nombre, avance: avanceDe(i) })) };
}

function pasoQueToca(evento, estado, revisar) {
  if (evento.estado === 'en-curso') return 'en-curso';
  if (estado.cargado) return 'atender';
  if (!estado.carga) return 'carga';
  if (revisar) return 'revisar';
  return estado.listo ? 'camion' : 'compras';
}

// Las cifras de arriba. Recibe el historial del más nuevo al más antiguo (historialParaAprender).
// Son del último mes con eventos, comparado con el mes con eventos anterior. Sin historial: null.
// { mes, eventos, vendido, ganancia, margen, ventaPromedio, mesAnterior, cambioVenta, merma, mermaPromedio }
// - cambioVenta: 0,1 = 10 % más que en mesAnterior. Sin mes anterior: null.
// - merma: del último evento, sobre lo vendido. mermaPromedio: la de los demás eventos, o null.
export function cifrasDeInicio(historial) {
  if (historial.length === 0) return null;
  const mesDe = ({ evento }) => evento.fecha.slice(0, 7);
  const mes = mesDe(historial[0]);
  const mesAnterior = historial.map(mesDe).find((otro) => otro !== mes) ?? null;
  const delMes = historial.filter((registro) => mesDe(registro) === mes);
  const { ventaPromedio, margen } = resumenDeEventos(delMes);
  const antes = resumenDeEventos(historial.filter((registro) => mesDe(registro) === mesAnterior)).ventaPromedio;
  const sumar = (campo) => delMes.reduce((suma, { cierre }) => suma + cierre[campo], 0);
  const [ultimo, ...demas] = historial;
  return {
    mes, eventos: delMes.length, vendido: sumar('totalVendido'), ganancia: sumar('ganancia'), margen, ventaPromedio,
    mesAnterior, cambioVenta: antes > 0 ? ventaPromedio / antes - 1 : null,
    merma: resumenDeEventos([ultimo]).mermaSobreVentas,
    mermaPromedio: demas.length > 0 ? resumenDeEventos(demas).mermaSobreVentas : null,
  };
}

// Los días de un mes ("2027-01") para dibujar un calendario que parte el lunes: los null son los
// espacios antes del día 1. Enero de 2027 parte un viernes: [null, null, null, null, 1, 2, …, 31]
export function diasDelMes(mes) {
  const [ano, numero] = mes.split('-').map(Number);
  const antesDelPrimero = (new Date(Date.UTC(ano, numero - 1, 1)).getUTCDay() + 6) % 7;
  const cuantos = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  return [...Array(antesDelPrimero).fill(null), ...Array.from({ length: cuantos }, (_, i) => i + 1)];
}
