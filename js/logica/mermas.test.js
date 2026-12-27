// Pruebas de mermas.js. Se corren con: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { sobranteSinContar } from './mermas.js';

test('vuelven sin contar solo los insumos que no son clave, sirven para el próximo evento y sobraron', () => {
  const stock = {
    pan: { clave: false, destino: 'proximo', cantidad: 12 },
    papas: { clave: false, destino: 'proximo', cantidad: 0 },
    aliño: { clave: false, destino: 'bota', cantidad: 5 },
    vienesa: { clave: true, destino: 'proximo', cantidad: 8 },
  };
  assert.deepEqual(sobranteSinContar(stock), [{ insumoId: 'pan', cantidad: 12 }]);
});
