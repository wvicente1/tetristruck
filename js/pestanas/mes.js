// Calendario de un mes. Lo usan Inicio y Eventos. Los estilos están en css/estilos.css (".mes").
// Responsable: Vicente (Persona 2).

import { diasDelMes } from '../logica/inicio.js';
import { escaparHtml } from './calendario-ayudantes.js';

// "2026-12" → "diciembre"
export const nombreDelMes = (mes) => new Date(`${mes}-15T12:00:00`).toLocaleDateString('es-CL', { month: 'long' });
export const conMayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

// "2026-12", 1 → "2027-01"
export function sumarMeses(mes, cuantos) {
  const [ano, numero] = mes.split('-').map(Number);
  return new Date(Date.UTC(ano, numero - 1 + cuantos, 1)).toISOString().slice(0, 7);
}

// "proximos": los eventos que vienen, en orden. Su día es un botón, con los atributos que entrega "alTocar(evento)".
// "pasados": su día queda gris. "conAviso(evento)": lleva un punto rojo porque hay que revisar su carga.
export function dibujarMes({ mes, hoy, proximos, pasados = [], conAviso, alTocar }) {
  const nombre = (evento) => `${evento.tipo} en ${evento.lugar}`;
  const casillas = diasDelMes(mes).map((dia) => {
    if (dia === null) return '<li></li>';
    const fecha = `${mes}-${String(dia).padStart(2, '0')}`;
    const esHoy = fecha === hoy ? 'hoy' : '';
    const delDia = proximos.filter((evento) => evento.fecha === fecha);
    if (delDia.length === 0) {
      const paso = pasados.filter((evento) => evento.fecha === fecha);
      return `<li class="${esHoy} ${paso.length ? 'paso-un-evento' : ''}" title="${escaparHtml(paso.map(nombre).join(' y '))}">${dia}</li>`;
    }
    const porRevisar = delDia.find(conAviso);
    const texto = escaparHtml(delDia.map(nombre).join(' y ') + (porRevisar ? '. Revisa la carga' : ''));
    const clases = `${delDia.includes(proximos[0]) ? 'siguiente' : ''} ${porRevisar ? 'con-aviso' : ''}`;
    return `<li><button type="button" class="${clases}" ${alTocar(porRevisar ?? delDia[0])} title="${texto}" aria-label="${dia}: ${texto}">${dia}</button></li>`;
  });
  return `
    <div class="mes-semana" aria-hidden="true">${[...'LMMJVSD'].map((letra) => `<span>${letra}</span>`).join('')}</div>
    <ol class="mes">${casillas.join('')}</ol>`;
}
