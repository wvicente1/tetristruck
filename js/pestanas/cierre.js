// Pantalla Cierre de evento (no tiene botón en la barra; se llega con "#cierre").
// Responsable: Persona 3.
// Aquí irá: conteo de sobrante de insumos clave y su destino, cuadratura de caja
// y resumen del evento (ventas, merma, ganancia).

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Cerrar evento</h2>
      <p class="texto-suave">Conteo de sobrante, cuadratura de caja y resumen.</p>
      <span class="en-construccion">En construcción · Persona 3</span>
    </section>`;
}
