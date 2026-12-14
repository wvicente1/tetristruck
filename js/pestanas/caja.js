// Pestaña Caja (modo operación).
// Responsable: Persona 3 (Matias).
//
// Venta rápida: el cajero toca productos, ve el total y cobra con un solo toque
// en el medio de pago. Al cobrar se descuentan los insumos según la receta.
//
// Firebase todavía no está conectado: todo usa los datos de prueba de abajo y las
// ventas se guardan solo en memoria (se pierden al recargar la página).

// ---------- Datos de prueba (después vendrán de Firestore) ----------

// Insumos cargados al camión para el evento (stock inicial).
const stock = {
  panCompleto: { nombre: 'Pan de completo', unidad: 'unid.', cantidad: 30 },
  vienesa: { nombre: 'Vienesa', unidad: 'unid.', cantidad: 30 },
  panFrica: { nombre: 'Pan frica', unidad: 'unid.', cantidad: 40 },
  jamon: { nombre: 'Jamón laminado', unidad: 'lámina', cantidad: 30 },
  porotosVerdes: { nombre: 'Porotos verdes', unidad: 'g', cantidad: 800 },
  ajiVerde: { nombre: 'Ají verde', unidad: 'g', cantidad: 200 },
  carne: { nombre: 'Carne churrasco', unidad: 'g', cantidad: 1800 },
  palta: { nombre: 'Palta', unidad: 'g', cantidad: 1500 },
  tomate: { nombre: 'Tomate', unidad: 'g', cantidad: 1200 },
  mayonesa: { nombre: 'Mayonesa', unidad: 'g', cantidad: 800 },
  papas: { nombre: 'Papas', unidad: 'g', cantidad: 4000 },
  panHamburguesa: { nombre: 'Pan de hamburguesa', unidad: 'unid.', cantidad: 20 },
  hamburguesa: { nombre: 'Hamburguesa (carne)', unidad: 'unid.', cantidad: 20 },
  queso: { nombre: 'Queso laminado', unidad: 'lámina', cantidad: 50 },
  lechuga: { nombre: 'Lechuga', unidad: 'g', cantidad: 600 },
  frambuesa: { nombre: 'Frambuesa', unidad: 'g', cantidad: 1500 },
  frutilla: { nombre: 'Frutilla', unidad: 'g', cantidad: 2000 },
  naranja: { nombre: 'Naranja', unidad: 'g', cantidad: 3000 },
  mango: { nombre: 'Mango', unidad: 'g', cantidad: 1500 },
  pina: { nombre: 'Piña', unidad: 'g', cantidad: 1500 },
  azucar: { nombre: 'Azúcar', unidad: 'g', cantidad: 1000 },
  vaso: { nombre: 'Vaso de jugo', unidad: 'unid.', cantidad: 50 },
  bolsaTe: { nombre: 'Bolsita de té', unidad: 'unid.', cantidad: 30 },
  cafe: { nombre: 'Café instantáneo', unidad: 'g', cantidad: 100 },
  vasoCaliente: { nombre: 'Vaso para bebida caliente', unidad: 'unid.', cantidad: 40 },
};

// Bebidas envasadas (lata o botella): cada una es un producto con su propio stock.
// Kem tiene pocas unidades a propósito, para ver cómo se agota.
const BEBIDAS_ENVASADAS = [
  { id: 'coca', nombre: 'Coca-Cola', unidades: 24, precioBase: 1200, precio: 1500 },
  { id: 'coca-zero', nombre: 'Coca-Cola Zero', unidades: 12, precioBase: 1200, precio: 1500 },
  { id: 'sprite', nombre: 'Sprite', unidades: 12, precioBase: 1200, precio: 1500 },
  { id: 'sprite-zero', nombre: 'Sprite Zero', unidades: 6, precioBase: 1200, precio: 1500 },
  { id: 'fanta', nombre: 'Fanta', unidades: 12, precioBase: 1200, precio: 1500 },
  { id: 'kem', nombre: 'Kem', unidades: 3, precioBase: 1200, precio: 1500 },
  { id: 'pap', nombre: 'Pap', unidades: 6, precioBase: 1200, precio: 1500 },
  { id: 'agua-sin-gas', nombre: 'Agua Benedictino sin gas', unidades: 12, precioBase: 1000, precio: 1200 },
  { id: 'agua-con-gas', nombre: 'Agua Benedictino con gas', unidades: 12, precioBase: 1000, precio: 1200 },
  { id: 'red-bull', nombre: 'Red Bull', unidades: 8, precioBase: 2200, precio: 2500 },
  { id: 'monster', nombre: 'Monster', unidades: 8, precioBase: 2500, precio: 2800 },
];
for (const bebida of BEBIDAS_ENVASADAS) {
  stock[`envase-${bebida.id}`] = { nombre: bebida.nombre, unidad: 'unid.', cantidad: bebida.unidades };
}

