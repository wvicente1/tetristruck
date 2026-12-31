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
manifest.json, sw.js    instalación como PWA y modo sin internet (js/registrar-sw.js lo activa)
iconos/                 íconos de la app (dibujo original en logo.svg)
css/estilos.css         estilos comunes: colores, letra y piezas que se repiten
fuentes/                letra Inter y las licencias de la letra y los íconos
js/app.js               arranque y navegación entre pestañas
js/modo.js              botón para cambiar entre modo dueño y operación
js/iconos.js            íconos de la app y dibujo del camión
js/ayuda.js             explicaciones de cada pantalla (botón "?")
js/firebase.js          conexión a Firestore (persistencia sin conexión) y Authentication
js/datos.js             un solo lugar para pedir los datos: entrega las funciones de cada dueño
js/eventos-datos.js     leer, guardar y escuchar los eventos en la cuenta (Simon)
js/pestanas/            un archivo por pestaña: inicio.js, calendario.js, caja.js, cocina.js,
                        cierre.js, inventario.js, menu.js, reportes.js, ajustes.js
js/logica/              cálculos sin pantalla: newsvendor.js, mermas.js, stock.js
datos-simulados/        eventos y ventas de ejemplo para pruebas y la feria
```

*Decisión de los tres (27-12-2026), **colecciones de Firestore**, una carpeta por dueño:* `negocios/{uid}/datos/menu`, `negocios/{uid}/datos/bodega`, `negocios/{uid}/datos/negocio` y `negocios/{uid}/privado/contabilidad`. Los eventos van en `negocios/{uid}/eventos/{id}`, una ficha por evento con su carga, compras, ventas y cierre. Cambiar nombres de colecciones o campos solo con acuerdo de los tres.

### Quién es dueño de cada parte

| Persona | Archivos |
| --- | --- |
| Persona 1 (Simon) | `manifest.json`, `sw.js`, `js/firebase.js`, `js/logica/stock.js`, pestañas `menu.js`, `inventario.js`, `ajustes.js`, `contabilidad.js` |
| Persona 2 (Vicente) | pestañas `inicio.js`, `calendario.js`, `reportes.js`, `js/logica/newsvendor.js`, `datos-simulados/` y los **archivos compartidos** |
| Persona 3 (Matias) | pestañas `caja.js`, `cocina.js`, `cierre.js`, `js/logica/mermas.js` |

Los archivos compartidos (`index.html`, `css/estilos.css`, `js/app.js`, `js/modo.js`, `js/iconos.js`, `js/ayuda.js`, `js/datos.js`) los cambia **Vicente (Persona 2)**. **Si una tarea necesita tocar un archivo de otra persona o uno compartido, avisarle al usuario antes** para que lo coordine con el equipo, y hacerlo en un Pull Request chico y aparte.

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

### Comandos

- **Servidor local** (desde la carpeta del proyecto): `python3 -m http.server 8000` y abrir `http://localhost:8000`. También sirve la extensión *Live Server* de VS Code. **Usar siempre `localhost`, no `127.0.0.1`** (Live Server abre en `127.0.0.1`: cambiarlo a mano en la dirección). Son la misma app, pero Firebase solo autoriza `localhost`: con la otra, la ventana de Google se abre y se cierra al tiro. No abrir `index.html` con doble clic: los módulos JS (`import`/`export`) no cargan desde `file://`.
- **Pruebas automáticas:** `node --test` desde la carpeta del proyecto. Corre todos los archivos `*.test.js` con el probador que ya trae Node.js (sin instalar nada). Cada archivo de prueba va al lado del código que prueba, p. ej. `datos-simulados/datos-simulados.test.js`.
- **Despliegue** (*decisión de los tres, 27-12-2026*): **GitHub Pages**, desde la rama `main` y la carpeta raíz. Activo desde el 28-12-2026 en `https://wvicente1.github.io/tetristruck/`. Cada PR que se une a `main` se publica solo, unos minutos después.

## 3. Prioridades del prototipo

