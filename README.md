# MeinTag

Seniorenfreundliche Web-App: Jeden Tag eine bunte Seite aus Bausteine gestalten, mit Familie und Freunden teilen und alles in einem großen Kalender aufbewahren.
Läuft im Browser und lässt sich auf iPhone und Android **zum Home-Bildschirm hinzufügen** (PWA) – dann startet sie wie eine App, auch offline.

## Was MeinTag kann

- **Tagesseite** mit 10 Bausteine, die immer gefüllt sind, und beliebig vielen weiteren: Fotos (bis 5, mit Collage), Status, Kalenderspruch, Lied des Tages (YouTube-Link), Was koche ich heute, Spruch zum Schmunzeln, Wetter und Stimmung, Video, Gruß an Familie und Freunde, Früher-Foto, Rätsel, Gartentipp, Termin, Wasser, Lesetipp, Haustier.
- **Kalenderspruch**: jeden Tag automatisch ein neuer (150 Sprüche); selbst eintippen, aus der Liste wählen oder zufällig ziehen.
- **7 Designs per Knopfdruck**: Klassisch, 70er, 80er, Industrial, Weihnachten, Maritim, Blumenwiese. Schrift in drei Größen.
- **Video beschriften**: Text, Datum, Symbole und gemeinfreie Melodien; ergibt ein neues Video zum Teilen.
- **Familie**: Seiten der Familie ansehen, mit Herz und Smileys reagieren, kommentieren und mit einer **Video-Antwort (bis 10 Sekunden)** antworten. **Sterne-Serien** für tägliches Reagieren. Im Reiter **Familie & Freunde** sieht man alle aus der Gruppe (eine gemeinsame Gruppe, kein Code nötig) und bestimmt, wer die eigenen Seiten sehen darf.
- **Seite posten:** Die Tagesseite bleibt ein Entwurf, bis man „Jetzt posten“ tippt; erst dann sehen es die anderen und bekommen eine Nachricht.
- **Kalender-Archiv**: jede Seite wird gespeichert. Suche nach Datum, Tages-, Wochen-, Monats- und Jahresansicht; Videos erscheinen als Vorschaubild mit dem Vermerk „Video“.
- **Zusammenfassungen** für Woche, Monat und Jahr als **Bild (JPG)** oder **PDF-Heft** zum Herunterladen oder Teilen.
- **Als Bild teilen** – z. B. in den WhatsApp-Status.
- **Plaudern** (Chat) zwischen Personen, die sich gegenseitig auf JA gestellt haben: Text, Fotos, Sprachnachrichten (60 s), Stumm und Blockieren; Fotos und Sprachnachrichten werden nach 30 Tagen gelöscht, Texte nach einem Jahr.
- **Push-Benachrichtigungen** bei neuen Seiten, Reaktionen, Kommentaren und Video-Antworten; Erinnerung morgens, Stern-Warnung abends, optional einschaltbare Nachtruhe (21–8 Uhr, standardmäßig aus).
- **Sicherung** aller Seiten, Fotos und Videos als Datei.
- **Anmelden mit E-Mail und Passwort.** Neue Leute kommen nur mit einer **Einladung (QR-Code oder Link)** dazu, die der Ersteller in den Einstellungen macht. Wer eingeladen wird, ist gleich mit ihm verbunden. Passwort vergessen? Der Ersteller gibt unter „Mitglieder“ ein neues.

Ohne Server läuft MeinTag vollständig auf dem Gerät und zeigt im Bereich „Sterne“ ein paar Beispielpersonen. Mit dem Server (Cloudflare, kostenloser Rahmen, kein Google-Konto nötig) sind Familie und Freunde verbunden.

## Einrichten

Schritt für Schritt: [docs/EINRICHTUNG.md](docs/EINRICHTUNG.md). Kurz:
1. Cloudflare: Konto-ID notieren, R2 aktivieren, Zugangsschlüssel (Vorlage „Edit Cloudflare Workers“) erstellen.
2. GitHub: Secrets `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID`, Variable `ADMIN_EMAIL` anlegen.
3. „Veröffentlichen“ starten – das richtet Datenbank, Speicher, Push und die App ein und nennt die Adresse.

## Lokal ausprobieren

Nur die App (mit Beispielpersonen):
```
cd public && python3 -m http.server 8080
```
Mit Server (Anmeldung, Familie, Fotos – alles lokal simuliert):
```
cd worker && npm install
npx wrangler d1 migrations apply DB --local
npx wrangler dev --local        # http://localhost:8787
```

## Aufbau

| Ordner/Datei | Inhalt |
|---|---|
| `public/` | die Web-App (ohne Build-Schritt): `index.html`, `app.css`, `sw.js` (offline + Push), `manifest.webmanifest` |
| `public/js/` | `main.js` Start und Navigation · `page.js` Tagesseite · `tiles.js` Bausteine · `editor.js` Bearbeiten, Collage, Video-Studio · `media.js` Fotos, Videos, Aufnahme · `social.js` Sterne-Reiter, Reaktionen · `friends.js` Familie & Freunde · `cloud.js` Verbindung zum Server · `auth.js` Anmelden und Einladungen · `calendar.js` Kalender · `summary.js` JPG/PDF · `settings.js` Einstellungen · `db.js` Speicher (IndexedDB) |
| `public/vendor/` | html2canvas, jsPDF, QR-Code – lokal, damit die App offline läuft |
| `worker/src/index.ts` | Server (Cloudflare Worker): Anmeldung, Einladungen, Familie, Reaktionen, Sterne-Serien, Fotos/Videos, stündlicher Zeitplan |
| `worker/src/push.ts` | Web-Push (RFC 8291, VAPID) ohne Google |
| `worker/migrations/` | Datenbank (D1) |
| `.github/workflows/deploy.yml` | Prüfen und bei Cloudflare veröffentlichen |

## Musik und Nachrichten

- **Musik:** Alle Stilrichtungen (Pop, Rock, Schlager, Swing, Entspannt, Winterzauber) erzeugt `public/js/music.js` selbst per Web Audio. Volks-, Kinder- und Weihnachtslieder sowie Beethoven sind gemeinfreie Melodien in `media.js`. Es werden keine Aufnahmen geladen, daher keine Lizenzen oder Namensnennungen.
- **Nachricht des Tages:** Der Worker holt höchstens einmal pro Stunde die Liste von `tagesschau.de/api2u/news` (Nutzung nur privat und nicht kommerziell, Quellenangabe, höchstens 60 Abrufe pro Stunde), zeigt nur Überschrift und ersten Satz mit Link und behält bei Fehlern die letzte Liste.

## Muster
Auf „Meine Seite“ unter „▦ Als Muster anordnen“ lassen sich die Bausteine in einer von 55 Formen anordnen (Standard bleibt die normale Liste). Die Form wird mit der Seite gespeichert (Spalte `pages.shape`) und bei anderen genauso gezeigt. Der Bild- und PDF-Export ist immer DIN A4, bei breiten Formen im Querformat.
