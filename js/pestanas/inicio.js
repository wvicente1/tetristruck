// Pestaña Inicio.
// Responsable: Persona 2.
// Aquí irá: próximo evento, alertas (ej. insumos por agotarse) y accesos rápidos
// al ciclo del evento. Por ahora es un esqueleto.

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Ciclo del evento</h2>
      <ol>
        <li><a href="#calendario">Planificar</a></li>
        <li><a href="#inventario">Comprar</a></li>
        <li><a href="#inventario">Cargar</a></li>
        <li><a href="#caja">Operar</a></li>
        <li><a href="#cierre">Cerrar</a></li>
        <li><a href="#reportes">Aprender</a></li>
      </ol>
    </section>
    <section class="tarjeta">
      <h2>Próximo evento</h2>
      <p class="texto-suave">Resumen del próximo evento y alertas.</p>
      <span class="en-construccion">En construcción · Persona 2</span>
    </section>`;
}
