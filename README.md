# MeinTag

Seniorenfreundliche Web-App: Jeden Tag eine bunte Seite aus Kacheln gestalten, mit der Familie teilen und alles in einem großen Kalender aufbewahren.
Läuft im Browser und lässt sich auf iPhone und Android **zum Home-Bildschirm hinzufügen** (PWA) – dann startet sie wie eine App, auch offline.

## Was MeinTag kann

- **Tagesseite** mit 10 Kacheln, die immer gefüllt sind, und beliebig vielen weiteren: Fotos (bis 5, mit Collage), Status, Kalenderspruch, Lied des Tages (YouTube-Link), Was koche ich heute, Spruch zum Schmunzeln, Wetter und Stimmung, Video, Gruß an die Familie, Früher-Foto, Rätsel, Gartentipp, Termin, Wasser, Lesetipp, Haustier.
- **Kalenderspruch**: jeden Tag automatisch ein neuer (150 Sprüche); selbst eintippen, aus der Liste wählen oder zufällig ziehen.
- **7 Designs per Knopfdruck**: Klassisch, 70er, 80er, Industrial, Weihnachten, Maritim, Blumenwiese. Schrift in drei Größen.
- **Video beschriften**: Text, Datum, Symbole und gemeinfreie Melodien; ergibt ein neues Video zum Teilen.
- **Familie**: Seiten der Familie ansehen, mit Herz und Smileys reagieren, kommentieren und mit einer **Video-Antwort (bis 23 Sekunden)** antworten. **Flammen-Serien** für tägliches Reagieren.
- **Kalender-Archiv**: jede Seite wird gespeichert. Suche nach Datum, Tages-, Wochen-, Monats- und Jahresansicht; Videos erscheinen als Vorschaubild mit dem Vermerk „Video“.
- **Zusammenfassungen** für Woche, Monat und Jahr als **Bild (JPG)** oder **PDF-Heft** zum Herunterladen oder Teilen.
- **Als Bild teilen** – z. B. in den WhatsApp-Status.
- **Push-Benachrichtigungen** bei neuen Seiten, Reaktionen, Kommentaren und Video-Antworten; Erinnerung morgens, Flammen-Warnung abends, Nachtruhe 21–8 Uhr.
- **Sicherung** aller Seiten, Fotos und Videos als Datei.

Ohne Firebase-Einrichtung läuft MeinTag vollständig auf dem Gerät und zeigt im Bereich „Familie“ eine Beispiel-Familie. Mit Firebase (kostenloser Einstieg) sind Familien verbunden.

## Einrichten

Schritt für Schritt: [docs/EINRICHTUNG.md](docs/EINRICHTUNG.md). Kurz:
1. Firebase-Projekt anlegen, Web-App registrieren, Werte in `public/config.js` eintragen.
2. In GitHub die Variable `FIREBASE_PROJECT_ID` und das Secret `FIREBASE_SERVICE_ACCOUNT` setzen.
3. Push auf `main` – GitHub Actions veröffentlicht unter `https://<projekt>.web.app`.

## Lokal ausprobieren

```
cd public
python3 -m http.server 8080
```
Dann http://localhost:8080 öffnen.

## Aufbau

| Ordner/Datei | Inhalt |
|---|---|
| `public/` | die Web-App (ohne Build-Schritt): `index.html`, `app.css`, `sw.js` (offline + Push), `manifest.webmanifest`, `config.js` |
| `public/js/` | `main.js` Start und Navigation · `page.js` Tagesseite · `tiles.js` Kacheln · `editor.js` Bearbeiten, Collage, Video-Studio · `media.js` Fotos, Videos, Aufnahme · `social.js` Familie, Reaktionen, Flammen · `cloud.js` Firebase · `calendar.js` Kalender · `summary.js` JPG/PDF · `settings.js` Einstellungen · `db.js` Speicher (IndexedDB) |
| `public/vendor/` | Firebase SDK (gebündelt), html2canvas, jsPDF – lokal, damit die App offline läuft |
| `functions/` | Cloud Functions: Push-Nachrichten, Kontakt-Verknüpfung, Flammen, Erinnerungen |
| `firestore.rules`, `storage.rules` | Nur verbundene Familie sieht Seiten, Fotos und Videos |
| `.github/workflows/deploy.yml` | Prüfen und Veröffentlichen bei jedem Push |
