# MeinTag einrichten (ohne Google)

Sie brauchen dafür etwa 15 Minuten, einmalig. Danach veröffentlicht GitHub jede Änderung von selbst.

## 1. App bei GitHub veröffentlichen

1. Im Repository auf **Settings → Pages** gehen.
2. Bei **Source** „**GitHub Actions**“ wählen.
3. Unter **Actions → Veröffentlichen → Run workflow** einmal starten.

Nach etwa einer Minute läuft MeinTag unter **https://bexx7ge.github.io/meintag/** – noch mit einer Beispiel-Familie.

## 2. Supabase-Konto und Projekt

1. Auf **https://supabase.com** → **Start your project**. Anmelden mit **Continue with GitHub** (oder mit Ihrer App-E-Mail-Adresse). Ein Google-Konto ist nicht nötig.
2. **New project**:
   - Name: `meintag`
   - **Database Password**: auf „Generate a password“ tippen und das Passwort **aufschreiben** (brauchen Sie in Schritt 3).
   - Region: **Central EU (Frankfurt)**
   - Plan: Free
3. Warten, bis das Projekt fertig ist (1–2 Minuten).
4. Die **Projekt-ID** finden: **Project Settings → General → Project ID** (20 kleine Buchstaben, z. B. `abcdefghijklmnopqrst`).
5. Einen **Zugangsschlüssel** anlegen: oben rechts auf Ihr Profil → **Account preferences → Access Tokens** (oder direkt https://supabase.com/dashboard/account/tokens) → **Generate new token**, Name `github`. Den Schlüssel kopieren – er wird nur einmal angezeigt.

## 3. Supabase mit GitHub verbinden

Im Repository: **Settings → Secrets and variables → Actions**.

- Reiter **Variables** → **New repository variable**
  - Name: `SUPABASE_PROJECT_REF` – Wert: die Projekt-ID aus 2.4
- Reiter **Secrets** → **New repository secret** (zweimal)
  - Name: `SUPABASE_ACCESS_TOKEN` – Wert: der Zugangsschlüssel aus 2.5
  - Name: `SUPABASE_DB_PASSWORD` – Wert: das Datenbank-Passwort aus 2.2

Dann **Actions → Veröffentlichen → Run workflow**. Der Lauf richtet alles ein:
Datenbank und Rechte, Speicher für Fotos und Videos, Anmeldung mit E-Mail und Passwort (ohne Bestätigungs-Mail), die Schlüssel für Push-Nachrichten, die Funktionen und die Verbindung der App.

## 4. Ihr Konto als Ersteller

1. **https://bexx7ge.github.io/meintag/** öffnen.
2. Unten auf **„Ich habe MeinTag eingerichtet (erstes Konto)“** tippen, Name, E-Mail und Passwort eingeben.
   **Das allererste Konto wird der Ersteller** – machen Sie das also gleich nach der Einrichtung.
3. Unter **Einstellungen → Personen zu MeinTag einladen** einen Namen eintragen und **Einladung mit QR-Code erstellen**.
   Den QR-Code zeigen, per WhatsApp schicken oder als Bild speichern. Jede Einladung gilt für eine Person und 30 Tage.

Wer die Einladung öffnet, legt ein Konto mit E-Mail und Passwort an und ist automatisch mit Ihnen verbunden.
Untereinander verbinden sich Mitglieder mit ihrem Familien-Code (Einstellungen → Familie verbinden).

## Gut zu wissen

- **Passwort vergessen:** Unter **Einstellungen → Mitglieder** geben Sie der Person ein neues Passwort. Sie kann es danach unter „Ihr Konto“ ändern. (E-Mails zum Zurücksetzen verschickt Supabase im kostenlosen Plan nur an Sie selbst.)
- **iPhone:** Benachrichtigungen gehen erst, wenn MeinTag über Safari → Teilen → „Zum Home-Bildschirm“ hinzugefügt ist. Die Home-Bildschirm-App fragt einmal nach E-Mail und Passwort.
- **Kostenloser Plan von Supabase:** 500 MB Datenbank, 1 GB Speicher für Fotos und Videos, Dateien bis 50 MB. Fotos werden verkleinert; Videos brauchen am meisten Platz. Wird es eng, kostet der Pro-Plan 25 $ im Monat.
- **Pause nach einer Woche:** Ein kostenloses Projekt pausiert, wenn eine Woche lang niemand die App benutzt. Dann im Supabase-Dashboard auf „Restore project“ tippen.
- **Eigene Adresse** (z. B. meintag.de): in GitHub unter Settings → Pages → Custom domain eintragen; danach „Veröffentlichen“ einmal neu starten.

## Wenn etwas nicht klappt

Unter **Actions** den letzten Lauf von „Veröffentlichen“ öffnen; die rote Stelle zeigt den Fehler. Häufig: ein Secret falsch kopiert (Leerzeichen am Ende) oder Pages-Quelle nicht auf „GitHub Actions“ gestellt.
