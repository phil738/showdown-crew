# Verlauf und Entscheidungen (Zusammenfassung der bisherigen Arbeit mit Claude)

Diese Datei fasst zusammen, was in der ersten Claude-Sitzung (Dezember 2026) gebaut und entschieden wurde.
Sie ergänzt `CLAUDE.md`. Neue Sitzungen sollten sie lesen, bevor sie größere Änderungen machen.

## Arbeitsweise mit Phil

- Phil gibt Wünsche meist kurz, oft per Sprache; Tippfehler und Sprachfehler sinngemäß deuten.
- Er möchte, dass Dinge direkt umgesetzt werden, nicht erst lange Pläne. Rückfragen nur, wenn etwas
  teuer oder wirklich unklar ist.
- Antworten: kurz, auf Deutsch, am Ende immer der Einspiel-Befehl mit erwartetem Hash.
- Ehrlich sagen, was nicht getestet werden konnte (z. B. Gemini, Push, echte Ordio-Daten).

## Entscheidungen nach Bereichen

### Kurse und Inhalte
- Kurse entstehen aus einem Video (Gemini: Untertitel, Transkript, Anleitung, Quiz, Praxispunkte).
- Beim Video-Upload kommt die Frage „Nur Video“ oder „Zusätzlich Text“; Anleitung und Quiz können aus
  Video, Text oder beidem entstehen (getrennt wählbar).
- Nur noch zwei Kategorien: **Spiel** (Unterwahl „Normales Spiel“ / „Buzzer-Spiel“) und **Prozess**.
  Die Auswahl steht ganz oben im Editor. Ohne Auswahl entscheidet die KI.
- Kennungen automatisch, dreistellig: `S001`, `BS001`, `P001`; alle Kurse wurden einmal neu nummeriert.
  Von Hand änderbar; nur Admins (COO, Redaktion) sehen sie.
- Spiele: feste Gliederung mit Icons (Kurzbeschreibung, Setup & Spieleranzahl, Spielablauf,
  Punkteverteilung, wichtigste Regeln, Tipps/Tricks/Fehler). Buzzer-Spiele zusätzlich „Troubleshooting“.
- Prozesse: freie Überschriften, die die KI aus dem Video ableitet (`## Überschrift` + Punkte).
- KI-Texte: so kurz wie möglich, keine Info doppelt, nichts erfinden. Quiz 3–5 Fragen, nah an den Regeln,
  lieber weniger als ausgedacht. Bestehen nur mit allen Antworten richtig.
- Nach dem Video: Hinweis „Bitte erst die Anleitung lesen, dann unten das Quiz“ (schließbar mit ✕).
- Quiz verlassen (Zurück) setzt es zurück – kein Nachlesen und Weitermachen.
- Kurse ohne Video: Badge „Video folgt“, Quiz direkt nach der Anleitung.
- Runde Vorschaubilder aus dem Video in Lern-Listen und Wiki (nicht im Kurs selbst).
- „Buzzer live testen“ ist ein Platzhalter; Phil baut die Software selbst (Adresse später als `buzzer_url`).
- Untertitel: Versatz wird automatisch ausgeglichen, im Editor „0,5 s früher/später“.

### Wiki
- Kacheln und Liste in der Reihenfolge: Spiele, Buzzer Zone, Prozesse (dann Standortleitung, Wiki-Kategorien).
- Sprungleiste oben, Buzzer-Spiele mit Etikett „Buzzer“.

### Rollen und Ansichten
- Redaktion: pflegt Inhalte (Kurse, Preise, Wiki, Pläne, Medien), keine Personenverwaltung, sieht alle
  Testansichten. Ben ist Game Master **und** Redaktion (Zusatzrecht mit Umschalter oben).
- COO: Verwaltung (Präsentationsmodus ganz unten, KI-Fragen, Versandprotokoll, Sicherung, Wrapped-Musik)
  liegt hinter dem Profilbild, nicht in der oberen Leiste.
- Onboarding-Phasen heißen Vor dem Start, Beginner, Advanced, Expert.

### Präsentationsmodus (Demo)
- Nur der COO schaltet ihn (Profil, ganz unten, ohne Erklärung). Es wird nichts gespeichert, echte Kurse
  bleiben unberührt; die Redaktion sieht immer echte Daten. Nirgends steht „Demo“ oder „Test“.
- Inhalt: 28 Beispiel-Prozesse, 59 Themen Onboarding für Standortleitungen (alle fertig außer
  Standortleitung Hamburg „Lena“ ≈ 95 %), fast alle GMs bei 100 %, einzelne mit neueren offenen Kursen,
  13 Beispielmeldungen im News-Ticker mit Quelle.

### Kommunikation
- Props: Kollegen anbuzzern (kleiner Buzzer-Knopf oben), Emoji wählen → Emoji-Regen beim Empfänger,
  Push auch im Testbetrieb. Limits: 1× pro Person/Tag, 10/Tag; COO unbegrenzt. Im Wrapped eingebunden.
  Props bringen (noch) keine Punkte.
- News-Ticker: Megafon-Knopf oben mit Zähler, Verlauf, Quelle sichtbar (Telefon-KI, Standortleitung + Name,
  COO). Ziel wählbar: gerade im Dienst, heute im Dienst, alle; optional ein Standort. Schnittstelle für die
  Telefon-KI: `POST /api/ticker` mit `x-key: TICKER_KEY`.
- Quizfrage der Woche: bei falscher Antwort Hinweis „Spiel/Prozess noch einmal ansehen“ + Knopf zum Kurs.
- Starthilfe nach dem ersten Login: App auf den Home-Bildschirm legen und Push einschalten.

### Daten und Schnittstellen
- Einsätze-Statistik kommt aus dem Sheet „Ordio Datenbank 2.0“ (Script `einsaetze-sync.gs` als Datei
  Crew.gs). Standort wird aus der Ordio-**Filiale** gelesen, nicht aus dem Arbeitsbereich (alte Berliner
  Bereiche heißen in Ordio inzwischen „Düsseldorf“).
- Gemini: abgeschaltete Modelle werden übersprungen (Ausweich `gemini-3.5-flash-lite`), lange Anfragen bis
  15 Minuten, Antworten werden robust gelesen.
- Downloads (z. B. Trailer) sehen nur Personen im Vorab-Onboarding.

## Bekannte Stolpersteine

- Ein `// Kommentar` mitten in einer langen Code-Zeile hat einmal `/api/state` lahmgelegt.
- Die Video-Warteschlange muss im `finally` weiterlaufen, sonst blockiert sie alle weiteren Uploads.
- Fortschritt (`progress.quiz`, `progress.px`) wird in **Tagen** gespeichert, nicht in Millisekunden.
- Der Oberflächentest braucht frische Testdaten, sonst schlägt er an bereits erledigten Schritten fehl.
