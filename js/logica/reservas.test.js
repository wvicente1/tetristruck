// Pruebas de js/logica/reservas.js. Se corren con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reservado, disponible, otrosEventos, porQueRevisarCarga, cambiaLaSugerencia } from './reservas.js';

const HOY = '2027-01-07';
const idsDelMenu = new Set(['papas-medianas', 'completo-italiano']);

// Un evento que necesita 5 kg de papas. "compras": [[cantidad, comprado]]
function evento(id, fecha, { compras = [], ...extra } = {}) {
  return {
    id, fecha, horaInicio: '12:00', horaFin: '20:00', tipo: 'Feria', asistencia: 'media', estado: 'planificado',
    productos: [{ productoId: 'papas-medianas', precio: 2000 }],
    carga: { productos: [{ productoId: 'papas-medianas', elegido: 20 }], elegida: [{ insumoId: 'papas', cantidad: 5000 }] },
    compras: compras.map(([cantidad, comprado]) => ({ insumoId: 'papas', cantidad, comprado })),
    ...extra,
  };
}
const revisar = (e, eventos, papas) => porQueRevisarCarga(e, { eventos, bodega: { papas }, idsDelMenu, hoy: HOY });

test('lo que compró el sábado queda reservado: el domingo no lo cuenta', () => {
  const sabado = evento('s', '2027-01-09', { compras: [[5000, true]] });
  const domingo = evento('d', '2027-01-10', { carga: undefined });
  const reservas = reservado(otrosEventos(domingo, [sabado, domingo]), HOY);
  assert.deepEqual(reservas, { papas: 5000 });
  assert.deepEqual(disponible({ papas: 5000, pan: 10 }, reservas), { papas: 0, pan: 10 });
});

test('lo que un evento todavía tiene por comprar no lo saca de la bodega', () => {
  assert.deepEqual(reservado([evento('d', '2027-01-10', { compras: [[5000, false]] })], HOY), {});
  // Necesita 5 kg y va a comprar 2: los otros 3 salen de la bodega.
  assert.deepEqual(reservado([evento('d', '2027-01-10', { compras: [[2000, false]] })], HOY), { papas: 3000 });
});

test('no reservan: camión ya cargado, evento cerrado, evento pasado ni sin carga', () => {
  const eventos = [
    evento('cargado', '2027-01-09', { cargaConfirmadaEn: 'x' }), evento('cerrado', '2027-01-07', { estado: 'cerrado' }),
    evento('pasado', '2027-01-02'), evento('sin', '2027-01-09', { carga: undefined }),
  ];
  assert.deepEqual(reservado(eventos, HOY), {});
});

test('si dos eventos se disputan la misma bodega, avisa el que viene después', () => {
  const sabado = evento('s', '2027-01-09', { compras: [[5000, true]] });
  const domingo = evento('d', '2027-01-10');   // guardado antes de esta corrección: "nada que comprar"
  assert.equal(revisar(sabado, [sabado, domingo], 5000), '');
  assert.equal(revisar(domingo, [sabado, domingo], 5000), 'no-alcanza');
  // El camión del sábado ya se llevó las papas.
  assert.equal(revisar(domingo, [{ ...sabado, cargaConfirmadaEn: 'x' }, domingo], 0), 'no-alcanza');
  // Con 10 kg alcanza para los dos, y si el domingo ya tiene la compra anotada, también.
  assert.equal(revisar(domingo, [sabado, domingo], 10000), '');
  assert.equal(revisar(evento('d', '2027-01-10', { compras: [[5000, false]] }), [sabado], 5000), '');
});

test('agregar o quitar un producto pide revisar la carga', () => {
  const conCompleto = evento('e', '2027-01-09', {
    productos: [{ productoId: 'papas-medianas' }, { productoId: 'completo-italiano' }],
  });
  assert.equal(revisar(conCompleto, [], 5000), 'cambio');
  assert.equal(revisar(evento('e', '2027-01-09', { productos: [] }), [], 5000), 'cambio');
  // Un producto borrado del Menú nunca está en la carga: no se avisa para siempre.
  const conBorrado = evento('e', '2027-01-09', { productos: [{ productoId: 'papas-medianas' }, { productoId: 'churros' }] });
  assert.equal(revisar(conBorrado, [], 5000), '');
  // Con el camión cargado ya no se revisa aquí.
  assert.equal(revisar({ ...conCompleto, cargaConfirmadaEn: 'x' }, [], 0), '');
});

test('cambiar el lugar no afecta cuánto llevar; la hora, el día o la asistencia sí', () => {
  const antes = evento('e', '2027-01-09');
  assert.equal(cambiaLaSugerencia(antes, { ...antes, lugar: 'Otro' }), false);
  assert.equal(cambiaLaSugerencia(antes, { ...antes, horaFin: '22:00' }), true);
  assert.equal(cambiaLaSugerencia(antes, { ...antes, asistencia: 'alta' }), true);
});
