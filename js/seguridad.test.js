// Pruebas de seguridad de las pantallas. Se corren con: node --test
//
// Se guardan datos "envenenados": cada texto trae código escondido (CODIGO). Después se abre cada pantalla con
// un navegador de mentira que anota todo lo que se escribe como HTML. Si el código aparece sin escapar, falla:
// a ese dato le falta escaparHtml().

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const CODIGO = '"><img src=x onerror=alert(1)>';
const veneno = (campo) => `${campo}${CODIGO}`;

// ---------- Un navegador de mentira ----------

const escrito = [];   // todo lo que se escribió como HTML
const alTocar = [];   // lo que hace la pantalla abierta cuando se toca algo (pueden ser varias funciones)

// Un elemento que acepta cualquier cosa que se le pida.
function elemento() {
  const datos = { innerHTML: '', value: '', dataset: {}, style: {}, isConnected: true, open: false, hash: '' };
  const lista = { add() {}, remove() {}, toggle() {}, contains: () => false };
  return new Proxy(datos, {
    get(_, campo) {
      if (campo === 'classList') return lista;
      if (campo in datos) return datos[campo];
      if (campo === 'querySelectorAll' || campo === 'getClientRects') return () => [];
      if (['querySelector', 'closest', 'appendChild', 'cloneNode', 'getContext'].includes(campo)) return () => elemento();
      if (campo === 'getBoundingClientRect') return () => ({ top: 0, left: 0, width: 0, height: 0 });
      if (campo === 'addEventListener') return (tipo, funcion) => { if (tipo === 'click') alTocar.push(funcion); };
      if (campo === 'insertAdjacentHTML') return (_lugar, html) => { escrito.push(html); };
      if (typeof campo === 'symbol' || campo === 'then') return undefined;
      return () => undefined;
    },
    set(_, campo, valor) {
      if (campo === 'innerHTML') escrito.push(String(valor));
      datos[campo] = valor;
      return true;
    },
  });
}

const guardado = new Map();
Object.assign(globalThis, {
  localStorage: {
    getItem: (clave) => guardado.get(clave) ?? null,
    setItem: (clave, valor) => guardado.set(clave, String(valor)),
    removeItem: (clave) => guardado.delete(clave),
  },
  document: Object.assign(elemento(), { createElement: elemento, getElementById: elemento, body: elemento() }),
  location: { hash: '', search: '?simulador', href: 'http://localhost/', hostname: 'localhost' },
  CSS: { escape: (texto) => texto },
  matchMedia: () => ({ matches: true }),
  setInterval: () => 0,   // sin relojes: la prueba tiene que terminar
});
globalThis.window = Object.assign(elemento(), { matchMedia: globalThis.matchMedia, innerHeight: 800 });

// ---------- Datos envenenados ----------

const hoy = new Date();
const dia = (suma) => {
  const fecha = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + suma);
  return [fecha.getFullYear(), String(fecha.getMonth() + 1).padStart(2, '0'), String(fecha.getDate()).padStart(2, '0')].join('-');
};
const INSUMO = veneno('insumo-id');
const PRODUCTO = veneno('producto-id');

