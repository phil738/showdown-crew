# Showdown Crew – Installation

## Vorbereitung
- Server: IONOS VPS, Ubuntu 24.04, IP 31.70.67.77
- DNS: A-Eintrag `crew` → 31.70.67.77
- Google-App-Passwort für das Absenderkonto
- Gemini-API-Schlüssel mit aktiver Abrechnung

## Installation (Windows, PowerShell)
1. Diese ZIP-Datei in den Ordner „Downloads“ legen.
2. PowerShell öffnen und hochladen:
   `scp $HOME\Downloads\showdown-crew.zip root@31.70.67.77:/root/`
   Beim ersten Mal mit `yes` bestätigen, dann das root-Passwort von IONOS eingeben.
3. Auf dem Server anmelden: `ssh root@31.70.67.77`
4. Entpacken und installieren:
   `apt-get install -y unzip && unzip -o showdown-crew.zip && bash crew/install.sh`
5. Fragen beantworten. Am Ende stehen deine PIN und zwei Schlüssel (HR_TOKEN, FEEDBACK_KEY). Notieren.
6. https://crew.yourshowdown.com öffnen und anmelden.

## HR-Sheet anbinden
1. HR-Sheet öffnen → Erweiterungen → Apps Script.
2. Inhalt von `hr-sync.gs` einfügen, bei `HR_TOKEN` den Schlüssel eintragen.
3. Funktion `einrichten` auswählen → Ausführen → Berechtigungen erlauben.
Danach gleicht das Sheet stündlich ab. Pflichtspalten: Personalnummer, Name, E-Mail, Standort, Rolle. Optional: Status (aktiv, pausiert, ausgetreten).
Neue Personen bekommen automatisch ihre PIN per E-Mail.

## Feedback-Tool anbinden
`GET https://crew.yourshowdown.com/api/public/team/berlin?key=FEEDBACK_KEY`
Standorte: muenchen, berlin, duesseldorf, hamburg. Antwort: `[{"nr","vorname","foto"}]`, foto ist ein Bildlink oder null.

## Später
- Neue Version: ZIP hochladen, entpacken, `bash crew/update.sh`
- Status: `systemctl status crew` · Protokoll: `journalctl -u crew -f`
- Einstellungen: `nano /etc/crew.env`, danach `systemctl restart crew`
- Backups: täglich in /var/lib/crew/backup (14 Tage). Für Sicherheit gegen Serverausfall zusätzlich das IONOS-Backup buchen.

## Automatische Updates über GitHub (einmalig einrichten)
Auf dem Server als root:
1. `ssh-keygen -t ed25519 -N "" -f /root/.ssh/crew_deploy -C crew-server -q && cat /root/.ssh/crew_deploy.pub`
2. Die ausgegebene Zeile auf GitHub eintragen: Repository → Settings → Deploy keys → Add deploy key, Titel „Crew-Server“, KEIN Haken bei „Allow write access“.
3. `GIT_SSH_COMMAND="ssh -i /root/.ssh/crew_deploy -o StrictHostKeyChecking=accept-new" git clone git@github.com:phil738/showdown-crew.git /opt/crew-src && bash /opt/crew-src/deploy/setup-auto-update.sh`

Danach prüft der Server alle 10 Minuten auf neue Versionen. In der App erscheint „Update verfügbar“ mit dem Knopf „Update einspielen“.
Ganz automatisch ohne Knopf: in /etc/crew.env die Zeile `AUTO_UPDATE=1` ergänzen.
Schlägt ein Update fehl, läuft automatisch die vorige Version weiter. Protokoll: `journalctl -u crew-update -n 50`

## Vorab-Onboarding (neue Leute ohne Personalnummer)
In der App unter Personen (COO) oder Mein Standort (Standortleitung) auf „Vorab einladen“. Die Person bekommt einen Link (14 Tage gültig, einmalig) und eine PIN und meldet sich danach mit E-Mail und PIN an. Sie sieht nur die Onboarding-Kurse und zählt nicht in der Standort-Statistik.
Sobald sie mit derselben E-Mail-Adresse im HR-Sheet steht (oder von Hand mit Personalnummer angelegt wird), wird das Vorab-Profil übernommen: alle erledigten Kurse zählen, die PIN bleibt, sie bekommt eine Mail mit ihrer Personalnummer.

