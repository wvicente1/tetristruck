// Pruebas de mermas.js. Se corren con: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sobranteSinContar, conteoDeNoClave, calcularMermas, mermaOperacional, resultadoPorProducto,
} from './mermas.js';

test('vuelven sin contar solo los insumos que no son clave, sirven para el próximo evento y sobraron', () => {
  const stock = {
    pan: { clave: false, destino: 'proximo', cantidad: 12 },
    papas: { clave: false, destino: 'proximo', cantidad: 0 },
    aliño: { clave: false, destino: 'bota', cantidad: 5 },
    vienesa: { clave: true, destino: 'proximo', cantidad: 8 },
  };
  assert.deepEqual(sobranteSinContar(stock), [{ insumoId: 'pan', cantidad: 12 }]);
});

test('perder papas (no clave) en un incidente aparece como merma', () => {
  // Se cargaron 10.000 g, se vendieron 2.000 y se cayeron 5.000: quedan 3.000.
  const stock = {
    papas: { nombre: 'Papas', unidad: 'g', costo: 1.2, clave: false, destino: 'proximo', cantidad: 3000 },
    vienesa: { nombre: 'Vienesa', unidad: 'unid.', costo: 250, clave: true, destino: 'proximo', cantidad: 8 },
    lata: { nombre: 'Lata', unidad: 'unid.', costo: 500, clave: false, destino: 'proximo', cantidad: 0 },
  };
  const inicial = { papas: 10000, vienesa: 8, lata: 0 };
  const conteo = conteoDeNoClave(stock, inicial);
  assert.deepEqual(conteo, { papas: { sobrante: 3000, destino: 'proximo' } });
  const [papas] = calcularMermas(stock, inicial, { papas: 2000 }, conteo);
  assert.equal(papas.operacional, 5000);
  assert.equal(papas.costoMerma, 6000);
});

test('los decimales no inventan mermas', () => {
  assert.equal(mermaOperacional(0.3, 0.1, 0.2), 0);
  assert.equal(mermaOperacional(1, 0.3, 0.5), 0.2);
});

test('cuánto dejó cada producto: el que más dejó va primero, aunque se venda menos', () => {
  const productos = [
    { id: 'completo', nombre: 'Completo', insumos: [{ insumoId: 'pan', cantidad: 2 }] },
    { id: 'churrasco', nombre: 'Churrasco', insumos: [{ insumoId: 'carne', cantidad: 100 }] },
  ];
  const insumos = { pan: { costo: 800 }, carne: { costo: 20 } };
  const items = (productoId, cantidad, precio) => [{ productoId, cantidad, precio }];
  const ventas = [
    { pagado: true, items: items('completo', 50, 2500) },
    { pagado: true, items: items('completo', 30, 2500) },
    { pagado: true, items: items('churrasco', 35, 4500) },
    { pagado: true, anulada: true, items: items('completo', 9, 2500) },   // la transferencia no llegó
    { pagado: false, items: items('churrasco', 9, 4500) },               // quedó por pagar
  ];
  assert.deepEqual(resultadoPorProducto(ventas, productos, insumos), [
    { productoId: 'churrasco', nombre: 'Churrasco', unidades: 35, vendido: 157500, costo: 70000, ganancia: 87500 },
    { productoId: 'completo', nombre: 'Completo', unidades: 80, vendido: 200000, costo: 128000, ganancia: 72000 },
  ]);
  assert.deepEqual(resultadoPorProducto([], productos, insumos), []);
});
