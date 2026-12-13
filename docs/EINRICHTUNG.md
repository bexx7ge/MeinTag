# MeinTag einrichten

Dauer: etwa 30–45 Minuten, einmalig. Danach veröffentlicht GitHub jede Änderung automatisch.

## 1. Firebase-Projekt anlegen

1. https://console.firebase.google.com → **Projekt hinzufügen** → Name z. B. `meintag-familie`. Google Analytics wird nicht gebraucht.
2. **Tarif Blaze** wählen (Zahlungsmittel hinterlegen). Nötig für Cloud Functions und Speicher; bei einer Familie bleibt man meist im kostenlosen Kontingent. Unter *Nutzung und Abrechnung → Budgets* eine Budget-Warnung von z. B. 5 € einstellen.
3. **Authentication** → *Jetzt starten* → Anbieter **Anonym** aktivieren.
4. **Firestore Database** → *Datenbank erstellen* → Standort **europe-west3 (Frankfurt)** → Produktionsmodus.
5. **Storage** → *Jetzt starten* → gleicher Standort.

## 2. Web-App registrieren und `config.js` ausfüllen

1. *Projekteinstellungen* (Zahnrad) → *Allgemein* → *Meine Apps* → Symbol **</>** → Name „MeinTag“ → registrieren (Hosting-Haken nicht nötig).
2. Die angezeigten Werte (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`) in `public/config.js` bei `firebase: { … }` eintragen und `firebase: null` löschen.
3. *Projekteinstellungen* → **Cloud Messaging** → *Web-Konfiguration* → **Web-Push-Zertifikate** → *Schlüsselpaar generieren*. Den Schlüssel bei `vapidKey` eintragen.

Diese Werte sind nicht geheim; sie dürfen im Repository stehen. Geschützt wird alles durch `firestore.rules` und `storage.rules`.

## 3. Zugang für GitHub (automatisches Veröffentlichen)

1. Google Cloud Console des Projekts öffnen: https://console.cloud.google.com/iam-admin/serviceaccounts?project=PROJEKT-ID
2. **Dienstkonto erstellen** → Name `github-deploy` → Rollen: **Firebase Admin**, **Cloud Functions Admin**, **Service Account User**, **Artifact Registry Administrator**, **Cloud Scheduler Admin**.
3. Beim Dienstkonto → *Schlüssel* → *Schlüssel hinzufügen* → **JSON** → Datei wird heruntergeladen.
4. In GitHub: Repository **MeinTag** → *Settings* → *Secrets and variables* → *Actions*
   - Reiter **Secrets** → *New repository secret*: Name `FIREBASE_SERVICE_ACCOUNT`, Wert = gesamter Inhalt der JSON-Datei.
   - Reiter **Variables** → *New repository variable*: Name `FIREBASE_PROJECT_ID`, Wert = Projekt-ID (z. B. `meintag-familie`).
5. Die JSON-Datei danach sicher löschen.

## 4. Veröffentlichen

`public/config.js` mit den Werten auf `main` hochladen (oder in GitHub direkt bearbeiten). Unter *Actions* läuft „Veröffentlichen“. Danach ist MeinTag erreichbar unter:

**https://PROJEKT-ID.web.app**

Beim ersten Mal fragt Google eventuell, ob die Cloud-Functions-APIs aktiviert werden sollen – dann den Link aus der Fehlermeldung öffnen, aktivieren und unter *Actions* „Re-run jobs“ wählen.

## 5. Auf den Handys einrichten

- **iPhone**: Link in **Safari** öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“**. Erst danach funktionieren Benachrichtigungen (ab iOS 16.4).
- **Android**: Link in Chrome öffnen → Menü ⋮ → **„App installieren“**.
- In MeinTag: *Einstellungen* → Name eintragen → **Benachrichtigungen einschalten**.
- **Familie verbinden**: Jede Person hat unter *Einstellungen* einen Einladungscode. Eine Person trägt den Code der anderen ein – fertig, beide sehen sich gegenseitig.

## Gut zu wissen

- Die Anmeldung ist anonym und an das Gerät gebunden. Wer das Handy wechselt, nutzt *Einstellungen → Sicherung* zum Mitnehmen der Seiten und verbindet die Familie mit dem Code neu.
- Fotos werden auf 1280 Pixel verkleinert, Videos bleiben in Originalgröße (Video-Antworten max. 23 Sekunden).
- Kosten: Hosting, Datenbank und Push sind für eine Familie praktisch kostenlos; Storage kostet nach 5 GB wenige Cent pro GB und Monat.
