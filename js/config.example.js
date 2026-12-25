/* ==========================================================================
   OPTIGEST v3.0 — Modèle de configuration Firebase (côté client)
   Copiez ce fichier vers js/config.local.js (ignoré par Git) et collez
   la configuration Web de votre projet Firebase (optigest-app).
   Dès que apiKey et projectId sont renseignés, DEMO_MODE passe à false.
   NE JAMAIS mettre de clé secrète Gemini ou de clé privée serveur ici.
   ========================================================================== */

window.OPTIGEST_CONFIG = {
  DEMO_MODE: true,
  firebaseConfig: {
    apiKey: '',
    authDomain: 'optigest-app.firebaseapp.com',
    projectId: 'optigest-app',
    storageBucket: 'optigest-app.firebasestorage.app',
    messagingSenderId: '',
    appId: ''
  }
};
