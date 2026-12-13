// Pestaña Caja (modo operación).
// Responsable: Persona 3.
// Aquí irá: venta rápida con descuento de stock por receta, pedidos de ventanilla
// y WhatsApp (ingresados a mano), medios de pago y demanda no atendida.

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Venta rápida</h2>
      <p class="texto-suave">Tomar pedidos y cobrar.</p>
      <span class="en-construccion">En construcción · Persona 3</span>
    </section>`;
}
