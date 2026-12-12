/**
 * Showdown Crew – HR-Abgleich
 * Einfügen im HR-Google-Sheet unter Erweiterungen → Apps Script.
 * Titel: Geschäftsführer (nur Philipp Dieckmann) = COO, „Standortleitung …“ = Standortleitung, sonst Game Master. Teamleads legt ihr in der App fest.
 * Schickt NUR diese Spalten (Name darf auch als Vorname + Nachname getrennt sein) an die App: Personalnummer, Name, E-Mail, Standort, Rolle, Status, Telefon, Eintrittsdatum und vom Geburtsdatum nur Tag und Monat (ohne Jahr).
 * Gehälter, Adressen usw. bleiben im Sheet.
 */
const CREW_URL = 'https://crew.yourshowdown.com/api/hr-sync';
const HR_TOKEN = 'HIER_DEN_HR_TOKEN_EINFÜGEN';
const BLATT = '';            // Name des Tabellenblatts, leer = erstes Blatt
const SHEET_ID = '';         // nur nötig, wenn das Skript nicht über das Sheet geöffnet wurde: ID aus der Sheet-Adresse
const SPALTEN = { 'Eintritt': ['eintrittsdatum', 'eintritt', 'beginn', 'vertragsbeginn', 'startdatum', 'einstellungsdatum'], 'Geburtstag': ['geburtsdatum', 'geburtstag', 'geb.', 'geb.-datum', 'geb.datum', 'geburt', 'birthday'], 'Personalnummer': ['personalnummer', 'pnr.', 'pnr', 'pers.-nr', 'pers.-nr.', 'persnr', 'mitarbeiternummer', 'personal-nr.', 'nr'], 'Name': ['name', 'vollständiger name'], 'E-Mail': ['e-mail', 'email', 'mail', 'e-mail-adresse'], 'Standort': ['standort', 'filiale', 'ort'], 'Rolle': ['rolle', 'titel', 'position', 'funktion'], 'Status': ['status'], 'Telefon': ['telefon', 'handy', 'mobil', 'telefonnummer', 'phone'] };

function crewAbgleich() {
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(), sh = BLATT ? ss.getSheetByName(BLATT) : ss.getSheets()[0];
  const [kopf, ...zeilen] = sh.getDataRange().getDisplayValues();
  const finde = namen => kopf.findIndex(h => namen.some(n => String(h).trim().toLowerCase() === n || String(h).trim().toLowerCase().startsWith(n + ' ')));
  const idx = {};
  for (const [ziel, namen] of Object.entries(SPALTEN)) idx[ziel] = finde(namen);
  // Vor- und Nachname in getrennten Spalten? Dann zusammensetzen.
  const iVor = finde(['vorname', 'first name']), iNach = finde(['nachname', 'name', 'last name', 'familienname']);
  const iAus = finde(['austrittsdatum', 'austritt', 'vertragsende']);
  const getrennt = idx['Name'] < 0 || (iVor >= 0 && iNach >= 0 && iVor !== iNach);
  for (const [ziel, i] of Object.entries(idx)) if (i < 0 && ziel !== 'Status' && ziel !== 'Telefon' && ziel !== 'Geburtstag' && ziel !== 'Eintritt' && !(ziel === 'Name' && getrennt && iVor >= 0)) throw new Error('Spalte fehlt im Sheet: ' + ziel + '. Gefunden: ' + kopf.join(', '));
  const rows = zeilen.filter(z => z[idx['Personalnummer']]).map(z => {
    const r = Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, i < 0 ? (k === 'Status' ? 'aktiv' : '') : z[i]]));
    // Eintrittsdatum als TT.MM.JJJJ
    if (r['Eintritt'] instanceof Date) r['Eintritt'] = Utilities.formatDate(r['Eintritt'], 'Europe/Berlin', 'dd.MM.yyyy');
    // Vom Geburtsdatum nur Tag und Monat übertragen
    const gb = String(r['Geburtstag'] || '').trim().match(/^(\d{1,2})\.(\d{1,2})\./) || String(r['Geburtstag'] || '').trim().match(/^\d{4}-(\d{2})-(\d{2})/); r['Geburtstag'] = gb ? (String(r['Geburtstag']).includes('-') ? `${gb[2]}.${gb[1]}.` : `${gb[1]}.${gb[2]}.`) : '';
    if (getrennt && iVor >= 0) r['Name'] = [z[iVor], iNach >= 0 ? z[iNach] : ''].join(' ').trim();
    // Austrittsdatum erreicht? Dann ausgetreten.
    const aus = iAus >= 0 ? String(z[iAus]).trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/) : null;
    if (aus) { const d = new Date((+aus[3] < 100 ? 2000 : 0) + +aus[3], +aus[2] - 1, +aus[1]); if (d <= new Date()) r['Status'] = 'ausgetreten'; }
    return r;
  });
  const r = UrlFetchApp.fetch(CREW_URL, { method: 'post', contentType: 'application/json', headers: { 'x-token': HR_TOKEN }, payload: JSON.stringify({ rows }), muteHttpExceptions: true });
  console.log(r.getResponseCode(), r.getContentText());
}

/** Einmal ausführen: richtet den stündlichen Abgleich ein. */
function einrichten() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('crewAbgleich').timeBased().everyHours(1).create();
  crewAbgleich();
}
