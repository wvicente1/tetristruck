# Datos simulados

Datos de ejemplo para pruebas y para la feria (responsable: Vicente, Persona 2).
No usar datos reales de clientes aquí.

| Archivo | Qué tiene |
| --- | --- |
| `catalogo.js` | Insumos y productos con su receta. Mismos `id`, recetas y costos que los datos de prueba de Caja (`js/pestanas/evento-en-curso.js`). |
| `negocio.js` | Tipos de evento (Feria, Concierto, Evento privado): sus productos habituales, cuánto vende el dueño en total en cada uno (`ventasMin` y `ventasMax`, en pesos) y, opcional, el rango de algún producto. |
| `eventos-pasados.js` | 15 eventos ya cerrados (octubre a diciembre de 2026), con ventas, pedidos no atendidos y agotamientos en el formato de Caja, y su **cierre** (conteo de sobrante, mermas y ganancia) en el formato del Cierre de Matias, calculado con sus funciones de `js/logica/mermas.js`. Cada evento trae además su `carga` (lo que se llevó) y sus `compras` (lo que se compró y cuánto se pagó), en el formato del Calendario. |
| `bodega.js` | Stock en bodega al partir (lo que sobró de eventos anteriores). La sugerencia de carga lo resta de lo que hay que comprar. Lo que se marca como comprado se suma con `agregarStock` de `js/logica/stock.js` (Simon), que guarda la bodega en el navegador. |
| `datos-simulados.test.js` | Pruebas que revisan que los datos estén bien armados. |

## Provisorio

`catalogo.js`, `negocio.js` y `bodega.js` son el punto de partida de Menú, Inventario y Ajustes (Simon): se usan
hasta que el dueño guarda los suyos. Las pantallas no los leen directo, sino con `leerMenu()`, `leerNegocio()` y
`leerBodega()` de `js/datos.js`. Dos campos del insumo que necesita la sugerencia de carga:

- `compra`: cómo se compra, p. ej. `{ nombre: 'bolsa de 10', cantidad: 10 }`.
- `factorRendimiento`: cuánto más llevar por pérdidas normales (1 = nada, 1,10 = +10 %).
- `popularidad` del producto: si se vende "mucho", "normal" o "poco". Sirve para repartir las ventas totales de un tipo de evento entre sus productos.
- En cada tipo de evento: `productos`, `ventasMin` y `ventasMax` (en pesos) y `rangos` (opcional, por producto).

## Cómo se inventaron las ventas

Cada producto tiene una **demanda verdadera** por hora, que la app no conoce. Los clientes llegan
al azar a ese ritmo y el camión lleva una cantidad fija de cada producto. Si se acaba, queda
**agotado**: no se vende más y a veces el cajero anota el pedido como **no atendido**. Así, lo
vendido es menor que la demanda real, que es justo lo que la sugerencia de carga debe corregir.

Al cierre se cuenta el sobrante de los insumos clave. Algunos se gastan más de lo que dice la receta
(`MERMA_REAL`: lechuga 12 %, palta 10 %, tomate 6 %, carne 5 %). Reportes debe descubrirlo y
sugerir su **factor de rendimiento**.

El azar usa una **semilla**: siempre da los mismos números, para poder revisar los resultados.

## Probar

Desde la carpeta del proyecto (necesita Node.js, sin instalar nada más):

```bash
node --test
```
