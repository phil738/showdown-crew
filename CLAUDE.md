# Showdown Crew – Hinweise für Claude

Training-, Onboarding- und Betriebs-App (PWA) für **Your Showdown** (Game-Show-Teamevents in München,
Berlin-Kreuzberg, Düsseldorf, Hamburg). Live unter https://crew.yourshowdown.com.
Auftraggeber: **Phil (Philipp Dieckmann), COO**. Kommunikation **auf Deutsch**, kurz und klar; Phil spricht oft
per Sprache vom Handy.

Vor größeren Änderungen **`VERLAUF.md` lesen**: dort stehen die bisherigen Entscheidungen und Stolpersteine.

## Feste Regeln (unbedingt einhalten)

- **Server-Befehle immer mit Vorspann** angeben: `ssh root@31.70.67.77 "…"`. Claude hat selbst **keinen**
  SSH-Zugang und kann nicht einspielen. Phil spielt ein mit:
  `ssh root@31.70.67.77 "crew-update --jetzt && cut -c1-7 /var/lib/crew/.deployed"`
  → Nach jedem Push den Befehl nennen und den erwarteten Kurz-Hash (`git log -1 --format=%h`).
- **Keine Passwörter, API-Keys oder Tokens** im Chat oder Code. Phil trägt sie selbst in `/etc/crew.env` ein.
  Nie darum bitten, sie zu schicken.
- **Testbetrieb:** Es gehen **keine Mails** raus, bis Phil „STARTEN“ schreibt (Einstellung `live`).
  Push nur an den COO bzw. mit `force: true` (Props, Ticker). Nicht eigenmächtig ändern.
- **Keine echten E-Mail-Adressen** in Befehlen oder Tests, nur z. B. `x@beispiel.de`.
- **Ordio-Schreibzugriffe nie durch Ausprobieren testen** – sie ändern den echten Dienstplan.
- **Wiki:** keine Inhalte aus dem Internet einfügen, ohne vorher zu fragen.
- **Bestehende Kurse nicht inhaltlich ändern**, wenn es nicht ausdrücklich verlangt ist.
- Das Repo **phil738/feedback** (Feedback-Tool) wird in einer eigenen Sitzung bearbeitet: nur lesen, nie pushen.
- Commits auf `main`, Autor `Claude <noreply@anthropic.com>`, mit Zeile
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Technik

- Node 22, Express, `node:sqlite` (Datei `crew.db` in `DATA_DIR`), ffmpeg, web-push, nodemailer, Gemini.
- `server.js` – gesamter Server (API, Jobs, Abgleiche). `public/app.js` – gesamte Oberfläche (ohne Framework),
  `public/index.html` – CSS und Gerüst.
- **Bei jeder Änderung an `public/app.js` die Version erhöhen**: `const CREW_V = 'NNN'` in `app.js` und
  `<meta name="crew-v" content="NNN">` sowie `app.js?v=NNN` in `index.html` (immer alle drei gleich).
- Oberfläche: `screens`-Objekt (Bildschirme), Aktionen über `data-a` / `data-x` / `data-y` im Objekt `A`,
  `V` = Ansichtszustand, `S` = Daten aus `/api/state`, `api(url, body, method)`.
- Rollen: `coo`, `sl` (Standortleitung), `tl` (Teamlead), `gm` (Game Master), `vorab` (Vorab-Onboarding),
  `red` (Redaktion; auch als Zusatzrecht `people.redaktion` für GMs mit Umschalter oben).
- Einstellungen: `getS(key, default)` / `setS(key, value)`. Benachrichtigungen: `notify(person, key, titel, html, {mail, push, url, force})`.
- **Achtung bei Ein-Zeilen-Code:** Ein `// Kommentar` mitten in einer langen Zeile verschluckt den Rest
  (ist schon einmal passiert: `/api/state` antwortete nicht mehr). Dort `/* … */` verwenden.
- Weitere Dateien: `demo-prozesse.js`, `demo-sl-onboarding.js`, `demo-tarife-spiele.js` (Präsentationsmodus, nie gespeichert),
  `hr-sync.gs` / `einsaetze-sync.gs` (Google-Apps-Scripts in Phils Sheets), `deploy/` (Update-Skripte),
  `crew-slotplan-sync.gs` (neue Datei im Slotplan-Tool: Gruppen mit Tarif und eingeteilten Game Mastern → `/api/slotplan-sync`,
  Tabelle `buchungen`; an den eigenen Schichten erscheinen die Gruppen mit Knopf „Tarif-Info“, nur wenn der Tarif einen Kurs hat).
  Zuordnung Gruppe → Schicht: `gm_ordio[].ordio_id` = `oeid` der Schicht bzw. `ordio_id` der Person, gleicher Standort und Tag, Gruppe ganz in der Schichtzeit; Namen (`gm`) nur als Rückfall ohne ID.

