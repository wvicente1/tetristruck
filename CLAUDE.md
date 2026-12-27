# CLAUDE.md — Prototipo TetrisTruck

Este archivo le da contexto a Claude Code para trabajar en este repositorio. Léelo completo antes de proponer cambios.

## 1. Qué es TetrisTruck

TetrisTruck es una **PWA de planificación y operación por evento para food trucks** de la Región Metropolitana. **No es un POS genérico** (ya existen Loyverse y Fudo): lo que la diferencia es el **planificador de carga por evento basado en el modelo newsvendor** y el **modo sin conexión**.

Es el prototipo (TRL 3–4) de un proyecto del ramo Taller de Diseño e Ingeniería (Ing. Civil Industrial). Se mostrará en una feria universitaria **con datos simulados**.

Ciclo por evento: **Planificar → Comprar → Cargar → Operar → Cerrar → Aprender**.

## 2. Stack

- HTML, CSS y JavaScript (sin frameworks salvo que el equipo lo decida).
- PWA: instalable desde el navegador, pensada primero para celular (manifest + service worker).
- **Firebase Cloud Firestore** con persistencia sin conexión. **No usar** Supabase ni Firebase Realtime Database (decisión tomada).
- Inicio de sesión del dueño con correo o Google (Firebase Authentication).
- Montos en **pesos chilenos (CLP)**, sin decimales, formato `$9.990`.

### Estructura de carpetas (acordada el 13-12-2026)

Un archivo por pestaña, para que las 3 personas que programan trabajen en archivos distintos y no choquen en Git. La lógica de cálculo va separada de la interfaz (funciones puras en `js/logica/`).

```
index.html              página única de la app
manifest.json, sw.js    instalación como PWA y modo sin internet
css/estilos.css         estilos comunes
js/app.js               arranque y navegación entre pestañas
js/modo.js              botón para cambiar entre modo dueño y operación
js/firebase.js          conexión a Firestore (persistencia sin conexión) y Authentication
js/datos.js             funciones para leer y guardar cada colección de Firestore
js/pestanas/            un archivo por pestaña: inicio.js, calendario.js, caja.js, cocina.js,
                        cierre.js, inventario.js, menu.js, reportes.js, ajustes.js
js/logica/              cálculos sin pantalla: newsvendor.js, mermas.js, stock.js
datos-simulados/        eventos y ventas de ejemplo para pruebas y la feria
```

Colecciones de Firestore previstas: negocio, productos y recetas, insumos, eventos, pedidos y ventas, compras, cierres. Cambiar nombres de colecciones o campos solo con acuerdo de los tres.

### Quién es dueño de cada parte

| Persona | Archivos |
| --- | --- |
| Persona 1 (Simon) | `manifest.json`, `sw.js`, `js/firebase.js`, `js/logica/stock.js`, pestañas `menu.js`, `inventario.js`, `ajustes.js`, `contabilidad.js` |
| Persona 2 (Vicente) | pestañas `inicio.js`, `calendario.js`, `reportes.js`, `js/logica/newsvendor.js`, `datos-simulados/` y los **archivos compartidos** |
| Persona 3 (Matias) | pestañas `caja.js`, `cocina.js`, `cierre.js`, `js/logica/mermas.js` |

Los archivos compartidos (`index.html`, `css/estilos.css`, `js/app.js`, `js/modo.js`, `js/datos.js`) los cambia **Vicente (Persona 2)**. **Si una tarea necesita tocar un archivo de otra persona o uno compartido, avisarle al usuario antes** para que lo coordine con el equipo, y hacerlo en un Pull Request chico y aparte.

*Decisión del 14-12-2026:* **cambio de reparto.** Vicente pasa de Persona 1 a Persona 2 y conserva los archivos compartidos; Simon toma Persona 1 y Matias Persona 3. Los roles y sus archivos no cambiaron, solo quién los tiene.

### Qué funcionalidad programa cada uno

Cada funcionalidad tiene **un solo dueño**. Si una tarea no está en la lista del usuario, no se programa: se le pide a su dueño.

**Quién está programando:** las tres personas usan Claude en este repositorio. Si al empezar no está claro quién es el usuario (Simon, Vicente o Matias), Claude lo pregunta antes de programar.

