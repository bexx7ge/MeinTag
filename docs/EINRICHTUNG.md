# MeinTag einrichten (Cloudflare, ohne Google)

Einmalig etwa 15 Minuten. Danach veröffentlicht GitHub jede Änderung von selbst.
MeinTag läuft komplett bei Cloudflare (Konto vorhanden? Dann gleich dasselbe nehmen). Eigene Projekte wie „tia." bleiben unberührt: MeinTag bekommt eine eigene Anwendung `meintag`, eine eigene Datenbank `meintag` und einen eigenen Speicher `meintag-media`.

## 1. Cloudflare: Konto-ID notieren

1. https://dash.cloudflare.com öffnen und anmelden.
2. Links auf **Workers & Pages** klicken. Rechts steht die **Account ID** (32 Zeichen) – mit dem Kopier-Symbol kopieren und aufschreiben.

## 2. Cloudflare: Foto- und Video-Speicher einschalten (R2)

1. Links **R2 Object Storage** (oder „Storage & databases → R2") öffnen.
2. Auf **Get started / R2 aktivieren** tippen und den Hinweisen folgen. Cloudflare verlangt dafür einmalig eine Zahlungsmethode.
   **Kostenlos sind 10 GB Speicher im Monat.** Darunter kostet es nichts. Ohne diesen Schritt kann MeinTag keine Fotos und Videos aufbewahren.

## 3. Cloudflare: Zugangsschlüssel für GitHub

1. https://dash.cloudflare.com/profile/api-tokens öffnen → **Create Token**.
2. Bei der Vorlage **„Edit Cloudflare Workers"** auf **Use template** klicken.
3. Bei **Account Resources** Ihr Konto wählen, bei **Zone Resources** „All zones" lassen.
4. In der Liste der Berechtigungen prüfen, dass **D1 – Edit** und **Workers R2 Storage – Edit** dabei sind. Fehlt eine, mit **+ Add more** ergänzen.
5. **Continue to summary → Create Token.** Den Schlüssel sofort kopieren, er wird nur einmal angezeigt.

## 4. GitHub: Schlüssel eintragen

Im Repository **Settings → Secrets and variables → Actions**:

- Reiter **Secrets → New repository secret** (zweimal):
  - `CLOUDFLARE_API_TOKEN` = der Schlüssel aus Schritt 3
  - `CLOUDFLARE_ACCOUNT_ID` = die Account ID aus Schritt 1
- Reiter **Variables → New repository variable** (empfohlen):
  - `ADMIN_EMAIL` = Ihre E-Mail-Adresse. Nur mit dieser Adresse kann das erste Konto angelegt werden, auch wenn jemand anderes die Adresse der App schon kennt.

## 5. Veröffentlichen

**Actions → Veröffentlichen → Run workflow.** Nach 1–2 Minuten ist der Lauf grün. Oben auf der Seite des Laufs steht die Adresse, z. B. `https://meintag.<ihr-name>.workers.dev`. Sie finden sie auch in Cloudflare unter **Workers & Pages → meintag**.

## 6. Ihr Konto als Ersteller

1. Die Adresse öffnen.
2. Unten auf **„Ich habe MeinTag eingerichtet (erstes Konto)"** tippen, Name, E-Mail und Passwort eingeben.
   **Das erste Konto wird der Ersteller** – machen Sie das gleich nach der Einrichtung.
3. **Einstellungen → Personen zu MeinTag einladen:** Namen eintragen, **Einladung mit QR-Code erstellen**. QR-Code zeigen, per WhatsApp schicken oder als Bild speichern. Jede Einladung gilt für eine Person und 30 Tage.

Wer die Einladung öffnet, legt ein Konto mit E-Mail und Passwort an und gehört zur gemeinsamen Gruppe. Alle bekommen eine Nachricht „… ist jetzt dabei“. Im Reiter „Familie & Freunde“ stellt jeder pro Person JA oder NEIN ein, wer die eigenen Seiten sehen darf. Neue Personen stehen für alle außer den Einladenden zuerst auf NEIN.

## Gut zu wissen

- **Passwort vergessen:** Unter **Einstellungen → Mitglieder** geben Sie der Person ein neues Passwort und sagen es ihr. Sie ändert es danach unter „Ihr Konto". (Es werden keine E-Mails verschickt, MeinTag braucht keinen Mail-Dienst.)
- **iPhone:** Benachrichtigungen gehen erst, wenn MeinTag über Safari → Teilen → „Zum Home-Bildschirm" hinzugefügt ist.
- **Speicher-Grenze:** MeinTag nimmt keine neuen Fotos und Videos mehr an, wenn zusammen 8 GB erreicht sind. So bleiben Sie immer unter den 10 GB, die bei Cloudflare kostenlos sind. Zusätzlich können Sie in Cloudflare unter *Notifications → Add → Billing → Usage-based billing* eine E-Mail-Warnung einrichten.
- **Kosten:** Cloudflare Workers (100.000 Aufrufe am Tag), Datenbank (5 GB) und Speicher (10 GB) sind im kostenlosen Rahmen. Das reicht für eine große Familie mit Freunden. Es gibt keine Pause bei Nichtbenutzung.
- **Eigene Adresse** (z. B. meintag.de): in Cloudflare unter Workers & Pages → meintag → Settings → Domains & Routes.
- **Datenschutz:** Fotos und Videos sind nur für verbundene Personen abrufbar; Passwörter werden schon auf dem Handy umgerechnet und nie im Klartext gespeichert.

## Wenn etwas nicht klappt

Unter **Actions** den letzten Lauf von „Veröffentlichen" öffnen. Die rote Stelle zeigt den Fehler. Häufige Ursachen: R2 noch nicht aktiviert (Schritt 2), dem Schlüssel fehlt eine Berechtigung (Schritt 3) oder ein Secret wurde mit Leerzeichen kopiert.
