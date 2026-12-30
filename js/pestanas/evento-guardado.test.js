// Pruebas de evento-guardado.js. Se corren con: node --test
// Node no tiene localStorage (es del navegador), así que se usa uno falso que guarda en memoria.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memoria = new Map();
let sinEspacio = false;
globalThis.localStorage = {
  getItem: (clave) => (memoria.has(clave) ? memoria.get(clave) : null),
  setItem: (clave, valor) => {
    if (sinEspacio) throw new Error('sin espacio');
    memoria.set(clave, String(valor));
  },
};

const { guardarEvento, leerEvento, leerEventos } = await import('../datos.js');
const { guardarAvance, guardarCierre, recuperarEvento, buscarEnCurso, actualizarCarga, alLlegar } = await import('./evento-guardado.js');
const enCurso = await import('./evento-en-curso.js');
const { evento, ventas, cajaEvento, noAtendidos, agotamientos, incidentes, usarEvento, empezarNuevoEvento } = enCurso;

const feria = {
  id: 'feria', tipo: 'Feria', fecha: '2027-01-09', horaInicio: '12:00', horaFin: '20:00', estado: 'planificado',
  productos: [{ productoId: 'completo-italiano', precio: 2500 }],
};
// Lo que deja Inventario al confirmar la carga (alcanza para 5 completos).
const carga = {
  cargaConfirmadaEn: '2027-01-09T14:00:00.000Z',
  stockInicial: { panCompleto: 5, vienesa: 5, palta: 220, tomate: 1000, mayonesa: 1000 },
};

function venta(numero, cambios = {}) {
  return {
    id: `venta-${numero}`, eventoId: 'feria', numero, nombre: 'Ana', total: 2500, medioPago: 'efectivo', pagado: true, listo: null,
    items: [{ productoId: 'completo-italiano', cantidad: 1, precio: 2500 }], ...cambios,
  };
}

// Deja la memoria como si la página se hubiera recargado.
function recargarPagina() {
  empezarNuevoEvento();
}

beforeEach(async () => {
  sinEspacio = false;
  recargarPagina();
  memoria.clear();
  await enCurso.cargarMenu();
  await guardarEvento({ ...feria, ...carga });
  usarEvento({ ...feria, ...carga });
  Object.assign(cajaEvento, { iniciado: true, sencilloInicial: 30000, ultimoNumero: 2 });
});

test('después de recargar, el evento sigue igual', async () => {
  ventas.push(venta(1, { listo: '2027-01-09T15:00:00.000Z' }), venta(2));
  noAtendidos.push({ id: 'no-atendido-1', eventoId: 'feria', productoId: 'completo-italiano', hora: 'x' });
  agotamientos['completo-italiano'] = 'x';
  incidentes.push({ id: 'incidente-1', eventoId: 'feria', insumoId: 'palta', cantidad: 100, motivo: 'se-cayo', hora: 'x' });
  const antes = structuredClone({ ventas, noAtendidos, agotamientos, incidentes });
  assert.equal(await guardarAvance(), true);

  recargarPagina();
  assert.equal(ventas.length, 0);
  assert.equal(await recuperarEvento(), true);
  assert.deepEqual({ ventas, noAtendidos, agotamientos, incidentes }, antes);
  assert.equal(evento.id, 'feria');
  assert.equal(cajaEvento.sencilloInicial, 30000);
  assert.equal(cajaEvento.ultimoNumero, 2);
});

test('cada id es distinto, y un incidente nuevo trae el suyo', () => {
  const ids = Array.from({ length: 500 }, () => enCurso.crearId('venta'));
  assert.equal(new Set(ids).size, 500);
  assert.match(enCurso.registrarIncidente('feria', 'palta', 50, 'se-cayo').id, /^incidente-/);
});

