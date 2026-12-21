// Catálogo de prueba: insumos y productos (con su receta) del food truck simulado.
// Responsable: Vicente (Persona 2). Lo usan la sugerencia de carga (newsvendor) y el Calendario.
//
// PROVISORIO: los insumos y productos de verdad los crea el dueño en Menú e Inventario (Simon).
// Mientras no existan, se usa este catálogo. Tiene los mismos id, recetas y costos que los
// datos de prueba de Caja (js/pestanas/evento-en-curso.js), para que las ventas calcen.
//
// Campos de cada insumo:
// - unidad: en qué se cuenta el stock ("g", "unid.", "lámina").
// - costo: pesos por unidad (por gramo si la unidad es "g").
// - compra: cómo se compra. { nombre: 'bolsa de 10', cantidad: 10 } = cada compra trae 10 unidades.
//   La sugerencia de carga redondea hacia arriba a esta cantidad.            (propuesto por Vicente)
// - factorRendimiento: cuánto más hay que llevar por pérdidas normales. 1 = nada, 1.10 = +10 %.
//                                                                            (propuesto por Vicente)
// - clave: perecible o caro; solo estos se cuentan al cierre.
// - destino: qué pasa si sobra: "bota" (se bota) o "proximo" (sirve para el próximo evento).
// - duraDias: (opcional) cuántos días dura si se guarda.

const GRAMOS_POR_KILO = { nombre: 'kg', cantidad: 1000 };

