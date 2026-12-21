// Teamfoto eines Standorts auf dem Server setzen (statt Hochladen in der App), z. B. nach scp:
//   cd /opt/crew && set -a && . /etc/crew.env && node deploy/teamfoto-setzen.js Hamburg 2026 /tmp/hamburg.jpg
// Der laufende Server liest die Einstellung bei jeder Anfrage neu, ein Neustart ist nicht nötig.
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'), path = require('path');
const [ort, jahrS, datei] = process.argv.slice(2), jahr = +jahrS;
const ORTE = (process.env.STANDORTE || 'München,Berlin,Düsseldorf,Hamburg').split(',').map(s => s.trim());
if (!ORTE.includes(ort) || !(jahr >= 2020 && jahr <= 2100) || !datei) { console.log('Aufruf: node deploy/teamfoto-setzen.js <' + ORTE.join('|') + '> <Jahr> <Datei.jpg>'); process.exit(1); }
const b = fs.readFileSync(datei); if (b[0] != 0xff || b[1] != 0xd8) { console.log('Bitte ein JPG-Foto.'); process.exit(1); }
const DATA = process.env.DATA_DIR || '/var/lib/crew', TF = path.join(DATA, 'teamfotos'); fs.mkdirSync(TF, { recursive: true });
const slug = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-');   // wie slug() in server.js
const ziel = path.join(TF, slug(ort) + '-' + jahr + '.jpg'); fs.writeFileSync(ziel, b);
try { const st = fs.statSync(DATA); fs.chownSync(ziel, st.uid, st.gid); } catch {}
const db = new DatabaseSync(path.join(DATA, 'crew.db'));
const t = (() => { try { return JSON.parse(db.prepare("SELECT v FROM settings WHERE k='teamfotos'").get()?.v || '{}') || {}; } catch { return {}; } })();
t[ort] = (t[ort] || []).filter(x => x.jahr != jahr).concat({ jahr, v: Date.now().toString(36), datum: new Date().toLocaleDateString('de-DE'), von: 'COO' });
db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('teamfotos',?)").run(JSON.stringify(t));
console.log('Teamfoto gesetzt:', ort, jahr, '→', ziel);