- **Simon (Persona 1), configurar el negocio y el inventario:** íconos PNG y `manifest.json`; modo sin internet (`sw.js`); conexión a Firebase e inicio de sesión del dueño (`firebase.js`); Menú (recetas precargadas, editar recetas, precio base); Inventario (insumos con unidad de compra, costo y destino del sobrante, stock en bodega y **confirmar carga** = stock inicial); Ajustes (asistente de configuración inicial y contraseña para modo dueño); funciones de stock (`stock.js`); **Contabilidad** (ganancia por evento, balance del mes, gastos y compras; `contabilidad.js`), agregada por acuerdo del equipo el 24-12-2026.
- **Vicente (Persona 2), planificar y aprender:** archivos compartidos; Calendario (crear evento, precios del evento, sugerencia de carga con lo sugerido y lo elegido, **lista de compras y marcar comprado**); cálculo newsvendor (`newsvendor.js`); Reportes (historial por tipo y factor de rendimiento); Inicio (resumen del próximo evento); datos simulados.
- **Matias (Persona 3), operar y cerrar:** Caja (iniciar evento con sencillo, venta rápida, medios de pago, pedidos de WhatsApp a mano, pedidos no atendidos y **alerta de agotamiento**); Cocina (cola FIFO, marcar listo, botones de WhatsApp); Cierre (conteo de sobrante, cuadratura de caja, resumen); merma operacional (`mermas.js`).

### Dónde se tocan (acordar antes de programar)

| Punto de contacto | Lo escribe | Lo usa | Qué acordar |
| --- | --- | --- | --- |
| Descontar insumos al vender, según la receta | Simon (`stock.js`) | Matias (Caja) | Nombre y parámetros de la función, p. ej. `descontarPorReceta(producto, cantidad)`. Mientras no exista, Matias usa una versión de prueba con el mismo nombre **dentro de sus archivos**, sin editar `stock.js` |
| Sumar insumos al comprar | Simon (`stock.js`) | Vicente (Calendario) | Igual, p. ej. `agregarStock(insumo, cantidad)` |
| Recetas y productos | Simon | Todos | Campos de cada receta (nombre, precio base, insumos y cantidades) |
| Ventas, no atendidos y hora de agotamiento | Matias los guarda | Vicente (sugerencia newsvendor) | Campos que se guardan de cada evento |
| Evento: productos y precios del evento | Vicente (Calendario) | Matias (Caja) | Campos del evento. Caja cobra el **precio del evento**, no el precio base |
| Lo elegido en la sugerencia de carga | Vicente (Calendario) | Simon (confirmar carga) | Lista de insumos y cantidades elegidas; el checklist de carga parte de ahí |
| Stock inicial del evento (carga confirmada) | Simon (Inventario) | Matias (Cierre, `mermas.js`) | Dónde se guarda; la merma operacional parte de ese número |
| Sobrante que vuelve a bodega | Matias (Cierre) | Simon (`stock.js`) | Usar la misma función `agregarStock(insumo, cantidad)` para lo que "sirve para el próximo evento" |
| Merma por insumo y factor de rendimiento | Matias calcula la merma (`mermas.js`); Vicente sugiere el factor (Reportes) | Simon lo guarda en el insumo; Vicente lo usa en `newsvendor.js` | Nombre del campo en el insumo, p. ej. `factorRendimiento` (1,10 = +10 %) |
| Tipos de evento y ventas mín./máx. por tipo | Simon (Ajustes) | Vicente (Calendario y `newsvendor.js`) | Campos del negocio; newsvendor usa el rango con menos de 3 eventos similares |
| Modo dueño u operación | Simon (Ajustes: contraseña, `leerModo`, `guardarModo`) | Vicente (`js/modo.js` y `app.js`) | **Resuelto (26-12-2026):** el botón del encabezado cambia de modo y queda guardado en el dispositivo. `?modo=operacion` en la dirección también abre en operación (sirve para un segundo celular fijo en Cocina) |
| Leer y guardar en Firestore | Vicente (`datos.js`) | Todos | Nombres de colecciones y campos, solo con acuerdo de los tres |

#### Propuestas pendientes de acuerdo

*Propuesta de Matias (13-12-2026), **pendiente de acuerdo**:* no es una decisión todavía. Simon y Vicente la revisan en el Pull Request; cuando los tres estén de acuerdo se quita "pendiente". Mientras tanto, Matias usa estos campos en sus datos de prueba dentro de sus propios archivos.

