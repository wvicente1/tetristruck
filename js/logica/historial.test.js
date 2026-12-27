// Pruebas de js/logica/historial.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registroDesdeEvento, historialParaAprender, contarOrigen } from './historial.js';
import { sugerirProducto } from './newsvendor.js';
import { productosQueSeAgotan, resumenDeEventos } from './reportes.js';
import { eventosPasados } from '../../datos-simulados/eventos-pasados.js';
import { productos, insumos } from '../../datos-simulados/catalogo.js';
import { negocio } from '../../datos-simulados/negocio.js';

// Un evento como lo deja guardado el Cierre de Matias.
function eventoCerrado({ id = 'e1', fecha = '2027-01-09', vendidos = 40, agotadoA = null, ...extra } = {}) {
  return {
    id, tipo: 'Matrimonio', fecha, horaInicio: '12:00', horaFin: '20:00', lugar: 'Viña', asistencia: 'media',
    estado: 'cerrado', productos: [{ productoId: 'completo-italiano', precio: 2800 }],
    ventas: vendidos ? [{ total: vendidos * 2800, items: [{ productoId: 'completo-italiano', cantidad: vendidos }] }] : [],
    cierre: {
      totalVendido: vendidos * 2800, ganancia: 50000, costoMermas: 0, mermas: [],
      noAtendidos: [], agotamientos: agotadoA ? { 'completo-italiano': `${fecha}T${agotadoA}:00` } : {},
    },
    ...extra,
  };
}

test('los agotamientos del Cierre ({ productoId: hora }) quedan como lista', () => {
  const registro = registroDesdeEvento(eventoCerrado({ agotadoA: '16:00' }));
  assert.deepEqual(registro.agotamientos, [{ productoId: 'completo-italiano', hora: '2027-01-09T16:00:00' }]);
  assert.equal(productosQueSeAgotan([registro])[0].agotado, 1);
});

test('un evento que pasó sin cerrarse no tiene ventas ni cierre', () => {
  const { ventas, cierre } = registroDesdeEvento(eventoCerrado({ cierre: undefined, estado: 'en-curso' }));
  assert.equal(ventas, null);
  assert.equal(cierre, null);
});

test('se aprende de los cerrados con ventas y de los simulados, del más nuevo al más antiguo', () => {
  const guardados = [
    eventoCerrado({ id: 'real' }),
    eventoCerrado({ id: 'sin-ventas', vendidos: 0 }),
    eventoCerrado({ id: 'todo-anulado', ventas: [{ anulada: true, total: 1, items: [] }] }),
    eventoCerrado({ id: 'sin-cerrar', cierre: undefined }),
  ];
  const historial = historialParaAprender(guardados, eventosPasados);
  assert.equal(historial[0].evento.id, 'real');
  assert.deepEqual(contarOrigen(historial), { reales: 1, deEjemplo: eventosPasados.length });
  assert.ok(resumenDeEventos(historial).ventaPromedio > 0);
});

test('con 3 eventos reales parecidos, la sugerencia usa lo que se vendió de verdad', () => {
  const nuevo = { ...eventoCerrado(), fecha: '2027-02-06' };
  const sugerir = (guardados) => sugerirProducto({
    evento: nuevo, productoId: 'completo-italiano', precio: 2800, productos, insumos, negocio,
    historial: historialParaAprender(guardados, eventosPasados),
  });
  const dos = [eventoCerrado({ id: 'a', vendidos: 40 }), eventoCerrado({ id: 'b', fecha: '2027-01-16', vendidos: 50 })];
  assert.notEqual(sugerir(dos).metodo, 'historial');
  // El tercero vendió 30 y se agotó a la mitad del evento: su demanda real fue 60.
  const tres = [...dos, eventoCerrado({ id: 'c', fecha: '2027-01-23', vendidos: 30, agotadoA: '16:00' })];
  const { metodo, escenarios, unidades } = sugerir(tres);
  assert.equal(metodo, 'historial');
  assert.deepEqual(escenarios.map(Math.round).sort(), [40, 50, 60]);
  assert.equal(unidades, 60);
});