## Lokal starten und testen

```
npm install
DATA_DIR=/tmp/cd HR_TOKEN=testtok node server.js demo   # Testdaten anlegen
DATA_DIR=/tmp/cd HR_TOKEN=testtok node server.js        # http://localhost:3000
```
Anmeldung: 1000 = COO, 1001 = Standortleitung, 1003 = Game Master, PIN jeweils 123456.
Oberflächentest (Playwright, alle Rollen): `python3 tests/ui.py` – braucht frische Testdaten (Ordner vorher
löschen und `demo` neu anlegen) und ein Testvideo unter `/tmp/test.mp4`.
Ohne `GEMINI_API_KEY` laufen KI-Schritte lokal nicht; das in Antworten an Phil ehrlich sagen.

## Wichtige Funktionen (Kurzüberblick)

- Kurse aus Video (Gemini: Untertitel, Anleitung, Quiz 3–5 Fragen, Praxispunkte); Quelle wählbar
  (Video, eigener Text oder beides). Spiele mit fester 6-teiliger Anleitung, Buzzer-Spiele zusätzlich
  „Troubleshooting“ und Knopf „Buzzer live testen“ (Platzhalter, Adresse über `buzzer_url`),
  Prozesse mit freien Überschriften („## Titel“).
- Kennungen automatisch: `S001` Spiel, `BS001` Buzzer-Spiel, `P001` Prozess (nur Admins sehen sie).
- Onboarding-Phasen „Vor dem Start“, Beginner, Advanced, Expert; Bestand mit Stichtag; Praxisabnahmen.
- Schichten aus Ordio (Kalender, Tausch, offene Schichten), Checklisten über das Feedback-Tool,
  Getränke zählen, Props (anbuzzern mit Emoji-Regen), News-Ticker (`POST /api/ticker` mit `TICKER_KEY`),
  Slack → News-Ticker (`POST /api/slack/events`, Slack-Events-API mit `SLACK_SIGNING_SECRET`; Standort aus Kanalname oder Text, Push an alle mit Schicht jetzt),
  Quizfrage der Woche, Punkte/Level, Showdown Wrapped, Präsentationsmodus (COO, Profil ganz unten).
- Tools: Getränke zählen, RefMaster (Schiedsrichter-Zählhilfe, `public/tools/refmaster/`, eigenständige Seite im iframe gleicher Herkunft,
  Crew-Design über `crew-theme.css`, Spielstand im Gerät unter `rm.state.shared`; `X-Frame-Options: SAMEORIGIN` nur für `/tools/`).
- Schlüsselsafe (Standort): Tabelle `safe` (nicht in Standort-Infos, damit Codes nicht in KI-Quellen oder Exporten landen). Code sehen alle außer Vorab, Zusatzcode nur SL/TL des Standorts und COO; ändern nur SL des Standorts und COO. Wechsel alle `safe_monate` (Standard 3), erster 01.03.2027; Erinnerung an SL 14 Tage vorher, ab Stichtag täglich bis geändert, ab 7 Tagen drüber einmal COO. Neuer Code ≠ alter; bei Änderung Push an alle am Standort (nur Zusatzcode: nur SL/TL), ohne Code. Codes nie im Repo oder in Nachrichten.
- Tür (DoorBird, zuerst Hamburg): Türbrücke auf einem Raspberry Pi am Standort (`public/tools/tuer/bruecke.py`, `install.sh`, Zugangsdaten nur in
  `/etc/crew-tuer.env` auf dem Pi) hört über `monitor.cgi` aufs Klingeln und holt Öffnungen per Langabfrage `/api/tuer/warten` ab (`TUER_KEY`).
  Öffnen nur 3 Min. nach dem Klingeln und nur mit Schicht am Standort, SL oder COO; Protokoll `tuer_log`. `tuer_frei` leer = Testbetrieb (nur COO).

## Offene Punkte (Stand Dezember 2026)

- Telefon-KI ↔ Buchung zuordnen: wartet auf Namen der Telefon-KI. Quelle der Game-Master-Zuordnung ist jetzt
  der Slotplan (`_SlotplanData` im Sheet „01_Automatisierungen_CurrentOrders“, siehe `crew-slotplan-sync.gs`).
- Tarife: Kurs-Kategorie „Tarif“ mit Tarifnamen/Upgrades aus dem Buchungstool verknüpft (`inhalte/tarifnamen.json`).
  Bei Tarifen nie Preise anzeigen.
- Ordio-Änderungsanträge für Standortleitungen mit KI-Vorschlag „Runnerschicht“ (Schlagwort).
- Repo ggf. auf privat stellen; zweiter Mitarbeiter soll über Pull Requests arbeiten.
- Wunschliste: Fehler-melden-Knopf in Kursen, Tab „Spielvariationen“, GM-Tools, ShowdownSocial.