1. **Imprescindible:** recetas/insumos, calendario de eventos, venta rápida con descuento de stock por receta, cierre de evento, sugerencia newsvendor.
2. **Segunda prioridad:** compras, alerta de agotamiento, pantalla de cocina, modo sin internet.
3. **Si alcanza:** pantalla para el cliente, menú QR, aviso por WhatsApp.

No avanzar en un nivel inferior si falta algo del nivel superior, salvo que el equipo lo pida.

**Rediseño, en curso** (*Vicente, 31-12-2026; la feria es el **6 de enero de 2027***). Lo hace Vicente en los archivos de los tres, con un PR por paso: 1) base, navegación e Inicio; 2) Eventos y Ajustes; 3) Caja y Cocina; 4) Menú, Inventario, Contabilidad y Reportes. El 5 de enero solo se prueba, y el 6 no se une nada a `main`. **No se quita ninguna función**, solo cambia cómo se ve. Para volver atrás: la última versión antes del rediseño es el commit `7a42adb` de `main`. Reglas del diseño nuevo, para los tres:
- **Fondo gris casi blanco, tarjetas blancas y naranjo** como color principal. **Verde = bien, rojo = mal, amarillo = ojo**; no usarlos de adorno. Usar siempre las variables de `css/estilos.css` (`--color-…`), nunca colores escritos en cada pantalla.
- **Poco texto:** las explicaciones van en `js/ayuda.js` (se abren con el "?" del título), con respuestas de una o dos frases. No poner párrafos explicativos en las pantallas ni desplegables dentro de otros.
- **Celular y tablet:** 5 grupos en la barra de abajo: Inicio · Eventos · **Vender** (Caja y Cocina) · **Productos** (Menú e Inventario) · **Dinero** (Contabilidad y Reportes). Arriba se cambia entre los dos apartados del grupo. Ajustes se abre con el engranaje. **Computador (1000 px o más):** menú al costado con todos los apartados. Reemplaza al botón "Más" del 14-12-2026.
- **El Calendario se llama "Eventos"** en la pantalla. El archivo y la dirección siguen siendo `calendario.js` y `#calendario`.
- **Íconos** con `icono('nombre')` de `js/iconos.js`, no emojis. En `app.js`, `ancho: true` deja que una pantalla use todo el ancho del computador.
- **Inicio:** si el dueño ya cerró algún evento, las cifras son solo de los suyos: nunca se suma plata de los eventos de ejemplo.
- **Eventos** (paso 2): al tocar un evento se abre una sola pantalla con sus pasos, "Cuánto llevar" (`calendario-carga.js`) y "Compras" (`calendario-compras.js`), que se ponen al día entre ellas. El porqué de cada sugerencia y la lista de insumos se abren en un cuadro (`abrirCuadro` de `js/ayuda.js`).
- **Listas para marcar** (*Vicente, 31-12-2026*): toda lista con varias casillas lleva "Marcar todo" / "Quitar todo" arriba, y cada casilla se marca con **un solo toque**. Está en Compras, Cargar camión, productos del evento y productos habituales. En Compras, la casilla anota el precio estimado, y al tocar el nombre se corrige lo que se pagó, también después de marcar. Para mover varios insumos de la bodega a la vez se usa `agregarVarios(lista)` de `stock.js`: entra todo o no entra nada.
- **Ajustes** (paso 2): lista corta de opciones y cada una abre su vista; en computador, lista a la izquierda y vista a la derecha. "Preguntas frecuentes" junta todas las explicaciones de `js/ayuda.js`. El modo operación se prende solo con el botón "Atender" del encabezado.
- **Piezas comunes** en `css/estilos.css`: `.fila` y `.lista`, `.etiqueta`, `.mensaje`, `.campo`, `.cantidad` (− número +), `.boton-texto`, `.botones`, `.acciones-fijas` (botones de un formulario largo), `.cuadro` (ícono de color), `.chips` (botones para elegir qué se ve), `.dos-campos`, `.confirmar`, `.columnas` y `.grafico`. Usarlas antes de crear estilos nuevos.
- **Caja, Cocina y Cierre** (paso 3): conservan los dibujos de productos y el camión de Matias, y todas sus funciones. En celular, la Caja muestra los productos **o** el pedido: la barra "Cobrar" abre el pedido. En computador se ven los dos. "Por pagar", "por verificar" y "en cocina" son paneles que se abren al tocarlos. En Cocina, "Espera 6 min" es lo que lleva esperando ese pedido: amarillo desde 5 min, rojo desde 10. Se quitaron las animaciones pesadas y los adornos (escenas, persiana, pizarra, fuegos artificiales); quedaron el confeti cada 10 pedidos y al cerrar con ganancia.
- **Menú, Inventario, Contabilidad y Reportes** (paso 4): el Menú tiene "Agregar" en cada categoría. Inventario se divide en Insumos, Bodega y Cargar camión; la Bodega avisa cuánto falta para los próximos eventos. En Contabilidad, al tocar Ventas, Compras u Otros gastos del balance se ve su lista. En Reportes, al tocar un evento del historial se abre su detalle en una vista aparte. `js/pestanas/grafico.js` dibuja las barras de Inicio y de Contabilidad.
- **Enlaces a Inventario:** `<a href="#inventario" data-inventario="carga" data-id="…">` abre directo la carga de ese evento; también sirven `bodega` e `insumo` (con el id del insumo). Los atiende `app.js` con `pedirVista` de `inventario.js`.

