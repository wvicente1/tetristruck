// Pestaña Ajustes.
// Responsable: Persona 1.
// Aquí irá: datos del negocio, cuenta del dueño, cambio entre modo dueño
// y modo operación, y ventas mín./máx. por tipo de evento.
//
// Por ahora también abre la Contabilidad (js/pestanas/contabilidad.js), hasta que tenga su propia
// pantalla en js/app.js (de Vicente).

import * as contabilidad from './contabilidad.js';

export function mostrar(contenedor) {
  contenedor.innerHTML = `
    <section class="tarjeta">
      <h2>Contabilidad</h2>
      <p class="texto-suave">Ganancia de cada evento, balance de cada mes, gastos y compras de insumos.</p>
      <button type="button" class="boton" data-abrir-contabilidad>Abrir contabilidad</button>
    </section>
    <section class="tarjeta">
      <h2>Negocio y cuenta</h2>
      <p class="texto-suave">Configuración del food truck y del modo dueño.</p>
      <span class="en-construccion">En construcción · Persona 1</span>
    </section>`;
  contenedor.querySelector('[data-abrir-contabilidad]').addEventListener('click', () => abrirContabilidad(contenedor));
}

// Dibuja la contabilidad en el mismo contenedor, con un botón para volver a Ajustes.
function abrirContabilidad(contenedor) {
  contenedor.innerHTML = `
    <button type="button" class="boton boton-secundario" data-volver-ajustes
      style="display: block; width: 100%; margin-bottom: var(--espacio);">← Volver a Ajustes</button>
    <div data-zona-contabilidad></div>`;
  contenedor.querySelector('[data-volver-ajustes]').addEventListener('click', () => {
    mostrar(contenedor);
    contenedor.scrollTop = 0;
  });
  contabilidad.mostrar(contenedor.querySelector('[data-zona-contabilidad]'));
}