const menu = {
  insumos: [{
    id: INSUMO, nombre: veneno('insumo-nombre'), unidad: veneno('unidad'), costo: 100, clave: true, destino: 'proximo',
    duraDias: veneno('duraDias'), factorRendimiento: 1, compra: { nombre: veneno('compra-nombre'), cantidad: 10 },
  }],
  productos: [{
    id: PRODUCTO, nombre: veneno('producto-nombre'), categoria: veneno('categoria'), precioBase: 2000, popularidad: 'mucho',
    minutosPreparacion: 5, insumos: [{ insumoId: INSUMO, cantidad: 1 }],
  }],
};
const venta = (id, extra) => ({
  id: veneno(id), eventoId: 'x', hora: hoy.toISOString(), numero: 1, canal: 'whatsapp', nombre: veneno('cliente'),
  telefono: veneno('telefono'), retiro: null, items: [{ productoId: PRODUCTO, cantidad: 1, precio: 2000 }], total: 2000,
  medioPago: 'efectivo', pagado: true, verificada: true, listo: null, ...extra,
});
const ventas = [
  venta('por-pagar', { medioPago: null, pagado: false }), venta('transferencia', { medioPago: 'transferencia', verificada: false }),
  venta('lista', { listo: hoy.toISOString() }), venta('con-retiro', { retiro: '23:59' }),
];
const incidentes = [{ id: 'i', eventoId: 'x', insumoId: INSUMO, cantidad: 1, motivo: veneno('motivo'), hora: hoy.toISOString() }];
const evento = (id, extra) => ({
  id: veneno(id), tipo: veneno('tipo'), lugar: veneno('lugar'), fecha: dia(0), horaInicio: '00:00', horaFin: '15:59',
  asistencia: veneno('asistencia'), estado: 'planificado', productos: [{ productoId: PRODUCTO, precio: 2000 }],
  carga: {
    productos: [{ productoId: PRODUCTO, sugerido: 5, elegido: 5 }], sugerida: [], elegida: [{ insumoId: INSUMO, cantidad: 5 }],
  },
  compras: [false, true].map((comprado) => ({
    insumoId: INSUMO, unidadesDeCompra: 1, cantidad: 10, costoEstimado: 1000, comprado, precio: comprado ? 1000 : null, fecha: dia(0),
  })),
  ...extra,
});
const cierre = {
  totalVendido: 2000, costoVendido: 100, costoMermas: 50, ganancia: 1850, efectivoEsperado: 0, efectivoContado: 0, diferencia: 0,
  sencilloInicial: 0, transferenciasPendientes: 0, totales: { efectivo: 2000, tarjeta: 0, transferencia: 0 },
  mermas: [{ insumoId: INSUMO, nombre: veneno('merma-nombre'), unidad: veneno('merma-unidad'), operacional: 1, botado: 1, costoMerma: 50, vendido: 5 }],
  porProducto: [{ productoId: 'borrado', nombre: veneno('producto-borrado'), unidades: 1, vendido: 9000000, costo: 2, ganancia: 8999998 }],
  vuelveABodega: [{ insumoId: INSUMO, cantidad: 1 }], noAtendidos: [], agotamientos: {}, incidentes,
};
const PROXIMO = evento('proximo', { fecha: dia(2) });
const CERRADO = veneno('cerrado');
const SIN_CARGA = evento('sin-carga', { fecha: dia(4), lugar: veneno('sin-lugar'), carga: undefined, compras: undefined });

guardado.set('tetristruck-menu', JSON.stringify(menu));
guardado.set('tetristruck-bodega-prueba', JSON.stringify({ [INSUMO]: 3 }));
guardado.set('tetristruck-negocio', JSON.stringify({
  nombre: veneno('negocio'), comuna: veneno('comuna'),
  tiposEvento: [{ nombre: veneno('tipo'), ventasMin: 1000, ventasMax: 2000, productos: [PRODUCTO], rangos: {} }],
}));
guardado.set('tetristruck-contabilidad', JSON.stringify({
  gastos: [{ id: veneno('gasto'), monto: 1, fecha: dia(0), categoria: 'Otros', descripcion: veneno('descripcion'), pagadoPor: veneno('pagadoPor'), eventoId: null }],
  compras: [], ventas: [], estados: {}, mostrarEjemplo: true,
}));
guardado.set('tetristruck-eventos', JSON.stringify([
  PROXIMO,
  evento('cerrado', { fecha: dia(-3), estado: 'cerrado', ventas, cierre }),
  evento('en-curso', {
    estado: 'en-curso', ventas, stockInicial: { [INSUMO]: 50 }, cargaConfirmadaEn: hoy.toISOString(),
    enCurso: { sencilloInicial: 0, ultimoNumero: 4, noAtendidos: [], agotamientos: {}, incidentes },
  }),
]));

// ---------- Las pantallas ----------

const espera = () => new Promise((listo) => { setTimeout(listo, 20); });

// Abre una pantalla y devuelve todo el HTML que escribió.
async function abrir(nombre) {
  const { mostrar } = await import(`./pestanas/${nombre}.js`);
  escrito.length = 0;
  alTocar.length = 0;
  location.hash = `#${nombre}`;
  await mostrar(elemento());
  await espera();
  return escrito.join('\n');
}

