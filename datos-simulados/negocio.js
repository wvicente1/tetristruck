// Datos de prueba del negocio: tipos de evento y lo que el dueño cree que vende en cada uno.
// Responsable: Vicente (Persona 2).
//
// PROVISORIO: esto lo pregunta Ajustes en la configuración inicial (Simon). Mientras no exista,
// se usa este archivo.
//
// rangos: ventas mínimas y máximas de cada producto en UN evento de ese tipo (en unidades),
// según el dueño. La sugerencia de carga los usa cuando hay menos de 3 eventos parecidos
// en el historial (CLAUDE.md, sección 5).                     (propuesto por Vicente: por producto)

export const negocio = {
  nombre: 'TetrisTruck de prueba',
  comuna: 'Ñuñoa',
  tiposEvento: [
    {
      nombre: 'Feria',
      rangos: {
        'completo-italiano': { min: 20, max: 60 },
        'churrasco-italiano': { min: 10, max: 30 },
        hamburguesa: { min: 15, max: 45 },
        chacarero: { min: 10, max: 25 },
        'empanada-queso': { min: 15, max: 45 },
        'empanada-mechada-queso': { min: 10, max: 30 },
        'empanada-napolitana': { min: 10, max: 25 },
        'papas-medianas': { min: 15, max: 45 },
        'papas-grandes': { min: 10, max: 25 },
        'bebida-coca': { min: 20, max: 50 },
        'bebida-coca-zero': { min: 10, max: 30 },
        'bebida-sprite': { min: 10, max: 25 },
        'jugo-frutilla': { min: 10, max: 30 },
        'jugo-naranja': { min: 10, max: 25 },
      },
    },
    {
      nombre: 'Concierto',
      rangos: {
        'completo-italiano': { min: 20, max: 50 },
        hamburguesa: { min: 15, max: 45 },
        'churrasco-italiano': { min: 10, max: 25 },
        'barros-luco': { min: 5, max: 20 },
        'papas-medianas': { min: 15, max: 35 },
        'papas-grandes': { min: 10, max: 25 },
        'bebida-coca': { min: 15, max: 45 },
        'bebida-coca-zero': { min: 10, max: 25 },
        'bebida-red-bull': { min: 5, max: 20 },
        'bebida-monster': { min: 5, max: 15 },
        'bebida-agua-sin-gas': { min: 10, max: 25 },
      },
    },
    {
      nombre: 'Evento privado',
      rangos: {
        'churrasco-italiano': { min: 10, max: 30 },
        'barros-jarpa': { min: 10, max: 25 },
        'barros-luco': { min: 10, max: 25 },
        'empanada-queso': { min: 10, max: 30 },
        'empanada-napolitana': { min: 10, max: 25 },
        'papas-chicas': { min: 10, max: 25 },
        'bebida-coca': { min: 10, max: 25 },
        'bebida-agua-sin-gas': { min: 10, max: 25 },
        cafe: { min: 10, max: 30 },
        te: { min: 5, max: 15 },
        'jugo-naranja': { min: 10, max: 25 },
      },
    },
  ],
};