test('un evento abierto antes de que existieran los ids los recibe al recuperarlo, siempre los mismos', async () => {
  ventas.push(venta(1, { id: undefined }), venta(2, { id: undefined }), venta(3));
  noAtendidos.push({ eventoId: 'feria', productoId: 'completo-italiano', hora: 'x' });
  incidentes.push({ eventoId: 'feria', insumoId: 'palta', cantidad: 100, motivo: 'se-cayo', hora: 'x' });
  await guardarAvance();
  for (let vez = 0; vez < 2; vez += 1) {
    recargarPagina();
    await recuperarEvento();
    assert.deepEqual(ventas.map((v) => v.id), ['venta-antiguo-1', 'venta-antiguo-2', 'venta-3']);
    assert.equal(noAtendidos[0].id, 'no-atendido-antiguo-1');
    assert.equal(incidentes[0].id, 'incidente-antiguo-1');
  }
});

test('al recuperar, "No vino" no descuenta insumos y "No llegó" sí', async () => {
  ventas.push(
    venta(1),
    venta(2, { anulada: true, pagado: false, medioPago: null }),             // no vino
    venta(3, { anulada: true, pagado: true, medioPago: 'transferencia' }),   // no llegó
  );
  await guardarAvance();
  recargarPagina();
  await recuperarEvento();
  assert.equal(enCurso.stock.vienesa.cantidad, 3);
});

test('"No vino" con el pedido ya listo: la comida se cocinó, no vuelve al camión', async () => {
  ventas.push(venta(1, { anulada: true, pagado: false, medioPago: null, listo: '2027-01-09T15:00:00.000Z' }));
  await guardarAvance();
  recargarPagina();
  await recuperarEvento();
  assert.equal(enCurso.stock.vienesa.cantidad, 4);
});

test('con recetas en kilos no se pierde una unidad por los decimales', () => {
  usarEvento({ ...feria, ...carga, stockInicial: { harina: 0.3 } });
  const producto = { insumos: [{ insumoId: 'harina', cantidad: 0.1 }] };
  assert.equal(enCurso.unidadesQueAlcanzan(producto), 3);
  assert.equal(enCurso.unidadesQueAlcanzan(producto, { harina: 0.1 }), 2);
  assert.equal(enCurso.unidadesQueAlcanzan({ insumos: [{ insumoId: 'harina', cantidad: 0.11 }] }), 2);
});

test('guardar el avance no borra lo que otra pestaña cambió en el evento', async () => {
  await guardarEvento({ ...feria, compras: ['pan'] });
  await guardarAvance();
  assert.deepEqual((await leerEvento('feria')).compras, ['pan']);
});

test('al cerrar quedan las ventas y el cierre, y el evento no se vuelve a abrir', async () => {
  ventas.push(venta(1));
  await guardarAvance();
  await guardarCierre({ totalVendido: 2500 });
  await guardarAvance();  // un guardado atrasado no lo reabre
  const guardado = await leerEvento('feria');
  assert.equal(guardado.estado, 'cerrado');
  assert.equal(guardado.ventas.length, 1);
  assert.deepEqual(guardado.cierre, { totalVendido: 2500 });
  assert.equal('enCurso' in guardado, false);
  recargarPagina();
  assert.equal(await recuperarEvento(), false);
});

test('si otro celular ya cerró el evento, vale ese cierre y no se guarda otro', async () => {
  ventas.push(venta(1));
  await guardarAvance();
  const primero = { hora: 'a', totalVendido: 2500 };
  assert.deepEqual(await guardarCierre(primero), { cierre: primero, yaEstabaCerrado: false });
  // Este celular todavía lo tenía abierto y también lo cierra.
  const segundo = { hora: 'b', totalVendido: 9999 };
  assert.deepEqual(await guardarCierre(segundo), { cierre: primero, yaEstabaCerrado: true });
  assert.deepEqual((await leerEvento('feria')).cierre, primero);
});

test('al volver a Caja o Cierre se nota que otro celular ya cerró el evento', async () => {
  await guardarAvance();
  const cierre = { hora: 'a', totalVendido: 0 };
  await guardarEvento({ ...await leerEvento('feria'), estado: 'cerrado', cierre });
  assert.equal(await actualizarCarga(), true);
  assert.equal(cajaEvento.cerrado, true);
  assert.deepEqual(cajaEvento.cierre, cierre);
});

