// EJEMPLO de la configuración de Firebase, con valores de mentira. Este archivo sí va en Git.
// Responsable: Persona 1 (Simon).
//
// Para usar Firebase en tu computador:
// 1. Copia este archivo en la misma carpeta (js/) con el nombre  firebase-config.js
// 2. Reemplaza los valores por los que te pase Simon por privado (o los de la consola de Firebase:
//    Configuración del proyecto → Tus apps → SDK → Configuración).
// 3. Recarga la app y entra a Ajustes → Cuenta del dueño.
//
// firebase-config.js está en .gitignore: NO se sube al repositorio.
// Sin ese archivo la app funciona igual, con los datos guardados en el navegador.

export const firebaseConfig = {
  apiKey: 'valor-de-mentira',
  authDomain: 'proyecto-de-ejemplo.firebaseapp.com',
  projectId: 'proyecto-de-ejemplo',
  storageBucket: 'proyecto-de-ejemplo.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000000000',
};
