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
const { guardarAvance, guardarCierre, recuperarEvento, buscarEnCurso } = await import('./evento-guardado.js');
const enCurso = await import('./evento-en-curso.js');
const { evento, ventas, cajaEvento, noAtendidos, agotamientos, incidentes, usarEvento, empezarNuevoEvento } = enCurso;

const feria = {
  id: 'feria', tipo: 'Feria', fecha: '2027-01-09', horaInicio: '12:00', horaFin: '20:00', estado: 'planificado',
  productos: [{ productoId: 'completo-italiano', precio: 2500 }],
};

function venta(numero, cambios = {}) {
  return {
    eventoId: 'feria', numero, nombre: 'Ana', total: 2500, medioPago: 'efectivo', pagado: true, listo: null,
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
  await guardarEvento(feria);
  usarEvento(feria);
  Object.assign(cajaEvento, { iniciado: true, sencilloInicial: 30000, ultimoNumero: 2 });
});

test('después de recargar, el evento sigue igual', async () => {
  ventas.push(venta(1, { listo: '2027-01-09T15:00:00.000Z' }), venta(2));
  noAtendidos.push({ eventoId: 'feria', productoId: 'completo-italiano', hora: 'x' });
  agotamientos['completo-italiano'] = 'x';
  incidentes.push({ eventoId: 'feria', insumoId: 'palta', cantidad: 100, motivo: 'se-cayo', hora: 'x' });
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

test('al recuperar, "No vino" no descuenta insumos y "No llegó" sí', async () => {
  const inicial = enCurso.stockInicial.vienesa;
  ventas.push(
    venta(1),
    venta(2, { anulada: true, pagado: false, medioPago: null }),             // no vino
    venta(3, { anulada: true, pagado: true, medioPago: 'transferencia' }),   // no llegó
  );
  await guardarAvance();
  recargarPagina();
  await recuperarEvento();
  assert.equal(enCurso.stock.vienesa.cantidad, inicial - 2);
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