export const insumos = [
  { id: 'panCompleto', nombre: 'Pan de completo', unidad: 'unid.', costo: 150, compra: { nombre: 'bolsa de 10', cantidad: 10 }, clave: false, destino: 'proximo', duraDias: 2 },
  { id: 'vienesa', nombre: 'Vienesa', unidad: 'unid.', costo: 250, compra: { nombre: 'paquete de 20', cantidad: 20 }, clave: true, destino: 'proximo', duraDias: 5 },
  { id: 'panFrica', nombre: 'Pan frica', unidad: 'unid.', costo: 200, compra: { nombre: 'bolsa de 10', cantidad: 10 }, clave: false, destino: 'proximo', duraDias: 2 },
  { id: 'jamon', nombre: 'Jamón laminado', unidad: 'lámina', costo: 120, compra: { nombre: 'paquete de 20', cantidad: 20 }, clave: true, destino: 'proximo', duraDias: 4 },
  { id: 'porotosVerdes', nombre: 'Porotos verdes', unidad: 'g', costo: 4, compra: GRAMOS_POR_KILO, clave: true, destino: 'bota' },
  { id: 'ajiVerde', nombre: 'Ají verde', unidad: 'g', costo: 5, compra: { nombre: 'frasco de 250 g', cantidad: 250 }, clave: false, destino: 'proximo', duraDias: 5 },
  { id: 'masaEmpanada', nombre: 'Masa de empanada', unidad: 'unid.', costo: 150, compra: { nombre: 'paquete de 12', cantidad: 12 }, clave: true, destino: 'proximo', duraDias: 3 },
  { id: 'quesoRallado', nombre: 'Queso para empanada', unidad: 'g', costo: 9, compra: GRAMOS_POR_KILO, clave: true, destino: 'proximo', duraDias: 7 },
  { id: 'carneMechada', nombre: 'Carne mechada', unidad: 'g', costo: 12, compra: GRAMOS_POR_KILO, clave: true, destino: 'proximo', duraDias: 3 },
  { id: 'oregano', nombre: 'Orégano', unidad: 'g', costo: 20, compra: { nombre: 'bolsa de 50 g', cantidad: 50 }, clave: false, destino: 'proximo' },
  { id: 'carne', nombre: 'Carne churrasco', unidad: 'g', costo: 12, compra: GRAMOS_POR_KILO, clave: true, destino: 'proximo', duraDias: 2 },
  // La palta tiene factor 1,10: al pelarla y sacar el cuesco se pierde cerca de un 10 %.
  { id: 'palta', nombre: 'Palta', unidad: 'g', costo: 6, compra: GRAMOS_POR_KILO, factorRendimiento: 1.1, clave: true, destino: 'bota' },
  { id: 'tomate', nombre: 'Tomate', unidad: 'g', costo: 2, compra: GRAMOS_POR_KILO, clave: true, destino: 'bota' },
  { id: 'mayonesa', nombre: 'Mayonesa', unidad: 'g', costo: 4, compra: { nombre: 'frasco de 1 kg', cantidad: 1000 }, clave: false, destino: 'proximo', duraDias: 3 },
  { id: 'papas', nombre: 'Papas', unidad: 'g', costo: 1.2, compra: { nombre: 'bolsa de 2,5 kg', cantidad: 2500 }, clave: false, destino: 'proximo', duraDias: 10 },
  { id: 'panHamburguesa', nombre: 'Pan de hamburguesa', unidad: 'unid.', costo: 250, compra: { nombre: 'bolsa de 10', cantidad: 10 }, clave: false, destino: 'proximo', duraDias: 2 },
  { id: 'hamburguesa', nombre: 'Hamburguesa (carne)', unidad: 'unid.', costo: 600, compra: { nombre: 'caja de 20', cantidad: 20 }, clave: true, destino: 'proximo', duraDias: 30 },
  { id: 'queso', nombre: 'Queso laminado', unidad: 'lámina', costo: 150, compra: { nombre: 'paquete de 20', cantidad: 20 }, clave: true, destino: 'proximo', duraDias: 7 },
  { id: 'lechuga', nombre: 'Lechuga', unidad: 'g', costo: 3, compra: { nombre: 'lechuga de 300 g', cantidad: 300 }, clave: true, destino: 'bota' },
  { id: 'frambuesa', nombre: 'Frambuesa', unidad: 'g', costo: 8, compra: GRAMOS_POR_KILO, clave: true, destino: 'bota' },
  { id: 'frutilla', nombre: 'Frutilla', unidad: 'g', costo: 4, compra: GRAMOS_POR_KILO, clave: true, destino: 'bota' },
  { id: 'naranja', nombre: 'Naranja', unidad: 'g', costo: 1.5, compra: { nombre: 'malla de 3 kg', cantidad: 3000 }, clave: true, destino: 'proximo', duraDias: 7 },
  { id: 'mango', nombre: 'Mango', unidad: 'g', costo: 3, compra: GRAMOS_POR_KILO, clave: true, destino: 'proximo', duraDias: 3 },
  { id: 'pina', nombre: 'Piña', unidad: 'g', costo: 2.5, compra: { nombre: 'piña de 1,5 kg', cantidad: 1500 }, clave: true, destino: 'proximo', duraDias: 3 },
  { id: 'azucar', nombre: 'Azúcar', unidad: 'g', costo: 1.2, compra: GRAMOS_POR_KILO, clave: false, destino: 'proximo' },
  { id: 'vaso', nombre: 'Vaso de jugo', unidad: 'unid.', costo: 60, compra: { nombre: 'paquete de 50', cantidad: 50 }, clave: false, destino: 'proximo' },
  { id: 'bolsaTe', nombre: 'Bolsita de té', unidad: 'unid.', costo: 50, compra: { nombre: 'caja de 100', cantidad: 100 }, clave: false, destino: 'proximo' },
  { id: 'cafe', nombre: 'Café instantáneo', unidad: 'g', costo: 30, compra: { nombre: 'frasco de 170 g', cantidad: 170 }, clave: false, destino: 'proximo' },
  { id: 'vasoCaliente', nombre: 'Vaso para bebida caliente', unidad: 'unid.', costo: 80, compra: { nombre: 'paquete de 50', cantidad: 50 }, clave: false, destino: 'proximo' },
];

// Bebidas envasadas (lata o botella): cada una es su propio insumo y su propio producto.
// Se compran en packs de 6. El costo es la mitad del precio base, igual que en Caja.
const BEBIDAS_ENVASADAS = [
  { id: 'coca', nombre: 'Coca-Cola', precioBase: 1200 },
  { id: 'coca-zero', nombre: 'Coca-Cola Zero', precioBase: 1200 },
  { id: 'sprite', nombre: 'Sprite', precioBase: 1200 },
  { id: 'sprite-zero', nombre: 'Sprite Zero', precioBase: 1200 },
  { id: 'fanta', nombre: 'Fanta', precioBase: 1200 },
  { id: 'kem', nombre: 'Kem', precioBase: 1200 },
  { id: 'pap', nombre: 'Pap', precioBase: 1200 },
  { id: 'agua-sin-gas', nombre: 'Agua Benedictino sin gas', precioBase: 1000 },
  { id: 'agua-con-gas', nombre: 'Agua Benedictino con gas', precioBase: 1000 },
  { id: 'red-bull', nombre: 'Red Bull', precioBase: 2200 },
  { id: 'monster', nombre: 'Monster', precioBase: 2500 },
];
for (const bebida of BEBIDAS_ENVASADAS) {
  insumos.push({
    id: `envase-${bebida.id}`, nombre: bebida.nombre, unidad: 'unid.', costo: Math.round(bebida.precioBase / 2),
    compra: { nombre: 'pack de 6', cantidad: 6 }, clave: false, destino: 'proximo',
  });
}

