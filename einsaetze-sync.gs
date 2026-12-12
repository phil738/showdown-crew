/**
 * Showdown Crew – Showdown-Einsätze aus der Ordio-Historie
 * Einfügen im Sheet „Ordio Historie“ (Blätter „Ordio Schichten (ab 2024)“ und „Ordio Einsätze (ab 2024)“)
 * unter Erweiterungen → Apps Script. Einmal „einsaetzeAbgleich“ ausführen, danach optional einen
 * täglichen Trigger einrichten (Uhr-Symbol → Trigger hinzufügen → einsaetzeAbgleich → Tagesbasiert).
 *
 * Übertragen wird je Personalnummer NUR: Anzahl Einsätze, Minuten, erster und letzter Einsatz,
 * Anzahl je Jahr und je Standort. Namen, E-Mails, Löhne und Kosten bleiben im Sheet.
 * Gezählt werden Einsätze mit Kandidat-Status 2 (eingeteilt), die schon vorbei sind,
 * ohne Arbeitsbereiche wie Büro oder Lager (siehe AUSSCHLUSS).
 */
const CREW_URL = 'https://crew.yourshowdown.com/api/einsaetze-sync';
const HR_TOKEN = 'HIER_DEN_HR_TOKEN_EINFÜGEN';
const BLATT_SCHICHTEN = 'Ordio Schichten (ab 2024)';
const BLATT_EINSAETZE = 'Ordio Einsätze (ab 2024)';
const AUSSCHLUSS = /büro|buero|office|verwaltung|lager/i;
const ORTE = ['München', 'Berlin', 'Düsseldorf', 'Hamburg'];

function einsaetzeAbgleich() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sch = ss.getSheetByName(BLATT_SCHICHTEN).getDataRange().getDisplayValues();
  const ein = ss.getSheetByName(BLATT_EINSAETZE).getDataRange().getDisplayValues();
  const sk = sch[0], ek = ein[0], si = n => sk.indexOf(n), ei = n => ek.indexOf(n);
  // Schicht-ID → Arbeitsbereich, Standort, Plan-Zeiten
  const schicht = {};
  for (const z of sch.slice(1)) if (z[si('Schicht-ID')]) schicht[z[si('Schicht-ID')]] = { bereich: z[si('Arbeitsbereich')], standort: z[si('Standort')], start: Date.parse(z[si('Plan Start')]), ende: Date.parse(z[si('Plan Ende')]), min: +z[si('Plan Minuten')] || 0 };
  const jetzt = Date.now(), leute = {}, doppelt = new Set(); let bis = 0;
  for (const z of ein.slice(1)) {
    const sid = z[ei('Schicht-ID')], nr = String(z[ei('Personalnummer')] || '').trim();
    if (!sid || !nr || String(z[ei('Kandidat-Status')]) !== '2') continue;
    const key = sid + '|' + nr; if (doppelt.has(key)) continue; doppelt.add(key);   // Abfragefenster überlappen sich
    const s = schicht[sid] || {}; if (AUSSCHLUSS.test(s.bereich || '')) continue;
    const st = Date.parse(z[ei('Ist Start')]) || s.start; if (!st || st > jetzt) continue;
    const min = +z[ei('Arbeitszeit Min')] || s.min || 0;
    // Standort aus dem Arbeitsbereich (z. B. „🧡 Düsseldorf Showdown“), sonst aus der Filiale
    const ort = ORTE.find(o => String(s.bereich || '').includes(o)) || ORTE.find(o => String(s.standort || '').includes(o)) || '';
    const l = leute[nr] || (leute[nr] = { nr, n: 0, min: 0, erster: st, letzter: st, jahre: {}, orte: {} });
    l.n++; l.min += min; l.erster = Math.min(l.erster, st); l.letzter = Math.max(l.letzter, st);
    const j = new Date(st).getFullYear(); l.jahre[j] = (l.jahre[j] || 0) + 1; if (ort) l.orte[ort] = (l.orte[ort] || 0) + 1;
    bis = Math.max(bis, st);
  }
  const r = UrlFetchApp.fetch(CREW_URL, { method: 'post', contentType: 'application/json', headers: { 'x-token': HR_TOKEN }, payload: JSON.stringify({ bis, leute: Object.values(leute) }), muteHttpExceptions: true });
  Logger.log(r.getResponseCode() + ' ' + r.getContentText());
}
