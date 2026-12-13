// Pestaña Cocina (modo operación).
// Responsable: Persona 3.
// Aquí irá: una sola cola FIFO de pedidos (ventanilla y WhatsApp) con canal,
// nombre, hora de retiro y estado de pago; botón para marcar listo.

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Cola de pedidos</h2>
      <p class="texto-suave">Pedidos en orden de llegada.</p>
      <span class="en-construccion">En construcción · Persona 3</span>
    </section>`;
}
