// Pestaña Menú.
// Responsable: Persona 1.
// Aquí irá: productos con su receta (recetas chilenas precargadas y editables)
// y su precio base.

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Productos y recetas</h2>
      <p class="texto-suave">Completo italiano, churrasco, empanadas y más.</p>
      <span class="en-construccion">En construcción · Persona 1</span>
    </section>`;
}
