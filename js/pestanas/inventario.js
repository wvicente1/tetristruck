// Pestaña Inventario.
// Responsable: Persona 1.
// Aquí irá: insumos y stock en bodega, y el checklist para confirmar la carga
// del camión (stock inicial del evento). Las compras van en Calendario.

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Insumos y bodega</h2>
      <p class="texto-suave">Stock en bodega y carga del camión.</p>
      <span class="en-construccion">En construcción · Persona 1</span>
    </section>`;
}
