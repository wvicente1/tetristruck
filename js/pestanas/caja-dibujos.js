// Dibujos (SVG) de los productos de Caja. Responsable: Persona 3 (Matias).
// Son dibujos hechos en código: no pesan, funcionan sin internet y no tienen derechos de autor.
//
// BIBLIOTECA DE DIBUJOS: ¿para qué sirve?
// El dueño crea sus propios productos en Menú (por ejemplo "Churros con manjar"), y nadie va a
// programar un dibujo nuevo cada vez. Por eso Caja elige el dibujo sola, en este orden:
//   1. Un dibujo de la biblioteca según PALABRAS del nombre ("churro" → churros, "helado" → helado).
//   2. Un dibujo genérico de su categoría (Dulces → cupcake, Comida → plato, Bebidas → vaso).
// Así cualquier producto nuevo aparece con un dibujo, sin tocar el código.
// Se mira solo el NOMBRE, nunca el id: si el dueño cambia el nombre en Menú, cambia el dibujo.
// La biblioteca no se muestra entera en ninguna parte: cada producto del evento saca de aquí el suyo.
// El nombre también puede decir la cantidad o el tamaño, y el dibujo cambia:
//   - Donuts y churros: "1", "6" / "media docena", "12" / "docena" → 1 suelto o caja/cono con su número.
//   - Helado en barquillo: "1 bola" o "2 bolas".
//   - Pizza: "individual", "mediana", "familiar" o "extra familiar" (más grande y con más trozos).
//   - Papas fritas, granizado y pop-corn: "pequeño" o "chico", "mediano" y "grande".
//   - Algodón de azúcar: "pote" o con "luces"; si no dice, en varilla.
//   - Jugos, granizados y bebida coreana toman el color de la fruta que diga el nombre.
// Para agregar un dibujo a la biblioteca: crear la función y sumar sus palabras en PALABRAS_CLAVE.
// Idea pendiente con Simon: que en Menú el dueño pueda elegir el dibujo (campo "icono" del producto).

const PAN = '#e8ad62';
const PAN_SOMBRA = '#d08f43';

// Capas que puede llevar un sándwich: color y alto (en px de un dibujo de 64 × 64).
const CAPAS = {
  mayo: { color: '#fbf4dc', alto: 4 },
  palta: { color: '#7cb342', alto: 7 },
  tomate: { color: '#e53935', alto: 7 },
  porotos: { color: '#43a047', alto: 7 },
  lechuga: { color: '#9ccc65', alto: 4 },
  queso: { color: '#ffca28', alto: 6 },
  jamon: { color: '#f48fb1', alto: 6 },
  carne: { color: '#7b4a2e', alto: 10 },
  hamburguesa: { color: '#5d4037', alto: 10 },
};

function svg(contenido) {
  return `<svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true">${contenido}</svg>`;
}

// Sándwich visto de lado: pan arriba, capas (de arriba hacia abajo) y pan abajo.
function sandwich(capas, { sesamo = false } = {}) {
  const altoCapas = capas.reduce((suma, capa) => suma + CAPAS[capa].alto, 0);
  let y = (64 - (18 + altoCapas + 9)) / 2 + 18;  // dónde empiezan las capas, para que quede centrado
  let dibujo = `<path d="M7 ${y + 1} Q7 ${y - 18} 32 ${y - 18} Q57 ${y - 18} 57 ${y + 1} Z" fill="${PAN}"/>`;
  dibujo += `<path d="M16 ${y - 9} Q22 ${y - 15} 30 ${y - 15}" stroke="#f6d39c" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  if (sesamo) {
    dibujo += [[22, -10], [30, -13], [38, -11], [44, -7], [26, -6]]
      .map(([x, dy]) => `<ellipse cx="${x}" cy="${y + dy}" rx="1.6" ry="1" fill="#fff6e0"/>`).join('');
  }
  for (const nombre of capas) {
    const capa = CAPAS[nombre];
    dibujo += `<rect x="5" y="${y}" width="54" height="${capa.alto}" rx="${capa.alto / 2}" fill="${capa.color}"/>`;
    if (nombre === 'porotos') {  // rayitas para que se vean como porotos verdes
      dibujo += [10, 18, 26, 34, 42, 50].map((x) => `<line x1="${x}" y1="${y + 1}" x2="${x + 5}" y2="${y + 4}" stroke="#2e7d32" stroke-width="1.2"/>`).join('');
    }
    if (nombre === 'queso') {    // queso derretido que cae por los lados
      dibujo += `<path d="M9 ${y + 3} q2 5 4 0 M47 ${y + 3} q2 6 4 0" fill="${capa.color}" stroke="${capa.color}" stroke-width="2"/>`;
    }
    y += capa.alto;
  }
  dibujo += `<rect x="8" y="${y}" width="48" height="9" rx="4.5" fill="${PAN_SOMBRA}"/>`;
  return svg(dibujo);
}

// Completo italiano: pan de hot dog abierto, vienesa que asoma por los lados,
// tomate picado, palta y mayonesa encima.
function completo() {
  const tomate = [9, 16, 23, 30, 37, 44, 51]
    .map((x) => `<rect x="${x}" y="27" width="5.5" height="5" rx="1.2" fill="#e53935"/>`).join('');
  const palta = [10, 16, 22, 28, 34, 40, 46, 52]
    .map((x) => `<circle cx="${x + 1}" cy="25" r="4" fill="#7cb342"/>`).join('');
  return svg(`
    <rect x="6" y="22" width="52" height="22" rx="11" fill="${PAN}"/>
    <rect x="1" y="31" width="62" height="9" rx="4.5" fill="#c0573a"/>
    ${tomate}
    ${palta}
    <polyline points="9,23 14,19 19,23 24,19 29,23 34,19 39,23 44,19 49,23 54,19" fill="none" stroke="#fbf4dc" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M5 37 h54 v3 a10 10 0 0 1 -10 10 h-34 a10 10 0 0 1 -10 -10 Z" fill="${PAN_SOMBRA}"/>`);
}

// Empanada de medialuna con su repulgue (borde trenzado). El relleno se asoma por una mordida.
function empanada(relleno) {
  // Puntos sobre la curva del borde (la misma curva del dibujo: de 6,46 a 58,46 pasando arriba).
  const repulgue = [12, 18, 24, 30, 36, 42, 48].map((x) => {
    const t = (x + 2 - 6) / 52;
    const y = 46 * (1 - 2 * t + 2 * t * t);
    return `<circle cx="${x + 2}" cy="${y + 1}" r="3.2" fill="#c98a3a"/>`;
  }).join('');
  return svg(`
    <path d="M6 46 Q32 0 58 46 Z" fill="#e8b062"/>
    ${repulgue}
    <path d="M14 44 Q32 16 50 44" stroke="#f5d29a" stroke-width="2" fill="none" opacity="0.7"/>
    <circle cx="54" cy="44" r="7" fill="${relleno}"/>
    <path d="M47 44 a7 7 0 0 1 14 0" fill="none" stroke="#c98a3a" stroke-width="2"/>
    <ellipse cx="32" cy="50" rx="26" ry="3" fill="#000" opacity="0.08"/>`);
}

// Papas en su cono: más grande y con más papas según el tamaño.
function papas(cantidad, escala) {
  let palitos = '';
  for (let i = 0; i < cantidad; i += 1) {
    const x = 20 + (i * 22) / (cantidad - 1);
    const alto = 18 + ((i * 7) % 9);
    const giro = ((i % 3) - 1) * 6;
    palitos += `<rect x="${x}" y="${36 - alto}" width="4" height="${alto + 4}" rx="1" fill="#ffd54f" stroke="#f0b429" stroke-width="0.8" transform="rotate(${giro} ${x + 2} 36)"/>`;
  }
  return svg(`
    <g transform="translate(32 60) scale(${escala}) translate(-32 -60)">
      ${palitos}
      <path d="M16 34 L48 34 L43 60 L21 60 Z" fill="#d32f2f"/>
      <path d="M24 44 L40 44" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
    </g>`);
}

// Lata de bebida: color del cuerpo y de la franja.
function lata(cuerpo, franja, { delgada = false } = {}) {
  const x = delgada ? 23 : 19;
  const ancho = delgada ? 18 : 26;
  return svg(`
    <rect x="${x}" y="9" width="${ancho}" height="48" rx="4" fill="${cuerpo}"/>
    <rect x="${x + 1}" y="6" width="${ancho - 2}" height="5" rx="2" fill="#b0bec5"/>
    <rect x="${x}" y="26" width="${ancho}" height="10" fill="${franja}"/>
    <rect x="${x + 3}" y="12" width="3" height="40" rx="1.5" fill="#fff" opacity="0.25"/>`);
}

