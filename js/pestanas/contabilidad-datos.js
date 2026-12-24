// Leer y guardar los datos de la contabilidad: gastos, compras, ventas anotadas a mano y estados.
// Responsable: Persona 1 (Simon).
//
// Mientras no haya Firebase, se guardan en el navegador (localStorage) como
//   { gastos, compras, ventas, estados, mostrarEjemplo }
// - estados: { eventoId: 'abierto' | 'cerrado' } (el estado de cada evento en la contabilidad)
// - mostrarEjemplo: si se muestran los 15 eventos simulados (parte apagado)
// Cuando llegue Firebase, solo se cambia este archivo. Los campos de cada lista están en
// js/logica/contabilidad.js.
//
// OJO: por ahora estos datos viven solo en este navegador. Por eso existe "Descargar respaldo".

const CLAVE_CONTABILIDAD = 'tetristruck-contabilidad';

export function contabilidadVacia() {
  return { gastos: [], compras: [], ventas: [], estados: {}, mostrarEjemplo: false };
}

function esObjeto(valor) {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

export async function leerContabilidad() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_CONTABILIDAD));
    if (Array.isArray(guardado?.gastos) && Array.isArray(guardado?.compras) && Array.isArray(guardado?.ventas)) {
      return {
        gastos: guardado.gastos,
        compras: guardado.compras,
        ventas: guardado.ventas,
        estados: esObjeto(guardado.estados) ? guardado.estados : {},
        mostrarEjemplo: guardado.mostrarEjemplo === true,
      };
    }
  } catch {
    // dato dañado: se parte vacío
  }
  return contabilidadVacia();
}

export async function guardarContabilidad(datos) {
  const { gastos, compras, ventas, estados, mostrarEjemplo } = datos;
  localStorage.setItem(CLAVE_CONTABILIDAD, JSON.stringify({ gastos, compras, ventas, estados, mostrarEjemplo }));
}

// Id nuevo y único, p. ej. "gasto-lq3x9k2a-4f7h".
export function crearId(prefijo) {
  return `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// Texto del archivo de respaldo (JSON legible). El archivo descargado nunca va al repositorio.
export function textoRespaldo(datos, ahora = new Date()) {
  return JSON.stringify({ app: 'TetrisTruck', tipo: 'respaldo-contabilidad', fecha: ahora.toISOString(), datos }, null, 2);
}
