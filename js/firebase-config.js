// Configuración web de Firebase. Responsable: Persona 1 (Simon).
// SÍ se sube a Git (decisión de los tres, 27-12-2026): la recibe cualquiera que abre la app.
// Lo que protege los datos son las reglas (firestore.rules) y los dominios autorizados en Firebase.
// NUNCA poner aquí la clave de una cuenta de servicio ni contraseñas. Ver CLAUDE.md, sección 6.

export const firebaseConfig = {
  apiKey: 'AIzaSyBlzvQVSg_HgZzXDN4P4ecXS-A1w4e72QA',
  authDomain: 'tetristruck-prototipo.firebaseapp.com',
  projectId: 'tetristruck-prototipo',
  storageBucket: 'tetristruck-prototipo.firebasestorage.app',
  messagingSenderId: '27508913915',
  appId: '1:27508913915:web:8d3fb5ebb11e6a1480625e',
};
