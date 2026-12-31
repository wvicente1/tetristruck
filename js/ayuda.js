// Ayuda de cada pantalla: se abre con el botón "?" que está al lado del título.
// Archivo compartido: lo cambia Vicente (Persona 2).
//
// Las explicaciones van aquí y no repartidas por las pantallas, para que la app se vea ordenada.
// Para agregar una: sumar { pregunta, respuesta } a la pantalla que corresponde. Respuestas de una o dos frases.

import { icono } from './iconos.js';

export const AYUDA = {
  inicio: [
    { pregunta: '¿Qué veo aquí?', respuesta: 'Lo más importante de tu negocio. Toca una tarjeta para abrir ese apartado.' },
    { pregunta: '¿Qué descuenta la ganancia?', respuesta: 'El costo de los insumos y las mermas. Los permisos, el gas y los sueldos se descuentan en Contabilidad.' },
    { pregunta: '¿Qué es la merma?', respuesta: 'Lo que compraste y se perdió: sobró y se botó, o se gastó de más.' },
    { pregunta: '¿Qué son los eventos de ejemplo?', respuesta: 'Eventos inventados, para mostrar cómo funciona la app mientras cierras los tuyos.' },
  ],
  calendario: [
    { pregunta: '¿Cómo sabe la app cuánto llevar?', respuesta: 'Mira tus eventos parecidos: qué se vendió, qué se agotó y cuánto pierdes si sobra.' },
    { pregunta: '¿Tengo que seguir la sugerencia?', respuesta: 'No. Puedes cambiar las cantidades. La app guarda lo sugerido y lo que elegiste.' },
  ],
  caja: [
    { pregunta: '¿Y si algo se agotó?', respuesta: 'Tócalo igual: queda anotado como pedido no atendido y mejora la próxima carga.' },
    { pregunta: '¿Cómo le dejo la Caja al equipo?', respuesta: 'Con el botón Atender: solo se ven Caja y Cocina.' },
  ],
  cocina: [
    { pregunta: '¿En qué orden se prepara?', respuesta: 'Por orden de llegada, venga de la ventanilla o de WhatsApp.' },
  ],
  cierre: [
    { pregunta: '¿Para qué cuento lo que sobró?', respuesta: 'Para saber qué se perdió y sugerirte mejor cuánto llevar la próxima vez.' },
  ],
  inventario: [
    { pregunta: '¿Qué es cargar el camión?', respuesta: 'Confirmar lo que sube. Con eso la app sabe cuándo se agota algo y cuánto se perdió.' },
  ],
  menu: [
    { pregunta: '¿Qué es lo que «queda»?', respuesta: 'La parte del precio que ganas, después de pagar los insumos.' },
  ],
  reportes: [
    { pregunta: '¿De dónde salen los datos?', respuesta: 'De los eventos que cerraste en Caja y de los de ejemplo, que aparecen marcados.' },
  ],
  contabilidad: [
    { pregunta: '¿Por qué el balance puede ser menor que la ganancia?', respuesta: 'Porque las compras se descuentan completas en el mes en que se pagan, aunque parte siga en tu bodega.' },
  ],
  ajustes: [
    { pregunta: '¿Para qué son los tipos de evento?', respuesta: 'Para comparar ferias con ferias y conciertos con conciertos al sugerirte cuánto llevar.' },
  ],
};

export function abrirAyuda(pantalla, titulo) {
  const dialogo = document.getElementById('dialogo-ayuda');
  dialogo.innerHTML = `
    <div class="cabecera">
      <h2 id="titulo-ayuda">${titulo}</h2>
      <button type="button" class="boton-redondo" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button>
    </div>
    <dl>${AYUDA[pantalla].map(({ pregunta, respuesta }) => `<dt>${pregunta}</dt><dd>${respuesta}</dd>`).join('')}</dl>`;
  dialogo.showModal();
}

// Se cierra con la X, con Escape (lo hace el navegador) o tocando fuera del cuadro.
export function prepararAyuda() {
  const dialogo = document.getElementById('dialogo-ayuda');
  dialogo.addEventListener('click', (clic) => {
    if (clic.target === dialogo || clic.target.closest('[data-cerrar]')) dialogo.close();
  });
}
