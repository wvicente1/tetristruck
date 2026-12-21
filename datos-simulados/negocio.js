// Datos de prueba del negocio: tipos de evento y cuánto cree el dueño que vende en cada uno.
// Responsable: Vicente (Persona 2).
//
// PROVISORIO: esto lo pregunta Ajustes en la configuración inicial (Simon). Mientras no exista,
// se usa este archivo. Campos propuestos por Vicente en el PR #5 (Simon puede cambiar los nombres).
//
// Cada tipo de evento tiene:
// - productos: los que se suelen vender en ese tipo. El Calendario los marca al crear el evento.
// - ventasMin y ventasMax: cuánto vende el dueño en total en UN evento de ese tipo, en pesos.
//   La sugerencia de carga lo reparte entre los productos según su popularidad (catalogo.js)
//   cuando hay menos de 3 eventos parecidos en el historial (CLAUDE.md, sección 5, paso 5).
// - rangos: (opcional) ventas mínimas y máximas de UN producto, en unidades, si el dueño las sabe.
//   Reemplazan a lo que sale de repartir el total.

export const negocio = {
  nombre: 'TetrisTruck de prueba',
  comuna: 'Ñuñoa',
  tiposEvento: [
    {
      nombre: 'Feria',
      ventasMin: 400000,
      ventasMax: 1100000,
      productos: [
        'completo-italiano', 'churrasco-italiano', 'hamburguesa', 'chacarero',
        'empanada-queso', 'empanada-mechada-queso', 'empanada-napolitana',
        'papas-medianas', 'papas-grandes', 'bebida-coca', 'bebida-coca-zero', 'bebida-sprite',
        'jugo-frutilla', 'jugo-naranja',
      ],
      rangos: {},
    },
    {
      nombre: 'Concierto',
      ventasMin: 500000,
      ventasMax: 950000,
      productos: [
        'completo-italiano', 'hamburguesa', 'churrasco-italiano', 'barros-luco',
        'papas-medianas', 'papas-grandes', 'bebida-coca', 'bebida-coca-zero',
        'bebida-red-bull', 'bebida-monster', 'bebida-agua-sin-gas',
      ],
      rangos: {},
    },
    {
      nombre: 'Evento privado',
      ventasMin: 230000,
      ventasMax: 380000,
      productos: [
        'churrasco-italiano', 'barros-jarpa', 'barros-luco', 'empanada-queso', 'empanada-napolitana',
        'papas-chicas', 'bebida-coca', 'bebida-agua-sin-gas', 'cafe', 'te', 'jugo-naranja',
      ],
      // Ejemplo de rango propio: el dueño sabe que en una oficina vende entre 10 y 30 cafés.
      rangos: { cafe: { min: 10, max: 30 } },
    },
  ],
};