1. **Descontar insumos al vender** (Simon escribe, Matias usa): `descontarPorReceta(producto, cantidad)`. Preguntas para Simon:
   - ¿`producto` es el id del producto o el objeto completo con su receta?
   - ¿La función cambia el stock guardado o devuelve un stock nuevo (función pura)?
   - ¿Qué hace si no alcanza el stock de un insumo: descuenta igual (queda negativo) o avisa?
2. **Recetas y productos** (Simon): `{ id, nombre, precioBase, insumos: [{ insumoId, cantidad }] }`.
3. **Evento: productos y precios del evento** (Vicente): `{ id, tipo, fecha, horaInicio, horaFin, productos: [{ productoId, precio }] }`. Caja cobra `precio`, no `precioBase`.
   - `fecha` = día del evento en formato `"2026-12-20"`; `horaInicio` y `horaFin` en formato `"12:00"`. *(Propuesto por Matias el 14-12-2026.)*
   - Caja muestra la fecha y el horario al iniciar el evento y avisa si el evento es de otro día. Mientras el evento no tenga `fecha`, Caja muestra la fecha de hoy.
4. **Ventas** (Matias guarda, Vicente usa): `{ eventoId, hora, numero, canal, nombre, telefono, retiro, items: [{ productoId, cantidad, precio }], total, medioPago, pagado, verificada, anulada, listo }`. *(Campos agregados el 14-12-2026, Matias de acuerdo.)*
   - `medioPago` = `"efectivo"`, `"tarjeta"` o `"transferencia"`; queda `null` mientras un pedido de WhatsApp está por pagar (`pagado: false`).
   - `numero`: número del pedido dentro del evento (parte en 1). `nombre`: nombre del cliente, **obligatorio**.
   - `canal` = `"ventanilla"` o `"whatsapp"`. `telefono` y `retiro` (hora `"13:30"`, o `null` = lo antes posible) solo en WhatsApp.
   - `verificada`: la transferencia llegó. `anulada`: la transferencia no llegó o el cliente no vino; no se suma.
   - `listo`: hora en que Cocina (o la Caja) marcó el pedido como terminado; `null` mientras está en la cola. *(Agregado el 17-12-2026 por Matias.)* Sirve para saber cuánto se demora la cocina.
5. **Demanda no atendida por evento** (Matias guarda, Vicente usa en `newsvendor.js`):
   - `noAtendidos`: `[{ eventoId, productoId, hora }]`, uno por cada vez que en Caja se tocó un producto agotado.
   - `agotamientos`: `{ productoId: hora }`, la hora en que se agotó cada producto.
   - `incidentes`: `[{ eventoId, insumoId, cantidad, motivo, hora }]`, pérdidas grandes anotadas en Caja (botón opcional), con `motivo` = `"se-cayo"`, `"se-quemo"`, `"se-echo-a-perder"` u `"otro"`. Se descuentan del stock al anotarlas y ya quedan dentro de la merma operacional del cierre.
