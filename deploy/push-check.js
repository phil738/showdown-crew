// Prüft Push für eine Person: angemeldete Geräte, letzte Meldungen an sie, und schickt eine Test-Push mit Ergebnis.
// Aufruf auf dem Server: cd /opt/crew && set -a && . /etc/crew.env && node deploy/push-check.js [Personalnummer, sonst COO]
const { DatabaseSync } = require('node:sqlite');
const path = require('path'), webpush = require('web-push');
const db = new DatabaseSync(path.join(process.env.DATA_DIR || '/var/lib/crew', 'crew.db'));
const J = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const arg = process.argv[2];
const p = arg ? db.prepare('SELECT * FROM people WHERE id=?').get(arg) : db.prepare("SELECT * FROM people WHERE rolle='coo' AND status='aktiv' AND COALESCE(demo,0)=0 ORDER BY id LIMIT 1").get();
if (!p) { console.log('Person nicht gefunden.'); process.exit(1); }
const v = J(db.prepare("SELECT v FROM settings WHERE k='vapid'").get()?.v, null);
if (!v?.publicKey) { console.log('Keine Push-Schlüssel (VAPID) gespeichert.'); process.exit(1); }
webpush.setVapidDetails('mailto:' + (process.env.MAIL_FROM || process.env.SMTP_USER || 'crew@example.com'), v.publicKey, v.privateKey);
const subs = db.prepare('SELECT * FROM push_subs WHERE pid=?').all(p.id);
console.log(`Person: ${p.name} (${p.id}, ${p.rolle}) · angemeldete Geräte für Push: ${subs.length}`);
const tk = db.prepare('SELECT t.ts,t.titel,t.quelle FROM ticker_an a JOIN ticker t ON t.id=a.tid WHERE a.pid=? ORDER BY t.ts DESC LIMIT 3').all(p.id);
console.log('Letzte Meldungen an diese Person:', tk.length ? '' : 'keine'); tk.forEach(t => console.log(' -', new Date(t.ts).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }), t.quelle || '', '|', t.titel || ''));
(async () => {
  for (const s of subs) {
    const ziel = String(s.endpoint).replace(/^https:\/\/([^/]+).*/, '$1');
    try { const r = await webpush.sendNotification(J(s.sub), JSON.stringify({ title: 'Test-Push Crew-App', body: 'Wenn du das siehst, funktioniert Push auf diesem Gerät.', url: '/#ticker' }), { TTL: 3600, urgency: 'high' }); console.log(` Gerät (${ziel}): gesendet, Antwort ${r.statusCode}`); }
    catch (e) { console.log(` Gerät (${ziel}): FEHLER ${e.statusCode || ''} ${String(e.body || e.message).slice(0, 200)}`); }
  }
})();