// Toca un botón de la pantalla abierta (ej.: para abrir un formulario) y devuelve el HTML que se escribió.
async function tocar(dataset) {
  const boton = Object.assign(elemento(), { dataset });
  // Como en el navegador: closest('button[data-carga]') solo encuentra el botón si tiene ese dato.
  const enCamello = (dato) => dato.replace(/-(\w)/g, (_, letra) => letra.toUpperCase());
  const closest = (buscado) => {
    const dato = /\[data-([\w-]+)/.exec(buscado)?.[1];
    return !dato || enCamello(dato) in dataset ? boton : null;
  };
  escrito.length = 0;
  const evento = { target: Object.assign(elemento(), { dataset, closest, matches: () => false }), preventDefault() {} };
  for (const funcion of [...alTocar]) await funcion(evento);
  await espera();
  return escrito.join('\n');
}

function revisar(html, ...debeMostrar) {
  for (const texto of debeMostrar) assert.ok(html.includes(texto), `no se dibujó "${texto}": la prueba no estaría revisando nada`);
  const lugar = html.indexOf(CODIGO);
  assert.equal(lugar, -1, `falta escaparHtml cerca de: …${html.slice(Math.max(0, lugar - 160), lugar + CODIGO.length)}`);
}

test('Inicio, Menú, Inventario, Reportes, Contabilidad y Ajustes no ejecutan código guardado', async () => {
  revisar(await abrir('inicio'), 'lugar&quot;', 'en-curso&quot;', 'insumo-nombre&quot;', 'producto-borrado&quot;');
  revisar(await abrir('menu'), 'producto-nombre&quot;', 'producto-id&quot;');
  revisar(await abrir('inventario'), 'insumo-nombre&quot;', 'unidad&quot;');
  revisar(await abrir('reportes'), 'producto-borrado&quot;', 'lugar&quot;');
  revisar(await tocar({ accion: 'abrir', id: CERRADO }), 'merma-unidad&quot;', 'merma-nombre&quot;', 'asistencia&quot;');
  revisar(await abrir('contabilidad'), 'descripcion&quot;');
  revisar(await abrir('ajustes'), 'negocio&quot;');
});

test('Calendario, sugerencia de carga y compras no ejecutan código guardado', async () => {
  const { abrirEnCalendario } = await import('./pestanas/calendario.js');
  revisar(await abrir('calendario'), 'proximo&quot;', 'lugar&quot;');
  abrirEnCalendario('carga', PROXIMO.id);
  revisar(await abrir('calendario'), 'asistencia&quot;', 'producto-nombre&quot;', 'insumo-nombre&quot;', 'compra-nombre&quot;');
  revisar(await tocar({ carga: 'insumos' }), 'Necesitas', 'unidad&quot;', 'compra-nombre&quot;');
  revisar(await tocar({ carga: 'porque', id: PRODUCTO }), 'producto-nombre&quot;');
  revisar(await tocar({ compras: 'abrir', indice: '0' }), 'unidad&quot;');
  revisar(await tocar({ compras: 'abrir', indice: '1' }), 'unidad&quot;');
});

test('los formularios no ejecutan código guardado', async () => {
  await abrir('inventario');
  revisar(await tocar({ accion: 'ir-a', vista: 'bodega' }), 'insumo-nombre&quot;', 'unidad&quot;');
  revisar(await tocar({ accion: 'ir-a', vista: 'carga' }), 'insumo-nombre&quot;', 'lugar&quot;');
  revisar(await tocar({ accion: 'editar', id: INSUMO }), 'insumo-nombre&quot;', 'duraDias&quot;');
  await abrir('menu');
  revisar(await tocar({ accion: 'editar', id: PRODUCTO }), 'producto-nombre&quot;', 'categoria&quot;');
  await abrir('ajustes');
  revisar(await tocar({ accion: 'editar-tipo', indice: '0' }), 'tipo&quot;', 'producto-id&quot;');
  await abrir('contabilidad');
  revisar(await tocar({ accion: 'ver-evento', id: CERRADO }), 'lugar&quot;');
  revisar(await tocar({ accion: 'nueva-compra' }), 'insumo-nombre&quot;', 'unidad&quot;');
  revisar(await tocar({ accion: 'editar-gasto', id: veneno('gasto') }), 'descripcion&quot;', 'pagadoPor&quot;');
  await abrir('calendario');
  revisar(await tocar({ accion: 'editar', id: PROXIMO.id }), 'lugar&quot;', 'producto-id&quot;');
});

test('un enlace a Inventario abre la carga de ese evento, nunca la de otro', async () => {
  const { pedirVista } = await import('./pestanas/inventario.js');
  pedirVista('carga', PROXIMO.id);
  revisar(await abrir('inventario'), 'Marca lo que sube', 'proximo&quot;');
  // Sin carga: se dice que falta elegirla, en vez de abrir la de otro evento (PR #73).
  guardado.set('tetristruck-eventos', JSON.stringify([...JSON.parse(guardado.get('tetristruck-eventos')), SIN_CARGA]));
  pedirVista('carga', SIN_CARGA.id);
  const sinCarga = await abrir('inventario');
  revisar(sinCarga, 'Primero elige cuánto llevar', 'sin-lugar&quot;');
  assert.ok(!sinCarga.includes('Marca lo que sube'));
  pedirVista('carga', 'borrado-en-otro-celular');
  revisar(await abrir('inventario'), 'Ese evento ya no existe');
  const otraVez = await abrir('inventario');   // el pedido se atiende una sola vez
  assert.ok(!otraVez.includes('Marca lo que sube'));
});

test('Caja, Cocina y Cierre no ejecutan código guardado', async () => {
  revisar(await abrir('caja'), 'producto-id&quot;', 'por-pagar&quot;', 'cliente&quot;');
  revisar(await abrir('cocina'), 'lista&quot;', 'cliente&quot;');
  revisar(await abrir('cierre'), 'insumo-id&quot;', 'duraDias&quot;');
  const { cajaEvento } = await import('./pestanas/evento-en-curso.js');
  Object.assign(cajaEvento, { cerrado: true, cierre });
  revisar(await abrir('cierre'), 'motivo&quot;', 'merma-nombre&quot;');
});

test('Caja, Calendario e Inicio no ejecutan código escondido en las horas de un evento', async () => {
  const { empezarNuevoEvento } = await import('./pestanas/evento-en-curso.js');
  const conHoras = (id, extra) => evento(id, { horaInicio: veneno('00:00'), horaFin: veneno('23:59'), ...extra });
  const guardar = (...eventos) => guardado.set('tetristruck-eventos', JSON.stringify(eventos));

  empezarNuevoEvento();
  guardar(conHoras('uno'), conHoras('dos'));   // con dos eventos, Caja muestra las entradas para elegir
  revisar(await abrir('caja'), '¿Qué evento vas a atender?', 'dos&quot;', '23:59&quot;');
  revisar(await abrir('inicio'), '23:59&quot;');
  revisar(await abrir('calendario'), '23:59&quot;');

  guardar(conHoras('tres', { estado: 'en-curso', ventas, enCurso: { sencilloInicial: 0, ultimoNumero: 4, noAtendidos: [], agotamientos: {}, incidentes } }));
  revisar(await abrir('caja'), 'en curso hasta las', '23:59&quot;');
});

// ---------- firestore.rules ----------

test('las reglas dejan escribir en todos los documentos que usa la app, y en ningún otro', async () => {
  const { RUTAS, EVENTOS } = await import('./logica/cuenta.js');
  const reglas = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  const permitidos = [...reglas.matchAll(/match \/negocios\/\{negocioId\}\/(\w+)\/\{\w+\} \{([^}]*)\}/g)].flatMap(([, carpeta, bloque]) => {
    assert.match(bloque, /allow read: if esElDueno\(negocioId\);/);
    assert.match(bloque, /allow create, update: if esElDueno\(negocioId\) && [^;]*tieneLaForma\(\);/);
    const partes = bloque.match(/parte in \[([^\]]*)\]/)?.[1];
    return partes ? partes.match(/\w+/g).map((parte) => `${carpeta}/${parte}`) : [carpeta];
  });
  assert.deepEqual(permitidos.sort(), [...Object.values(RUTAS), EVENTOS].sort());
  assert.doesNotMatch(reglas, /if true|\*\*|allow write|delete/, 'nada abierto, y la app nunca borra documentos');
});