*Ideas de Vicente que dieron origen al rediseño (21-12-2026 en adelante):* **rediseño general** (colores, fondo, animaciones y diseño en general) **cuando la mayoría de las funcionalidades estén listas**. No hacerlo antes: toca archivos de los tres y generaría conflictos en Git mientras se programa en paralelo. Ideas a considerar entonces:
- **Diseño distinto en PC y en celular** con el mismo HTML, solo con CSS según el ancho de pantalla. Hoy el contenido mide como máximo 640 px y queda centrado en el PC (`--ancho-maximo` en `css/estilos.css`). Ejemplos: lista de eventos y sugerencia de carga lado a lado en el Calendario, o una barra de pestañas al costado **solo en PC** (en celular sigue abajo, según la decisión del 14-12-2026). Acordarlo entre los tres y probar también en un ancho de PC.
- **Colores en variables:** antes de cambiar colores, pasar a variables de `estilos.css` los que hoy están escritos directo en cada pestaña (ej.: el verde de "✓" y el rojo de los errores).
- **Menos texto y más intuitiva** (*Vicente, 28-12-2026, después de probar la app publicada en su celular; es lo más importante del rediseño*): las funcionalidades andan bien, pero la app **agobia por la cantidad de información**. Hay que organizarla mejor y dejar el **mínimo de texto explicativo**: que se entienda usándola, y explicar solo lo que de verdad hace falta.
  - **Ajustes es la pantalla más abrumadora:** cada bloque tiene un párrafo de 3 líneas o más, y hay cosas que se entienden por sí solas, como "Tipos de evento". Partir por ahí.
  - **Reportes también tiene muchas líneas de texto**, por ejemplo en el Historial: cada evento ocupa varias líneas antes de abrir su detalle.
- **Encabezado en iPhone:** con la app instalada, la barra de la hora se ve clara y difumina la parte de arriba del encabezado naranjo. Revisarlo en un iPhone real.
- **Pantalla fija** (*Vicente, 28-12-2026*): en el iPhone, al arrastrar el dedo hacia un lado la app entera se mueve y se ve el fondo. Debe quedar quieta, o casi. No pasa siempre: al rato dejó de ocurrirle, lo que calza con la primera causa (el tamaño vuelve a lo normal al reabrir la app). Dos causas probables:
  - **Campos con letra de menos de 16 px:** el iPhone agranda la pantalla al tocarlos y queda agrandada, y ahí se puede arrastrar. Corregido en todas las pantallas con el rediseño (31-12-2026). **Regla para todos: ningún campo para escribir con letra menor a 16 px.**
  - **Rebote del iPhone** al llegar al borde: probar `overscroll-behavior: none` en `css/estilos.css` (Vicente). No bloquear el zoom con dos dedos, porque hay personas que lo necesitan para leer.
