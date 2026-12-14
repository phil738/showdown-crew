/**
 * Showdown Crew – Showdown-Einsätze aus der Ordio-Historie
 * Einfügen im Sheet „Ordio Historie“ (Blätter „Ordio Schichten (ab 2024)“ und „Ordio Einsätze (ab 2024)“)
 * unter Erweiterungen → Apps Script ALS NEUE DATEI (links bei „Dateien“ auf + → Skript, Name z. B. „Crew“).
 * Vorhandene Skripte (z. B. das Ordio Dashboard) bleiben unverändert. Einmal „einsaetzeAbgleich“ ausführen, danach optional einen
 * täglichen Trigger einrichten (Uhr-Symbol → Trigger hinzufügen → einsaetzeAbgleich → Tagesbasiert).
 *
 * Übertragen wird je Personalnummer NUR: Anzahl Einsätze, Minuten, erster und letzter Einsatz,
 * Anzahl je Jahr, Monat, Wochentag und Standort sowie für Showdown Wrapped die Personalnummern der
 * Kolleginnen und Kollegen, mit denen jemand am häufigsten gleichzeitig im Einsatz war (Top 8 je Jahr),
 * und die Zahl der Showdowns je Standort und Jahr. Namen, E-Mails, Löhne und Kosten bleiben im Sheet.
 * Gezählt werden Einsätze mit Kandidat-Status 2 (eingeteilt), die schon vorbei sind,
 * ohne Arbeitsbereiche wie Büro oder Lager (siehe EINS_AUSSCHLUSS).
 */
const EINS_CREW_URL = 'https://crew.yourshowdown.com/api/einsaetze-sync';
const EINS_TOKEN = 'HIER_DEN_HR_TOKEN_EINFÜGEN';
const EINS_BLATT_SCHICHTEN = 'Ordio Schichten (ab 2024)';
const EINS_BLATT_EINSAETZE = 'Ordio Einsätze (ab 2024)';
const EINS_AUSSCHLUSS = /büro|buero|office|verwaltung|lager/i;
const EINS_ORTE = ['München', 'Berlin', 'Düsseldorf', 'Hamburg'];

function einsaetzeAbgleich() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sch = ss.getSheetByName(EINS_BLATT_SCHICHTEN).getDataRange().getDisplayValues();
  const ein = ss.getSheetByName(EINS_BLATT_EINSAETZE).getDataRange().getDisplayValues();
  const sk = sch[0], ek = ein[0], si = n => sk.indexOf(n), ei = n => ek.indexOf(n);
  // Schicht-ID → Arbeitsbereich, Standort, Plan-Zeiten
  const schicht = {};
  for (const z of sch.slice(1)) if (z[si('Schicht-ID')]) schicht[z[si('Schicht-ID')]] = { bereich: z[si('Arbeitsbereich')], standort: z[si('Standort')], start: Date.parse(z[si('Plan Start')]), ende: Date.parse(z[si('Plan Ende')]), min: +z[si('Plan Minuten')] || 0 };
  const jetzt = Date.now(), leute = {}, doppelt = new Set(), proTag = {}, shows = {}, showsGes = new Set(); let bis = 0;
  const berlin = ms => { const d = Utilities.formatDate(new Date(ms), 'Europe/Berlin', 'M u').split(' '); return { m: +d[0] - 1, wt: +d[1] % 7 }; };
  for (const z of ein.slice(1)) {
    const sid = z[ei('Schicht-ID')], nr = String(z[ei('Personalnummer')] || '').trim();
    if (!sid || !nr || String(z[ei('Kandidat-Status')]) !== '2') continue;
    const key = sid + '|' + nr; if (doppelt.has(key)) continue; doppelt.add(key);   // Abfragefenster überlappen sich
    const s = schicht[sid] || {}; if (EINS_AUSSCHLUSS.test(s.bereich || '')) continue;
    const st = Date.parse(z[ei('Ist Start')]) || s.start; if (!st || st > jetzt) continue;
    const min = +z[ei('Arbeitszeit Min')] || s.min || 0;
    // Standort aus der Ordio-Filiale. Nicht aus dem Arbeitsbereich: Ordio zeigt bei alten Schichten den heutigen
    // Namen des Bereichs, und Berliner Bereiche wurden später umbenannt (z. B. in „🧡 Düsseldorf Showdown“).
    const ort = EINS_ORTE.find(o => String(s.standort || '').includes(o)) || (/kreuzberg|tempelhof/i.test(s.standort || '') ? 'Berlin' : '') || EINS_ORTE.find(o => String(s.bereich || '').includes(o)) || '';
    const l = leute[nr] || (leute[nr] = { nr, n: 0, min: 0, erster: st, letzter: st, jahre: {}, orte: {}, wrap: {} });
    l.n++; l.min += min; l.erster = Math.min(l.erster, st); l.letzter = Math.max(l.letzter, st);
    const j = new Date(st).getFullYear(); l.jahre[j] = (l.jahre[j] || 0) + 1; if (ort) l.orte[ort] = (l.orte[ort] || 0) + 1;
    // Für Wrapped: je Jahr Monate, Wochentage, Standorte
    const w = l.wrap[j] || (l.wrap[j] = { n: 0, min: 0, mon: Array(12).fill(0), wt: Array(7).fill(0), erster: st, o: {}, b: {} });
    const t = berlin(st); w.n++; w.min += min; w.mon[t.m]++; w.wt[t.wt]++; w.erster = Math.min(w.erster, st); if (ort) w.o[ort] = (w.o[ort] || 0) + 1;
    const en = Date.parse(z[ei('Ist Ende')]) || s.ende || st + min * 60000;
    if (ort) { const tagKey = ort + '|' + Utilities.formatDate(new Date(st), 'Europe/Berlin', 'yyyy-MM-dd'); (proTag[tagKey] = proTag[tagKey] || []).push({ nr, st, en, j });
      const showKey = ort + '|' + (s.start || st); if (!showsGes.has(showKey)) { showsGes.add(showKey); shows[j] = shows[j] || {}; shows[j][ort] = (shows[j][ort] || 0) + 1; } }
    bis = Math.max(bis, st);
  }
  // Wer war gleichzeitig im Einsatz (gleicher Standort, überlappende Zeiten)?
  for (const liste of Object.values(proTag)) for (let a = 0; a < liste.length; a++) for (let b = a + 1; b < liste.length; b++) {
    const x = liste[a], y = liste[b]; if (x.nr === y.nr || x.st >= y.en || y.st >= x.en) continue;
    const bx = leute[x.nr].wrap[x.j].b, by = leute[y.nr].wrap[y.j].b; bx[y.nr] = (bx[y.nr] || 0) + 1; by[x.nr] = (by[x.nr] || 0) + 1;
  }
  for (const l of Object.values(leute)) for (const w of Object.values(l.wrap)) w.b = Object.entries(w.b).sort((p, q) => q[1] - p[1]).slice(0, 8);
  const r = UrlFetchApp.fetch(EINS_CREW_URL, { method: 'post', contentType: 'application/json', headers: { 'x-token': EINS_TOKEN }, payload: JSON.stringify({ bis, shows, leute: Object.values(leute) }), muteHttpExceptions: true });
  Logger.log(r.getResponseCode() + ' ' + r.getContentText());
}
