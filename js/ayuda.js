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
    { pregunta: '¿Y si pagué otro precio?', respuesta: 'Al marcar una compra se anota el precio estimado. Toca su nombre para corregirlo.' },
  ],
  caja: [
    { pregunta: '¿Y si algo se agotó?', respuesta: 'Tócalo igual: queda anotado como pedido no atendido y mejora la próxima carga.' },
    { pregunta: '¿Qué es un incidente?', respuesta: 'Una pérdida grande, como una bandeja que se cayó. Se descuenta del stock y aparece en el cierre.' },
    { pregunta: '¿Y si la transferencia no llegó?', respuesta: 'Toca «No llegó»: la venta se anula y no se suma al cierre.' },
    { pregunta: '¿Cómo le dejo la Caja al equipo?', respuesta: 'Con el botón Atender: solo se ven Caja y Cocina.' },
  ],
  cocina: [
    { pregunta: '¿En qué orden se prepara?', respuesta: 'Por orden de llegada, venga de la ventanilla o de WhatsApp.' },
    { pregunta: '¿Qué significa «Espera 6 min»?', respuesta: 'Cuánto lleva esperando ese pedido. Se pone amarillo a los 5 minutos y rojo a los 10.' },
    { pregunta: '¿Qué son los programados?', respuesta: 'Pedidos de WhatsApp con hora de retiro. Entran solos a la cola unos minutos antes.' },
    { pregunta: '¿Para qué es el megáfono?', respuesta: 'El celular canta en voz alta los pedidos nuevos y los que están listos.' },
  ],
  cierre: [
    { pregunta: '¿Para qué cuento lo que sobró?', respuesta: 'Para saber qué se perdió y sugerirte mejor cuánto llevar la próxima vez.' },
    { pregunta: '¿Tengo que contar todo?', respuesta: 'No, solo lo perecible o caro. Ya viene escrito lo que debería quedar: cambia lo que sea distinto.' },
    { pregunta: '¿Cómo reviso los pagos con tarjeta?', respuesta: 'Compara el total de tarjeta con el cierre de tu terminal, como Redcompra o SumUp.' },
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
    { pregunta: '¿Tengo que escribir cuántas unidades vendo de cada producto?', respuesta: 'No. Si las dejas en blanco, la app reparte lo que vendes en total según cuánto se vende cada uno.' },
    { pregunta: '¿Para qué es la contraseña del dueño?', respuesta: 'Para que el equipo no salga de Caja y Cocina por accidente. No es seguridad de verdad: quien sepa usar las herramientas del navegador puede saltársela.' },
    { pregunta: '¿Y si olvido la contraseña del dueño?', respuesta: 'Toca «Olvidé mi contraseña» y confirma que eres tú con tu cuenta. Necesitas internet y tener la cuenta abierta.' },
    { pregunta: '¿Qué ve quien usa mi celular?', respuesta: 'Usa tu sesión. El botón Atender esconde las otras pantallas, pero no impide de verdad ver la contabilidad.' },
    { pregunta: '¿Puedo usar dos celulares a la vez?', respuesta: 'Sí. Lo que guardas en uno no borra lo del otro. Si cambian el mismo dato, queda lo último que se sube.' },
    { pregunta: '¿Y si no tengo internet?', respuesta: 'Los cambios quedan en el dispositivo y se suben cuando vuelve la señal con la app abierta.' },
  ],
};

// Cómo se llama cada pantalla para el dueño (los mismos nombres de app.js).
export const NOMBRES = {
  inicio: 'Inicio', calendario: 'Eventos', caja: 'Caja', cocina: 'Cocina', cierre: 'Cierre', menu: 'Menú',
  inventario: 'Inventario', contabilidad: 'Contabilidad', reportes: 'Reportes', ajustes: 'Ajustes',
};

export function abrirAyuda(pantalla, titulo) {
  abrirCuadro(titulo, `<dl>${AYUDA[pantalla].map(({ pregunta, respuesta }) => `<dt>${pregunta}</dt><dd>${respuesta}</dd>`).join('')}</dl>`);
}

// Cuadro con una explicación. Lo pueden usar las pantallas, ej.: por qué se sugiere llevar 46 completos.
// El título y el contenido se escriben como HTML: los datos del dueño tienen que venir con escaparHtml().
export function abrirCuadro(titulo, html) {
  const dialogo = document.getElementById('dialogo-ayuda');
  dialogo.innerHTML = `
    <div class="cabecera">
      <h2 id="titulo-ayuda">${titulo}</h2>
      <button type="button" class="boton-redondo" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button>
    </div>
    ${html}`;
  dialogo.showModal();
}

// Se cierra con la X, con Escape (lo hace el navegador) o tocando fuera del cuadro.
export function prepararAyuda() {
  const dialogo = document.getElementById('dialogo-ayuda');
  dialogo.addEventListener('click', (clic) => {
    if (clic.target === dialogo || clic.target.closest('[data-cerrar]')) dialogo.close();
  });
}
