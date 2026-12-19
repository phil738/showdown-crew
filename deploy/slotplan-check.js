// Prüft die zuletzt vom Slotplan empfangenen Buchungen (heute): kommt gm_ordio mit ordio_id an,
// und passt jede ID zu einer Ordio-Schicht (oeid) am selben Standort und Tag, mit der Gruppe ganz in der Schichtzeit?
// Aufruf auf dem Server: cd /opt/crew && set -a && . /etc/crew.env && node deploy/slotplan-check.js [JJJJ-MM-TT]
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const db = new DatabaseSync(path.join(process.env.DATA_DIR || '/var/lib/crew', 'crew.db'), { readOnly: true });
const J = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const tagBerlin = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const uhr = ms => new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
const tag = process.argv[2] || tagBerlin(Date.now());

const spalten = db.prepare('PRAGMA table_info(buchungen)').all().map(c => c.name);
if (!spalten.includes('gm_ordio')) { console.log('Spalte gm_ordio fehlt: Server-Stand ist älter als da4435d.'); process.exit(1); }
const sync = db.prepare("SELECT v FROM settings WHERE k='slotplan_sync'").get();
console.log('Letzter Slotplan-Abgleich:', sync ? sync.v : '(unbekannt)', '| Tag:', tag);

const bu = db.prepare('SELECT * FROM buchungen WHERE tag=? ORDER BY ort,start').all(tag);
const sch = db.prepare('SELECT s.pid,s.ort,s.start,s.ende,s.oeid,p.name FROM schichten s LEFT JOIN people p ON p.id=s.pid WHERE s.start<? AND s.ende>?').all(Date.parse(tag + 'T23:59:59+01:00'), Date.parse(tag + 'T00:00:00+01:00'));
let mitFeld = 0, mitId = 0, zugeordnet = 0; const probleme = [];
for (const b of bu) {
  const go = J(b.gm_ordio, null); if (Array.isArray(go) && go.length) mitFeld++;
  for (const g of (go || []).filter(x => x.ordio_id)) {
    mitId++;
    const passend = sch.filter(s => String(s.oeid) === String(g.ordio_id) && s.ort === b.ort);
    const treffer = passend.find(s => b.start >= s.start && (b.ende || b.start) <= s.ende);
    if (treffer) zugeordnet++;
    else probleme.push(`${b.ort} ${uhr(b.start)}–${uhr(b.ende)} ${b.tarif || '?'} | ${g.name} (ID ${g.ordio_id}): ` + (passend.length ? 'Schicht ' + passend.map(s => uhr(s.start) + '–' + uhr(s.ende)).join(', ') + ', Gruppe liegt nicht ganz darin' : 'keine Ordio-Schicht mit dieser ID an diesem Standort/Tag'));
  }
}
console.log(`Buchungen: ${bu.length} | mit gm_ordio: ${mitFeld} | eingeteilte GMs mit ordio_id: ${mitId} | davon einer Schicht zugeordnet: ${zugeordnet}`);
console.log(`Schichten an dem Tag: ${sch.length}, davon mit oeid: ${sch.filter(s => s.oeid).length}`);
if (probleme.length) { console.log('\nNicht zugeordnet:'); probleme.forEach(p => console.log(' - ' + p)); }
