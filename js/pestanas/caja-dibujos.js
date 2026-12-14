// Dibujos (SVG) de los productos de Caja. Responsable: Persona 3 (Matias).
// Son dibujos hechos en código: no pesan, funcionan sin internet y no tienen derechos de autor.
// Más adelante el dueño podrá subir fotos propias de sus productos desde Menú.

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

const DIBUJOS = {
  'completo-italiano': completo,
  'churrasco-italiano': () => sandwich(['mayo', 'palta', 'tomate', 'carne']),
  chacarero: () => sandwich(['mayo', 'porotos', 'tomate', 'carne']),
  'barros-luco': () => sandwich(['queso', 'carne']),
  'barros-jarpa': () => sandwich(['queso', 'jamon', 'jamon']),
  hamburguesa: () => sandwich(['lechuga', 'tomate', 'queso', 'hamburguesa'], { sesamo: true }),

  'empanada-queso': () => empanada('#ffd54f'),
  'empanada-mechada-queso': () => empanada('#8d5a3b'),
  'empanada-napolitana': () => empanada('#e53935'),

  'papas-chicas': () => papas(4, 0.72),
  'papas-medianas': () => papas(6, 0.86),
  'papas-grandes': () => papas(9, 1),

  'bebida-coca': () => lata('#e41e2b', '#ffffff'),
  'bebida-coca-zero': () => lata('#1a1a1a', '#e41e2b'),
  'bebida-sprite': () => lata('#0f8a3c', '#d6e84a'),
  'bebida-sprite-zero': () => lata('#1a1a1a', '#0f8a3c'),
  'bebida-fanta': () => lata('#f57c00', '#1e40af'),
  'bebida-kem': () => lata('#ffd600', '#2e7d32'),
  'bebida-pap': () => lata('#f5c400', '#ffffff'),
  'bebida-red-bull': () => lata('#1f3d8f', '#c0c6cf', { delgada: true }),
  'bebida-monster': () => lata('#111111', '#7ed321', { delgada: true }),
  'bebida-agua-sin-gas': () => botellaAgua('#1565c0', false),
  'bebida-agua-con-gas': () => botellaAgua('#00897b', true),
  te: () => taza('#c27c2c', { bolsita: true }),
  cafe: () => taza('#4e342e'),

  'jugo-frambuesa': () => jugo('#c2185b'),
  'jugo-frutilla': () => jugo('#ef3e4a'),
  'jugo-naranja': () => jugo('#fb8c00'),
  'jugo-mango': () => jugo('#ffb300'),
  'jugo-pina': () => jugo('#fdd835'),
};

// Devuelve el dibujo del producto, o null si no tiene (entonces Caja usa un emoji).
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

export function dibujoProducto(productoId) {
  return DIBUJOS[productoId]?.() ?? null;
}