## Wiki, Pläne, Standort
Unten in der App gibt es die Leiste Lernen, Wiki, Pläne, Standort, Profil und oben die Lupe für die Suche über alles.
- Wiki: COO schreibt Artikel für alle Standorte oder einen Standort, Standortleitungen für ihren Standort.
- Pläne: Ablauf- und Slotpläne als PDF oder Bild je Standort und Tag. Hochladen: COO und Standortleitung. Nach 60 Tagen werden alte Pläne gelöscht.
- Standort: Adresse, Zeiten, Kontakte, Notfall, Technik, Sonstiges. Das Team wird automatisch angezeigt.

## Schichten aus Ordio und Nachrichten
Die App nimmt Schichten über `POST https://crew.yourshowdown.com/api/schichten-sync` an (Header `x-token: HR_TOKEN`, optional eigener `SCHICHT_TOKEN` in /etc/crew.env).
Inhalt: `{"von":"2026-12-12T00:00:00+01:00","bis":"2026-12-20T00:00:00+01:00","schichten":[{"personalnummer":"1007","email":"","standort":"Berlin","start":"2026-12-12T10:00:00+01:00","ende":"2026-12-12T16:00:00+01:00","position":"Runner"}]}`
Alle Schichten im Zeitraum von–bis werden ersetzt. Zuordnung über Personalnummer, sonst E-Mail. Frühschicht = Beginn vor 14 Uhr (änderbar mit FRUEH_BIS in /etc/crew.env).
Damit gibt es: Schichten-Bereich mit eigenen Schichten und „Heute im Dienst“, Nachrichten an z. B. „Frühschicht heute, nur Runner“, und eine Push-Erinnerung 3 Stunden vor Schichtbeginn bei offenen Kursen.

## Ordio direkt anbinden
In /etc/crew.env ergänzen und `systemctl restart crew`:
```
ORDIO_API_KEY=dein-ordio-schlüssel
ORDIO_COMPANY=2299
ORDIO_AUTH_HEADER=Authorization
ORDIO_AUTH_PREFIX=Bearer 
```
Header-Name und Präfix stehen in Make unter Verbindungen → „Ordio API“. Test: `cd /opt/crew && set -a && . /etc/crew.env && set +a && sudo -E -u crew node server.js ordiotest`
Die App holt dann alle 30 Minuten die Schichten von heute bis in 7 Tagen. Gezählt werden Einsätze mit Kandidat-Status 2 (änderbar mit ORDIO_STATUS).

## Fotos aus dem Feedback-Tool

Reihenfolge: 1. selbst in der App hochgeladenes Foto, 2. Foto aus dem Feedback-Tool, 3. Initialen.
Das Feedback-Tool stellt eine Liste bereit (Header `x-key` = FEEDBACK_KEY), Antwort als JSON:
`[{"nr":"1234","email":"…","name":"Vorname Nachname","ort":"Berlin","foto":"https://…/bild.jpg","stand":"2026-12-12T10:00"}]`.
In `/etc/crew.env`: `FEEDBACK_FOTOS_URL=https://feedback.yourshowdown.com/api/crew/fotos`, dann `systemctl restart crew`.
Test: `cd /opt/crew && sudo -u crew node server.js feedbackfotos` (mit den Variablen aus crew.env). Abgleich läuft stündlich.

## KI-Assistent

Das Funkel-Symbol oben öffnet „Frag die Crew-KI“. Sie antwortet nur aus Kursen, Wiki, Standortinfos und Preisen, die die Person sehen darf.
Der COO sieht unter „KI-Fragen“, was gefragt wurde und wo die App keine Antwort hatte.
