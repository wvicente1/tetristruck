// SIMULADOR de clientes: hace llegar pedidos falsos solos, para probar Cocina y Caja
// sin vender a mano, y para mostrar la app funcionando en la feria.
// Responsable: Persona 3 (Matias). Es solo de prueba: no se usa en un evento real.
//
// Cada pedido simulado sigue las mismas reglas que Caja: descuenta insumos por receta,
// anota agotamientos y, si el producto elegido está agotado, lo anota como no atendido.

import {
  buscarProducto, evento, ventas, cajaEvento, noAtendidos, MEDIOS_PAGO,
  stock, registrarAgotamientos, unidadesQueAlcanzan, crearId,
} from './evento-en-curso.js';
import { guardarAvance } from './evento-guardado.js';
import { descontarPorReceta } from '../logica/stock.js';

// Velocidades: cada cuántos segundos llega un cliente (más o menos).
export const VELOCIDADES = {
  tranquilo: { texto: 'Tranquilo', segundos: 40 },
  normal: { texto: 'Normal', segundos: 20 },
  horaPunta: { texto: 'Hora punta', segundos: 8 },
};

const NOMBRES = [
  'Renata', 'Benjamín', 'Javiera', 'Matías', 'Valentina', 'Vicente', 'Catalina', 'Simón',
  'Fernanda', 'Tomás', 'Antonia', 'Diego', 'Isidora', 'Joaquín', 'Martina', 'Cristóbal',
  'Florencia', 'Agustín', 'Josefa', 'Felipe', 'Trinidad', 'Ignacio', 'Daniela', 'Pedro',
];

// Qué tan seguido se pide cada categoría (la comida se pide más que el café).
const PESO_CATEGORIA = { Comida: 5, Empanadas: 3, Papas: 3, Bebidas: 3, 'Jugos naturales': 2 };

// El simulador solo existe si la app se abre con ?simulador en la dirección
// (ej: http://localhost:8000/?simulador#cocina). Así nadie crea ventas falsas en un evento real.
export function simuladorDisponible() {
  return new URLSearchParams(location.search).has('simulador');
}

let temporizador = null;
let velocidad = 'normal';

// ---------- Azar ----------

function alAzar(lista) {
  return lista[Math.floor(Math.random() * lista.length)];
}

function numeroEntre(minimo, maximo) {
  return minimo + Math.floor(Math.random() * (maximo - minimo + 1));
}

function probabilidad(porcentaje) {
  return Math.random() * 100 < porcentaje;
}

// Elige un producto del evento, con más chance para las categorías más pedidas.
function productoAlAzar() {
  const bolsa = [];
  for (const { productoId } of evento.productos) {
    const producto = buscarProducto(productoId);
    for (let i = 0; i < (PESO_CATEGORIA[producto.categoria] ?? 1); i += 1) bolsa.push(producto);
  }
  return alAzar(bolsa);
}

function medioDePagoAlAzar() {
  const numero = Math.random() * 100;
  if (numero < 50) return 'efectivo';
  if (numero < 85) return 'tarjeta';
  return 'transferencia';
}

// Hora de retiro entre 15 y 40 minutos más, redondeada a 5 min. Ej: "13:35".
function horaDeRetiroAlAzar() {
  const retiro = new Date(Date.now() + numeroEntre(15, 40) * 60 * 1000);
  retiro.setMinutes(Math.ceil(retiro.getMinutes() / 5) * 5);
  return retiro.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

// ---------- Un pedido simulado ----------

// Arma de 1 a 3 productos distintos. Lo agotado se anota como no atendido.
function armarItems() {
  const items = [];
  const cuantos = numeroEntre(1, 3);
  for (let i = 0; i < cuantos; i += 1) {
    const producto = productoAlAzar();
    if (items.some((item) => item.productoId === producto.id)) continue;
    const cantidad = probabilidad(25) ? 2 : 1;
    if (unidadesQueAlcanzan(producto) < cantidad) {
      noAtendidos.push({
        id: crearId('no-atendido'), eventoId: evento.id, productoId: producto.id, hora: new Date().toISOString(),
      });
      continue;
    }
    descontarPorReceta(producto, cantidad, stock);
    const precio = evento.productos.find((p) => p.productoId === producto.id).precio;
    items.push({ productoId: producto.id, cantidad, precio });
  }
  return items;
}

// Registra una venta como si la hubiera hecho el cajero. Devuelve la venta o null si no se pudo.
export function simularUnPedido() {
  if (!cajaEvento.iniciado || cajaEvento.cerrado) return null;
  const items = armarItems();
  registrarAgotamientos();
  if (items.length === 0) {  // todo lo que pidió estaba agotado
    guardarAvance();
    return null;
  }

  const esWhatsApp = probabilidad(30);
  const porPagar = esWhatsApp && probabilidad(50);
  const medio = medioDePagoAlAzar();
  cajaEvento.ultimoNumero += 1;
  const venta = {
    id: crearId('venta'),
    eventoId: evento.id,
    hora: new Date().toISOString(),
    numero: cajaEvento.ultimoNumero,
    canal: esWhatsApp ? 'whatsapp' : 'ventanilla',
    nombre: alAzar(NOMBRES),
    telefono: esWhatsApp ? `9 ${numeroEntre(1000, 9999)} ${numeroEntre(1000, 9999)}` : null,
    retiro: esWhatsApp && probabilidad(50) ? horaDeRetiroAlAzar() : null,
    items,
    total: items.reduce((total, item) => total + item.precio * item.cantidad, 0),
    medioPago: porPagar ? null : medio,
    pagado: !porPagar,
    verificada: true,  // en la simulación las transferencias llegan siempre
    listo: null,
  };
  ventas.push(venta);
  guardarAvance();
  console.log(`Pedido simulado #${venta.numero} (${MEDIOS_PAGO[medio] ?? 'por pagar'}):`, venta);
  return venta;
}

// ---------- Prender y apagar ----------

// Si el evento no está iniciado, lo inicia con $30.000 de sencillo para poder simular.
export function prenderSimulador(nuevaVelocidad = velocidad) {
  if (!simuladorDisponible()) return;
  velocidad = nuevaVelocidad;
  if (!cajaEvento.iniciado) Object.assign(cajaEvento, { iniciado: true, sencilloInicial: 30000 });
  clearInterval(temporizador);
  simularUnPedido();  // el primero llega al tiro
  temporizador = setInterval(() => {
    if (cajaEvento.cerrado) {
      apagarSimulador();
      return;
    }
    // Un poco al azar, para que no lleguen con reloj exacto.
    if (probabilidad(70)) simularUnPedido();
  }, VELOCIDADES[velocidad].segundos * 1000 * 0.7);
}

export function apagarSimulador() {
  clearInterval(temporizador);
  temporizador = null;
}

export function simuladorPrendido() {
  return temporizador !== null;
}

export function velocidadSimulador() {
  return velocidad;
}
