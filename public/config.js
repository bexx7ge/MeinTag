/* MeinTag – Einstellungen für die Familien-Verbindung.
   Leer lassen = die App läuft nur auf diesem Gerät, mit einer Beispiel-Familie.
   Ausfüllen nach Anleitung in docs/EINRICHTUNG.md (Firebase-Konsole → Projekteinstellungen → Web-App). */
self.APP_CONFIG = {
  firebase: null,
  // firebase: { apiKey: "…", authDomain: "…", projectId: "…", storageBucket: "…", messagingSenderId: "…", appId: "…" },
  vapidKey: "" // Firebase-Konsole → Projekteinstellungen → Cloud Messaging → Web-Push-Zertifikate → Schlüsselpaar
};
