# Plan: Cocina en vivo

> **Propuesta de Simon (28-12-2026), por acordar entre los tres.** Todavía no hay nada programado.
> Las decisiones pendientes están [al final](#por-decidir).

## Qué es

Hoy, si Caja y Cocina están en celulares distintos, hay que recargar la página para ver los pedidos nuevos.
Con esto, se vende en un celular y el pedido aparece solo en el otro, y el "listo" vuelve solo a Caja.

- Los dos celulares usan la misma cuenta del dueño, cada uno con su propio internet.
- Con un solo celular, o sin iniciar sesión, la app funciona igual que hoy.
- Sin señal se sigue vendiendo. Los cambios llegan al otro celular cuando vuelve.

## Orden

**Antes de partir** (la base ya está en `main`: PR #56, #57 y #58):

- [ ] Unir la rama `simon-sobrante`, que tiene `devolverSobrante` (Simon).
- [ ] Usar `devolverSobrante` en `cierre.js` en vez de `agregarStock` (Matias, dos líneas).
- [ ] Probar el cierre con dos celulares (Simon).
- [ ] Conectar los eventos en `js/datos.js`, como dice el PR #58 (Vicente). Simon avisa cuándo.

**Después:**

1. Simon hace su parte y la une a `main`.
2. Matias y Vicente hacen las suyas a la vez.
3. Los tres prueban con dos celulares de verdad.

**Para adelantar:** cambiar el número o la posición por el `id` (puntos M1 y V1) no depende de Simon. Se puede hacer apenas estemos de acuerdo.

## Quién hace qué

| Persona | Archivos | En una línea |
| --- | --- | --- |
| Simon | `js/firebase.js`, `js/logica/cuenta.js`, `js/eventos-datos.js` | La cuenta avisa cuando cambia el evento y entrega los datos nuevos |
| Matias | `js/pestanas/evento-guardado.js`, `js/pestanas/caja.js` | Pone al día los pedidos en la app y muestra el "listo" en Caja |
| Vicente | `js/pestanas/cocina.js` (de Matias, solo para esto) y `js/datos.js` | Los pedidos aparecen solos en Cocina; arma la prueba final |

Cada uno en su rama y con su PR. Para partir, cada uno le puede decir a su Claude:

> Lee `docs/cocina-en-vivo.md` y haz la parte de (tu nombre). No toques los archivos de los demás.

## Lo que hay que acordar: cómo se conectan las partes

Son dos funciones nuevas de Simon, que `js/datos.js` entrega a las pantallas. Los nombres son una propuesta.

```js
// Avisa cada vez que cambia este evento en la cuenta. Devuelve una función para dejar de escuchar.
const dejarDeEscuchar = escucharEvento(eventoId, alLlegar);

// Avisa cuando hay un evento en curso. Es para Cocina, si se abrió antes de que Caja iniciara el evento.
const dejarDeEsperar = escucharEnCurso(alAparecer);
```

**`alLlegar(evento)`, de Matias:**

- Recibe el evento completo, con lo que llegó de la cuenta **y** lo que este celular todavía no guarda o no sube. Matias no tiene que juntar nada: reemplaza lo que hay en memoria.
- Es una función **sin `await`**. Devuelve `true` si puso los datos en memoria y `false` si no los usó.

**Lo más delicado del plan:** al guardar, `eventos-datos.js` compara lo que tiene Caja con lo último que Caja conocía (`enMemoria` y `memoriaDeCaja`). Así sabe qué cambió. Si se actualiza la memoria de Caja pero no esa referencia, más adelante puede parecer que Caja borró o cambió algo a propósito.
Por eso, cuando `alLlegar` devuelve `true`, **Simon actualiza la referencia en ese mismo momento**.

**Sin sesión**, las dos funciones no hacen nada y devuelven igual una función para dejar de escuchar.

## Parte de Simon

- **S1. Escuchar el evento.** Usar `onSnapshot` de Firestore en `firebase.js`, con `includeMetadataChanges: true`, y no usar las respuestas que vienen de la copia (`metadata.fromCache`), porque pueden ser viejas.
- **S2. Pasar por el sincronizador que ya existe** (`recordar` y `conPendientes`, en `cuenta.js`), sin crear otro sistema. Un aviso atrasado no puede reemplazar algo más nuevo, por ejemplo una venta que se acaba de subir.
- **S3. Juntar antes de avisar.** Unir lo que llegó con lo que Caja tiene en memoria sin guardar, usando `combinarEvento`, y actualizar la referencia como dice la sección anterior.
- **S4. No cruzarse con un guardado.** Si justo se está guardando una venta, esperar a que termine antes de avisar. Al terminar, ese guardado no puede dejar una referencia más vieja.
- **S5. Dejar de escuchar** al cerrar sesión o cambiar de cuenta. Si la conexión se corta por un error, volver a intentarlo.
- **S6. Medir el consumo:** cuántas lecturas y cuántos datos móviles gasta un evento de 200 ventas. Cada cambio vuelve a bajar el evento completo.

**Listo cuando:** las pruebas de `js/eventos-dos-celulares.test.js` muestran que una venta en A llega sola a B y el "listo" de B llega solo a A, y que no se pierde nada si llega un aviso justo mientras se guarda.

## Parte de Matias

- **M1. Usar el `id` en los botones de Caja.** Pagar, verificar, anular, "No vino" y "Listo" usan la **posición** de la venta en la lista. La lista se ordena por hora, así que al llegar pedidos de otro celular la posición cambia y se podría anular o cobrar otro pedido.
- **M2. Poner al día la memoria** en `evento-guardado.js`. Hoy `recuperarEvento` solo carga el evento si no estaba iniciado. Falta la función `alLlegar`, que reemplaza ventas, no atendidos, incidentes, agotamientos y `ultimoNumero`, y después llama a `recalcularStock()`.
  - Vaciar y llenar las mismas listas (`splice`), como ya hace `recuperarEvento`. No crear listas nuevas: Caja y Cocina usan esas.
  - Si el evento llega cerrado, dejar Caja cerrada con ese cierre, como ya hace `actualizarCarga`.
- **M3. Empezar y dejar de escuchar.** Escuchar al iniciar o recuperar un evento y terminar al cerrarlo. Mientras no haya evento, usar `escucharEnCurso` y, cuando avise, llamar a `recuperarEvento`. Con esto Cocina también queda al día, porque usa la misma memoria.
- **M4. Mostrar el cambio en Caja sin borrar el pedido que se está armando.** Hoy `dibujar()` rehace toda la pantalla: si llega un "listo" mientras se escribe el nombre del cliente, se cierra el teclado. Actualizar solo las partes que cambian: en cocina, por pagar, transferencias y stock.
- **M5. Números de pedido.** Con `ultimoNumero` al día, la Caja sigue desde el número más alto. **Todavía se puede repetir** si dos Cajas venden en el mismo instante o sin señal. No se pierde ninguna venta: se reconocen por el `id`, y el nombre ayuda a distinguirlas.

**Listo cuando:** con un pedido a medio armar llega un "listo" del otro celular, se ve en Caja y siguen igual los productos, el nombre, el teclado y el monto recibido.

## Parte de Vicente

- **V1. Reconocer los pedidos por su `id`** en `cocina.js`. En pantalla se sigue mostrando el número.
  - Hoy usan el **número**: `tachados`, `pedidosVistos`, `avisadosAtraso`, `firmaActual` y `data-numero-listo`. Con dos pedidos #3, tachar uno tacha los dos y el segundo no suena.
  - Hoy usan la **posición**: los botones "Listo" y "Volver a la cola". `despachar` espera 750 ms antes de marcar, así que debe volver a buscar la venta por `id` al terminar.
  - `alternarTachado` convierte el dato del botón a número con `Number`. Con el `id`, que es texto, hay que cambiarlo.
- **V2. Que los pedidos aparezcan solos.** Cocina ya revisa cada segundo si cambió la memoria (`alPasarUnSegundo`), así que con la parte de Matias casi no hay que agregar nada. Revisar que `firmaActual` note todos los cambios que se muestran.
- **V3. Que un pedido nuevo siempre suene.** Si alguien toca un botón justo cuando llega un pedido, `dibujar()` lo marca como visto y no suena. Ya puede pasar hoy, pero en vivo sería más común.
- **V4. Dos personas marcan el mismo pedido.** Si Caja ya lo marcó listo, tocar "Listo" en Cocina no debe dar error ni cambiar la hora.
- **V5. Entregar las dos funciones nuevas** en `js/datos.js`.
- **V6. Armar la prueba final** con la lista de abajo.

**Listo cuando:** con dos pedidos #3 en la cola, cada uno se tacha, suena y se marca listo por separado.

## Prueba final con dos celulares

Con la misma cuenta y **solo datos de prueba**. Un celular en Caja y el otro en Cocina.

| # | Qué hacer | Qué debe pasar |
| --- | --- | --- |
| 1 | Abrir Cocina antes de iniciar el evento en Caja | Cocina muestra el evento sola |
| 2 | Vender 3 pedidos | Aparecen en Cocina en pocos segundos, en orden y con sonido |
| 3 | Marcar "Listo" en Cocina mientras se arma un pedido en Caja | El "listo" se ve en Caja y el pedido a medio armar sigue igual |
| 4 | Tocar "Volver a la cola" en Cocina | Caja lo muestra de nuevo en cocina |
| 5 | Anular un pedido de WhatsApp por pagar en Caja | Desaparece de Cocina |
| 6 | Quitarle la señal a Caja, vender 2 y devolverla | Los 2 llegan a Cocina, sin perderse ni duplicarse |
| 7 | Quitarle la señal a Cocina, marcar 1 "Listo" y devolverla | El "listo" llega a Caja |
| 8 | Abrir Caja en los dos celulares y vender sin señal en ambos | Quedan todas las ventas; si se repite un número, cada pedido funciona por separado |
| 9 | Bloquear el celular de Cocina un minuto, vender y desbloquearlo | Se pone al día solo |
| 10 | Cerrar el evento en Caja | Cocina muestra que se cerró, y el sobrante se suma una sola vez a la bodega |
| 11 | Repetir una venta y un "listo" con un solo celular, y también sin sesión | Todo funciona como hoy |

Cada PR también debe pasar `node --test`.

## Por decidir

- [ ] ¿La hacemos o la dejamos como próximo paso? La app ya funciona con un solo celular para Caja y Cocina.
- [ ] Matias, ¿te parece que Vicente toque `cocina.js` solo para esto?
- [ ] ¿Alguien prefiere otra parte o tiene menos tiempo?
- [ ] ¿Están bien los nombres `escucharEvento` y `escucharEnCurso`, y cómo funciona `alLlegar`?

Cuando esté decidido, Vicente lo anota en `CLAUDE.md`, que es un archivo compartido.