// Jugo natural: 200 g de fruta + 15 g de azúcar + 1 vaso. La naranja lleva más fruta y sin azúcar.
function recetaJugo(fruta, gramos = 200, azucar = 15) {
  const insumos = [{ insumoId: fruta, cantidad: gramos }, { insumoId: 'vaso', cantidad: 1 }];
  if (azucar > 0) insumos.push({ insumoId: 'azucar', cantidad: azucar });
  return insumos;
}

// Recetas: cuánto de cada insumo lleva una unidad del producto.
// "categoria" agrupa los botones en Caja (Comida, Papas, Bebidas, Jugos naturales).
const productos = [
  {
    id: 'completo-italiano', categoria: 'Comida', nombre: 'Completo italiano', precioBase: 2500,
    insumos: [
      { insumoId: 'panCompleto', cantidad: 1 }, { insumoId: 'vienesa', cantidad: 1 },
      { insumoId: 'palta', cantidad: 40 }, { insumoId: 'tomate', cantidad: 30 },
      { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  {
    id: 'churrasco-italiano', categoria: 'Comida', nombre: 'Churrasco italiano', precioBase: 5500,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'carne', cantidad: 120 },
      { insumoId: 'palta', cantidad: 50 }, { insumoId: 'tomate', cantidad: 40 },
      { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  {
    id: 'hamburguesa', categoria: 'Comida', nombre: 'Hamburguesa', precioBase: 4500,
    insumos: [
      { insumoId: 'panHamburguesa', cantidad: 1 }, { insumoId: 'hamburguesa', cantidad: 1 },
      { insumoId: 'queso', cantidad: 1 }, { insumoId: 'tomate', cantidad: 30 },
      { insumoId: 'lechuga', cantidad: 20 }, { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  {
    id: 'barros-jarpa', categoria: 'Comida', nombre: 'Barros Jarpa', precioBase: 4000,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'jamon', cantidad: 2 },
      { insumoId: 'queso', cantidad: 2 },
    ],
  },
  {
    id: 'barros-luco', categoria: 'Comida', nombre: 'Barros Luco', precioBase: 5000,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'carne', cantidad: 120 },
      { insumoId: 'queso', cantidad: 2 },
    ],
  },
  {
    id: 'chacarero', categoria: 'Comida', nombre: 'Chacarero', precioBase: 5500,
    insumos: [
      { insumoId: 'panFrica', cantidad: 1 }, { insumoId: 'carne', cantidad: 120 },
      { insumoId: 'porotosVerdes', cantidad: 50 }, { insumoId: 'tomate', cantidad: 40 },
      { insumoId: 'ajiVerde', cantidad: 10 }, { insumoId: 'mayonesa', cantidad: 15 },
    ],
  },
  { id: 'papas-chicas', categoria: 'Papas', nombre: 'Papas fritas chicas', precioBase: 1500, insumos: [{ insumoId: 'papas', cantidad: 150 }] },
  { id: 'papas-medianas', categoria: 'Papas', nombre: 'Papas fritas medianas', precioBase: 2000, insumos: [{ insumoId: 'papas', cantidad: 250 }] },
  { id: 'papas-grandes', categoria: 'Papas', nombre: 'Papas fritas grandes', precioBase: 2800, insumos: [{ insumoId: 'papas', cantidad: 400 }] },
  ...BEBIDAS_ENVASADAS.map((bebida) => ({
    id: `bebida-${bebida.id}`, categoria: 'Bebidas', nombre: bebida.nombre, precioBase: bebida.precioBase,
    insumos: [{ insumoId: `envase-${bebida.id}`, cantidad: 1 }],
  })),
  {
    id: 'te', categoria: 'Bebidas', nombre: 'Té', precioBase: 800,
    insumos: [{ insumoId: 'bolsaTe', cantidad: 1 }, { insumoId: 'vasoCaliente', cantidad: 1 }, { insumoId: 'azucar', cantidad: 10 }],
  },
  {
    id: 'cafe', categoria: 'Bebidas', nombre: 'Café', precioBase: 1200,
    insumos: [{ insumoId: 'cafe', cantidad: 3 }, { insumoId: 'vasoCaliente', cantidad: 1 }, { insumoId: 'azucar', cantidad: 10 }],
  },
  { id: 'jugo-frambuesa', categoria: 'Jugos naturales',nombre: 'Jugo de frambuesa', precioBase: 2500, insumos: recetaJugo('frambuesa') },
  { id: 'jugo-frutilla', categoria: 'Jugos naturales',nombre: 'Jugo de frutilla', precioBase: 2500, insumos: recetaJugo('frutilla') },
  { id: 'jugo-naranja', categoria: 'Jugos naturales',nombre: 'Jugo de naranja', precioBase: 2500, insumos: recetaJugo('naranja', 300, 0) },
  { id: 'jugo-mango', categoria: 'Jugos naturales',nombre: 'Jugo de mango', precioBase: 2500, insumos: recetaJugo('mango') },
  { id: 'jugo-pina', categoria: 'Jugos naturales',nombre: 'Jugo de piña', precioBase: 2500, insumos: recetaJugo('pina') },
];

// Evento en curso. Caja cobra el precio del evento, no el precio base.
const evento = {
  id: 'evento-prueba',
  tipo: 'Feria',
  productos: [
    { productoId: 'completo-italiano', precio: 2800 },
    { productoId: 'churrasco-italiano', precio: 5900 },
    { productoId: 'hamburguesa', precio: 4900 },
    { productoId: 'barros-jarpa', precio: 4400 },
    { productoId: 'barros-luco', precio: 5400 },
    { productoId: 'chacarero', precio: 5900 },
    { productoId: 'papas-chicas', precio: 1500 },
    { productoId: 'papas-medianas', precio: 2000 },
    { productoId: 'papas-grandes', precio: 3000 },
    ...BEBIDAS_ENVASADAS.map((bebida) => ({ productoId: `bebida-${bebida.id}`, precio: bebida.precio })),
    { productoId: 'te', precio: 1000 },
    { productoId: 'cafe', precio: 1500 },
    { productoId: 'jugo-frambuesa', precio: 2800 },
    { productoId: 'jugo-frutilla', precio: 2800 },
    { productoId: 'jugo-naranja', precio: 2800 },
    { productoId: 'jugo-mango', precio: 2800 },
    { productoId: 'jugo-pina', precio: 2800 },
  ],
};

// ---------- Versión de prueba de la función de Simon ----------
// Cuando exista en js/logica/stock.js se borra esta y se importa la de Simon.
// Recibe el producto completo (con su receta) y cuántas unidades se vendieron.
function descontarPorReceta(producto, cantidad) {
  for (const insumo of producto.insumos) {
    const enStock = stock[insumo.insumoId];
    enStock.cantidad = Math.max(0, enStock.cantidad - insumo.cantidad * cantidad);
  }
}

// ---------- Estado de la caja ----------

const MEDIOS_PAGO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

const ventas = [];                 // ventas registradas en este evento
let pedido = {};                   // pedido actual: { productoId: cantidad }
const usosMedioPago = { efectivo: 0, tarjeta: 0, transferencia: 0 };
let mensaje = '';                  // aviso de "venta registrada"
let raiz = null;                   // elemento donde se dibuja la pestaña

// ---------- Cálculos ----------

// 9990 → "$9.990"
function formatoPesos(monto) {
  return '$' + Math.round(monto).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function buscarProducto(productoId) {
  return productos.find((p) => p.id === productoId);
}

function precioEvento(productoId) {
  return evento.productos.find((p) => p.productoId === productoId).precio;
}

function totalPedido() {
  let total = 0;
  for (const [productoId, cantidad] of Object.entries(pedido)) {
    total += precioEvento(productoId) * cantidad;
  }
  return total;
}

// Cuánto de cada insumo ocupa el pedido actual, para no vender más de lo que hay.
function consumoDelPedido() {
  const consumo = {};
  for (const [productoId, cantidad] of Object.entries(pedido)) {
    for (const insumo of buscarProducto(productoId).insumos) {
      consumo[insumo.insumoId] = (consumo[insumo.insumoId] ?? 0) + insumo.cantidad * cantidad;
    }
  }
  return consumo;
}

// ¿Alcanza el stock para agregar una unidad más de este producto al pedido?
function alcanzaParaUnaMas(producto) {
  const consumo = consumoDelPedido();
  return producto.insumos.every((insumo) => {
    const queda = stock[insumo.insumoId].cantidad - (consumo[insumo.insumoId] ?? 0);
    return queda >= insumo.cantidad;
  });
}

// El medio más usado queda destacado (si hay empate, gana el primero: efectivo).
function medioMasUsado() {
  let elegido = 'efectivo';
  for (const medio of Object.keys(MEDIOS_PAGO)) {
    if (usosMedioPago[medio] > usosMedioPago[elegido]) elegido = medio;
  }
  return elegido;
}

// ---------- Acciones de los botones ----------

function agregar(productoId) {
  if (!alcanzaParaUnaMas(buscarProducto(productoId))) return;
  pedido[productoId] = (pedido[productoId] ?? 0) + 1;
}

function quitar(productoId) {
  pedido[productoId] -= 1;
  if (pedido[productoId] <= 0) delete pedido[productoId];
}

function cobrar(medioPago) {
  const items = Object.entries(pedido).map(([productoId, cantidad]) => (
    { productoId, cantidad, precio: precioEvento(productoId) }
  ));
  if (items.length === 0) return;

  for (const item of items) {
    descontarPorReceta(buscarProducto(item.productoId), item.cantidad);
  }

  const venta = {
    eventoId: evento.id,
    hora: new Date().toISOString(),
    items,
    total: totalPedido(),
    medioPago,
  };
  ventas.push(venta);
  usosMedioPago[medioPago] += 1;
  pedido = {};
  mensaje = `Venta registrada: ${formatoPesos(venta.total)} en ${MEDIOS_PAGO[medioPago].toLowerCase()}.`;
  console.log('Venta guardada (en memoria):', venta);
}

function alHacerClic(clic) {
  const boton = clic.target.closest('button[data-accion]');
  if (!boton) return;

  const { accion, id } = boton.dataset;
  if (accion === 'ver-pedido') {
    document.getElementById('caja-pedido').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  mensaje = '';
  if (accion === 'agregar') agregar(id);
  if (accion === 'quitar') quitar(id);
  if (accion === 'vaciar') pedido = {};
  if (accion === 'cobrar') cobrar(id);
  dibujar();
}

// ---------- Pantalla ----------

// Una sección por categoría, en este orden, con su emoji. Los colores están en ESTILOS.
const CATEGORIAS = [
  { nombre: 'Comida', emoji: '🍽️' },
  { nombre: 'Papas', emoji: '🍟' },
  { nombre: 'Bebidas', emoji: '🥤' },
  { nombre: 'Jugos naturales', emoji: '🧃' },
];

// Emoji de cada producto. Si un producto no está aquí, usa el de su categoría.
const EMOJI_PRODUCTO = {
  'completo-italiano': '🌭', 'churrasco-italiano': '🥩', hamburguesa: '🍔',
  'barros-jarpa': '🥪', 'barros-luco': '🧀', chacarero: '🌶️',
  'bebida-agua-sin-gas': '💧', 'bebida-agua-con-gas': '🫧',
  'bebida-red-bull': '⚡', 'bebida-monster': '⚡', te: '🍵', cafe: '☕',
  'jugo-frambuesa': '🍒', 'jugo-frutilla': '🍓', 'jugo-naranja': '🍊', 'jugo-mango': '🥭', 'jugo-pina': '🍍',
};

function emojiDe(producto) {
  const categoria = CATEGORIAS.find((c) => c.nombre === producto.categoria);
  return EMOJI_PRODUCTO[producto.id] ?? categoria?.emoji ?? '🍽️';
}

function dibujarBotonProducto({ productoId, precio }) {
  const producto = buscarProducto(productoId);
  const hay = alcanzaParaUnaMas(producto);
  const enPedido = pedido[productoId] ?? 0;
  return `
    <button class="caja-producto" data-accion="agregar" data-id="${productoId}" ${hay ? '' : 'disabled'}>
      <span class="caja-emoji" aria-hidden="true">${emojiDe(producto)}</span>
      <span class="caja-nombre">${producto.nombre}</span>
      <strong class="caja-precio">${hay ? formatoPesos(precio) : 'Agotado'}</strong>
      ${enPedido ? `<span class="caja-contador">${enPedido}</span>` : ''}
    </button>`;
}

// Las categorías sin productos en el evento no se muestran.
function dibujarCategoria(categoria) {
  const delEvento = evento.productos.filter((p) => buscarProducto(p.productoId).categoria === categoria.nombre);
  if (delEvento.length === 0) return '';
  return `
    <section class="tarjeta caja-seccion" data-categoria="${categoria.nombre}">
      <h2 class="caja-categoria"><span aria-hidden="true">${categoria.emoji}</span> ${categoria.nombre}</h2>
      <div class="caja-productos">${delEvento.map(dibujarBotonProducto).join('')}</div>
    </section>`;
}

// Barra fija abajo con el total, para no tener que bajar hasta el pedido.
function dibujarBarraTotal() {
  const unidades = Object.values(pedido).reduce((suma, cantidad) => suma + cantidad, 0);
  if (unidades === 0) return '';
  return `
    <div class="caja-barra">
      <span class="caja-barra-texto">
        <small>${unidades} ${unidades === 1 ? 'producto' : 'productos'}</small>
        <strong>${formatoPesos(totalPedido())}</strong>
      </span>
      <button class="boton" data-accion="ver-pedido">Cobrar</button>
    </div>`;
}

function dibujarLineaPedido([productoId, cantidad]) {
  const producto = buscarProducto(productoId);
  return `
    <li class="caja-linea">
      <span>${producto.nombre}</span>
      <button class="boton boton-secundario caja-mini" data-accion="quitar" data-id="${productoId}" aria-label="Quitar uno">−</button>
      <span>${cantidad}</span>
      <button class="boton boton-secundario caja-mini" data-accion="agregar" data-id="${productoId}" aria-label="Agregar uno"
        ${alcanzaParaUnaMas(producto) ? '' : 'disabled'}>+</button>
      <span class="caja-subtotal">${formatoPesos(precioEvento(productoId) * cantidad)}</span>
    </li>`;
}

function dibujarBotonPago(medio, hayPedido) {
  const clase = medio === medioMasUsado() ? 'boton' : 'boton boton-secundario';
  return `<button class="${clase}" data-accion="cobrar" data-id="${medio}" ${hayPedido ? '' : 'disabled'}>
    ${MEDIOS_PAGO[medio]}</button>`;
}

function dibujarStock() {
  const filas = Object.values(stock)
    .map((insumo) => `<li>${insumo.nombre}: ${insumo.cantidad} ${insumo.unidad}</li>`)
    .join('');
  return `
    <details class="tarjeta">
      <summary>Stock en el camión (datos de prueba) · ${ventas.length} ventas</summary>
      <ul>${filas}</ul>
    </details>`;
}

function dibujar() {
  const lineas = Object.entries(pedido);
  const hayPedido = lineas.length > 0;

  raiz.innerHTML = `
    ${mensaje ? `<p class="caja-mensaje" role="status">${mensaje}</p>` : ''}
    ${CATEGORIAS.map(dibujarCategoria).join('')}
    ${dibujarBarraTotal()}
    <section class="tarjeta caja-pedido" id="caja-pedido">
      <h2>🧾 Pedido actual</h2>
      ${hayPedido
        ? `<ul class="caja-lista">${lineas.map(dibujarLineaPedido).join('')}</ul>`
        : '<p class="texto-suave">Toca un producto para agregarlo.</p>'}
      <p class="caja-total">Total: <strong>${formatoPesos(totalPedido())}</strong></p>
      <div class="caja-pagos">
        ${Object.keys(MEDIOS_PAGO).map((medio) => dibujarBotonPago(medio, hayPedido)).join('')}
      </div>
      ${hayPedido ? '<button class="caja-vaciar" data-accion="vaciar">Vaciar pedido</button>' : ''}
    </section>
    ${dibujarStock()}`;
}

export function mostrar(contenedor) {
  // Se dibuja dentro de un div propio: así el "clic" no queda pegado al <main>
  // cuando se cambia de pestaña.
  contenedor.innerHTML = `<style>${ESTILOS}</style>`;
  raiz = document.createElement('div');
  raiz.addEventListener('click', alHacerClic);
  contenedor.appendChild(raiz);
  dibujar();
}

// Estilos solo de Caja (para no tocar css/estilos.css, que es compartido).
const ESTILOS = `
  /* Colores de cada categoría: fondo suave, borde y texto del título */
  .caja-seccion[data-categoria="Comida"] { --cat-fondo: #fff1e6; --cat-borde: #f6c39b; --cat-texto: #9a3f0b; }
  .caja-seccion[data-categoria="Papas"] { --cat-fondo: #fff8d6; --cat-borde: #ecd06a; --cat-texto: #7a5a00; }
  .caja-seccion[data-categoria="Bebidas"] { --cat-fondo: #e7f2ff; --cat-borde: #a9cbf2; --cat-texto: #1d4f8a; }
  .caja-seccion[data-categoria="Jugos naturales"] { --cat-fondo: #ffecf1; --cat-borde: #f2b0c2; --cat-texto: #9b2348; }

  .caja-seccion { border-top: 4px solid var(--cat-borde); }
  .tarjeta .caja-categoria { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; color: var(--cat-texto); }
  .caja-productos { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
  .caja-producto {
    position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    min-height: 108px; padding: 8px 10px; border: 1px solid var(--cat-borde); border-radius: var(--radio);
    background: var(--cat-fondo); color: var(--color-texto); font: inherit; text-align: left; cursor: pointer;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.06); transition: transform 0.08s;
  }
  .caja-producto:active { transform: scale(0.96); border-color: var(--color-principal); }
  .caja-nombre, .caja-precio { font-size: 0.9rem; }
  .caja-emoji { font-size: 1.75rem; line-height: 1.1; margin-bottom: 2px; }
  .caja-nombre { font-weight: 600; line-height: 1.25; }
  .caja-precio { margin-top: auto; color: var(--color-principal-oscuro); }
  .caja-producto:disabled { filter: grayscale(1); opacity: 0.55; cursor: not-allowed; }
  .caja-producto:disabled .caja-precio { color: var(--color-texto-suave); }
  .caja-pagos .boton:disabled, .caja-mini:disabled { opacity: 0.5; cursor: not-allowed; }
  .caja-contador {
    position: absolute; top: 8px; right: 8px; min-width: 28px; height: 28px; padding: 0 6px;
    display: grid; place-items: center; border-radius: 999px;
    background: var(--color-principal); color: #fff; font-weight: 700; box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
  }

  /* Barra fija abajo con el total */
  .caja-barra {
    position: sticky; bottom: 0; z-index: 1;
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    margin-bottom: var(--espacio); padding: 10px 10px 10px var(--espacio); border-radius: var(--radio);
    background: var(--color-texto); color: #fff; box-shadow: 0 4px 16px rgb(0 0 0 / 0.2);
  }
  .caja-barra-texto { display: grid; line-height: 1.2; }
  .caja-barra-texto small { opacity: 0.8; }
  .caja-barra strong { font-size: 1.2rem; }

  .caja-pedido { border-top: 4px solid var(--color-principal); }
  .tarjeta .caja-lista { list-style: none; padding: 0; }
  .caja-linea {
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px;
    padding: 8px 0; border-bottom: 1px solid var(--color-borde);
  }
  .caja-linea span:first-child { flex: 1 1 100%; font-weight: 600; } /* nombre arriba, botones abajo */
  .caja-mini { min-width: 44px; min-height: 44px; padding: 0; }
  .caja-subtotal { margin-left: auto; }
  .caja-total {
    display: flex; justify-content: space-between; margin: 12px 0; padding: 10px 12px;
    border-radius: var(--radio); background: var(--color-principal-suave); font-size: 1.25rem;
  }
  .caja-pagos { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
  .caja-pagos .boton { padding: 0 8px; }
  .caja-vaciar {
    margin-top: 10px; padding: 8px 0; border: none; background: none;
    color: var(--color-texto-suave); font: inherit; text-decoration: underline; cursor: pointer;
  }
  .caja-mensaje {
    margin: 0 0 var(--espacio); padding: 12px var(--espacio); border-radius: var(--radio);
    background: #e8f5e9; color: #1b5e20; font-weight: 600;
  }
  details.tarjeta summary { cursor: pointer; font-weight: 600; }
  details.tarjeta ul { margin-top: 8px; }
`;
