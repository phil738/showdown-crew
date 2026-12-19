/**
 * Showdown Crew – Gruppen aus dem Slotplan an die Crew-App schicken
 *
 * Wozu: In der Crew-App sieht jeder Game Master an seiner Schicht, welche Gruppen er hat
 * (Uhrzeit, Personenzahl, Tarif) und kommt per „Tarif-Info“ direkt zum passenden Tarif-Kurs.
 *
 * Einfügen im Slotplan-Tool (Sheet „01_Automatisierungen_CurrentOrders“) unter
 * Erweiterungen → Apps Script ALS NEUE DATEI (links bei „Dateien“ auf + → Skript, Name z. B. „Crew“).
 * Der vorhandene Slotplan-Code bleibt unverändert; diese Datei nutzt nur seine Funktionen
 * ladeTageDaten() (Buchungen) und holeSlotplanPersonal() (eingeteilte Game Master).
 *
 * Einrichten:
 * 1. Unten bei CREW_TOKEN den HR_TOKEN aus /etc/crew.env eintragen (nicht in Chats oder Mails weitergeben).
 * 2. Einmal „crewSlotplanAbgleich“ ausführen und die Berechtigung bestätigen.
 * 3. Trigger einrichten: Uhr-Symbol → Trigger hinzufügen → crewSlotplanAbgleich → zeitgesteuert → alle 30 Minuten.
 *
 * Übertragen wird je Buchung NUR: Vorgangs-/Buchungsnummer (als Schlüssel), Beginn, Ende, Personenzahl,
 * Tarif, Zusatzartikel (z. B. „8x Upgrade: Kindergeburtstag - Premium“) und die Vornamen der eingeteilten
 * Game Master. Kundennamen, E-Mails, Telefonnummern, Notizen und Preise bleiben im Sheet.
 */
var CREW_SLOT_URL = 'https://crew.yourshowdown.com/api/slotplan-sync';
var CREW_TOKEN = 'HIER_DEN_HR_TOKEN_EINFÜGEN';
var CREW_STANDORTE = ['Kreuzberg', 'Düsseldorf', 'München', 'Hamburg'];
var CREW_TAGE = 7;   // heute und die nächsten 6 Tage

function crewSlotplanAbgleich() {
  var tz = (typeof _tzHolen_ === 'function') ? _tzHolen_() : 'Europe/Berlin';
  var heute = new Date(); heute.setHours(0, 0, 0, 0);
  var tage = [];
  for (var i = 0; i < CREW_TAGE; i++) { var d = new Date(heute); d.setDate(d.getDate() + i); tage.push(Utilities.formatDate(d, tz, 'dd.MM.yyyy')); }
  var paket = [], fehler = [];
  CREW_STANDORTE.forEach(function(st) {
    var r = ladeTageDaten(st, tage);
    if (!r || !r.ok) { fehler.push(st + ': ' + (r && r.err)); return; }
    tage.forEach(function(tag) {
      var pers = holeSlotplanPersonal(st, tag), staff = (pers && pers.ok && pers.payload && pers.payload.staffStore) || {};
      var buchungen = (r.daten[tag] || []).filter(function(bk) { return !bk.istTest && !bk.storniert && !bk.istOption; }).map(function(bk) {
        return {
          ref: String(bk.vorgangsnr || bk.buchungsnrRaw || (tag + '_' + bk.startH + '_' + bk.beschreibung.substring(0, 20))),
          start: _crewZeit_(tag, bk.startH), ende: _crewZeit_(tag, bk.endH),
          tn: bk.tn, tarif: String(bk.tarif || '').trim() || _crewTarifAusBeschreibung_(bk.beschreibung),
          artikel: _crewArtikel_(bk), gm: _crewGameMaster_(staff, tag, bk)
        };
      });
      paket.push({ standort: st, datum: tag, buchungen: buchungen });
    });
  });
  var antwort = UrlFetchApp.fetch(CREW_SLOT_URL, { method: 'post', contentType: 'application/json', headers: { 'x-token': CREW_TOKEN }, payload: JSON.stringify({ tage: paket }), muteHttpExceptions: true });
  Logger.log('Crew: ' + antwort.getResponseCode() + ' ' + antwort.getContentText() + (fehler.length ? ' | Fehler: ' + fehler.join('; ') : ''));
}

// "19.12.2026" + 15.5 → Zeitpunkt in ms (Zeitzone des Skripts, Europe/Berlin)
function _crewZeit_(tag, h) {
  var m = String(tag).match(/^(\d{2})\.(\d{2})\.(\d{4})$/); if (!m) return 0;
  var std = Math.floor(h), min = Math.round((h - std) * 60);
  return new Date(+m[3], +m[2] - 1, +m[1], std, min).getTime();
}

// Zusatzartikel aus Beschreibung und Add-on-Spalte, z. B. „8x Upgrade: Kindergeburtstag - Premium“, „8x Medaillen“
function _crewArtikel_(bk) {
  var l = [];
  String(bk.beschreibung || '').split(',').concat(String(bk.addons || '').split(',')).forEach(function(t) {
    t = t.replace(/@.*$/, '').trim(); if (!t || /Your Showdown/i.test(t)) return;
    if (/^\d+\s*x\s+\S/i.test(t) && l.indexOf(t) < 0) l.push(t);
  });
  return l;
}

// Fallback, wenn die Tarif-Spalte leer ist: Tarif steht im ersten Teil der Beschreibung hinter „Your Showdown <Ort> - “ (egal an welcher Stelle)
function _crewTarifAusBeschreibung_(b) {
  var teile = String(b || '').split(',');
  for (var i = 0; i < teile.length; i++) { var m = teile[i].match(/Your Showdown[^-]*-\s*(.+)$/i); if (m) return m[1].trim(); }
  return '';
}

// Eingeteilte Game Master einer Buchung: neue stabile Schlüssel „S|Standort|Tag|V:Vorgangsnr|Teil“
// und ältere Schlüssel „Startzeit_Beschreibung(20)_Vorgangsnr_Spalte“
function _crewGameMaster_(staff, tag, bk) {
  var namen = [], vnr = String(bk.vorgangsnr || ''), alt = bk.startH + '_' + String(bk.beschreibung || '').substring(0, 20);
  Object.keys(staff).forEach(function(k) {
    var v = String(staff[k] || '').trim(); if (!v || /^_+$/.test(v)) return;
    var p = k.split('|'), passt = false;
    if (p[0] === 'S' && p.length >= 5) passt = p[2] === tag && vnr && p[3] === 'V:' + vnr;
    else passt = k.indexOf(vnr ? alt + '_' + vnr + '_' : alt + '_') === 0;
    if (passt && namen.indexOf(v) < 0) namen.push(v);
  });
  return namen;
}