- **Animaciones livianas**, que no hagan lenta la Caja ni gasten batería, y que se apaguen si el celular tiene activado "reducir movimiento".

### Estado del proyecto

- **Fase 0, base común (terminada el 14-12-2026, en `main`):** estructura de carpetas, `index.html` con navegación entre las 8 pestañas (barra de pestañas abajo con botón "Más", íconos SVG minimalistas, naranjo como color principal), estilos comunes (`.tarjeta`, `.boton`, `.boton-secundario`) y esqueletos de todas las pestañas. Cada pestaña exporta `mostrar(contenedor)`; `js/app.js` la llama al navegar. Cierre de evento no tiene botón en la barra: se abre con `#cierre`.
- **Probar cada pantalla en celular:** el contenido usa todo el ancho, menos un margen de 12 px por lado en celulares. El espacio útil es de unos **296 px en un celular de 320 px** y **369 px en uno de 393 px**. Probar con esos dos anchos (Chrome: `F12` → `Ctrl+Shift+M`) y que nada se salga por la derecha. El alto disponible es menor porque la barra está abajo (64 px).
- **Instalar y modo sin internet (Simon, PR #44 y #49; lo activa `js/app.js`):** en la app publicada, `sw.js` guarda **versiones completas** y siempre abre con la última que se descargó entera, así que una actualización a medias no la rompe. **Para ver una versión nueva hay que abrir la app dos veces con internet:** la primera la descarga y la segunda la muestra. En `localhost` los cambios se ven al recargar una vez; para probar como publicada, `http://prueba.localhost:8000`. **Al cambiar `sw.js` hay que subir su `VERSION`** y cerrar todas las pestañas de la app. No unir cambios a `main` el día de un evento.
- **Firebase, en `main` desde el 27-12-2026 (Simon, PR #43):** cuenta del dueño (correo o Google) en Ajustes; con sesión, menú, bodega, negocio, contabilidad y eventos se guardan en Firestore, y con mala señal se usa la copia del dispositivo después de unos 4 segundos. Sin sesión todo se guarda en el navegador. La configuración (`js/firebase-config.js`) está en el repositorio desde el PR #50. Si una pantalla no puede leer sus datos **lanza el error**: `app.js` la espera y muestra el aviso con "Reintentar" (`js/pestanas/aviso-error.js`). No reemplazar los datos por el ejemplo.
- **Cocina en vivo, en curso** (*decisión de los tres, 28-12-2026*): Caja y Cocina en dos celulares se actualizarán solas. El plan, el orden y el reparto están en `docs/cocina-en-vivo.md` y **mandan sobre el reparto de este archivo solo para esto**: Vicente cambia `cocina.js` (de Matias), y Matias `caja.js` y `evento-guardado.js`.
  - **Eventos en la cuenta (Simon, PR #58; conectados en `js/datos.js` por Vicente):** con sesión, cada evento se guarda en `negocios/{uid}/eventos/{id}` y se juntan los cambios de dos celulares; sin sesión, en el navegador. **Los eventos creados antes, sin sesión, no se suben solos** (podrían ser de otro food truck): Inicio y Calendario avisan y ofrecen subirlos (`js/pestanas/aviso-eventos.js`).
  - **Avisos de la cuenta (Simon, PR #63):** `escucharEvento` y `escucharEnCurso`, que entrega `js/datos.js`. Cómo usarlas está en el PR #63. Caja, Cocina y Cierre ya se ponen al día solas (Matias, PR #65 y #67). **Falta la prueba final con dos celulares de verdad.**
  - **Campo `sobranteDevuelto: true` en el evento (Simon, PR #60; Cierre lo usa desde el PR #62):** el sobrante ya volvió a la bodega. Lo pone solo `devolverSobrante(eventoId, lista)` de `stock.js`; ninguna pantalla lo escribe.
  - **Cada venta se reconoce por su `id`, no por su número ni su posición** (Cocina, PR #61; Caja, PR #62): dos celulares pueden vender el mismo número.
- **Matias, en `main` desde el 20-12-2026 (PR #14):** venta rápida y cierre de evento (prioridad 1); alerta de agotamiento, pedidos de WhatsApp y Cocina con cola FIFO (prioridad 2).
- **Vicente:** datos simulados (`datos-simulados/`: catálogo y tipos de evento de ejemplo, con los que parten Menú, Inventario y Ajustes, y 15 eventos pasados con ventas); Calendario crea, edita y elimina eventos (cálculos en `js/logica/eventos.js`; un evento puede terminar después de la medianoche, p. ej. de 22:00 a 02:00, con máximo 16 horas); sugerencia de carga (cálculo en `js/logica/newsvendor.js`, pantalla en `js/pestanas/calendario-carga.js`, bodega de prueba en `datos-simulados/bodega.js`) que guarda en el evento `carga: { productos: [{ productoId, sugerido, elegido }], sugerida, elegida }`, con `sugerida` y `elegida` = `[{ insumoId, cantidad }]` en la unidad del insumo; lista de compras (cálculo en `js/logica/compras.js`, pantalla en `js/pestanas/calendario-compras.js`) que se arma al guardar la carga y queda en el evento como `compras: [{ insumoId, unidadesDeCompra, cantidad, costoEstimado, comprado, precio, fecha }]`. Al marcar comprado, lo comprado entra a la bodega con `agregarStock` de `stock.js` (Simon). **Carga confirmada:** cuando Inventario guarda `cargaConfirmadaEn`, el Calendario ya no deja cambiar la carga, deshacer una compra que salió de la bodega ni eliminar el evento; primero se deshace la carga en Inventario. Antes de guardar, el Calendario siempre vuelve a leer el evento con `leerEvento(id)`, para no borrar lo que guardó otra pantalla. **Varios eventos a la vez** (`js/logica/reservas.js`): lo que un evento va a sacar de la bodega queda reservado, y los demás no lo cuentan al calcular qué comprar. El Calendario e Inicio avisan "revisa la carga" si cambiaron los productos del evento o si la bodega ya no alcanza (`porQueRevisarCarga`). Un evento que se está atendiendo no se edita ni se elimina, e Inicio avisa si quedó uno de otro día sin cerrar. Reportes (cálculos en `js/logica/reportes.js`): resultados promedio por tipo de evento, productos que se agotan, historial y **sugerencia del factor de rendimiento** (se sugiere si en 3 o más eventos la merma se repite en 2 de cada 3, con 3 % o más; factor = 1 + merma promedio redondeada de a 5 %; no cuentan los incidentes, y solo se revisan los insumos clave, que son los que se cuentan al cerrar). El paso 5 reparte las ventas totales del tipo de evento según la popularidad de cada producto (ver sección 5); los campos vienen de Ajustes (`leerNegocio`) y del Menú (`leerMenu`). **Historial** (`js/logica/historial.js`): los eventos cerrados en Caja con ventas, más los 15 simulados, que se marcan como "Ejemplo" y traen su cierre con mermas calculadas con `mermas.js` de Matias, y su carga y compras. Al tocar un evento del historial se ve su detalle (por producto: llevó, vendió, sobró y hora de agotamiento; compras y lo pagado; mermas). El historial también muestra los eventos que pasaron sin cerrarse, que no cuentan en los promedios; no se borra ningún evento. Inicio (cálculos en `js/logica/inicio.js`): el próximo evento con cuánto falta y sus pasos (carga, compras, cargar el camión, atender), los eventos que vienen después y el último evento; sus botones abren el Calendario directo en la carga o las compras con `abrirEnCalendario(vista, eventoId)` de `calendario.js`, sin tocar `app.js`.
- **Simon, en `main` desde el 26-12-2026 (PR #26 a #29 y #33):** `stock.js` (bodega y descuento por receta); Menú (clave del navegador `tetristruck-menu`, campo `minutosPreparacion`); Inventario (insumos, bodega y **confirmar carga**, que guarda en el evento `stockInicial: { insumoId: cantidad }` y `cargaConfirmadaEn`); Contabilidad (en "Más", y también desde Ajustes); Ajustes (asistente inicial, tipos de evento y contraseña del modo dueño). Calendario, sugerencia de carga, compras, Reportes y Caja ya usan el Menú, y el Calendario, la sugerencia y Reportes los tipos de evento de Ajustes. `js/datos.js` entrega también `leerMenu`, `leerNegocio`, `leerBodega` y `agregarStock`. Un producto borrado del Menú queda fuera de la sugerencia, y el Calendario avisa para quitarlo del evento.
- **Matias, en `main` desde el 26-12-2026 (PR #30 a #32):** Caja abre el evento del Calendario; logos nuevos; simulador de clientes solo con `?simulador`. **PR #34 a #38:** la Caja usa el Menú, la carga confirmada y la bodega; guarda cada venta en el evento (`estado: 'en-curso'` y `enCurso`) y, al cerrar, `estado: 'cerrado'`, `ventas` y `cierre`. En `cierre`, `agotamientos` es `{ productoId: hora }`. Reportes, la sugerencia e Inicio aprenden de estos eventos cerrados.
- **Ganancia por producto en Reportes (Vicente):** bloque "Lo que más te deja" y "Dejó $…" en el detalle de cada evento, con `cierre.porProducto` que guarda Matias (`[{ productoId, nombre, unidades, vendido, costo, ganancia }]`, PR #52). Es la ganancia sin contar mermas, promediada en los eventos en que el producto se ofreció. `datos-simulados/eventos-pasados.js` usa `resultadoPorProducto` de `mermas.js`: si ese cálculo cambia de archivo, cambiarlo también ahí.
- **Seguridad (auditoría de Vicente, 30-12-2026). Reglas para los tres:**
  - **Todo dato que se muestre dentro de HTML pasa por `escaparHtml()`**, también los `id`, las unidades y las horas. `js/seguridad.test.js` guarda datos con código escondido, abre las pantallas y falla si uno se muestra sin escapar. Si se agrega un campo de texto o una pantalla, sumarlo ahí.
  - **Una carta importada puede venir de otra persona:** `revisarCarta` (`js/logica/menu.js`) solo acepta los campos que la app conoce, con largo máximo, y los `id` solo con letras, números y guiones.
  - **CSP en `index.html`:** el navegador solo ejecuta código de la app, de Firebase y de Google. No escribir `onclick="..."` ni `<script>` dentro del HTML. Si se agrega un servicio nuevo (ej.: App Check con reCAPTCHA), hay que sumar su dirección ahí o no va a funcionar.
  - **Reglas de Firestore (`firestore.rules`):** solo dejan escribir en los documentos que usa la app y con su forma (`contenido`, `cambios`, `eliminado`). Si se agrega un documento nuevo a `RUTAS`, hay que sumarlo ahí (una prueba lo revisa). **Subirlas a GitHub no las publica:** Simon las copia en la consola de Firebase → Firestore → Reglas → Publicar.
  - **Al cerrar sesión** se borra lo de la cuenta que quedó en el dispositivo y se recarga la app. Los eventos del navegador que están idénticos en la cuenta se ofrecen para borrar, porque traen nombre y teléfono de clientes; si algo es distinto, se conservan.
  - **Cuentas nuevas:** contraseña de 8 caracteres o más, y se manda un enlace para confirmar el correo. No es obligatorio confirmarlo.
  - **Simulador (`?simulador`):** con sesión pregunta antes de prenderse, porque sus pedidos quedan en la cuenta. Para la feria conviene usarlo sin sesión o con una cuenta de prueba.
- **Pendiente antes de la feria:** terminar la revisión de seguridad (dos cuentas reales que no vean los datos de la otra, reglas y dominios en la consola de Firebase, limitar la clave a la dirección de la app) y después el rediseño. **Hasta terminar la revisión de seguridad, usar solo datos de prueba** en la app publicada. Vicente la probó en un iPhone el 28-12-2026, con cuenta de Google, y funcionó.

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
  - **"Olvidé mi contraseña"** (*Vicente, 31-12-2026*; `js/pestanas/olvide-contrasena.js`): en el cuadro del botón Dueño y en Ajustes. Confirma que es el dueño con la cuenta abierta (Google o la clave de su correo) y deja crear otra. Necesita internet. Sin una cuenta abierta no se puede recuperar en el celular, y Ajustes lo avisa al crearla.

**Pestañas:** Inicio · Calendario · Caja · Cocina · Inventario · Menú · Reportes · Contabilidad · Ajustes.
- *Cambió con el rediseño del 31-12-2026 (sección 3): ya no hay botón "Más", y los apartados se juntan en 5 grupos.* Decisión anterior, del 14-12-2026: **la barra de pestañas va abajo.** En modo dueño muestra **Inicio · Calendario · Caja · Cocina · Más**; "Más" abre un panel con **Inventario, Menú, Reportes, Contabilidad y Ajustes** (las que se usan menos). En modo operación muestra **solo Caja y Cocina**; Cierre se abre desde Caja (`#cierre`). Reemplaza a la barra lateral izquierda, que dejaba poco ancho en celular.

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
- *Decisión de Vicente (28-12-2026):* **no hay tope** de unidades por producto. Si el dueño escribe más de 1.000 y es más de lo sugerido, la app solo pregunta "¿Seguro que son 1.001? Revisa la cantidad" y deja guardar.
- **Paso 6:** primero se resta lo que hay en bodega y **después** se redondea hacia arriba a la unidad de compra, para comprar siempre unidades enteras (bolsas, kilos).

## 6. Cómo trabajar con nosotros

- El grupo son 6 estudiantes de Ing. Civil Industrial, pero **programan 3**; algunos saben HTML/CSS/JS. Claude **apoya, no reemplaza**: explica qué cambió y por qué, en palabras simples.
- Código **simple y legible**, funciones cortas, nombres claros. **Comentarios y textos de la interfaz en español (Chile).**
- Respetar las decisiones de este archivo. **Si una propuesta cambia algo ya decidido, avisarlo explícitamente** antes de hacerlo.
- No agregar librerías ni servicios pagados sin preguntar.
- No subir claves ni archivos de configuración privados; usar datos simulados para pruebas y la feria.
  - *Decisión de los tres (27-12-2026), **única excepción**:* `js/firebase-config.js` sí se sube, porque sus datos los recibe cualquiera que abre la app y lo que protege la información son las reglas (`firestore.rules`). Condiciones: reglas publicadas en Firebase y solo la dirección de GitHub Pages y `localhost` como dominios autorizados. **Nunca** subir la clave de una cuenta de servicio.

## 7. Git y GitHub

El equipo es nuevo en GitHub y **3 personas programan en paralelo** (Simon, Vicente y Matias), cada una en su propia funcionalidad. Claude debe:

- **Explicar cada paso de git** (qué hace el comando y por qué) antes de ejecutarlo.
- Trabajar en **una rama por funcionalidad** (p. ej. `caja-venta-rapida`, `cierre-evento`), nunca directo en `main`.
- Antes de empezar: `git pull` en `main` y crear la rama desde ahí.
- Commits pequeños con mensajes en español que digan qué se hizo.
- Terminar con un **Pull Request** hacia `main` para que uno de los otros dos programadores lo revise; no hacer merge sin revisión.
- Si hay conflictos, explicarlos y resolverlos junto al usuario, sin borrar trabajo de otros.
- Avisar si un cambio toca archivos que probablemente esté editando otra rama.