6. **Productos e insumos** (Simon): producto con `categoria` (y `minutosPreparacion`, ver punto 8); insumo con `costo` (por unidad), `clave` (se cuenta al cierre), `destino` (`"bota"` o `"proximo"`) y `duraDias` opcional. Función de prueba `devolverPorReceta(producto, cantidad)` para anular ventas **solo cuando el pedido no se entregó** (WhatsApp "No vino"). En "No llegó" (transferencia) el cliente ya se llevó la comida: el stock no vuelve y en el cierre aparece como merma.
7. **Biblioteca de logos de productos** (Matias; *programada el 14-12-2026 en la rama `caja-biblioteca-dibujos`, falta unirla a `main`*). El dueño crea sus propios productos en Menú, así que la app no puede depender de dibujos hechos a mano para cada uno. La **biblioteca de dibujos** está en `js/pestanas/caja-dibujos.js`: un solo archivo, dibujos SVG hechos en código (sin imágenes descargadas, sin derechos de autor, funcionan sin internet). Elige sola el dibujo, en este orden:
   1. El dibujo propio del producto, si tiene (los precargados: completo, Kem, etc.).
   2. Un dibujo de la biblioteca según **palabras del nombre** (sin tildes ni mayúsculas): "Churros con manjar" → churros, "Helado de piña" → helado.
      - Dulces: churros, waffle, helado, crepe/panqueque, torta/kuchen, tartaleta, pie de limón, donut, alfajor, brownie, muffin, sopaipilla, berlín, galleta, mote con huesillo.
      - Otras comidas: pizza, taco, burrito, quesadilla, anticucho, choripán, selladito, chorrillana, sushi, handroll, gohan, shawarma, arepa, tequeños, cachapa.
      - **Cantidad o tamaño en el nombre:** donuts y churros "1", "6"/"media docena", "12"/"docena" (caja o cono con el número); helado "1 bola" o "2 bolas"; pizza "individual", "mediana", "familiar" o "extra familiar".
   3. Un dibujo **genérico de su categoría** (Dulces → cupcake, Comida → plato, Bebidas → vaso).
   - **Cómo usarla desde otra pestaña** (Menú, Cocina, Inicio): `import { dibujoProducto } from './caja-dibujos.js';` y `dibujoProducto(producto)` devuelve el SVG (texto) para poner en el HTML. Así todas las pantallas muestran el mismo logo y, si se agrega o cambia un dibujo, se ve al tiro en todas.
   - **Para agregar un dibujo o una palabra:** crear la función del dibujo y sumar sus palabras en `PALABRAS_CLAVE`, en un PR chico avisándole a Matias.
   - Caja suma la categoría **"Dulces"** y una sección **"Otros"** para cualquier categoría que no conozca, para que ningún producto del evento desaparezca.
   - **Pregunta para Simon:** ¿la categoría del producto la escribe el dueño libremente o la elige de una lista? Y propuesta opcional: un campo `icono` en el producto para que el dueño elija el dibujo en Menú; si existe, Caja usa ese antes que la elección automática.
8. **Tiempo de preparación de cada producto** — ⚠️ **SIMON DEBE REVISARLO** (propuesta de Matias del 17-12-2026, pendiente de que Simon acepte).
   - **Qué se propone:** un campo `minutosPreparacion` en cada producto = minutos que demora en prepararse una unidad (ej.: completo 8, empanada 4, bebida 1). Lo escribe el dueño en **Menú** (Simon), con un valor sugerido por categoría.
   - **Para qué lo usa Cocina** (Matias, `js/pestanas/cocina-calculos.js`):
     - **Espera estimada** = pedidos en cola × tiempo promedio de preparación (se muestra en Cocina, en Caja y en el WhatsApp de confirmación).
     - **Pedidos de WhatsApp con hora de retiro:** entran a la cola a la hora de retiro − preparación − 5 min de margen (CLAUDE.md, "Pedidos").
     - Un pedido demora lo que demora su producto más lento, porque en la cocina se preparan a la vez.
   - **Mientras no exista:** Cocina usa un tiempo **simulado** por categoría en `js/pestanas/evento-en-curso.js` (Comida 8, Empanadas 4, Papas 6, Jugos naturales 3, Bebidas 1; 5 si no se sabe). Si Simon acepta, cuando exista el campo en Menú Matias borra los tiempos simulados.
   - **Preguntas para Simon:** ¿te parece el nombre `minutosPreparacion`? ¿Lo pones en el formulario de cada producto de Menú y en las recetas precargadas?

### Comandos

- **Servidor local** (desde la carpeta del proyecto): `python3 -m http.server 8000` y abrir `http://localhost:8000`. También sirve la extensión *Live Server* de VS Code. No abrir `index.html` con doble clic: los módulos JS (`import`/`export`) no cargan desde `file://`.
- **Pruebas automáticas:** `node --test` desde la carpeta del proyecto. Corre todos los archivos `*.test.js` con el probador que ya trae Node.js (sin instalar nada). Cada archivo de prueba va al lado del código que prueba, p. ej. `datos-simulados/datos-simulados.test.js`.
- Despliegue: **por definir**. Cuando exista, anotarlo aquí.

## 3. Prioridades del prototipo

1. **Imprescindible:** recetas/insumos, calendario de eventos, venta rápida con descuento de stock por receta, cierre de evento, sugerencia newsvendor.
2. **Segunda prioridad:** compras, alerta de agotamiento, pantalla de cocina, modo sin internet.
3. **Si alcanza:** pantalla para el cliente, menú QR, aviso por WhatsApp.

No avanzar en un nivel inferior si falta algo del nivel superior, salvo que el equipo lo pida.

