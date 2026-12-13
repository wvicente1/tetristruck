// Sugerencia de carga por evento (modelo newsvendor). Solo cálculos, sin pantalla.
// Responsable: Persona 2.
//
// Pasos (ver sección 5 del CLAUDE.md):
// 1. Buscar eventos similares y normalizar a ventas por hora.
// 2. Demanda real = vendido + no atendidos + estimación desde la hora de agotamiento.
// 3. Cu = precio del evento − costo de insumos; Co = costo de lo que se pierde si sobra.
// 4. Fracción crítica = Cu / (Cu + Co) → cuantil empírico de la demanda.
// 5. Con menos de 3 eventos similares: usar el rango mín.–máx. del dueño.
// 6. Pasar a insumos con la receta, redondear a la unidad de compra y restar bodega.
