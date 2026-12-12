/**
 * Showdown Crew – HR-Abgleich
 * Einfügen im HR-Google-Sheet unter Erweiterungen → Apps Script.
 * Schickt NUR diese Spalten an die App: Personalnummer, Name, E-Mail, Standort, Rolle, Status.
 * Gehälter, Adressen usw. bleiben im Sheet.
 */
const CREW_URL = 'https://crew.yourshowdown.com/api/hr-sync';
const HR_TOKEN = 'HIER_DEN_HR_TOKEN_EINFÜGEN';
const BLATT = '';            // Name des Tabellenblatts, leer = erstes Blatt
const SPALTEN = { 'Personalnummer': ['personalnummer', 'pers.-nr', 'persnr'], 'Name': ['name'], 'E-Mail': ['e-mail', 'email', 'mail'], 'Standort': ['standort'], 'Rolle': ['rolle', 'position', 'funktion'], 'Status': ['status'] };

function crewAbgleich() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = BLATT ? ss.getSheetByName(BLATT) : ss.getSheets()[0];
  const [kopf, ...zeilen] = sh.getDataRange().getDisplayValues();
  const idx = {};
  for (const [ziel, namen] of Object.entries(SPALTEN)) {
    const i = kopf.findIndex(h => namen.some(n => String(h).trim().toLowerCase().startsWith(n)));
    if (i < 0 && ziel !== 'Status') throw new Error('Spalte fehlt im Sheet: ' + ziel);
    idx[ziel] = i;
  }
  const rows = zeilen.filter(z => z[idx['Personalnummer']]).map(z => Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, i < 0 ? 'aktiv' : z[i]])));
  const r = UrlFetchApp.fetch(CREW_URL, { method: 'post', contentType: 'application/json', headers: { 'x-token': HR_TOKEN }, payload: JSON.stringify({ rows }), muteHttpExceptions: true });
  console.log(r.getResponseCode(), r.getContentText());
}

/** Einmal ausführen: richtet den stündlichen Abgleich ein. */
function einrichten() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('crewAbgleich').timeBased().everyHours(1).create();
  crewAbgleich();
}