*Plan de Vicente (21-12-2026), **para después**:* **rediseño general** (colores, fondo, animaciones y diseño en general) **cuando la mayoría de las funcionalidades estén listas**. No hacerlo antes: toca archivos de los tres y generaría conflictos en Git mientras se programa en paralelo. Ideas a considerar entonces:
- **Diseño distinto en PC y en celular** con el mismo HTML, solo con CSS según el ancho de pantalla. Hoy el contenido mide como máximo 640 px y queda centrado en el PC (`--ancho-maximo` en `css/estilos.css`). Ejemplos: lista de eventos y sugerencia de carga lado a lado en el Calendario, o una barra de pestañas al costado **solo en PC** (en celular sigue abajo, según la decisión del 14-12-2026). Acordarlo entre los tres y probar también en un ancho de PC.
- **Colores en variables:** antes de cambiar colores, pasar a variables de `estilos.css` los que hoy están escritos directo en cada pestaña (ej.: el verde de "✓" y el rojo de los errores).
- **Animaciones livianas**, que no hagan lenta la Caja ni gasten batería, y que se apaguen si el celular tiene activado "reducir movimiento".

### Estado del proyecto

- **Fase 0, base común (terminada el 14-12-2026, en `main`):** estructura de carpetas, `index.html` con navegación entre las 8 pestañas (barra de pestañas abajo con botón "Más", íconos SVG minimalistas, naranjo como color principal), estilos comunes (`.tarjeta`, `.boton`, `.boton-secundario`) y esqueletos de todas las pestañas. Cada pestaña exporta `mostrar(contenedor)`; `js/app.js` la llama al navegar. Cierre de evento no tiene botón en la barra: se abre con `#cierre`.
- **Probar cada pantalla en celular:** el contenido usa todo el ancho, menos un margen de 12 px por lado en celulares. El espacio útil es de unos **296 px en un celular de 320 px** y **369 px en uno de 393 px**. Probar con esos dos anchos (Chrome: `F12` → `Ctrl+Shift+M`) y que nada se salga por la derecha. El alto disponible es menor porque la barra está abajo (64 px).
- **Pendiente de la base (Simon):** íconos PNG en `manifest.json` para poder instalar la app, activar `sw.js` y conectar Firebase (`js/firebase.js`).
- **Matias, en `main` desde el 20-12-2026 (PR #14):** venta rápida y cierre de evento (prioridad 1); alerta de agotamiento, pedidos de WhatsApp y Cocina con cola FIFO (prioridad 2).
- **Vicente:** datos simulados (`datos-simulados/`: catálogo y tipos de evento de ejemplo, con los que parten Menú, Inventario y Ajustes, y 15 eventos pasados con ventas); `js/datos.js` guarda los eventos en el navegador mientras no haya Firebase; Calendario crea, edita y elimina eventos (cálculos en `js/logica/eventos.js`; un evento puede terminar después de la medianoche, p. ej. de 22:00 a 02:00, con máximo 16 horas); sugerencia de carga (cálculo en `js/logica/newsvendor.js`, pantalla en `js/pestanas/calendario-carga.js`, bodega de prueba en `datos-simulados/bodega.js`) que guarda en el evento `carga: { productos: [{ productoId, sugerido, elegido }], sugerida, elegida }`, con `sugerida` y `elegida` = `[{ insumoId, cantidad }]` en la unidad del insumo; lista de compras (cálculo en `js/logica/compras.js`, pantalla en `js/pestanas/calendario-compras.js`) que se arma al guardar la carga y queda en el evento como `compras: [{ insumoId, unidadesDeCompra, cantidad, costoEstimado, comprado, precio, fecha }]`. Al marcar comprado, lo comprado entra a la bodega con `agregarStock` de `stock.js` (Simon). **Carga confirmada:** cuando Inventario guarda `cargaConfirmadaEn`, el Calendario ya no deja cambiar la carga, deshacer una compra que salió de la bodega ni eliminar el evento; primero se deshace la carga en Inventario. Antes de guardar, el Calendario siempre vuelve a leer el evento con `leerEvento(id)`, para no borrar lo que guardó otra pantalla. Reportes (cálculos en `js/logica/reportes.js`): resultados promedio por tipo de evento, productos que se agotan, historial y **sugerencia del factor de rendimiento** (se sugiere si en 3 o más eventos la merma se repite en 2 de cada 3, con 3 % o más; factor = 1 + merma promedio redondeada de a 5 %). El paso 5 reparte las ventas totales del tipo de evento según la popularidad de cada producto (ver sección 5); los campos vienen de Ajustes (`leerNegocio`) y del Menú (`leerMenu`). **Historial** (`js/logica/historial.js`): los eventos cerrados en Caja con ventas, más los 15 simulados, que se marcan como "Ejemplo" y traen su cierre con mermas calculadas con `mermas.js` de Matias, y su carga y compras. Al tocar un evento del historial se ve su detalle (por producto: llevó, vendió, sobró y hora de agotamiento; compras y lo pagado; mermas). El historial también muestra los eventos que pasaron sin cerrarse, que no cuentan en los promedios; no se borra ningún evento. Inicio (cálculos en `js/logica/inicio.js`): el próximo evento con cuánto falta y sus pasos (carga, compras, cargar el camión, atender), los eventos que vienen después y el último evento; sus botones abren el Calendario directo en la carga o las compras con `abrirEnCalendario(vista, eventoId)` de `calendario.js`, sin tocar `app.js`.
- **Simon, en `main` desde el 26-12-2026 (PR #26 a #29 y #33):** `stock.js` (bodega y descuento por receta); Menú (clave del navegador `tetristruck-menu`, campo `minutosPreparacion`); Inventario (insumos, bodega y **confirmar carga**, que guarda en el evento `stockInicial: { insumoId: cantidad }` y `cargaConfirmadaEn`); Contabilidad (en "Más", y también desde Ajustes); Ajustes (asistente inicial, tipos de evento y contraseña del modo dueño). Calendario, sugerencia de carga, compras, Reportes y Caja ya usan el Menú, y el Calendario, la sugerencia y Reportes los tipos de evento de Ajustes. `js/datos.js` entrega también `leerMenu`, `leerNegocio`, `leerBodega` y `agregarStock`. Un producto borrado del Menú queda fuera de la sugerencia, y el Calendario avisa para quitarlo del evento.
- **Matias, en `main` desde el 26-12-2026 (PR #30 a #32):** Caja abre el evento del Calendario; logos nuevos; simulador de clientes solo con `?simulador`. **PR #34 a #38:** la Caja usa el Menú, la carga confirmada y la bodega; guarda cada venta en el evento (`estado: 'en-curso'` y `enCurso`) y, al cerrar, `estado: 'cerrado'`, `ventas` y `cierre`. En `cierre`, `agotamientos` es `{ productoId: hora }`. Reportes, la sugerencia e Inicio aprenden de estos eventos cerrados.
- **Por corregir antes de la feria:** los números escritos con punto de miles ("5.000") se guardan mal en Menú, Inventario y Contabilidad (Simon; detalle en el PR #27).

## 4. Reglas de dominio

**Cuentas y roles**
- Una cuenta = un food truck.
- Dos modos: **dueño** (planificar, comprar, analizar) y **operación** (caja y cocina).
- Dueño: entra con correo y contraseña o con Google, acceso total. **Para pasar a modo dueño se pide la contraseña del dueño.**
- Trabajadores: **sin PIN ni inicio de sesión propio**, para no retrasar la atención. El modo operación (Caja y Cocina) queda abierto en el dispositivo una vez que el dueño inició sesión.
  - *Decisión del 10-12-2026:* **se quitó el PIN de 4 dígitos** para trabajadores que estaba en la versión anterior, para evitar retrasos en cocina. No volver a agregarlo sin consultar al equipo.
- Todo debe funcionar desde **un solo celular**. Un segundo dispositivo con navegador puede ser pantalla de cocina (fija en modo cocina, sin PIN). Si no es táctil o no hay internet, los pedidos se marcan listos desde la caja.
- *Idea de Vicente (14-12-2026), **programada el 26-12-2026** en `js/modo.js`:* **botón para cambiar de modo en el encabezado.** La contraseña y dónde se guarda el modo los hizo Simon (PR #33). Si el dueño todavía no crea una contraseña, el botón avisa y deja entrar. No es seguridad de verdad: eso llega con Firebase Authentication.
  - **Dónde:** arriba a la derecha del encabezado naranjo. Así se ve en todas las pantallas y en los dos modos. Un botón dentro de Ajustes no basta, porque en modo operación Ajustes queda escondido.
  - **En modo dueño** muestra "Atender": al tocarlo pasa a modo operación **sin pedir contraseña**, y la barra queda solo con Caja y Cocina.
  - **En modo operación** muestra "🔒 Dueño": al tocarlo **pide la contraseña del dueño**. Si es correcta, vuelven todas las pestañas; si no, se queda en operación.
  - **El modo queda guardado en el dispositivo:** al recargar la página sigue en el mismo modo.

**Pestañas:** Inicio · Calendario · Caja · Cocina · Inventario · Menú · Reportes · Contabilidad · Ajustes.
- *Decisión del 14-12-2026:* **la barra de pestañas va abajo.** En modo dueño muestra **Inicio · Calendario · Caja · Cocina · Más**; "Más" abre un panel con **Inventario, Menú, Reportes, Contabilidad y Ajustes** (las que se usan menos). En modo operación muestra **solo Caja y Cocina**; Cierre se abre desde Caja (`#cierre`). Reemplaza a la barra lateral izquierda, que dejaba poco ancho en celular.

**Configuración inicial (~10–15 min):** negocio (nombre, comuna, tipos de evento, horario), menú con **recetas precargadas chilenas** editables (completo italiano, dinámico, churrasco, papas fritas, empanadas, sopaipillas, hamburguesa, bebidas) y precio base, insumos generados desde las recetas (unidad de compra y equivalencia, costo, qué pasa si sobra: se bota / sirve para el próximo evento / dura X días), stock en bodega (opcional), ventas mín. y máx. por tipo de evento, equipo (opcional).

**Ciclo del evento**
- A. Crear evento: tipo, fecha/horario, lugar, asistencia esperada (baja/media/alta), productos. Los **precios del evento** parten del precio base; cambiarlos afecta solo ese evento, con opción "guardar como nuevo precio base".
- B. Sugerencia de carga (necesitas / tienes / comprar). Guardar **lo sugerido y lo elegido** por el dueño.
- C. Compras: marcar comprado + precio (alimenta bodega y costos).
- D. Confirmar carga: checklist de lo que sube al camión = **stock inicial**.
- E. Iniciar evento con monto inicial de caja (sencillo).
- F. Cierre: conteo de sobrante y su destino, cuadratura de caja, resumen (ventas, merma, ganancia).
- G. El evento entra al historial de su tipo.

**Pedidos**
- **Una sola cola de cocina FIFO**, sin importar el canal (ventanilla o WhatsApp).
- WhatsApp **se ingresa a mano** en Caja: canal, nombre/teléfono, hora de retiro ("lo antes posible" o una hora). **Sin API de WhatsApp.** Los pedidos con hora entran a la cola unos minutos antes según el tiempo de preparación.
- Botones "Confirmar por WhatsApp" y "Avisar listo" abren el chat (`wa.me`) con el mensaje ya escrito.
- Espera estimada = pedidos en cola × tiempo promedio de preparación.
- Cocina muestra canal, nombre, hora de retiro y estado de pago.

**Pagos y cuadratura**
- Medios: efectivo, tarjeta (terminal externo) y transferencia. Un toque al enviar el pedido; el medio más usado queda por defecto.
- Pedidos de WhatsApp pueden quedar "por pagar"; las transferencias se marcan como verificadas.
- Efectivo esperado = sencillo inicial + ventas en efectivo, comparado con lo contado. Totales de tarjeta y transferencia aparte.

**Mermas y demanda**
- No se exige registrar mermas durante la atención (solo un botón opcional para incidentes grandes).
- Merma por sobrante = lo que sobra y se bota (conteo de cierre).
- **Merma operacional = stock inicial − (ventas × receta) − sobrante contado.**
- El conteo de cierre es solo de **insumos clave** (perecibles o caros), en las unidades del dueño; la app propone la cantidad teórica.
- Si la merma operacional de un insumo se repite, sugerir un **factor de rendimiento** (p. ej. palta +10 %).
- **Demanda no atendida:** si en caja se toca un producto agotado, se registra como pedido no atendido.

## 5. Sugerencia de carga (newsvendor)

Por cada producto del evento:

1. **Eventos similares:** mismo tipo + día/horario + asistencia esperada. Normalizar por duración (**ventas por hora**).
2. **Demanda real (corrige censura):** vendido + pedidos no atendidos + estimación por ritmo desde la hora de agotamiento.
3. **Costos:** `Cu = precio del evento − costo de insumos` (quedarse corto); `Co = costo de los insumos que se pierden si sobra` (considerar el destino del sobrante de cada insumo).
4. **Fracción crítica** `Cu / (Cu + Co)`: elegir la cantidad que cubre esa fracción de los escenarios (cuantil empírico).
5. **Con menos de 3 eventos similares:** usar el rango mínimo–máximo que dio el dueño.
6. Convertir a insumos con la receta (× factor de rendimiento), sumar insumos compartidos, **redondear hacia arriba a la unidad de compra** y **restar lo que hay en bodega**.

Mantener este cálculo en funciones puras y separadas de la interfaz, para poder probarlas y explicarlas en la feria.

*Aclaraciones de Vicente (21-12-2026), programadas en `js/logica/newsvendor.js`:*
- **Paso 1, eventos parecidos:** mismo tipo y asistencia, mismo tipo de día (semana o fin de semana) y misma franja (día si parte antes de las 17:00; si no, noche).
- **Paso 2, demanda real:** vendido + **el mayor** entre los pedidos no atendidos y la estimación por ritmo. No se suman, porque los dos miden a los mismos clientes (los que llegaron después de que se agotó).
- **Paso 2, casos de los datos reales (26-12-2026):** si un producto se agota apenas parte el evento, el ritmo se mide en al menos media hora; y si no se subió al camión y nadie lo pidió, ese evento no cuenta para ese producto (no significa que nadie lo quiera).
- **Paso 3:** el costo de cada insumo se multiplica por su factor de rendimiento. Co cuenta solo los insumos que se botan; si nada se bota (Co = 0), la fracción crítica es 1 y se sugiere el escenario más alto. *Mejora posible:* contar como pérdida los insumos que "sirven para el próximo evento" pero duran pocos días (ej.: pan, 2 días).
- **Paso 5, rango del dueño:** se toma el punto del rango que corresponde a la fracción crítica: mín. + fracción × (máx. − mín.).
- *Decisión de Vicente (21-12-2026), **de dónde sale el rango del paso 5**:* el dueño no da un rango por producto (serían ~84 números), sino **cuánto vende en total en un evento de cada tipo, en pesos** (Ajustes: `ventasMin`, `ventasMax`), y **si cada producto se vende mucho, normal o poco** (Menú: `popularidad`). La app reparte el total: **unidades de un producto = total × su peso ÷ Σ (peso × precio del evento)** de los productos del evento, con mucho = 3, normal = 2 y poco = 1. Así un producto "mucho" vende 3 veces lo que uno "poco", y la suma en pesos da el total. Si el dueño escribe el rango de un producto (`rangos`, opcional), ese reemplaza al repartido. Cada tipo de evento también guarda sus productos habituales (`productos`), que el Calendario marca al crear el evento. Los nombres de los campos son propuestos en el PR #5: Simon puede cambiarlos al programar Ajustes y Menú.
- **Paso 6:** primero se resta lo que hay en bodega y **después** se redondea hacia arriba a la unidad de compra, para comprar siempre unidades enteras (bolsas, kilos).

## 6. Cómo trabajar con nosotros

- El grupo son 6 estudiantes de Ing. Civil Industrial, pero **programan 3**; algunos saben HTML/CSS/JS. Claude **apoya, no reemplaza**: explica qué cambió y por qué, en palabras simples.
- Código **simple y legible**, funciones cortas, nombres claros. **Comentarios y textos de la interfaz en español (Chile).**
- Respetar las decisiones de este archivo. **Si una propuesta cambia algo ya decidido, avisarlo explícitamente** antes de hacerlo.
- No agregar librerías ni servicios pagados sin preguntar.
- No subir claves ni archivos de configuración privados; usar datos simulados para pruebas y la feria.

## 7. Git y GitHub

El equipo es nuevo en GitHub y **3 personas programan en paralelo** (Simon, Vicente y Matias), cada una en su propia funcionalidad. Claude debe:

- **Explicar cada paso de git** (qué hace el comando y por qué) antes de ejecutarlo.
- Trabajar en **una rama por funcionalidad** (p. ej. `caja-venta-rapida`, `cierre-evento`), nunca directo en `main`.
- Antes de empezar: `git pull` en `main` y crear la rama desde ahí.
- Commits pequeños con mensajes en español que digan qué se hizo.
- Terminar con un **Pull Request** hacia `main` para que uno de los otros dos programadores lo revise; no hacer merge sin revisión.
- Si hay conflictos, explicarlos y resolverlos junto al usuario, sin borrar trabajo de otros.
- Avisar si un cambio toca archivos que probablemente esté editando otra rama.
