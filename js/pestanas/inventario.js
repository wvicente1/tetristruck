// Pestaña Inventario.
// Responsable: Persona 1.
// Aquí irá: insumos y stock en bodega, compras (marcar comprado + precio)
// y el checklist de carga del camión (stock inicial del evento).

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Insumos y bodega</h2>
      <p class="texto-suave">Stock, compras y carga del camión.</p>
      <span class="en-construccion">En construcción · Persona 1</span>
    </section>`;
}