// Si un insumo no dice su factor de rendimiento, es 1 (no se lleva nada extra).
for (const insumo of insumos) insumo.factorRendimiento ??= 1;

// Jugo natural: 200 g de fruta + 15 g de azúcar + 1 vaso. La naranja lleva más fruta y sin azúcar.
function recetaJugo(fruta, gramos = 200, azucar = 15) {
  const receta = [{ insumoId: fruta, cantidad: gramos }, { insumoId: 'vaso', cantidad: 1 }];
  if (azucar > 0) receta.push({ insumoId: 'azucar', cantidad: azucar });
  return receta;
}

// Productos: precio base y receta (cuánto de cada insumo lleva una unidad).
export const productos = [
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
  {
    id: 'empanada-queso', categoria: 'Empanadas', nombre: 'Empanada de queso', precioBase: 2000,
    insumos: [{ insumoId: 'masaEmpanada', cantidad: 1 }, { insumoId: 'quesoRallado', cantidad: 80 }],
  },
  {
    id: 'empanada-mechada-queso', categoria: 'Empanadas', nombre: 'Empanada mechada queso', precioBase: 2800,
    insumos: [
      { insumoId: 'masaEmpanada', cantidad: 1 }, { insumoId: 'carneMechada', cantidad: 70 },
      { insumoId: 'quesoRallado', cantidad: 40 },
    ],
  },
  {
    id: 'empanada-napolitana', categoria: 'Empanadas', nombre: 'Empanada napolitana', precioBase: 2500,
    insumos: [
      { insumoId: 'masaEmpanada', cantidad: 1 }, { insumoId: 'quesoRallado', cantidad: 50 },
      { insumoId: 'jamon', cantidad: 1 }, { insumoId: 'tomate', cantidad: 30 },
      { insumoId: 'oregano', cantidad: 1 },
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
  { id: 'jugo-frambuesa', categoria: 'Jugos naturales', nombre: 'Jugo de frambuesa', precioBase: 2500, insumos: recetaJugo('frambuesa') },
  { id: 'jugo-frutilla', categoria: 'Jugos naturales', nombre: 'Jugo de frutilla', precioBase: 2500, insumos: recetaJugo('frutilla') },
  { id: 'jugo-naranja', categoria: 'Jugos naturales', nombre: 'Jugo de naranja', precioBase: 2500, insumos: recetaJugo('naranja', 300, 0) },
  { id: 'jugo-mango', categoria: 'Jugos naturales', nombre: 'Jugo de mango', precioBase: 2500, insumos: recetaJugo('mango') },
  { id: 'jugo-pina', categoria: 'Jugos naturales', nombre: 'Jugo de piña', precioBase: 2500, insumos: recetaJugo('pina') },
];

// Cuánto se vende cada producto, según el dueño: "mucho", "normal" o "poco".     (decisión de Vicente,
// PR #5). La sugerencia de carga lo usa para repartir las ventas totales de un tipo de evento entre
// sus productos, cuando hay menos de 3 eventos parecidos. Los que no están aquí son "normal".
const POPULARIDAD = {
  'completo-italiano': 'mucho', hamburguesa: 'mucho', 'empanada-queso': 'mucho',
  'papas-medianas': 'mucho', 'bebida-coca': 'mucho',
  chacarero: 'poco', 'empanada-napolitana': 'poco', 'bebida-sprite': 'poco', 'bebida-monster': 'poco', te: 'poco',
};
for (const producto of productos) producto.popularidad = POPULARIDAD[producto.id] ?? 'normal';
