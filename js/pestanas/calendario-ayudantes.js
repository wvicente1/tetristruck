// Ayudantes de pantalla que usan el Calendario y la sugerencia de carga.
// Responsable: Vicente (Persona 2).

// 9990 → "$9.990"; -36000 → "−$36.000"
export function formatoPesos(monto) {
  const redondeado = Math.round(monto);
  return `${redondeado < 0 ? '−' : ''}$${Math.abs(redondeado).toLocaleString('es-CL')}`;
}

// 6512, "g" → "6.512 g"
export function formatoCantidad(cantidad, unidad) {
  return `${Math.round(cantidad).toLocaleString('es-CL')} ${unidad}`;
}

// 0.8615 → "86 %"
export function formatoPorcentaje(fraccion) {
  return `${Math.round(fraccion * 100)} %`;
}

// Evita que un texto escrito por el usuario (ej: el lugar) se lea como HTML.
export function escaparHtml(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (letra) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[letra]));
}

// "2027-01-09" → { dia: '9', mes: 'ene', semana: 'sáb' }
export function partesDeFecha(fecha) {
  const dia = new Date(`${fecha}T12:00:00`);
  const parte = (opciones) => dia.toLocaleDateString('es-CL', opciones).replace('.', '');
  return { dia: String(dia.getDate()), mes: parte({ month: 'short' }), semana: parte({ weekday: 'short' }) };
}

// "2.800" o "2800" → 2800. Si no hay números, NaN.
export function leerNumero(texto) {
  const soloNumeros = String(texto).replace(/\D/g, '');
  return soloNumeros ? Number(soloNumeros) : NaN;
}

// Deja solo un número entero sin signos mientras se escribe:
// "-5" → "5", "000222" → "222", "2.800" → "2800", "00" → "0".
export function limpiarEntero(texto) {
  return String(texto ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

// Por qué hay que revisar la carga de un evento (ver porQueRevisarCarga en js/logica/reservas.js).
export const TEXTO_REVISAR = {
  cambio: 'Cambiaron los productos del evento',
  'no-alcanza': 'La bodega ya no alcanza',
};