// ---------- index.html ----------

test('la CSP solo deja ejecutar código de la app y de Google, y conectarse a la cuenta', () => {
  const pagina = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const politica = pagina.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(politica, 'falta la CSP en index.html');
  const reglas = Object.fromEntries(politica.split(';').map((regla) => regla.trim().split(' ')).map(([nombre, ...valores]) => [nombre, valores]));
  assert.deepEqual(reglas['script-src'], ["'self'", 'https://www.gstatic.com/firebasejs/', 'https://apis.google.com']);
  assert.deepEqual(reglas['connect-src'], ["'self'", 'https://*.googleapis.com']);
  assert.ok(reglas['img-src'].includes('https://www.google.com/images/cleardot.gif'), 'Firestore la usa para saber si volvió la señal');
  for (const regla of ['object-src', 'base-uri', 'form-action']) assert.deepEqual(reglas[regla], ["'none'"]);
  assert.ok(pagina.indexOf('Content-Security-Policy') < pagina.indexOf('<script'), 'la CSP va antes que los scripts');
});

test('no hay código escrito dentro del HTML: la CSP no lo dejaría funcionar', () => {
  const carpeta = new URL('./pestanas/', import.meta.url);
  const archivos = readdirSync(carpeta).filter((nombre) => nombre.endsWith('.js') && !nombre.endsWith('.test.js'));
  for (const archivo of [...archivos.map((nombre) => new URL(nombre, carpeta)), new URL('../index.html', import.meta.url)]) {
    assert.doesNotMatch(readFileSync(archivo, 'utf8'), /<[a-z]+[^>]*\son[a-z]+=["']|<script>|javascript:/i, String(archivo));
  }
});