// Lo que entrega escucharEvento (Simon): el evento completo, con los cambios de los dos celulares.
const recibido = (lista, cambios = {}) => ({
  ...feria, ...carga, estado: 'en-curso', ventas: lista,
  enCurso: { sencilloInicial: 30000, ultimoNumero: 2, noAtendidos: [], agotamientos: {}, incidentes: [], ...cambios },
});

test('en vivo: lo que llega queda en las mismas listas, con el stock y el número al día', () => {
  const lista = ventas;
  ventas.push(venta(1));
  const llego = recibido([venta(1, { listo: 'x' }), venta(4)]);
  assert.equal(alLlegar(llego), true);
  assert.equal(enCurso.ventas, lista);
  assert.deepEqual(ventas.map((v) => [v.numero, v.listo]), [[1, 'x'], [4, null]]);
  assert.equal(enCurso.stock.vienesa.cantidad, 3);
  assert.equal(cajaEvento.ultimoNumero, 4);  // sigue desde el más alto
  ventas[0].listo = null;
  assert.equal(llego.ventas[0].listo, 'x', 'cambiar la memoria no puede cambiar lo que se recibió');
});

test('en vivo: si entre los dos celulares se acaba un producto, queda anotado', () => {
  alLlegar(recibido([1, 2, 3, 4, 5].map((n) => venta(n))));
  assert.ok(agotamientos['completo-italiano']);
});

test('en vivo: si otro celular cerró el evento, aquí queda cerrado con ese cierre', () => {
  const { enCurso: _, ...resto } = recibido([venta(1)]);
  const cierre = { hora: 'a', totalVendido: 2500 };
  assert.equal(alLlegar({ ...resto, estado: 'cerrado', cierre }), true);
  assert.equal(cajaEvento.cerrado, true);
  assert.deepEqual(cajaEvento.cierre, cierre);
  assert.equal(alLlegar(recibido([])), false, 'un aviso atrasado no lo vuelve a abrir');
  assert.equal(ventas.length, 1);
});

test('en vivo: no se usa lo de otro evento ni lo que llega sin un evento iniciado', () => {
  ventas.push(venta(1));
  assert.equal(alLlegar({ ...recibido([]), id: 'otro' }), false);
  assert.equal(ventas.length, 1);
  recargarPagina();
  assert.equal(alLlegar(recibido([venta(1)])), false);
  assert.equal(ventas.length, 0);
});

test('Caja vende solo lo que se cargó', () => {
  const completo = enCurso.buscarProducto('completo-italiano');
  assert.equal(enCurso.unidadesQueAlcanzan(completo), 5);
});

test('lo que no está en la carga confirmada no se puede vender', () => {
  usarEvento({ ...feria, ...carga, productos: [{ productoId: 'hamburguesa', precio: 4500 }] });
  assert.equal(enCurso.unidadesQueAlcanzan(enCurso.buscarProducto('hamburguesa')), 0);
});

test('sin carga confirmada se vende sin límite y no hay stock', () => {
  usarEvento(feria);
  assert.equal(enCurso.hayCarga(), false);
  assert.deepEqual(enCurso.stock, {});
  assert.equal(enCurso.unidadesQueAlcanzan(enCurso.buscarProducto('completo-italiano')), Infinity);
});

test('si la carga se confirma con el evento ya iniciado, se descuenta lo vendido', async () => {
  usarEvento(feria);
  ventas.push(venta(1), venta(2));
  assert.equal(await actualizarCarga(), true);
  assert.equal(enCurso.stock.vienesa.cantidad, 3);
  assert.equal(await actualizarCarga(), false);
});

test('si no se puede guardar, avisa', async () => {
  sinEspacio = true;
  assert.equal(await guardarAvance(), false);
  await assert.rejects(guardarCierre({}));
});

test('sin evento elegido no se guarda nada', async () => {
  usarEvento(null);
  await guardarAvance();
  assert.equal((await leerEventos()).length, 1);
  assert.equal(buscarEnCurso(await leerEventos()), null);
});
