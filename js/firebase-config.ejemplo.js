// EJEMPLO de la configuración de Firebase, con valores de mentira.
// Responsable: Persona 1 (Simon).
//
// La configuración de TetrisTruck ya viene en js/firebase-config.js, que sí se sube al repositorio
// (decisión de los tres, 27-12-2026). No hay que copiar nada para usar la app.
//
// Este ejemplo sirve solo para conectar otro proyecto de Firebase:
// 1. Reemplaza los valores de js/firebase-config.js por los de la consola de Firebase
//    (Configuración del proyecto → Tus apps → SDK → Configuración).
// 2. Recarga la app y entra a Ajustes → Cuenta del dueño.
//
// Sin js/firebase-config.js la app funciona igual, con los datos guardados en el navegador.

export const firebaseConfig = {
  apiKey: 'valor-de-mentira',
  authDomain: 'proyecto-de-ejemplo.firebaseapp.com',
  projectId: 'proyecto-de-ejemplo',
  storageBucket: 'proyecto-de-ejemplo.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000000000',
};