function botellaAgua(tapa, conGas) {
  const burbujas = conGas
    ? [[28, 46], [35, 40], [31, 33], [37, 50]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#fff"/>`).join('')
    : '';
  return svg(`
    <rect x="27" y="5" width="10" height="7" rx="2" fill="${tapa}"/>
    <path d="M26 12 h12 l4 8 v34 a4 4 0 0 1 -4 4 h-12 a4 4 0 0 1 -4 -4 v-34 Z" fill="#b3e5fc"/>
    <rect x="22" y="30" width="20" height="10" fill="${tapa}" opacity="0.8"/>
    ${burbujas}`);
}

function taza(liquido, { bolsita = false } = {}) {
  return svg(`
    <path d="M24 10 q-4 5 0 10 M32 8 q-4 6 0 12" stroke="#b0bec5" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M14 26 h32 v16 a12 12 0 0 1 -12 12 h-8 a12 12 0 0 1 -12 -12 Z" fill="#fafafa" stroke="#cfd8dc" stroke-width="1.5"/>
    <path d="M46 30 a6 6 0 0 1 0 12" stroke="#cfd8dc" stroke-width="3" fill="none"/>
    <ellipse cx="30" cy="27" rx="15" ry="2.5" fill="${liquido}"/>
    ${bolsita ? '<line x1="40" y1="27" x2="46" y2="16" stroke="#8d6e63" stroke-width="1"/><rect x="44" y="12" width="6" height="6" fill="#ffcc80"/>' : ''}
    <ellipse cx="30" cy="58" rx="18" ry="2.5" fill="#cfd8dc"/>`);
}

// Vaso de jugo con el color de la fruta y una rodaja en el borde.
function jugo(color) {
  return svg(`
    <line x1="38" y1="4" x2="33" y2="40" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    <line x1="38" y1="4" x2="33" y2="40" stroke="#ef5350" stroke-width="1.5" stroke-dasharray="3 3"/>
    <path d="M17 12 L47 12 L43 58 L21 58 Z" fill="#eceff1" stroke="#cfd8dc" stroke-width="1.5"/>
    <path d="M18.5 20 L45.5 20 L42.6 56.5 L21.4 56.5 Z" fill="${color}"/>
    <circle cx="47" cy="13" r="7" fill="${color}" stroke="#fff" stroke-width="1.5"/>`);
}

// Insignia naranja con un número (6, 12) o texto corto (XL) en la esquina del dibujo.
function insignia(texto) {
  return `
    <circle cx="53" cy="11" r="10" fill="#e8590c" stroke="#fff" stroke-width="2"/>
    <text x="53" y="15" text-anchor="middle" font-size="${texto.length > 1 ? 10 : 12}" font-weight="800"
      fill="#fff" font-family="system-ui, sans-serif">${texto}</text>`;
}

// ---------- Cantidades y tamaños escritos en el nombre ----------

// "Donuts media docena" → 6, "Churros x12" → 12, "Churro (1)" → 1. null si no dice.
function cantidadEnNombre(texto) {
  if (tienePalabra(texto, 'media docena')) return 6;
  if (tienePalabra(texto, 'docena')) return 12;
  const numero = texto.match(/(^|[^0-9])(1|6|12)([^0-9]|$)/);
  if (numero) return Number(numero[2]);
  if (tienePalabra(texto, 'doce')) return 12;
  if (tienePalabra(texto, 'seis')) return 6;
  if (['uno', 'una', 'unidad'].some((palabra) => tienePalabra(texto, palabra))) return 1;
  return null;
}

// "Helado 2 bolas", "barquillo doble" → 2; "1 bola", "simple" → 1. null si no dice.
function bolasEnNombre(texto) {
  if (/(^|[^0-9a-z])(2|dos) (bolas|pelotas|sabores)/.test(texto) || tienePalabra(texto, 'doble')) return 2;
  if (/(^|[^0-9a-z])(1|una) (bola|pelota|sabor)/.test(texto) || tienePalabra(texto, 'simple')) return 1;
  return null;
}

// Tamaño de pizza: 1 individual, 2 mediana, 3 familiar, 4 extra familiar. null si no dice.
function tamanoPizza(texto) {
  if (['extra familiar', 'extrafamiliar', 'xl', 'extra grande'].some((palabra) => tienePalabra(texto, palabra))) return 4;
  if (tienePalabra(texto, 'familiar')) return 3;
  if (tienePalabra(texto, 'mediana')) return 2;
  if (['individual', 'personal', 'chica'].some((palabra) => tienePalabra(texto, palabra))) return 1;
  return null;
}

// Tamaño de papas, granizado o pop-corn: 1 pequeño, 2 mediano, 3 grande. null si no dice.
function tamanoEnNombre(texto) {
  if (/(^|[^a-z])(grandes?|xl)([^a-z]|$)/.test(texto)) return 3;
  if (/(^|[^a-z])median[oa]s?([^a-z]|$)/.test(texto)) return 2;
  if (/(^|[^a-z])(pequen[oa]s?|chic[oa]s?|mini)([^a-z]|$)/.test(texto)) return 1;
  return null;
}

// ---------- Biblioteca: dulces ----------

// Un churro con sus estrías y azúcar, girado en el ángulo que se pida.
function unChurro(x, giro, ancho = 8) {
  return `
    <g transform="rotate(${giro} ${x} 40)">
      <rect x="${x - ancho / 2}" y="8" width="${ancho}" height="44" rx="${ancho / 2}" fill="#d9903d" stroke="#b8732a" stroke-width="0.6"/>
      ${[14, 22, 30, 38, 46].map((y) => `<line x1="${x - ancho / 2 + 1}" y1="${y}" x2="${x + ancho / 2 - 1}" y2="${y}" stroke="#a8641f" stroke-width="1.5"/>`).join('')}
      <circle cx="${x - 1}" cy="12" r="1" fill="#fff"/><circle cx="${x + 1}" cy="20" r="1" fill="#fff"/>
    </g>`;
}

// Hilo de manjar encima de los churros.
const MANJAR = '<path d="M14 24 q5 6 9 0 q5 -6 9 0 q5 6 9 0 q5 -6 9 0" stroke="#7b3f1d" stroke-width="3" fill="none" stroke-linecap="round"/>';

// Churros: 1 suelto, o un cono con 6 o 12 (con su número). Sin cantidad: cono con 3.
function churros({ cantidad = null, manjar = false } = {}) {
  if (cantidad === 1) {
    return svg(`
      <g transform="rotate(35 32 32)">
        <rect x="27" y="2" width="10" height="60" rx="5" fill="#d9903d" stroke="#b8732a" stroke-width="0.6"/>
        ${[9, 17, 25, 33, 41, 49, 57].map((y) => `<line x1="28.5" y1="${y}" x2="35.5" y2="${y}" stroke="#a8641f" stroke-width="1.5"/>`).join('')}
        <circle cx="31" cy="12" r="1" fill="#fff"/><circle cx="33" cy="30" r="1" fill="#fff"/><circle cx="31" cy="46" r="1" fill="#fff"/>
        ${manjar ? '<path d="M32 6 q4 5 0 10 q-4 5 0 10 q4 5 0 10" stroke="#7b3f1d" stroke-width="3" fill="none" stroke-linecap="round"/>' : ''}
      </g>`);
  }
  const total = cantidad ?? 3;
  const ancho = total > 6 ? 5 : total > 3 ? 6.5 : 8;
  let palitos = '';
  for (let i = 0; i < total; i += 1) {
    const avance = total === 1 ? 0.5 : i / (total - 1);
    palitos += unChurro(20 + avance * 24, -16 + avance * 32, ancho);
  }
  return svg(`
    ${palitos}
    ${manjar ? MANJAR : ''}
    <path d="M14 38 L50 38 L45 60 L19 60 Z" fill="#f8f1e4" stroke="#e0cfae" stroke-width="1.5"/>
    <path d="M22 46 h20" stroke="#e8590c" stroke-width="3" stroke-linecap="round"/>
    ${cantidad === 6 || cantidad === 12 ? insignia(String(cantidad)) : ''}`);
}

function waffle() {
  const lineas = [18, 26, 34, 42].map((p) => `
    <line x1="${p}" y1="12" x2="${p}" y2="52" stroke="#c98a3a" stroke-width="2"/>
    <line x1="10" y1="${p - 2}" x2="54" y2="${p - 2}" stroke="#c98a3a" stroke-width="2"/>`).join('');
  return svg(`
    <rect x="10" y="12" width="44" height="40" rx="8" fill="#f2c06b"/>
    ${lineas}
    <path d="M18 14 q6 8 0 14 q8 6 14 0 q6 6 14 2" fill="none" stroke="#7b3f1d" stroke-width="3" stroke-linecap="round"/>
    <circle cx="44" cy="18" r="5" fill="#e53935"/><circle cx="46" cy="16" r="1" fill="#fff"/>`);
}

// Barquillo con su enrejado.
const BARQUILLO = `
  <path d="M20 32 L44 32 L32 61 Z" fill="#e8ad62"/>
  <path d="M23 35 L36 52 M30 33 L40 43 M25 44 L37 34 M28 52 L41 36" stroke="#c98a3a" stroke-width="1.5"/>`;

// Helado en barquillo: 1 bola, 2 bolas (de distinto sabor) o, si no dice, el de 3 bolas.
function helado(bolas = null) {
  if (bolas === 1) {
    return svg(`
      ${BARQUILLO}
      <circle cx="32" cy="24" r="13" fill="#f8bbd0"/>
      <path d="M20 29 q3 6 6 0 q3 6 6 0 q3 6 6 0 q3 6 6 0" fill="#f8bbd0"/>
      <circle cx="27" cy="19" r="3" fill="#fff" opacity="0.5"/>
      <circle cx="36" cy="10" r="3" fill="#e53935"/>`);
  }
  if (bolas === 2) {
    return svg(`
      ${BARQUILLO}
      <circle cx="32" cy="27" r="12" fill="#f8bbd0"/>
      <path d="M21 31 q3 5 5.5 0 q3 5 5.5 0 q3 5 5.5 0 q3 5 5.5 0" fill="#f8bbd0"/>
      <circle cx="32" cy="12" r="11" fill="#8d5a3b"/>
      <path d="M22 16 q3 4 5 0 q3 4 5 0 q3 4 5 0 q3 4 5 0" fill="#8d5a3b"/>
      <circle cx="28" cy="8" r="2.5" fill="#fff" opacity="0.4"/>`);
  }
  return svg(`
    <circle cx="26" cy="20" r="11" fill="#f8bbd0"/>
    <circle cx="38" cy="20" r="11" fill="#fff3e0"/>
    <circle cx="32" cy="11" r="10" fill="#8d5a3b"/>
    <path d="M18 26 L46 26 L32 60 Z" fill="#e8ad62"/>
    <path d="M22 30 L38 52 M30 28 L41 42 M26 40 L36 30 M29 48 L41 32" stroke="#c98a3a" stroke-width="1.5"/>
    <circle cx="35" cy="6" r="3" fill="#e53935"/>`);
}

function crepe() {
  return svg(`
    <path d="M8 48 L56 16 L56 48 Z" fill="#f3c27a"/>
    <path d="M8 48 L56 16" stroke="#d08f43" stroke-width="2"/>
    <path d="M16 46 q10 -6 18 -14 q8 -6 20 -12" stroke="#7b3f1d" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="44" cy="36" r="4" fill="#e53935"/><circle cx="36" cy="42" r="3.5" fill="#fbc02d"/>
    <ellipse cx="34" cy="52" rx="26" ry="3" fill="#000" opacity="0.08"/>`);
}

function torta() {
  return svg(`
    <path d="M8 30 L50 18 L56 26 L56 52 L8 52 Z" fill="#fbe9e7"/>
    <path d="M8 30 L50 18 L56 26 L14 38 Z" fill="#f48fb1"/>
    <rect x="8" y="38" width="48" height="4" fill="#8d5a3b"/>
    <rect x="8" y="46" width="48" height="4" fill="#8d5a3b"/>
    <path d="M14 38 L14 52" stroke="#e0c0b8" stroke-width="1.5"/>
    <circle cx="36" cy="18" r="4.5" fill="#e53935"/><path d="M36 14 q2 -5 5 -6" stroke="#388e3c" stroke-width="1.5" fill="none"/>`);
}

function donut() {
  const chispas = [[20, 22, '#4fc3f7'], [40, 20, '#fff176'], [46, 34, '#81c784'], [18, 38, '#fff'], [30, 46, '#4fc3f7'], [42, 44, '#e57373']]
    .map(([x, y, c]) => `<rect x="${x}" y="${y}" width="5" height="2" rx="1" fill="${c}" transform="rotate(35 ${x} ${y})"/>`).join('');
  return svg(`
    <circle cx="32" cy="32" r="24" fill="#e0a95a"/>
    <path d="M12 30 q4 -18 20 -18 q18 0 20 18 q-2 6 -6 4 q-4 10 -10 6 q-6 8 -12 2 q-6 4 -8 -4 q-4 2 -4 -8z" fill="#f06292"/>
    <circle cx="32" cy="32" r="8" fill="#fff8f0"/>
    ${chispas}`);
}

// Donuts: 1 suelto, o una caja abierta con 6 (3 × 2) o 12 (4 × 3) y su número.
function donuts(cantidad = null) {
  if (cantidad !== 6 && cantidad !== 12) return donut();
  const columnas = cantidad === 6 ? 3 : 4;
  const filas = cantidad === 6 ? 2 : 3;
  const anchoCelda = 52 / columnas;
  const altoCelda = 38 / filas;
  const radio = Math.min(anchoCelda, altoCelda) / 2 - 1;
  const glaseados = ['#f06292', '#8d5a3b', '#fff3e0', '#81d4fa'];
  let dentro = '';
  for (let fila = 0; fila < filas; fila += 1) {
    for (let columna = 0; columna < columnas; columna += 1) {
      const cx = 6 + anchoCelda * (columna + 0.5);
      const cy = 20 + altoCelda * (fila + 0.5);
      dentro += `
        <circle cx="${cx}" cy="${cy}" r="${radio}" fill="#e0a95a"/>
        <circle cx="${cx}" cy="${cy}" r="${radio * 0.82}" fill="${glaseados[(fila + columna) % glaseados.length]}"/>
        <circle cx="${cx}" cy="${cy}" r="${radio * 0.32}" fill="#f8e1c8"/>`;
    }
  }
  return svg(`
    <path d="M6 18 L12 6 L52 6 L58 18 Z" fill="#f48fb1"/>
    <rect x="4" y="18" width="56" height="42" rx="4" fill="#f8e1c8" stroke="#d7b48a" stroke-width="1.5"/>
    ${dentro}
    ${insignia(String(cantidad))}`);
}

function alfajor() {
  return svg(`
    <ellipse cx="32" cy="44" rx="24" ry="8" fill="#5d4037"/>
    <rect x="8" y="30" width="48" height="14" fill="#5d4037"/>
    <rect x="9" y="34" width="46" height="5" fill="#f3e0c0"/>
    <ellipse cx="32" cy="30" rx="24" ry="8" fill="#6d4c41"/>
    <path d="M18 28 q14 -6 28 0" stroke="#8d6e63" stroke-width="2" fill="none"/>`);
}

function brownie() {
  return svg(`
    <path d="M10 28 L36 18 L56 26 L56 46 L30 56 L10 46 Z" fill="#4e342e"/>
    <path d="M10 28 L36 18 L56 26 L30 36 Z" fill="#6d4c41"/>
    <path d="M30 36 L30 56" stroke="#3e2723" stroke-width="1.5"/>
    <circle cx="26" cy="27" r="2" fill="#d7ccc8"/><circle cx="38" cy="25" r="2.5" fill="#d7ccc8"/><circle cx="44" cy="30" r="1.8" fill="#d7ccc8"/>`);
}

function sopaipilla() {
  return svg(`
    <circle cx="32" cy="34" r="22" fill="#e8a33d"/>
    <circle cx="32" cy="34" r="16" fill="#f2bb5c"/>
    <circle cx="26" cy="28" r="2" fill="#c97f22"/><circle cx="38" cy="36" r="2" fill="#c97f22"/><circle cx="30" cy="42" r="1.6" fill="#c97f22"/>
    <path d="M44 14 q6 2 6 8 q-4 4 -8 0 q-2 -4 2 -8z" fill="#e53935"/>`);
}

function berlin() {
  return svg(`
    <ellipse cx="32" cy="38" rx="24" ry="18" fill="#e0a95a"/>
    <ellipse cx="32" cy="34" rx="20" ry="12" fill="#f2c06b"/>
    ${[[20, 30], [28, 26], [40, 28], [44, 36], [24, 40], [34, 42]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="#fff"/>`).join('')}
    <path d="M50 38 q8 0 8 6 q-6 4 -10 -2z" fill="#f5d36a"/>`);
}

function moteConHuesillo() {
  return svg(`
    <path d="M14 14 L50 14 L45 58 L19 58 Z" fill="#fbe3c4" stroke="#d7b48a" stroke-width="1.5"/>
    <path d="M15.5 24 L48.5 24 L45 56 L19 56 Z" fill="#d98b3a" opacity="0.85"/>
    <circle cx="32" cy="30" r="8" fill="#f2a33a"/><circle cx="29" cy="28" r="2" fill="#ffd28a"/>
    ${[[24, 46], [28, 50], [34, 48], [38, 52], [40, 44], [30, 44], [26, 52]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#fff4d6"/>`).join('')}
    <line x1="42" y1="6" x2="38" y2="40" stroke="#90a4ae" stroke-width="2.5" stroke-linecap="round"/>`);
}

function galleta() {
  return svg(`
    <circle cx="32" cy="32" r="24" fill="#e0a95a"/>
    <circle cx="32" cy="32" r="24" fill="none" stroke="#c98a3a" stroke-width="2"/>
    ${[[22, 22], [38, 20], [44, 34], [28, 38], [20, 34], [36, 46], [32, 28]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#4e342e"/>`).join('')}`);
}

// Genérico para cualquier dulce que no se reconozca por el nombre.
function cupcake() {
  return svg(`
    <path d="M14 34 q-2 -14 10 -16 q2 -10 12 -8 q12 0 12 12 q6 2 4 12 Z" fill="#f8bbd0"/>
    <path d="M14 34 L50 34 L45 58 L19 58 Z" fill="#4fc3f7"/>
    ${[22, 28, 34, 40].map((x) => `<line x1="${x}" y1="36" x2="${x + 1}" y2="56" stroke="#0288d1" stroke-width="1.5"/>`).join('')}
    <circle cx="34" cy="10" r="4" fill="#e53935"/>`);
}

// Tartaleta: masa con borde ondulado, crema y frutas encima (frutilla, kiwi, arándanos).
function tartaleta() {
  return svg(`
    <path d="M6 34 L58 34 L52 54 L12 54 Z" fill="#e0a95a"/>
    ${[12, 18, 24, 30, 36, 42, 48].map((x) => `<line x1="${x + 2}" y1="36" x2="${x + 2 + (x - 30) * 0.06}" y2="52" stroke="#c98a3a" stroke-width="1.5"/>`).join('')}
    <ellipse cx="32" cy="34" rx="26" ry="7" fill="#fff3e0"/>
    <path d="M14 34 a6 6 0 0 1 12 0 Z" fill="#e53935"/><circle cx="18" cy="31" r="0.8" fill="#ffeb3b"/><circle cx="22" cy="32" r="0.8" fill="#ffeb3b"/>
    <circle cx="33" cy="30" r="6" fill="#8bc34a" stroke="#cddc39" stroke-width="1.5"/><circle cx="33" cy="30" r="1.5" fill="#fff"/>
    ${[[31, 28], [35, 28], [31, 32], [35, 32]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="0.7" fill="#212121"/>`).join('')}
    <circle cx="44" cy="33" r="3" fill="#3949ab"/><circle cx="49" cy="35" r="3" fill="#283593"/><circle cx="42" cy="37" r="2.6" fill="#3949ab"/>`);
}

// Pie de limón: masa, relleno amarillo y merengue con las puntas tostadas.
function pieDeLimon() {
  return svg(`
    <rect x="8" y="48" width="48" height="8" rx="2" fill="#d08f43"/>
    <rect x="8" y="34" width="48" height="15" fill="#ffe066"/>
    <path d="M8 36 Q10 20 18 28 Q24 12 32 26 Q38 10 46 26 Q52 16 56 36 Z" fill="#fffaf0" stroke="#f0e0c0" stroke-width="1"/>
    <circle cx="18" cy="26" r="2" fill="#e0a95a"/><circle cx="32" cy="23" r="2" fill="#e0a95a"/><circle cx="45" cy="23" r="2" fill="#e0a95a"/>
    <circle cx="52" cy="12" r="7" fill="#fdd835" stroke="#f9a825" stroke-width="1.5"/>
    <path d="M52 12 l0 -6 M52 12 l5 3 M52 12 l-5 3 M52 12 l5 -3 M52 12 l-5 -3 M52 12 l0 6" stroke="#fff59d" stroke-width="1"/>`);
}

// ---------- Biblioteca: otras comidas ----------

function pizza() {
  return svg(`
    <path d="M8 14 Q32 4 56 14 L32 60 Z" fill="#ffca28"/>
    <path d="M8 14 Q32 4 56 14 L54 18 Q32 9 10 18 Z" fill="#d08f43"/>
    ${[[26, 22], [38, 24], [32, 36], [28, 46]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#c62828"/>`).join('')}
    <path d="M42 34 l3 3 M22 32 l3 -3" stroke="#388e3c" stroke-width="2" stroke-linecap="round"/>`);
}

// Pizza entera vista desde arriba: más grande y con más trozos según el tamaño
// (1 individual, 2 mediana, 3 familiar, 4 extra familiar). Sin tamaño: el trozo de siempre.
function pizzaSegunTamano(tamano) {
  if (!tamano) return pizza();
  const escala = [0.62, 0.76, 0.9, 1][tamano - 1];
  const trozos = [4, 6, 8, 10][tamano - 1];
  const cortes = Array.from({ length: trozos }, (_, i) => {
    const angulo = (i * 2 * Math.PI) / trozos;
    return `<line x1="0" y1="0" x2="${(25 * Math.cos(angulo)).toFixed(1)}" y2="${(25 * Math.sin(angulo)).toFixed(1)}" stroke="#e6a817" stroke-width="1.5"/>`;
  }).join('');
  const pepperoni = Array.from({ length: trozos }, (_, i) => {
    const angulo = ((i + 0.5) * 2 * Math.PI) / trozos;
    const distancia = i % 2 === 0 ? 15 : 9;
    return `<circle cx="${(distancia * Math.cos(angulo)).toFixed(1)}" cy="${(distancia * Math.sin(angulo)).toFixed(1)}" r="3.6" fill="#c62828"/>`;
  }).join('');
  return svg(`
    <g transform="translate(32 34) scale(${escala})">
      <circle r="29" fill="#d08f43"/>
      <circle r="25" fill="#ffca28"/>
      ${cortes}
      ${pepperoni}
      <path d="M-6 -18 l3 3 M14 6 l3 3 M-18 8 l3 -3" stroke="#388e3c" stroke-width="2" stroke-linecap="round"/>
    </g>
    ${tamano === 4 ? insignia('XL') : ''}`);
}

// Selladito: pan de molde tostado cortado en dos triángulos, con jamón y queso en el corte.
function selladito() {
  return svg(`
    <path d="M6 16 L6 54 L44 54 Z" fill="#f3cf8a"/>
    <line x1="6" y1="18" x2="42" y2="54" stroke="#f48fb1" stroke-width="5"/>
    <line x1="6" y1="22" x2="38" y2="54" stroke="#ffca28" stroke-width="3"/>
    <path d="M10 50 L20 40 M10 40 L15 35 M24 52 L30 46" stroke="#b8732a" stroke-width="2" stroke-linecap="round"/>
    <path d="M6 16 L6 54 L44 54 Z" fill="none" stroke="#c98a3a" stroke-width="3" stroke-linejoin="round"/>
    <path d="M20 10 L58 10 L58 48 Z" fill="#f3cf8a"/>
    <line x1="22" y1="10" x2="58" y2="46" stroke="#f48fb1" stroke-width="5"/>
    <line x1="26" y1="10" x2="58" y2="42" stroke="#ffca28" stroke-width="3"/>
    <path d="M54 14 L44 24 M54 26 L49 31 M40 13 L35 18" stroke="#b8732a" stroke-width="2" stroke-linecap="round"/>
    <path d="M20 10 L58 10 L58 48 Z" fill="none" stroke="#c98a3a" stroke-width="3" stroke-linejoin="round"/>`);
}

// Chorrillana: plato con papas fritas, carne, cebolla y un huevo frito encima.
function chorrillana() {
  const papasFritas = [[12, 40, 20], [18, 34, -30], [24, 42, 60], [30, 36, 10], [38, 42, -50], [44, 36, 30], [48, 42, -10], [20, 44, -70], [34, 46, 80]]
    .map(([x, y, giro]) => `<rect x="${x}" y="${y}" width="12" height="3.5" rx="1" fill="#ffd54f" stroke="#f0b429" stroke-width="0.6" transform="rotate(${giro} ${x + 6} ${y + 2})"/>`).join('');
  const carne = [[16, 38, 15], [28, 40, -20], [40, 38, 40], [36, 44, -10]]
    .map(([x, y, giro]) => `<rect x="${x}" y="${y}" width="9" height="4" rx="2" fill="#7b4a2e" transform="rotate(${giro} ${x + 4} ${y + 2})"/>`).join('');
  return svg(`
    <ellipse cx="32" cy="46" rx="29" ry="11" fill="#fff" stroke="#cfd8dc" stroke-width="2"/>
    ${papasFritas}
    ${carne}
    <path d="M14 44 q4 -4 8 0 M42 46 q4 -4 8 0" stroke="#f3e5f5" stroke-width="2" fill="none"/>
    <path d="M24 26 q2 -8 10 -7 q9 -1 10 7 q2 6 -6 7 q-10 3 -14 -7z" fill="#fff" stroke="#eceff1" stroke-width="1"/>
    <circle cx="34" cy="26" r="4.5" fill="#ffb300"/><circle cx="33" cy="25" r="1.3" fill="#fff" opacity="0.6"/>`);
}

// Un trozo de sushi (maki): alga, arroz, salmón y palta.
function maki(cx, cy, r) {
  return `
    <ellipse cx="${cx}" cy="${cy + r * 0.25}" rx="${r}" ry="${r}" fill="#1e2b25"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#263238"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.8}" fill="#fafafa"/>
    <circle cx="${cx - r * 0.12}" cy="${cy}" r="${r * 0.36}" fill="#ff8a65"/>
    <circle cx="${cx + r * 0.32}" cy="${cy + r * 0.12}" r="${r * 0.18}" fill="#7cb342"/>`;
}

// Sushi: dos makis y los palitos.
function sushi() {
  return svg(`
    ${maki(44, 32, 12)}
    ${maki(22, 40, 14)}
    <line x1="12" y1="14" x2="58" y2="4" stroke="#a1887f" stroke-width="3" stroke-linecap="round"/>
    <line x1="14" y1="19" x2="60" y2="11" stroke="#8d6e63" stroke-width="3" stroke-linecap="round"/>`);
}

// Handroll: cono de alga con arroz, salmón y palta asomando.
function handroll() {
  return svg(`
    <path d="M10 22 L52 14 L30 61 Z" fill="#2e3b33"/>
    <path d="M12 26 L30 58" stroke="#3d5045" stroke-width="2"/>
    <ellipse cx="31" cy="18" rx="22" ry="7" fill="#fafafa" transform="rotate(-11 31 18)"/>
    <rect x="20" y="4" width="9" height="16" rx="3" fill="#ff8a65" transform="rotate(-20 24 12)"/>
    <path d="M23 8 l4 6 M25 5 l4 6" stroke="#ffccbc" stroke-width="1.2" transform="rotate(-20 24 12)"/>
    <ellipse cx="38" cy="10" rx="4" ry="9" fill="#7cb342" transform="rotate(25 38 10)"/>
    <ellipse cx="38" cy="10" rx="2" ry="6" fill="#c5e1a5" transform="rotate(25 38 10)"/>`);
}

// Gohan: pocillo con arroz, salmón en cubos, palta, edamame y sésamo.
function gohan() {
  return svg(`
    <path d="M5 32 L59 32 Q57 58 32 58 Q7 58 5 32 Z" fill="#37474f"/>
    <path d="M9 40 Q32 46 55 40" stroke="#e53935" stroke-width="2" fill="none"/>
    <ellipse cx="32" cy="32" rx="27" ry="7" fill="#fafafa"/>
    ${[[16, 25], [22, 22], [19, 29]].map(([x, y]) => `<rect x="${x}" y="${y}" width="7" height="6" rx="1.5" fill="#ff8a65"/>`).join('')}
    <ellipse cx="34" cy="26" rx="8" ry="4" fill="#7cb342"/><ellipse cx="34" cy="25" rx="5" ry="2.2" fill="#c5e1a5"/>
    ${[[46, 27], [50, 30], [44, 31]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.8" fill="#9ccc65"/>`).join('')}
    ${[[28, 31], [38, 32], [24, 34], [42, 35]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1" ry="0.6" fill="#5d4037"/>`).join('')}`);
}

// Shawarma: pan enrollado en diagonal, con papel a rayas abajo y el relleno asomando arriba.
function shawarma() {
  return svg(`
    <g transform="rotate(-38 32 32)">
      <rect x="6" y="21" width="50" height="22" rx="11" fill="#f0d29a"/>
      <ellipse cx="53" cy="32" rx="5" ry="10" fill="#8d5a3b"/>
      <circle cx="54" cy="26" r="2.5" fill="#7cb342"/><circle cx="53" cy="36" r="2.5" fill="#e53935"/><circle cx="55" cy="31" r="1.8" fill="#fffde7"/>
      <path d="M22 23 q6 9 0 18 M34 23 q6 9 0 18" stroke="#e0b26e" stroke-width="1.5" fill="none"/>
      <rect x="4" y="19" width="24" height="26" rx="4" fill="#fff" stroke="#d7ccc8" stroke-width="1"/>
      <rect x="4" y="28" width="24" height="5" fill="#e53935" opacity="0.85"/>
    </g>`);
}

// Burrito: tortilla gruesa envuelta en papel de aluminio, con arroz, porotos y carne en la punta.
function burrito() {
  return svg(`
    <g transform="rotate(-20 32 32)">
      <rect x="4" y="18" width="54" height="28" rx="12" fill="#f3dcae"/>
      <ellipse cx="54" cy="32" rx="6" ry="12" fill="#fafafa"/>
      <circle cx="53" cy="27" r="2.2" fill="#3e2723"/><circle cx="56" cy="34" r="2.2" fill="#3e2723"/><circle cx="52" cy="37" r="2.4" fill="#8d5a3b"/><circle cx="55" cy="23" r="1.8" fill="#7cb342"/>
      <path d="M26 20 q5 12 0 24 M40 20 q5 12 0 24" stroke="#e0c08a" stroke-width="1.5" fill="none"/>
      <path d="M2 16 h22 l-3 4 l3 4 l-3 4 l3 4 l-3 4 l3 4 l-3 4 l3 4 h-22 Z" fill="#cfd8dc" stroke="#90a4ae" stroke-width="1"/>
      <path d="M6 22 l8 3 M5 32 l10 2 M7 40 l7 -2" stroke="#eceff1" stroke-width="1.5"/>
    </g>`);
}

// Quesadilla: trozo de tortilla doblada con marcas de plancha y queso derretido saliendo.
function quesadilla() {
  return svg(`
    <path d="M8 46 L36 10 L58 40 Z" fill="#f2c06b" stroke="#d9a55a" stroke-width="1.5" transform="translate(-4 6)"/>
    <path d="M10 48 L36 12 L58 44 Q34 54 10 48 Z" fill="#f3cf8a" stroke="#d9a55a" stroke-width="1.5"/>
    <path d="M24 38 L38 22 M30 44 L46 26 M38 48 L52 36" stroke="#b8732a" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>
    <path d="M12 50 q4 8 7 1 q4 7 8 1 q5 6 8 0 q5 6 9 -1 q4 5 8 -3" stroke="#ffca28" stroke-width="3.5" fill="none" stroke-linecap="round"/>`);
}

// Arepa: tapas planas de masa de maíz blanca con manchas tostadas,
// abierta y con el relleno (carne mechada, palta y queso) desbordando por los lados.
function arepa() {
  const manchas = (y) => [[20, -1], [30, 1], [40, -1], [46, 1]]
    .map(([x, d]) => `<ellipse cx="${x}" cy="${y + d}" rx="2.5" ry="1.2" fill="#c98a3a" opacity="0.7"/>`).join('');
  return svg(`
    <path d="M12 46 L52 46 L52 52 Q32 58 12 52 Z" fill="#ead9b0"/>
    <ellipse cx="32" cy="46" rx="20" ry="5" fill="#f7ecd2"/>
    <path d="M4 44 q4 -8 9 -2 q5 -7 10 -1 q5 -7 10 -1 q5 -7 10 -1 q5 -7 10 -1 q4 -6 7 4 Z" fill="#8d5a3b"/>
    <path d="M3 41 q6 -6 12 0 q4 -5 8 0 M41 41 q6 -6 12 0 q4 -5 8 0" stroke="#7cb342" stroke-width="5" fill="none" stroke-linecap="round"/>
    <rect x="22" y="36" width="20" height="5" rx="1.5" fill="#fffaf0"/>
    <path d="M12 26 L52 26 L52 32 Q32 38 12 32 Z" fill="#ead9b0"/>
    <ellipse cx="32" cy="26" rx="20" ry="7" fill="#f7ecd2"/>
    ${manchas(25)}`);
}

// Tequeños: palitos de masa dorada con queso blanco en la punta, y su salsa.
function tequenos() {
  const palito = (x, y, giro) => `
    <g transform="rotate(${giro} ${x} ${y})">
      <rect x="${x - 5}" y="${y - 20}" width="10" height="40" rx="4" fill="#e8a33d"/>
      ${[-12, -4, 4, 12].map((d) => `<path d="M${x - 5} ${y + d} l10 -5" stroke="#c97f22" stroke-width="1.5"/>`).join('')}
      <ellipse cx="${x}" cy="${y - 20}" rx="4.5" ry="2.5" fill="#fffaf0"/>
    </g>`;
  return svg(`
    ${palito(18, 30, -25)}${palito(30, 28, -8)}${palito(42, 30, 10)}
    <ellipse cx="50" cy="54" rx="11" ry="6" fill="#fff" stroke="#cfd8dc" stroke-width="1.5"/>
    <ellipse cx="50" cy="53" rx="8" ry="3.5" fill="#f48fb1"/>`);
}

// Cachapa: panqueque de choclo doblado sobre una tajada gruesa de queso.
function cachapa() {
  return svg(`
    <rect x="8" y="46" width="48" height="6" rx="3" fill="#f2b544"/>
    <rect x="10" y="40" width="44" height="8" rx="3" fill="#fffaf0" stroke="#e0e0e0" stroke-width="1"/>
    <path d="M6 42 Q32 2 58 42 Z" fill="#f9c74f"/>
    ${[[20, 34], [28, 26], [36, 24], [44, 32], [32, 36], [24, 38], [40, 38]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#e0a020"/>`).join('')}
    <circle cx="26" cy="30" r="3" fill="#d08f43" opacity="0.6"/><circle cx="42" cy="28" r="2.5" fill="#d08f43" opacity="0.6"/>
    <rect x="27" y="17" width="10" height="6" rx="1.5" fill="#fff59d" stroke="#f9e076" stroke-width="1"/>`);
}

function taco() {
  return svg(`
    <path d="M6 50 Q6 16 32 16 Q58 16 58 50 Z" fill="#f2c06b"/>
    <path d="M12 46 Q14 24 32 22 Q50 24 52 46" fill="#7cb342"/>
    <path d="M16 46 Q20 30 32 28 Q44 30 48 46" fill="#8d5a3b"/>
    ${[[24, 34], [36, 32], [42, 40]].map(([x, y]) => `<rect x="${x}" y="${y}" width="5" height="4" fill="#e53935"/>`).join('')}
    <path d="M6 50 Q32 46 58 50" stroke="#d08f43" stroke-width="3" fill="none"/>`);
}

function anticucho() {
  return svg(`
    <line x1="6" y1="56" x2="58" y2="8" stroke="#a1887f" stroke-width="3" stroke-linecap="round"/>
    ${[[18, 45, '#6d3b22'], [28, 36, '#8d4a2a'], [38, 27, '#6d3b22'], [48, 18, '#8d4a2a']]
      .map(([x, y, c]) => `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="3" fill="${c}" transform="rotate(-42 ${x} ${y})"/>`).join('')}
    <circle cx="23" cy="40" r="3" fill="#ffca28"/><circle cx="43" cy="22" r="3" fill="#ffca28"/>`);
}

function choripan() {
  return svg(`
    <rect x="4" y="22" width="56" height="20" rx="10" fill="${PAN}"/>
    <rect x="2" y="28" width="60" height="10" rx="5" fill="#a83a26"/>
    <path d="M10 30 q6 -4 12 0 q6 4 12 0 q6 -4 12 0 q6 4 10 0" stroke="#4caf50" stroke-width="2.5" fill="none"/>
    <path d="M4 36 h56 v3 a9 9 0 0 1 -9 9 h-38 a9 9 0 0 1 -9 -9 Z" fill="${PAN_SOMBRA}"/>`);
}

// Nube de algodón de azúcar: bolitas de colores que forman un óvalo, con hilos encima.
function nubeDeAlgodon(colores) {
  const bolitas = [[32, 9, 8], [23, 15, 9], [41, 15, 9], [20, 25, 9], [32, 23, 12], [44, 25, 9], [25, 34, 8], [39, 34, 8], [32, 38, 7]];
  return `
    ${bolitas.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${colores[i % colores.length]}"/>`).join('')}
    <path d="M18 18 q8 -7 15 -2 M31 24 q8 -6 17 0 M17 29 q8 -5 14 1 M29 36 q6 -4 13 0" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" opacity="0.65"/>`;
}

// Algodón de azúcar en varilla. Con luces: de colores, varilla que brilla y destellos.
function algodonEnVarilla({ luces = false } = {}) {
  if (!luces) {
    return svg(`
      <rect x="30.5" y="38" width="3" height="24" rx="1.5" fill="#d7b48a"/>
      ${nubeDeAlgodon(['#f8a5c8', '#f48fb1', '#f8bbd9'])}`);
  }
  const varilla = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff']
    .map((color, i) => `<rect x="30" y="${42 + i * 5}" width="4" height="5" fill="${color}"/>`).join('');
  const destellos = [[8, 12], [56, 10], [7, 40], [57, 38]]
    .map(([x, y]) => `<path d="M${x} ${y - 5} L${x + 1.4} ${y - 1.4} L${x + 5} ${y} L${x + 1.4} ${y + 1.4} L${x} ${y + 5} L${x - 1.4} ${y + 1.4} L${x - 5} ${y} L${x - 1.4} ${y - 1.4} Z" fill="#ffca28"/>`).join('');
  return svg(`
    ${varilla}
    ${nubeDeAlgodon(['#ff80ab', '#ffd54f', '#ea80fc', '#ffab40', '#69f0ae', '#40c4ff', '#ff80ab', '#7c9cff', '#b388ff'])}
    ${destellos}`);
}

// Algodón de azúcar en pote transparente con tapa.
function algodonEnPote() {
  return svg(`
    <path d="M13 16 L51 16 L46 59 L18 59 Z" fill="#fce4ec" stroke="#cfd8dc" stroke-width="1.5"/>
    <path d="M15 20 L49 20 L44.8 57 L19.2 57 Z" fill="#f48fb1"/>
    <path d="M17 28 q7 -7 14 -1 t16 -2 M18 38 q8 -6 14 0 t14 -2 M20 48 q6 -5 12 0 t12 -2" stroke="#fce4ec" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <rect x="10" y="9" width="44" height="8" rx="3" fill="#eceff1" stroke="#b0bec5" stroke-width="1.5"/>
    <path d="M20 23 L23 53" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/>`);
}

// Pop-corn en caja a rayas. Más grande y ancha según el tamaño: 1 pequeño, 2 mediano, 3 grande.
function popcorn(tamano) {
  const medio = { 1: 11, 2: 15, 3: 21 }[tamano];      // mitad del ancho de arriba
  const arriba = { 1: 32, 2: 27, 3: 24 }[tamano];     // dónde empieza la caja
  const base = medio * 0.76;
  const franjas = 5;
  let rayas = '';
  for (let i = 0; i < franjas; i += 2) {
    const x = (mitad, paso) => 32 - mitad + (2 * mitad * paso) / franjas;
    rayas += `<path d="M${x(medio, i)} ${arriba} L${x(medio, i + 1)} ${arriba} L${x(base, i + 1)} 61 L${x(base, i)} 61 Z" fill="#e53935"/>`;
  }
  const palomitas = [];
  for (let fila = 0; fila < 3; fila += 1) {
    const ancho = medio * (1 - fila * 0.3);
    const cuantas = Math.max(2, Math.round(ancho / 3.4));
    for (let i = 0; i < cuantas; i += 1) {
      const x = 32 - ancho + 1 + ((2 * ancho - 2) * i) / (cuantas - 1);
      palomitas.push(`<circle cx="${x}" cy="${arriba - 1 - fila * 5 - (i % 2) * 1.5}" r="4.2" fill="${(i + fila) % 2 ? '#fff8e1' : '#ffe58a'}" stroke="#f0c040" stroke-width="0.7"/>`);
    }
  }
  return svg(`
    ${palomitas.reverse().join('')}
    <path d="M${32 - medio} ${arriba} L${32 + medio} ${arriba} L${32 + base} 61 L${32 - base} 61 Z" fill="#fff"/>
    ${rayas}
    <path d="M${32 - medio} ${arriba} L${32 + medio} ${arriba} L${32 + base} 61 L${32 - base} 61 Z" fill="none" stroke="#c62828" stroke-width="1.2"/>`);
}

// Toppings: pocillo con chispas de colores y chocolate cayendo.
function toppings() {
  const chispas = [[16, 38, '#e53935'], [22, 34, '#fdd835'], [28, 38, '#1e88e5'], [34, 33, '#43a047'], [40, 38, '#fb8c00'], [46, 35, '#8e24aa'], [20, 41, '#43a047'], [33, 41, '#fdd835'], [45, 41, '#e53935'], [27, 31, '#fb8c00'], [39, 31, '#1e88e5']]
    .map(([x, y, color], i) => `<rect x="${x - 3}" y="${y - 1.5}" width="6.5" height="3" rx="1.5" fill="${color}" transform="rotate(${(i * 47) % 180} ${x} ${y})"/>`).join('');
  return svg(`
    <path d="M22 3 h20 l-6 9 h-8 Z" fill="#4e342e"/>
    <path d="M30 11 h4 v18 q-2 4 -4 0 Z" fill="#5d4037"/>
    <ellipse cx="32" cy="40" rx="25" ry="9" fill="#fff8e1" stroke="#b0bec5" stroke-width="1.5"/>
    ${chispas}
    <path d="M7 41 a25 9 0 0 0 50 0 q-2 19 -17 20 h-16 q-15 -1 -17 -20 Z" fill="#e1f5fe" stroke="#b0bec5" stroke-width="1.5"/>
    <path d="M14 49 q3 6 8 8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`);
}

// ---------- Biblioteca: bebidas de cafetería ----------

// Cubos de hielo dentro de un vaso.
const HIELOS = [[22, 31, 8], [34, 34, -10], [26, 42, 14]]
  .map(([x, y, giro]) => `<rect x="${x}" y="${y}" width="8" height="8" rx="2" fill="#fff" opacity="0.5" transform="rotate(${giro} ${x + 4} ${y + 4})"/>`).join('');

// Vaso plástico transparente con bombilla. "dentro" va sobre el líquido (hielo, perlas) y
// "encima" reemplaza la tapa redonda (crema).
function vasoFrio({ liquido, bombilla, dentro = '', encima = null }) {
  const tapa = '<path d="M18 23 a14 13 0 0 1 28 0 Z" fill="#e3f2fd" fill-opacity="0.75" stroke="#b0bec5" stroke-width="1.5"/>';
  return `
    <line x1="42" y1="2" x2="36" y2="24" stroke="${bombilla}" stroke-width="3.5" stroke-linecap="round"/>
    ${encima ?? tapa}
    <path d="M17 25 L47 25 L43 61 L21 61 Z" fill="#f5fafc" stroke="#b0bec5" stroke-width="1.5"/>
    <path d="M18.6 28 L45.4 28 L41.9 59.5 L22.1 59.5 Z" fill="${liquido}"/>
    ${dentro}
    <path d="M22 31 L24 54" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.45"/>
    <rect x="15" y="22" width="34" height="4" rx="2" fill="#eceff1" stroke="#b0bec5" stroke-width="1"/>`;
}

// Bebida coreana: del color de la fruta, con perlas (boba) al fondo.
function bebidaConBoba(color) {
  const perlas = [[25, 56], [30, 56.5], [35, 56.5], [39.5, 56], [27.5, 51.5], [32.5, 52], [37.5, 51.5]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5" fill="#4a2c2a"/>`).join('');
  return svg(vasoFrio({ liquido: color, bombilla: '#ec407a', dentro: HIELOS + perlas }));
}

function matcha() {
  const leche = '<path d="M19 30 q7 7 13 1 t13 1 L44.6 35 q-6 7 -12 2 t-13 0 Z" fill="#f1f8e9" opacity="0.75"/>';
  return svg(vasoFrio({ liquido: '#7cb342', bombilla: '#cfd8dc', dentro: leche + HIELOS }));
}

// Granizado: hielo molido que sobresale del vaso. 1 pequeño, 2 mediano, 3 grande.
function granizado(color, tamano) {
  const escala = { 1: 0.7, 2: 0.85, 3: 1 }[tamano];
  const granos = [[24, 34], [31, 31], [38, 36], [27, 43], [35, 45], [30, 53], [38, 53], [25, 19], [32, 15], [38, 20]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7" fill="#fff" opacity="0.6"/>`).join('');
  const monte = `<path d="M18 23 q1 -8 8 -9 q6 -7 12 0 q7 1 8 9 Z" fill="${color}"/>`;
  return svg(`
    <g transform="translate(32 61) scale(${escala}) translate(-32 -61)">
      ${vasoFrio({ liquido: color, bombilla: '#ffa000', encima: monte })}
      ${granos}
    </g>`);
}

function cafeConHielo() {
  return svg(vasoFrio({ liquido: '#5a3420', bombilla: '#90a4ae', dentro: HIELOS }));
}

// Ice latte: café arriba y leche abajo. Con chantilly: crema con salsa en vez de tapa.
function latteConHielo({ chantilly = false } = {}) {
  const leche = '<path d="M20 41 q6 5 12 0 t12 0 L41.9 59.5 L22.1 59.5 Z" fill="#f3e3cd"/>';
  const crema = `
    <path d="M17 23 q-1 -7 6 -8 q0 -6 7 -6 q2 -5 5 0 q7 0 6 6 q7 1 6 8 Z" fill="#fffaf0" stroke="#e6d5bd" stroke-width="1.2"/>
    <path d="M21 20 q4 -5 8 -2 t9 -4 M26 12 q4 3 9 -1" stroke="#b5651d" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  return svg(vasoFrio({
    liquido: '#a9714b', bombilla: '#37474f', dentro: leche + HIELOS, encima: chantilly ? crema : null,
  }));
}

function teConHielo() {
  return svg(vasoFrio({ liquido: '#d98a3d', bombilla: '#66bb6a', dentro: HIELOS }));
}

// Vaso de cartón para café caliente. "encima" es lo que se ve arriba (leche, espuma, canela).
function vasoDeCarton(liquido, encima = '') {
  return svg(`
    <path d="M14 20 L50 20 L45 60 L19 60 Z" fill="#cfa375"/>
    <path d="M15.6 33 L48.4 33 L46.4 49 L17.6 49 Z" fill="#a9784a"/>
    <ellipse cx="32" cy="20" rx="19" ry="8.5" fill="#fff" stroke="#cfd8dc" stroke-width="1.2"/>
    <ellipse cx="32" cy="20.5" rx="16" ry="6.5" fill="${liquido}"/>
    ${encima}`);
}

function americano() {
  return vasoDeCarton('#3e2417', '<path d="M21 19 q6 -4 13 -3" stroke="#8d6748" stroke-width="1.6" fill="none" stroke-linecap="round"/>');
}

// Latte: café con leche y un corazón de espuma.
function latte() {
  return vasoDeCarton('#b98558', '<path d="M32 25.5 q-9 -4 -7 -7 q3 -3 7 0 q4 -3 7 0 q2 3 -7 7 Z" fill="#fff6e6"/>');
}

// Capuccino: espuma blanca con canela encima.
function capuccino() {
  const canela = [[24, 19], [28, 22], [32, 18], [35, 22], [39, 19], [30, 24], [28, 17], [36, 17]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="#8d4f23"/>`).join('');
  return vasoDeCarton('#b98558', `<ellipse cx="32" cy="20.5" rx="13" ry="5" fill="#fff3df"/>${canela}`);
}

// Expresso: tacita chica con plato.
function expresso() {
  return svg(`
    <path d="M27 14 q-3 4 0 8 M34 12 q-3 5 0 10" stroke="#b0bec5" stroke-width="2" fill="none" stroke-linecap="round"/>
    <ellipse cx="31" cy="53" rx="25" ry="5.5" fill="#eceff1" stroke="#b0bec5" stroke-width="1.5"/>
    <path d="M43 34 a6 6 0 0 1 0 11" stroke="#b0bec5" stroke-width="3" fill="none"/>
    <path d="M17 29 h28 l-3 17 q-2 6 -8 6 h-6 q-6 0 -8 -6 Z" fill="#fff" stroke="#b0bec5" stroke-width="1.5"/>
    <ellipse cx="31" cy="29.5" rx="14" ry="4.5" fill="#3b2116" stroke="#c98a3a" stroke-width="1.6"/>`);
}

// Latas con marca: colores del cuerpo y la franja, y los de su versión zero.
const MARCAS_LATA = [
  { palabras: ['coca', 'cocacola'], lata: ['#e41e2b', '#ffffff'], zero: ['#1a1a1a', '#e41e2b'] },
  { palabras: ['sprite'], lata: ['#0f8a3c', '#d6e84a'], zero: ['#1a1a1a', '#0f8a3c'] },
  { palabras: ['fanta'], lata: ['#f57c00', '#1e40af'] },
  { palabras: ['kem'], lata: ['#ffd600', '#2e7d32'] },
  { palabras: ['pap'], lata: ['#f5c400', '#ffffff'] },
  { palabras: ['red bull', 'redbull'], lata: ['#1f3d8f', '#c0c6cf'], delgada: true },
  { palabras: ['monster'], lata: ['#111111', '#7ed321'], delgada: true },
];

function lataDeMarca(nombre) {
  const marca = MARCAS_LATA.find(({ palabras }) => tieneAlguna(nombre, palabras));
  const esZero = tieneAlguna(nombre, ['zero', 'light', 'sin azucar']);
  const [cuerpo, franja] = (esZero && marca.zero) || marca.lata;
  return lata(cuerpo, franja, { delgada: marca.delgada });
}

// ---------- Genéricos por categoría (cuando el nombre no se reconoce) ----------

function platoConCubiertos() {
  return svg(`
    <circle cx="32" cy="34" r="20" fill="#fff" stroke="#cfd8dc" stroke-width="2"/>
    <circle cx="32" cy="34" r="13" fill="#f5f5f5" stroke="#e0e0e0" stroke-width="1.5"/>
    <path d="M6 16 v14 a3 3 0 0 0 6 0 v-14 M9 30 v24" stroke="#90a4ae" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M56 16 q-6 8 0 18 v20" stroke="#90a4ae" stroke-width="2.5" fill="none" stroke-linecap="round"/>`);
}

function vasoBebida() {
  return svg(`
    <line x1="38" y1="4" x2="34" y2="40" stroke="#ef5350" stroke-width="3" stroke-linecap="round"/>
    <path d="M17 12 L47 12 L43 58 L21 58 Z" fill="#e1f5fe" stroke="#b3e5fc" stroke-width="1.5"/>
    <path d="M18.5 22 L45.5 22 L42.6 56.5 L21.4 56.5 Z" fill="#4fc3f7"/>
    <rect x="24" y="26" width="7" height="7" rx="1.5" fill="#fff" opacity="0.8"/><rect x="33" y="30" width="7" height="7" rx="1.5" fill="#fff" opacity="0.8"/>`);
}

// Color del jugo según la fruta que aparezca en el nombre.
// Va en orden: "limonada azul" antes que "limonada" y "manzana verde" antes que "manzana".
const COLORES_FRUTA = {
  'limonada azul': '#29b6f6', 'manzana verde': '#8bc34a', granada: '#d81b60', uva: '#8e24aa',
  frambuesa: '#c2185b', frutilla: '#ef3e4a', naranja: '#fb8c00', mango: '#ffb300', pina: '#fdd835',
  maracuya: '#f9a825', limon: '#cddc39', limonada: '#dce775', durazno: '#ffab40', melon: '#aed581',
  sandia: '#ff5252', mora: '#6a1b9a', arandano: '#3949ab', manzana: '#9ccc65', pera: '#d4e157',
  platano: '#fff176', kiwi: '#8bc34a', frutos: '#ad1457',
};

function colorSegunFruta(texto, colorSiNoDice) {
  const fruta = Object.keys(COLORES_FRUTA).find((nombre) => tienePalabra(texto, nombre));
  return COLORES_FRUTA[fruta] ?? colorSiNoDice;
}

// Sándwich con las capas de su receta típica, según el nombre.
function sandwichSegunNombre(texto) {
  if (tienePalabra(texto, 'luco')) return sandwich(['queso', 'carne']);
  if (tienePalabra(texto, 'jarpa')) return sandwich(['queso', 'jamon', 'jamon']);
  if (tienePalabra(texto, 'chacarero')) return sandwich(['mayo', 'porotos', 'tomate', 'carne']);
  if (tienePalabra(texto, 'italiano')) return sandwich(['mayo', 'palta', 'tomate', 'carne']);
  return sandwich(['mayo', 'tomate', 'carne']);
}

// Empanada con el color de su relleno.
function empanadaSegunNombre(texto) {
  if (tienePalabra(texto, 'napolitana')) return empanada('#e53935');
  if (tieneAlguna(texto, ['queso', 'quesos']) && !tieneAlguna(texto, ['mechada', 'pino', 'carne'])) return empanada('#ffd54f');
  return empanada('#8d5a3b');
}

function papasSegunTamano(texto) {
  const [cantidad, escala] = { 1: [4, 0.72], 2: [6, 0.86], 3: [9, 1] }[tamanoEnNombre(texto) ?? 2];
  return papas(cantidad, escala);
}

function algodonSegunNombre(texto) {
  if (tieneAlguna(texto, ['luz', 'luces', 'led'])) return algodonEnVarilla({ luces: true });
  if (tieneAlguna(texto, ['pote', 'potes', 'vaso', 'balde'])) return algodonEnPote();
  return algodonEnVarilla();
}

// ¿Es la versión fría? "Ice latte", "Café helado" → sí. "Helado de café" → no (es un helado).
function esBebidaFria(texto, bebida) {
  return new RegExp(`(^|[^a-z])(ice|iced) ?(${bebida})([^a-z]|$)`).test(texto)
    || new RegExp(`(^|[^a-z])(${bebida})([^a-z].*)?[^a-z](helad[oa]|fri[oa]|con hielo)([^a-z]|$)`).test(texto);
}
const esLatteFrio = (texto) => esBebidaFria(texto, 'latte|cafe latte|capuccino|capuchino|cappuccino|mocaccino|moca');
const esCafeFrio = (texto) => esBebidaFria(texto, 'cafe|coffee|coffe|cofee|americano')
  || tieneAlguna(texto, ['cold brew', 'frappe', 'frapuccino']);
const esTeFrio = (texto) => esBebidaFria(texto, 'te|tea');

// Palabras del nombre → dibujo. Va en orden: la primera que calce gana
// ("mote con huesillo" va antes que cualquier otra cosa con "con").
// Una regla calza por sus "palabras" o, si no basta con palabras sueltas, por su función "si".
const PALABRAS_CLAVE = [
  { si: esLatteFrio, dibujo: (nombre) => latteConHielo({ chantilly: tieneAlguna(nombre, ['chantilly', 'crema']) }) },  // antes que "helado"
  { si: esCafeFrio, dibujo: cafeConHielo },
  { si: esTeFrio, dibujo: teConHielo },
  { palabras: ['algodon', 'algodones'], dibujo: algodonSegunNombre },
  { palabras: ['pop-corn', 'popcorn', 'pop corn', 'cabritas', 'palomitas'], dibujo: (nombre) => popcorn(tamanoEnNombre(nombre) ?? 2) },
  { palabras: ['mote', 'huesillo'], dibujo: moteConHuesillo },
  { palabras: ['churro', 'churros'], dibujo: (nombre) => churros({ cantidad: cantidadEnNombre(nombre) ?? (tienePalabra(nombre, 'churro') ? 1 : null), manjar: tienePalabra(nombre, 'manjar') }) },
  { palabras: ['waffle', 'waffles', 'gofre'], dibujo: waffle },
  { palabras: ['helado', 'helados', 'cono', 'barquillo'], dibujo: (nombre) => helado(bolasEnNombre(nombre)) },
  { palabras: ['crepe', 'crepes', 'panqueque', 'panqueques'], dibujo: crepe },
  { palabras: ['pie de limon', 'lemon pie'], dibujo: pieDeLimon },  // antes que "pie" (torta)
  { palabras: ['tartaleta', 'tartaletas', 'tarta'], dibujo: tartaleta },
  { palabras: ['torta', 'kuchen', 'pie', 'cheesecake', 'pastel'], dibujo: torta },
  { palabras: ['donut', 'donuts', 'dona', 'donas'], dibujo: (nombre) => donuts(cantidadEnNombre(nombre)) },
  { palabras: ['alfajor', 'alfajores'], dibujo: alfajor },
  { palabras: ['brownie', 'brownies'], dibujo: brownie },
  { palabras: ['sopaipilla', 'sopaipillas', 'picaron', 'picarones'], dibujo: sopaipilla },
  { palabras: ['berlin', 'berlines', 'calzon'], dibujo: berlin },
  { palabras: ['galleta', 'galletas', 'cookie', 'cookies'], dibujo: galleta },
  { palabras: ['cupcake', 'cupcakes', 'muffin', 'muffins', 'queque'], dibujo: cupcake },
  { palabras: ['pizza', 'pizzas'], dibujo: (nombre) => pizzaSegunTamano(tamanoPizza(nombre)) },
  { palabras: ['taco', 'tacos'], dibujo: taco },
  { palabras: ['burrito', 'burritos'], dibujo: burrito },
  { palabras: ['quesadilla', 'quesadillas'], dibujo: quesadilla },
  { palabras: ['chorrillana', 'chorrillanas', 'chorillana', 'chorillanas'], dibujo: chorrillana },  // antes que "papas"
  { palabras: ['handroll', 'handrolls', 'hand roll', 'temaki'], dibujo: handroll },  // antes que "roll" (sushi)
  { palabras: ['sushi', 'maki', 'roll', 'rolls', 'california', 'nigiri'], dibujo: sushi },
  { palabras: ['gohan', 'poke'], dibujo: gohan },
  { palabras: ['shawarma', 'shawarmas', 'shawerma', 'kebab', 'doner'], dibujo: shawarma },
  { palabras: ['arepa', 'arepas'], dibujo: arepa },
  { palabras: ['tequeno', 'tequenos'], dibujo: tequenos },
  { palabras: ['cachapa', 'cachapas'], dibujo: cachapa },
  { palabras: ['selladito', 'selladitos', 'sellado', 'sellados'], dibujo: selladito },
  { palabras: ['anticucho', 'anticuchos', 'brocheta', 'brochetas'], dibujo: anticucho },
  { palabras: ['choripan', 'chorizo'], dibujo: choripan },
  { palabras: ['churrasco', 'churrascos', 'lomito', 'lomitos', 'chacarero', 'sandwich', 'barros'], dibujo: sandwichSegunNombre },  // antes que "italiano" (completo)
  { palabras: ['completo', 'completos', 'hot', 'italiano'], dibujo: completo },
  { palabras: ['hamburguesa', 'burger'], dibujo: () => sandwich(['lechuga', 'tomate', 'queso', 'hamburguesa'], { sesamo: true }) },
  { palabras: ['empanada', 'empanadas'], dibujo: empanadaSegunNombre },
  { palabras: ['papas', 'papa', 'salchipapas'], dibujo: papasSegunTamano },
  { palabras: ['bebida coreana', 'bebidas coreanas', 'boba', 'bubble tea'], dibujo: (nombre) => bebidaConBoba(colorSegunFruta(nombre, '#f48fb1')) },  // antes que "jugo" y "bebida"
  { palabras: ['granizado', 'granizados', 'granizada', 'slushy'], dibujo: (nombre) => granizado(colorSegunFruta(nombre, '#e53935'), tamanoEnNombre(nombre) ?? 3) },
  { palabras: ['matcha'], dibujo: matcha },  // antes que "latte" y "te"
  { palabras: MARCAS_LATA.flatMap((marca) => marca.palabras), dibujo: lataDeMarca },
  { palabras: ['jugo', 'jugos', 'limonada', 'smoothie', 'batido'], dibujo: (nombre) => jugo(colorSegunFruta(nombre, '#ffa726')) },
  { palabras: ['expresso', 'espresso', 'expreso', 'ristretto'], dibujo: expresso },
  { palabras: ['capuccino', 'capuchino', 'cappuccino', 'mocaccino'], dibujo: capuccino },
  { palabras: ['latte', 'cortado', 'cafe con leche'], dibujo: latte },
  { palabras: ['americano'], dibujo: americano },
  { palabras: ['cafe'], dibujo: () => taza('#4e342e') },
  { palabras: ['te', 'infusion', 'agua de hierbas'], dibujo: () => taza('#c27c2c', { bolsita: true }) },
  { palabras: ['agua'], dibujo: (nombre) => (tienePalabra(nombre, 'con gas') ? botellaAgua('#00897b', true) : botellaAgua('#1565c0', false)) },
  { palabras: ['bebida', 'gaseosa', 'lata', 'energetica'], dibujo: () => lata('#e41e2b', '#ffffff') },
  { palabras: ['topping', 'toppings'], dibujo: toppings },  // al final: "Helado con toppings" es un helado
];

// Dibujo genérico de cada categoría, para cuando el nombre no dice nada conocido.
const DIBUJO_DE_CATEGORIA = {
  Comida: platoConCubiertos,
  Empanadas: () => empanada('#8d5a3b'),
  Papas: () => papas(6, 0.86),
  Dulces: cupcake,
  Bebidas: vasoBebida,
  'Jugos naturales': () => jugo('#ffa726'),
};

// "Churros con Manjar" → "churros con manjar" (sin tildes ni mayúsculas, para comparar fácil).
function normalizar(texto) {
  return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// ¿Aparece la palabra completa? ("te" calza con "Té verde", pero no con "Tomate").
function tienePalabra(texto, palabra) {
  return new RegExp(`(^|[^a-z])${palabra}([^a-z]|$)`).test(texto);
}

function tieneAlguna(texto, palabras) {
  return palabras.some((palabra) => tienePalabra(texto, palabra));
}

// Ícono de incidente "se cayó": plato inclinado, la comida cayendo y líneas de movimiento.
export function iconoSeCayo(tamano = 34) {
  return `
    <svg viewBox="0 0 32 32" width="${tamano}" height="${tamano}" aria-hidden="true">
      <!-- plato inclinado -->
      <g transform="rotate(-28 11 9)">
        <ellipse cx="11" cy="9" rx="10" ry="3.4" fill="#fff" stroke="#495057" stroke-width="1.8"/>
        <ellipse cx="11" cy="8.4" rx="5.5" ry="1.5" fill="#dee2e6"/>
      </g>
      <!-- hamburguesa cayendo, girada -->
      <g transform="rotate(35 21 21)">
        <path d="M14 19a7 4 0 0 1 14 0z" fill="#e8a33d" stroke="#8a5a16" stroke-width="1"/>
        <rect x="13.5" y="19" width="15" height="2" rx="1" fill="#40c057"/>
        <rect x="14" y="21" width="14" height="2.6" rx="1" fill="#7b3f1d"/>
        <path d="M14 23.6h14a2 2 0 0 1-2 2.4H16a2 2 0 0 1-2-2.4z" fill="#e8a33d" stroke="#8a5a16" stroke-width="1"/>
      </g>
      <!-- líneas de movimiento -->
      <path d="M26 3v5M30.5 7v5" stroke="#e8590c" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;
}

// Elige el dibujo de un producto: uno de la biblioteca según el nombre o el genérico de su
// categoría. Devuelve null solo si no calza nada (Caja usa un emoji).
export function dibujoProducto(producto) {
  const nombre = normalizar(producto.nombre ?? '');
  const encontrado = PALABRAS_CLAVE.find((regla) => (regla.si ? regla.si(nombre) : tieneAlguna(nombre, regla.palabras)));
  if (encontrado) return encontrado.dibujo(nombre);
  return DIBUJO_DE_CATEGORIA[producto.categoria]?.() ?? null;
}
