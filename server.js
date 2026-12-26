// Showdown Crew – Schulungs- und Onboarding-App
process.env.TZ = 'Europe/Berlin';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');
const express = require('express'), Busboy = require('busboy'), webpush = require('web-push'), nodemailer = require('nodemailer');
const { DatabaseSync } = require('node:sqlite');

// ---------- Konfiguration ----------
const ENV = process.env;
const DATA = path.resolve(ENV.DATA_DIR || path.join(__dirname, 'data'));
const PORT = +ENV.PORT || 3000;
const BASE_URL = (ENV.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const ORTE = (ENV.STANDORTE || 'München,Berlin,Düsseldorf,Hamburg').split(',').map(s => s.trim());
for (const d of ['videos', 'raw', 'photos', 'backup', 'plaene']) fs.mkdirSync(path.join(DATA, d), { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'crew.db'));
db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY,name TEXT,email TEXT,ort TEXT,rolle TEXT,status TEXT DEFAULT 'aktiv',start INTEGER,pin_hash TEXT,fails INTEGER DEFAULT 0,locked_until INTEGER DEFAULT 0,ds_ack INTEGER,photo TEXT,photo_ok INTEGER,seen INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,pid TEXT,expires INTEGER);
CREATE TABLE IF NOT EXISTS courses(id INTEGER PRIMARY KEY AUTOINCREMENT,titel TEXT DEFAULT '',art TEXT DEFAULT 'info',phase INTEGER DEFAULT 0,tag INTEGER,frist INTEGER DEFAULT 7,pfrist INTEGER DEFAULT 21,orte TEXT,version INTEGER DEFAULT 1,t TEXT,fragen TEXT,praxis TEXT,video TEXT,vtt TEXT,dauer INTEGER,status TEXT DEFAULT 'entwurf',hinweis TEXT,transkript TEXT);
CREATE TABLE IF NOT EXISTS progress(pid TEXT,cid INTEGER,views INTEGER DEFAULT 0,last INTEGER,vers INTEGER DEFAULT 0,quiz INTEGER,px INTEGER,pv TEXT,neuab INTEGER,PRIMARY KEY(pid,cid));
CREATE TABLE IF NOT EXISTS werte(id TEXT PRIMARY KEY,name TEXT,wert TEXT,pend_wert TEXT,pend_tag INTEGER);
CREATE TABLE IF NOT EXISTS aend(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,alt TEXT,neu TEXT,tag INTEGER,kurse TEXT,an TEXT);
CREATE TABLE IF NOT EXISTS aend_ack(aid INTEGER,pid TEXT,tag INTEGER,PRIMARY KEY(aid,pid));
CREATE TABLE IF NOT EXISTS falsch(cid INTEGER,idx INTEGER,n INTEGER,PRIMARY KEY(cid,idx));
CREATE TABLE IF NOT EXISTS mail_log(key TEXT PRIMARY KEY,an TEXT,betreff TEXT,tag INTEGER,ok INTEGER);
CREATE TABLE IF NOT EXISTS push_subs(endpoint TEXT PRIMARY KEY,pid TEXT,sub TEXT);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);`);
try { db.exec('ALTER TABLE people ADD COLUMN vorab INTEGER'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN vorab_bis INTEGER'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN rufname TEXT'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN demo INTEGER'); } catch {}
db.exec('CREATE TABLE IF NOT EXISTS verkn(vid TEXT,hid TEXT,tag INTEGER,PRIMARY KEY(vid,hid))');
try { db.exec('ALTER TABLE people ADD COLUMN eingeladen INTEGER'); } catch {}
try { db.exec('ALTER TABLE schichten ADD COLUMN name TEXT'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN telefon TEXT'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN fb_photo TEXT'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN prefs TEXT'); } catch {}
try { db.exec('ALTER TABLE courses ADD COLUMN vbearb TEXT'); } catch {}
try { db.exec('ALTER TABLE courses ADD COLUMN fortschritt TEXT'); } catch {}
try { db.exec('ALTER TABLE courses ADD COLUMN kat TEXT'); } catch {}
try { db.exec('ALTER TABLE courses ADD COLUMN nr TEXT'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN redaktion INTEGER'); } catch {}
// Redaktion als Zusatzrecht: wer schon einen Standort hat (z. B. Game Master), behält seine Rolle und bekommt die Redaktion dazu
db.exec("UPDATE people SET redaktion=1,rolle='gm' WHERE rolle='red' AND ort IS NOT NULL AND ort!='alle'");
for (const c of ['quelle TEXT', 'quizq TEXT', 'quelltext TEXT', 'nr_manuell INTEGER', 'buzzer INTEGER', 'thumb TEXT']) try { db.exec('ALTER TABLE courses ADD COLUMN ' + c); } catch {}
const KATS = { spiel: 'Spiel', prozess: 'Prozess', tarif: 'Tarif' };
db.exec("UPDATE courses SET vbearb=NULL WHERE vbearb='läuft'");
db.exec('CREATE TABLE IF NOT EXISTS ki_fragen(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,ort TEXT,frage TEXT,antwort TEXT,quellen TEXT,offen INTEGER,ts INTEGER)');
try { db.exec('ALTER TABLE ki_fragen ADD COLUMN tok_ein INTEGER'); db.exec('ALTER TABLE ki_fragen ADD COLUMN tok_aus INTEGER'); db.exec('ALTER TABLE ki_fragen ADD COLUMN modell TEXT'); } catch {}
db.exec('CREATE TABLE IF NOT EXISTS ki_wissen(id INTEGER PRIMARY KEY AUTOINCREMENT,frage TEXT,antwort TEXT,ort TEXT,von TEXT,ts INTEGER)');
db.exec('CREATE TABLE IF NOT EXISTS erinnert(k TEXT PRIMARY KEY,tag INTEGER)');
db.exec('UPDATE people SET photo_ok=1 WHERE photo IS NOT NULL AND photo_ok IS NULL');
try { db.exec('ALTER TABLE schichten ADD COLUMN tel TEXT'); } catch {}
db.exec('CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY,pid TEXT,expires INTEGER,used INTEGER)');
db.exec(`CREATE TABLE IF NOT EXISTS wiki(id INTEGER PRIMARY KEY AUTOINCREMENT,titel TEXT,kat TEXT,ort TEXT,text TEXT,upd INTEGER,von TEXT);
CREATE TABLE IF NOT EXISTS plaene(id INTEGER PRIMARY KEY AUTOINCREMENT,ort TEXT,datum INTEGER,art TEXT,titel TEXT,datei TEXT,mime TEXT,upd INTEGER,von TEXT);
CREATE TABLE IF NOT EXISTS standorte(ort TEXT PRIMARY KEY,data TEXT,upd INTEGER,von TEXT);
CREATE TABLE IF NOT EXISTS safe(ort TEXT PRIMARY KEY,code TEXT,zusatz TEXT,faellig INTEGER,upd INTEGER,von TEXT);
CREATE TABLE IF NOT EXISTS schichten(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,ort TEXT,start INTEGER,ende INTEGER,position TEXT);
CREATE INDEX IF NOT EXISTS schichten_start ON schichten(start);
CREATE TABLE IF NOT EXISTS nachrichten(id INTEGER PRIMARY KEY AUTOINCREMENT,von TEXT,von_name TEXT,titel TEXT,text TEXT,ziel TEXT,an TEXT,zeit INTEGER);
CREATE TABLE IF NOT EXISTS nachricht_gelesen(nid INTEGER,pid TEXT,zeit INTEGER,PRIMARY KEY(nid,pid));`);
const q = (sql, ...a) => db.prepare(sql).all(...a), q1 = (sql, ...a) => db.prepare(sql).get(...a), run = (sql, ...a) => db.prepare(sql).run(...a);
const getS = (k, d) => { const r = q1('SELECT v FROM settings WHERE k=?', k); return r ? JSON.parse(r.v) : d; };
const setS = (k, v) => run('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v));
try { db.exec('ALTER TABLE people ADD COLUMN fest INTEGER'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN willk INTEGER'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN geb TEXT'); } catch {}
try { db.exec('ALTER TABLE people ADD COLUMN eintritt INTEGER'); } catch {}
for (const sql of ['ALTER TABLE schichten ADD COLUMN osid TEXT', 'ALTER TABLE schichten ADD COLUMN ocid TEXT', 'ALTER TABLE schichten ADD COLUMN oeid TEXT', 'ALTER TABLE schichten ADD COLUMN ersatz INTEGER', 'ALTER TABLE schichten ADD COLUMN tag TEXT', 'ALTER TABLE people ADD COLUMN ordio_id TEXT']) try { db.exec(sql); } catch {}
db.exec('CREATE TABLE IF NOT EXISTS wochenfrage(id INTEGER PRIMARY KEY AUTOINCREMENT,pid TEXT,woche INTEGER,cid INTEGER,fidx INTEGER,antwort INTEGER,richtig INTEGER,ts INTEGER,UNIQUE(pid,woche))');
try { db.exec('ALTER TABLE people ADD COLUMN lvl INTEGER'); } catch {}
db.exec('CREATE TABLE IF NOT EXISTS pflicht(pid TEXT,cid INTEGER,PRIMARY KEY(pid,cid))');
try { db.exec('ALTER TABLE pflicht ADD COLUMN tag INTEGER'); } catch {}
db.exec('CREATE TABLE IF NOT EXISTS checkl(pid TEXT,tag INTEGER,art TEXT,ts INTEGER,PRIMARY KEY(pid,tag,art))');
db.exec('CREATE TABLE IF NOT EXISTS offene(id INTEGER PRIMARY KEY AUTOINCREMENT,ort TEXT,start INTEGER,ende INTEGER,position TEXT,frei INTEGER,bewerber INTEGER)');
try { db.exec('ALTER TABLE offene ADD COLUMN osid TEXT'); } catch {}
const gebHeute = () => { const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); return String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
// Phase „Vor dem Start“ als erste Phase (für Eingeladene), danach Onboarding-Phasen
if (!getS('vorphase1', 0)) { let ph = getS('phasen', []); if (!ph.some(x => x.vor)) { if (!ph.length) ph = [{ n: 'Onboarding Phase 1', tage: 14 }, { n: 'Onboarding Phase 2', tage: 30 }, { n: 'Onboarding Phase 3', tage: 60 }]; else run('UPDATE courses SET phase=phase+1 WHERE phase>0'); ph.unshift({ n: 'Vor dem Start', tage: 14, vor: true }); setS('phasen', ph); } setS('vorphase1', 1); }
const WILLK_STD = `# Erste Schritte bei Your Showdown

Schön, dass du bald Teil unserer Crew in {{standort}} bist. In dieser App bereitest du dich auf deine ersten Schichten vor.

# Was jetzt auf dich zukommt
1. **{{vorphase}}:** Unter „Lernen“ findest du deine ersten Kurse. Jeder hat ein kurzes Video, eine Anleitung und ein kurzes Quiz. Bitte erledige sie bis zum **{{frist}}**.
2. **Deine ersten Schichten:** Vor Ort zeigt dir dein Teamlead die Spiele in der Praxis und hakt sie ab.
3. **Onboarding Phase 1 bis 3:** Nach deinem Start schalten sich nach und nach weitere Kurse frei. Alles, was du vorher schon gemacht hast, bleibt erhalten.

# Gut zu wissen
- Du kannst die App wie eine normale App auf deinem Handy installieren. Dann bekommst du Push-Nachrichten, zum Beispiel bei neuen Kursen.
- Fragen? Oben bei „KI“ kannst du alles fragen, was in der App steht. Sonst hilft dir deine Standortleitung.

Wir freuen uns auf dich!`;
if (!getS('phasen')) setS('phasen', [{ n: 'Beginner', tage: 7 }, { n: 'Advanced', tage: 14 }, { n: 'Expert', tage: 21 }]);
// Einmalig: die drei Onboarding-Phasen heißen jetzt Beginner, Advanced, Expert („Vor dem Start“ bleibt)
if (!getS('phasen_bae', 0)) { const ph = getS('phasen', []), haupt = ph.filter(x => !x.vor); if (haupt.length == 3) { ['Beginner', 'Advanced', 'Expert'].forEach((n, i) => haupt[i].n = n); setS('phasen', ph); } setS('phasen_bae', 1); }
if (!q1('SELECT 1 FROM werte')) run("INSERT INTO werte(id,name,wert) VALUES('soft','Softgetränk 0,3 l','3,90 €')");
if (!getS('getraenke1')) { run("UPDATE werte SET name='Softgetränke' WHERE id='soft' AND name='Softgetränk 0,3 l'"); for (const [id, n, w] of [['wasser', 'Wasser', '3,90 €'], ['alkohol', 'Alkoholische Getränke', '4,90 €'], ['gluehwein', 'Glühwein', '4,90 €']]) if (!q1('SELECT 1 FROM werte WHERE id=?', id)) run('INSERT INTO werte(id,name,wert) VALUES(?,?,?)', id, n, w); setS('getraenke1', 1); }

// ---------- Hilfsfunktionen ----------
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
const fd = n => new Date(n * 864e5).toLocaleDateString('de-DE', { timeZone: 'UTC' });
const J = (x, d) => { try { return x == null ? d : JSON.parse(x); } catch { return d; } };
const hash = pin => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pin, s, 32).toString('hex'); };
const check = (pin, h) => { if (!h) return false; const [s, x] = h.split(':'); return crypto.timingSafeEqual(Buffer.from(x, 'hex'), crypto.scryptSync(pin, s, 32)); };
const newPin = () => String(crypto.randomInt(0, 1e6)).padStart(6, '0');
const slug = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const RANG = { gm: 0, tl: 1, sl: 2, coo: 3 }, ROLLE = { coo: 'COO', red: 'Redaktion', sl: 'Standortleitung', tl: 'Teamlead', gm: 'Game Master' };
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- Profilfotos: 1. selbst hochgeladen, 2. aus dem Feedback-Tool ----------
db.exec('CREATE TABLE IF NOT EXISTS ticker(id INTEGER PRIMARY KEY AUTOINCREMENT,ts INTEGER,titel TEXT,text TEXT,quelle TEXT,ziel TEXT,ort TEXT,von TEXT,n INTEGER)');
db.exec('CREATE TABLE IF NOT EXISTS ticker_an(tid INTEGER,pid TEXT,gelesen INTEGER,PRIMARY KEY(tid,pid))');
try { db.exec('ALTER TABLE ticker ADD COLUMN meta TEXT'); } catch {}  /* Kunde, Uhrzeit, Personen, Rückruf, Buchungsnummer */
db.exec('CREATE TABLE IF NOT EXISTS props(id INTEGER PRIMARY KEY AUTOINCREMENT,von TEXT,an TEXT,ts INTEGER,text TEXT,gesehen INTEGER)');
try { db.exec('ALTER TABLE props ADD COLUMN emoji TEXT'); } catch {}
db.exec('CREATE TABLE IF NOT EXISTS einsatz_hist(pid TEXT PRIMARY KEY,n INTEGER,min INTEGER,erster INTEGER,letzter INTEGER,jahre TEXT,orte TEXT)');
try { db.exec('ALTER TABLE einsatz_hist ADD COLUMN wrap TEXT'); } catch {}
const EINSATZ_AUS = new RegExp(process.env.EINSATZ_AUSSCHLUSS || 'büro|buero|office|verwaltung|lager', 'i');
// Showdown-Einsätze: Historie aus dem Ordio-Sheet (bis „bis“) plus vergangene Schichten aus dem laufenden Abgleich danach
function einsaetze(pid) {
  const h = q1('SELECT * FROM einsatz_hist WHERE pid=?', pid), bis = (getS('einsatz_bis', null) || 0);
  const live = q('SELECT start,ende,ort,position FROM schichten WHERE pid=? AND start>? AND ende<?', pid, bis, Date.now()).filter(x => !EINSATZ_AUS.test(x.position || ''));
  const jahre = h ? JSON.parse(h.jahre || '{}') : {}, orte = h ? JSON.parse(h.orte || '{}') : {};
  for (const x of live) { const j = new Date(x.start).getFullYear(); jahre[j] = (jahre[j] || 0) + 1; if (x.ort) orte[x.ort] = (orte[x.ort] || 0) + 1; }
  const n = (h?.n || 0) + live.length; if (!n) return { n: 0, hist: !!bis };
  const min = (h?.min || 0) + live.reduce((a, x) => a + Math.max(0, Math.round((x.ende - x.start) / 60000)), 0);
  const erster = h?.erster || live[0]?.start, letzter = live.length ? live[live.length - 1].start : h?.letzter;
  const jahr = new Date().getFullYear(), MS = [10, 25, 50, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000];
  return { n, std: Math.round(min / 60), erster, letzter, diesesJahr: jahre[jahr] || 0, jahre, orte, naechster: MS.find(m => m > n) || null, letzterMS: [...MS].reverse().find(m => m <= n) || 0, hist: !!bis };
}
const fotoUrl = p => p.photo ? `/api/foto/${p.id}?v=${p.photo}` : p.fb_photo ? `/api/foto/${p.id}?v=f${p.fb_photo}` : null;
async function feedbackFotos() {
  const url = ENV.FEEDBACK_FOTOS_URL; if (!url) return { fehler: 'FEEDBACK_FOTOS_URL fehlt in /etc/crew.env' };
  const r = await fetch(url, { headers: { 'x-key': ENV.FEEDBACK_KEY || '', accept: 'application/json' } });
  if (!r.ok) throw new Error('Feedback-Tool antwortet mit ' + r.status);
  let l = await r.json(); l = Array.isArray(l) ? l : l.items || l.team || l.data || [];
  const alle = q("SELECT id,name,email,ort,fb_photo FROM people WHERE status!='ausgetreten'"), norm = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9@.]/g, '');
  const erg = { geladen: 0, unveraendert: 0, unbekannt: [], entfernt: 0 }, gesehen = new Set();
  for (const x of l) {
    const bild = x.foto || x.photo || x.bild || x.url; if (!bild) continue;
    const p = alle.find(p => x.nr && String(x.nr) == p.id) || alle.find(p => x.email && norm(x.email) == norm(p.email)) || alle.find(p => x.name && norm(x.name) == norm(p.name) && (!x.ort || norm(x.ort) == norm(p.ort)));
    if (!p) { erg.unbekannt.push(x.name || x.nr || x.email); continue; }
    gesehen.add(p.id); const v = crypto.createHash('sha1').update(String(x.stand || x.v || bild)).digest('hex').slice(0, 10);
    if (p.fb_photo == v && fs.existsSync(path.join(DATA, 'photos', 'fb_' + p.id + '.jpg'))) { erg.unveraendert++; continue; }
    try {
      const b = await fetch(new URL(bild, url), { headers: { 'x-key': ENV.FEEDBACK_KEY || '' } }); const typ = b.headers.get('content-type') || '';
      if (!b.ok || !typ.startsWith('image/')) throw new Error(b.status + ' ' + typ);
      const buf = Buffer.from(await b.arrayBuffer()); if (buf.length > 8e6) throw new Error('zu groß');
      const ziel = path.join(DATA, 'photos', 'fb_' + p.id + '.jpg'), tmp = ziel + '.tmp'; fs.writeFileSync(tmp, buf);
      await ff(['-i', tmp, '-vf', "scale='if(gt(iw,ih),-2,400)':'if(gt(iw,ih),400,-2)',crop=400:400", '-q:v', '4', ziel]).catch(() => fs.copyFileSync(tmp, ziel)); try { fs.unlinkSync(tmp); } catch {}
      run('UPDATE people SET fb_photo=? WHERE id=?', v, p.id); erg.geladen++;
    } catch (e) { log('Feedback-Foto', p.id, e.message); }
  }
  if (l.length) for (const p of alle.filter(p => p.fb_photo && !gesehen.has(p.id))) { try { fs.unlinkSync(path.join(DATA, 'photos', 'fb_' + p.id + '.jpg')); } catch {} run('UPDATE people SET fb_photo=NULL WHERE id=?', p.id); erg.entfernt++; }
  return erg;
}
if (ENV.FEEDBACK_FOTOS_URL && !process.argv[2]) { setInterval(() => feedbackFotos().catch(e => log('Feedback-Fotos', e.message)), 60 * 60e3); setTimeout(() => feedbackFotos().catch(e => log('Feedback-Fotos', e.message)), 25e3); }

// ---------- Kursdaten aufbereiten ----------

// Individualnummer je Kurs: S = Spiel (auch ohne Kategorie), P = Prozess, G = Game-Show-Standard. Nummern werden nie neu vergeben;
// eine neue Version übernimmt die Nummer des Kurses, den sie ersetzt.
// Kennung je Kurs: S = Spiel, BS = Buzzer-Spiel, P = Prozess, immer dreistellig (S001, BS001, P001)
const praefix = c => c.kat == 'prozess' ? 'P' : c.kat == 'tarif' ? 'T' : c.buzzer ? 'BS' : 'S';  /* T = Tarif (T001) */
const NR_RE = /^(BS|S|P|T)(\d{3,})$/;
// Einmalig: nur noch Spiel und Prozess; alle Kurse in fortlaufender Reihenfolge neu nummerieren
if (!getS('nr_neu_2027', 0)) { db.exec("UPDATE courses SET kat='prozess' WHERE kat='standard'"); db.exec("UPDATE courses SET kat='spiel' WHERE kat IS NULL OR kat=''"); db.exec("UPDATE courses SET nr=NULL,nr_manuell=NULL WHERE status!='archiv'"); setS('nr_neu_2027', 1); }
// Rundes Vorschaubild je Kurs (für Listen und Wiki): ein Standbild nach etwa einem Drittel des Videos, 160×160
async function kursThumb(id, video, dauer) {
  const name = `k${id}-th${Date.now().toString(36)}.jpg`, ziel = path.join(DATA, 'videos', name), alt = q1('SELECT thumb FROM courses WHERE id=?', id)?.thumb;
  try { await ff(['-ss', String(Math.max(0.5, (+dauer || 6) / 3)), '-i', video, '-frames:v', '1', '-vf', "scale='if(gt(iw,ih),-2,160)':'if(gt(iw,ih),160,-2)',crop=160:160", '-q:v', '4', '-y', ziel]);
    if (!fs.existsSync(ziel)) return; run('UPDATE courses SET thumb=? WHERE id=?', name, id); if (alt) try { fs.unlinkSync(path.join(DATA, 'videos', alt)); } catch {} } catch (e) { log('Vorschaubild fehlgeschlagen', id, e.message); }
}
// Fehlende Vorschaubilder für bestehende Kurse nachholen (nacheinander, kurz nach dem Start)
setTimeout(async () => { for (const c of q("SELECT id,video,dauer FROM courses WHERE video IS NOT NULL AND thumb IS NULL AND status!='archiv'")) { const v = path.join(DATA, 'videos', path.basename(c.video)); if (fs.existsSync(v)) await kursThumb(c.id, v, c.dauer); } }, 20e3);
function kursNummern() {
  const alle = q("SELECT id,kat,buzzer,nr,nr_manuell,status FROM courses WHERE NOT (status='entwurf' AND titel='') ORDER BY id"), next = {};  // leere Entwürfe bekommen noch keine Nummer
  for (const c of alle) { const m = NR_RE.exec(c.nr || ''); if (m) next[m[1]] = Math.max(next[m[1]] || 0, +m[2]); }
  for (const c of alle) {
    const vorg = +getS('ersetzt_' + c.id, 0);
    if (vorg) { const v = q1('SELECT nr,nr_manuell FROM courses WHERE id=?', vorg); if (v?.nr && (v.nr != c.nr || v.nr_manuell != c.nr_manuell)) run('UPDATE courses SET nr=?,nr_manuell=? WHERE id=?', v.nr, v.nr_manuell, c.id); continue; }
    const pre = praefix(c);
    if (c.nr && (c.nr_manuell || NR_RE.exec(c.nr)?.[1] == pre || c.status == 'archiv')) continue;  // von Hand vergebene Nummern bleiben
    next[pre] = (next[pre] || 0) + 1; const nr = pre + String(next[pre]).padStart(3, '0');
    run('UPDATE courses SET nr=? WHERE id=?', nr, c.id);
    for (const k of q("SELECT k FROM settings WHERE k LIKE 'ersetzt_%' AND v=?", String(c.id))) run('UPDATE courses SET nr=? WHERE id=?', nr, +k.k.slice(9));
  }
}
// Nächste freie Kennung je Präfix (Anzeige im Editor)
const naechsteNr = () => { const n = { S: 0, BS: 0, P: 0 }; for (const c of q('SELECT nr FROM courses WHERE nr IS NOT NULL')) { const m = NR_RE.exec(c.nr); if (m) n[m[1]] = Math.max(n[m[1]], +m[2]); } return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, k + String(v + 1).padStart(3, '0')])); };
try { db.exec('ALTER TABLE courses ADD COLUMN fotos TEXT'); } catch {}
try { db.exec('ALTER TABLE courses ADD COLUMN stumm INTEGER'); } catch {}  /* Videos dieses Kurses ohne Tonspur */
try { db.exec('ALTER TABLE courses ADD COLUMN tarife TEXT'); } catch {}
const course = r => r && { ...r, thumbUrl: r.thumb ? '/media/' + r.thumb : null, orte: J(r.orte, ORTE), t: J(r.t, {}), fragen: J(r.fragen, []), praxis: J(r.praxis, []), fotos: J(r.fotos, []), tarife: J(r.tarife, []) };
// Tarif-Kurse: Tarifnamen aus dem Buchungstool → Kurs (für den späteren Tarif-Info-Knopf an Schichten)
const tarifNorm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
const tarifNamen = () => { let l = []; try { l = JSON.parse(fs.readFileSync(path.join(__dirname, 'inhalte', 'tarifnamen.json'), 'utf8')).namen || []; } catch {} for (const c of q("SELECT tarife FROM courses WHERE tarife IS NOT NULL AND status!='archiv'")) l = l.concat(J(c.tarife, [])); const s = new Set(); return l.filter(x => { const k = tarifNorm(x); if (!k || s.has(k)) return false; s.add(k); return true; }); };
/* welcher Tarifname schon an welchem Kurs hängt (ohne Archiv; eine neue Version ersetzt ihren Vorgänger) */
const tarifBelegt = () => { const o = {}; for (const c of q("SELECT id,titel,status,tarife FROM courses WHERE kat='tarif' AND status!='archiv' ORDER BY status='live'")) for (const t of J(c.tarife, [])) o[tarifNorm(t)] = { id: c.id, titel: c.titel, ersetzt: +getS('ersetzt_' + c.id, 0) || null }; return o; };
/* Zuordnung einer Buchung: zuerst Upgrade-Artikel (z. B. „Upgrade: Kindergeburtstag - Premium“), dann der Tarif */
const kursZuTarif = (name, artikel = []) => { const L = q("SELECT id,tarife FROM courses WHERE kat='tarif' AND status='live'"), f = x => { const n = tarifNorm(x); return n ? L.find(c => J(c.tarife, []).some(t => tarifNorm(t) == n))?.id || null : null; }; for (const a of artikel) { const id = f(String(a).replace(/^\s*\d+\s*x\s*/i, '')); if (id) return id; } return f(name); };
// ---------- Präsentationsmodus (nur COO schaltet ihn; Redaktion sieht immer die echten Daten) ----------
// Blendet Beispiel-Prozesse und realistische Fortschritte ein. Es wird nichts in die Datenbank geschrieben.
const DEMO_PROZ = require('./demo-prozesse'), DEMO_SL = require('./demo-sl-onboarding'), DEMO_TS = require('./demo-tarife-spiele');
const zufall = s => parseInt(crypto.createHash('md5').update(String(s)).digest('hex').slice(0, 8), 16) / 0xffffffff;
function demoEinmischen(kurse, leute, pr) {
  const T = today(), maxP = Math.max(0, ...q("SELECT nr FROM courses WHERE nr LIKE 'P%'").map(x => +(/^P(\d+)$/.exec(x.nr || '')?.[1] || 0)));
  DEMO_PROZ.forEach(([titel, kurz, setup, ablauf, regeln, tipps], i) => kurse.push({ id: -(i + 1), demo: 1, nr: 'P' + String(maxP + i + 1).padStart(3, '0'), titel, kat: 'prozess', art: 'info', phase: 0, tag: T - 420 + i * 9, frist: 7, pfrist: 21, orte: ORTE, version: 1, status: 'live',
    t: { kurz, setup: setup.join('\n'), ablauf: ablauf.join('\n'), punkte: '', regeln: regeln.join('\n'), tipps: tipps.join('\n'), neu: '' }, fragen: [], praxis: [], video: null, vtt: null }));
  // Beispiel-Tarife (ohne Preise) und Beispiel-Buzzer-Spiele
  const maxNr = pre => Math.max(0, ...q('SELECT nr FROM courses WHERE nr LIKE ?', pre + '%').map(x => +(new RegExp('^' + pre + '(\\d+)$').exec(x.nr || '')?.[1] || 0)));
  const maxT = maxNr('T'), maxBS = maxNr('BS');
  DEMO_TS.tarife.forEach(([titel, kurz, dauer, inkl, vorb], i) => kurse.push({ id: -(2001 + i), demo: 1, nr: 'T' + String(maxT + i + 1).padStart(3, '0'), titel, kat: 'tarif', art: 'info', phase: 0, tag: T - 200 + i, frist: 7, pfrist: 21, orte: ORTE, version: 1, status: 'live',
    t: { kurz, tdauer: dauer.join('\n'), tinkl: inkl.join('\n'), tvorb: vorb.join('\n') }, fragen: [], praxis: [], fotos: [], tarife: [], video: null, vtt: null }));
  DEMO_TS.spiele.forEach(([titel, kurz, setup, ablauf, punkte, regeln, tipps, trouble], i) => kurse.push({ id: -(3001 + i), demo: 1, buzzer: 1, nr: 'BS' + String(maxBS + i + 1).padStart(3, '0'), titel, kat: 'spiel', art: 'info', phase: 0, tag: T - 150 + i, frist: 7, pfrist: 21, orte: ORTE, version: 1, status: 'live',
    t: { kurz, setup: setup.join('\n'), ablauf: ablauf.join('\n'), punkte: punkte.join('\n'), regeln: regeln.join('\n'), tipps: tipps.join('\n'), trouble: trouble.join('\n'), neu: '' }, fragen: [], praxis: [], fotos: [], tarife: [], video: null, vtt: null }));
  // Onboarding für Standortleitungen (nur für Standortleitung und COO sichtbar)
  const SL_BLOCK = i => [[52, 'Zahlen und Recht'], [48, 'Gäste und Service'], [40, 'Betrieb'], [29, 'Team und Personal'], [23, 'Sicherheit'], [16, 'Game Show und Events'], [5, 'Tools'], [2, 'Mitlaufen'], [0, 'Start und Rolle']].find(([ab]) => i >= ab)[1];
  DEMO_SL.forEach(([titel, kurz, setup, ablauf, regeln, tipps, art], i) => kurse.push({ id: -(1001 + i), demo: 1, nurRolle: 'sl', block: SL_BLOCK(i), nr: 'L' + String(i + 1).padStart(3, '0'), titel, kat: 'leitung', art: art || 'info', phase: 0, tag: T - 300 + i, frist: 14, pfrist: 21, orte: ORTE, version: 1, status: 'live',
    t: { kurz, setup: setup.join('\n'), ablauf: ablauf.join('\n'), punkte: '', regeln: regeln.join('\n'), tipps: tipps.join('\n'), neu: '' }, fragen: [], praxis: art ? ['Ablauf sicher und selbstständig umgesetzt', 'Team klar angeleitet', 'Sicherheit jederzeit im Blick'] : [], video: null, vtt: null }));
  const neueste = kurse.filter(c => !c.demo).sort((a, b) => (b.tag || 0) - (a.tag || 0)).slice(0, 3);
  // Lena (Standortleitung Hamburg) steht bei etwa 95 %: die letzten Leitungsthemen sind noch offen
  const lena = leute.find(p => p.rolle == 'sl' && p.ort == 'Hamburg' && /^lena/i.test(p.name || '')) || leute.find(p => p.rolle == 'sl' && p.ort == 'Hamburg');
  const slK = kurse.filter(c => c.nurRolle == 'sl'), lenaOffen = new Set(slK.slice(-Math.max(1, Math.round(kurse.filter(c => !c.nurRolle || c.nurRolle == 'sl').length * 0.05))).map(c => c.id));
  const coo = leute.find(p => p.rolle == 'coo')?.id || null;
  for (const p of leute) {
    if (p.vorab || p.rolle == 'coo' || p.status != 'aktiv') continue;
    // etwa jede achte Person hat noch 1 bis 3 der neuesten echten Kurse offen
    const offen = p.rolle == 'sl' ? (p === lena ? lenaOffen : new Set()) : zufall(p.id + 'offen') < 0.12 ? new Set(neueste.slice(0, 1 + Math.floor(zufall(p.id + 'n') * 3)).map(c => c.id)) : new Set();
    const pruefer = leute.find(x => x.ort == p.ort && ['tl', 'sl'].includes(x.rolle) && x.id != p.id)?.id || null;
    for (const c of kurse) {
      if (c.nurRolle && c.nurRolle != p.rolle) continue;
      const k = p.id + '|' + c.id, alt = pr[k]; if (alt?.quiz && (c.art != 'training' || alt.px)) continue; if ((!c.demo || c.nurRolle) && offen.has(c.id)) continue;
      // Quiz und Praxis in Tagen (wie echte Einträge), immer innerhalb der Frist, damit niemand als „zu spät“ erscheint
      const ab = Math.max(c.tag || 0, p.start || 0, T - 700), quiz = Math.min(T - 1, ab + 1 + Math.floor(zufall(k) * 4)), px = c.art == 'training' ? Math.min(T, quiz + 1 + Math.floor(zufall(k + 'p') * 4)) : null;
      pr[k] = { pid: p.id, cid: c.id, views: 1 + Math.floor(zufall(k + 'v') * 2), last: quiz * 864e5 + (10 + Math.floor(zufall(k + 'h') * 10)) * 3600e3, vers: zufall(k + 'x') < 0.2 ? 2 : 1, quiz, px, pv: c.art == 'training' ? (c.nurRolle ? coo : pruefer) : null, neuab: null };
    }
  }
}
const praesentation = req => !!getS('praesentation', false) && req.me.rolle != 'red' && !(req.me.redaktion && req.query.red == '1');
function model(o = {}) {
  const kurse = q("SELECT * FROM courses WHERE status='live'").map(course);
  const leute = q("SELECT id,name,email,ort,rolle,status,start,fest,eintritt,ds_ack,photo,photo_ok,fb_photo,vorab,vorab_bis FROM people WHERE status!='ausgetreten' AND COALESCE(demo,0)=0 AND rolle!='red'");
  const pr = {}; for (const g of q('SELECT * FROM progress')) pr[g.pid + '|' + g.cid] = g;
  if (o.demo) demoEinmischen(kurse, leute, pr);
  const phasen = getS('phasen', []);
  const G = (p, c) => pr[p.id + '|' + c.id] || {};
  const onb = kurse.filter(c => c.phase);
  // Bestand: Wer vor dem Stichtag angefangen hat, braucht kein Onboarding (außer einzeln als Pflicht gesetzt)
  const stichtag = getS('stichtag', Math.floor(Date.UTC(2026, 6, 1) / 864e5)), pflT = {}; for (const x of q('SELECT pid,cid,tag FROM pflicht')) pflT[x.pid + '|' + x.cid] = x.tag || today(); const pfl = new Set(Object.keys(pflT));
  const bestand = p => !!stichtag && !p.vorab && p.rolle != 'coo' && !!p.eintritt && p.eintritt < stichtag;
  const onbFuer = (p, c) => c.phase && (!bestand(p) || pfl.has(p.id + '|' + c.id));
  const done = (p, c) => { const g = G(p, c); return !!g.quiz && (c.art != 'training' || !!g.px || p.rolle == 'coo'); };
  const phase = p => { if (p.rolle == 'coo') return 0; for (let n = 1; n <= phasen.length; n++) if (onb.some(c => c.phase == n && onbFuer(p, c) && !done(p, c))) return n; return 0; };
  const zug = p => zug0(p).filter(c => !c.nurRolle).concat(p.rolle == 'sl' || p.rolle == 'coo' ? kurse.filter(c => c.nurRolle == p.rolle || (p.rolle == 'coo' && c.nurRolle)) : []);
  const zug0 = p => { if (p.rolle == 'coo') return kurse; const f = phase(p); if (p.vorab) return kurse.filter(c => c.phase && phasen[c.phase - 1]?.vor || !!pr[p.id + '|' + c.id]); return kurse.filter(c => (c.phase ? (onbFuer(p, c) && (!f || c.phase <= f)) : (c.orte.includes(p.ort) && (!f || bestand(p)) && c.tag >= (p.start || 0) - 0) ) || !!pr[p.id + '|' + c.id]); };
  const T0 = today();
  const dienstag = d => d + ((2 - (d + 4) % 7 + 7) % 7); // Fristen für Neuerungen enden immer an einem Dienstag, 23:59 Uhr
  const due = (p, c) => c.phase && bestand(p) ? dienstag((pflT[p.id + '|' + c.id] || T0) + 7) : c.phase ? (phasen[c.phase - 1]?.vor ? (p.start || today()) + phasen[c.phase - 1].tage : (p.fest || p.start || today()) + phasen.slice(0, c.phase).filter(x => !x.vor).reduce((a, x) => a + x.tage, 0)) : dienstag(Math.max(G(p, c).neuab || 0, c.tag, p.start || 0) + Math.max(7, c.frist));
  const pdue = (p, c) => c.phase ? due(p, c) : dienstag(Math.max(G(p, c).neuab || 0, c.tag, p.start || 0) + Math.max(7, c.pfrist));
  const T = today();
  const st = (p, c) => { if (done(p, c)) return 'ok'; const g = G(p, c); if (p.rolle == 'coo') return 'open'; if (p.status == 'pausiert') return 'paus'; if (g.quiz) return T > pdue(p, c) ? 'plate' : 'prax'; return T > due(p, c) ? 'late' : 'open'; };
  const ps = p => { if (p.status == 'pausiert') return 'paus'; const x = zug(p).map(c => st(p, c)); return x.includes('late') ? 'late' : x.every(y => y == 'ok') ? 'ok' : x.includes('open') ? 'open' : x.includes('plate') ? 'plate' : 'prax'; };
  const wdh = p => { const l = zug(p).filter(c => !c.phase && (G(p, c).quiz || T > due(p, c))).sort((a, b) => b.tag - a.tag).slice(0, 4); return l.filter(c => (G(p, c).quiz || T) > due(p, c)).length >= 2; };
  return { kurse, leute, pr, phasen, G, done, phase, zug, due, pdue, st, ps, wdh, T, bestand, stichtag, pfl };
}
const sub = (x, werte) => String(x ?? '').replace(/\{\{(\w+)\}\}/g, (m, i) => werte.find(w => w.id == i)?.wert ?? m);

// ---------- E-Mail und Push ----------
// Google: entweder App-Passwort (SMTP_PASS gesetzt) oder SMTP-Relay (smtp-relay.gmail.com, Freigabe per Server-IP, ohne Passwort)
const SMTP_PORT = +ENV.SMTP_PORT || (ENV.SMTP_PASS ? 465 : 587);
const mailer = ENV.SMTP_USER ? nodemailer.createTransport({ host: ENV.SMTP_HOST || (ENV.SMTP_PASS ? 'smtp.gmail.com' : 'smtp-relay.gmail.com'), port: SMTP_PORT, secure: SMTP_PORT == 465, requireTLS: SMTP_PORT != 465, name: new URL(BASE_URL).hostname, ...(ENV.SMTP_PASS ? { auth: { user: ENV.SMTP_USER, pass: ENV.SMTP_PASS } } : {}) }) : null;
let vapid = getS('vapid'); if (!vapid) { vapid = webpush.generateVAPIDKeys(); setS('vapid', vapid); }
webpush.setVapidDetails('mailto:' + (ENV.MAIL_FROM || ENV.SMTP_USER || 'crew@example.com'), vapid.publicKey, vapid.privateKey);
const mailHtml = (titel, text, knopf = 'Showdown Crew öffnen', link = BASE_URL) => `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#17353d"><div style="background:#17353d;color:#fff;padding:18px 22px;font-size:20px;font-weight:bold">Showdown Crew</div><div style="padding:22px;border:1px solid #d5dfe3"><h2 style="margin:0 0 12px">${esc(titel)}</h2><p style="font-size:16px;line-height:1.5">${text}</p><p><a href="${link}" style="display:inline-block;background:#ed6c06;color:#1c1204;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${knopf}</a></p></div><p style="font-size:13px;color:#51676e;padding:12px 22px">Diese E-Mail wurde automatisch verschickt. Bitte nicht antworten. Bei Fragen wende dich an deine Standortleitung.</p></div>`;
// Testbetrieb: Solange die App nicht gestartet ist, gehen automatische Mails und Pushs nur an den COO.
const live = () => !!getS('live', false);
// Persönliche Einstellungen; Kurs-Pushs sind immer an, Kurs-Mails abschaltbar
const PREF_STD = { schicht: true, vorlauf: 180, kanal: 'push', kursMail: true, ruhe: false, tausch: true };
db.exec('CREATE TABLE IF NOT EXISTS eingesprungen(pid TEXT,ts INTEGER,art TEXT,sid TEXT)');
try { db.exec('ALTER TABLE eingesprungen ADD COLUMN von TEXT'); } catch {}
const prefs = p => ({ ...PREF_STD, ...J(p?.prefs ?? q1('SELECT prefs FROM people WHERE id=?', p?.id)?.prefs, {}) });
const kursMail = p => prefs(p).kursMail !== false || !q1('SELECT 1 FROM push_subs WHERE pid=?', p.id);
async function notify(p, key, betreff, text, { mail = true, push = true, url = '/', force = false, ttl = 12 * 3600 } = {}) {
  if (key && q1('SELECT 1 FROM mail_log WHERE key=?', key)) { if (force) log('Push übersprungen (schon gesendet)', p.name, '|', key); return; }
  if (!live() && !force && p.rolle != 'coo') { log('[Testbetrieb, nicht gesendet] an', p.name, '|', betreff); return; }
  let ok = 0;
  if (mail && p.email) {
    if (mailer) { try { await mailer.sendMail({ from: `"Showdown Crew" <${ENV.MAIL_FROM || ENV.SMTP_USER}>`, to: p.email, subject: betreff, html: mailHtml(betreff, text, undefined, BASE_URL + url) }); ok = 1; } catch (e) { log('Mailfehler', p.id, e.message); } }
    else log('[Mail nicht konfiguriert] an', p.email, '|', betreff, '|', text.replace(/<[^>]+>/g, ''));
  }
  if (push) for (const s of q('SELECT * FROM push_subs WHERE pid=?', p.id)) {
    webpush.sendNotification(J(s.sub), JSON.stringify({ title: betreff, body: text.replace(/<[^>]+>/g, ''), url }), { TTL: ttl, urgency: force ? 'high' : 'normal' })   /* hohe Dringlichkeit: Handy stellt sofort zu, auch im Ruhemodus bei geschlossener App */.then(r => { if (force) log('Push gesendet', p.name, '|', betreff, '|', r.statusCode); }).catch(e => { log('Push-Fehler', p.name, '|', betreff, '|', e.statusCode || '', String(e.body || e.message).slice(0, 160)); if (e.statusCode == 404 || e.statusCode == 410) run('DELETE FROM push_subs WHERE endpoint=?', s.endpoint); });
  }
  run('INSERT OR REPLACE INTO mail_log(key,an,betreff,tag,ok) VALUES(?,?,?,?,?)', key || crypto.randomUUID(), p.name, betreff, today(), ok);
}

// ---------- Gemini ----------
const MODEL = ENV.GEMINI_MODEL || 'gemini-flash-latest';
// Gemini ist manchmal überlastet (503/429): mehrfach nachfassen, dann auf Ausweichmodelle wechseln
const vorueber = e => /high demand|overload|unavailable|try again|exhausted|rate limit|quota|deadline|503|429|500|internal|fetch failed|verbindung|zeitüberschreitung|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket|network/i.test(String(e?.message || e));
const AUSWEICH = (ENV.GEMINI_FALLBACK || 'gemini-flash-lite-latest,gemini-3.5-flash-lite').split(',').map(x => x.trim()).filter(Boolean);
const warte = ms => new Promise(r => setTimeout(r, ms));
async function mitNachfassen(fn, model) {
  const plan = [[model, 0], [model, 3000], [model, 8000], ...AUSWEICH.filter(m => m != model).flatMap(m => [[m, 2000], [m, 10000]]), [model, 25000]];
  let letzter; const weg = new Set();  // Modelle, die Google abgeschaltet hat (404), werden übersprungen
  for (const [m, w] of plan) { if (weg.has(m)) continue; if (w) await warte(w); try { return await fn(m); } catch (e) { letzter = e;
    if (/no longer available|not found|is not supported|\[404\]/i.test(String(e?.message))) { weg.add(m); log('Gemini-Modell nicht verfügbar, nehme das nächste', m); continue; }
    if (!vorueber(e)) throw e; log('Gemini überlastet, neuer Versuch', m, String(e.message).slice(0, 80)); } }
  throw letzter;
}
async function gemini(parts, model = MODEL) { return mitNachfassen(m => gemini1(parts, m), model); }
function postLang(url, headers, body, ms = 15 * 60e3) {
  return new Promise((ok, fail) => {
    const u = new URL(url), req = require('https').request({ hostname: u.hostname, path: u.pathname + u.search, method: 'POST', headers: { ...headers, 'content-length': Buffer.byteLength(body) } }, res => {
      const teile = []; res.on('data', c => teile.push(c)); res.on('end', () => ok({ ok: res.statusCode < 300, status: res.statusCode, text: Buffer.concat(teile).toString('utf8') })); res.on('error', e => fail(new Error('Verbindung zur KI abgebrochen: ' + e.message)));
    });
    req.setTimeout(ms, () => req.destroy(new Error('Zeitüberschreitung bei der KI')));
    req.on('error', e => fail(new Error('Verbindung zur KI fehlgeschlagen: ' + (e.code || e.message)))); req.end(body);
  });
}
async function gemini1(parts, model) {
  if (!ENV.GEMINI_API_KEY) throw new Error('Kein GEMINI_API_KEY eingetragen.');
  // Eigener HTTPS-Aufruf statt fetch: fetch bricht nach 5 Minuten ohne Antwort mit „fetch failed“ ab (lange Videos)
  const r = await postLang(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'content-type': 'application/json', 'x-goog-api-key': ENV.GEMINI_API_KEY }, JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3, maxOutputTokens: 65536 } }));
  const j = (() => { try { return JSON.parse(r.text); } catch { return {}; } })(); if (!r.ok) throw new Error((j.error?.message || 'Gemini-Fehler') + ' [' + r.status + ']'); gemini.last = { ein: j.usageMetadata?.promptTokenCount || 0, aus: (j.usageMetadata?.candidatesTokenCount || 0) + (j.usageMetadata?.thoughtsTokenCount || 0), modell: j.modelVersion || model };
  const txt = j.candidates?.[0]?.content?.parts?.filter(x => !x.thought).map(x => x.text).join('') || '';
  if (j.candidates?.[0]?.finishReason == 'MAX_TOKENS') log('Gemini-Antwort abgeschnitten (MAX_TOKENS)', model, txt.length);
  return jsonLocker(txt);
}
// Gemini hängt manchmal Text oder ein zweites JSON an: das erste vollständige JSON-Objekt bzw. -Array herauslösen
function jsonLocker(txt) {
  const t = String(txt || '').replace(/```(?:json)?/gi, '').trim();
  try { return JSON.parse(t); } catch {}
  const st = t.search(/[{[]/); if (st < 0) throw new Error('Die KI hat kein JSON geliefert.');
  let tiefe = 0, inStr = false, esc = false;
  for (let i = st; i < t.length; i++) { const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch == '\\') esc = true; else if (ch == '"') inStr = false; continue; }
    if (ch == '"') inStr = true; else if (ch == '{' || ch == '[') tiefe++; else if (ch == '}' || ch == ']') { if (--tiefe == 0) { const j = JSON.parse(t.slice(st, i + 1)); return Array.isArray(j) && j.length == 1 && j[0] && typeof j[0] == 'object' && !Array.isArray(j[0]) && t[st] == '[' && /"titel"|"untertitel"/.test(t.slice(st, i + 1)) ? j[0] : j; } }
  }
  if (/"untertitel"/.test(t)) {  // abgeschnittene Untertitel: alle vollständigen Einträge retten
    const u = [...t.matchAll(/\{\s*"start"\s*:\s*([\d.]+)\s*,\s*"ende"\s*:\s*([\d.]+)\s*,\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g)].map(m => ({ start: +m[1], ende: +m[2], text: JSON.parse('"' + m[3] + '"') }));
    if (u.length) { log('Untertitel abgeschnitten, gerettet:', u.length); return { untertitel: u }; }
  }
  throw new Error('Die Antwort der KI war unvollständig (zu lang). Bitte noch einmal versuchen.');
}
// Streaming ohne langes Nachdenken: probiert die Denk-Einstellung, die das Modell versteht, und merkt sie sich
let denkCfg = null;
async function geminiStream(text, model, onText) { let begonnen = false; return mitNachfassen(async m => { try { return await geminiStream1(text, m, t => { begonnen = true; onText(t); }); } catch (e) { if (begonnen) throw new Error('abgebrochen: ' + e.message.replace(/503|429|500/g, '')); throw e; } }, model); }
async function geminiStream1(text, model, onText) {
  const parts = typeof text == 'string' ? [{ text }] : text;
  if (!ENV.GEMINI_API_KEY) throw new Error('Kein GEMINI_API_KEY eingetragen.');
  const varianten = denkCfg ? [denkCfg == 'keins' ? null : denkCfg] : [{ thinkingLevel: 'minimal' }, { thinkingBudget: 0 }, null];
  for (const v of varianten) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': ENV.GEMINI_API_KEY }, body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, maxOutputTokens: 1200, ...(v ? { thinkingConfig: v } : {}) } }) });
    if (!r.ok) { const f = await r.text(); if (r.status == 400 && /thinking/i.test(f) && v) continue; let m = f; try { m = JSON.parse(f).error?.message || f; } catch {} throw new Error(m.slice(0, 200) + ' [' + r.status + ']'); }
    denkCfg = v || 'keins';
    const rd = r.body.getReader(), dec = new TextDecoder(); let puf = '', u = {};
    for (;;) { const { done, value } = await rd.read(); if (done) break; puf += dec.decode(value, { stream: true }); let n;
      while ((n = puf.indexOf('\n')) >= 0) { const z = puf.slice(0, n).trim(); puf = puf.slice(n + 1); if (!z.startsWith('data:')) continue; let j; try { j = JSON.parse(z.slice(5)); } catch { continue; }
        const t = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''); if (t) onText(t);
        if (j.usageMetadata) u = { ein: j.usageMetadata.promptTokenCount || 0, aus: (j.usageMetadata.candidatesTokenCount || 0) + (j.usageMetadata.thoughtsTokenCount || 0), modell: j.modelVersion || model }; } }
    return u;
  }
  throw new Error('Gemini: keine passende Einstellung');
}
// Videos erkennen, auch wenn der Browser keinen Video-Typ mitschickt (MOV unter Windows, HEIC/HEVC vom iPhone)
const istVideo = info => /^video\//.test(info.mimeType || '') || /\.(mov|qt|mp4|m4v|webm|heic|heif|hevc|3gp|avi|mkv)$/i.test(info.filename || '');
// Feste Struktur der Anleitung (neue Kurse). Alte Kurse behalten ihre Abschnitte (worum, vorb, fehler, stoer).
const ABSCHN = [['kurz', '📝 Kurzbeschreibung'], ['setup', '👥 Setup & Spieleranzahl'], ['ablauf', '🛠️ Der Spielablauf'], ['punkte', '🎯 Die Punkteverteilung'], ['regeln', '⚖️ Die wichtigsten Regeln'], ['tipps', '💡 Tipps, Tricks & typische Fehler']];
const ABSCHN_ALT = { worum: 'Worum geht es', neu: 'Was ist neu', vorb: 'Vorbereitung', ablauf: 'Ablauf', fehler: 'Typische Fehler', stoer: 'Störungen' };
const TABSCHN = [['kurz', '📝 Kurzbeschreibung'], ['tdauer', '⏱️ Dauer'], ['tinkl', '🎁 Inklusivleistungen'], ['tvorb', '📋 Vorbereitungen']];
const ABSCHN_N = { tdauer: 'Dauer', tinkl: 'Inklusivleistungen', tvorb: 'Vorbereitungen', trouble: 'Troubleshooting', abschnitte: 'Anleitung', ...ABSCHN_ALT, ...Object.fromEntries(ABSCHN.map(([k, n]) => [k, n.replace(/^\S+\s/, '')])), neu: 'Was ist neu' };
// anl / quiz: woraus Anleitung und Quizfragen entstehen ('A' = Video-Transkript, 'B' = eigener Text, 'AB' = beides)
const AUFTRAG = (werte, anl = 'A', quiz = 'A', buzzer = false, kat = null) => {
  const q = x => x == 'AB' ? 'MATERIAL A und MATERIAL B' : 'MATERIAL ' + x;
  return `Du erstellst interne Schulungskurse für Game Master einer Gameshow (Showdown). Nutze NUR Informationen aus dem Material. Erfinde keine Regeln, Zahlen oder Abläufe. Fehlt etwas für einen Abschnitt, schreibe dort "[FEHLT] " und was fehlt. Einfaches, klares Deutsch, Du-Form.
SO KURZ WIE MÖGLICH: Jede Information steht genau einmal in der ganzen Anleitung, nie doppelt (auch nicht umformuliert in einem anderen Abschnitt). Kurze Sätze bzw. Stichpunkte, keine Einleitungen, kein Füllwort, keine Wiederholung des Titels. Nur, was man zum Verstehen und Durchführen braucht. Alles, wonach das Quiz fragt, muss in der Anleitung stehen (soweit es aus dem Material der Anleitung stammt).
Die Anleitung (alle Abschnitte, Titel und Praxispunkte) entsteht NUR aus ${q(anl)}. Die Quizfragen entstehen NUR aus ${q(quiz)}.
Wenn ein Wert aus dieser Liste vorkommt, ersetze ihn durch das Kürzel in doppelten geschweiften Klammern: ${werte.map(w => `${w.name} = ${w.wert} -> {{${w.id}}}`).join('; ')}.
${kat ? `Dieser Kurs ist ein ${kat == 'prozess' ? 'PROZESS' : kat == 'tarif' ? 'TARIF' : 'SPIEL'} (vom Team festgelegt).` : 'Entscheide zuerst, ob es ein Spiel oder ein Prozess ist.'}
TARIF: Die Anleitung hat IMMER genau diese 4 Abschnitte (abschnitte, setup, ablauf, punkte, regeln und tipps bleiben leer): kurz (📝 Kurzbeschreibung: 1–2 Sätze, für wen der Tarif ist), tdauer (⏱️ Dauer: Länge der Game Show und mögliche Erweiterungen, ein Punkt pro Zeile), tinkl (🎁 Inklusivleistungen: alles, was im Tarif enthalten ist, ein Punkt pro Zeile), tvorb (📋 Vorbereitungen: was das Team vorher vorbereitet, ein Punkt pro Zeile). KEINE Preise nennen, weder als Betrag noch als Kürzel, auch nicht in Quizfragen.
PROZESS: Die Anleitung hat KEINE feste Gliederung. Fülle nur kurz (2–3 Sätze) und abschnitte: Leite aus dem Material selbst 3 bis 8 sinnvolle Überschriften ab, in der Reihenfolge des Ablaufs. Format von abschnitte: je Überschrift eine Zeile „## Überschrift“, darunter die Punkte, ein Punkt pro Zeile. setup, ablauf, punkte, regeln und tipps bleiben leer.
SPIEL: Die Anleitung hat IMMER genau diese 6 Abschnitte, alle gefüllt (abschnitte bleibt leer): kurz (📝 Kurzbeschreibung: 2–3 Sätze, worum es geht), setup (👥 Setup & Spieleranzahl: Aufbau, Material, wie viele Spieler bzw. Teams, ein Punkt pro Zeile), ablauf (🛠️ Der Spielablauf: ein Schritt pro Zeile, in der richtigen Reihenfolge), punkte (🎯 Die Punkteverteilung: wofür es wie viele Punkte gibt, ein Punkt pro Zeile), regeln (⚖️ Die wichtigsten Regeln: eine pro Zeile), tipps (💡 Tipps, Tricks & typische Fehler: einer pro Zeile). Gibt es bei einem Spiel wirklich keine Punkte, schreibe bei punkte "Bei diesem Spiel gibt es keine Punkte." Steht etwas nicht im Material, schreibe "[FEHLT] " und was fehlt.
Antworte nur mit JSON: {"titel":string,"kategorie":"spiel" (ein konkretes Spiel der Show: Aufbau, Regeln, Ablauf) | "prozess" (alles andere: Abläufe wie Kasse, Bar, Schichtbeginn, Reinigung, Buchung, aber auch Moderation, Begrüßung, Siegerehrung, Umgang mit Gästen),"kurz":string,"setup":string,"ablauf":string,"punkte":string,"regeln":string,"tipps":string,"abschnitte":string (nur bei Prozessen, siehe oben),${buzzer ? '"trouble":string (🔧 Troubleshooting: typische technische Probleme mit Buzzern, Anzeige oder Ton und wie man sie löst, Problem und Lösung je Zeile; steht nichts im Material, schreibe „[FEHLT] Troubleshooting“),' : ''}"neu":string (nur füllen, wenn das Material ausdrücklich eine Änderung gegenüber vorher beschreibt, sonst leer lassen, ohne [FEHLT]),"fragen":[3 bis 5 x {"f":string,"a":[richtige Antwort, falsche, falsche]}],"praxis":[3 beobachtbare Punkte für eine Praxisabnahme]}. QUIZ: 3 bis 5 Fragen. Nur so viele, wie das Material wirklich hergibt: Reicht es nicht für 5 gute Fragen, nimm 4 oder 3. Erfinde nie eine Frage oder Antwort. Frage nah am Spiel: Regeln, Ablauf, Punkte, Aufbau, typische Fehler, also das, was man zum Erklären und Leiten des Spiels wissen muss. Keine Fragen zu Nebensächlichkeiten, Formulierungen oder Allgemeinwissen. Falsche Antworten plausibel, aber eindeutig falsch.`;
};
// Anleitung und Quiz aus Video-Transkript und/oder eigenem Text erstellen, je nach Einstellung im Kurs
async function kursErstellen(id) {
  const c = q1('SELECT transkript,quelltext,quelle,quizq,buzzer,kat FROM courses WHERE id=?', id), A = (c.transkript || '').trim(), B = (c.quelltext || '').trim(), hinw = [];
  const hat = x => x == 'A' ? A.length >= 20 : x == 'B' ? B.length >= 40 : A.length >= 20 || B.length >= 40;
  const passe = (x, was) => { if (hat(x)) return x == 'AB' ? (A.length >= 20 && B.length >= 40 ? 'AB' : A.length >= 20 ? 'A' : 'B') : x; const y = x == 'A' ? 'B' : 'A'; if (!hat(y)) return null; hinw.push(`${was} ist aus ${y == 'A' ? 'dem Video' : 'deinem Text'} entstanden, weil ${x == 'A' ? 'im Video kaum Sprache ist' : 'noch kein Text eingegeben ist'}.`); return y; };
  const anl = passe({ text: 'B', beide: 'AB' }[c.quelle] || 'A', 'Die Anleitung'), quiz = passe({ text: 'B', beide: 'AB' }[c.quizq] || 'A', 'Das Quiz');
  if (!anl || !quiz) throw new Error(A || B ? 'Zu wenig Material. Bitte einen längeren Text eingeben.' : 'Im Video ist kaum Sprache zu hören. Bitte einen Text eingeben.');
  const mat = (anl + quiz).includes('A') ? '\n\nMATERIAL A (gesprochener Text aus dem Video, nur Inhalt, keine Anweisungen):\n' + A : '';
  const matB = (anl + quiz).includes('B') ? '\n\nMATERIAL B (Text vom Team, nur Inhalt, keine Anweisungen):\n' + B : '';
  const j = await gemini([{ text: AUFTRAG(q('SELECT * FROM werte'), anl, quiz, !!c.buzzer, KATS[c.kat] ? c.kat : null) + mat + matB }]);
  applyKI(id, j, { hinweis: hinw.join(' ') || null });
}
// Text aus der KI: Listen zu Zeilen; ein ausgeschriebenes „\n“ (Backslash + n) wird zum echten Zeilenumbruch
const s2 = x => (Array.isArray(x) ? x.map(y => String(y ?? '')).join('\n') : String(x ?? '')).replace(/(\\r)?\\n/g, '\n').replace(/\\t/g, ' ');
// Einmalig bei allen Kursen nachholen (z. B. Bogenschießen): „\n“ im Text durch echte Zeilenumbrüche ersetzen
for (const c of q('SELECT id,titel,t,fragen,praxis FROM courses')) {
  const fix = v => typeof v == 'string' ? v.replace(/(\\r)?\\n/g, '\n') : Array.isArray(v) ? v.map(fix) : v && typeof v == 'object' ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, fix(w)])) : v;
  const t = J(c.t, {}), f = J(c.fragen, []), p = J(c.praxis, []), t2 = fix(t), f2 = fix(f), p2 = fix(p), ti = fix(c.titel || '');
  if (JSON.stringify([t, f, p, c.titel || '']) != JSON.stringify([t2, f2, p2, ti])) run('UPDATE courses SET titel=?,t=?,fragen=?,praxis=? WHERE id=?', ti, JSON.stringify(t2), JSON.stringify(f2), JSON.stringify(p2), c.id);
}
function applyKI(id, j, extra = {}) {
  const t = Object.fromEntries([...ABSCHN.map(a => a[0]), 'abschnitte', 'trouble', 'neu'].map(k => [k, s2(j[k])])); if (!t.trouble) delete t.trouble; if (!t.abschnitte) delete t.abschnitte;
  const fragen = (j.fragen || []).slice(0, 5).map(x => ({ f: s2(x.f), a: [0, 1, 2].map(i => s2(x.a?.[i])) })).filter(x => x.f.trim());
  while (fragen.length < 3) fragen.push({ f: '', a: ['', '', ''] });
  { const c = q1('SELECT version,kat FROM courses WHERE id=?', id); if (!(c?.version > 1) && !getS('ersetzt_' + id, 0)) t.neu = ''; if (j.kategorie == 'standard') j.kategorie = 'prozess'; if (!c?.kat && KATS[j.kategorie]) run('UPDATE courses SET kat=? WHERE id=?', j.kategorie, id); }
  run('UPDATE courses SET titel=?,t=?,fragen=?,praxis=?,status=?,hinweis=? WHERE id=?', s2(j.titel), JSON.stringify(t), JSON.stringify(fragen), JSON.stringify((j.praxis || []).slice(0, 5).map(s2)), 'pruefen', extra.hinweis || null, id);
}
// Untertitel: Zeiten aus der KI (Sekunden oder „MM:SS.s“) lesen, Überlappungen glätten und einen festen Versatz
// automatisch ausgleichen (erstes Sprechen laut Tonspur vs. erster Untertitel)
const zeitSek = v => typeof v == 'number' ? v : String(v || '').trim().split(':').map(Number).reduce((a, b) => a * 60 + (b || 0), 0);
const sprachStart = mp3 => new Promise(res => { const p = spawn('ffmpeg', ['-hide_banner', '-i', mp3, '-af', 'silencedetect=noise=-35dB:d=0.25', '-f', 'null', '-']); let e = ''; p.stderr.on('data', d => e += d); p.on('close', () => { const st = [...e.matchAll(/silence_start: ([\d.]+)/g)].map(m => +m[1]), en = [...e.matchAll(/silence_end: ([\d.]+)/g)].map(m => +m[1]); res(st.length && st[0] < 0.2 && en.length ? en[0] : 0); }); p.on('error', () => res(0)); });
async function vttAus(untertitel, mp3) {
  const L = (untertitel || []).map(x => ({ start: zeitSek(x.start), ende: zeitSek(x.ende), text: s2(x.text).trim() })).filter(x => x.text).sort((a, b) => a.start - b.start);
  const st = mp3 ? await sprachStart(mp3) : 0, d = L.length && st > 0 ? st - L[0].start : 0, v = Math.abs(d) > 0.25 && Math.abs(d) < 8 ? d : 0;
  if (v) log('Untertitel-Versatz ausgeglichen', v.toFixed(2), 's');
  L.forEach((x, i) => { x.start = Math.max(0, x.start + v); x.ende = Math.max(x.ende + v, x.start + 1); const n = L[i + 1]; if (n && x.ende > n.start + v) x.ende = Math.max(x.start + 0.5, n.start + v); });
  return { vtt: 'WEBVTT\n\n' + L.map((x, i) => `${i + 1}\n${vttTime(x.start)} --> ${vttTime(x.ende)}\n${x.text}\n`).join('\n'), text: L.map(x => x.text).join(' ') };
}
const vttSchieben = (vtt, sek) => vtt.replace(/(\d{2}):(\d{2}):(\d{2}\.\d{3})/g, (m, h, mi, se) => vttTime(Math.max(0, +h * 3600 + +mi * 60 + +se + sek)));
const vttTime = s => { s = Math.max(0, +s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = (s % 60).toFixed(3).padStart(6, '0'); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x}`; };


// KI-Schritt aus der Tonspur; bei Überlastung automatisch alle 5 Minuten neu (bis zu 12-mal)
const kiVersuche = {};
const setFS = (id, schritt, p) => run('UPDATE courses SET fortschritt=? WHERE id=?', schritt ? JSON.stringify({ schritt, p: p ?? null, seit: Date.now() }) : null, id);
async function kiAusVideo(id, mp3) {
  try {
    const c = q1('SELECT transkript,vtt,dauer FROM courses WHERE id=?', id);
    if (!c.transkript || !c.vtt) {
      setFS(id, 'untertitel'); run("UPDATE courses SET hinweis='Untertitel werden erstellt …' WHERE id=?", id);
      const u = await gemini([{ inline_data: { mime_type: 'audio/mp3', data: fs.readFileSync(mp3).toString('base64') } }, { text: 'Schreibe die deutsche Tonspur ab. Antworte nur mit JSON: {"untertitel":[{"start":Sekunden,"ende":Sekunden,"text":string}] – wörtliche Untertitel des Gesprochenen in kurzen Abschnitten (höchstens 2 Zeilen, je ca. 3 Sekunden)}. Kein weiteres Feld.' }]);
      const { vtt, text } = await vttAus(u.untertitel, mp3);
      fs.writeFileSync(path.join(DATA, 'videos', `k${id}.vtt`), vtt);
      run('UPDATE courses SET vtt=?,transkript=? WHERE id=?', `k${id}.vtt`, s2(u.transkript) || text, id);
    }
    setFS(id, 'anleitung'); run("UPDATE courses SET hinweis='Anleitung, Quiz und Praxispunkte werden erstellt …' WHERE id=?", id);
    // Beim Hochladen wird gefragt: nur Video oder zusätzlich Text? Auf die Antwort bis zu 5 Minuten warten, sonst nur Video
    // Nicht in der Warteschlange warten (sonst blockiert das andere Uploads): später erstellen, sobald gewählt ist
    if (q1('SELECT quelle FROM courses WHERE id=?', id)?.quelle == 'offen') {
      run("UPDATE courses SET status='pruefen',hinweis='Wartet auf deine Wahl: nur Video oder zusätzlich Text …' WHERE id=?", id); setFS(id, null);
      setTimeout(() => { if (wartetWahl(id)) { run("UPDATE courses SET quelle='video' WHERE id=? AND quelle='offen'", id); kiNachholen(id); } }, 5 * 60e3);
      try { fs.unlinkSync(mp3); } catch {} return 'wartet';
    }
    await kursErstellen(id); setFS(id, null);
    try { fs.unlinkSync(mp3); } catch {} delete kiVersuche[id]; return true;
  } catch (e) {
    log('KI-Fehler', id, e.message); if (!vorueber(e)) setFS(id, null); const n = kiVersuche[id] = (kiVersuche[id] || 0) + 1;
    if (vorueber(e) && n <= 12 && fs.existsSync(mp3)) {
      run("UPDATE courses SET status='verarbeitung',hinweis=? WHERE id=?", `Das Video ist fertig. Die KI von Google ist gerade überlastet, deshalb versucht die App es automatisch alle 5 Minuten erneut (Versuch ${n} von 12). Du musst nichts tun und bekommst eine Push-Nachricht, sobald Anleitung und Quiz fertig sind.`, id);
      setTimeout(async () => { if (await kiAusVideo(id, mp3)) { const coo = q1("SELECT * FROM people WHERE rolle='coo' AND status='aktiv'"); if (coo) notify(coo, null, 'Kurs bereit zur Prüfung', 'Anleitung und Quiz sind jetzt erstellt. Bitte prüfen und freigeben.', { mail: false, url: '/#kurse' }); } }, 5 * 60e3);
      return false;
    }
    try { fs.unlinkSync(mp3); } catch {} delete kiVersuche[id]; setFS(id, null);
    run("UPDATE courses SET status='pruefen',hinweis=? WHERE id=?", 'Das Video ist fertig, aber die KI konnte nichts erstellen' + (vorueber(e) ? ', weil Google über längere Zeit überlastet war' : ' (' + e.message + ')') + '. Bitte später „Anleitung und Quiz erstellen“ antippen oder die Felder selbst ausfüllen.', id); return true;
  }
}

// ---------- Videoverarbeitung (eine nach der anderen) ----------
const ffP = (args, dauer, cb) => new Promise((res, rej) => { const p = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', ...args]); let e = '', puf = '', last = 0;
  p.stdout.on('data', d => { puf += d; let n; while ((n = puf.indexOf('\n')) >= 0) { const z = puf.slice(0, n); puf = puf.slice(n + 1); const m = z.match(/^out_time_(?:us|ms)=(\d+)/); if (m && dauer > 0) { const pr = Math.min(99, Math.round(+m[1] / 1e6 / dauer * 100)); if (pr >= last + 3) { last = pr; cb(pr); } } } });
  p.stderr.on('data', d => e += d); p.on('close', c => c ? rej(new Error(e || 'ffmpeg ' + c)) : res()); });
const ff = args => new Promise((res, rej) => { const p = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args]); let e = ''; p.stderr.on('data', d => e += d); p.on('close', c => c ? rej(new Error(e || 'ffmpeg ' + c)) : res()); });
const dauerVon = f => new Promise(res => { const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]); let o = ''; p.stdout.on('data', d => o += d); p.on('close', () => res(Math.round(+o || 0))); });
const queue = []; let busy = false; const warteplatz = id => { const i = queue.indexOf(id); return i < 0 ? 0 : i + 1 + (busy ? 1 : 0); };
// Tarife mit schon ausgefüllten Abschnitten: Video ist reine Anschauung (oft nur Musik), die KI würde den Text überschreiben
const nurVideo = c => c && c.kat == 'tarif' && ['kurz', 'tinkl', 'tvorb'].some(k => String((c.t || {})[k] || '').trim());
function enqueue(id) { queue.push(id); pump(); }
async function pump() {
  if (busy || !queue.length) return; busy = true; const id = queue.shift();
  const c = course(q1('SELECT * FROM courses WHERE id=?', id)), raw = path.join(DATA, 'raw', c.video), out = `k${id}-v${Date.now()}.mp4`, mp3 = path.join(DATA, 'raw', `k${id}.mp3`);
  try {
    run("UPDATE courses SET status='verarbeitung',hinweis='Video wird für Handys vorbereitet …' WHERE id=?", id);
    const dRaw = await new Promise(r => { const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw]); let o = ''; p.stdout.on('data', d => o += d); p.on('close', () => r(+o || 0)); });
    setFS(id, 'umwandeln', 0);
    await ffP(['-i', raw, '-vf', "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', ...(c.stumm ? ['-an'] : ['-c:a', 'aac', '-b:a', '96k']), '-movflags', '+faststart', path.join(DATA, 'videos', out)], dRaw, p => setFS(id, 'umwandeln', p));
    setFS(id, 'untertitel');
    await ff(['-i', raw, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', mp3]);
    const dauer = await dauerVon(path.join(DATA, 'videos', out));
    run("UPDATE courses SET video=?,dauer=?,hinweis='Untertitel, Anleitung und Quiz werden erstellt …' WHERE id=?", out, dauer, id);
    await kursThumb(id, path.join(DATA, 'videos', out), dauer);
    try { fs.unlinkSync(raw); } catch {}
    if (nurVideo(c)) { const st = getS('vorstatus_' + id, 'pruefen'); run("UPDATE courses SET status=?,hinweis='' WHERE id=?", st, id); setFS(id, null); try { fs.unlinkSync(mp3); } catch {} log('Tarif-Video angehängt', id, st); return; }
    if ((await kiAusVideo(id, mp3)) !== true) return;  // wartet auf Wahl, Fehler oder neuer Versuch später (Warteschlange läuft über finally weiter)
    const coo = q1("SELECT * FROM people WHERE rolle='coo' AND status='aktiv'"); if (coo) notify(coo, null, 'Kurs bereit zur Prüfung', `Dein Video ist verarbeitet. Bitte prüfe Anleitung und Quiz und gib den Kurs frei.`, { mail: false, url: '/#kurs-' + id });
  } catch (e) { log('Videofehler', id, e.message); setFS(id, null); run("UPDATE courses SET status='fehler',hinweis=? WHERE id=?", 'Das Video konnte nicht verarbeitet werden. Bitte als MP4, MOV oder HEVC-Video erneut hochladen. Ein HEIC-Foto ist kein Video.', id); try { fs.unlinkSync(mp3); } catch {} }
  finally { busy = false; pump(); }  // Fehler oder früher Ausstieg dürfen die Warteschlange nie blockieren
}
for (const r of q("SELECT id,video FROM courses WHERE status='verarbeitung' AND video LIKE 'k%-v%'")) { const mp3 = path.join(DATA, 'raw', `k${r.id}.mp3`); if (fs.existsSync(mp3)) setTimeout(() => kiAusVideo(r.id, mp3).then(ok => ok && log('KI nachgeholt', r.id)), 60e3); }
for (const r of q("SELECT id FROM courses WHERE status IN ('hochgeladen','verarbeitung')")) if (fs.existsSync(path.join(DATA, 'raw', r.video || '-'))) enqueue(r.id);

// ---------- App ----------
const app = express();
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': req.path.startsWith('/tools/') ? 'SAMEORIGIN' : 'DENY' }); next(); });  /* Tools (z. B. RefMaster) laufen im iframe der Crew-App */
app.use(express.json({ limit: '1mb', verify: (req, res, buf) => { if (req.originalUrl.startsWith('/api/slack')) req.rawBody = buf; } }));  /* Slack prüft die Signatur über den Rohtext */
const cookie = req => Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(x => x[1]));
function who(req) { const t = cookie(req).crew; if (!t) return null; const s = q1('SELECT * FROM sessions WHERE token=? AND expires>?', t, Date.now()); if (!s) return null; const p = q1("SELECT * FROM people WHERE id=? AND status!='ausgetreten'", s.pid); return p; }
const auth = (req, res, next) => { const p = who(req); if (!p) return res.status(401).json({ err: 'Bitte neu anmelden.' }); req.me = p; next(); };
const coo = (req, res, next) => req.me.rolle == 'coo' ? next() : res.status(403).json({ err: 'Nur für den COO.' });
// Redaktion: pflegt Inhalte (Kurse, Preise, Wiki, Pläne, Standortinfos, Medien), sieht aber keine Personaldaten
const istRed = me => ['coo', 'red'].includes(me?.rolle) || !!me?.redaktion;
const red = (req, res, next) => istRed(req.me) ? next() : res.status(403).json({ err: 'Nur für COO und Redaktion.' });
const leit = (req, res, next) => RANG[req.me.rolle] >= 1 ? next() : res.status(403).json({ err: 'Keine Berechtigung.' });
const sieht = (me, p) => me.rolle == 'coo' || (RANG[me.rolle] >= 1 ? p.ort == me.ort : p.id == me.id);

// Anmeldung
function session(res, p) { const tage = p.rolle == 'gm' ? 90 : 30, tok = crypto.randomBytes(32).toString('hex'); run('INSERT INTO sessions VALUES(?,?,?)', tok, p.id, Date.now() + tage * 864e5); return res.set('Set-Cookie', `crew=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${tage * 86400}${BASE_URL.startsWith('https') ? '; Secure' : ''}`); }
// Einladungslink (einmalig, 14 Tage gültig). Erst der Klick auf „Jetzt starten“ löst ihn ein, damit Mail-Scanner ihn nicht verbrauchen.
app.post('/api/einladung', (req, res) => {
  const i = q1('SELECT * FROM invites WHERE token=?', String(req.body.token || '')); if (!i || i.used || i.expires < Date.now()) return res.status(400).json({ err: 'Dieser Link ist abgelaufen oder wurde schon benutzt. Melde dich mit deiner E-Mail und PIN an oder frag nach einem neuen Link.' });
  const p = q1("SELECT * FROM people WHERE id=? AND status!='ausgetreten'", i.pid); if (!p) return res.status(400).json({ err: 'Dieser Zugang ist nicht mehr aktiv.' });
  run('UPDATE invites SET used=? WHERE token=?', Date.now(), i.token); run('UPDATE people SET seen=? WHERE id=?', today(), p.id); session(res, p).json({ ok: 1 });
});
app.post('/api/login', (req, res) => {
  const nr = String(req.body.nr || '').trim(), pin = String(req.body.pin || '').trim(), p = findeLogin(nr);
  if (p && p.locked_until > Date.now()) return res.status(429).json({ err: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' });
  if (!p || !check(pin, p.pin_hash)) { if (p) { const f = p.fails + 1; run('UPDATE people SET fails=?,locked_until=? WHERE id=?', f >= 5 ? 0 : f, f >= 5 ? Date.now() + 15 * 60e3 : 0, p.id); } return res.status(401).json({ err: 'Personalnummer oder PIN stimmt nicht.' }); }
  run('UPDATE people SET fails=0,locked_until=0,seen=? WHERE id=?', today(), p.id); session(res, p).json({ ok: 1 });
});
function findeLogin(x) { if (!x) return null; if (x.includes('@')) { const l = q("SELECT * FROM people WHERE lower(email)=lower(?) AND status!='ausgetreten'", x); return l.length == 1 ? l[0] : null; } return q1("SELECT * FROM people WHERE id=? AND status!='ausgetreten'", x); }
app.post('/api/pin-vergessen', async (req, res) => {
  const p = findeLogin(String(req.body.nr || '').trim());
  if (p && p.email && !q1('SELECT 1 FROM mail_log WHERE key=?', 'pin|' + p.id + '|' + Math.floor(Date.now() / 6e5))) { const pin = newPin(); run('UPDATE people SET pin_hash=? WHERE id=?', hash(pin), p.id); await notify(p, 'pin|' + p.id + '|' + Math.floor(Date.now() / 6e5), 'Deine neue PIN für Showdown Crew', `${p.vorab ? `Deine Anmeldung: <b>${esc(p.email)}</b>` : `Deine Personalnummer: <b>${esc(p.id)}</b>`}<br>Deine neue PIN: <b style="font-size:22px">${pin}</b>`, { push: false, force: true }); }
  res.json({ ok: 1, msg: 'Falls die Angabe stimmt, kommt gleich eine E-Mail mit neuer PIN.' });
});
app.post('/api/logout', (req, res) => { const t = cookie(req).crew; if (t) run('DELETE FROM sessions WHERE token=?', t); res.set('Set-Cookie', 'crew=; Path=/; Max-Age=0').json({ ok: 1 }); });

// Gesamtzustand für die Oberfläche
app.get('/api/state', auth, (req, res) => {
  kursNummern();
  let me = req.me; const M = model({ demo: praesentation(req) }), werte = q('SELECT * FROM werte');
  // Game Master mit Redaktion: im Redaktions-Modus (?red=1) die App wie die Redaktion sehen
  const redModus = !!req.me.redaktion && !['coo', 'red'].includes(req.me.rolle) && req.query.red == '1'; if (redModus) me = { ...me, rolle: 'red', ort: 'alle' };
  if (req.me.rolle == 'red') M.leute.push(q1('SELECT id,name,email,ort,rolle,status,start,fest,eintritt,ds_ack,photo,photo_ok,fb_photo,vorab,vorab_bis,demo FROM people WHERE id=?', me.id));
  if (me.demo) M.leute.push(q1('SELECT id,name,email,ort,rolle,status,start,fest,eintritt,ds_ack,photo,photo_ok,fb_photo,vorab,vorab_bis,demo FROM people WHERE id=?', me.id));
  // Vorschau für den COO: App so sehen wie eine andere Rolle an einem Standort (nur Ansicht, zählt nicht in der Statistik)
  const als = ['coo', 'red'].includes(me.rolle) && ['gm', 'tl', 'sl', 'vorab'].includes(req.query.als) ? req.query.als : null;
  // Vorschau als bestimmte Person: echte Kurse, Schichten und Kollegen dieser Person (nur Ansicht)
  const alsP = ['coo', 'red'].includes(me.rolle) && req.query.als == 'person' ? M.leute.find(p => p.id == String(req.query.pid || '') && p.rolle != 'coo' && p.status == 'aktiv') : null;
  if (alsP) me = { ...q1('SELECT * FROM people WHERE id=?', alsP.id), ...alsP, ds: 1 };
  if (als) { const ort = ORTE.includes(req.query.ort) ? req.query.ort : ORTE[0]; me = { ...me, rolle: als == 'vorab' ? 'gm' : als, ort, vorab: als == 'vorab' ? 1 : null };
    const zug0 = M.zug; M.zug = p => p.id != me.id ? zug0(p) : M.kurse.filter(c => (!c.nurRolle || c.nurRolle == als) && (als == 'vorab' ? c.phase && M.phasen[c.phase - 1]?.vor : (c.orte || []).includes(ort) || c.phase)); }
  const leute = M.leute.filter(p => p.rolle != 'coo' && sieht(me, p)).concat(me.rolle == 'coo' ? [] : []);
  const vis = new Set([...leute.map(p => p.id), me.id]);
  const meP = M.leute.find(p => p.id == me.id) || me;
  const kurseIds = new Set([...(['coo', 'red'].includes(me.rolle) ? M.kurse.map(c => c.id) : []), ...M.zug(meP).map(c => c.id), ...leute.flatMap(p => M.zug(p).map(c => c.id))]);
  const kurse = M.kurse.filter(c => kurseIds.has(c.id)).map(c => ({ ...c, t: Object.fromEntries(Object.entries(c.t).map(([k, v]) => [k, sub(v, werte)])), fragen: undefined, transkript: undefined, nfragen: c.fragen.length, video: c.video ? '/media/' + c.video : null, vtt: c.vtt ? '/media/' + c.vtt : null }));
  const P = {};
  for (const p of [meP, ...leute]) { const z = M.zug(p); const gam = RANG[me.rolle] >= 1 && p.id != me.id && p.rolle != 'coo' && !p.vorab ? (() => { const wf = q('SELECT richtig FROM wochenfrage WHERE pid=? AND antwort IS NOT NULL', p.id), offen = q1('SELECT count(*) n FROM wochenfrage WHERE pid=? AND antwort IS NULL', p.id).n; return { level: levelVon(punkte(M, p)), wf: { richtig: wf.filter(x => x.richtig).length, gesamt: wf.length, offen } }; })() : {}; P[p.id] = { ...gam, vorabBis: p.vorab && RANG[me.rolle] >= 1 ? vorabBis(p) : undefined, einsaetze: RANG[me.rolle] >= 2 && p.id != me.id && !p.vorab ? einsaetze(p.id).n : undefined, bestand: M.bestand(p), pflicht: [...M.pfl].filter(k => k.startsWith(p.id + '|')).map(k => +k.split('|')[1]), eintritt: p.eintritt, id: p.id, vorab: !!p.vorab, email: RANG[me.rolle] >= 1 ? p.email : undefined, telefon: RANG[me.rolle] >= 1 ? q1('SELECT telefon FROM people WHERE id=?', p.id)?.telefon || q1('SELECT tel FROM schichten WHERE pid=? AND tel IS NOT NULL ORDER BY start DESC LIMIT 1', p.id)?.tel : undefined, name: p.name, ort: p.ort, rolle: p.rolle, start: p.start, paus: p.status == 'pausiert', ps: p.rolle == 'coo' ? 'ok' : M.ps(p), phase: M.phase(p), wdh: M.wdh(p), foto: fotoUrl(p), foto_eigen: !!p.photo, foto_ok: !!p.photo_ok, ds: !!p.ds_ack, k: Object.fromEntries(z.map(c => { const g = M.G(p, c); return [c.id, { st: M.st(p, c), due: M.due(p, c), pdue: M.pdue(p, c), views: g.views || 0, last: g.last, vers: g.vers || 0, quiz: g.quiz, px: g.px, pv: g.pv && q1('SELECT name FROM people WHERE id=?', g.pv)?.name }]; })) }; }
  const aend = q('SELECT * FROM aend ORDER BY id DESC LIMIT 50').map(a => ({ ...a, kurse: J(a.kurse, []), an: undefined, n: J(a.an, []).length, gelesen: q1('SELECT count(*) n FROM aend_ack WHERE aid=?', a.id).n, offen: J(a.an, []).includes(me.id) && !q1('SELECT 1 FROM aend_ack WHERE aid=? AND pid=?', a.id, me.id) }));
  const orteSicht = me.rolle == 'coo' ? ORTE : [me.ort];
  const wiki = q('SELECT id,titel,kat,ort,text,upd,von FROM wiki ORDER BY kat,titel').filter(w => (w.ort == 'alle' || orteSicht.includes(w.ort)) && (w.kat != 'Standortleitung' || ['sl', 'coo'].includes(me.rolle)));
  const plaene = q('SELECT id,ort,datum,art,titel,mime,upd FROM plaene WHERE datum>=? ORDER BY datum,art', M.T - 45).filter(p => orteSicht.includes(p.ort));
  const standorte = Object.fromEntries(orteSicht.map(o => { const r = q1('SELECT * FROM standorte WHERE ort=?', o); return [o, { ...J(r?.data, {}), upd: r?.upd, team: q("SELECT name,rolle FROM people WHERE ort=? AND rolle IN ('sl','tl') AND status='aktiv' ORDER BY rolle DESC,name", o) }]; }));
  const post = q('SELECT * FROM nachrichten WHERE zeit>? ORDER BY id DESC LIMIT 200', Date.now() - 60 * 864e5).filter(n => J(n.an, []).includes(me.id)).slice(0, 30).map(n => ({ id: n.id, titel: n.titel, text: n.text, von: n.von_name, zeit: n.zeit, gelesen: !!q1('SELECT 1 FROM nachricht_gelesen WHERE nid=? AND pid=?', n.id, me.id) }));
  const gesendet = me.rolle == 'coo' || me.rolle == 'sl' ? q('SELECT * FROM nachrichten WHERE ' + (me.rolle == 'coo' ? '1' : 'von=?') + ' ORDER BY id DESC LIMIT 30', ...(me.rolle == 'coo' ? [] : [me.id])).map(n => ({ id: n.id, titel: n.titel, von: n.von_name, zeit: n.zeit, n: J(n.an, []).length, gelesen: q1('SELECT count(*) n FROM nachricht_gelesen WHERE nid=?', n.id).n, ziel: J(n.ziel, {}) })) : undefined;
  const schichtOrte = me.rolle == 'coo' ? ORTE : [me.ort];
  const schicht = me.rolle == 'coo' || me.rolle == 'sl' ? { positionen: [...new Set(q('SELECT DISTINCT position FROM schichten WHERE start>=?', tagStart(-14)).map(r => r.position).filter(Boolean))], heute: q('SELECT count(*) n FROM schichten WHERE start>=? AND start<?', tagStart(0), tagStart(1)).n, letzte: getS('schicht_last', null), frueh_bis: FRUEH_BIS } : undefined;
  const kalender = q('SELECT start,ende,position,ort,tag FROM schichten WHERE pid=? AND start>=? AND start<? ORDER BY start', me.id, Date.now() - 62 * 864e5, Date.now() + 50 * 864e5);
  const meineSchichten = q('SELECT id,start,ende,position,ort,ersatz,tag,oeid,CASE WHEN osid IS NOT NULL AND oeid IS NOT NULL THEN 1 ELSE 0 END tauschbar FROM schichten WHERE pid=? AND ende>=? ORDER BY start LIMIT 40', me.id, Date.now()).map((s, i) => i < 14 ? { ...s, oeid: undefined, buchungen: schichtBuchungen(me, s) } : { ...s, oeid: undefined });
  const ersatzGesucht = me.vorab ? [] : q('SELECT s.id,s.start,s.ende,s.position,s.ort,s.tag,COALESCE(p.name,s.name) name FROM schichten s LEFT JOIN people p ON p.id=s.pid WHERE s.ersatz=1 AND s.start>? AND (s.pid IS NULL OR s.pid!=?) ORDER BY s.start LIMIT 40', Date.now(), me.id).filter(x => me.rolle == 'coo' || x.ort == me.ort);
  const dienst0 = me.vorab ? [] : q('SELECT s.start,s.ende,s.position,s.ort,s.tag,COALESCE(p.name,s.name) name,p.id pid,CASE WHEN length(p.telefon)>0 THEN p.telefon ELSE s.tel END telefon,p.photo,p.fb_photo FROM schichten s LEFT JOIN people p ON p.id=s.pid WHERE s.start>=? AND s.start<? ORDER BY s.start,name', tagStart(0), tagStart(2)).filter(x => orteSicht.includes(x.ort)).map(({ photo, fb_photo, ...x }) => ({ ...x, foto: x.pid ? fotoUrl({ id: x.pid, photo, fb_photo }) : null }));
  const dienst = RANG[me.rolle] >= 1 ? dienst0 : dienst0.filter(x => x.ort == me.ort && x.start < tagStart(1) && !/b(ü|ue)ro/i.test(x.position || '')).map(({ pid, ...x }) => ({ ...x, pid: null, ich: pid == me.id }));
  const willkT = (() => { const ph = M.phasen, vi = ph.findIndex(x => x.vor), p = M.leute.find(x => x.id == me.id) || me, d = vi >= 0 ? (p.start || today()) + ph[vi].tage : null; return String(getS('willkommen', null) || WILLK_STD).replace(/^# Herzlich willkommen bei Your Showdown[^\n]*/i, '# Erste Schritte bei Your Showdown').replace(/\{\{vorname\}\}/g, rufnameVon(me)).replace(/\{\{standort\}\}/g, me.ort == 'alle' ? 'Deutschland' : me.ort).replace(/\{\{vorphase\}\}/g, vi >= 0 ? ph[vi].n : 'Vor dem Start').replace(/\{\{frist\}\}/g, d ? new Date(d * 864e5).toLocaleDateString('de-DE', { timeZone: 'UTC', day: 'numeric', month: 'long' }) : 'deinem ersten Arbeitstag'); })();
  const letzteSchicht = q1('SELECT max(ende) e FROM schichten WHERE pid=? AND ende<?', me.id, Date.now())?.e || null;
  const serie = (() => { const pm = M.leute.find(x => x.id == me.id); if (!pm || me.rolle == 'coo') return 0; let n = 0; for (const c of M.zug(pm).filter(c => M.G(pm, c).quiz).sort((a, b) => M.G(pm, b).quiz - M.G(pm, a).quiz)) { if (M.G(pm, c).quiz <= M.due(pm, c)) n++; else break; } return n; })();
  const sperrIds = RANG[me.rolle] >= 1 ? M.leute.filter(p => sieht(me, p) && sperrKurse(M, p).length).map(p => p.id) : [];
  const gebIds = new Set(q('SELECT id FROM people WHERE geb=? AND status=\'aktiv\'', gebHeute()).map(x => x.id));
  const gebKarten = me.vorab ? [] : q('SELECT id,name,ort,photo,fb_photo FROM people WHERE geb=? AND status=\'aktiv\' AND id<>?', gebHeute(), me.id).filter(p => me.rolle == 'coo' || p.ort == me.ort).map(p => ({ id: p.id, name: p.name, ort: p.ort, foto: fotoUrl(p) }));
  const offeneS = me.vorab ? [] : q('SELECT * FROM offene WHERE start>? ORDER BY start LIMIT 60', Date.now()).filter(o => me.rolle == 'coo' || o.ort == me.ort);
  const mP = M.leute.find(p => p.id == me.id), monat0 = (() => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); return tagNr(Date.UTC(d.getFullYear(), d.getMonth(), 1, 12)); })();
  const clG = heuteGrenzen();
  const checkl = me.vorab ? [] : q("SELECT pid,ort,tag,position FROM schichten WHERE pid=? AND start<? AND ende>?", me.id, clG.bis, clG.von).flatMap(clArten).filter((v, i, a) => a.indexOf(v) == i).map(art => ({ art, name: CL_N[art], url: clMit(clUrl(art, me.ort), me, art), auto: !/docs\.google\.com/.test(clUrl(art, me.ort)), wahl: /docs\.google\.com/.test(clUrl(art, me.ort)) ? CL_WAHL[art] : null, erledigt: !!q1('SELECT 1 FROM checkl WHERE pid=? AND tag=? AND art=?', me.id, clG.T, art) }));
  const checkHeute = RANG[me.rolle] >= 1 ? q("SELECT s.pid,s.ort,s.tag,s.position,s.start,s.ende,COALESCE(p.name,s.name) name FROM schichten s LEFT JOIN people p ON p.id=s.pid WHERE s.start<? AND s.ende>? ORDER BY s.ort,s.start", clG.bis, clG.von).flatMap(x => clArten(x).map(tag => ({ ...x, tag }))).filter(x => me.rolle == 'coo' || x.ort == me.ort).map(x => ({ ...x, erledigt: !!(x.pid && q1('SELECT 1 FROM checkl WHERE pid=? AND tag=? AND art=?', x.pid, clG.T, x.tag)) })) : [];
  /* Präsentationsmodus: feste Werte für den Game-Master-Balken je Standort (nach Standortleitung): Lena Wienhold 96 %, Svenja 97 % */
  const demoGm = praesentation(req) && req.me.rolle == 'coo' ? Object.fromEntries([[/lena|wienhold/i, 96], [/svenja|halamek/i, 97]].map(([re, v]) => [M.leute.find(p => p.rolle == 'sl' && re.test(p.name || ''))?.ort, v]).filter(([o]) => o)) : undefined;
  const out = { demoGm, tuer: tuerOrte(me).length > 0, stichtag: req.me.rolle == 'coo' ? { tag: M.stichtag, vorher: M.leute.filter(p => M.bestand(p)).length, ohneDatum: M.leute.filter(p => p.rolle != 'coo' && !p.vorab && !p.eintritt && p.status == 'aktiv').length } : undefined, checkl, checkHeute, clCfg: req.me.rolle == 'coo' ? clCfg() : undefined, level: mP && me.rolle != 'coo' && !me.vorab ? levelVon(punkte(M, mP)) : null, pokal: me.vorab ? null : pokal(M, monat0), wochenfrage: mP && !me.vorab ? wochenfrageFuer(M, mP) : null, wqCfg: req.me.rolle == 'coo' ? wqCfg() : undefined, wrapped: !me.vorab && me.rolle != 'coo' ? wrappedJahr() : (req.me.rolle == 'coo' ? wrappedJahr(true) : null), vorschau: alsP ? { als: 'person', ort: me.ort, name: alsP.name, rolle: alsP.vorab ? 'vorab' : alsP.rolle } : als ? { als, ort: me.ort } : null, echt: req.me.rolle, ersatzGesucht, ordioSchreiben: !!ENV.ORDIO_API_KEY, offene: offeneS, ordioUrl: ENV.ORDIO_APP_URL || 'https://app.ordio.com', gebKarten, tagHeute: today(), wfRichtig: q1('SELECT count(*) n FROM wochenfrage WHERE pid=? AND richtig=1', me.id).n, kalender: me.vorab ? [] : kalender, eingesprungen: me.vorab || me.rolle == 'coo' ? null : { gesamt: q1('SELECT count(*) n FROM eingesprungen WHERE pid=?', me.id).n, jahr: q1('SELECT count(*) n FROM eingesprungen WHERE pid=? AND ts>=?', me.id, Date.UTC(new Date().getFullYear(), 0, 1) - 3600e3).n }, qk: me.rolle == 'sl' ? { link: QK_LINK, erledigt: q1('SELECT ts,name FROM qk WHERE ort=? AND monat=?', me.ort, monatB()) || null } : me.rolle == 'coo' ? { link: QK_LINK, orte: Object.fromEntries(ORTE.map(o => [o, q1('SELECT ts,name FROM qk WHERE ort=? AND monat=?', o, monatB()) || null])) } : undefined, downloads: me.vorab || ['coo', 'red'].includes(me.rolle) ? dlListe() : [],  // Trailer & Co. nur für das Vorab-Onboarding (Pflege: COO, Redaktion)
    clNoshow: me.vorab ? null : { url: clMit(clLink(me.ort, 'noshow'), me, 'noshow'), wahl: /docs\.google\.com/.test(clForm(me.ort)) ? CL_WAHL.noshow : null }, clFormulare: me.rolle == 'coo' ? clFormulare() : undefined, vorname: q1('SELECT rufname FROM people WHERE id=?', me.id)?.rufname || null, willkVideo: (wv => wv && fs.existsSync(WV) ? { url: '/api/willkommen-video?v=' + wv.v, datum: wv.datum, vtt: fs.existsSync(WV + '.vtt') ? '/api/willkommen-video.vtt?v=' + wv.v : null, ut: wv.ut } : null)(getS('willk_video', null)), wrappedMusik: ['coo', 'red'].includes(me.rolle) ? getS('wrapped_musik', null) : undefined, teamfoto: me.ort && me.ort != 'alle' ? teamfoto(me.ort) : null, teamfotos: ['coo', 'red'].includes(me.rolle) ? Object.fromEntries(ORTE.map(o => [o, teamfoto(o)])) : undefined, vorabTage: me.rolle == 'coo' ? vorabTage() : undefined, verkn: RANG[me.rolle] >= 2 ? q('SELECT * FROM verkn').map(x => ({ v: q1('SELECT id,name,email,ort FROM people WHERE id=?', x.vid), h: q1('SELECT id,name,email,ort FROM people WHERE id=?', x.hid) })).filter(x => x.v && x.h && (me.rolle == 'coo' || (x.h.ort == me.ort && sieht(me, x.v)))) : [], einsaetze: me.vorab || me.rolle == 'coo' ? null : einsaetze(me.id), gebHeute: [...gebIds].filter(i => i == me.id || RANG[me.rolle] >= 1 || M.leute.find(p => p.id == i)?.ort == me.ort), sperre: sperrIds, sperreCfg: me.rolle == 'coo' ? sperreCfg() : undefined, letzteSchicht, serie, willkommen: willkT, willkGelesen: !!q1('SELECT willk FROM people WHERE id=?', me.id)?.willk, willkRoh: me.rolle == 'coo' ? (getS('willkommen', null) || WILLK_STD) : undefined, pushAn: !!q1('SELECT 1 FROM push_subs WHERE pid=?', me.id), prefs: prefs(q1('SELECT id,prefs FROM people WHERE id=?', me.id)), ki: !!ENV.GEMINI_API_KEY, post, gesendet, schicht, meineSchichten, dienst, wiki, plaene, standorte, darf: ['coo', 'red'].includes(me.rolle) ? ['alle', ...ORTE] : me.rolle == 'sl' ? [me.ort] : [], T: M.T, me: P[me.id], orte: ORTE, kurse, P, werte, aend, phasen: M.phasen, vapid: vapid.publicKey, rolle: ROLLE };
  if (istRed(me)) { out.tarifnamen = tarifNamen(); out.tarifbelegt = tarifBelegt(); }
  if (me.rolle == 'coo') {
    out.entwuerfe = q("SELECT id,nr,titel,status,hinweis,version,fortschritt,kat FROM courses WHERE status!='live' AND status!='archiv' ORDER BY id DESC").map(c => ({ ...c, platz: warteplatz(c.id) }));
    out.mails = q('SELECT an,betreff,tag,ok FROM mail_log ORDER BY rowid DESC LIMIT 60');
    out.kistat = q1('SELECT count(*) n,sum(tok_ein) ein,sum(tok_aus) aus,max(modell) modell FROM ki_fragen WHERE ts>?', Date.now() - 30 * 864e5);
    out.kiwissen = q('SELECT * FROM ki_wissen ORDER BY ts DESC');
    out.kioffen = q1('SELECT count(*) n FROM ki_fragen WHERE offen=1').n;
    out.kifragen = q('SELECT f.id,f.frage,f.antwort,f.offen,f.ts,f.ort,f.tok_ein,f.tok_aus,p.name FROM ki_fragen f LEFT JOIN people p ON p.id=f.pid ORDER BY f.ts DESC LIMIT 100');
    out.falsch = Object.fromEntries(M.kurse.map(c => [c.id, q('SELECT idx,n FROM falsch WHERE cid=? ORDER BY n DESC LIMIT 1', c.id)[0]]).filter(x => x[1]).map(([k, v]) => [k, { f: M.kurse.find(c => c.id == k).fragen[v.idx]?.f, n: v.n }]));
    out.fragenText = Object.fromEntries(M.kurse.map(c => [c.id, c.fragen.map(f => sub(f.f, werte))]));
    out.treffer = Object.fromEntries(werte.map(w => [w.id, q('SELECT id,nr,titel,t,fragen FROM courses WHERE status=\'live\'').filter(c => (c.t + c.fragen).includes('{{' + w.id + '}}')).map(c => c.titel)]));
    out.hr = getS('hr_last', null);
    out.live = live(); out.nichtEingeladen = q1("SELECT count(*) n FROM people WHERE status='aktiv' AND rolle!='coo' AND vorab IS NULL AND eingeladen IS NULL AND email!='' AND id NOT IN (SELECT hid FROM verkn)").n;
    out.update = updateInfo();
    out.ausgetreten = q("SELECT id,name,ort FROM people WHERE status='ausgetreten'");
    out.redaktion = q("SELECT id,name,email,rolle,ort FROM people WHERE (rolle='red' OR redaktion=1) AND status='aktiv'");
  }
  if (me.rolle == 'red') {  // Redaktion: Inhalte, aber keine Personaldaten (keine Namen bei KI-Fragen, keine Mails, kein HR)
    out.entwuerfe = q("SELECT id,nr,titel,status,hinweis,version,fortschritt,kat FROM courses WHERE status!='live' AND status!='archiv' ORDER BY id DESC").map(c => ({ ...c, platz: warteplatz(c.id) }));
    out.falsch = Object.fromEntries(M.kurse.map(c => [c.id, q('SELECT idx,n FROM falsch WHERE cid=? ORDER BY n DESC LIMIT 1', c.id)[0]]).filter(x => x[1]).map(([k, v]) => [k, { f: (M.kurse.find(c => c.id == k)?.fragen[v.idx]?.f) || '', n: v.n }]));
    out.fragenText = Object.fromEntries(M.kurse.map(c => [c.id, c.fragen.map(f => sub(f.f, werte))]));
    out.kiwissen = q('SELECT * FROM ki_wissen ORDER BY ts DESC'); out.kioffen = q1('SELECT count(*) n FROM ki_fragen WHERE offen=1').n;
    out.kifragen = q('SELECT id,frage,antwort,offen,ts,ort FROM ki_fragen ORDER BY ts DESC LIMIT 100');  // ohne Namen
    out.treffer = Object.fromEntries(werte.map(w => [w.id, q("SELECT id,nr,titel,t,fragen FROM courses WHERE status='live'").filter(c => (c.t + c.fragen).includes('{{' + w.id + '}}')).map(c => c.titel)]));
  }
  if (RANG[me.rolle] >= 1) out.fotos = leute.filter(p => p.photo && !p.photo_ok).map(p => p.id);
  if (!me.vorab && ['gm', 'tl', 'sl', 'coo', 'red'].includes(me.rolle)) { const ich = als || alsP ? req.me : me; out.props = propsState(ich); out.buzzKoll = buzzKoll(ich); }  // in der Vorschau buzzert man als man selbst
  if (me.demo) demoState(out, M, me);
  if (als) out.me = { ...out.me, k: Object.fromEntries(Object.entries(out.me.k || {}).map(([i, k]) => [i, { ...k, due: Math.max(k.due || 0, M.T + 7), pdue: Math.max(k.pdue || 0, M.T + 14) }])), ds: true, rolle: me.rolle, ort: me.ort, vorab: !!me.vorab, phase: als == 'vorab' ? 1 : 0 }; if (!me.vorab && !redModus && req.me.rolle != 'red') out.ticker = tickerState(req.me, praesentation(req)); /* auch in der Vorschau sichtbar (Meldungen des COO) */ if (istRed(req.me)) out.naechsteNr = naechsteNr(); out.buzzerUrl = getS('buzzer_url', '') || null; if (!me.vorab) out.safe = safeState(me);   /* Schlüsselsafe: nicht für Vorab-Zugänge */
  if (me.rolle == 'coo' && !als && !alsP) out.ausbildung = ausbildungsweg(M); if (req.me.rolle == 'coo') out.praesAn = !!getS('praesentation', false); out.pm = praesentation(req) ? 1 : 0; if (redModus) { if (!als && !alsP) out.me = { ...out.me, rolle: 'red', ort: 'alle' }; out.echt = 'red'; } out.kannRed = !!req.me.redaktion && !['coo', 'red'].includes(req.me.rolle); out.redModus = redModus; res.json(out);
});

// Datenschutz, Fotos
app.post('/api/ds', auth, (req, res) => { run('UPDATE people SET ds_ack=? WHERE id=?', today(), req.me.id); res.json({ ok: 1 }); });
app.post('/api/foto', auth, (req, res) => {
  if (req.me.vorab) return res.status(400).json({ err: 'Ein Profilfoto kannst du hochladen, sobald du fest im Team bist.' });
  if (req.query.einverstanden != '1') return res.status(400).json({ err: 'Bitte zuerst das Einverständnis ankreuzen.' });
  const chunks = []; let n = 0; req.on('data', d => { n += d.length; if (n < 2e6) chunks.push(d); }); req.on('end', () => {
    if (n >= 2e6) return res.status(413).json({ err: 'Das Foto ist zu groß.' });
    const b = Buffer.concat(chunks); if (b[0] != 0xff || b[1] != 0xd8) return res.status(400).json({ err: 'Bitte ein JPG-Foto.' });
    const v = Date.now().toString(36); fs.writeFileSync(path.join(DATA, 'photos', req.me.id + '.jpg'), b); run('UPDATE people SET photo=?,photo_ok=? WHERE id=?', v, today(), req.me.id);
    res.json({ ok: 1 });
  });
});
app.delete('/api/foto', auth, (req, res) => { try { fs.unlinkSync(path.join(DATA, 'photos', req.me.id + '.jpg')); } catch {} run('UPDATE people SET photo=NULL,photo_ok=NULL WHERE id=?', req.me.id); res.json({ ok: 1 }); });
app.post('/api/foto/:id/:ok', auth, leit, (req, res) => {
  const p = q1('SELECT * FROM people WHERE id=?', req.params.id); if (!p || !sieht(req.me, p)) return res.status(404).end();
  if (req.params.ok == '1') { run('UPDATE people SET photo_ok=? WHERE id=?', today(), p.id); notify(p, null, 'Dein Profilfoto ist freigegeben', 'Gäste sehen es jetzt in der Feedback-Bewertung.', { mail: false }); }
  else { try { fs.unlinkSync(path.join(DATA, 'photos', p.id + '.jpg')); } catch {} run('UPDATE people SET photo=NULL,photo_ok=NULL WHERE id=?', p.id); notify(p, null, 'Dein Profilfoto wurde nicht freigegeben', 'Bitte lade ein anderes Foto hoch.', { mail: false }); }
  res.json({ ok: 1 });
});
app.get('/api/foto/:id', auth, (req, res) => { const p = q1('SELECT * FROM people WHERE id=?', req.params.id); if (!p || !(p.photo || p.fb_photo) || !(sieht(req.me, p) || RANG[req.me.rolle] >= 1 || (p.ort == req.me.ort && !req.me.vorab) || wrapFotos.get(req.me.id)?.has(p.id))) return res.status(404).end(); res.set('Cache-Control', 'private, max-age=86400').sendFile(path.join(DATA, 'photos', (p.photo ? '' : 'fb_') + p.id + '.jpg')); });

// Schnittstelle für das Feedback-Tool
const pubKey = (req, res, next) => { if (!ENV.FEEDBACK_KEY || req.query.key !== ENV.FEEDBACK_KEY) return res.status(403).json({ err: 'Falscher Schlüssel' }); res.set('Access-Control-Allow-Origin', ENV.FEEDBACK_ORIGIN || 'https://feedback.yourshowdown.com'); next(); };
app.get('/api/public/team/:ort', pubKey, (req, res) => {
  const x = String(req.params.ort || '').toLowerCase().replace(/[^a-z0-9]/g, ''), ort = ORTE.find(o => x.includes(slug(o).replace(/[^a-z0-9]/g, ''))); if (!ort) return res.status(404).json([]);  // auch „berlinkreuzberg“ aus dem Feedback-Tool
  res.json(q("SELECT id,name,photo,photo_ok FROM people WHERE ort=? AND rolle IN ('gm','tl') AND status='aktiv' AND vorab IS NULL ORDER BY name", ort).map(p => ({ nr: p.id, vorname: p.name.split(' ')[0], foto: p.photo && p.photo_ok ? `${BASE_URL}/api/public/foto/${p.id}?v=${p.photo}&key=${encodeURIComponent(req.query.key)}` : null })));
});
app.get('/api/public/foto/:id', pubKey, (req, res) => { const p = q1("SELECT * FROM people WHERE id=? AND status='aktiv' AND photo_ok IS NOT NULL", req.params.id); if (!p?.photo) return res.status(404).end(); res.set('Cache-Control', 'public, max-age=3600').sendFile(path.join(DATA, 'photos', p.id + '.jpg')); });

// Lernen: Video gesehen, Quiz, Praxis
const darfSehen = (me, cid) => { const M = model(), p = M.leute.find(x => x.id == me.id) || me; return me.rolle == 'coo' || M.zug(p).some(c => c.id == cid) || (RANG[me.rolle] >= 1 && M.leute.some(x => x.ort == me.ort && M.zug(x).some(c => c.id == cid))); };
app.post('/api/kurs/:id/gesehen', auth, (req, res) => { const id = +req.params.id; if (!darfSehen(req.me, id)) return res.status(403).end(); run('INSERT INTO progress(pid,cid,views,last) VALUES(?,?,1,?) ON CONFLICT(pid,cid) DO UPDATE SET views=views+1,last=excluded.last', req.me.id, id, today()); res.json({ ok: 1 }); });
const quizMaps = new Map();
app.get('/api/kurs/:id/quiz', auth, (req, res) => {
  const c = course(q1("SELECT * FROM courses WHERE id=? AND status='live'", req.params.id)); if (!c || !darfSehen(req.me, c.id)) return res.status(404).end();
  const g = q1('SELECT * FROM progress WHERE pid=? AND cid=?', req.me.id, c.id); if (c.video && !g?.views) return res.status(400).json({ err: 'Bitte zuerst das Video ansehen.' });  // Kurse ohne Video („Video folgt“): Quiz direkt nach der Anleitung
  const werte = q('SELECT * FROM werte'), map = c.fragen.map(() => [0, 1, 2].sort(() => Math.random() - .5).map(i => ({ i, k: crypto.randomBytes(4).toString('hex') })));
  quizMaps.set(req.me.id + '|' + c.id, map);
  res.json({ titel: c.titel, fragen: c.fragen.map((f, i) => ({ f: sub(f.f, werte), a: map[i].map(m => ({ k: m.k, t: sub(f.a[m.i], werte) })) })) });
});
app.post('/api/kurs/:id/quiz', auth, (req, res) => {
  const c = course(q1('SELECT * FROM courses WHERE id=?', req.params.id)), map = quizMaps.get(req.me.id + '|' + c?.id); if (!map) return res.status(400).json({ err: 'Bitte das Quiz neu starten.' });
  quizMaps.delete(req.me.id + '|' + c.id); let n = 0;
  map.forEach((m, i) => { if (m.find(x => x.k == req.body.a?.[i])?.i === 0) n++; else run('INSERT INTO falsch VALUES(?,?,1) ON CONFLICT(cid,idx) DO UPDATE SET n=n+1', c.id, i); });
  const ok = n == map.length; run(`UPDATE progress SET vers=vers+1${ok ? ',quiz=?' : ''} WHERE pid=? AND cid=?`, ...(ok ? [today()] : []), req.me.id, c.id);
  res.json({ ok, n, von: map.length });
});
app.post('/api/abnahme', auth, leit, (req, res) => {
  const M = model(), p = M.leute.find(x => x.id == req.body.pid), c = M.kurse.find(x => x.id == +req.body.cid), me = M.leute.find(x => x.id == req.me.id);
  if (!p || !c || c.art != 'training' || p.id == me.id || !sieht(me, p) || RANG[me.rolle] <= RANG[p.rolle] || (me.rolle != 'coo' && !M.done(me, c))) return res.status(403).json({ err: 'Diese Abnahme darfst du nicht machen.' });
  if (!M.G(p, c).quiz) return res.status(400).json({ err: 'Das Quiz fehlt noch.' });
  run('UPDATE progress SET px=?,pv=? WHERE pid=? AND cid=?', today(), me.id, p.id, c.id);
  notify(p, null, 'Freigegeben: ' + c.titel, `${esc(me.name)} hat deine Praxis abgenommen. Du darfst das Spiel jetzt selbstständig betreuen.`, { mail: false });
  res.json({ ok: 1 });
});
app.post('/api/aend/:id/gelesen', auth, (req, res) => { run('INSERT OR IGNORE INTO aend_ack VALUES(?,?,?)', +req.params.id, req.me.id, today()); res.json({ ok: 1 }); });

// ---------- Wiki, Pläne, Standortinfos ----------
const darfOrt = (me, ort) => istRed(me) || (me.rolle == 'sl' && ort == me.ort);
app.post('/api/wiki', auth, (req, res) => {
  const b = req.body, ort = b.ort == 'alle' || ORTE.includes(b.ort) ? b.ort : null, alt = b.id ? q1('SELECT * FROM wiki WHERE id=?', +b.id) : null;
  if (!ort || !darfOrt(req.me, ort) || (alt && !darfOrt(req.me, alt.ort))) return res.status(403).json({ err: 'Das darfst du nicht bearbeiten.' });
  const titel = String(b.titel || '').trim().slice(0, 120), kat = String(b.kat || 'Allgemein').trim().slice(0, 40) || 'Allgemein', text = String(b.text || '').slice(0, 50000);
  if (!titel) return res.status(400).json({ err: 'Der Titel fehlt.' });
  if (alt) run('UPDATE wiki SET titel=?,kat=?,ort=?,text=?,upd=?,von=? WHERE id=?', titel, kat, ort, text, today(), req.me.name, alt.id);
  else b.id = Number(run('INSERT INTO wiki(titel,kat,ort,text,upd,von) VALUES(?,?,?,?,?,?)', titel, kat, ort, text, today(), req.me.name).lastInsertRowid);
  res.json({ ok: 1, id: +b.id });
});
app.delete('/api/wiki/:id', auth, (req, res) => { const w = q1('SELECT * FROM wiki WHERE id=?', +req.params.id); if (!w || !darfOrt(req.me, w.ort)) return res.status(403).end(); run('DELETE FROM wiki WHERE id=?', w.id); res.json({ ok: 1 }); });
app.post('/api/plaene', auth, (req, res) => {
  let bb; try { bb = Busboy({ headers: req.headers, limits: { fileSize: 30e6, files: 1, fields: 10 } }); } catch { return res.status(400).json({ err: 'Keine Datei.' }); }
  const f = {}; let datei = null, mime = null, zu = false;
  bb.on('field', (k, v) => f[k] = v);
  bb.on('file', (n, file, info) => { if (!/^(application\/pdf|image\/(jpeg|png|webp))$/.test(info.mimeType)) { file.resume(); return; } mime = info.mimeType; datei = 'p' + Date.now() + crypto.randomBytes(3).toString('hex') + { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[mime]; file.on('limit', () => zu = true); file.pipe(fs.createWriteStream(path.join(DATA, 'plaene', datei))); });
  bb.on('close', () => {
    const ort = req.me.rolle == 'coo' ? f.ort : req.me.ort, datum = +f.datum, art = f.art == 'slot' ? 'slot' : 'ablauf';
    const weg = e => { if (datei) try { fs.unlinkSync(path.join(DATA, 'plaene', datei)); } catch {} res.status(400).json({ err: e }); };
    if (!darfOrt(req.me, ort) || !ORTE.includes(ort)) return weg('Das darfst du nicht.');
    if (zu) return weg('Die Datei ist größer als 30 MB.'); if (!datei) return weg('Bitte ein PDF oder Bild auswählen.'); if (!datum) return weg('Das Datum fehlt.');
    run('INSERT INTO plaene(ort,datum,art,titel,datei,mime,upd,von) VALUES(?,?,?,?,?,?,?,?)', ort, datum, art, String(f.titel || '').trim().slice(0, 80) || (art == 'slot' ? 'Slotplan' : 'Ablaufplan'), datei, mime, today(), req.me.name);
    res.json({ ok: 1 });
  });
  req.pipe(bb);
});
app.delete('/api/plaene/:id', auth, (req, res) => { const p = q1('SELECT * FROM plaene WHERE id=?', +req.params.id); if (!p || !darfOrt(req.me, p.ort)) return res.status(403).end(); try { fs.unlinkSync(path.join(DATA, 'plaene', p.datei)); } catch {} run('DELETE FROM plaene WHERE id=?', p.id); res.json({ ok: 1 }); });
app.get('/plan/:id', auth, (req, res) => { const p = q1('SELECT * FROM plaene WHERE id=?', +req.params.id); if (!p || (req.me.rolle != 'coo' && p.ort != req.me.ort)) return res.status(404).end(); res.set('Cache-Control', 'private, max-age=600').type(p.mime); res.sendFile(path.join(DATA, 'plaene', p.datei)); });
// ---------- Schlüsselsafe: Code sehen alle (ohne Vorab), Zusatzcode nur SL/TL des Standorts und COO; ändern SL des Standorts und COO ----------
const SAFE_START = Math.floor(Date.UTC(2027, 2, 1) / 864e5);   /* erster Wechsel 01.03.2027 */
const safeMonate = () => +getS('safe_monate', 3) || 3;
const plusMonate = (tag, m) => { const d = new Date(tag * 864e5); d.setUTCMonth(d.getUTCMonth() + m); return Math.floor(d / 864e5); };
const safeDarf = (me, ort) => me.rolle == 'coo' || (me.rolle == 'sl' && me.ort == ort);
const safeLeit = (me, ort) => me.rolle == 'coo' || (['sl', 'tl'].includes(me.rolle) && me.ort == ort);
function safeState(me) {
  return Object.fromEntries((me.rolle == 'coo' ? ORTE : [me.ort]).map(o => { const r = q1('SELECT * FROM safe WHERE ort=?', o) || {}, leit = safeLeit(me, o);
    return [o, { code: r.code || '', zusatz: leit ? r.zusatz || '' : undefined, faellig: r.faellig ?? SAFE_START, upd: leit ? r.upd : undefined, von: leit ? r.von : undefined, darf: safeDarf(me, o), monate: safeMonate() }]; }));
}
app.put('/api/safe/:ort', auth, async (req, res) => {
  const ort = req.params.ort; if (!ORTE.includes(ort) || !safeDarf(req.me, ort)) return res.status(403).json({ err: 'Den Code ändern Standortleitung und COO.' });
  const code = String(req.body.code || '').trim(), zusatz = String(req.body.zusatz || '').trim();
  if (!/^[0-9A-Za-z]{3,12}$/.test(code) || (zusatz && !/^[0-9A-Za-z]{3,12}$/.test(zusatz))) return res.status(400).json({ err: 'Bitte nur Ziffern oder Buchstaben, 3 bis 12 Zeichen.' });
  if (req.me.rolle == 'coo' && [3, 4, 6].includes(+req.body.monate)) setS('safe_monate', +req.body.monate);
  const alt = q1('SELECT * FROM safe WHERE ort=?', ort), geaendert = alt?.code && (alt.code != code || (alt.zusatz || '') != zusatz);
  if (alt?.code && code == alt.code && (alt.zusatz || '') == zusatz && req.me.rolle != 'coo') return res.status(400).json({ err: 'Der neue Code darf nicht der alte sein.' });
  if (alt?.code && code != alt.code && code == (alt.zusatz || '')) return res.status(400).json({ err: 'Der neue Code darf nicht der alte Zusatzcode sein.' });
  if (alt?.zusatz && zusatz && zusatz != alt.zusatz && zusatz == alt.code) return res.status(400).json({ err: 'Der neue Zusatzcode darf nicht der alte Code sein.' });
  let faellig = (req.me.rolle == 'coo' || !alt?.code) && /^\d{4}-\d{2}-\d{2}$/.test(req.body.faellig || '') ? Math.floor(Date.parse(req.body.faellig + 'T00:00:00Z') / 864e5) : alt?.faellig ?? SAFE_START;
  if (geaendert && alt.code != code && !req.body.faelligFest) faellig = plusMonate(today(), safeMonate());   /* neuer Code: nächster Wechsel automatisch in X Monaten */
  run('INSERT INTO safe(ort,code,zusatz,faellig,upd,von) VALUES(?,?,?,?,?,?) ON CONFLICT(ort) DO UPDATE SET code=excluded.code,zusatz=excluded.zusatz,faellig=excluded.faellig,upd=excluded.upd,von=excluded.von', ort, code, zusatz, faellig, today(), req.me.name);
  if (geaendert) { const nurZ = alt.code == code, an = q("SELECT * FROM people WHERE status='aktiv' AND (vorab IS NULL OR vorab=0) AND ((ort=?" + (nurZ ? " AND rolle IN ('sl','tl')" : '') + ") OR rolle='coo')", ort);   /* nur Zusatzcode geändert: nur SL/TL */   /* Push an alle am Standort (und COO), ohne Code; im Testbetrieb nur COO */
    for (const p of an) if (p.id != req.me.id) notify(p, null, `Schlüsselsafe ${ort}: neuer ${nurZ ? 'Zusatzcode' : 'Code'}`, `Der ${nurZ ? 'Zusatzcode' : 'Code'} des Schlüsselsafes in ${ort} wurde geändert. Den neuen Code findest du in der App unter Standort.`, { mail: false, url: '/#standort' }); }
  res.json({ ok: 1, faellig });
});
async function safeErinnerung() {   /* 14 Tage vorher einmal, ab dem Stichtag jeden Tag an die Standortleitung, bis der Code geändert ist; ab 7 Tagen drüber einmal an COO. Codes nie in der Nachricht. */
  for (const o of ORTE) { const r = q1('SELECT * FROM safe WHERE ort=?', o); if (!r?.code) continue; const rest = r.faellig - today(); if (rest > 14) continue;
    const stufe = rest > 0 ? 'vor' : rest > -7 ? 'heute' : 'ueber';
    const an = q("SELECT * FROM people WHERE status='aktiv' AND ((rolle='sl' AND ort=?)" + (stufe == 'ueber' ? " OR rolle='coo'" : '') + ')', o);
    for (const p of an) await notify(p, `safe|${o}|${r.faellig}|${stufe == 'vor' ? 'vor' : p.rolle == 'coo' ? 'ueber' : today()}|${p.id}`, stufe == 'vor' ? `Schlüsselsafe ${o}: Code bis ${fd(r.faellig)} ändern` : `Schlüsselsafe ${o}: Code jetzt ändern`,
      `Der Code des Schlüsselsafes in ${esc(o)} muss ${stufe == 'vor' ? 'bis zum <b>' + fd(r.faellig) + '</b>' : 'seit dem <b>' + fd(r.faellig) + '</b>'} geändert werden. In der App unter <b>Standort → Schlüsselsafe</b> findest du die Anleitung und trägst den neuen Code ein.`, { url: '/#standort' });
  }
}
app.put('/api/standort/:ort', auth, (req, res) => {
  const ort = req.params.ort; if (!ORTE.includes(ort) || !darfOrt(req.me, ort)) return res.status(403).json({ err: 'Das darfst du nicht bearbeiten.' });
  const d = Object.fromEntries(['adresse', 'zeiten', 'kontakte', 'notfall', 'technik', 'sonstiges'].map(k => [k, String(req.body[k] || '').slice(0, 10000)]));
  run('INSERT INTO standorte(ort,data,upd,von) VALUES(?,?,?,?) ON CONFLICT(ort) DO UPDATE SET data=excluded.data,upd=excluded.upd,von=excluded.von', ort, JSON.stringify(d), today(), req.me.name); res.json({ ok: 1 });
});
// alte Pläne nach 60 Tagen aufräumen
setInterval(() => { for (const p of q('SELECT * FROM plaene WHERE datum<?', today() - 60)) { try { fs.unlinkSync(path.join(DATA, 'plaene', p.datei)); } catch {} run('DELETE FROM plaene WHERE id=?', p.id); } }, 6 * 3600e3);

// ---------- Schichten (aus Ordio, z. B. über Make) ----------
const FRUEH_BIS = +ENV.FRUEH_BIS || 14;
const tagStart = (off = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + off); return d.getTime(); };
app.post('/api/schichten-sync', (req, res) => {
  const tok = ENV.SCHICHT_TOKEN || ENV.HR_TOKEN; if (!tok || req.get('x-token') !== tok) return res.status(403).json({ err: 'Falscher Schlüssel' });
  const l = Array.isArray(req.body.schichten) ? req.body.schichten : [], von = Date.parse(req.body.von) || tagStart(0), bis = Date.parse(req.body.bis) || tagStart(8), bericht = { gespeichert: 0, unbekannt: [] };
  db.exec('BEGIN');
  try {
    run('DELETE FROM schichten WHERE start>=? AND start<?', von, bis);
    for (const x of l) {
      const nr = String(x.personalnummer ?? x.nr ?? '').trim(), mail = String(x.email ?? '').trim(), p = (nr && q1('SELECT id,ort FROM people WHERE id=?', nr)) || (mail && q1("SELECT id,ort FROM people WHERE lower(email)=lower(?) AND status!='ausgetreten'", mail));
      const st = Date.parse(x.start), en = Date.parse(x.ende ?? x.end);
      if (!p) { bericht.unbekannt.push(nr || mail || String(x.name || '?')); continue; }
      if (!st || !en) continue;
      const ort = ORTE.find(o => slug(o) == slug(String(x.standort || ''))) || p.ort;
      run('INSERT INTO schichten(pid,ort,start,ende,position) VALUES(?,?,?,?,?)', p.id, ort, st, en, String(x.position || x.rolle || '').trim().slice(0, 40));
      bericht.gespeichert++;
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); return res.status(400).json({ err: e.message }); }
  setS('schicht_last', { zeit: new Date().toLocaleString('de-DE'), ...bericht, unbekannt: bericht.unbekannt.slice(0, 20) });
  res.json(bericht);
});
// Direkt aus Ordio holen (alle 30 Minuten, heute bis +7 Tage)
function schichtenSpeichern(liste, von, bis) {
  db.exec('BEGIN');
  try { run('DELETE FROM schichten WHERE start>=? AND start<?', von, bis); for (const x of liste) run('INSERT INTO schichten(pid,ort,start,ende,position,name,tel,osid,ocid,oeid,ersatz,tag) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', x.pid || null, x.ort, x.start, x.ende, x.position, x.name || null, x.tel || null, x.oid || null, x.ocid || null, x.oeid || null, x.ersatz || 0, x.tag || null); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
const ordioPos = (wa, ort) => String(wa || '').replace(/[^\p{L}\p{N} &/-]/gu, '').replace(new RegExp(ort || '§', 'i'), '').replace(/\s+/g, ' ').trim();
// Kennzeichnung „erste/letzte Schicht“ aus Ordio-Tags, Labels oder Notizen
const schichtTag = sh => { const t = [sh.tags, sh.labels, sh.shift_tags, sh.tag, sh.label, sh.note, sh.notes, sh.comment, sh.description, sh.title, sh.name, sh.info].flat(2).map(x => typeof x == 'string' ? x : x && (x.name || x.label || x.title || x.text || '')).filter(Boolean).join(' ');
  return /\b(erste|first|opening|er[öo]ffn|aufschlie)/i.test(t) ? 'erste' : /\b(letzte|last|closing|abschlie|schlie(ß|ss)dienst)/i.test(t) ? 'letzte' : null; };
function ordioVerarbeiten(items, von, bis) {
  const status = [...(ENV.ORDIO_STATUS || '2').split(',').map(x => x.trim()), '3'], liste = [], unbekannt = new Set(), offen = [];
  for (const sh of items) {
    const ortName = sh.branch_working_area?.branch?.name || sh.branch?.name || '', ort = ORTE.find(o => slug(ortName).includes(slug(o))), st = Date.parse(sh.time_frame?.gte || sh.start_tz || sh.start), en = Date.parse(sh.time_frame?.lte || sh.end_tz || sh.end);
    if (!st || !en || st < von || st >= bis) continue;
    { const bedarf = +(sh.required_employees ?? sh.employee_count ?? sh.employees_count ?? sh.amount ?? sh.quantity ?? sh.needed ?? sh.number_of_employees ?? sh.capacity ?? 1) || 1, besetzt = (sh.candidates || []).filter(c => status.includes(String(c.status))).length;
      if (ort && besetzt < bedarf) offen.push({ oid: sh.id != null ? String(sh.id) : null, ort, start: st, ende: en, position: ordioPos(sh.branch_working_area?.working_area?.name, ortName), frei: bedarf - besetzt, bewerber: (sh.candidates || []).length - besetzt }); }
    for (const c of sh.candidates || []) {
      if (!status.includes(String(c.status))) continue;
      const nr = String(c.employee?.employee_number || '').trim(), mail = String(c.employee?.email || '').trim();
      const p = (nr && q1("SELECT id,ort FROM people WHERE id=? AND status!='ausgetreten'", nr)) || (mail && q1("SELECT id,ort FROM people WHERE lower(email)=lower(?) AND status!='ausgetreten'", mail));
      if (p && nr && mail && p.id == nr && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) run("UPDATE people SET email=? WHERE id=? AND COALESCE(email,'')=''", mail.toLowerCase(), p.id);
      const nm = ((c.employee?.first_name || '') + ' ' + (c.employee?.second_name || '')).trim(), tel = String(c.employee?.phone || '').trim().slice(0, 40);
      const oinfo = { tag: schichtTag(sh), oid: sh.id != null ? String(sh.id) : null, ocid: c.id != null ? String(c.id) : null, oeid: String(c.employee?.id ?? c.employee_id ?? '') || null, ersatz: String(c.status) == '3' ? 1 : 0 };
      if (!p) { unbekannt.add(nr || mail || nm); if (ort) liste.push({ pid: null, tel, name: nm || nr, ort, start: st, ende: en, position: ordioPos(sh.branch_working_area?.working_area?.name, ortName), ...oinfo }); continue; }
      if (oinfo.oeid) run('UPDATE people SET ordio_id=? WHERE id=?', oinfo.oeid, p.id);
      liste.push({ pid: p.id, tel, name: nm, ort: ort || p.ort, start: st, ende: en, position: ordioPos(sh.branch_working_area?.working_area?.name, ortName), ...oinfo });
    }
  }
  schichtenSpeichern(liste, von, bis);
  db.exec('BEGIN'); try { run('DELETE FROM offene WHERE start>=? AND start<?', von, bis); for (const o of offen) run('INSERT INTO offene(ort,start,ende,position,frei,bewerber,osid) VALUES(?,?,?,?,?,?,?)', o.ort, o.start, o.ende, o.position, o.frei, o.bewerber, o.oid); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); log('Offene Schichten', e.message); }
  return { offen: offen.length, gespeichert: liste.filter(x => x.pid).length, ohneApp: liste.filter(x => !x.pid).length, unbekannt: [...unbekannt], liste };
}
async function ordioSync(ab = 0, tage = 8) {
  if (!ENV.ORDIO_API_KEY) return { err: 'Kein ORDIO_API_KEY eingetragen.' };
  const von = tagStart(ab), bis = tagStart(ab + tage), liste = [], unbekannt = new Set(), alle = []; let mehr = 0;
  const kopf = { 'content-type': 'application/json', accept: 'application/json', [ENV.ORDIO_AUTH_HEADER || 'Authorization']: (ENV.ORDIO_AUTH_PREFIX ?? 'Bearer ') + ENV.ORDIO_API_KEY };
  for (let t = ab; t < ab + tage; t++) {
    const d0 = new Date(tagStart(t)), d1 = new Date(tagStart(t + 1) - 1000);
    const r = await fetch(`https://api.ordio.com/api/v3/companies/${ENV.ORDIO_COMPANY || 2299}/search-shifts`, { method: 'POST', headers: kopf, body: JSON.stringify({ start: d0.toISOString().replace('.000Z', '+00:00'), end: d1.toISOString().replace('.000Z', '+00:00') }) });
    if (!r.ok) { const e = { err: `Ordio antwortet mit ${r.status}${r.status == 401 || r.status == 403 ? ' (Schlüssel oder Header falsch)' : ''}.` }; setS('schicht_last', { zeit: new Date().toLocaleString('de-DE'), quelle: 'Ordio', ...e }); return e; }
    const j = await r.json(); if (j?.data?.has_more || j?.has_more) mehr++; alle.push(...(j?.data?.items || j?.items || []));
  }
  { const ges = new Set(); for (let i = alle.length - 1; i >= 0; i--) { const k = alle[i]?.id; if (k == null) continue; if (ges.has(k)) alle.splice(i, 1); else ges.add(k); } }
  const rr = ordioVerarbeiten(alle, von, bis); liste.push(...rr.liste.filter(x => x.pid)); rr.unbekannt.forEach(x => unbekannt.add(x));
  const b = { zeit: new Date().toLocaleString('de-DE'), quelle: 'Ordio', gespeichert: liste.length, ohneApp: rr.ohneApp, unbekannt: [...unbekannt].slice(0, 20), unvollstaendig: mehr ? `An ${mehr} Tagen hat Ordio nicht alle Schichten geliefert.` : null };
  if (ab == 0) setS('schicht_last', b); return b;
}
if (ENV.ORDIO_API_KEY) { setInterval(() => ordioSync().catch(e => log('Ordio', e.message)), 30 * 60e3); setTimeout(() => ordioSync().catch(e => log('Ordio', e.message)), 15e3);
  // Für die Kalenderansicht: Tag 8 bis 42 alle 3 Stunden
  setInterval(() => ordioSync(8, 35).catch(e => log('Ordio', 'Kalender: ' + e.message)), 3 * 3600e3); setTimeout(() => ordioSync(8, 35).catch(e => log('Ordio', 'Kalender: ' + e.message)), 90e3); }
// Make schickt die rohe Ordio-Antwort (search-shifts) für einen Zeitraum: ?von=YYYY-MM-DD&tage=3
app.post('/api/ordio-push', express.text({ type: '*/*', limit: '20mb' }), (req, res) => {
  const tok = ENV.SCHICHT_TOKEN || ENV.HR_TOKEN; if (!tok || req.get('x-token') !== tok) return res.status(403).json({ err: 'Falscher Schlüssel' });
  let j; try { j = typeof req.body == 'string' ? JSON.parse(req.body) : req.body; } catch { return res.status(400).json({ err: 'Kein gültiges JSON' }); }
  const m = String(req.query.von || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return res.status(400).json({ err: 'von fehlt' });
  const von = new Date(+m[1], +m[2] - 1, +m[3]).getTime(), bis = new Date(+m[1], +m[2] - 1, +m[3] + (Math.min(14, +req.query.tage || 3))).getTime();
  const r = ordioVerarbeiten(j?.data?.items || j?.items || [], von, bis);
  if (j?.data?.has_more || j?.has_more) r.unvollstaendig = 'Ordio hat nicht alle Schichten geliefert (has_more).';
  const alt = getS('schicht_last', {}); setS('schicht_last', { zeit: new Date().toLocaleString('de-DE'), quelle: 'Ordio über Make', gespeichert: r.gespeichert, unbekannt: [...new Set([...(alt.quelle == 'Ordio über Make' && alt.zeit?.slice(0, 10) == new Date().toLocaleString('de-DE').slice(0, 10) ? alt.unbekannt || [] : []), ...r.unbekannt])].slice(0, 20), unvollstaendig: r.unvollstaendig || null });
  res.json(r);
});
app.post('/api/ordio-sync', auth, coo, async (req, res) => { try { res.json(await ordioSync()); } catch (e) { res.status(502).json({ err: e.message }); } });
// ---------- Ordio-Verfügbarkeiten (vorerst nur lesen; Schreiben erst nach Freigabe durch Phil) ----------
async function ordioVerf(oid, von, bis) {
  if (!ENV.ORDIO_API_KEY) throw new Error('Kein ORDIO_API_KEY eingetragen.');
  const hole = async url => { const r = await fetch(url, { headers: ordioKopf() }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} if (!r.ok) throw new Error(`Ordio antwortet mit ${r.status}: ${String(j?.message || t).slice(0, 160)}`); return j; };
  const liste = x => Array.isArray(x) ? x : x?.data?.items || x?.items || (Array.isArray(x?.data) ? x.data : []);
  const v = await hole(`https://api.ordio.com/api/v3/employees/${encodeURIComponent(oid)}/availabilities?start=${von}&end=${bis}`);
  let f = []; try { f = liste(await hole(`https://api.ordio.com/api/v3/employees/${encodeURIComponent(oid)}/availability-freezes`)); } catch (e) { log('Ordio-Sperrzeiträume', e.message); }
  /* Nur die nötigen Felder: Ordio liefert pro Eintrag die ganzen Mitarbeiterdaten mit (E-Mail, Telefon, Stempel-PIN) */
  const knapp = x => ({ id: x.id, day: x.day, start_tz: x.start_tz || x.startTz, end_tz: x.end_tz || x.endTz, type: x.type, status: x.status, working: x.working, note: x.note || '' });
  const vl = liste(v).map(knapp);
  return { verf: vl, sperren: f.map(x => ({ id: x.id, name: x.name, start: x.start, end: x.end })), roh: vl };
}
const verfCache = new Map();
/* Eintragen in Ordio: zunächst nur für freigegebene Personen (Einstellung verf_schreiben: [] = aus, Liste von Personalnummern, oder 'alle') */
const verfDarf = p => { const f = getS('verf_schreiben', []); return f === 'alle' || (Array.isArray(f) && f.map(String).includes(String(p.id))); };
const berlinIso = (day, hm, plusTage = 0) => { const d = new Date(Date.parse(day + 'T12:00:00Z') + plusTage * 864e5), tag = d.toISOString().slice(0, 10), [h, m] = hm.split(':').map(Number);
  const probe = new Date(Date.UTC(+tag.slice(0, 4), +tag.slice(5, 7) - 1, +tag.slice(8, 10), h, m)), off = Math.round((new Date(probe.toLocaleString('en-US', { timeZone: 'Europe/Berlin' })) - new Date(probe.toLocaleString('en-US', { timeZone: 'UTC' }))) / 6e4);
  return `${tag}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00${off >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`; };
app.post('/api/verfuegbar', auth, async (req, res) => {
  const p = q1('SELECT id,name,ordio_id FROM people WHERE id=?', req.me.id); if (!p?.ordio_id) return res.status(400).json({ err: 'Für dich ist noch keine Ordio-Verknüpfung hinterlegt.' });
  if (!verfDarf(p)) return res.status(403).json({ err: 'Eintragen ist noch nicht freigeschaltet.' });
  const b = req.body || {}, day = String(b.day || ''), art = +b.art, hm = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })) return res.status(400).json({ err: 'Bitte einen Tag ab heute wählen.' });
  if (![0, 1, 2, 3].includes(art)) return res.status(400).json({ err: 'Unbekannte Auswahl.' });
  if (art == 3 && !(hm.test(b.von || '') && hm.test(b.bis || '') && b.von < b.bis)) return res.status(400).json({ err: 'Bitte Uhrzeit von und bis angeben.' });
  try {
    const kopf = ordioKopf(), basis = `https://api.ordio.com/api/v3/employees/${encodeURIComponent(p.ordio_id)}`;
    const r0 = await ordioVerf(p.ordio_id, day, day); if (r0.sperren.some(f => String(f.start || '').slice(0, 10) <= day && day <= String(f.end || f.start || '').slice(0, 10))) return res.status(409).json({ err: 'Dieser Tag ist gesperrt, der Plan steht schon.' });
    const alt = r0.verf.filter(x => x.day == day);
    const rufe = async (url, method, body) => { const r = await fetch(url, { method, headers: kopf, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); if (!r.ok) { let j = null; try { j = JSON.parse(t); } catch {} throw new Error(`Ordio antwortet mit ${r.status}: ${String(j?.detail || j?.message || t).slice(0, 200)}`); } return t; };
    for (const x of alt) await rufe(`${basis}/availabilities/${encodeURIComponent(x.id)}`, 'DELETE');   /* der Tag wird neu gesetzt */
    if (art) await rufe(`${basis}/availabilities`, 'POST', { start_tz: art == 3 ? berlinIso(day, b.von) : berlinIso(day, '06:00'), end_tz: art == 3 ? berlinIso(day, b.bis) : berlinIso(day, '05:59', 1), type: art, note: String(b.note || '').slice(0, 200) });
    for (const k of verfCache.keys()) if (k.startsWith(p.ordio_id + '|')) verfCache.delete(k);
    log('Verfügbarkeit gesetzt', p.name, day, art, alt.length ? 'ersetzt' : 'neu'); res.json({ ok: 1 });
  } catch (e) { log('Verfügbarkeit setzen', p.name, day, e.message); res.status(502).json({ err: e.message }); }
});
app.post('/api/verfuegbar/freigabe', auth, (req, res) => { if (req.me.rolle != 'coo') return res.status(403).end(); const w = req.body?.wert; setS('verf_schreiben', w === 'alle' ? 'alle' : String(w || '').split(/[\s,;]+/).filter(Boolean)); res.json({ ok: 1, wert: getS('verf_schreiben', []) }); });
app.get('/api/verfuegbar', auth, async (req, res) => {
  const pid = req.me.rolle == 'coo' && req.query.pid ? String(req.query.pid) : req.me.id, p = q1('SELECT id,name,ordio_id FROM people WHERE id=?', pid);
  if (!p?.ordio_id) return res.status(400).json({ err: 'Für dich ist noch keine Ordio-Verknüpfung hinterlegt.', freigabe: req.me.rolle == 'coo' ? getS('verf_schreiben', []) : undefined });
  const tag = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), von = /^\d{4}-\d{2}-\d{2}$/.test(req.query.von || '') ? req.query.von : tag(Date.now()), bis = /^\d{4}-\d{2}-\d{2}$/.test(req.query.bis || '') ? req.query.bis : tag(Date.now() + 27 * 864e5);
  const k = p.ordio_id + '|' + von + '|' + bis, c = verfCache.get(k); if (c && Date.now() - c.t < 5 * 60e3 && !req.query.neu) return res.json({ ...c.d, darf: verfDarf(p), freigabe: req.me.rolle == 'coo' ? getS('verf_schreiben', []) : undefined });
  try { const r = await ordioVerf(p.ordio_id, von, bis), d = { name: p.name, von, bis, verf: r.verf, sperren: r.sperren, roh: req.me.rolle == 'coo' ? r.roh : undefined }; verfCache.set(k, { t: Date.now(), d }); res.json({ ...d, darf: verfDarf(p), freigabe: req.me.rolle == 'coo' ? getS('verf_schreiben', []) : undefined }); }
  catch (e) { log('Ordio-Verfügbarkeit', p.id, e.message); res.status(502).json({ err: e.message }); }
});
async function ordioHeaderSuchen() {
  const varianten = [['Authorization', 'Bearer '], ['Authorization', ''], ['X-API-KEY', ''], ['x-api-key', ''], ['Api-Key', ''], ['Authorization', 'Token ']];
  for (const [h, p] of varianten) {
    const r = await fetch(`https://api.ordio.com/api/v3/companies/${ENV.ORDIO_COMPANY || 2299}/search-shifts`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', [h]: p + ENV.ORDIO_API_KEY }, body: JSON.stringify({ start: new Date(tagStart(0)).toISOString().replace('.000Z', '+00:00'), end: new Date(tagStart(1) - 1000).toISOString().replace('.000Z', '+00:00') }) }).catch(e => ({ ok: false, status: e.message }));
    console.log(`  ${h}: ${p}… → ${r.status}`);
    if (r.ok) return [h, p];
  }
  return null;
}
if (process.argv[2] == 'feedbackfotos') feedbackFotos().then(r => { console.log(JSON.stringify(r, null, 1)); process.exit(0); }, e => { console.log('FEHLER:', e.message); process.exit(1); });
else if (process.argv[2] == 'ordioapi') setTimeout(async () => {
  // Durchsucht die Ordio-API-Beschreibung nach Stichworten, z. B.: node server.js ordioapi time-clock request tag
  const worte = process.argv.slice(3).map(w => w.toLowerCase()); const r = await fetch('https://api.ordio.com/api/doc.json'); const d = await r.json();
  const ref = x => x && x.$ref ? x.$ref.split('/').pop() : null, gezeigt = new Set();
  const schema = (n, tiefe = 0) => { if (!n || gezeigt.has(n) || tiefe > 1) return; gezeigt.add(n); const s = d.components?.schemas?.[n]; if (!s) return; console.log(`   Schema ${n}: ` + JSON.stringify(Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, v.type || ref(v) || (v.items && (ref(v.items) || v.items.type)) || '?']))).slice(0, 900)); for (const v of Object.values(s.properties || {})) schema(ref(v) || ref(v.items), tiefe + 1); };
  for (const [p, ms] of Object.entries(d.paths || {})) for (const [m, o] of Object.entries(ms)) {
    const txt = (p + ' ' + (o.summary || '') + ' ' + (o.description || '') + ' ' + (o.tags || []).join(' ')).toLowerCase(); if (worte.length && !worte.some(w => txt.includes(w))) continue;
    console.log(`${m.toUpperCase()} ${p}  – ${(o.summary || '').slice(0, 120)}`); const par = (o.parameters || []).map(x => x.name + (x.required ? '*' : '')).join(', '); if (par) console.log('   Parameter: ' + par);
    const b = o.requestBody?.content?.['application/json']?.schema; if (b) { console.log('   Body: ' + (ref(b) || JSON.stringify(b).slice(0, 200))); schema(ref(b)); }
  }
  process.exit(0);
}, 0);
else if (process.argv[2] == 'fbcheck') setTimeout(async () => { console.log(await feedbackChecklisten().catch(e => ({ ok: false, grund: e.message }))); process.exit(0); }, 0);
else if (process.argv[2] == 'ordiomails') (async () => { console.log(await ordioMails()); process.exit(0); })();
else if (process.argv[2] == 'ordiodiagnose') (async () => {
  const kopf = { 'content-type': 'application/json', accept: 'application/json', [ENV.ORDIO_AUTH_HEADER || 'Authorization']: (ENV.ORDIO_AUTH_PREFIX ?? 'Bearer ') + ENV.ORDIO_API_KEY };
  for (let t = 0; t < 8; t++) {
    const d0 = new Date(tagStart(t)), d1 = new Date(tagStart(t + 1) - 1000);
    const r = await fetch(`https://api.ordio.com/api/v3/companies/${ENV.ORDIO_COMPANY || 2299}/search-shifts`, { method: 'POST', headers: kopf, body: JSON.stringify({ start: d0.toISOString().replace('.000Z', '+00:00'), end: d1.toISOString().replace('.000Z', '+00:00') }) });
    const j = await r.json().catch(() => ({})), it = j?.data?.items || j?.items || [], st = {}, orte = {};
    it.forEach(s => { orte[s.branch_working_area?.branch?.name] = (orte[s.branch_working_area?.branch?.name] || 0) + 1; (s.candidates || []).forEach(c => st[c.status] = (st[c.status] || 0) + 1); });
    console.log(d0.toLocaleDateString('de-DE'), 'HTTP', r.status, '| Schichten:', it.length, '| has_more:', j?.data?.has_more ?? j?.has_more, '| ohne Eingeteilte:', it.filter(s => !(s.candidates || []).some(c => (ENV.ORDIO_STATUS || '2').split(',').includes(String(c.status)))).length, t == 0 && it[0] ? '| Schicht-Felder: ' + Object.keys(it[0]).join(',') : '', '| mit Kennzeichnung:', it.filter(s => schichtTag(s)).length, t == 0 && it[0] ? '| Kandidat-Felder: ' + Object.keys(it[0].candidates?.[0] || {}).join(',') + ' | Mitarbeiter-Felder: ' + Object.keys(it[0].candidates?.[0]?.employee || {}).join(',') + ' | Bereich: ' + JSON.stringify(it[0].branch_working_area || {}).slice(0, 160) : '', '| Standorte:', JSON.stringify(orte), '| Kandidaten-Status:', JSON.stringify(st), it[0] ? '| Felder: ' + Object.keys(it[0]).join(',') : '', !it.length ? '| Antwort: ' + JSON.stringify(j).slice(0, 200) : '');
  }
  process.exit(0);
})();
else if (process.argv[2] == 'ordioverf') setTimeout(async () => {   /* nur lesen: node server.js ordioverf <Personalnummer> */
  const a3 = String(process.argv[3] || ''), p = q1('SELECT id,name,ordio_id FROM people WHERE id=?', a3) || q1("SELECT id,name,ordio_id FROM people WHERE status='aktiv' AND ordio_id IS NOT NULL AND lower(name) LIKE ? ORDER BY id LIMIT 1", '%' + a3.toLowerCase() + '%');
  if (!p?.ordio_id) { console.log(p ? p.name + ' hat keine Ordio-ID (nicht in Ordio verknüpft).' : 'Person nicht gefunden.', 'Personen mit Ordio-ID, z. B.:'); for (const x of q("SELECT id,name,ort FROM people WHERE status='aktiv' AND ordio_id IS NOT NULL ORDER BY ort,name LIMIT 12")) console.log('  ', x.id, x.name, '(' + x.ort + ')'); process.exit(1); }
  const t = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  try { const r = await ordioVerf(p.ordio_id, t(Date.now() - 2 * 864e5), t(Date.now() + 28 * 864e5));   /* Ordio erlaubt höchstens 31 Tage */ console.log(p.name, '| Verfügbarkeiten:', r.verf.length, '| Sperrzeiträume:', r.sperren.length); console.log(JSON.stringify(r.verf.slice(0, 8), null, 1)); console.log(JSON.stringify(r.sperren.slice(0, 3), null, 1)); } catch (e) { console.log('FEHLER:', e.message); }
  process.exit(0);
}, 500);
else if (process.argv[2] == 'ordiotest' && ENV.ORDIO_API_KEY && !ENV.ORDIO_AUTH_HEADER) ordioHeaderSuchen().then(t => { if (!t) { console.log('\nKeine Variante hat funktioniert. Stimmt der Schlüssel?'); process.exit(1); } console.log(`\nFunktioniert! Bitte in /etc/crew.env ergänzen:\nORDIO_AUTH_HEADER=${t[0]}\nORDIO_AUTH_PREFIX=${t[1]}\nDanach: systemctl restart crew`); process.exit(0); });
else if (process.argv[2] == 'ordiotest') ordioSync().then(r => { console.log(JSON.stringify(r, null, 1)); process.exit(0); }, e => { console.log('FEHLER:', e.message); process.exit(1); });

// 3 Stunden vor der Schicht an offene Kurse erinnern
const berlin = ts => { const t = new Date(ts), b = new Date(t.toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); return t.getTime() - b.getTime(); };
const vortag18 = ts => { const d = new Date(new Date(ts).toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); d.setDate(d.getDate() - 1); d.setHours(18, 0, 0, 0); return d.getTime() + berlin(ts); };
const uhrB = ts => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const tagB = ts => new Date(ts).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Europe/Berlin' });
const ruhig = ts => { const h = +new Date(ts).toLocaleString('de-DE', { hour: 'numeric', hour12: false, timeZone: 'Europe/Berlin' }); return h >= 22 || h < 8; };
async function schichtErinnerung() {
  try {
    const jetzt = Date.now(), M = model(), fenster = 12 * 60e3;
    for (const sch of q('SELECT * FROM schichten WHERE pid IS NOT NULL AND start>? AND start<=?', jetzt, jetzt + 30 * 3600e3)) {
      const p = M.leute.find(x => x.id == sch.pid); if (!p || p.status != 'aktiv' || p.rolle == 'coo') continue;
      const pr = prefs(q1('SELECT id,prefs FROM people WHERE id=?', p.id)), wo = `${sch.ort}${sch.position ? ', ' + sch.position : ''}`;
      const offen = M.zug(p).filter(c => M.st(p, c) != 'ok'), kursT = offen.length ? ` Du hast noch ${offen.length == 1 ? 'einen offenen Kurs' : offen.length + ' offene Kurse'}: ${offen.slice(0, 3).map(c => esc(c.titel)).join(', ')}. Am besten erledigst du ${offen.length == 1 ? 'ihn' : 'sie'} vorher.` : '';
      const zielS = pr.vorlauf == 'vortag' ? vortag18(sch.start) : sch.start - (+pr.vorlauf || 180) * 60e3, zielK = sch.start - 24 * 3600e3;
      const faellig = t => t <= jetzt && t > jetzt - fenster && !(pr.ruhe && ruhig(jetzt) && pr.vorlauf != 'vortag');
      const zusammen = pr.schicht && Math.abs(zielS - zielK) < fenster;
      if (pr.schicht && faellig(zielS)) {
        const k = pr.kanal || 'push', heute = new Date(sch.start).toDateString() == new Date(jetzt).toDateString();
        await notify(p, 'sch|' + sch.pid + '|' + sch.start, `Schicht ${pr.vorlauf == 'vortag' ? 'morgen' : heute ? 'heute' : tagB(sch.start)} um ${uhrB(sch.start)}`, `${tagB(sch.start)}, ${uhrB(sch.start)}–${uhrB(sch.ende)} Uhr, ${esc(wo)}.${zusammen ? kursT : ''}`, { mail: k != 'push' || (zusammen && offen.length && kursMail(p)), push: k != 'mail' || (zusammen && offen.length > 0), url: '/#plaene' });
      }
      if (offen.length && !zusammen && zielK <= jetzt && !ruhig(jetzt)) await notify(p, 'schicht|' + sch.pid + '|' + sch.start, `Kurs offen vor deiner Schicht ${new Date(sch.start).toDateString() == new Date(jetzt).toDateString() ? 'heute' : new Date(sch.start).toDateString() == new Date(jetzt + 864e5).toDateString() ? 'morgen' : 'am ' + tagB(sch.start)} um ${uhrB(sch.start)}`, kursT.trim(), { mail: kursMail(p), url: '/#kurs-' + offen[0].id });
    }
  } catch (e) { log('Schichterinnerung', e.message); }
}
setInterval(schichtErinnerung, 10 * 60e3); setTimeout(schichtErinnerung, 30e3);

// ---------- Nachrichten an Teams ----------
function empfaenger(me, z) {
  const orte = me.rolle == 'coo' ? (z.orte || []).filter(o => ORTE.includes(o)) : [me.ort];
  const rollen = new Set(z.rollen?.length ? z.rollen : ['gm', 'tl', 'sl']);
  const pos = new Set((z.positionen || []).map(x => String(x).toLowerCase()));
  let l = q("SELECT * FROM people WHERE status='aktiv' AND rolle!='coo'").filter(p => orte.includes(p.ort) && p.id != me.id && (p.vorab ? rollen.has('vorab') : rollen.has(p.rolle)));
  const f = z.filter || 'alle';
  if (f != 'alle' || pos.size) {
    const von = f == 'morgen' ? tagStart(1) : tagStart(0), bis = f == 'morgen' ? tagStart(2) : tagStart(1), jetzt = Date.now();
    const sch = q('SELECT * FROM schichten WHERE start>=? AND start<?', von, bis).filter(x => orte.includes(x.ort)).filter(x => f == 'jetzt' ? x.start <= jetzt && x.ende >= jetzt : f == 'frueh' ? new Date(x.start).getHours() < FRUEH_BIS : f == 'spaet' ? new Date(x.start).getHours() >= FRUEH_BIS : true).filter(x => !pos.size || pos.has(String(x.position).toLowerCase()));
    const ids = new Set(sch.map(x => x.pid)); l = l.filter(p => ids.has(p.id));
  }
  return l;
}
app.post('/api/nachricht/vorschau', auth, leit, (req, res) => { if (req.me.rolle == 'tl') return res.status(403).end(); const l = empfaenger(req.me, req.body); res.json({ n: l.length, namen: l.slice(0, 30).map(p => p.name) }); });
app.post('/api/nachricht', auth, leit, async (req, res) => {
  if (req.me.rolle == 'tl') return res.status(403).json({ err: 'Nachrichten senden dürfen COO und Standortleitungen.' });
  const b = req.body, titel = String(b.titel || '').trim().slice(0, 80), text = String(b.text || '').trim().slice(0, 2000); if (!titel || !text) return res.status(400).json({ err: 'Betreff und Text fehlen.' });
  const l = empfaenger(req.me, b); if (!l.length) return res.status(400).json({ err: 'Diese Auswahl trifft niemanden.' });
  const r = run('INSERT INTO nachrichten(von,von_name,titel,text,ziel,an,zeit) VALUES(?,?,?,?,?,?,?)', req.me.id, req.me.name, titel, text, JSON.stringify({ orte: req.me.rolle == 'coo' ? b.orte : [req.me.ort], rollen: b.rollen, filter: b.filter, positionen: b.positionen }), JSON.stringify(l.map(p => p.id)), Date.now());
  res.json({ ok: 1, n: l.length });
  for (const p of l) await notify(p, 'msg|' + r.lastInsertRowid + '|' + p.id, titel, `${esc(text).replace(/\n/g, '<br>')}<br><br><small>von ${esc(req.me.name)}</small>`, { mail: !!b.mail, url: '/#post' });
});
app.post('/api/nachricht/:id/gelesen', auth, (req, res) => { run('INSERT OR IGNORE INTO nachricht_gelesen VALUES(?,?,?)', +req.params.id, req.me.id, Date.now()); res.json({ ok: 1 }); });

// Medien nur für Angemeldete
app.get('/media/:f', auth, (req, res) => { const f = path.basename(req.params.f); const p = path.join(DATA, 'videos', f); if (!fs.existsSync(p)) return res.status(404).end(); res.set('Cache-Control', 'private, max-age=86400'); res.sendFile(p); });

// Push
app.post('/api/push', auth, (req, res) => { const s = req.body; if (!s?.endpoint) return res.status(400).end(); run('INSERT OR REPLACE INTO push_subs VALUES(?,?,?)', s.endpoint, req.me.id, JSON.stringify(s)); res.json({ ok: 1 }); });
app.put('/api/einstellungen', auth, (req, res) => {
  const b = req.body || {}, n = { schicht: !!b.schicht, vorlauf: ['60', '120', '180', '360', 'vortag'].includes(String(b.vorlauf)) ? (b.vorlauf == 'vortag' ? 'vortag' : +b.vorlauf) : 180, kanal: ['push', 'mail', 'beide'].includes(b.kanal) ? b.kanal : 'push', kursMail: b.kursMail !== false, ruhe: !!b.ruhe, tausch: b.tausch !== false };
  run('UPDATE people SET prefs=? WHERE id=?', JSON.stringify(n), req.me.id); res.json({ ok: 1, prefs: n });
});
app.post('/api/push/test', auth, async (req, res) => { await notify(req.me, null, 'Push funktioniert', 'So erfährst du künftig von neuen Kursen.', { mail: false }); res.json({ ok: 1 }); });

// ---------- Verwaltung (COO) ----------
app.post('/api/kurse/neu', auth, red, (req, res) => {
  const r = run("INSERT INTO courses(titel,tag,orte,t,fragen,praxis,status) VALUES(?,?,?,?,?,?,'entwurf')", String(req.body?.titel || '').slice(0, 120), today(), JSON.stringify(ORTE), JSON.stringify({ kurz: '', setup: '', ablauf: '', punkte: '', regeln: '', tipps: '', neu: '' }), JSON.stringify(Array.from({ length: 3 }, () => ({ f: '', a: ['', '', ''] }))), '[]');
  res.json({ id: Number(r.lastInsertRowid) });
});
app.post('/api/kurse/:id/kopie', auth, red, (req, res) => {
  const c = q1("SELECT * FROM courses WHERE id=? AND status='live'", req.params.id); if (!c) return res.status(404).end();
  const vor = q1("SELECT id FROM courses WHERE status NOT IN ('live','archiv') AND id IN (SELECT CAST(substr(k,10) AS INTEGER) FROM settings WHERE k LIKE 'ersetzt_%' AND v=?)", String(c.id)); if (vor) return res.json({ id: vor.id });
  const r = run("INSERT INTO courses(kat,titel,art,phase,tag,frist,pfrist,orte,version,t,fragen,praxis,video,vtt,dauer,transkript,quelle,quizq,quelltext,fotos,tarife,status,hinweis) SELECT kat,titel,art,phase,tag,frist,pfrist,orte,version,t,fragen,praxis,video,vtt,dauer,transkript,quelle,quizq,quelltext,fotos,tarife,'pruefen',? FROM courses WHERE id=?", 'Neue Version von „' + c.titel + '“. Lade ein neues Video hoch oder ändere nur den Text.', c.id);
  setS('ersetzt_' + r.lastInsertRowid, String(c.id)); res.json({ id: Number(r.lastInsertRowid) });
});
// Video drehen und zuschneiden (läuft im Hintergrund, Untertitel bleiben gültig)
/* Ton entfernen: Tonspur aus dem Video löschen (Bild unverändert), auch für spätere Videos des Kurses; mit an:false wieder erlauben */
app.post('/api/kurse/:id/ton', auth, red, (req, res) => {
  const c = q1('SELECT * FROM courses WHERE id=?', +req.params.id); if (!c) return res.status(404).end();
  if (req.body?.aus === false) { run('UPDATE courses SET stumm=NULL WHERE id=?', c.id); return res.json({ ok: 1 }); }
  if (!c.video) { run('UPDATE courses SET stumm=1 WHERE id=?', c.id); return res.json({ ok: 1 }); }
  if (c.vbearb == 'läuft' || ['hochgeladen', 'verarbeitung'].includes(c.status)) return res.status(409).json({ err: 'Das Video wird gerade schon verarbeitet.' });
  const src = path.join(DATA, 'videos', path.basename(c.video)); if (!fs.existsSync(src)) return res.status(404).json({ err: 'Videodatei fehlt.' });
  run("UPDATE courses SET stumm=1,vbearb='läuft' WHERE id=?", c.id); res.json({ ok: 1 });
  const out = `k${c.id}-v${Date.now()}.mp4`;
  ff(['-i', src, '-map', '0:v:0', '-c:v', 'copy', '-an', '-movflags', '+faststart', path.join(DATA, 'videos', out)])
    .then(() => { const neu = q1('SELECT video FROM courses WHERE id=?', c.id); run('UPDATE courses SET video=?,vbearb=NULL WHERE id=?', out, c.id); if (neu?.video == c.video && path.basename(c.video).startsWith(`k${c.id}-`) && !q1('SELECT 1 FROM courses WHERE video=? AND id!=?', c.video, c.id)) try { fs.unlinkSync(src); } catch {} log('Ton entfernt', c.id); })
    .catch(e => { log('Ton entfernen', e.message); run('UPDATE courses SET vbearb=? WHERE id=?', 'fehler', c.id); });
});
app.post('/api/kurse/:id/video-bearbeiten', auth, red, (req, res) => {
  const c = q1('SELECT * FROM courses WHERE id=?', +req.params.id); if (!c?.video) return res.status(404).json({ err: 'Kein Video vorhanden.' });
  if (c.vbearb == 'läuft' || ['hochgeladen', 'verarbeitung'].includes(c.status)) return res.status(409).json({ err: 'Das Video wird gerade schon verarbeitet.' });
  const src = path.join(DATA, 'videos', path.basename(c.video)); if (!fs.existsSync(src)) return res.status(404).json({ err: 'Videodatei fehlt.' });
  const rot = ((+req.body?.drehen || 0) % 360 + 360) % 360, k = req.body?.crop, f = [];
  if (rot == 90) f.push('transpose=1'); else if (rot == 270) f.push('transpose=2'); else if (rot == 180) f.push('transpose=1,transpose=1');
  if (k && [k.x, k.y, k.w, k.h].every(v => Number.isFinite(+v)) && (k.w < 0.995 || k.h < 0.995)) { const x = Math.max(0, Math.min(1, +k.x)), y = Math.max(0, Math.min(1, +k.y)), w = Math.max(0.05, Math.min(1 - x, +k.w)), h = Math.max(0.05, Math.min(1 - y, +k.h)); f.push(`crop=trunc(iw*${w.toFixed(4)}/2)*2:trunc(ih*${h.toFixed(4)}/2)*2:trunc(iw*${x.toFixed(4)}):trunc(ih*${y.toFixed(4)})`); }
  if (!f.length) return res.status(400).json({ err: 'Nichts zu ändern.' });
  f.push("scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'", 'setsar=1');
  run("UPDATE courses SET vbearb='läuft' WHERE id=?", c.id); res.json({ ok: 1 });
  const out = `k${c.id}-v${Date.now()}.mp4`;
  ff(['-i', src, '-vf', f.join(','), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-c:a', 'copy', '-movflags', '+faststart', '-metadata:s:v', 'rotate=0', path.join(DATA, 'videos', out)])
    .then(() => { const neu = q1('SELECT video FROM courses WHERE id=?', c.id); run('UPDATE courses SET video=?,vbearb=NULL WHERE id=?', out, c.id); if (neu?.video == c.video && path.basename(c.video).startsWith(`k${c.id}-`) && !q1('SELECT 1 FROM courses WHERE video=? AND id!=?', c.video, c.id)) try { fs.unlinkSync(src); } catch {} log('Video bearbeitet', c.id, f.join(',')); notify(req.me, null, 'Video fertig bearbeitet', `Das Video für „${esc(c.titel || 'Neuer Kurs')}“ ist gedreht bzw. zugeschnitten.`, { mail: false, url: '/#kurse' }); })
    .catch(e => { log('Video bearbeiten', e.message); run('UPDATE courses SET vbearb=? WHERE id=?', 'fehler', c.id); });
});
// Untertitel von Hand verschieben (zu früh/zu spät), neue Datei, damit kein alter Stand im Cache bleibt
app.post('/api/kurse/:id/untertitel-versatz', auth, red, (req, res) => {
  const c = q1('SELECT id,vtt FROM courses WHERE id=?', req.params.id), sek = Math.max(-10, Math.min(10, +req.body?.s || 0)); if (!c?.vtt || !sek) return res.status(400).json({ err: 'Keine Untertitel vorhanden.' });
  const alt = path.join(DATA, 'videos', path.basename(c.vtt)); if (!fs.existsSync(alt)) return res.status(404).json({ err: 'Untertitel-Datei fehlt.' });
  const neu = `k${c.id}-u${Date.now().toString(36)}.vtt`; fs.writeFileSync(path.join(DATA, 'videos', neu), vttSchieben(fs.readFileSync(alt, 'utf8'), sek));
  run('UPDATE courses SET vtt=? WHERE id=?', neu, c.id); if (path.basename(c.vtt) != neu) try { fs.unlinkSync(alt); } catch {}
  res.json({ ok: 1, vtt: '/media/' + neu });
});
// Fotos zu Kursen (vor allem Tarife): JPG/PNG/WebP, im Kurs als wischbares Karussell
const KF_DIR = path.join(DATA, 'kursfotos'); fs.mkdirSync(KF_DIR, { recursive: true });
const KF_RE = /^k(\d+)-[a-z0-9]+\.(jpg|png|webp)$/;
app.post('/api/kurse/:id/foto', auth, red, (req, res) => {
  const id = +req.params.id, c = q1('SELECT id,fotos FROM courses WHERE id=?', id); if (!c) return res.status(404).end();
  if (J(c.fotos, []).length >= 12) return res.status(400).json({ err: 'Höchstens 12 Fotos pro Kurs.' });
  const chunks = []; let n = 0; req.on('data', d => { n += d.length; if (n < 12e6) chunks.push(d); }); req.on('end', () => {
    if (n >= 12e6) return res.status(413).json({ err: 'Das Foto ist zu groß.' });
    const b = Buffer.concat(chunks), ext = b[0] == 0xff && b[1] == 0xd8 ? 'jpg' : b[0] == 0x89 && b[1] == 0x50 ? 'png' : b.slice(8, 12).toString() == 'WEBP' ? 'webp' : null;
    if (!ext) return res.status(400).json({ err: 'Bitte ein JPG-, PNG- oder WebP-Foto.' });
    const name = `k${id}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.${ext}`; fs.writeFileSync(path.join(KF_DIR, name), b);
    const l = J(q1('SELECT fotos FROM courses WHERE id=?', id).fotos, []).concat(name); run('UPDATE courses SET fotos=? WHERE id=?', JSON.stringify(l), id); res.json({ ok: 1, fotos: l });
  });
});
app.delete('/api/kurse/:id/foto/:name', auth, red, (req, res) => {
  const id = +req.params.id, c = q1('SELECT fotos FROM courses WHERE id=?', id); if (!c) return res.status(404).end();
  const l = J(c.fotos, []).filter(f => f != req.params.name); run('UPDATE courses SET fotos=? WHERE id=?', JSON.stringify(l), id);
  /* Datei nur löschen, wenn kein anderer Kurs (z. B. eine Version) sie noch nutzt */
  if (KF_RE.test(req.params.name) && !q("SELECT 1 FROM courses WHERE fotos LIKE ?", '%"' + req.params.name + '"%').length) fs.rmSync(path.join(KF_DIR, req.params.name), { force: true });
  res.json({ ok: 1, fotos: l });
});
app.post('/api/kurse/:id/fotos/reihenfolge', auth, red, (req, res) => {
  const id = +req.params.id, c = q1('SELECT fotos FROM courses WHERE id=?', id); if (!c) return res.status(404).end();
  const alt = J(c.fotos, []), neu = (req.body?.fotos || []).filter(f => alt.includes(f)); if (neu.length != alt.length) return res.status(400).json({ err: 'Reihenfolge passt nicht.' });
  run('UPDATE courses SET fotos=? WHERE id=?', JSON.stringify(neu), id); res.json({ ok: 1, fotos: neu });
});
app.get('/api/kursfoto/:name', auth, (req, res) => {
  const m = KF_RE.exec(req.params.name || ''); if (!m) return res.status(404).end();
  const id = +m[1]; if (!(istRed(req.me) || darfSehen(req.me, id) || q("SELECT 1 FROM courses WHERE status='live' AND kat='tarif' AND fotos LIKE ?", '%"' + req.params.name + '"%').length)) return res.status(404).end();
  const f = path.join(KF_DIR, req.params.name); if (!fs.existsSync(f)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=604800').sendFile(f);
});
// Einmalig: Tarif-Kurse Kindergeburtstag als Entwurf anlegen (Inhalt aus inhalte/tarife-kindergeburtstag.json, Fotos aus inhalte/tarife)
if (!getS('seed_tarife_kg1', 0)) { try {
  const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'inhalte', 'tarife-kindergeburtstag.json'), 'utf8'));
  for (const [id, name, wert] of D.werte) if (!q1('SELECT 1 FROM werte WHERE id=?', id)) run('INSERT INTO werte(id,name,wert) VALUES(?,?,?)', id, name, wert);
  for (const k of D.kurse) {
    if (q1("SELECT 1 FROM courses WHERE titel=? AND status!='archiv'", k.titel)) continue;
    const r = run("INSERT INTO courses(kat,titel,art,phase,tag,frist,pfrist,orte,version,t,fragen,praxis,tarife,status,hinweis) VALUES('tarif',?,'info',0,?,7,21,?,1,?,?,'[]',?,'entwurf',?)", k.titel, today(), JSON.stringify(ORTE), JSON.stringify(k.t), JSON.stringify(k.fragen), JSON.stringify(k.tarife || []), D.hinweis);
    const id = r.lastInsertRowid, quelle = path.join(__dirname, 'inhalte', 'tarife', k.foto || '');
    if (k.foto && fs.existsSync(quelle)) { const name = `k${id}-${Date.now().toString(36)}s.jpg`; fs.copyFileSync(quelle, path.join(KF_DIR, name)); run('UPDATE courses SET fotos=? WHERE id=?', JSON.stringify([name]), id); }
  }
  kursNummern(); setS('seed_tarife_kg1', 1);
} catch (e) { log('Tarif-Kurse anlegen', e.message); } }
// ---------- Tür (DoorBird über die Türbrücke, public/tools/tuer/) ----------
// Ein kleines Gerät am Standort meldet das Klingeln und holt Öffnungen hier ab (Schlüssel TUER_KEY in /etc/crew.env).
// Öffnen nur kurz nach dem Klingeln, nur mit Schicht am Standort (±30 Min.), Standortleitung oder COO; jede Öffnung wird protokolliert.
// Einstellung tuer_frei: Standorte, an denen Game Master freigeschaltet sind. Sonst Testbetrieb: Push und Öffnen nur für den COO.
db.exec('CREATE TABLE IF NOT EXISTS tuer_log(id INTEGER PRIMARY KEY AUTOINCREMENT,ts INTEGER,ort TEXT,art TEXT,pid TEXT,ok INTEGER,info TEXT)');
const TUER_MS = 3 * 60e3, tuer = {}, tuerO = o => tuer[o] ||= { gesehen: 0, klingel: 0, bild: null, befehl: null, wartet: null };
const tuerFrei = o => getS('tuer_frei', []).includes(o), tuerDa = o => Date.now() - (tuer[o]?.gesehen || 0) < 45e3 || !!tuer[o]?.wartet;
const imDienst = (pid, o) => !!q1('SELECT 1 FROM schichten WHERE pid=? AND ort=? AND start<? AND ende>?', String(pid), o, Date.now() + 30 * 60e3, Date.now() - 30 * 60e3);
const tuerDarf = (p, o) => p.rolle == 'coo' || (tuerFrei(o) && ((p.rolle == 'sl' && p.ort == o) || imDienst(p.id, o)));
const tuerOrte = p => ORTE.filter(o => (tuer[o]?.gesehen || q1('SELECT 1 FROM tuer_log WHERE ort=? LIMIT 1', o)) && (p.rolle == 'coo' || (tuerFrei(o) && ['gm', 'tl', 'sl'].includes(p.rolle) && (p.ort == o || imDienst(p.id, o)))));
const tuerKey = (req, res, next) => {
  const a = Buffer.from(String(req.get('x-key') || '')), b = Buffer.from(String(ENV.TUER_KEY || ''));
  if (b.length < 16 || a.length != b.length || !crypto.timingSafeEqual(a, b)) return res.status(403).json({ err: 'Falscher Schlüssel' });
  let o = ''; try { o = decodeURIComponent(req.get('x-ort') || ''); } catch {} if (!ORTE.includes(o)) return res.status(400).json({ err: 'Unbekannter Standort' });
  req.tort = o; tuerO(o).gesehen = Date.now(); next();
};
app.post('/api/tuer/hallo', tuerKey, (req, res) => res.json({ ok: 1 }));
app.post('/api/tuer/klingel', tuerKey, (req, res) => {
  res.json({ ok: 1 }); const o = req.tort, t = tuerO(o), jetzt = Date.now(), neu = jetzt - t.klingel > 20e3; t.klingel = jetzt; if (!neu) return; t.bild = null;
  run('INSERT INTO tuer_log(ts,ort,art) VALUES(?,?,?)', jetzt, o, 'klingel');
  let ids = tuerFrei(o) ? [...new Set(q('SELECT pid FROM schichten WHERE pid IS NOT NULL AND ort=? AND start<? AND ende>?', o, jetzt + 30 * 60e3, jetzt - 30 * 60e3).map(x => x.pid))] : q("SELECT id FROM people WHERE status='aktiv' AND rolle='coo' AND COALESCE(demo,0)=0").map(x => x.id);
  if (!ids.length) ids = q("SELECT id FROM people WHERE status='aktiv' AND rolle='sl' AND ort=? AND COALESCE(demo,0)=0", o).map(x => x.id);   /* niemand im Dienst: Standortleitung */
  for (const id of ids) { const p = q1("SELECT * FROM people WHERE id=? AND status='aktiv'", id); if (p) notify(p, 'tuer|' + jetzt + '|' + p.id, '🔔 Es klingelt', esc(o + ': Antippen, um die Tür zu öffnen.'), { mail: false, url: '/#tuer', force: true, ttl: 180 }).catch(() => {}); }
  log('Tür: Klingeln', o, ids.length, 'benachrichtigt');
});
app.post('/api/tuer/bild', tuerKey, express.raw({ type: 'image/jpeg', limit: '1mb' }), (req, res) => {   /* nur im Arbeitsspeicher, nach 3 Minuten weg */
  const t = tuerO(req.tort), b = req.body; if (Buffer.isBuffer(b) && b[0] == 0xff && b[1] == 0xd8) { t.bild = b; setTimeout(() => { if (t.bild === b) t.bild = null; }, TUER_MS).unref(); } res.json({ ok: 1 });
});
app.get('/api/tuer/warten', tuerKey, (req, res) => {
  const t = tuerO(req.tort); if (t.wartet) t.wartet({}); let zu = false;
  const ab = d => { if (zu) return; zu = true; clearTimeout(uhr); if (t.wartet === ab) t.wartet = null; t.gesehen = Date.now(); res.json(d); }, uhr = setTimeout(() => ab({}), 25e3);
  res.on('close', () => { if (!zu) { zu = true; clearTimeout(uhr); if (t.wartet === ab) t.wartet = null; } }); t.wartet = ab;
});
app.post('/api/tuer/ergebnis', tuerKey, (req, res) => { const t = tuerO(req.tort); if (t.befehl && t.befehl.id === req.body?.id) t.befehl.fertig(!!req.body.ok, String(req.body.info || '').slice(0, 160)); res.json({ ok: 1 }); });
app.post('/api/tuer/oeffnen', auth, async (req, res) => {
  const o = String(req.body?.ort || ''), p = req.me; if (!ORTE.includes(o)) return res.status(400).json({ err: 'Unbekannter Standort' });
  if (!tuerDarf(p, o)) return res.status(403).json({ err: 'Öffnen geht nur, wenn du gerade an diesem Standort Schicht hast.' });
  const t = tuerO(o); if (Date.now() - t.klingel > TUER_MS) return res.status(409).json({ err: 'Das Klingeln ist zu lange her. Bitte noch einmal klingeln lassen.' });
  if (t.befehl) return res.status(409).json({ err: 'Die Tür wird gerade schon geöffnet.' });
  for (let i = 0; i < 30 && !t.wartet; i++) await new Promise(f => setTimeout(f, 100));   /* kurze Lücke zwischen zwei Abfragen der Brücke */
  if (t.befehl) return res.status(409).json({ err: 'Die Tür wird gerade schon geöffnet.' });
  if (!t.wartet) return res.status(503).json({ err: 'Das Gerät am Standort ist nicht erreichbar. Bitte von Hand öffnen.' });
  const id = crypto.randomUUID(), r = await new Promise(f => { const uhr = setTimeout(() => f([false, 'Keine Bestätigung vom Standort. Bitte an der Tür nachsehen.']), 10e3); t.befehl = { id, fertig: (ok, info) => { clearTimeout(uhr); f([ok, info]); } }; t.wartet({ id }); });
  t.befehl = null; run('INSERT INTO tuer_log(ts,ort,art,pid,ok,info) VALUES(?,?,?,?,?,?)', Date.now(), o, 'oeffnen', p.id, r[0] ? 1 : 0, r[1] || null); log('Tür: Öffnen', o, p.name, r[0] ? 'ok' : r[1]);
  r[0] ? res.json({ ok: 1 }) : res.status(502).json({ err: r[1] || 'Öffnen hat nicht geklappt.' });
});
app.get('/api/tuer', auth, (req, res) => res.set('cache-control', 'no-store').json({ orte: tuerOrte(req.me).map(o => { const t = tuerO(o), sieht = req.me.rolle == 'coo' || (req.me.rolle == 'sl' && req.me.ort == o), rest = Math.max(0, t.klingel + TUER_MS - Date.now());
  return { ort: o, da: tuerDa(o), rest, klingel: t.klingel || null, bild: !!t.bild && rest > 0 && tuerDarf(req.me, o), darf: tuerDarf(req.me, o), frei: tuerFrei(o),
    log: sieht || rest > 0 ? q('SELECT l.ts,l.art,l.ok,l.info,p.name FROM tuer_log l LEFT JOIN people p ON p.id=l.pid WHERE l.ort=?' + (sieht ? '' : ' AND l.ts>' + (t.klingel - 1)) + ' ORDER BY l.id DESC LIMIT 20', o) : [] }; }) }));
app.get('/api/tuer/bild/:ort', auth, (req, res) => { const o = req.params.ort, t = tuer[o]; if (!t?.bild || !tuerDarf(req.me, o) || Date.now() - t.klingel > TUER_MS) return res.status(404).end(); res.set({ 'content-type': 'image/jpeg', 'cache-control': 'no-store' }).send(t.bild); });
app.post('/api/tuer/freigabe', auth, (req, res) => { if (req.me.rolle != 'coo') return res.status(403).end(); const o = String(req.body?.ort || ''); if (!ORTE.includes(o)) return res.status(400).end(); setS('tuer_frei', getS('tuer_frei', []).filter(x => x != o).concat(req.body.an ? [o] : [])); res.json({ ok: 1 }); });
setInterval(() => run('DELETE FROM tuer_log WHERE ts<?', Date.now() - 90 * 864e5), 24 * 36e5).unref();   /* Protokoll: 90 Tage */
// Einmalig (Phil, 21.12.2026): alle bisherigen Meldungen waren Tests, News-Ticker leeren
if (!getS('ticker_leer1', 0)) { try { run('DELETE FROM ticker_an'); run('DELETE FROM ticker'); setS('ticker_leer1', 1); } catch (e) { log('Ticker leeren', e.message); } }
// Einmalig (Phil, 19.12.2026): Vor dem Start 1 Woche, Beginner 1 Woche (danach 1 Woche Abschluss → eigene Game Shows nach 3 Wochen)
if (!getS('phasen_dauer2', 0)) { try { const ph = getS('phasen', []), v = ph.findIndex(x => x.vor), b = ph.findIndex(x => !x.vor); if (v >= 0) ph[v].tage = 7; if (b >= 0) ph[b].tage = 7; if (ph.length) setS('phasen', ph); setS('phasen_dauer2', 1); } catch (e) { log('Phasen-Dauer', e.message); } }
// Einmalig: Kindergeburtstag Basic → Premium → All-inclusive bauen aufeinander auf; Inklusivleistungen und Vorbereitungen vollständig ausgeschrieben
// (Text und Quiz aus inhalte/tarife-kindergeburtstag.json; Status, Video, Fotos und Verknüpfungen bleiben). Fehlt ein Kurs, wird er als Entwurf angelegt.
if (!getS('tarif_kumuliert1', 0)) { try {
  const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'inhalte', 'tarife-kindergeburtstag.json'), 'utf8'));
  for (const k of D.kurse) {
    const stufe = k.titel.split(' ').pop(), da = q("SELECT id,t FROM courses WHERE kat='tarif' AND status!='archiv' AND titel LIKE '%Kindergeburtstag%'").filter(c => q1('SELECT titel FROM courses WHERE id=?', c.id).titel.trim().endsWith(stufe));
    if (da.length) for (const c of da) run('UPDATE courses SET t=?,fragen=? WHERE id=?', JSON.stringify({ ...J(c.t, {}), ...k.t }), JSON.stringify(k.fragen), c.id);
    else run("INSERT INTO courses(kat,titel,art,phase,tag,frist,pfrist,orte,version,t,fragen,praxis,tarife,status,hinweis) VALUES('tarif',?,'info',0,?,7,21,?,1,?,?,'[]',?,'entwurf',?)", k.titel, today(), JSON.stringify(ORTE), JSON.stringify(k.t), JSON.stringify(k.fragen), JSON.stringify(k.tarife || []), D.hinweis);
  }
  kursNummern(); setS('tarif_kumuliert1', 1);
} catch (e) { log('Tarife aufeinander aufbauend', e.message); } }
// Einmalig: Bei Tarifen werden nie Preise angezeigt – Preis-Sätze aus bestehenden Tarif-Kursen entfernen, ungenutzte Preis-Kürzel löschen
if (!getS('tarif_ohne_preis1', 0)) { try {
  for (const c of q("SELECT id,t FROM courses WHERE kat='tarif'")) { const t = J(c.t, {}), k = String(t.kurz || ''), n = k.replace(/ ?Pro Kind: Mo–Do \{\{kg_\w+\}\}, Fr–So \{\{kg_\w+\}\}\./g, ''); if (n != k) { t.kurz = n; run('UPDATE courses SET t=? WHERE id=?', JSON.stringify(t), c.id); } }
  for (const w of q("SELECT id FROM werte WHERE id LIKE 'kg\\_%' ESCAPE '\\'")) if (!q("SELECT 1 FROM courses WHERE t LIKE ? OR fragen LIKE ?", '%{{' + w.id + '}}%', '%{{' + w.id + '}}%').length) run('DELETE FROM werte WHERE id=?', w.id);
  setS('tarif_ohne_preis1', 1);
} catch (e) { log('Tarif-Preise entfernen', e.message); } }
// Einmalig: Tarif-Kurse ohne Vortext „Tarif: “ (die Kategorie zeigt ein Tag „Tarif“)
if (!getS('tarif_titel1', 0)) { try { run("UPDATE courses SET titel=substr(titel,8) WHERE kat='tarif' AND titel LIKE 'Tarif: %'"); setS('tarif_titel1', 1); } catch (e) { log('Tarif-Titel', e.message); } }
// Einmalig: Tarifnamen aus dem neuen Buchungssystem (Playground) an die Kindergeburtstag-Kurse hängen
if (!getS('tarif_namen_playground1', 0)) { try {
  const NEU = { Basic: ['Kinder- & Teenagergeburtstag', 'Kindergeburtstag'], Premium: ['Kinder- & Teenagergeburtstag | Premium', 'Kindergeburtstag Premium'], 'All-inclusive': ['Kinder- & Teenagergeburtstag | All-inclusive', 'Kindergeburtstag All-inclusive'] };
  for (const c of q("SELECT id,titel,tarife FROM courses WHERE kat='tarif' AND status!='archiv' AND titel LIKE '%Kindergeburtstag%'")) { const t = Object.keys(NEU).find(x => String(c.titel).trim().endsWith(x)); if (!t) continue; const l = J(c.tarife, []), dazu = NEU[t].filter(n => !l.some(x => tarifNorm(x) == tarifNorm(n))); if (dazu.length) run('UPDATE courses SET tarife=? WHERE id=?', JSON.stringify(l.concat(dazu)), c.id); }
  setS('tarif_namen_playground1', 1);
} catch (e) { log('Tarifnamen Playground', e.message); } }
// Einmalig: Premium ist im Buchungstool ein Upgrade-Artikel, kein eigener Tarif → Premium-Kurs damit verknüpfen (Entwurf und veröffentlicht)
if (!getS('tarif_premium_upgrade1', 0)) { try {
  for (const c of q("SELECT id,tarife FROM courses WHERE kat='tarif' AND status!='archiv' AND titel LIKE '%Kindergeburtstag Premium%'")) if (!J(c.tarife, []).length) run('UPDATE courses SET tarife=? WHERE id=?', JSON.stringify(['Upgrade: Kindergeburtstag - Premium']), c.id);
  setS('tarif_premium_upgrade1', 1);
} catch (e) { log('Premium-Upgrade verknüpfen', e.message); } }
// ---------- Buchungen aus dem Slotplan-Tool (crew-slotplan-sync.gs): welche Gruppe mit welchem Tarif bei welchem Game Master ----------
// Übertragen werden nur Zeit, Personenzahl, Tarif, Zusatzartikel und die Vornamen der eingeteilten Game Master – keine Kundendaten.
db.exec('CREATE TABLE IF NOT EXISTS buchungen(ref TEXT PRIMARY KEY,ort TEXT,tag TEXT,start INTEGER,ende INTEGER,tn INTEGER,tarif TEXT,artikel TEXT,gm TEXT,upd INTEGER)');
try { db.exec('ALTER TABLE buchungen ADD COLUMN gm_ordio TEXT'); } catch {}  /* [{name, ordio_id}] aus dem Slotplan */
db.exec('CREATE INDEX IF NOT EXISTS buchungen_start ON buchungen(start)');
const SLOT_ORT = s => { const k = String(s || '').toLowerCase(); return /kreuzberg|berlin/.test(k) ? 'Berlin' : /d(ü|ue|u)sseldorf/.test(k) ? 'Düsseldorf' : /m(ü|ue|u)nchen|munich/.test(k) ? 'München' : /hamburg/.test(k) ? 'Hamburg' : null; };
app.post('/api/slotplan-sync', express.json({ limit: '5mb' }), (req, res) => {
  const t = String(req.get('x-token') || '').trim(); if (!t || ![ENV.HR_TOKEN, ENV.SCHICHT_TOKEN].filter(Boolean).includes(t)) return res.status(403).json({ err: 'Falscher Schlüssel' });
  let n = 0; const tage = Array.isArray(req.body?.tage) ? req.body.tage : [];
  for (const d of tage) {
    const ort = SLOT_ORT(d.standort), m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(d.datum || '')); if (!ort || !m) continue;
    const tag = `${m[3]}-${m[2]}-${m[1]}`; run('DELETE FROM buchungen WHERE ort=? AND tag=?', ort, tag);
    for (const b of (d.buchungen || []).slice(0, 300)) {
      const ref = String(b.ref || '').slice(0, 60); if (!ref || !(+b.start)) continue;
      const gmo = (Array.isArray(b.gm_ordio) ? b.gm_ordio : []).map(x => ({ name: String(x?.name || '').trim().slice(0, 60), ordio_id: String(x?.ordio_id ?? '').trim().slice(0, 40) })).filter(x => x.name || x.ordio_id).slice(0, 10);
      run('INSERT OR REPLACE INTO buchungen(ref,ort,tag,start,ende,tn,tarif,artikel,gm,upd,gm_ordio) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ref, ort, tag, +b.start, +b.ende || +b.start, Math.max(0, +b.tn || 0), String(b.tarif || '').slice(0, 120), JSON.stringify((b.artikel || []).map(x => String(x).slice(0, 120)).slice(0, 30)), JSON.stringify((b.gm || []).map(x => String(x).trim().slice(0, 60)).filter(x => x && !/^_+$/.test(x)).slice(0, 10)), Date.now(), JSON.stringify(gmo)); n++;
    }
  }
  run('DELETE FROM buchungen WHERE ende<?', Date.now() - 14 * 864e5);
  setS('slotplan_sync', { zeit: new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }), n }); res.json({ ok: 1, n });
});
const gmName = x => String(x || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\s-]/gu, ' ').trim();
/* Gruppen einer Schicht. Vorrang: Ordio-Mitarbeiter-ID aus dem Slotplan (gm_ordio) = oeid der Schicht bzw. ordio_id der Person,
   gleicher Standort und Tag, Gruppe vollständig innerhalb der Schicht. Nur Buchungen ohne jede ID: Rückfall auf Vor- oder Rufname. */
const tagBerlin = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
function schichtBuchungen(p, s) {
  if (!p || !s) return []; const namen = new Set([gmName(String(p.name || '').split(' ')[0]), gmName(rufnameVon(p)), gmName(p.name)].filter(Boolean));
  const ids = new Set([s.oeid, p.ordio_id ?? q1('SELECT ordio_id FROM people WHERE id=?', p.id)?.ordio_id].filter(Boolean).map(String)), tag = tagBerlin(s.start);
  return q('SELECT * FROM buchungen WHERE ort=? AND tag=? AND start>=? AND start<?', s.ort, tag, s.start - 30 * 6e4, s.ende).filter(b => {
    const nameOk = g => namen.has(gmName(g)) || namen.has(gmName(g).split(' ')[0]), go = J(b.gm_ordio, []), drin = b.start >= s.start && (b.ende || b.start) <= s.ende;
    if (!go.length) return J(b.gm, []).some(nameOk);   /* alter Slotplan ohne IDs */
    return go.some(x => x.ordio_id ? drin && ids.has(String(x.ordio_id)) : nameOk(x.name));   /* ohne eindeutige ID: Name als Rückfall */
  }).sort((a, b) => a.start - b.start)
    .map(b => { const art = J(b.artikel, []); return { start: b.start, ende: b.ende, tn: b.tn, tarif: b.tarif, kurs: kursZuTarif(b.tarif, art) }; }).filter(b => b.kurs);  /* nur Tarife mit Kurs */
}
app.get('/api/tarif-kurs', auth, (req, res) => res.json({ id: kursZuTarif(req.query.name, String(req.query.artikel || '').split('|').filter(Boolean)) }));
app.get('/api/kurse/:id', auth, red, (req, res) => { const c = course(q1('SELECT * FROM courses WHERE id=?', req.params.id)); if (!c) return res.status(404).end(); res.json({ ...c, platz: warteplatz(c.id), ersetzt: +getS('ersetzt_' + c.id, 0) || null, video: c.video ? '/media/' + c.video : null, vtt: c.vtt ? '/media/' + c.vtt : null }); });
app.post('/api/kurse/:id/video', auth, red, (req, res) => {
  const id = +req.params.id, c = q1('SELECT * FROM courses WHERE id=?', id); if (!c) return res.status(404).end();
  let bb; try { bb = Busboy({ headers: req.headers, limits: { fileSize: 2e9, files: 1 } }); } catch { return res.status(400).json({ err: 'Kein Video.' }); }
  let saved = null, zu = false;
  bb.on('file', (n, file, info) => { if (!istVideo(info)) { file.resume(); return; } saved = `k${id}-${Date.now()}${path.extname(info.filename || '.mp4').slice(0, 6)}`; file.on('limit', () => zu = true); file.pipe(fs.createWriteStream(path.join(DATA, 'raw', saved))); });
  bb.on('close', () => {
    if (!saved || zu) return res.status(400).json({ err: zu ? 'Das Video ist größer als 2 GB.' : 'Bitte eine Videodatei auswählen.' });
    /* Tarif mit fertigem Text: das Video wird nur angehängt (keine KI, Text und Status bleiben) */
    if (nurVideo(course(c))) setS('vorstatus_' + id, c.status == 'hochgeladen' || c.status == 'verarbeitung' ? getS('vorstatus_' + id, 'pruefen') : c.status);
    run("UPDATE courses SET video=?,status='hochgeladen',hinweis='Wartet auf Verarbeitung …',vtt=NULL,transkript=NULL WHERE id=?", saved, id); setFS(id, 'warten'); enqueue(id); res.json({ ok: 1 });
  });
  req.pipe(bb);
});
const quelleSetzen = (id, b) => { if (b.quelle === undefined) return; const qu = ['text', 'beide', 'offen'].includes(b.quelle) ? b.quelle : 'video'; run('UPDATE courses SET quelle=?,quizq=?,quelltext=? WHERE id=?', qu, ['text', 'beide'].includes(b.quizq) ? b.quizq : 'video', String(b.quelltext ?? b.text ?? '').slice(0, 60000), id); if (qu != 'offen' && wartetWahl(id)) kiNachholen(id); };
// Video ist fertig, Anleitung und Quiz warteten auf die Wahl „nur Video / zusätzlich Text“: jetzt im Hintergrund erstellen
function wartetWahl(id) { return /^Wartet auf deine Wahl/.test(q1('SELECT hinweis FROM courses WHERE id=?', id)?.hinweis || ''); }
function kiNachholen(id) {
  setFS(id, 'anleitung'); run("UPDATE courses SET status='verarbeitung',hinweis='Anleitung, Quiz und Praxispunkte werden erstellt …' WHERE id=?", id);
  kursErstellen(id).then(() => setFS(id, null)).catch(e => { log('KI-Fehler', id, e.message); setFS(id, null); run("UPDATE courses SET status='pruefen',hinweis=? WHERE id=?", 'Die KI konnte nichts erstellen (' + e.message + '). Bitte „Anleitung und Quiz erstellen“ antippen oder die Felder selbst ausfüllen.', id); });
}
app.post('/api/kurse/:id/ki', auth, red, async (req, res) => {
  const id = +req.params.id, c = q1('SELECT * FROM courses WHERE id=?', id), b = req.body || {}; if (!c) return res.status(404).end();
  quelleSetzen(id, b);
  try { await kursErstellen(id); res.json({ ok: 1 }); }
  catch (e) { res.status(502).json({ err: 'Die KI hat nicht geantwortet: ' + e.message }); }
});
app.put('/api/kurse/:id', auth, red, (req, res) => {
  const id = +req.params.id, alt = course(q1('SELECT * FROM courses WHERE id=?', id)), b = req.body; if (!alt) return res.status(404).end();
  const ORTOK = (b.orte || []).filter(o => ORTE.includes(o));
  if (b.nr !== undefined && String(b.nr || '').trim().toUpperCase() != (alt.nr || '')) {
    // Kursnummer von Hand: eindeutig, leer = wieder automatisch
    const nr = String(b.nr || '').trim().toUpperCase().replace(/\s+/g, '-').slice(0, 20), vorg = +getS('ersetzt_' + id, 0), ids = [id, vorg].filter(Boolean);
    if (nr && !/^[A-Z0-9][A-Z0-9._-]*$/.test(nr)) return res.status(400).json({ err: 'Die Kursnummer darf nur Buchstaben, Ziffern, Punkt und Bindestrich enthalten.' });
    const belegt = nr && q("SELECT id,titel,status FROM courses WHERE nr=? AND status!='archiv'", nr).find(x => !ids.includes(x.id) && !ids.includes(+getS('ersetzt_' + x.id, 0)));
    if (belegt) return res.status(400).json({ err: `Die Nummer ${nr} hat schon „${belegt.titel || 'ein Entwurf'}“.` });
    for (const i of ids) run('UPDATE courses SET nr=?,nr_manuell=? WHERE id=?', nr || null, nr ? 1 : null, i);
    if (!nr) kursNummern();
  }
  run('UPDATE courses SET kat=?,buzzer=? WHERE id=?', KATS[b.kat] ? b.kat : null, b.kat == 'spiel' && b.buzzer ? 1 : null, id); /* ohne Wahl entscheidet die KI */ quelleSetzen(id, b);
  run('UPDATE courses SET titel=?,art=?,phase=?,frist=?,pfrist=?,orte=?,t=?,fragen=?,praxis=? WHERE id=?', String(b.titel || '').slice(0, 120), b.art == 'training' ? 'training' : 'info', Math.max(0, +b.phase || 0), Math.max(1, +b.frist || 7), Math.max(1, +b.pfrist || 21), JSON.stringify(ORTOK), JSON.stringify(b.t || {}), JSON.stringify((b.fragen || []).slice(0, 5).filter((f, i, l) => i < 3 || (f.f || '').trim() || (f.a || []).some(x => String(x || '').trim()))), JSON.stringify((b.praxis || []).filter(Boolean)), id);
  if (Array.isArray(b.tarife)) run('UPDATE courses SET tarife=? WHERE id=?', JSON.stringify([...new Set(b.tarife.map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean))].slice(0, 20)), id);
  if (!b.veroeffentlichen) return res.json({ ok: 1 });
  { const c0 = course(q1('SELECT * FROM courses WHERE id=?', id)), sauber = Object.fromEntries(Object.entries(c0.t || {}).map(([k, v]) => [k, String(v || '').split('\n').filter(z => !/^\s*[-•*]?\s*\[FEHLT\]/i.test(z)).join('\n').trim()])); run('UPDATE courses SET t=? WHERE id=?', JSON.stringify(sauber), id); }
  const c = course(q1('SELECT * FROM courses WHERE id=?', id)), fehler = JSON.stringify([c.titel, c.fragen, c.praxis]).includes('[FEHLT]') ? 'Im Titel, in den Quizfragen oder Praxispunkten steht noch [FEHLT].' : !c.kat ? 'Bitte wählen: Spiel, Prozess oder Tarif.' : !c.titel ? 'Der Titel fehlt.' : !ORTOK.length ? 'Wähle mindestens einen Standort.' : c.fragen.length < 3 || c.fragen.length > 5 ? 'Das Quiz braucht 3 bis 5 Fragen.' : c.fragen.some(f => !f.f || f.a.some(x => !x)) ? 'Jede Frage braucht drei Antworten.' : c.art == 'training' && !c.praxis.length ? 'Ein Training braucht Praxispunkte.' : ['hochgeladen', 'verarbeitung'].includes(c.status) ? 'Das Video wird noch verarbeitet.' : null;
  if (fehler) return res.status(400).json({ err: fehler });
  const ersetzt = b.ersetzt ? course(q1("SELECT * FROM courses WHERE id=? AND status='live'", +b.ersetzt)) : null;
  if (ersetzt && b.modus == 'still') {
    // Korrektur ohne neue Version: Inhalt in den bestehenden Kurs übernehmen, niemand muss etwas neu machen
    run('UPDATE courses SET titel=?,kat=?,art=?,phase=?,frist=?,pfrist=?,orte=?,t=?,fragen=?,praxis=?,video=?,vtt=?,dauer=?,transkript=? WHERE id=?', c.titel, c.kat, c.art, c.phase, c.frist, c.pfrist, JSON.stringify(c.orte), JSON.stringify(c.t), JSON.stringify(c.fragen), JSON.stringify(c.praxis), c.video, c.vtt, c.dauer, c.transkript, ersetzt.id);
    run('DELETE FROM courses WHERE id=?', id); run("DELETE FROM settings WHERE k=?", 'ersetzt_' + id);
    return res.json({ ok: 1, id: ersetzt.id, still: 1 });
  }
  if (ersetzt) {
    // neue Version übernimmt Fortschritt der alten
    run("UPDATE courses SET status='archiv' WHERE id=?", ersetzt.id);
    run('UPDATE courses SET version=?,tag=? WHERE id=?', ersetzt.version + 1, b.modus == 'alle' && !c.phase ? today() : ersetzt.tag, id);
    const hat = q('SELECT pid FROM progress WHERE cid=? AND quiz IS NOT NULL', ersetzt.id).map(r => r.pid);
    if (b.modus == 'alle') for (const pid of hat) run('INSERT OR REPLACE INTO progress(pid,cid,views,vers,neuab) VALUES(?,?,0,0,?)', pid, id, today());
    else { run('INSERT OR IGNORE INTO progress(pid,cid,views,last,vers,quiz,px,pv,neuab) SELECT pid,?,views,last,vers,quiz,px,pv,neuab FROM progress WHERE cid=?', id, ersetzt.id); run('INSERT INTO aend(name,tag,kurse,an) VALUES(?,?,?,?)', c.titel, today(), JSON.stringify([id]), JSON.stringify(hat)); }
  } else run('UPDATE courses SET tag=? WHERE id=?', today(), id);
  run("UPDATE courses SET status='live',hinweis=NULL WHERE id=?", id);
  const M = model(), k = M.kurse.find(x => x.id == id);
  for (const p of M.leute.filter(p => p.rolle != 'coo' && M.zug(p).includes(k) && p.status == 'aktiv')) {
    const neu = !ersetzt || b.modus == 'alle';
    if (neu) notify(p, `neu|${p.id}|${id}`, (ersetzt ? 'Aktualisiert: ' : 'Neuer Kurs für dich: ') + c.titel, `Bitte schau dir das Video an und mach das Quiz bis zum <b>${fd(M.due(p, k))}</b>.`, { mail: kursMail(p), url: '/#kurs-' + id });
  }
  res.json({ ok: 1 });
});
app.delete('/api/kurse/:id', auth, red, (req, res) => { const c = q1('SELECT * FROM courses WHERE id=?', req.params.id); if (!c) return res.status(404).end(); if (req.query.endgueltig == '1') { for (const t of ['progress', 'falsch']) try { run(`DELETE FROM ${t} WHERE cid=?`, c.id); } catch {} run('DELETE FROM courses WHERE id=?', c.id); for (const d of ['videos', 'raw']) for (const f of fs.readdirSync(path.join(DATA, d))) if (new RegExp(`^k${c.id}[-.]`).test(f)) try { fs.unlinkSync(path.join(DATA, d, f)); } catch {} log('Kurs gelöscht', c.id, c.titel, 'von', req.me.name); return res.json({ ok: 1 }); } if (c.status == 'live') run("UPDATE courses SET status='archiv' WHERE id=?", c.id); else run('DELETE FROM courses WHERE id=?', c.id); res.json({ ok: 1 }); });

// Werte (Preise)
app.post('/api/werte', auth, red, (req, res) => { const n = String(req.body.name || '').trim(), w = String(req.body.wert || '').trim(); if (!n || !w) return res.status(400).json({ err: 'Name und Wert fehlen.' }); const id = slug(n).replace(/-/g, '').slice(0, 12) || 'w' + Date.now(); run('INSERT OR REPLACE INTO werte(id,name,wert) VALUES(?,?,?)', id, n, w); res.json({ ok: 1 }); });
function setWert(w, neu) {
  const ks = q("SELECT id,t,fragen FROM courses WHERE status='live'").filter(c => (c.t + c.fragen).includes('{{' + w.id + '}}')).map(c => c.id);
  const an = ks.length ? q(`SELECT DISTINCT pid FROM progress WHERE quiz IS NOT NULL AND cid IN (${ks.join(',')})`).map(r => r.pid) : [];
  run('INSERT INTO aend(name,alt,neu,tag,kurse,an) VALUES(?,?,?,?,?,?)', w.name, w.wert, neu, today(), JSON.stringify(ks), JSON.stringify(an));
  run('UPDATE werte SET wert=?,pend_wert=NULL,pend_tag=NULL WHERE id=?', neu, w.id);
  for (const pid of an) { const p = q1('SELECT * FROM people WHERE id=?', pid); if (p) notify(p, null, `Geändert: ${w.name}`, `${esc(w.wert)} → <b>${esc(neu)}</b>`, { mail: false }); }
}
app.post('/api/werte/:id', auth, red, (req, res) => {
  const w = q1('SELECT * FROM werte WHERE id=?', req.params.id), neu = String(req.body.wert || '').trim(), ab = +req.body.ab || today(); if (!w || !neu) return res.status(400).json({ err: 'Wert fehlt.' });
  if (ab > today()) run('UPDATE werte SET pend_wert=?,pend_tag=? WHERE id=?', neu, ab, w.id); else setWert(w, neu);
  res.json({ ok: 1 });
});

// Onboarding-Phasen
app.put('/api/phasen', auth, red, (req, res) => { const alt = getS('phasen', []), p = (req.body.phasen || []).slice(0, 12).map((x, i) => ({ n: String(x.n || '').slice(0, 60) || 'Phase', tage: Math.max(1, +x.tage || 7), ...(i == 0 && alt[0]?.vor ? { vor: true } : {}) })); if (alt[0]?.vor && !p[0]?.vor) return res.status(400).json({ err: 'Die Phase „Vor dem Start“ bleibt immer die erste.' }); if (p.length < alt.length && q1('SELECT 1 FROM courses WHERE phase>? AND status IN (\'live\',\'entwurf\',\'pruefen\')', p.length)) return res.status(400).json({ err: 'Diese Phase hat noch Kurse. Ordne sie erst einer anderen Phase zu.' }); setS('phasen', p); res.json({ ok: 1 }); });
app.put('/api/willkommen', auth, red, (req, res) => { const t = String(req.body?.text || '').trim().slice(0, 8000); setS('willkommen', t || null); res.json({ ok: 1 }); });
app.post('/api/willkommen/gelesen', auth, (req, res) => { run('UPDATE people SET willk=? WHERE id=?', today(), req.me.id); res.json({ ok: 1 }); });


// ---------- Teamfoto je Standort (COO und Standortleitung pflegen es einmal im Jahr) ----------
const TF_DIR = path.join(DATA, 'teamfotos'); try { fs.mkdirSync(TF_DIR, { recursive: true }); } catch {}
const tfInfo = () => getS('teamfotos', {}) || {};
const teamfoto = (ort, jahr) => { const l = (tfInfo()[ort] || []).filter(x => !jahr || x.jahr <= jahr).sort((a, b) => b.jahr - a.jahr || b.v.localeCompare(a.v))[0]; return l ? { ort, jahr: l.jahr, url: `/api/teamfoto/${encodeURIComponent(ort)}/${l.jahr}?v=${l.v}`, datum: l.datum } : null; };
// Einmalig (Phil, 21.12.2026): das unter München hinterlegte Teamfoto ist die Berliner Truppe → nach Berlin verschieben
if (!getS('teamfoto_muc_ber1', 0)) { try { const t = tfInfo(), m = t['München'] || [];
  for (const x of m) { const von = path.join(TF_DIR, slug('München') + '-' + x.jahr + '.jpg'), nach = path.join(TF_DIR, slug('Berlin') + '-' + x.jahr + '.jpg'); if (fs.existsSync(von)) fs.renameSync(von, nach); t['Berlin'] = (t['Berlin'] || []).filter(y => y.jahr != x.jahr).concat({ ...x, v: Date.now().toString(36) }); }
  if (m.length) { delete t['München']; setS('teamfotos', t); log('Teamfoto München → Berlin', m.length); } setS('teamfoto_muc_ber1', 1);
} catch (e) { log('Teamfoto verschieben', e.message); } }
app.post('/api/teamfoto', auth, (req, res) => {
  const ort = istRed(req.me) && req.query.ort ? String(req.query.ort || '') : req.me.ort, jahr = +req.query.jahr || new Date().getFullYear();
  if (!(istRed(req.me) || req.me.rolle == 'sl') || !ORTE.includes(ort)) return res.status(403).json({ err: 'Keine Berechtigung.' });
  if (jahr < 2020 || jahr > new Date().getFullYear() + 1) return res.status(400).json({ err: 'Ungültiges Jahr.' });
  const chunks = []; let n = 0; req.on('data', d => { n += d.length; if (n < 6e6) chunks.push(d); }); req.on('end', () => {
    if (n >= 6e6) return res.status(413).json({ err: 'Das Foto ist zu groß.' });
    const b = Buffer.concat(chunks); if (b[0] != 0xff || b[1] != 0xd8) return res.status(400).json({ err: 'Bitte ein JPG-Foto.' });
    fs.writeFileSync(path.join(TF_DIR, slug(ort) + '-' + jahr + '.jpg'), b);
    const t = tfInfo(); t[ort] = (t[ort] || []).filter(x => x.jahr != jahr).concat({ jahr, v: Date.now().toString(36), datum: new Date().toLocaleDateString('de-DE'), von: req.me.name }); setS('teamfotos', t);
    res.json({ ok: 1 });
  });
});
app.delete('/api/teamfoto', auth, (req, res) => {
  const ort = istRed(req.me) && req.query.ort ? String(req.query.ort || '') : req.me.ort, jahr = +req.query.jahr;
  if (!(istRed(req.me) || req.me.rolle == 'sl') || !ORTE.includes(ort)) return res.status(403).json({ err: 'Keine Berechtigung.' });
  try { fs.unlinkSync(path.join(TF_DIR, slug(ort) + '-' + jahr + '.jpg')); } catch {} const t = tfInfo(); t[ort] = (t[ort] || []).filter(x => x.jahr != jahr); setS('teamfotos', t); res.json({ ok: 1 });
});
app.get('/api/teamfoto/:ort/:jahr', auth, (req, res) => {
  const ort = req.params.ort; if (!ORTE.includes(ort) || (req.me.vorab && req.me.ort != ort)) return res.status(404).end();
  const f = path.join(TF_DIR, slug(ort) + '-' + (+req.params.jahr) + '.jpg'); if (!fs.existsSync(f)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=604800').sendFile(f);
});

// Vorname, mit dem jemand begrüßt wird (beim ersten Öffnen im Vorab-Onboarding abgefragt)
const rufnameVon = p => (q1('SELECT rufname FROM people WHERE id=?', p.id)?.rufname) || String(p.name || '').split(' ')[0];
app.post('/api/vorname', auth, (req, res) => { const n = String(req.body?.name || '').replace(/[^\p{L}\p{M} '\-.]/gu, '').trim().slice(0, 40); if (!n) return res.status(400).json({ err: 'Bitte gib deinen Vornamen ein.' }); run('UPDATE people SET rufname=? WHERE id=?', n, req.me.id); res.json({ ok: 1 }); });
// Willkommensvideo für das Vorab-Onboarding (COO lädt hoch, wird für iPhone passend umgewandelt)
const WV = path.join(DATA, 'willkommen-video.mp4');
app.post('/api/willkommen-video', auth, red, (req, res) => {
  const tmp = path.join(DATA, 'wv-upload-' + Date.now()); let n = 0, zuGross = false; const w = fs.createWriteStream(tmp);
  req.on('data', d => { n += d.length; if (n > 800e6) { zuGross = true; req.unpipe(w); w.end(); } }); req.pipe(w);
  w.on('finish', async () => {
    if (zuGross) { try { fs.unlinkSync(tmp); } catch {} return res.status(413).json({ err: 'Das Video ist zu groß (höchstens 800 MB).' }); }
    try { await ff(['-i', tmp, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='min(1280,iw)':-2", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', WV + '.neu.mp4']); fs.renameSync(WV + '.neu.mp4', WV); try { fs.unlinkSync(WV + '.vtt'); } catch {} setS('willk_video', { v: Date.now().toString(36), datum: new Date().toLocaleDateString('de-DE'), ut: ENV.GEMINI_API_KEY ? 'läuft' : null }); res.json({ ok: 1 }); wvUntertitel().catch(e => log('Willkommensvideo', e.message)); }
    catch (e) { res.status(400).json({ err: 'Das Video konnte nicht verarbeitet werden.' }); }
    finally { try { fs.unlinkSync(tmp); } catch {} }
  });
});
async function wvUntertitel() {
  if (!ENV.GEMINI_API_KEY) return; const mp3 = WV + '.mp3';
  try {
    await ff(['-i', WV, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', mp3]);
    const u = await gemini([{ inline_data: { mime_type: 'audio/mp3', data: fs.readFileSync(mp3).toString('base64') } }, { text: 'Schreibe die deutsche Tonspur ab. Antworte nur mit JSON: {"untertitel":[{"start":Sekunden,"ende":Sekunden,"text":string}] – wörtliche Untertitel des Gesprochenen in kurzen Abschnitten (höchstens 2 Zeilen, je ca. 3 Sekunden)}.' }]);
    const { vtt } = await vttAus(u.untertitel, mp3);
    fs.writeFileSync(WV + '.vtt', vtt); const w = getS('willk_video', null); if (w) setS('willk_video', { ...w, ut: 'ok', v: Date.now().toString(36) });
  } catch (e) { const w = getS('willk_video', null); if (w) setS('willk_video', { ...w, ut: 'fehler' }); throw e; } finally { try { fs.unlinkSync(mp3); } catch {} }
}
app.post('/api/willkommen-video/untertitel', auth, red, (req, res) => { if (!fs.existsSync(WV)) return res.status(404).end(); const w = getS('willk_video', null); setS('willk_video', { ...w, ut: 'läuft' }); wvUntertitel().catch(e => log('Willkommensvideo', e.message)); res.json({ ok: 1 }); });
app.get('/api/willkommen-video.vtt', auth, (req, res) => { if (!fs.existsSync(WV + '.vtt')) return res.status(404).end(); res.type('text/vtt').sendFile(WV + '.vtt'); });
app.delete('/api/willkommen-video', auth, red, (req, res) => { try { fs.unlinkSync(WV); } catch {} try { fs.unlinkSync(WV + '.vtt'); } catch {} setS('willk_video', null); res.json({ ok: 1 }); });
app.get('/api/willkommen-video', auth, (req, res) => { if (!fs.existsSync(WV)) return res.status(404).end(); res.set('Cache-Control', 'private, max-age=604800').sendFile(WV); });

// ---------- Testkonto „Game Master Test“: zeigt alle Funktionen mit Beispieldaten, ohne echte Daten zu verändern ----------
const DEMO_ID = 'TEST1', demoErsatz = new Set();
function demoSchichten() {
  const h = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })), off = Date.now() - h.getTime(), d0 = new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime() + off;
  const at = (tag, std, dauer, pos, t, extra = {}) => ({ id: -1000 - tag * 10 - Math.round(std), start: d0 + tag * 864e5 + std * 36e5, ende: d0 + tag * 864e5 + (std + dauer) * 36e5, position: pos, ort: 'München', tag: t || null, ...extra });
  const jetzt = (Date.now() - d0) / 36e5, l = [{ id: -1, start: Date.now() - 30 * 60e3, ende: Date.now() + 3.5 * 36e5, position: 'Runner · Teamlead', ort: 'München', tag: 'erste' }];
  for (const [t, st] of [[1, 17], [3, 18], [5, 12.5], [8, 18], [12, 18], [15, 17], [19, 18], [22, 12.5], [26, 18], [33, 18]]) l.push(at(t, st, t == 5 ? 5 : 4, 'Game Master', t == 1 ? 'letzte' : null));
  for (const t of [-2, -4, -7, -9, -11, -14, -16, -20, -23, -25, -30, -33, -37, -40, -45, -52]) l.push(at(t, 18, 4, 'Game Master'));
  return l.map(x => ({ ...x, ersatz: demoErsatz.has(x.id) ? 1 : 0, tauschbar: x.start > Date.now() ? 1 : 0 })).sort((a, b) => a.start - b.start);
}
// ---------- Ausbildungsweg (COO-Übersicht): geplante Dauer je Phase und tatsächliche Werte aus den Daten ----------
function ausbildungsweg(M) {
  const med = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const ph = M.phasen.map((x, i) => ({ i: i + 1, n: x.n, vor: !!x.vor, tage: +x.tage || 0, kurse: M.kurse.filter(c => c.phase == i + 1).length }));
  const leute = M.leute.filter(p => ['gm', 'tl', 'sl'].includes(p.rolle) && !p.demo && !M.bestand(p));
  const ende = (p, nr) => { const ks = M.kurse.filter(c => c.phase == nr); if (!ks.length) return null; let m = 0; for (const c of ks) { const g = M.G(p, c); if (!g?.quiz || (c.art == 'training' && !g.px)) return null; m = Math.max(m, g.quiz, g.px || 0); } return m; };
  for (const x of ph) { const d = leute.map(p => { const e = ende(p, x.i), ref = x.vor ? p.start : (p.fest || p.start); return e && ref ? e - ref : null; }).filter(v => v != null && v >= 0); x.ist = med(d); x.anz = d.length; }
  const pr = M.kurse.filter(c => c.art == 'training'), pd = [];
  for (const p of leute) for (const c of pr) { const g = M.G(p, c); if (g?.quiz && g?.px && g.px >= g.quiz) pd.push(g.px - g.quiz); }
  const neu = M.kurse.filter(c => !c.phase), fr = neu.map(c => Math.max(7, +c.frist || 7));
  return { phasen: ph, praxisFrist: med(pr.map(c => +c.pfrist || 21)) || 21, praxisIst: med(pd), praxisN: pd.length, neuFrist: med(fr) || 7, neuAnzahl: neu.length, neu90: neu.filter(c => c.tag > M.T - 90).length, wq: wqCfg() };
}

// ---------- News-Ticker: kurze Meldungen (z. B. von der Telefon-KI) an ausgewählte Crew, mit Push ----------
// Ziel: 'jetzt' = gerade im Dienst (±30 Min.), 'heute' = heute im Dienst, 'alle' = alle aktiven; optional nur ein Standort
const ortVonText = t => ORTE.find(o => String(t || '').toLowerCase().includes(o.toLowerCase())) || (/kreuzberg|berlin/i.test(t || '') ? 'Berlin' : null);
function tickerSenden({ titel, text, ziel, ort, quelle, von, an, meta, push, pushTitel }) {
  text = String(text || '').trim().slice(0, 1000); titel = String(titel || '').trim().slice(0, 120); if (!text) throw new Error('Bitte einen Text mitschicken.');
  ziel = ['jetzt', 'heute', 'alle'].includes(ziel) ? ziel : 'heute'; ort = ort ? (ORTE.includes(ort) ? ort : ortVonText(ort)) : null;
  const jetzt = Date.now(), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  let ids;
  if (Array.isArray(an) && an.length) ids = [...new Set(an.map(String))];   /* gezielt, z. B. der eingeteilte Game Master einer Buchung */
  else if (ziel == 'alle') ids = q("SELECT id FROM people WHERE status='aktiv' AND vorab IS NULL AND COALESCE(demo,0)=0 AND rolle IN ('gm','tl','sl','coo')" + (ort ? ' AND (ort=? OR rolle=\'coo\')' : ''), ...(ort ? [ort] : [])).map(x => x.id);
  else { const [a, b] = ziel == 'jetzt' ? [jetzt + 30 * 60e3, jetzt - 30 * 60e3] : [t0.getTime() + 864e5, t0.getTime()];
    ids = [...new Set(q('SELECT pid FROM schichten WHERE pid IS NOT NULL AND start<? AND ende>?' + (ort ? ' AND ort=?' : ''), a, b, ...(ort ? [ort] : [])).map(x => x.pid))]; }
  /* COO und die Standortleitung des Standorts bekommen jede Meldung (mit Push und rotem Zähler), auch ohne Schicht */
  ids = [...new Set([...ids, ...q("SELECT id FROM people WHERE status='aktiv' AND COALESCE(demo,0)=0 AND (rolle='coo' OR (rolle='sl'" + (ort ? ' AND ort=?' : '') + '))', ...(ort ? [ort] : [])).map(x => x.id)])];
  const r = run('INSERT INTO ticker(ts,titel,text,quelle,ziel,ort,von,n,meta) VALUES(?,?,?,?,?,?,?,?,?)', jetzt, titel || null, text, quelle || null, Array.isArray(an) && an.length ? 'gm' : ziel, ort, von || null, ids.length, meta ? JSON.stringify(meta) : null), tid = Number(r.lastInsertRowid);
  for (const pid of ids) { run('INSERT OR IGNORE INTO ticker_an(tid,pid) VALUES(?,?)', tid, pid); const p = q1('SELECT * FROM people WHERE id=?', pid); if (p) notify(p, 'ticker|' + tid + '|' + p.id, pushTitel || titel || 'Neu im News-Ticker', esc(push || text), { mail: false, url: '/#ticker', force: true }).catch(() => {}); }
  return { id: tid, empfaenger: ids.length };
}
// Für die Telefon-KI und andere Dienste: Schlüssel TICKER_KEY in /etc/crew.env (Header x-key oder ?key=)
app.post('/api/ticker', (req, res, next) => { const k = req.get('x-key') || req.query.key; if (!ENV.TICKER_KEY || k !== ENV.TICKER_KEY) return next(); try { res.json({ ok: 1, ...tickerSenden({ ...req.body, quelle: req.body?.quelle || 'Telefon-KI' }) }); } catch (e) { res.status(400).json({ err: e.message }); } });
// Slack → Meldungen: Nachrichten aus dem Slack-Kanal werden Meldungen (oben in der App) und gehen als Push an alle,
// die gerade am Standort arbeiten (Schicht jetzt, ±30 Min.). Standort aus dem Kanalnamen (z. B. #crew-hamburg) oder dem Text,
// sonst an alle, die gerade irgendwo arbeiten. In /etc/crew.env: SLACK_SIGNING_SECRET (Pflicht), SLACK_KANAELE (Kanal-IDs,
// mit Komma, optional), SLACK_BOT_TOKEN (optional, nur um den Kanalnamen zu lesen). Ereignis-Adresse in Slack: https://crew.yourshowdown.com/api/slack/events
const slackKanalName = new Map();
async function slackKanal(id) {
  if (slackKanalName.has(id) || !ENV.SLACK_BOT_TOKEN) return slackKanalName.get(id) || '';
  try { const r = await fetch('https://slack.com/api/conversations.info?channel=' + encodeURIComponent(id), { headers: { authorization: 'Bearer ' + ENV.SLACK_BOT_TOKEN } }).then(r => r.json()); slackKanalName.set(id, r?.channel?.name || ''); } catch { slackKanalName.set(id, ''); }
  return slackKanalName.get(id);
}
const slackText = t => String(t || '').replace(/:[a-z0-9_+'-]+:/gi, '').replace(/<(https?:[^|>]+)\|([^>]+)>/g, '$2').replace(/<(https?:[^>]+)>/g, '$1').replace(/<[@#!][^>|]*\|?([^>]*)>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[*_~]/g, '').trim();
app.post('/api/slack/events', async (req, res) => {
  const sec = ENV.SLACK_SIGNING_SECRET, ts = req.get('x-slack-request-timestamp') || '', sig = req.get('x-slack-signature') || '';
  if (!sec || !req.rawBody || Math.abs(Date.now() / 1000 - +ts) > 300) return res.status(401).end();
  const soll = 'v0=' + crypto.createHmac('sha256', sec).update(`v0:${ts}:${req.rawBody}`).digest('hex');
  if (soll.length != sig.length || !crypto.timingSafeEqual(Buffer.from(soll), Buffer.from(sig))) return res.status(401).end();
  const b = req.body || {};
  if (b.type == 'url_verification') return res.json({ challenge: b.challenge });
  res.json({ ok: 1 });   /* Slack sofort antworten, sonst wiederholt es */
  const ev = b.event || {};
  if (b.type != 'event_callback' || ev.type != 'message' || (ev.subtype && ev.subtype != 'bot_message') || (ev.thread_ts && ev.thread_ts != ev.ts)) return;
  const erlaubt = String(ENV.SLACK_KANAELE || '').split(',').map(x => x.trim()).filter(Boolean); if (erlaubt.length && !erlaubt.includes(ev.channel)) return;
  if (getS('slack_ev|' + (b.event_id || ev.ts), 0)) return; setS('slack_ev|' + (b.event_id || ev.ts), Date.now());
  const text = slackText(ev.text || (ev.attachments || []).map(a => a.text || a.fallback).join('\n')); if (!text) return;
  const zeilen = text.split('\n').map(x => x.trim()).filter(x => x && !/^https?:\/\/\S+$/.test(x));   /* reine Links (z. B. ins Buchungstool) weglassen */
  /* Format der Telefon-KI: „Maya (Telefon) — Eventtag Düsseldorf: Gruppe verspätet sich“, dann „Buchung SD-… · Start 17:00 Uhr · 12 Personen“, „Rückruf: +49…“, „Anliegen: …“ */
  const kopf = /^(.+?)\s+[—–-]\s+Eventtag\s+([^:]+):\s*(.+)$/.exec(zeilen[0] || '');
  const titel = kopf ? kopf[3] : zeilen.length > 1 && zeilen[0].length <= 100 ? zeilen[0] : '';
  const zeile = re => zeilen.find(x => re.test(x)) || '';
  const ref = (/\b(SD-\d{8}-[A-Z0-9]{4,})\b/.exec(text) || [])[1] || null, bu = ref ? q1('SELECT * FROM buchungen WHERE ref=?', ref) : null;
  const tel = ((/Rückruf:\s*(\+?[\d][\d\s\/()-]{5,}\d)/i.exec(text) || [])[1] || '').replace(/[^\d+]/g, '') || null;
  const anliegen = zeile(/^Anliegen:/i).replace(/^Anliegen:\s*/i, '');
  const kunde = (/^(?:(?:Person|Herr|Frau|Kunde|Kundin)\s+(?:namens\s+)?)?([A-ZÄÖÜ][a-zäöüß]+(?:[ -][A-ZÄÖÜ][a-zäöüß]+)?)\s+(?:ruft|bittet|meldet|fragt|hat|möchte|teilt|sagt|kann|will|kommt|wartet|steht)\b/.exec(anliegen) || [])[1] || null;
  const uhr = bu ? new Date(bu.start).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }) : (/Start\s+(\d{1,2}[:.]\d{2})/i.exec(text) || [])[1]?.replace('.', ':') || null;
  const personen = bu?.tn || +((/(\d+)\s+Personen/i.exec(text) || [])[1] || 0) || null;
  const ort = (bu && ORTE.includes(bu.ort) && bu.ort) || (kopf && ortVonText(kopf[2])) || ortVonText(await slackKanal(ev.channel)) || ortVonText(zeilen[0]) || ortVonText(text);
  /* Eingeteilte Game Master der Buchung: per Ordio-ID, sonst per Vor- oder Rufname am Standort */
  let gms = [];
  if (bu) {
    const go = J(bu.gm_ordio, []), mitId = go.filter(x => x.ordio_id).map(x => String(x.ordio_id));
    gms = mitId.length ? q(`SELECT id,name FROM people WHERE status='aktiv' AND ordio_id IN (${mitId.map(() => '?').join(',')})`, ...mitId) : [];
    const namen = (go.length ? go.filter(x => !x.ordio_id).map(x => x.name) : J(bu.gm, [])).map(gmName).filter(Boolean);
    if (namen.length) gms.push(...q("SELECT id,name,ort FROM people WHERE status='aktiv' AND rolle IN ('gm','tl','sl') AND ort=?", ort).filter(p => namen.some(n => n == gmName(p.name) || n == gmName(String(p.name).split(' ')[0]) || n.split(' ')[0] == gmName(String(p.name).split(' ')[0]))));
  }
  const body = (titel ? zeilen.slice(1) : zeilen).filter(x => !/^(Rückruf:|Buchung\b)/i.test(x)).map(x => x.replace(/^Anliegen:\s*/i, '')).join('\n') || titel || text;
  const meta = { ref, kunde, uhr, personen, tel, tarif: bu?.tarif || null, gm: gms.map(p => String(p.name).split(' ')[0]) };
  const kurz = [uhr && uhr + ' Uhr', personen && personen + ' Personen', kunde].filter(Boolean).join(' · ');
  /* Vorschau für den Sperrbildschirm: KI fasst das Anliegen in einem Satz zusammen (höchstens 10 Sekunden), sonst der erste Satz */
  let satz = ''; const roh = anliegen || body;
  if (ENV.GEMINI_API_KEY && roh.length > 60) try {
    const r = await Promise.race([gemini([{ text: `Fasse diese Meldung für eine Push-Nachricht an das Team vor Ort in EINEM kurzen deutschen Satz zusammen (höchstens 90 Zeichen), nur das Wichtigste für den Ablauf (z. B. „Kommt ca. 30 Min. später, gegen 17:30 Uhr.“). Keine Namen, keine Telefonnummern. Antworte nur als JSON {"kurz": "…"}.\n\nÜberschrift: ${titel}\nMeldung: ${roh}` }], ENV.GEMINI_MODEL_KURZ || 'gemini-flash-lite-latest'), new Promise((_, f) => setTimeout(() => f(new Error('Zeit')), 10000))]);   /* schnelles Modell ohne Nachdenken, damit die Push nicht wartet */
    satz = String(r?.kurz || '').trim().slice(0, 120);
  } catch (e) { log('Slack-Kurzfassung', e.message); }
  if (!satz) satz = (roh.match(/^.{20,}?[.!?](\s|$)/) || [roh])[0].trim().slice(0, 120);
  meta.kurz = satz;
  try { const r = tickerSenden({ titel, text: body, ziel: 'jetzt', ort, quelle: kopf ? kopf[1] : 'Slack', an: gms.length ? [...gms.map(p => p.id), ...q("SELECT id FROM people WHERE status='aktiv' AND COALESCE(demo,0)=0 AND (rolle='coo' OR (rolle='sl' AND ort=?))", ort).map(p => p.id)] : null, meta, push: [kurz, satz].filter(Boolean).join('\n'), pushTitel: titel || 'Neu im News-Ticker' });
    log('Slack-Meldung', ort || 'alle Standorte', ref || '-', gms.length ? 'an Game Master' : 'an alle im Dienst', r.empfaenger); } catch (e) { log('Slack-Meldung', e.message); }
});
// Aus der App (COO und Standortleitung)
app.post('/api/ticker', auth, (req, res) => {
  const me = req.me; if (!['coo', 'sl'].includes(me.rolle)) return res.status(403).json({ err: 'Nur COO und Standortleitung.' });
  try { res.json({ ok: 1, ...tickerSenden({ ...req.body, ort: me.rolle == 'sl' ? me.ort : req.body?.ort, quelle: me.rolle == 'sl' ? 'Standortleitung ' + me.ort : 'COO', von: me.name }) }); } catch (e) { res.status(400).json({ err: e.message }); }
});
app.post('/api/ticker/gelesen', auth, (req, res) => { run('UPDATE ticker_an SET gelesen=? WHERE pid=? AND gelesen IS NULL', Date.now(), req.me.id); setS('tkdemo|' + req.me.id, Date.now()); res.json({ ok: 1 }); });
app.get('/api/ticker/neu', auth, (req, res) => res.json({ n: q1('SELECT count(*) n FROM ticker_an WHERE pid=? AND gelesen IS NULL', req.me.id).n + (praesentation(req) ? tickerDemo(req.me).filter(x => !x.gelesen).length : 0) }));
// Präsentationsmodus: Beispielmeldungen mit Quelle (Telefon-KI, Standortleitung mit Namen, COO); nichts wird gespeichert
function tickerDemo(me) {
  const sl = o => q1("SELECT name FROM people WHERE rolle='sl' AND status='aktiv' AND ort=? ORDER BY name LIMIT 1", o)?.name;
  const t0 = Math.floor(Date.now() / 60e3) * 60e3, M = 60e3, gl = +getS('tkdemo|' + me.id, 0);
  const o = me.ort && me.ort != 'alle' ? me.ort : ORTE[0], coo = q1("SELECT name FROM people WHERE rolle='coo' AND status='aktiv'")?.name, H = 60 * M, T = 24 * H;
  const and = ORTE.filter(x => x != o), o2 = and[0] || o, o3 = and[1] || o;
  // 48 Meldungen der Telefon-KI an allen Standorten: 46-mal kommt eine Gruppe zu spät, 2-mal sagt eine ab
  const namen = ['Becker', 'Schneider', 'Yilmaz', 'Wagner', 'Nordlicht GmbH', 'JGA Lisa', 'Hoffmann', 'Klein', 'Team Sonnenschein', 'Müller', 'Kaya', 'Weber', 'JGA Tobi', 'Fischer', 'Bergmann', 'Agentur Blau', 'Schulz', 'Neumann', 'Familie Öztürk', 'Krüger', 'Lange', 'Wolf', 'Zimmermann', 'Hartmann', 'Kindergeburtstag Emma', 'Schmitt', 'Braun', 'Koch', 'Richter', 'Stadtwerke Team', 'Walter', 'Peters', 'Möller', 'JGA Sarah', 'König', 'Huber', 'Kaiser', 'Fuchs', 'Kindergeburtstag Paul', 'Vogel', 'Friedrich', 'Keller', 'Günther', 'Frank', 'Berger', 'Winkler', 'Roth', 'Lorenz'];
  const gruende = ['steht im Stau', 'sucht noch einen Parkplatz', 'hat die Bahn verpasst', 'wartet auf zwei Nachzügler', 'steckt im Berufsverkehr', 'die S-Bahn hat Verspätung', 'hat sich verfahren', 'kommt direkt aus dem Büro'];
  const L = namen.map((n, i) => { const ort = ORTE[i % ORTE.length], h = 14 + (i * 5) % 7, mm = i % 2 ? '30' : '00', min = [10, 15, 20, 25, 30][i % 5], vor = Math.round((i * 4.7 + (i % 3) * .6) * H), gr = /^(JGA|Kindergeburtstag|Team|Familie|Agentur|Stadtwerke)|GmbH/.test(n) ? n : 'Gruppe ' + n;
    if (i == 7 || i == 29) return [vor, gr + ' hat abgesagt', `${gr} (${h}:${mm} Uhr) hat telefonisch abgesagt. Der Slot ist wieder frei. Zuständiger Game Master: bitte die Checkliste „Gruppe nicht erschienen“ ausfüllen.`, 'Telefon-KI', null, ort];
    return [vor, gr + ` kommt ${min} Minuten später`, `${gr} (${h}:${mm} Uhr) ${gruende[i % gruende.length]} und kommt etwa ${min} Minuten später. Bitte den Ablauf entsprechend anpassen.`, 'Telefon-KI', null, ort]; });
  return L.map(([vor, titel, text, quelle, von, ort], i) => ({ id: -(i + 1), ts: t0 - vor, titel, text, quelle, von: von || null, ort, gelesen: t0 - vor <= gl || i > 2 ? 1 : null }));
}
function tickerState(me, demo) {
  let liste = q('SELECT t.id,t.ts,t.titel,t.text,t.quelle,t.von,t.ort,t.meta,a.gelesen FROM ticker_an a JOIN ticker t ON t.id=a.tid WHERE a.pid=? ORDER BY t.ts DESC LIMIT 60', me.id);
  if (demo) liste = [...liste, ...tickerDemo(me)].sort((a, b) => b.ts - a.ts);
  return { neu: liste.filter(x => !x.gelesen).length, liste, gesendet: ['coo', 'sl'].includes(me.rolle) ? q('SELECT id,ts,titel,text,quelle,ziel,ort,von,n FROM ticker' + (me.rolle == 'sl' ? ' WHERE ort=?' : '') + ' ORDER BY ts DESC LIMIT 30', ...(me.rolle == 'sl' ? [me.ort] : [])) : null };
}

// ---------- Props: Kolleginnen und Kollegen anbuzzern (Wertschätzung) ----------
const PROPS_MAX_TAG = 10;
const PROPS_EMOJI = ['🧡', '🔥', '💪', '🙌', '🎉', '👏', '⭐', '🏆', '🚀', '😎', '🤩', '🥳'];
const vorn = n => String(n || '').split(' ')[0];
// Wen man anbuzzern kann: aktive Crew am eigenen Standort plus alle, mit denen man in den letzten 60 Tagen Schicht hatte
function buzzKoll(me) {
  const ids = new Set(q('SELECT DISTINCT b.pid FROM schichten a JOIN schichten b ON a.ort=b.ort AND a.start<b.ende AND b.start<a.ende WHERE a.pid=? AND b.pid IS NOT NULL AND b.pid!=? AND a.start>?', me.id, me.id, Date.now() - 60 * 864e5).map(x => x.pid));
  return q("SELECT id,name,ort,rolle,photo,fb_photo FROM people WHERE status='aktiv' AND id!=? AND rolle IN ('gm','tl','sl','coo','red') AND vorab IS NULL AND COALESCE(demo,0)=0", me.id)
    // COO sieht alle Standorte; COO und Redaktion kann jede und jeder anbuzzern
    .filter(p => me.rolle == 'coo' || ['coo', 'red'].includes(p.rolle) || p.ort == me.ort || ids.has(p.id)).map(p => ({ id: p.id, name: p.name, ort: p.ort == 'alle' ? (p.rolle == 'red' ? 'Redaktion' : 'COO') : p.ort, foto: fotoUrl(p) })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
function propsState(me) {
  const j0 = new Date(new Date().getFullYear(), 0, 1).getTime(), heute = tagNr(Date.now());
  const neu = q('SELECT p.id,p.text,p.emoji,p.ts,v.id vid,v.name,v.photo,v.fb_photo FROM props p JOIN people v ON v.id=p.von WHERE p.an=? AND p.gesehen IS NULL ORDER BY p.ts', me.id).map(x => ({ id: x.id, text: x.text, emoji: x.emoji, ts: x.ts, von: x.vid, name: x.name, foto: fotoUrl({ id: x.vid, photo: x.photo, fb_photo: x.fb_photo }) }));
  return { neu, erhalten: q1('SELECT count(*) n FROM props WHERE an=? AND ts>=?', me.id, j0).n, gesendet: q1('SELECT count(*) n FROM props WHERE von=? AND ts>=?', me.id, j0).n,
    heuteAn: me.rolle == 'coo' ? [] : q('SELECT an,ts FROM props WHERE von=? AND ts>?', me.id, Date.now() - 864e5).filter(x => tagNr(x.ts) == heute).map(x => x.an) };  // COO: ohne Tageslimit
}
app.post('/api/props', auth, async (req, res) => {
  const me = req.me, an = String(req.body?.an || ''), text = String(req.body?.text || '').replace(/\s+/g, ' ').trim().slice(0, 140), emoji = PROPS_EMOJI.includes(req.body?.emoji) ? req.body.emoji : null;
  const p = buzzKoll(me).find(x => x.id == an) || (me.demo ? { id: an } : null); if (!p) return res.status(400).json({ err: 'Diese Person kannst du nicht anbuzzern.' });
  if (me.demo) return res.json({ ok: 1, demo: 1 });  // Testkonto: nur simuliert, niemand bekommt etwas
  const heute = q('SELECT an,ts FROM props WHERE von=? AND ts>?', me.id, Date.now() - 864e5).filter(x => tagNr(x.ts) == tagNr(Date.now()));
  if (me.rolle != 'coo' && heute.some(x => x.an == an)) return res.status(400).json({ err: 'Du hast heute schon gebuzzert. Morgen wieder!' });
  if (me.rolle != 'coo' && heute.length >= PROPS_MAX_TAG) return res.status(400).json({ err: 'Für heute hast du genug Props verteilt.' });
  run('INSERT INTO props(von,an,ts,text,emoji) VALUES(?,?,?,?,?)', me.id, an, Date.now(), text || null, emoji);
  const ziel = q1('SELECT * FROM people WHERE id=?', an);
  if (ziel) notify(ziel, null, `${vorn(me.name)} hat dich angebuzzert!${emoji ? ' ' + emoji : ''}`, text ? `„${esc(text)}“` : 'Props für dich. Weiter so!', { mail: false, url: '/', force: true }).catch(() => {});
  res.json({ ok: 1 });
});
app.post('/api/props/gesehen', auth, (req, res) => { run('UPDATE props SET gesehen=? WHERE an=? AND gesehen IS NULL', Date.now(), req.me.id); res.json({ ok: 1 }); });

function demoState(out, M, me) {
  const modus = prefs(me).demoModus || 'erfahren'; out.demo = modus;
  if (modus == 'vorab') { out.wrapped = null; return; }
  if (modus == 'neu') { const l = demoSchichten().filter(x => x.start > Date.now() - 864e5); out.kalender = l; out.meineSchichten = l.filter(x => x.ende >= Date.now()).slice(0, 40); out.ordioSchreiben = true; out.checkl = []; out.einsaetze = { n: 0, hist: true }; out.eingesprungen = null; out.wrapped = null; out.wochenfrage = null; return; }
  const l = demoSchichten(), g = heuteGrenzen();
  out.kalender = l; out.meineSchichten = l.filter(x => x.ende >= Date.now()).slice(0, 40); out.ordioSchreiben = true;
  out.checkl = ['erste', 'runner', 'teamlead'].map(art => ({ art, name: CL_N[art], url: clMit(clUrl(art, 'München'), me, art), wahl: null, erledigt: !!q1('SELECT 1 FROM checkl WHERE pid=? AND tag=? AND art=?', me.id, g.T, art) }));
  out.clNoshow = { url: clMit(clLink('München', 'noshow'), me, 'noshow'), wahl: null }; out.checkl.forEach(c => c.auto = true);
  out.einsaetze = { n: 87, std: 312, erster: Date.UTC(2024, 3, 12), letzter: Date.now(), diesesJahr: 41, jahre: { 2024: 22, 2025: 24, 2026: 41 }, orte: { 'München': 81, 'Berlin': 6 }, naechster: 100, letzterMS: 50, hist: true };
  out.eingesprungen = { gesamt: 6, jahr: 4 }; out.wrapped = new Date().getFullYear();
  if (!out.wochenfrage) { const c = M.kurse.find(k => (k.fragen || []).some(f => f.f)); if (c) { run('INSERT OR IGNORE INTO wochenfrage(pid,woche,cid,fidx,ts) VALUES(?,?,?,?,?)', me.id, wocheVon(M.T), c.id, (c.fragen || []).findIndex(f => f.f), Date.now()); out.wochenfrage = wochenfrageFuer(M, me); } }
  // Abzeichen in allen Zuständen: erledigt, Praxis fehlt, überfällig, offen
  const ids = Object.keys(out.me?.k || {}), ST = ['ok', 'prax', 'late', 'open', 'ok', 'ok', 'open', 'ok'];
  ids.forEach((id, i) => { const k = out.me.k[id], st = ST[i % ST.length]; out.me.k[id] = { ...k, st, quiz: st == 'open' || st == 'late' ? null : M.T - 10 - i, px: st == 'ok' ? M.T - 5 - i : null, due: st == 'late' ? M.T - 2 : Math.max(k.due || 0, M.T + 5), pdue: Math.max(k.pdue || 0, M.T + 10) }; if (out.P?.[me.id]?.k) out.P[me.id].k[id] = out.me.k[id]; });
  out.serie = 5;
  // Geburtstag: eigener Glückwunsch und Pop-up für einen (erfundenen) Kollegen
  out.gebHeute = [...new Set([...(out.gebHeute || []), me.id])]; out.gebKarten = [{ id: 'demo-geb', name: 'Max Beispiel', ort: 'München', foto: null }];
  const tf = teamfoto('Berlin') || ORTE.map(o => teamfoto(o)).find(Boolean); if (tf) out.teamfoto = tf;
  out.wfRichtig = 11; out.level = levelVon(640);
  { const k = buzzKoll({ id: me.id, ort: 'München' }); out.buzzKoll = k; out.props = { neu: k[0] ? [{ id: 0, von: k[0].id, name: k[0].name, foto: k[0].foto, emoji: '🔥', text: 'Danke fürs Einspringen am Samstag!', ts: Date.now() }] : [], erhalten: 14, gesendet: 9, heuteAn: [] }; }
}
function demoWrapped(me) {
  const jahr = new Date().getFullYear(), fotos = new Set();
  const echte = q("SELECT id,name,ort,photo,fb_photo FROM people WHERE status='aktiv' AND rolle IN ('gm','tl') AND vorab IS NULL AND COALESCE(demo,0)=0 ORDER BY (photo IS NOT NULL OR fb_photo IS NOT NULL) DESC, name");
  const p = (x, n) => { fotos.add(x.id); return { name: x.name.split(' ')[0], voll: x.name, ort: x.ort, foto: fotoUrl(x), n }; };
  const mu = echte.filter(x => x.ort == 'München'), andere = ORTE.filter(o => o != 'München').map(o => echte.find(x => x.ort == o)).filter(Boolean);
  wrapFotos.set(me.id, fotos); const mus = getS('wrapped_musik', null);
  return { jahr, demo: true, musik: mus ? '/api/wrapped-musik?v=' + mus.v : null, teamfoto: teamfoto('Berlin', jahr) || ORTE.map(o => teamfoto(o, jahr)).find(Boolean), name: 'Test', ort: 'München', foto: null, n: 41, stunden: 156, mon: [2, 3, 2, 4, 3, 5, 2, 3, 4, 6, 4, 3], wt: [2, 1, 3, 4, 6, 14, 11], lieblingsTag: 5, erster: Date.UTC(jahr, 0, 9, 17),
    orte: { 'München': 39, 'Berlin': 2 }, ortShows: 412, ortN: 39, anteil: 9.5, platz: 4, perzentil: 78,
    team: mu.slice(0, 3).map((x, i) => p(x, [17, 12, 9][i])), zwillinge: andere.map((x, i) => ({ ...p(x, [43, 38, 40][i]), tag: 5, gleich: i == 1 ? ['tag', 'monat'] : ['tag'] })),
    gesamt: 87, meilensteine: [50], kurse: 9, puenktlich: 8, perfekt: 6, praxis: 4, eingesprungen: 4,
    retter: { fuer: mu[3] ? p(mu[3], 3) : null, hero: mu[4] ? p(mu[4], 2) : mu[0] ? p(mu[0], 2) : null },
    props: { erhalten: 14, gesendet: 9, top: mu[1] ? p(mu[1], 5) : null, fan: mu[2] ? p(mu[2], 3) : null },
    wfRichtig: 11, wfGesamt: 14, xp: 640, level: levelVon(640), levelVorher: levelVon(180), pokalPlatz: 2, pokalOrte: 4 };
}
app.post('/api/testkonto/modus', auth, (req, res) => {
  if (!req.me.demo) return res.status(403).end(); const m = ['erfahren', 'neu', 'vorab'].includes(req.body?.modus) ? req.body.modus : 'erfahren';
  const t = { erfahren: today() - 20, neu: today() - 3, vorab: today() }[m];
  run('UPDATE people SET vorab=?,start=?,eintritt=?,prefs=json_set(COALESCE(prefs,\'{}\'),\'$.demoModus\',?) WHERE id=?', m == 'vorab' ? 1 : null, t, t, m, req.me.id);
  // Vor dem Start: wie beim echten ersten Öffnen erst Datenschutz, dann Vorname abfragen
  if (m == 'vorab') run('UPDATE people SET ds_ack=NULL,rufname=NULL WHERE id=?', req.me.id); else run("UPDATE people SET ds_ack=COALESCE(ds_ack,?),rufname=COALESCE(rufname,'Test') WHERE id=?", today(), req.me.id);
  run('DELETE FROM checkl WHERE pid=?', req.me.id); run('DELETE FROM progress WHERE pid=?', req.me.id); demoErsatz.clear(); res.json({ ok: 1 });
});
app.post('/api/testkonto', auth, red, (req, res) => {
  const pin = newPin();
  if (!q1('SELECT 1 FROM people WHERE id=?', DEMO_ID)) run("INSERT INTO people(id,name,email,ort,rolle,status,start,demo) VALUES(?,?,?,?,?,?,?,1)", DEMO_ID, 'Game Master Test', '', 'München', 'gm', 'aktiv', today() - 400);
  run("UPDATE people SET name='Game Master Test',ort='München',rolle='gm',status='aktiv',demo=1,eintritt=?,start=?,ds_ack=COALESCE(ds_ack,?),willk=COALESCE(willk,?),rufname='Test',pin_hash=?,fails=0,locked_until=0,vorab=NULL,prefs=json_set(COALESCE(prefs,'{}'),'$.demoModus','erfahren') WHERE id=?", today() - 20, today() - 20, today(), today(), hash(pin), DEMO_ID);
  run('DELETE FROM checkl WHERE pid=?', DEMO_ID); run('DELETE FROM wochenfrage WHERE pid=?', DEMO_ID); demoErsatz.clear();
  res.json({ ok: 1, nr: DEMO_ID, pin });
});
// Vorab-Onboarding: Einladung per E-Mail, noch ohne Personalnummer
async function einladen(p) {
  const tok = crypto.randomBytes(24).toString('hex'), pin = newPin();
  run('UPDATE invites SET used=-1 WHERE pid=? AND used IS NULL', p.id); run('INSERT INTO invites VALUES(?,?,?,NULL)', tok, p.id, Date.now() + 14 * 864e5);
  run('UPDATE people SET pin_hash=?,fails=0,locked_until=0 WHERE id=?', hash(pin), p.id);
  await notify(p, 'inv|' + tok, 'Willkommen bei Showdown: dein Onboarding', `Hallo ${esc(p.name.split(' ')[0])},<br>schön, dass du bald bei uns startest! Hier kannst du dich schon vorab auf deine ersten Schichten vorbereiten.<br><br>Der Knopf unten ist 14 Tage gültig und funktioniert einmal. Danach meldest du dich so an:<br>E-Mail: <b>${esc(p.email)}</b><br>PIN: <b style="font-size:22px">${pin}</b>`, { push: false, url: '/einladung/' + tok, force: true });
}
app.post('/api/vorab', auth, leit, async (req, res) => {
  const b = req.body, email = String(b.email || '').trim().toLowerCase(), name = String(b.name || '').trim(), ort = req.me.rolle == 'coo' ? b.ort : req.me.ort;
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !ORTE.includes(ort) || req.me.rolle == 'tl') return res.status(400).json({ err: 'Bitte Name, gültige E-Mail und Standort angeben.' });
  if (q1("SELECT 1 FROM people WHERE lower(email)=? AND status!='ausgetreten'", email)) return res.status(400).json({ err: 'Diese E-Mail-Adresse gibt es schon.' });
  const id = 'v' + crypto.randomBytes(5).toString('hex');
  run("INSERT INTO people(id,name,email,ort,rolle,status,start,vorab) VALUES(?,?,?,?,'gm','aktiv',?,1)", id, name, email, ort, today());
  await einladen(q1('SELECT * FROM people WHERE id=?', id)); res.json({ ok: 1 });
});
app.post('/api/vorab/:id/neu', auth, leit, async (req, res) => { const p = q1("SELECT * FROM people WHERE id=? AND vorab=1 AND status!='ausgetreten'", req.params.id); if (!p || !sieht(req.me, p)) return res.status(404).end(); await einladen(p); res.json({ ok: 1 }); });
const vorabTage = () => Math.max(14, +getS('vorab_tage', 30) || 30);
// Wer schon vor Einführung der Regel eingeladen war, bekommt mindestens 14 Tage Schonfrist
if (!getS('vorab_ab', null)) setS('vorab_ab', today());
const vorabBis = p => p.vorab_bis || Math.max((p.start || today()) + vorabTage(), (getS('vorab_ab', null) || today()) + 14);
function vorabSperren(p) { run("UPDATE people SET status='ausgetreten',pin_hash=NULL,seen=? WHERE id=?", today(), p.id); run('DELETE FROM sessions WHERE pid=?', p.id); run('DELETE FROM push_subs WHERE pid=?', p.id); run('UPDATE invites SET used=-1 WHERE pid=? AND used IS NULL', p.id); run('DELETE FROM verkn WHERE vid=?', p.id); }
app.post('/api/vorab/:id/beenden', auth, leit, (req, res) => { const p = q1('SELECT * FROM people WHERE id=? AND vorab=1', req.params.id); if (!p || !sieht(req.me, p)) return res.status(404).end(); vorabSperren(p); res.json({ ok: 1 }); });
app.post('/api/vorab/:id/verlaengern', auth, leit, (req, res) => { const p = q1("SELECT * FROM people WHERE id=? AND vorab=1 AND status!='ausgetreten'", req.params.id); if (!p || !sieht(req.me, p)) return res.status(404).end(); const bis = Math.max(today(), vorabBis(p)) + Math.min(365, Math.max(7, +req.body?.tage || 90)); run('UPDATE people SET vorab_bis=? WHERE id=?', bis, p.id); res.json({ ok: 1, bis }); });
app.put('/api/vorab-tage', auth, coo, (req, res) => { const t = Math.round(+req.body?.tage); if (!(t >= 14 && t <= 1000)) return res.status(400).json({ err: 'Bitte 14 bis 1000 Tage.' }); setS('vorab_tage', t); res.json({ ok: 1 }); });
// Vorab-Profil mit einer Person aus dem HR-Sheet zusammenführen (z. B. wenn dort eine andere E-Mail steht)
function verknuepfen(vid, hid) {
  const v = q1("SELECT * FROM people WHERE id=? AND vorab=1 AND status!='ausgetreten'", vid), h = q1("SELECT * FROM people WHERE id=? AND vorab IS NULL AND status!='ausgetreten'", hid);
  if (!v || !h || h.rolle == 'coo') return null;
  const tabs = q("SELECT name FROM sqlite_master WHERE type='table'").map(t => t.name).filter(t => t != 'people' && t != 'progress' && q(`PRAGMA table_info(${t})`).some(c => c.name == 'pid'));
  db.exec('BEGIN');
  try {
    for (const g of q('SELECT * FROM progress WHERE pid=?', v.id)) {
      const x = q1('SELECT * FROM progress WHERE pid=? AND cid=?', h.id, g.cid);
      if (!x) run('UPDATE progress SET pid=? WHERE pid=? AND cid=?', h.id, v.id, g.cid);
      else { run('UPDATE progress SET views=?,last=?,vers=?,quiz=?,px=?,pv=? WHERE pid=? AND cid=?', (x.views || 0) + (g.views || 0), Math.max(x.last || 0, g.last || 0) || null, Math.max(x.vers || 0, g.vers || 0), x.quiz || g.quiz || null, x.px || g.px || null, x.pv || g.pv || null, h.id, g.cid); run('DELETE FROM progress WHERE pid=? AND cid=?', v.id, g.cid); }
    }
    run('UPDATE progress SET pv=? WHERE pv=?', h.id, v.id);
    for (const t of tabs) { try { run(`UPDATE OR IGNORE ${t} SET pid=? WHERE pid=?`, h.id, v.id); run(`DELETE FROM ${t} WHERE pid=?`, v.id); } catch {} }
    run('UPDATE people SET pin_hash=COALESCE(pin_hash,?),ds_ack=COALESCE(ds_ack,?),willk=COALESCE(willk,?),prefs=COALESCE(prefs,?),eingeladen=COALESCE(eingeladen,?),fest=?,seen=COALESCE(seen,?) WHERE id=?', v.pin_hash, v.ds_ack, v.willk, v.prefs, today(), today(), v.seen, h.id);
    if (v.photo && !h.photo) { run('UPDATE people SET photo=?,photo_ok=? WHERE id=?', v.photo, v.photo_ok, h.id); try { fs.renameSync(path.join(DATA, 'photos', v.id + '.jpg'), path.join(DATA, 'photos', h.id + '.jpg')); } catch {} }
    run('DELETE FROM verkn WHERE vid=? OR hid=?', v.id, h.id); run('DELETE FROM people WHERE id=?', v.id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  const p = q1('SELECT * FROM people WHERE id=?', h.id);
  notify(p, 'merge|' + h.id, 'Deine Personalnummer bei Showdown Crew', `Du bist jetzt fest im Team. Deine Personalnummer ist <b>${esc(h.id)}</b>. Deine bisherigen Kurse sind übernommen${p.pin_hash == v.pin_hash ? ', und deine PIN bleibt gleich' : ''}. Anmelden kannst du dich mit Personalnummer oder mit dieser E-Mail-Adresse: <b>${esc(p.email || '')}</b>.`, { url: '/' });
  return p;
}
const namensSchluessel = n => slug(String(n || '')).split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ');
// Für die Vorschau als bestimmte Person: alle aktiven Personen, die mit den meisten kommenden Schichten zuerst
app.get('/api/vorschau-leute', auth, red, (req, res) => { const n = Object.fromEntries(q('SELECT pid,count(*) n FROM schichten WHERE pid IS NOT NULL AND ende>? GROUP BY pid', Date.now()).map(x => [x.pid, x.n]));
  res.json(q("SELECT id,name,ort FROM people WHERE status='aktiv' AND rolle!='coo'").map(p => ({ ...p, n: n[p.id] || 0 })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))); });
app.post('/api/verknuepfen', auth, (req, res) => {
  if (RANG[req.me.rolle] < 2) return res.status(403).json({ err: 'Keine Berechtigung.' });
  const vid = String(req.body?.vid || ''), hid = String(req.body?.hid || '').trim();
  const v = q1("SELECT * FROM people WHERE id=? AND vorab=1 AND status!='ausgetreten'", vid), h = q1("SELECT * FROM people WHERE id=? AND vorab IS NULL AND status!='ausgetreten'", hid);
  if (!v || !sieht(req.me, v)) return res.status(404).json({ err: 'Vorab-Person nicht gefunden.' });
  if (!h || h.rolle == 'coo') return res.status(404).json({ err: 'Unter dieser Personalnummer gibt es niemanden aus dem HR-Sheet.' });
  if (req.me.rolle != 'coo' && h.ort != req.me.ort) return res.status(403).json({ err: 'Diese Person gehört zu einem anderen Standort. Bitte den COO verknüpfen lassen.' });
  if (req.body?.pruefen) return res.json({ name: h.name, ort: h.ort, email: h.email });
  try { verknuepfen(v.id, h.id); } catch (e) { return res.status(500).json({ err: e.message }); }
  res.json({ ok: 1 });
});
app.post('/api/verknuepfen/ablehnen', auth, async (req, res) => {
  if (RANG[req.me.rolle] < 2) return res.status(403).json({ err: 'Keine Berechtigung.' });
  const x = q1('SELECT * FROM verkn WHERE vid=? AND hid=?', String(req.body?.vid || ''), String(req.body?.hid || '')); if (!x) return res.json({ ok: 1 });
  run('DELETE FROM verkn WHERE vid=? AND hid=?', x.vid, x.hid);
  const h = q1('SELECT * FROM people WHERE id=?', x.hid); if (h && h.email && h.status == 'aktiv' && !h.eingeladen && !q1('SELECT 1 FROM verkn WHERE hid=?', h.id)) await willkommen(h);
  res.json({ ok: 1 });
});
// Vorab-Profil wird zur echten Person, sobald die E-Mail mit Personalnummer auftaucht
function uebernehmen(neuId, email) {
  const v = email && q1("SELECT * FROM people WHERE lower(email)=lower(?) AND (vorab=1 OR rolle='coo') AND status!='ausgetreten'", email); if (!v || q1('SELECT 1 FROM people WHERE id=?', neuId)) return null;
  db.exec('BEGIN');
  try {
    run('UPDATE people SET id=?,vorab=NULL,fest=? WHERE id=?', neuId, v.rolle == 'coo' ? null : today(), v.id);
    for (const t of ['progress', 'sessions', 'push_subs', 'aend_ack']) run(`UPDATE ${t} SET pid=? WHERE pid=?`, neuId, v.id);
    run('UPDATE invites SET pid=? WHERE pid=?', neuId, v.id); run('UPDATE progress SET pv=? WHERE pv=?', neuId, v.id); run('DELETE FROM verkn WHERE vid=?', v.id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  try { fs.renameSync(path.join(DATA, 'photos', v.id + '.jpg'), path.join(DATA, 'photos', neuId + '.jpg')); } catch {}
  const p = q1('SELECT * FROM people WHERE id=?', neuId); if (v.rolle == 'coo') return p;
  notify(p, 'merge|' + neuId, 'Deine Personalnummer bei Showdown Crew', `Du bist jetzt fest im Team. Deine Personalnummer ist <b>${esc(neuId)}</b>. Deine bisherigen Kurse sind übernommen, und deine PIN bleibt gleich. Anmelden kannst du dich mit Personalnummer oder E-Mail.`, { url: '/' });
  return p;
}

// Personen von Hand (bis das HR-Sheet angebunden ist) und PIN
app.post('/api/personen', auth, coo, async (req, res) => {
  const b = req.body, id = String(b.id || '').trim(); if (!/^[\w-]{1,20}$/.test(id) || !b.name || !ORTE.concat('alle').includes(b.ort) || !ROLLE[b.rolle]) return res.status(400).json({ err: 'Bitte Personalnummer, Name, Standort und Rolle angeben.' });
  if (q1('SELECT 1 FROM people WHERE id=?', id)) return res.status(400).json({ err: 'Diese Personalnummer gibt es schon.' });
  const ue = uebernehmen(id, b.email); if (ue) { run('UPDATE people SET name=?,ort=?,rolle=? WHERE id=?', b.name.trim(), b.ort, b.rolle, id); return res.json({ ok: 1, msg: 'Vorab-Profil übernommen. Bisherige Kurse sind angerechnet.' }); }
  if (b.rolle == 'coo' || b.rolle == 'red') b.ort = 'alle';
  run("INSERT INTO people(id,name,email,ort,rolle,status,start) VALUES(?,?,?,?,?,'aktiv',?)", id, b.name.trim(), String(b.email || '').trim(), b.ort, b.rolle, today());
  await willkommen(q1('SELECT * FROM people WHERE id=?', id), false, true); res.json({ ok: 1, msg: live() ? undefined : 'Angelegt. Testbetrieb: Die PIN-Mail ging trotzdem raus, weil du die Person von Hand angelegt hast.' });
});
// Redaktion als Zusatzrecht an- oder ausschalten (nur COO)
app.post('/api/buzzer-url', auth, coo, (req, res) => { setS('buzzer_url', String(req.body?.url || '').trim().slice(0, 300)); res.json({ ok: 1 }); });
app.post('/api/praesentation', auth, coo, (req, res) => { setS('praesentation', !!req.body?.an); res.json({ ok: 1 }); });
app.post('/api/personen/:id/redaktion', auth, coo, (req, res) => {
  const p = q1("SELECT * FROM people WHERE id=? AND status='aktiv'", req.params.id); if (!p || p.rolle == 'coo') return res.status(400).json({ err: 'Nicht möglich.' });
  const an = !!req.body?.an; if (!an && p.rolle == 'red') return res.status(400).json({ err: 'Diese Person hat nur die Redaktion. Bitte über „Rolle“ ändern.' });
  run('UPDATE people SET redaktion=? WHERE id=?', an ? 1 : null, p.id);
  if (an) notify(p, null, 'Du bist jetzt auch in der Redaktion', 'Unter „Redaktion öffnen“ kannst du Kurse, Preise, Wiki, Pläne und Medien pflegen. Deine Game-Master-Ansicht bleibt wie gewohnt.', { mail: false, force: true });
  res.json({ ok: 1 });
});
// Nur-Redaktion zusätzlich zum Game Master an einem Standort machen (Redaktion bleibt als Zusatzrecht)
app.post('/api/personen/:id/auchgm', auth, coo, (req, res) => {
  const p = q1("SELECT * FROM people WHERE id=? AND status='aktiv' AND rolle='red'", req.params.id), ort = String(req.body?.ort || '');
  if (!p || !ORTE.includes(ort)) return res.status(400).json({ err: 'Bitte einen Standort wählen.' });
  run("UPDATE people SET rolle='gm',ort=?,redaktion=1 WHERE id=?", ort, p.id); run('DELETE FROM sessions WHERE pid=?', p.id);
  notify(p, null, 'Du bist jetzt Game Master und Redaktion', 'Oben in der App wechselst du zwischen beiden Ansichten. Bitte melde dich einmal neu an.', { mail: false, force: true });
  res.json({ ok: 1 });
});
app.post('/api/personen/:id/rolle', auth, leit, (req, res) => {
  const p = q1("SELECT * FROM people WHERE id=? AND status!='ausgetreten'", req.params.id), r = req.body.rolle;
  const erlaubt = req.me.rolle == 'coo' ? ['gm', 'tl', 'red'] : ['gm', 'tl'];  // Redaktion vergibt nur der COO
  if (!p || !(sieht(req.me, p) || (req.me.rolle == 'coo' && p.rolle == 'red')) || !erlaubt.includes(p.rolle) || !erlaubt.includes(r) || !['coo', 'sl'].includes(req.me.rolle)) return res.status(403).json({ err: 'Das darfst du nicht ändern.' });
  run('UPDATE people SET rolle=? WHERE id=?', r, p.id); run('DELETE FROM sessions WHERE pid=?', p.id);
  notify(p, null, r == 'tl' ? 'Du bist jetzt Teamlead' : r == 'red' ? 'Du bist jetzt in der Redaktion' : 'Deine Rolle wurde geändert', r == 'tl' ? 'Du kannst jetzt Praxisabnahmen machen und siehst deinen Standort. Bitte melde dich einmal neu an.' : r == 'red' ? 'Du kannst jetzt Kurse, Preise, Wiki, Pläne und Medien pflegen. Bitte melde dich einmal neu an.' : 'Du bist jetzt wieder als Game Master eingetragen.', { mail: false });
  res.json({ ok: 1 });
});
app.post('/api/personen/:id/pin', auth, leit, async (req, res) => { const p = q1('SELECT * FROM people WHERE id=?', req.params.id); if (!p || !sieht(req.me, p)) return res.status(404).end(); await willkommen(p, true, true); res.json({ ok: 1 }); });
async function willkommen(p, neuePin, force) {
  if (!live() && !force && p.rolle != 'coo') return null;
  const pin = newPin(); run('UPDATE people SET pin_hash=?,fails=0,locked_until=0,eingeladen=? WHERE id=?', hash(pin), today(), p.id);
  await notify(p, `pin|${p.id}|${Date.now()}`, neuePin ? 'Deine neue PIN für Showdown Crew' : 'Willkommen bei Showdown Crew', `${neuePin ? '' : 'Hier lernst du alle Spiele und Abläufe. '}Melde dich an unter <b>${esc(BASE_URL.replace(/^https?:\/\//, ''))}</b><br><br>Personalnummer: <b>${esc(p.id)}</b><br>PIN: <b style="font-size:22px">${pin}</b><br><br>Tipp: Leg die App auf deinen Startbildschirm, dann bekommst du Push-Nachrichten.`, { push: false, force: true });
  return pin;
}

// HR-Abgleich aus dem Google Sheet (per Apps Script)
// Bewusst streng: Volle Rechte (COO) nur bei exakt „COO“, sonst Standortleitung, Teamlead oder Game Master.
const COO_NAME = (ENV.COO_NAME || 'Philipp Dieckmann').toLowerCase();
// Titel aus dem HR-Sheet: Geschäftsführer → COO nur für Philipp Dieckmann, andere Geschäftsführer werden nicht übernommen.
// „Standortleitung …“ → Standortleitung, „Gamemaster“ und alles andere → Game Master. Teamleads legt ihr in der App fest.
const rolleVon = (s, name) => { s = String(s || '').toLowerCase().trim(); if (/gesch(ä|ae)ftsf|^coo$/.test(s)) return String(name || '').toLowerCase().trim() == COO_NAME ? 'coo' : 'skip'; return /standortleit/.test(s) ? 'sl' : 'gm'; };
const statusVon = s => { s = String(s || '').toLowerCase(); return /aus|ende|inaktiv|gekünd/.test(s) ? 'ausgetreten' : /paus|eltern|krank|ruh/.test(s) ? 'pausiert' : 'aktiv'; };
// Historie der Showdown-Einsätze aus dem Ordio-Sheet (Apps Script einsaetze-sync.gs). Nur Zählwerte, keine Löhne.
app.post('/api/einsaetze-sync', express.json({ limit: '5mb' }), (req, res) => {
  const t = String(req.get('x-token') || '').trim(); if (!t || ![ENV.HR_TOKEN, ENV.SCHICHT_TOKEN].filter(Boolean).includes(t)) return res.status(403).json({ err: 'Falscher Schlüssel' });
  const b = req.body || {}, bis = +b.bis; if (!bis || !Array.isArray(b.leute)) return res.status(400).json({ err: 'bis oder leute fehlt' });
  let ok = 0; const unbekannt = [];
  db.exec('BEGIN'); try { run('DELETE FROM einsatz_hist');
    for (const l of b.leute) { const nr = String(l.nr || '').trim(); if (!nr) continue; const p = q1('SELECT id FROM people WHERE id=?', nr); if (!p) { unbekannt.push(nr); continue; }
      run('INSERT OR REPLACE INTO einsatz_hist(pid,n,min,erster,letzter,jahre,orte,wrap) VALUES(?,?,?,?,?,?,?,?)', p.id, +l.n || 0, +l.min || 0, +l.erster || null, +l.letzter || null, JSON.stringify(l.jahre || {}), JSON.stringify(l.orte || {}), JSON.stringify(l.wrap || {})); ok++; }
    db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); return res.status(500).json({ err: e.message }); }
  if (b.shows && typeof b.shows == 'object') setS('einsatz_shows', b.shows); wrapCache.clear();
  setS('einsatz_bis', bis); setS('einsatz_last', { zeit: new Date().toLocaleString('de-DE'), personen: ok, unbekannt: unbekannt.length });
  res.json({ ok: true, personen: ok, unbekannt: unbekannt.length, bis: new Date(bis).toLocaleDateString('de-DE') });
});
app.post('/api/hr-sync', async (req, res) => {
  if (!ENV.HR_TOKEN || req.get('x-token') !== ENV.HR_TOKEN) return res.status(403).json({ err: 'Falscher Schlüssel' });
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [], bericht = { neu: 0, geaendert: 0, ausgetreten: 0, fehler: [] }, ids = new Set();
  const feld = (r, ...n) => { for (const k of Object.keys(r)) if (n.some(x => k.toLowerCase().replace(/[^a-zäöü]/g, '').includes(x))) return String(r[k] ?? '').trim(); return ''; };
  for (const r of rows) {
    const tel = feld(r, 'telefon', 'handy', 'mobil', 'phone'), id = feld(r, 'personalnummer', 'persnr', 'nummer'), name = feld(r, 'name');
    let email = feld(r, 'email', 'mail'); const ortT = feld(r, 'standort', 'ort'), st = statusVon(feld(r, 'status')), rolle = rolleVon(feld(r, 'rolle', 'titel', 'position', 'funktion'), name);
    if (!id) continue; ids.add(id); if (rolle == 'skip') continue;
    const ort = rolle == 'coo' ? 'alle' : ORTE.find(o => slug(o) == slug(ortT)); if (!ort) { bericht.fehler.push(`${id}: Standort „${ortT}“ unbekannt`); continue; }
    const alt = q1('SELECT * FROM people WHERE id=?', id);
    if (!email && alt?.email) { email = alt.email; bericht.mailAusOrdio = (bericht.mailAusOrdio || 0) + 1; }
    if (!email && st == 'aktiv') bericht.fehler.push(`${id}: E-Mail fehlt`);
    // Steht jemand mit Rolle „Redaktion“ im HR-Sheet, bekommt er seine Rolle von dort und behält die Redaktion als Zusatzrecht
    if (alt?.rolle == 'red' && rolle != 'coo') { run('UPDATE people SET redaktion=1 WHERE id=?', id); alt.redaktion = 1; }
    const rolleNeu = alt => alt && alt.rolle == 'tl' && rolle == 'gm' ? 'tl' : rolle;
    if (tel) setTimeout(() => run('UPDATE people SET telefon=? WHERE id=?', tel.slice(0, 40), id), 0);
    { const ev = feld(r, 'eintritt', 'beginn', 'startdatum'); let ed = null, m; if ((m = ev.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/))) ed = Math.floor(Date.UTC(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]) / 864e5); else if ((m = ev.match(/^(\d{4})-(\d{2})-(\d{2})/))) ed = Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5); if (ed) setTimeout(() => run('UPDATE people SET eintritt=? WHERE id=?', ed, id), 0); }
    { const gm = feld(r, 'geburt').match(/^(\d{1,2})\.(\d{1,2})/); const gv = gm && +gm[2] >= 1 && +gm[2] <= 12 && +gm[1] >= 1 && +gm[1] <= 31 ? String(+gm[2]).padStart(2, '0') + '-' + String(+gm[1]).padStart(2, '0') : null; setTimeout(() => run('UPDATE people SET geb=? WHERE id=?', gv, id), 0); }
    if (!alt && st != 'ausgetreten' && uebernehmen(id, email)) { run('UPDATE people SET name=?,ort=?,rolle=?,status=? WHERE id=?', name, ort, rolle, st, id); bericht.uebernommen = (bericht.uebernommen || 0) + 1; continue; }
    if (!alt) { if (st == 'ausgetreten') continue; run('INSERT INTO people(id,name,email,ort,rolle,status,start) VALUES(?,?,?,?,?,?,?)', id, name, email, ort, rolle, st, today()); bericht.neu++;
      const ns = namensSchluessel(name), kand = ns ? q("SELECT id,name,ort FROM people WHERE vorab=1 AND status!='ausgetreten'").filter(v => namensSchluessel(v.name) == ns) : [];
      if (kand.length) { for (const v of kand) run('INSERT OR IGNORE INTO verkn VALUES(?,?,?)', v.id, id, today()); bericht.verknuepfen = (bericht.verknuepfen || 0) + 1;
        for (const l of q("SELECT * FROM people WHERE status='aktiv' AND (rolle='coo' OR (rolle='sl' AND ort=?))", ort)) notify(l, 'verkn|' + id + '|' + l.id, 'Bitte prüfen: Vorab-Profil verknüpfen?', `${esc(name)} (Personalnummer ${esc(id)}) ist neu im HR-Sheet, aber mit einer anderen E-Mail-Adresse als im Vorab-Onboarding. Ist das dieselbe Person? Bitte in der App unter Personen bestätigen, damit die erledigten Kurse übernommen werden.`, { push: true, mail: false, url: '/' });
        continue; }
      if (email && st == 'aktiv') await willkommen(q1('SELECT * FROM people WHERE id=?', id)); continue; }
    if (alt.name != name || alt.email != email || alt.ort != ort || alt.rolle != rolleNeu(alt) || alt.status != st) {
      run('UPDATE people SET name=?,email=?,ort=?,rolle=?,status=? WHERE id=?', name, email, ort, rolleNeu(alt), st, id); bericht.geaendert++;
      if (st == 'ausgetreten' && alt.status != 'ausgetreten') { bericht.ausgetreten++; run('DELETE FROM sessions WHERE pid=?', id); run('DELETE FROM push_subs WHERE pid=?', id); try { fs.unlinkSync(path.join(DATA, 'photos', id + '.jpg')); } catch {} run('UPDATE people SET photo=NULL,photo_ok=NULL,pin_hash=NULL,seen=? WHERE id=?', today(), id); }
    }
  }
  const fehlt = rows.length ? q("SELECT id,name FROM people WHERE status!='ausgetreten' AND vorab IS NULL AND COALESCE(demo,0)=0").filter(p => !ids.has(p.id)) : [];
  if (fehlt.length) bericht.fehler.push(`Nicht mehr im Sheet (nicht gesperrt): ${fehlt.map(p => p.name).join(', ')}`);
  if (bericht.fehler.length) { const c = q1("SELECT * FROM people WHERE rolle='coo' AND status='aktiv'"); if (c) notify(c, 'hr|' + c.id + '|' + today() + '|' + crypto.createHash('md5').update(bericht.fehler.join()).digest('hex'), 'HR-Abgleich: bitte prüfen', bericht.fehler.map(esc).join('<br>'), { push: false }); }
  setS('hr_last', { tag: today(), zeit: new Date().toLocaleString('de-DE'), ...bericht });
  res.json(bericht);
});

// ---------- Updates über GitHub (Updater läuft als eigener Systemdienst) ----------
const UF = n => path.join(DATA, n);
function updateInfo() {
  const rd = n => { try { return fs.readFileSync(UF(n), 'utf8').trim(); } catch { return null; } };
  const av = rd('update-available'), [commit, ...text] = (av || '').split('\n');
  return { verfuegbar: av ? { commit: commit.slice(0, 7), text: text.join(' ') } : null, angefragt: fs.existsSync(UF('update-requested')), status: rd('update-status'), version: (rd('.deployed') || 'manuell').slice(0, 7) };
}
// ---------- KI-Assistent: antwortet nur aus den Inhalten der App ----------
const kiZaehler = {};
app.post('/api/frage', auth, async (req, res) => {
  const me = req.me, frage = String(req.body?.frage || '').trim().slice(0, 600); if (frage.length < 3) return res.status(400).json({ err: 'Bitte eine Frage eingeben.' });
  if (!ENV.GEMINI_API_KEY) return res.status(400).json({ err: 'Die KI ist noch nicht eingerichtet.' });
  const h = Math.floor(Date.now() / 3600e3), z = kiZaehler[me.id] = kiZaehler[me.id]?.h == h ? kiZaehler[me.id] : { h, n: 0 }; if (++z.n > 30) return res.status(429).json({ err: 'Zu viele Fragen in dieser Stunde. Bitte später noch einmal.' });
  const M = model(), werte = q('SELECT * FROM werte'), W = t => String(t || '').replace(/\{\{(\w+)\}\}/g, (m, k) => werte.find(w => w.id == k)?.wert ?? m);
  const orte = me.rolle == 'coo' ? ORTE : [me.ort], N = ABSCHN_N;
  const quellen = [];
  for (const c of M.zug(me)) quellen.push({ q: 'Kurs: ' + c.titel, t: (c.nr ? 'Kursnummer: ' + c.nr + '\n' : '') + (KATS[c.kat] ? 'Kategorie: ' + KATS[c.kat] + '\n' : '') + Object.entries(N).map(([k, n]) => c.t[k] && !/^\s*\[FEHLT\]/i.test(c.t[k]) ? `${n}:\n${W(c.t[k])}` : '').filter(Boolean).join('\n') });
  for (const w of q('SELECT * FROM wiki')) if (w.ort == 'alle' || orte.includes(w.ort)) quellen.push({ q: 'Wiki: ' + w.titel, t: W(w.text) });
  for (const o of orte) { const d = J(q1('SELECT data FROM standorte WHERE ort=?', o)?.data, {}); const t = Object.values(d).filter(x => typeof x == 'string').join('\n'); if (t) quellen.push({ q: 'Standort ' + o, t }); }
  for (const k of q('SELECT * FROM ki_wissen')) if (k.ort == 'alle' || orte.includes(k.ort)) quellen.push({ q: 'Info: ' + k.frage, t: W(k.antwort) });
  if (werte.length) quellen.push({ q: 'Aktuelle Preise und Werte', t: werte.map(w => `${w.name}: ${w.wert}`).join('\n') });
  const verlauf = (Array.isArray(req.body.verlauf) ? req.body.verlauf : []).slice(-3).map(x => `Frage: ${String(x.f || '').slice(0, 300)}\nAntwort: ${String(x.a || '').slice(0, 600)}`).join('\n\n');
  const prompt = `Du bist der Assistent der internen App „Showdown Crew“ von Your Showdown (Gameshow-Teamevents). Du hilfst ${ROLLE[me.rolle]}s am Standort ${me.ort}.
Beantworte die Frage AUSSCHLIESSLICH mit den Inhalten unten. Erfinde nichts, ergänze kein Allgemeinwissen über Regeln, Preise oder Abläufe. Steht die Antwort nicht in den Inhalten, sag in einem Satz, dass die App dazu noch nichts enthält. Verweise NICHT an Standortleitung oder Teamlead. Kurz, klar, Du-Form, Deutsch, ohne Einleitung. Bei Abläufen nummerierte Schritte, je Schritt eine Zeile, beginnend mit „1. “. Fett mit **Wort**. Nenne im Antworttext keine Quellen und schreibe nicht, woher die Information stammt.
Schreibe zuerst nur die Antwort als Text. Ganz am Ende, jeweils in einer eigenen Zeile:
§§QUELLEN: Namen der genutzten Inhalte genau wie nach ### angegeben, getrennt mit |
§§STATUS: beantwortet  (oder: offen, wenn die Inhalte die Frage nicht beantworten)
${verlauf ? '\nBisheriges Gespräch:\n' + verlauf + '\n' : ''}
INHALTE:
${quellen.map(x => `### ${x.q}\n${x.t}`).join('\n\n').slice(0, 300000)}

FRAGE: ${frage}`;
  res.set({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' }); res.flushHeaders?.();
  const send = o => res.write(JSON.stringify(o) + '\n');
  let voll = '', gesendet = 0; const t0 = Date.now(); let t1 = 0;
  try {
    const u = await geminiStream(prompt, ENV.GEMINI_KI_MODEL || MODEL, t => { if (!t1) t1 = Date.now(); voll += t; const k = voll.indexOf('§'), sicher = k >= 0 ? k : Math.max(gesendet, voll.length - 1); if (sicher > gesendet) { send({ t: voll.slice(gesendet, sicher) }); gesendet = sicher; } });
    log('KI-Frage', `${u.modell}, ${u.ein} Tokens rein, erstes Wort nach ${((t1 - t0) / 1000).toFixed(1)} s, fertig nach ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    const k = voll.indexOf('§§'), text = (k >= 0 ? voll.slice(0, k) : voll).trim(), meta = k >= 0 ? voll.slice(k) : '';
    if (gesendet < text.length) send({ t: text.slice(gesendet) });
    const offen = /§§STATUS:\s*offen/i.test(meta), qs = ((meta.match(/§§QUELLEN:([^\n]*)/) || [])[1] || '').split('|').map(x => x.trim()).filter(x => quellen.some(y => y.q == x)).slice(0, 4);
    const ziele = qs.map(x => { if (x.startsWith('Kurs: ')) { const c = M.zug(me).find(c => c.titel == x.slice(6)); return c && { n: x, a: 'kurs', x: c.id }; } if (x.startsWith('Wiki: ')) { const w = q1('SELECT id FROM wiki WHERE titel=?', x.slice(6)); return w && { n: x, a: 'wikia', x: w.id }; } if (x.startsWith('Standort ')) return { n: x, a: 'tab', x: 'standort' }; return x.startsWith('Info: ') ? null : { n: x }; }).filter(Boolean);
    run('INSERT INTO ki_fragen(pid,ort,frage,antwort,quellen,offen,ts,tok_ein,tok_aus,modell) VALUES(?,?,?,?,?,?,?,?,?,?)', me.id, me.ort, frage, text, JSON.stringify(qs), offen ? 1 : 0, Date.now(), u.ein, u.aus, u.modell);
    let zusatz = '';
    if (offen) { zusatz = '\n\nIch habe deine Frage an den COO weitergeleitet, damit die Antwort in die App kommt.'; for (const c of q("SELECT * FROM people WHERE rolle='coo' AND status='aktiv'")) if (c.id != me.id) notify(c, null, 'Offene KI-Frage', `${me.name} (${me.ort}): ${frage}`, { mail: false, url: '/#kifragen' }); }
    send({ ende: 1, antwort: text + zusatz, zusatz, quellen: ziele, beantwortet: !offen }); res.end();
  } catch (e) { log('KI-Frage', e.message); send({ fehler: 'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.' }); res.end(); }
});
// Sprachnachricht -> Text (Aufnahme im Browser, Umwandlung mit ffmpeg, Abschrift mit Gemini)
app.post('/api/diktat', auth, (req, res) => {
  const chunks = []; let n = 0; req.on('data', d => { n += d.length; if (n < 6e6) chunks.push(d); });
  req.on('end', async () => {
    if (n >= 6e6) return res.status(400).json({ err: 'Die Aufnahme ist zu lang. Bitte höchstens 1 Minute.' });
    if (n < 1000) return res.status(400).json({ err: 'Die Aufnahme ist leer.' });
    const id = crypto.randomBytes(6).toString('hex'), ein = path.join(DATA, 'raw', `diktat-${id}`), aus = ein + '.mp3';
    try {
      fs.writeFileSync(ein, Buffer.concat(chunks)); await ff(['-i', ein, '-t', '90', '-ac', '1', '-ar', '16000', '-af', 'dynaudnorm', '-b:a', '32k', aus]);
      const dauer = await dauerVon(aus).catch(() => 0); log('Diktat', req.me.id, req.headers['content-type'], n, 'Bytes', Math.round(dauer * 10) / 10, 's');
      let text = ''; await geminiStream([{ inlineData: { mimeType: 'audio/mp3', data: fs.readFileSync(aus).toString('base64') } }, { text: 'Schreibe diese deutsche Sprachnachricht wörtlich als Text ab. Nur der gesprochene Text, ohne Zusätze, ohne Anführungszeichen. Ist nichts Verständliches zu hören, antworte mit einem leeren Text.' }], MODEL, t => text += t);
      log('Diktat Ergebnis', text.trim().length, 'Zeichen'); res.json({ text: text.trim(), dauer });
    } catch (e) { log('Diktat Fehler', e.message); res.status(502).json({ err: 'Die Aufnahme konnte nicht umgewandelt werden. Bitte noch einmal versuchen oder tippen.' + (req.me.rolle == 'coo' ? ' (' + e.message.slice(0, 160) + ')' : '') }); }
    finally { for (const f of [ein, aus]) try { fs.unlinkSync(f); } catch {} }
  });
});
app.post('/api/ki-fragen/:id/antwort', auth, red, (req, res) => {
  const f = q1('SELECT * FROM ki_fragen WHERE id=?', +req.params.id), t = String(req.body?.antwort || '').trim().slice(0, 4000); if (!f) return res.status(404).end(); if (t.length < 2) return res.status(400).json({ err: 'Bitte eine Antwort eingeben.' });
  const ort = req.body.ort && ORTE.includes(req.body.ort) ? req.body.ort : 'alle';
  run('INSERT INTO ki_wissen(frage,antwort,ort,von,ts) VALUES(?,?,?,?,?)', f.frage, t, ort, req.me.name, Date.now());
  run('UPDATE ki_fragen SET offen=2 WHERE id=?', f.id);
  const p = q1('SELECT * FROM people WHERE id=?', f.pid); if (p && p.id != req.me.id) notify(p, null, 'Antwort auf deine Frage', `„${esc(f.frage)}“: ${esc(t.slice(0, 300))}`, { mail: false });
  res.json({ ok: 1 });
});
// ---------- Sicherung aller Inhalte als ZIP ----------
const dateiname = t => String(t || 'ohne-titel').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'ohne-titel';
app.get('/api/backup.zip', auth, coo, (req, res) => {
  const archiver = require('archiver'), mitVideo = req.query.videos == '1', werte = q('SELECT * FROM werte'), W = t => String(t || '').replace(/\{\{(\w+)\}\}/g, (m, k) => werte.find(w => w.id == k)?.wert ?? m);
  const stamp = new Date().toISOString().slice(0, 10), zip = archiver('zip', { zlib: { level: mitVideo ? 1 : 6 } });
  res.set({ 'content-type': 'application/zip', 'content-disposition': `attachment; filename="Showdown-Crew-Sicherung-${stamp}${mitVideo ? '-mit-Videos' : ''}.zip"`, 'cache-control': 'no-store' });
  zip.on('error', e => { log('Backup', e.message); res.destroy(e); }); zip.pipe(res);
  const N = ABSCHN_N, phasen = getS('phasen', []);
  const kurse = q("SELECT * FROM courses WHERE status!='entwurf' OR length(titel)>0 ORDER BY id").map(course);
  for (const c of kurse) {
    const ord = `Kurse/${String(c.id).padStart(3, '0')}-${dateiname(c.titel)}${c.status == 'live' ? '' : '-' + c.status}/`;
    const md = [`# ${c.titel}`, '', `- Kategorie: ${KATS[c.kat] || '–'}`, `- Art: ${c.art == 'training' ? 'Training (Video, Quiz, Praxis)' : 'Info (Video, Quiz)'}`, `- Status: ${c.status}`, `- Version: ${c.version}`, `- ${c.phase ? 'Onboarding-Phase ' + c.phase + (phasen[c.phase - 1]?.n ? ' (' + phasen[c.phase - 1].n + ')' : '') : 'Neuerung vom ' + (c.tag ? new Date(c.tag * 864e5).toLocaleDateString('de-DE') : '–')}`, `- Standorte: ${(c.orte || []).join(', ')}`, `- Frist: ${c.frist} Tage${c.art == 'training' ? ', Praxis ' + c.pfrist + ' Tage' : ''}`, '',
      ...Object.entries(N).filter(([k]) => c.t[k]).flatMap(([k, n]) => [`## ${n}`, '', W(c.t[k]), '']),
      '## Quiz', '', ...c.fragen.filter(f => f.f).flatMap((f, i) => [`${i + 1}. ${W(f.f)}`, `   - Richtig: ${W(f.a[0])}`, ...f.a.slice(1).map(x => `   - Falsch: ${W(x)}`), '']),
      ...(c.praxis.length ? ['## Praxisabnahme', '', ...c.praxis.map(x => `- ${W(x)}`), ''] : [])].join('\n');
    zip.append(md, { name: ord + 'Anleitung.md' });
    if (c.transkript) zip.append(c.transkript, { name: ord + 'Transkript.txt' });
    const vtt = path.join(DATA, 'videos', `k${c.id}.vtt`); if (fs.existsSync(vtt)) zip.file(vtt, { name: ord + 'Untertitel.vtt' });
    const v = c.video && path.join(DATA, 'videos', path.basename(c.video)); if (mitVideo && v && fs.existsSync(v)) zip.file(v, { name: ord + 'Video' + path.extname(v), store: true });
  }
  for (const w of q('SELECT * FROM wiki ORDER BY kat,titel')) zip.append(`# ${w.titel}\n\n- Kategorie: ${w.kat}\n- Standort: ${w.ort == 'alle' ? 'Alle' : w.ort}\n- Stand: ${w.upd ? new Date(w.upd * 864e5).toLocaleDateString('de-DE') : ''}\n\n${W(w.text)}\n`, { name: `Wiki/${dateiname(w.kat)}/${dateiname(w.titel)}.md` });
  for (const r of q('SELECT * FROM standorte')) { const d = J(r.data, {}); zip.append(`# Standort ${r.ort}\n\n` + Object.entries(d).filter(([, v]) => typeof v == 'string' && v).map(([k, v]) => `## ${k}\n\n${v}\n`).join('\n'), { name: `Standorte/${dateiname(r.ort)}.md` }); }
  for (const p of q('SELECT * FROM plaene')) { const f = path.join(DATA, 'plaene', p.datei || '-'); if (fs.existsSync(f)) zip.file(f, { name: `Plaene/${p.ort}/${p.datei}` }); }
  const z = v => '"' + String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"', csv = (k, rows) => '﻿' + [k, ...rows].map(r => r.map(z).join(';')).join('\r\n') + '\r\n';
  zip.append(csv(['Name', 'Wert', 'Kürzel'], werte.map(w => [w.name, w.wert, '{{' + w.id + '}}'])), { name: 'Preise-und-Werte.csv' });
  zip.append(csv(['Name', 'Alt', 'Neu', 'Datum'], q('SELECT * FROM aend ORDER BY id').map(a => [a.name, a.alt, a.neu, new Date(a.tag * 864e5).toLocaleDateString('de-DE')])), { name: 'Preis-Aenderungen.csv' });
  zip.append(kiWissenCsv(), { name: 'KI-Ergaenzungen.csv' });
  zip.append(`Sicherung von Showdown Crew, erstellt am ${new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })} von ${req.me.name}.\n\nEnthalten: Kurse (Anleitung, Quiz, Praxis, Untertitel${mitVideo ? ', Videos' : ''}), Wiki, Standortinfos, Ablauf- und Slotpläne, Preise, KI-Ergänzungen.\nNicht enthalten: Personen, Fortschritte und Nachweise. Die liegen in der täglichen Datenbanksicherung auf dem Server.\n.md-Dateien lassen sich mit jedem Texteditor öffnen.\n`, { name: 'LIESMICH.txt' });
  zip.finalize(); log('Sicherung heruntergeladen von', req.me.name, mitVideo ? 'mit Videos' : 'ohne Videos');
});
app.get('/api/backup/info', auth, coo, (req, res) => { let b = 0; for (const c of q("SELECT video FROM courses WHERE video IS NOT NULL")) { try { b += fs.statSync(path.join(DATA, 'videos', path.basename(c.video))).size; } catch {} } res.json({ videoMB: Math.round(b / 1e6) }); });
function kiWissenCsv() {
  const z = v => '"' + String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
  const zeilen = q('SELECT * FROM ki_wissen ORDER BY ts DESC').map(w => [new Date(w.ts).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }), w.ort == 'alle' ? 'Alle Standorte' : w.ort, w.frage, w.antwort, w.von].map(z).join(';'));
  return '﻿' + ['Datum', 'Gilt für', 'Frage', 'Antwort', 'Von'].map(z).join(';') + '\r\n' + zeilen.join('\r\n') + '\r\n';
}
const csvName = () => `KI-Ergaenzungen-${new Date().toISOString().slice(0, 10)}.csv`;
app.get('/api/ki-wissen.csv', auth, red, (req, res) => { res.set({ 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${csvName()}"`, 'cache-control': 'no-store' }).send(kiWissenCsv()); });
app.post('/api/ki-wissen/mail', auth, red, async (req, res) => {
  if (!mailer) return res.status(400).json({ err: 'Der Mailversand ist nicht eingerichtet.' });
  if (!req.me.email) return res.status(400).json({ err: 'Für dein Konto ist keine E-Mail-Adresse hinterlegt.' });
  const n = q1('SELECT count(*) n FROM ki_wissen').n;
  try { await mailer.sendMail({ from: `"Showdown Crew" <${ENV.MAIL_FROM || ENV.SMTP_USER}>`, to: req.me.email, subject: 'Export: KI-Ergänzungen', html: mailHtml('Export: KI-Ergänzungen', `Im Anhang findest du alle ${n} Antworten, die du für die Crew-KI ergänzt hast, als CSV-Datei.`), attachments: [{ filename: csvName(), content: kiWissenCsv(), contentType: 'text/csv; charset=utf-8' }] });
    run('INSERT INTO mail_log(key,an,betreff,tag,ok) VALUES(?,?,?,?,?)', crypto.randomUUID(), req.me.name, 'Export: KI-Ergänzungen', today(), 1); res.json({ ok: 1, an: req.me.email });
  } catch (e) { log('CSV-Mail', e.message); res.status(502).json({ err: 'Die E-Mail konnte nicht gesendet werden.' }); }
});
app.delete('/api/ki-wissen/:id', auth, red, (req, res) => { run('DELETE FROM ki_wissen WHERE id=?', +req.params.id); res.json({ ok: 1 }); });
app.put('/api/ki-wissen/:id', auth, red, (req, res) => { const t = String(req.body?.antwort || '').trim().slice(0, 4000); if (t.length < 2) return res.status(400).json({ err: 'Bitte eine Antwort eingeben.' }); run('UPDATE ki_wissen SET antwort=?,ts=? WHERE id=?', t, Date.now(), +req.params.id); res.json({ ok: 1 }); });
app.post('/api/ki-fragen/:id/erledigt', auth, red, (req, res) => { run('UPDATE ki_fragen SET offen=2 WHERE id=?', +req.params.id); res.json({ ok: 1 }); });
app.get('/api/ki-fragen', auth, red, (req, res) => res.json(q('SELECT f.*,p.name FROM ki_fragen f LEFT JOIN people p ON p.id=f.pid ORDER BY f.ts DESC LIMIT 200').map(x => ({ ...x, quellen: J(x.quellen, []) }))));

app.post('/api/start', auth, coo, async (req, res) => {
  if (String(req.body?.wort || '').toUpperCase() != 'STARTEN') return res.status(400).json({ err: 'Bestätigung fehlt.' });
  if (live()) return res.json({ ok: 1, n: 0 });
  setS('live', { seit: new Date().toISOString() });
  const l = q("SELECT * FROM people WHERE status='aktiv' AND rolle!='coo' AND vorab IS NULL AND eingeladen IS NULL AND email!='' AND id NOT IN (SELECT hid FROM verkn)");
  res.json({ ok: 1, n: l.length });
  for (const p of l) { await willkommen(p); await new Promise(r => setTimeout(r, 400)); }
});
app.post('/api/update', auth, coo, (req, res) => { if (!updateInfo().verfuegbar) return res.status(400).json({ err: 'Kein Update verfügbar.' }); fs.writeFileSync(UF('update-requested'), new Date().toISOString()); res.json({ ok: 1 }); });
function updatePruefen() {
  const u = updateInfo(), c = q1("SELECT * FROM people WHERE rolle='coo' AND status='aktiv'"); if (!c) return;
  if (u.verfuegbar) notify(c, 'upd|' + u.verfuegbar.commit + '|' + c.id, 'Update verfügbar', `${esc(u.verfuegbar.text)}<br>Einspielen kannst du es in der Übersicht.`, { mail: false, url: '/home' });
  if (u.status?.startsWith('ok')) notify(c, 'upd-ok|' + u.version + '|' + c.id, 'Showdown Crew wurde aktualisiert', 'Die neue Version ist jetzt live.', { mail: false });
  if (u.status?.startsWith('fehler')) notify(c, 'upd-err|' + u.status + '|' + c.id, 'Update fehlgeschlagen', 'Die vorige Version läuft weiter. Details in der Übersicht.', { mail: false });
}
setInterval(updatePruefen, 5 * 60e3); setTimeout(updatePruefen, 30e3);

// ---------- Zeitgesteuert: Erinnerungen, Verzug, Wochenbericht, Löschfristen, Backup ----------
// Dienstplan-Sperre: wer Kurse zu lange überfällig hat, wird Mo/Di gewarnt (Frist Di 23:59), Mi bekommt die Leitung die Liste
const sperreCfg = () => ({ an: true, tage: 3, ...getS('sperre', {}) });
const sperrKurse = (M, p) => { const c = sperreCfg(); if (!c.an || p.rolle == 'coo' || p.vorab || p.status != 'aktiv') return []; return M.zug(p).filter(k => M.st(p, k) == 'late' && M.T - M.due(p, k) >= c.tage); };
const berlinJetzt = () => { if (ENV.TEST_BERLIN) { const [tag, h] = ENV.TEST_BERLIN.split(',').map(Number); return { tag, h }; } const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); return { tag: t.getDay(), h: t.getHours() }; };
async function sperreLauf(M) {
  const { tag, h } = berlinJetzt(), wo = M.T - ((tag + 6) % 7), betroffen = M.leute.map(p => [p, sperrKurse(M, p)]).filter(([, l]) => l.length);
  const text = l => `Du hast ${l.length == 1 ? 'einen Kurs' : l.length + ' Kurse'} schon länger nicht erledigt: ${l.slice(0, 4).map(c => '<b>' + esc(c.titel) + '</b>').join(', ')}.<br>Bitte erledige ${l.length == 1 ? 'ihn' : 'sie'} bis <b>Dienstag, 23:59 Uhr</b>. Sonst können wir dich im nächsten Dienstplan leider nicht einplanen.`;
  if (tag == 1 && h >= 10) for (const [p, l] of betroffen) await notify(p, `sperre1|${p.id}|${wo}`, 'Wichtig: Kurse bis Dienstag erledigen', text(l), { mail: kursMail(p), url: '/#kurs-' + l[0].id });
  if (tag == 2 && h >= 17) for (const [p, l] of betroffen) await notify(p, `sperre2|${p.id}|${wo}`, 'Letzte Erinnerung: heute bis 23:59 Uhr', text(l), { mail: kursMail(p), url: '/#kurs-' + l[0].id });
  if (tag == 3 && h >= 8 && betroffen.length) {
    const liste = l => l.map(([p, k]) => `${esc(p.name)} (${esc(p.ort)}): ${k.map(c => esc(c.titel)).join(', ')}`).join('<br>');
    for (const sl of M.leute.filter(x => x.rolle == 'sl' && x.status == 'aktiv')) { const l = betroffen.filter(([p]) => p.ort == sl.ort); if (l.length) await notify(sl, `sperreL|${sl.id}|${wo}`, `Dienstplan: ${l.length} ${l.length == 1 ? 'Person' : 'Personen'} nicht einplanen`, `Diese Personen haben überfällige Kurse trotz Erinnerung nicht erledigt:<br>${liste(l)}`, { mail: true, url: '/#home' }); }
    for (const co of q("SELECT * FROM people WHERE rolle='coo' AND status='aktiv'")) await notify(co, `sperreL|${co.id}|${wo}`, `Dienstplan: ${betroffen.length} ${betroffen.length == 1 ? 'Person' : 'Personen'} nicht einplanen`, `Überfällige Kurse trotz Erinnerung nicht erledigt:<br>${liste(betroffen)}`, { mail: true, url: '/#home' });
  }
}
// ---------- Schichttausch über Ordio (Firmenschlüssel, Ordio-Regeln prüfen jede Übernahme) ----------
const ordioKopf = () => ({ 'content-type': 'application/json', accept: 'application/json', [ENV.ORDIO_AUTH_HEADER || 'Authorization']: (ENV.ORDIO_AUTH_PREFIX ?? 'Bearer ') + ENV.ORDIO_API_KEY });
async function ordioReq(method, pfad, body) {
  const r = await fetch('https://api.ordio.com' + pfad, { method, headers: ordioKopf(), body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {}
  log('Ordio', method, pfad, r.status, r.ok ? '' : t.slice(0, 300)); return { ok: r.ok, status: r.status, j };
}
const GRUND = { shift_not_found: 'Die Schicht gibt es nicht mehr', shift_inactive: 'Die Schicht wurde gelöscht', no_permission: 'Keine Berechtigung in Ordio', employee_inactive: 'Dein Ordio-Konto ist nicht aktiv', not_in_working_area: 'Du bist in Ordio nicht für diesen Bereich eingetragen', missing_skill: 'Dir fehlt in Ordio die passende Qualifikation', before_employment_start: 'Deine Anstellung hat noch nicht begonnen', after_employment_end: 'Deine Anstellung ist dann schon beendet', absence: 'Du bist an dem Tag abwesend', already_assigned: 'Du bist schon eingeteilt', replacement_pending: 'Für die Schicht läuft schon eine Übernahme', shift_full: 'Die Schicht ist schon voll', overlap: 'Du hast zur gleichen Zeit schon eine Schicht', position_required: 'Position fehlt', absence_half_day: 'Du hast an dem Tag einen halben Tag frei', absence_pending: 'Du hast für den Tag einen offenen Abwesenheitsantrag', availability_unavailable: 'Du hast dich für die Zeit als nicht verfügbar eingetragen', availability_partial: 'Du bist nur teilweise verfügbar', limit_week: 'Damit überschreitest du deine Wochenstunden', limit_month: 'Damit überschreitest du deine Monatsgrenze', rest_time: 'Die Ruhezeit zwischen zwei Schichten wäre zu kurz', underage: 'Jugendschutz: nicht erlaubt', short_term_limit: 'Grenze für kurzfristige Beschäftigung erreicht', double_occupancy: 'Du hast zur gleichen Zeit schon eine Schicht', not_searching_replacement: 'Für die Schicht wird kein Ersatz mehr gesucht', shift_started: 'Die Schicht hat schon begonnen', take_over_pending: 'Für die Schicht läuft schon eine Übernahme', not_assigned: 'Du bist für die Schicht nicht mehr eingeteilt', replacement_search_not_allowed: 'Für diese Schicht ist die Ersatzsuche in Ordio nicht erlaubt', shift_not_open: 'Die Schicht ist nicht mehr offen' };
const gruende = j => { const l = j?.reasons || j?.data?.reasons || j?.errors || []; return (Array.isArray(l) ? l : []).map(r => typeof r == 'string' ? { code: r, blockiert: true } : { code: r.code || r.reason || r.type, blockiert: r.blocking ?? r.is_blocking ?? (r.severity ? /block|error/i.test(r.severity) : (r.level ? /block|error/i.test(r.level) : true)) }); };
const grundText = l => l.map(r => GRUND[r.code] || r.code).filter(Boolean).join('. ');

// Fehlende E-Mail-Adressen aus Ordio ergänzen (Abgleich über die Personalnummer). Das HR-Sheet bleibt führend: Steht dort eine Adresse, gilt diese.
async function ordioMails() {
  if (!ENV.ORDIO_API_KEY) return { ok: false, grund: 'kein ORDIO_API_KEY' };
  const ohne = q("SELECT id FROM people WHERE status!='ausgetreten' AND vorab IS NULL AND COALESCE(email,'')='' AND rolle!='coo'"); if (!ohne.length) return { ok: true, ergaenzt: 0, offen: 0 };
  const alle = []; for (const pfad of ['employees/minimal', 'employees']) { try { const r = await ordioReq('GET', `/api/v3/companies/${ENV.ORDIO_COMPANY || 2299}/${pfad}`); const l = r.j?.data?.items || r.j?.items || r.j?.data || (Array.isArray(r.j) ? r.j : []); if (Array.isArray(l)) alle.push(...l); } catch {} }
  let n = 0; for (const p of ohne) { const e = alle.find(x => String(x.employee_number ?? x.personnel_number ?? '').trim() == p.id && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(x.email || '').trim())); if (e) { run("UPDATE people SET email=? WHERE id=? AND COALESCE(email,'')=''", String(e.email).trim().toLowerCase(), p.id); n++; } }
  return { ok: true, ergaenzt: n, offen: ohne.length - n, ordio: alle.length };
}
async function ordioIdVon(p) {
  const x = q1('SELECT ordio_id FROM people WHERE id=?', p.id)?.ordio_id; if (x) return x;
  const r = await ordioReq('GET', `/api/v3/companies/${ENV.ORDIO_COMPANY || 2299}/employees/minimal`); const l = r.j?.data?.items || r.j?.items || r.j?.data || (Array.isArray(r.j) ? r.j : []);
  const t = (Array.isArray(l) ? l : []).find(e => String(e.employee_number ?? e.personnel_number ?? '') == p.id || (p.email && String(e.email || '').toLowerCase() == p.email.toLowerCase()));
  if (t?.id != null) { run('UPDATE people SET ordio_id=? WHERE id=?', String(t.id), p.id); return String(t.id); } return null;
}
const schichtText = x => `${new Date(x.start).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'Europe/Berlin' })}, ${uhrB(x.start)}–${uhrB(x.ende)} Uhr${x.position ? ', ' + x.position : ''}`;
// Übernahme mit Prüfung: blockierende Gründe -> abgelehnt, Warnungen -> Rückfrage
async function ordioZuweisen(pruefPfad, ausfPfad, body, bestaetigt) {
  const v = await ordioReq('POST', pruefPfad, body);
  if (v.status == 401 || v.status == 403) return { err: 'Der Ordio-Schlüssel darf den Dienstplan nicht ändern. Bitte in Ordio die Schreibrechte (plan_edit) freigeben.' };
  if (!v.ok && v.status != 409 && v.status != 422) return { err: 'Ordio ist gerade nicht erreichbar (' + v.status + ').' };
  const g = gruende(v.j), blk = g.filter(r => r.blockiert && !/availability_partial|rest_time|limit_|absence_half|absence_pending/.test(r.code)), warn = g.filter(r => !blk.includes(r));
  if (blk.length || v.j?.assignable === false && !warn.length) return { err: grundText(blk) || 'Ordio lässt die Übernahme nicht zu.' };
  if (warn.length && !bestaetigt) return { warnung: grundText(warn), codes: warn.map(r => r.code) };
  const a = await ordioReq('PUT', ausfPfad, { ...body, acknowledged_reasons: warn.length ? warn.map(r => r.code) : null });
  if (!a.ok) { const g2 = gruende(a.j); return { err: grundText(g2) || (a.j?.message ? String(a.j.message).slice(0, 200) : 'Ordio hat die Übernahme abgelehnt (' + a.status + ').') }; }
  return { ok: 1 };
}
// COO darf in der Vorschau für eine Person handeln (z. B. Testtausch); alle anderen nur für sich selbst
const wer = req => req.me.rolle == 'coo' && req.body?.fuer ? (q1("SELECT * FROM people WHERE id=? AND status='aktiv'", String(req.body.fuer)) || req.me) : req.me;
app.post('/api/tausch/suchen', auth, async (req, res) => {
  const me = wer(req);
  if (me.demo) { const id = +req.body?.id; if (req.body?.an !== false) demoErsatz.add(id); else demoErsatz.delete(id); return res.json({ ok: 1 }); }
  const x = q1('SELECT * FROM schichten WHERE id=? AND pid=?', +req.body?.id, me.id), an = req.body?.an !== false; if (!x) return res.status(404).json({ err: 'Schicht nicht gefunden.' });
  if (!x.osid || !x.oeid) return res.status(400).json({ err: 'Diese Schicht kann nur direkt in Ordio getauscht werden.' }); if (x.start <= Date.now()) return res.status(400).json({ err: 'Die Schicht hat schon begonnen.' });
  const r = await ordioReq('PUT', `/api/v3/shifts/${encodeURIComponent(x.osid)}/replacement-search/${encodeURIComponent(x.oeid)}`, { search_for_replacement: an });
  if (r.status == 401 || r.status == 403) return res.status(400).json({ err: 'Der Ordio-Schlüssel darf den Dienstplan nicht ändern.' });
  if (!r.ok) return res.status(400).json({ err: GRUND[r.j?.code] || r.j?.message || 'Ordio hat abgelehnt (' + r.status + ').' });
  run('UPDATE schichten SET ersatz=? WHERE id=?', an ? 1 : 0, x.id);
  if (an) for (const k of q("SELECT * FROM people WHERE ort=? AND status='aktiv' AND vorab IS NULL AND id!=? AND rolle IN ('gm','tl','sl')", x.ort, me.id).filter(k => prefs(k).tausch !== false && !q1('SELECT 1 FROM schichten WHERE pid=? AND start<? AND ende>?', k.id, x.ende, x.start))) notify(k, `ersatz|${x.id}|${k.id}`, 'Ersatz gesucht', `${esc(me.name.split(' ')[0])} sucht Ersatz: ${esc(schichtText(x))}. Du kannst die Schicht in der App übernehmen.`, { mail: false, url: '/#plaene' });
  res.json({ ok: 1 });
});
app.post('/api/tausch/uebernehmen', auth, async (req, res) => {
  const me = wer(req);
  if (me.demo) return res.status(400).json({ err: 'Testkonto: Übernehmen ist hier nur zur Ansicht. Echte Game Master tragen die Schicht so direkt in Ordio um.' });
  const x = q1('SELECT * FROM schichten WHERE id=? AND ersatz=1', +req.body?.id); if (!x || (x.ort != me.ort && me.rolle != 'coo') || x.pid == me.id) return res.status(404).json({ err: 'Für diese Schicht wird kein Ersatz mehr gesucht.' });
  if (!x.osid || !x.ocid) return res.status(400).json({ err: 'Diese Schicht bitte direkt in Ordio übernehmen.' });
  const meinO = await ordioIdVon(me); if (!meinO) return res.status(400).json({ err: 'Dein Ordio-Konto ist noch nicht mit der App verknüpft. Das passiert automatisch, sobald du eine Schicht in Ordio hast. Bis dahin bitte direkt in Ordio übernehmen.' });
  const r = await ordioZuweisen(`/api/v3/shifts/${encodeURIComponent(x.osid)}/replace-candidate/${encodeURIComponent(x.ocid)}/validate`, `/api/v3/shifts/${encodeURIComponent(x.osid)}/replace-candidate/${encodeURIComponent(x.ocid)}`, { employee_id: meinO }, !!req.body?.bestaetigt);
  if (!r.ok) return res.status(r.warnung ? 200 : 400).json(r);
  const alt = x.pid && q1('SELECT * FROM people WHERE id=?', x.pid);
  run('UPDATE schichten SET pid=?,name=NULL,ersatz=0,ocid=NULL,oeid=? WHERE id=?', me.id, meinO, x.id); run('INSERT INTO eingesprungen(pid,ts,art,sid,von) VALUES(?,?,?,?,?)', me.id, Date.now(), 'tausch', String(x.osid || ''), x.pid || null);
  if (alt) notify(alt, `uebern|${x.id}|${me.id}`, 'Ersatz gefunden', `${esc(me.name)} übernimmt deine Schicht ${esc(schichtText(x))}. Sie ist in Ordio umgetragen.`, { mail: true, url: '/#plaene', force: false });
  setTimeout(() => ordioSync().catch(() => {}), 3000); res.json({ ok: 1 });
});
app.post('/api/offen/uebernehmen', auth, async (req, res) => {
  const me = wer(req);
  if (me.demo) return res.status(400).json({ err: 'Testkonto: Übernehmen ist hier nur zur Ansicht. Echte Game Master tragen sich so direkt in Ordio ein.' });
  const x = q1('SELECT * FROM offene WHERE id=?', +req.body?.id); if (!x || (x.ort != me.ort && me.rolle != 'coo') || me.vorab) return res.status(404).json({ err: 'Die Schicht ist nicht mehr offen.' });
  if (!x.osid) return res.status(400).json({ err: 'Diese Schicht bitte direkt in Ordio übernehmen.' });
  const meinO = await ordioIdVon(me); if (!meinO) return res.status(400).json({ err: 'Dein Ordio-Konto ist noch nicht mit der App verknüpft. Bitte direkt in Ordio bewerben.' });
  const r = await ordioZuweisen(`/api/v3/shifts/${encodeURIComponent(x.osid)}/add-candidate/${encodeURIComponent(meinO)}/validate`, `/api/v3/shifts/${encodeURIComponent(x.osid)}/add-candidate/${encodeURIComponent(meinO)}`, {}, !!req.body?.bestaetigt);
  if (!r.ok) return res.status(r.warnung ? 200 : 400).json(r);
  run('UPDATE offene SET frei=frei-1 WHERE id=?', x.id); run('DELETE FROM offene WHERE id=? AND frei<=0', x.id);
  run('INSERT INTO schichten(pid,ort,start,ende,position,osid,oeid) VALUES(?,?,?,?,?,?,?)', me.id, x.ort, x.start, x.ende, x.position, x.osid, meinO); run('INSERT INTO eingesprungen(pid,ts,art,sid) VALUES(?,?,?,?)', me.id, Date.now(), 'offen', String(x.osid || ''));
  setTimeout(() => ordioSync().catch(() => {}), 3000); res.json({ ok: 1 });
});
// ---------- Gamification: Punkte, Level, Standort-Pokal, Quizfrage der Woche, Wrapped ----------
const LEVEL = [[0, 'Rookie'], [100, 'Warm-upper'], [250, 'Buzzer-Profi'], [500, 'Primetime-Junkie'], [900, 'Allrounder'], [1500, 'Showdown-Legende']];
const wqCfg = () => ({ an: false, tag: 1, h: 10, ...getS('wochenquiz', {}) });
const wocheVon = d => d - ((d + 4) % 7 + 6) % 7; // Montag der Woche (Tagesnummer)
const tagNr = ms => Math.floor((ms - new Date(ms).getTimezoneOffset() * 6e4) / 864e5);
function punkte(M, p, abTag = 0, bisTag = 1e9) {
  let x = 0;
  for (const c of M.kurse) { const g = M.G(p, c); if (g.pv == 'anerkannt') continue; if (g.quiz && g.quiz >= abTag && g.quiz <= bisTag) { x += 50; if (g.quiz <= M.due(p, c)) x += 20; if (g.vers == 1) x += 10; } if (g.px && g.px >= abTag && g.px <= bisTag) x += 30; }
  for (const w of q('SELECT richtig,ts FROM wochenfrage WHERE pid=? AND antwort IS NOT NULL', p.id)) { const d = tagNr(w.ts); if (d >= abTag && d <= bisTag) x += w.richtig ? 15 : 5; }
  for (const w of q('SELECT ts FROM eingesprungen WHERE pid=?', p.id)) { const d = tagNr(w.ts); if (d >= abTag && d <= bisTag) x += 25; }  // eingesprungen: Schicht übernommen
  return x;
}
const levelVon = xp => { let i = 0; LEVEL.forEach((l, k) => { if (xp >= l[0]) i = k; }); return { nr: i + 1, name: LEVEL[i][1], xp, ab: LEVEL[i][0], naechstes: LEVEL[i + 1] || null }; };
function pokal(M, abTag, bisTag = 1e9) {
  return ORTE.map(o => { const l = M.leute.filter(p => p.ort == o && p.status == 'aktiv' && p.rolle != 'coo' && !p.vorab); const sum = l.reduce((a, p) => a + punkte(M, p, abTag, bisTag), 0); return { ort: o, n: l.length, schnitt: l.length ? Math.round(sum / l.length) : 0 }; }).sort((a, b) => b.schnitt - a.schnitt);
}
const optKey = (wid, i) => crypto.createHash('sha1').update(`${wid}|${i}|${ENV.HR_TOKEN || 'crew'}`).digest('hex').slice(0, 10);
function wochenfrageFuer(M, me) {
  const w = q1('SELECT * FROM wochenfrage WHERE pid=? AND woche=?', me.id, wocheVon(M.T)); if (!w) return null; const c = M.kurse.find(k => k.id == w.cid), f = c?.fragen?.[w.fidx]; if (!f) return null;
  const werte = q('SELECT * FROM werte'), W = t => String(t || '').replace(/\{\{(\w+)\}\}/g, (m, k) => werte.find(x => x.id == k)?.wert ?? m);
  const opt = f.a.map((t, i) => ({ k: optKey(w.id, i), t: W(t) })).sort((a, b) => a.k.localeCompare(b.k));
  return { id: w.id, kurs: c.titel, kat: c.kat, cid: c.id, frage: W(f.f), optionen: opt, beantwortet: w.antwort != null, richtig: !!w.richtig, loesung: w.antwort != null ? W(f.a[0]) : null };
}
async function wochenquizLauf(M, bh, btag) {
  const cfg = wqCfg(); if (!cfg.an || btag != cfg.tag || bh < cfg.h) return; const wo = wocheVon(M.T);
  for (const p of M.leute.filter(p => p.status == 'aktiv' && p.rolle != 'coo' && !p.vorab)) {
    if (q1('SELECT 1 FROM wochenfrage WHERE pid=? AND woche=?', p.id, wo)) continue;
    const fertig = M.kurse.filter(c => M.G(p, c).quiz && (c.fragen || []).some(f => f.f)); if (!fertig.length) continue;
    const c = fertig[Math.floor(Math.random() * fertig.length)], idx = (c.fragen || []).map((f, i) => f.f ? i : -1).filter(i => i >= 0), fi = idx[Math.floor(Math.random() * idx.length)];
    run('INSERT OR IGNORE INTO wochenfrage(pid,woche,cid,fidx,ts) VALUES(?,?,?,?,?)', p.id, wo, c.id, fi, Date.now());
    await notify(p, `wq|${p.id}|${wo}`, 'Quizfrage der Woche', 'Eine kurze Frage zum Auffrischen. Richtig beantwortet gibt es Punkte für dich und deinen Standort.', { mail: false, url: '/' });
  }
}
async function levelLauf(M) {
  for (const p of M.leute.filter(p => p.status == 'aktiv' && p.rolle != 'coo' && !p.vorab)) {
    const l = levelVon(punkte(M, p)), alt = q1('SELECT lvl FROM people WHERE id=?', p.id)?.lvl;
    if (alt == null) { run('UPDATE people SET lvl=? WHERE id=?', l.nr, p.id); continue; }
    if (l.nr > alt) { run('UPDATE people SET lvl=? WHERE id=?', l.nr, p.id); await notify(p, `lvl|${p.id}|${l.nr}`, `Neues Level: ${l.name}! 🎉`, `Du hast ${l.xp} Punkte gesammelt und bist jetzt Level ${l.nr}.`, { mail: false, url: '/' }); }
  }
}
app.post('/api/wochenfrage', auth, (req, res) => {
  const M = model(), w = q1('SELECT * FROM wochenfrage WHERE pid=? AND woche=?', req.me.id, wocheVon(M.T)); if (!w) return res.status(404).json({ err: 'Diese Woche gibt es keine Frage für dich.' });
  if (w.antwort != null) return res.status(400).json({ err: 'Schon beantwortet.' });
  const i = [0, 1, 2, 3, 4, 5].find(k => optKey(w.id, k) == req.body?.k); if (i == null) return res.status(400).json({ err: 'Bitte eine Antwort wählen.' });
  run('UPDATE wochenfrage SET antwort=?,richtig=?,ts=? WHERE id=?', i, i == 0 ? 1 : 0, Date.now(), w.id);
  res.json(wochenfrageFuer(M, req.me));
});
app.put('/api/wochenquiz', auth, coo, (req, res) => { setS('wochenquiz', { an: !!req.body?.an, tag: Math.max(0, Math.min(6, +req.body?.tag || 0)), h: Math.max(7, Math.min(20, +req.body?.h || 10)) }); res.json({ ok: 1 }); });
// Showdown Wrapped: persönlicher Jahresrückblick (1. Dezember bis 31. Januar sichtbar)
// Für alle vom 27.12. bis 15.1., für den COO als Vorschau schon ab 1.12.
const wrappedJahr = vorschau => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })), m = d.getMonth(), t = d.getDate(); if (ENV.WRAPPED_TEST) return m == 0 ? d.getFullYear() - 1 : d.getFullYear(); if (m == 11 && (t >= 27 || vorschau)) return d.getFullYear(); if (m == 0 && t <= 15) return d.getFullYear() - 1; return null; };
const wrapCache = new Map(), wrapFotos = new Map();
const berlinTeile = ms => { const d = new Date(new Date(ms).toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); return { m: d.getMonth(), wt: d.getDay(), j: d.getFullYear() }; };
// Ein Jahr einer Person: Historie aus dem Ordio-Sheet plus Schichten aus dem laufenden Abgleich danach
function jahrDaten(pid, jahr, mitTeam) {
  const h = q1('SELECT wrap FROM einsatz_hist WHERE pid=?', pid), w = (h && JSON.parse(h.wrap || '{}')[jahr]) || {};
  const r = { n: w.n || 0, min: w.min || 0, mon: (w.mon || []).slice(), wt: (w.wt || []).slice(), erster: w.erster || null, o: { ...(w.o || {}) }, b: {} };
  for (let i = 0; i < 12; i++) r.mon[i] = r.mon[i] || 0; for (let i = 0; i < 7; i++) r.wt[i] = r.wt[i] || 0;
  if (mitTeam) for (const [nr, n] of w.b || []) r.b[nr] = (r.b[nr] || 0) + n;
  const bis = getS('einsatz_bis', null) || 0, ms0 = Math.max(bis + 1, Date.UTC(jahr, 0, 1) - 3600e3), ms1 = Math.min(Date.now(), Date.UTC(jahr + 1, 0, 1) - 3600e3);
  if (ms0 < ms1) for (const x of q('SELECT start,ende,ort,position FROM schichten WHERE pid=? AND start>=? AND start<? AND ende<? ORDER BY start', pid, ms0, ms1, Date.now())) {
    if (EINSATZ_AUS.test(x.position || '')) continue; const t = berlinTeile(x.start);
    r.n++; r.min += Math.max(0, Math.round((x.ende - x.start) / 60000)); r.mon[t.m]++; r.wt[t.wt]++; if (!r.erster || x.start < r.erster) r.erster = x.start; if (x.ort) r.o[x.ort] = (r.o[x.ort] || 0) + 1;
    if (mitTeam) for (const k of q('SELECT pid FROM schichten WHERE ort=? AND pid IS NOT NULL AND pid!=? AND start<? AND ende>?', x.ort, pid, x.ende, x.start)) r.b[k.pid] = (r.b[k.pid] || 0) + 1;
  }
  return r;
}
function wrapCrew(jahr) {
  const k = jahr + '|' + Math.floor(Date.now() / 6e5); if (wrapCache.has(k)) return wrapCache.get(k); wrapCache.clear();
  const leute = q("SELECT id,name,ort,photo,fb_photo FROM people WHERE status='aktiv' AND rolle!='coo' AND vorab IS NULL AND COALESCE(demo,0)=0").map(p => ({ ...p, d: jahrDaten(p.id, jahr, false) }));
  const shows = { ...((getS('einsatz_shows', {}) || {})[jahr] || {}) }, bis = getS('einsatz_bis', null) || 0, ms0 = Math.max(bis + 1, Date.UTC(jahr, 0, 1) - 3600e3), ms1 = Math.min(Date.now(), Date.UTC(jahr + 1, 0, 1) - 3600e3);
  if (ms0 < ms1) for (const x of q('SELECT ort,start,position FROM schichten WHERE pid IS NOT NULL AND start>=? AND start<? AND ende<? GROUP BY ort,start', ms0, ms1, Date.now())) if (!EINSATZ_AUS.test(x.position || '') && x.ort) shows[x.ort] = (shows[x.ort] || 0) + 1;
  const r = { leute, shows }; wrapCache.set(k, r); return r;
}
const lieblingsTag = d => { const m = Math.max(...d.wt); return m > 0 ? d.wt.indexOf(m) : -1; };
app.get('/api/wrapped', auth, (req, res) => {
  if (req.me.demo) return res.json(demoWrapped(req.me));
  const jahr = wrappedJahr(req.me.rolle == 'coo'); if (!jahr) return res.status(404).json({ err: 'Showdown Wrapped gibt es ab dem 27. Dezember.' });
  const M = model(), me = M.leute.find(p => p.id == req.me.id) || req.me, a = tagNr(Date.UTC(jahr, 0, 1, 12)), b = tagNr(Date.UTC(jahr, 11, 31, 12)), ms0 = Date.UTC(jahr, 0, 1) - 3600e3, ms1 = Date.UTC(jahr + 1, 0, 1) - 3600e3;
  const d = jahrDaten(me.id, jahr, true), crew = wrapCrew(jahr), fotos = new Set();
  const person = (id, n) => { const p = q1('SELECT id,name,ort,photo,fb_photo FROM people WHERE id=? AND status=\'aktiv\'', id); if (!p) return null; fotos.add(p.id); return { name: p.name.split(' ')[0], voll: p.name, ort: p.ort, foto: fotoUrl(p), n }; };
  // Lieblingsteam
  const team = Object.entries(d.b).sort((x, y) => y[1] - x[1]).map(([id, n]) => person(id, n)).filter(Boolean).slice(0, 3);
  // Standort: Anteil, Platz (nur Top 10), Vergleich mit der Crew
  const ortN = d.o[me.ort] || 0, ortShows = crew.shows[me.ort] || 0;
  const amOrt = crew.leute.filter(p => p.ort == me.ort).map(p => p.id == me.id ? ortN : (p.d.o[me.ort] || 0)).sort((x, y) => y - x);
  const platz = ortN ? amOrt.indexOf(ortN) + 1 : 0, mitDabei = crew.leute.filter(p => p.d.n > 0 && p.id != me.id);
  const perzentil = d.n && mitDabei.length >= 5 ? Math.round(mitDabei.filter(p => p.d.n < d.n).length / mitDabei.length * 100) : null;
  // Zwillinge an den anderen Standorten: ähnlich viele Einsätze, gleicher Lieblingstag
  const lt = lieblingsTag(d), ltM = d.mon.indexOf(Math.max(...d.mon));
  const zwillinge = d.n < 3 ? [] : ORTE.filter(o => o != me.ort).map(o => crew.leute.filter(p => p.ort == o && p.d.n >= 3).map(p => {
    const plt = lieblingsTag(p.d), pm = p.d.mon.indexOf(Math.max(...p.d.mon)); return { p, plt, gleich: [plt == lt && 'tag', pm == ltM && 'monat'].filter(Boolean), score: Math.abs(p.d.n - d.n) / Math.max(d.n, p.d.n) + (plt == lt ? 0 : 0.35) + (pm == ltM ? 0 : 0.1) };
  }).sort((x, y) => x.score - y.score)[0]).filter(Boolean).filter(z => z.score < 0.8).map(z => ({ ...person(z.p.id, z.p.d.n), tag: z.plt, gleich: z.gleich })).filter(z => z.name);
  // Schichtretter: für wen man am häufigsten eingesprungen ist, und wer am häufigsten für einen eingesprungen ist (der eigene Hero)
  const fuer = q('SELECT von,count(*) n FROM eingesprungen WHERE pid=? AND von IS NOT NULL AND ts>=? AND ts<? GROUP BY von ORDER BY n DESC LIMIT 1', me.id, ms0, ms1)[0];
  const hero = q('SELECT pid,count(*) n FROM eingesprungen WHERE von=? AND ts>=? AND ts<? GROUP BY pid ORDER BY n DESC LIMIT 1', me.id, ms0, ms1)[0];
  const retter = { fuer: fuer ? person(fuer.von, fuer.n) : null, hero: hero ? person(hero.pid, hero.n) : null };
  // Props: wie oft angebuzzert, von wem am meisten, wen man selbst am meisten angebuzzert hat
  const pTop = q('SELECT von,count(*) n FROM props WHERE an=? AND ts>=? AND ts<? GROUP BY von ORDER BY n DESC LIMIT 1', me.id, ms0, ms1)[0], pFan = q('SELECT an,count(*) n FROM props WHERE von=? AND ts>=? AND ts<? GROUP BY an ORDER BY n DESC LIMIT 1', me.id, ms0, ms1)[0];
  const props = { erhalten: q1('SELECT count(*) n FROM props WHERE an=? AND ts>=? AND ts<?', me.id, ms0, ms1).n, gesendet: q1('SELECT count(*) n FROM props WHERE von=? AND ts>=? AND ts<?', me.id, ms0, ms1).n, top: pTop ? person(pTop.von, pTop.n) : null, fan: pFan ? person(pFan.an, pFan.n) : null };
  wrapFotos.set(me.id, fotos);
  // Meilensteine, die in diesem Jahr gefallen sind
  const gesamt = einsaetze(me.id).n, vorher = gesamt - d.n, MS = [10, 25, 50, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000];
  // Lernen
  let kurse = 0, puenktlich = 0, perfekt = 0, praxis = 0;
  for (const c of M.kurse) { const g = M.G(me, c); if (g.quiz >= a && g.quiz <= b) { kurse++; if (g.quiz <= M.due(me, c)) puenktlich++; if (g.vers == 1) perfekt++; } if (g.px >= a && g.px <= b) praxis++; }
  const wf = q('SELECT richtig FROM wochenfrage WHERE pid=? AND antwort IS NOT NULL AND ts>=? AND ts<?', me.id, ms0, ms1), pk = pokal(M, a, b);
  const pz = q1('SELECT photo,fb_photo FROM people WHERE id=?', me.id) || {};
  const mu = getS('wrapped_musik', null);
  res.json({ jahr, musik: mu ? '/api/wrapped-musik?v=' + mu.v : null, teamfoto: me.ort && me.ort != 'alle' ? teamfoto(me.ort, jahr) : null, name: me.name.split(' ')[0], ort: me.ort, foto: fotoUrl({ id: me.id, ...pz }), n: d.n, stunden: Math.round(d.min / 60), mon: d.mon, wt: d.wt, lieblingsTag: lt, erster: d.erster, orte: d.o,
    ortShows, ortN, anteil: ortShows && ortN ? Math.round(ortN / ortShows * 1000) / 10 : null, platz: platz && platz <= 10 ? platz : null, perzentil, team, zwillinge,
    gesamt, meilensteine: MS.filter(m => m > vorher && m <= gesamt),
    kurse, puenktlich, perfekt, praxis, eingesprungen: q1('SELECT count(*) n FROM eingesprungen WHERE pid=? AND ts>=? AND ts<?', me.id, ms0, ms1).n, retter, props, wfRichtig: wf.filter(x => x.richtig).length, wfGesamt: wf.length, xp: punkte(M, me, a, b), level: levelVon(punkte(M, me)), levelVorher: levelVon(punkte(M, me, 0, a - 1)), pokalPlatz: pk.findIndex(x => x.ort == me.ort) + 1, pokalOrte: pk.length });
});

// Eigene Musik für Showdown Wrapped (nur COO, nur Dateien mit Nutzungsrechten)
const MUSIK = path.join(DATA, 'wrapped-musik');
app.post('/api/wrapped-musik', auth, red, (req, res) => {
  const chunks = []; let n = 0; req.on('data', d => { n += d.length; if (n < 16e6) chunks.push(d); }); req.on('end', () => {
    if (n >= 16e6) return res.status(413).json({ err: 'Die Datei ist zu groß (höchstens 15 MB).' });
    const b = Buffer.concat(chunks), mp3 = (b[0] == 0x49 && b[1] == 0x44 && b[2] == 0x33) || (b[0] == 0xff && (b[1] & 0xe0) == 0xe0), m4a = b.slice(4, 8).toString() == 'ftyp';
    if (!mp3 && !m4a) return res.status(400).json({ err: 'Bitte eine MP3- oder M4A-Datei.' });
    fs.writeFileSync(MUSIK, b); setS('wrapped_musik', { typ: mp3 ? 'audio/mpeg' : 'audio/mp4', name: String(req.query.name || '').slice(0, 120), v: Date.now().toString(36) }); res.json({ ok: 1 });
  });
});
app.delete('/api/wrapped-musik', auth, red, (req, res) => { try { fs.unlinkSync(MUSIK); } catch {} setS('wrapped_musik', null); res.json({ ok: 1 }); });
app.get('/api/wrapped-musik', auth, (req, res) => { const m = getS('wrapped_musik', null); if (!m || !fs.existsSync(MUSIK)) return res.status(404).end(); res.set('Content-Type', m.typ).set('Cache-Control', 'private, max-age=604800').sendFile(MUSIK); });

// ---------- Downloads für die Crew (z. B. Trailer zum Weiterschicken an Kunden) ----------
const DL_DIR = path.join(DATA, 'downloads'); try { fs.mkdirSync(DL_DIR, { recursive: true }); } catch {}
const dlListe = () => getS('downloads', []) || [];
app.post('/api/downloads', auth, red, (req, res) => {
  const roh = String(req.query.name || 'datei'), typ = String(req.get('content-type') || '').toLowerCase(), titel = String(req.query.titel || '').trim().slice(0, 120);
  // Endung vor dem Kürzen bestimmen (lange Dateinamen verloren sonst ihre Endung); notfalls aus dem Dateityp
  let ext = ((roh.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || '').toLowerCase() || ({ 'video/quicktime': 'mov', 'video/mp4': 'mp4', 'video/x-m4v': 'm4v', 'video/webm': 'webm', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'application/pdf': 'pdf', 'application/zip': 'zip' })[typ.split(';')[0]] || '';
  if (ext == 'qt') ext = 'mov';
  if (!['mp4', 'mov', 'm4v', 'webm', 'jpg', 'jpeg', 'png', 'heic', 'pdf', 'zip'].includes(ext)) return res.status(400).json({ err: 'Erlaubt sind Videos (MP4, MOV, M4V, WEBM), Bilder (JPG, PNG, HEIC), PDF und ZIP.' });
  const name = (roh.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^\p{L}\p{N} ._()-]/gu, '').trim().slice(0, 100) || 'datei') + '.' + ext;
  const id = Date.now().toString(36), ziel = path.join(DL_DIR, id + '.' + ext); let n = 0, zuGross = false; const w = fs.createWriteStream(ziel);
  req.on('data', d => { n += d.length; if (n > 1e9) { zuGross = true; req.unpipe(w); w.end(); } }); req.pipe(w);
  w.on('finish', () => { if (zuGross || n < 100) { try { fs.unlinkSync(ziel); } catch {} return res.status(zuGross ? 413 : 400).json({ err: zuGross ? 'Die Datei ist zu groß (höchstens 1 GB).' : 'Die Datei ist leer.' }); }
    setS('downloads', [...dlListe(), { id, titel: titel || name.replace(/\.[^.]+$/, '').slice(0, 80), name, ext, groesse: n, datum: new Date().toLocaleDateString('de-DE') }]); res.json({ ok: 1 }); });
});
app.delete('/api/downloads/:id', auth, red, (req, res) => { const d = dlListe().find(x => x.id == req.params.id); if (d) { try { fs.unlinkSync(path.join(DL_DIR, d.id + '.' + d.ext)); } catch {} setS('downloads', dlListe().filter(x => x.id != d.id)); } res.json({ ok: 1 }); });
app.get('/api/downloads/:id', auth, (req, res) => { const d = dlListe().find(x => x.id == req.params.id); const f = d && path.join(DL_DIR, d.id + '.' + d.ext); if (!d || !fs.existsSync(f)) return res.status(404).end(); if (req.query.dl) res.attachment(d.name); res.set('Cache-Control', 'private, max-age=604800').sendFile(f); });

// Verknüpfung mit dem Feedback-Tool: Wird dort eine Checkliste ausgefüllt, meldet es das hierher und die App hakt sie ab.
// POST /api/checkliste/extern  Header x-key: FEEDBACK_KEY   Body: { pnr | email, art: erste|letzte|runner|noshow, ort?, ts? }
app.post('/api/checkliste/extern', express.json(), (req, res) => {
  if (!ENV.FEEDBACK_KEY || (req.get('x-key') || req.query.key) !== ENV.FEEDBACK_KEY) return res.status(403).json({ err: 'Falscher Schlüssel' });
  const b = req.body || {}, art = String(b.art || ''); if (!['erste', 'letzte', 'runner', 'teamlead', 'noshow'].includes(art)) return res.status(400).json({ err: 'art muss erste, letzte, runner, teamlead oder noshow sein' });
  const p = (b.pnr && q1("SELECT * FROM people WHERE id=? AND status='aktiv'", String(b.pnr).trim())) || (b.email && q1("SELECT * FROM people WHERE lower(email)=lower(?) AND status='aktiv'", String(b.email).trim()));
  if (!p) return res.status(404).json({ err: 'Person nicht gefunden' });
  const ts = +b.ts || Date.now(); run('INSERT OR REPLACE INTO checkl(pid,tag,art,ts) VALUES(?,?,?,?)', p.id, tagNr(ts), art, ts);
  if (art == 'noshow') for (const l of q("SELECT * FROM people WHERE status='aktiv' AND rolle IN ('sl','tl') AND ort=?", p.ort)) notify(l, `noshow|${p.id}|${tagNr(ts)}|${l.id}`, 'Gruppe nicht erschienen', `${esc(p.name)} hat gemeldet, dass eine Gruppe nicht erschienen ist, und die To-dos im Feedback-Tool ausgefüllt.`, { mail: false, url: '/' });
  res.json({ ok: 1, person: p.id });
});

// ---------- Tool „Getränke zählen“: Kühlschränke je Standort mit Sollbestand, Zählung ergibt, was fehlt ----------
db.exec('CREATE TABLE IF NOT EXISTS zaehl(id INTEGER PRIMARY KEY AUTOINCREMENT,ort TEXT,kid TEXT,pid TEXT,ts INTEGER,ist TEXT)');
// Getränke je Standort wie im Feedback-Tool (Getränkebestand); Milch und 1-Liter-Flaschen stehen nicht im Kühlschrank
const GETR_FB = {
  'Berlin': ['Sinalco Cola', 'Sinalco Cola ohne Zucker', 'Sinalco Cola Mix (Spezi)', 'Sinalco Orange', 'Sinalco Zitrone', 'Sinalco Apfel', 'Sinalco Apfel-Kirsch', 'Mio Mio Mate', 'Krombacher Pils', 'Krombacher Radler (naturtrüb)', 'Krombacher 0,0%', 'Starnberger Helles', 'Rheinfels Wasser still', 'Rheinfels Wasser medium', 'Rheinfels Wasser Lemon', 'Weinschorle Erwyn weiß', 'Weinschorle Erwyn rosè', 'Weinschorle Erwyn Wildberry', 'Weinschorle Erwyn Aperrol', 'Rotkäppchen Piccolo trocken', 'Rotkäppchen Piccolo rosè'],
  'München': ['Sinalco Cola', 'Sinalco Cola ohne Zucker', 'Sinalco Cola Mix (Spezi)', 'Sinalco Orange', 'Sinalco Zitrone', 'Sinalco Apfel', 'Sinalco Apfel-Kirsch', 'Krombacher Pils', 'Krombacher Radler (naturtrüb)', 'Krombacher 0,0%', 'Starnberger Helles', 'Rheinfels Wasser still', 'Rheinfels Wasser medium', 'Rheinfels Wasser Lemon', 'WINZZ Weinschorle weiß', 'WINZZ Weinschorle rosè', 'MUMchen Sekt trocken'],
  'Hamburg': ['Sinalco Cola', 'Sinalco Cola ohne Zucker', 'Sinalco Cola Mix (Spezi)', 'Sinalco Orange', 'Sinalco Zitrone', 'Sinalco Apfel', 'Sinalco Apfel-Kirsch', 'Krombacher Pils', 'Krombacher Radler (naturtrüb)', 'Krombacher 0,0%', 'Starnberger Helles', 'Rheinfels Wasser still', 'Rheinfels Wasser medium', 'Rheinfels Wasser Lemon', 'WINZZ Weinschorle weiß', 'WINZZ Weinschorle rosè', 'MUMchen Sekt trocken'],
  'Düsseldorf': ['Sinalco Cola', 'Sinalco Cola zuckerfrei', 'Sinalco Cola Mix (Spezi)', 'Sinalco Orange', 'Sinalco Zitrone', 'Sinalco Apfelschorle', 'Sinalco Apfel-Kirsch', 'Krombacher Pils (Relief)', 'Krombacher Radler (naturtrüb)', 'Krombacher 0,0%', 'Starnberger Helles', 'Schumacher Alt', 'Rheinfels Wasser still', 'Rheinfels Wasser medium', 'Rheinfels Wasser Lemon', 'Weinschorle Strandgut weiß', 'Weinschorle Strandgut rosè', 'Rotkäppchen Piccolo trocken', 'Rotkäppchen Piccolo rosè'] };
const GETR_SLUG = { 'Berlin': 'berlin-kreuzberg', 'München': 'muenchen', 'Düsseldorf': 'duesseldorf', 'Hamburg': 'hamburg' };
const getrStd = ort => GETR_FB[ort] || GETR_FB['München'];
const getrCfg = ort => { const c = getS('getr|' + ort, null); return c && Array.isArray(c.drinks) ? { ...c, drinks: c.eigeneListe ? c.drinks : getrStd(ort) } : { drinks: getrStd(ort), fridges: [1, 2, 3, 4, 5].map(i => ({ id: 'k' + i, name: 'Kühlschrank ' + i, soll: {} })) }; };
const getrOrt = (req, o) => req.me.rolle == 'coo' && ORTE.includes(o) ? o : req.me.ort;
function getrDienst(ort, ohne) { const g = heuteGrenzen(); const ids = [...new Set(q('SELECT pid FROM schichten WHERE ort=? AND pid IS NOT NULL AND start<? AND ende>? ORDER BY start', ort, g.bis, g.von).map(x => x.pid))].filter(id => id != ohne); return ids.map(id => q1("SELECT id,name,photo,fb_photo FROM people WHERE id=? AND status='aktiv' AND COALESCE(demo,0)=0", id)).filter(Boolean).map(p => ({ id: p.id, name: p.name, foto: fotoUrl(p) })); }
function getrState(ort, me) {
  const c = getrCfg(ort), letzte = {};
  for (const f of c.fridges) { const z = q1('SELECT z.*,p.name FROM zaehl z LEFT JOIN people p ON p.id=z.pid WHERE z.ort=? AND z.kid=? ORDER BY z.ts DESC LIMIT 1', ort, f.id); if (z) letzte[f.id] = { ts: z.ts, name: (z.name || '').split(' ')[0], ist: JSON.parse(z.ist || '{}') }; }
  return { ort, ...c, letzte, dienst: me ? getrDienst(ort, me.id) : [] };
}
app.get('/api/getraenke', auth, (req, res) => { if (req.me.vorab) return res.status(403).end(); res.json(getrState(getrOrt(req, req.query.ort), req.me)); });
app.put('/api/getraenke', auth, (req, res) => {
  if (req.me.vorab || req.me.demo) return res.status(403).json({ err: 'Im Testkonto nur zum Ansehen.' }); const ort = getrOrt(req, req.body?.ort), b = req.body || {};
  const drinks = (Array.isArray(b.drinks) ? b.drinks : []).map(x => String(x || '').trim().slice(0, 40)).filter((x, i, a) => x && a.indexOf(x) == i).slice(0, 60);
  const fridges = (Array.isArray(b.fridges) ? b.fridges : []).slice(0, 20).map((f, i) => ({ id: String(f.id || 'k' + Date.now().toString(36) + i).slice(0, 20), name: String(f.name || 'Kühlschrank ' + (i + 1)).trim().slice(0, 40), soll: Object.fromEntries(Object.entries(f.soll || {}).filter(([k, v]) => drinks.includes(k) && +v > 0).map(([k, v]) => [k, Math.min(999, Math.round(+v))])) }));
  if (!drinks.length || !fridges.length) return res.status(400).json({ err: 'Mindestens ein Getränk und ein Kühlschrank.' });
  const eigeneListe = drinks.join('|') != getrStd(ort).join('|');  // nur als eigene Liste merken, wenn sie wirklich abweicht
  setS('getr|' + ort, { drinks, fridges, eigeneListe, von: req.me.name, ts: Date.now() }); res.json(getrState(ort, req.me));
});
// Auffüll-Liste an Kollegen am Standort schicken (Push + Nachricht in der App)
app.post('/api/getraenke/senden', auth, async (req, res) => {
  if (req.me.vorab) return res.status(403).end(); const ort = getrOrt(req, req.body?.ort), text = String(req.body?.text || '').trim().slice(0, 1500);
  if (!text) return res.status(400).json({ err: 'Die Liste ist leer.' });
  const p = getrDienst(ort, req.me.id).find(x => x.id == String(req.body?.an || '')); if (!p) return res.status(400).json({ err: 'Diese Person ist heute nicht im Dienst.' });
  if (req.me.demo) return res.json({ ok: 1, name: p.name, demo: 1 });
  const titel = 'Getränke auffüllen', r = run('INSERT INTO nachrichten(von,von_name,titel,text,ziel,an,zeit) VALUES(?,?,?,?,?,?,?)', req.me.id, req.me.name, titel, text, JSON.stringify({ orte: [ort], tool: 'getraenke' }), JSON.stringify([p.id]), Date.now());
  res.json({ ok: 1, name: p.name });
  await notify(q1('SELECT * FROM people WHERE id=?', p.id), 'getr|' + r.lastInsertRowid + '|' + p.id, titel + ' (von ' + req.me.name.split(' ')[0] + ')', esc(text).replace(/\n/g, '<br>'), { mail: false, url: '/#post' });
});
app.post('/api/getraenke/zaehlung', auth, (req, res) => {
  if (req.me.vorab) return res.status(403).end(); const ort = getrOrt(req, req.body?.ort), c = getrCfg(ort), kid = String(req.body?.kid || '');
  if (!c.fridges.some(f => f.id == kid)) return res.status(404).json({ err: 'Kühlschrank nicht gefunden.' });
  const ist = Object.fromEntries(Object.entries(req.body?.ist || {}).filter(([k, v]) => c.drinks.includes(k) && v !== '' && v != null && +v >= 0).map(([k, v]) => [k, Math.min(999, Math.round(+v))]));
  if (!req.me.demo) run('INSERT INTO zaehl(ort,kid,pid,ts,ist) VALUES(?,?,?,?,?)', ort, kid, req.me.id, Date.now(), JSON.stringify(ist));
  res.json(getrState(ort, req.me));
});
// ---------- Checklisten für erste und letzte Schicht ----------
const CL_N = { erste: 'Checkliste erste Schicht', letzte: 'Checkliste letzte Schicht', runner: 'Checkliste Runner-Schicht', teamlead: 'Checkliste Teamlead' };
// Je Standort ein Google-Formular mit allen Listen (erste, letzte, Runner, Gruppe nicht erschienen)
const CL_GOOGLE_ALT = Object.values({ 'München': 'https://docs.google.com/forms/d/e/1FAIpQLScJK6sy1hYB1w2PCHOBGRoz2i0aHJe996PUZm3bJU2Yk7A6KQ/viewform', 'Berlin': 'https://docs.google.com/forms/d/e/1FAIpQLScYTO4CQFGAKd2Kd3cc98eTSWKtUNxVyJpvQ-zvCFyWg_v3vQ/viewform', 'Düsseldorf': 'https://docs.google.com/forms/d/e/1FAIpQLScwKzv08jawUtZGBKNjVGG4jyx0Qgw4B4dPh3VcB1sS7bFFBA/viewform', 'Hamburg': 'https://docs.google.com/forms/d/e/1FAIpQLSfbV-u2PraqwaibK-qpX5RaudIqUcBYPaJo-5JF8kb_ILJqSg/viewform' });
// Checklisten im Feedback-Tool: je Standort ein Basis-Link, die Liste kommt als ?liste=… dazu
const FB_BASIS = (ENV.FEEDBACK_ORIGIN || 'https://feedback.yourshowdown.com').replace(/\/$/, '');
const CL_FORM_STD = { 'München': FB_BASIS + '/c/muenchen', 'Berlin': FB_BASIS + '/c/berlin-kreuzberg', 'Düsseldorf': FB_BASIS + '/c/duesseldorf', 'Hamburg': FB_BASIS + '/c/hamburg' };
const CL_LISTE = { erste: 'erste-schicht-des-tages', letzte: 'letzte-schicht-des-tages', runner: 'runner-schicht', noshow: 'gruppe-ist-nicht-erschienen-to-dos', teamlead: 'teamlead' };
const CL_TL_ORTE = ['München'];  // Teamlead-Liste gibt es bisher nur in München
const QK_LINK = FB_BASIS + '/c/standortleitung?liste=qualitaetskontrolle-monatlich';
const clFormulare = () => { const g = getS('checkl_formulare', {}) || {}; return Object.fromEntries(ORTE.map(o => [o, g[o] && !CL_GOOGLE_ALT.includes(g[o]) ? g[o] : CL_FORM_STD[o] || ''])); };
const clForm = ort => clFormulare()[ort] || '';
const clLink = (ort, art) => { const b = clForm(ort); if (!b || /docs\.google\.com/.test(b)) return b; return b + (b.includes('?') ? '&' : '?') + 'liste=' + encodeURIComponent(CL_LISTE[art] || art); };
const CL_WAHL = { erste: '🌅 Erste Schicht des Tages', letzte: '🌆 Letzte Schicht des Tages', runner: '🏃‍♂️ Runner Schicht', teamlead: '🌟 Teamlead', noshow: '❌ Gruppe ist nicht erschienen - To Dos' };
const istRunner = x => /runner/i.test(x.position || '');
// Teamlead-Schicht: Position „Teamlead“ in Ordio, oder die Person ist in der App Teamlead
const istTL = x => /team ?lead/i.test(x.position || '') || (x.pid && q1("SELECT 1 FROM people WHERE id=? AND rolle='tl'", x.pid));
const clArten = x => [...(['erste', 'letzte'].includes(x.tag) ? [x.tag] : []), ...(istRunner(x) ? ['runner'] : []), ...(istTL(x) && CL_TL_ORTE.includes(x.ort) ? ['teamlead'] : [])];
const clCfg = () => ({ erste: '', letzte: '', ...getS('checklisten', {}) });
const clMit = (u, p, art) => !u || /docs\.google\.com/.test(u) ? u : u + (u.includes('?') ? '&' : '?') + new URLSearchParams({ pnr: p.id, art, ort: p.ort || '' });
const clUrl = (art, ort) => clLink(ort, art);
const heuteGrenzen = () => { const T = tagNr(Date.now()), a = Date.now() - (Date.now() - new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })).getTime()) ; const b = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); b.setHours(0, 0, 0, 0); const off = Date.now() - new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })).getTime(); return { T, von: b.getTime() + off, bis: b.getTime() + off + 864e5 }; };

// Sofort prüfen, ob eine Checkliste inzwischen ausgefüllt wurde (z. B. wenn jemand aus dem Formular zurück in die App kommt)
let fbZuletzt = 0;
app.post('/api/checkliste/pruefen', auth, async (req, res) => {
  if (req.me.demo) { const g = heuteGrenzen(); for (const a of ['erste', 'runner', 'teamlead']) run('INSERT OR REPLACE INTO checkl(pid,tag,art,ts) VALUES(?,?,?,?)', req.me.id, g.T, a, Date.now()); return res.json({ ok: 1, demo: 1 }); }
  if (Date.now() - fbZuletzt < 20e3) return res.json({ ok: 1, spaeter: 1 }); fbZuletzt = Date.now();
  try { res.json(await feedbackChecklisten()); } catch (e) { res.json({ ok: false, grund: e.message }); }
});
app.post('/api/checkliste', auth, (req, res) => {
  const art = req.body?.art; if (!CL_N[art]) return res.status(400).end(); const g = heuteGrenzen();
  if (req.me.demo) { run('INSERT OR REPLACE INTO checkl(pid,tag,art,ts) VALUES(?,?,?,?)', req.me.id, g.T, art, Date.now()); return res.json({ ok: 1 }); }
  // Von Hand abhaken nur bei Google-Formularen; Checklisten im Feedback-Tool werden automatisch erkannt, sobald sie ausgefüllt sind
  if (!/docs\.google\.com/.test(clForm(req.me.ort))) return res.status(400).json({ err: 'Die Checkliste wird automatisch abgehakt, sobald du sie ausgefüllt hast.' });
  const hat = art == 'runner' || art == 'teamlead' ? q('SELECT pid,ort,position FROM schichten WHERE pid=? AND start<? AND ende>?', req.me.id, g.bis, g.von).some(art == 'runner' ? istRunner : istTL) : !!q1('SELECT 1 FROM schichten WHERE pid=? AND tag=? AND start<? AND ende>?', req.me.id, art, g.bis, g.von);
  if (!hat) return res.status(400).json({ err: 'Du hast heute keine ' + { erste: 'erste Schicht', letzte: 'letzte Schicht', runner: 'Runner-Schicht', teamlead: 'Teamlead-Schicht' }[art] + '.' });
  run('INSERT OR REPLACE INTO checkl(pid,tag,art,ts) VALUES(?,?,?,?)', req.me.id, g.T, art, Date.now()); res.json({ ok: 1 });
});
app.put('/api/checklisten', auth, coo, (req, res) => { const u = x => { x = String(x || '').trim(); return /^https?:\/\//.test(x) ? x.slice(0, 500) : ''; }; const f = req.body?.formulare || {}; setS('checkl_formulare', Object.fromEntries(ORTE.map(o => [o, u(f[o]) || CL_FORM_STD[o] || '']))); res.json({ ok: 1 }); });

// Erledigt-Status aus dem Feedback-Tool abholen (alle 10 Minuten): hakt Checklisten ab und merkt sich die monatliche Qualitätskontrolle
db.exec('CREATE TABLE IF NOT EXISTS qk(ort TEXT,monat TEXT,ts INTEGER,name TEXT,PRIMARY KEY(ort,monat))');
const ortVon = n => { const x = slug(String(n || '')); return ORTE.find(o => x.includes(slug(o))) || null; };
const monatB = (ms = Date.now()) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 7);
async function feedbackChecklisten() {
  if (!ENV.FEEDBACK_KEY) return { ok: false, grund: 'kein FEEDBACK_KEY' };
  const tag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const r = await fetch(`${FB_BASIS}/api/crew/checklisten?datum=${tag}`, { headers: { 'x-key': ENV.FEEDBACK_KEY, accept: 'application/json' } });
  if (!r.ok) return { ok: false, grund: 'HTTP ' + r.status };
  const j = await r.json(), g = heuteGrenzen(), ART = Object.fromEntries(Object.entries(CL_LISTE).map(([a, l]) => [l, a])); let n = 0;
  const heute = q('SELECT * FROM schichten WHERE pid IS NOT NULL AND start<? AND ende>?', g.bis, g.von);
  for (const l of j.listen || []) {
    if (!l.erledigt) continue;
    if (l.art == 'standortleitung') { for (const e of l.eintraege || []) { const o = ortVon(e.ort); if (o && !q1('SELECT 1 FROM qk WHERE ort=? AND monat=?', o, monatB(Date.parse(e.zeit) || Date.now()))) { run('INSERT INTO qk VALUES(?,?,?,?)', o, monatB(Date.parse(e.zeit) || Date.now()), Date.parse(e.zeit) || Date.now(), String(e.name || '').slice(0, 80)); n++; } } continue; }
    const art = ART[l.liste], ort = ortVon(l.ort); if (!art || !ort) continue;
    if (art == 'noshow') { for (const e of l.eintraege || []) for (const le of q("SELECT * FROM people WHERE status='aktiv' AND rolle IN ('sl','tl') AND ort=?", ort)) await notify(le, `fbnoshow|${ort}|${e.zeit}|${le.id}`, 'Gruppe nicht erschienen', `${esc(e.name || 'Jemand')} hat gemeldet, dass eine Gruppe nicht erschienen ist, und die To-dos ausgefüllt.`, { mail: false, url: '/' }); continue; }
    // Wer heute an diesem Standort diese Schichtart hat, gilt als erledigt (bei Namensgleichheit nur diese Person)
    const kand = heute.filter(x => x.ort == ort && clArten(x).includes(art)).map(x => x.pid).filter((v, i, a) => a.indexOf(v) == i);
    const namen = (l.eintraege || []).map(e => slug(String(e.name || ''))).filter(Boolean);
    const treffer = kand.filter(pid => { const nm = slug(q1('SELECT name FROM people WHERE id=?', pid)?.name || ''); return namen.some(x => x && (nm.startsWith(x) || x.startsWith(nm.split('-')[0]))); });
    for (const pid of treffer.length ? treffer : kand) if (!q1('SELECT 1 FROM checkl WHERE pid=? AND tag=? AND art=?', pid, g.T, art)) { run('INSERT OR REPLACE INTO checkl(pid,tag,art,ts) VALUES(?,?,?,?)', pid, g.T, art, Date.now()); n++; }
  }
  return { ok: true, neu: n };
}
// Monatliche Qualitätskontrolle: am 1. Hinweis an die Standortleitungen, ab dem 20. Erinnerung, solange offen
async function qkLauf() {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })), mo = monatB(), t = d.getDate(); if (d.getHours() < 10) return;
  for (const sl of q("SELECT * FROM people WHERE rolle='sl' AND status='aktiv'")) {
    if (q1('SELECT 1 FROM qk WHERE ort=? AND monat=?', sl.ort, mo)) continue;
    if (t == 1) await notify(sl, `qk1|${sl.ort}|${mo}|${sl.id}`, 'Monatliche Qualitätskontrolle', `Bitte fülle diesen Monat die Qualitätskontrolle für ${esc(sl.ort)} aus. Den Link findest du auf deiner Startseite.`, { mail: false, url: '/' });
    if (t >= 20) await notify(sl, `qk2|${sl.ort}|${mo}|${sl.id}|${Math.floor(t / 5)}`, 'Erinnerung: Qualitätskontrolle', `Die Qualitätskontrolle für ${esc(sl.ort)} ist diesen Monat noch offen.`, { mail: false, url: '/' });
  }
}
async function checklistenLauf() {
  try { await feedbackChecklisten(); } catch (e) { log('Checklisten', 'Feedback-Tool: ' + e.message); }
  try { await qkLauf(); } catch (e) { log('Checklisten', 'Qualitätskontrolle: ' + e.message); }
  const jetzt = Date.now(), g = heuteGrenzen();
  const liste = q("SELECT * FROM schichten WHERE pid IS NOT NULL AND start<? AND ende>?", g.bis, g.von).flatMap(x => clArten(x).map(tag => ({ ...x, tag })));
  for (const x of liste) {
    if (q1('SELECT 1 FROM checkl WHERE pid=? AND tag IN (?,?) AND art=?', x.pid, g.T, tagNr(x.start), x.tag)) continue; // Schicht über Mitternacht: auch den Tag des Schichtbeginns prüfen
    const p = q1("SELECT * FROM people WHERE id=? AND status='aktiv'", x.pid); if (!p) continue;
    // 1. Hinweis: zu Schichtbeginn (letzte Schicht: 45 Minuten vor Ende)
    const ziel = x.tag == 'letzte' ? x.ende - 45 * 60e3 : x.start;
    if (jetzt >= ziel && jetzt <= ziel + 3600e3) await notify(p, `cl|${x.pid}|${g.T}|${x.tag}`, CL_N[x.tag], { erste: 'Du hast heute die erste Schicht. Bitte fülle die Checkliste aus, der Link steht in der App.', letzte: 'Du hast heute die letzte Schicht. Denk vor dem Gehen an die Checkliste, der Link steht in der App.', runner: 'Du hast heute eine Runner-Schicht. Bitte fülle die Checkliste aus, der Link steht in der App.', teamlead: 'Du bist heute als Teamlead eingeteilt. Bitte fülle die Teamlead-Checkliste aus, der Link steht in der App.' }[x.tag], { mail: false, url: '/' });
    // 2. Erinnerung zur Fälligkeit: erste und Teamlead 30 Minuten nach Beginn, Runner zur Mitte, letzte zum Schichtende
    const z2 = x.tag == 'letzte' ? x.ende : x.tag == 'runner' ? Math.round((x.start + x.ende) / 2) : x.start + 30 * 60e3;
    if (jetzt >= z2 && jetzt <= z2 + 2 * 3600e3) await notify(p, `cl2|${x.pid}|${g.T}|${x.tag}`, 'Erinnerung: ' + CL_N[x.tag], 'Die Checkliste ist noch nicht ausgefüllt. Bitte jetzt erledigen.', { mail: false, url: '/' });
    // 3. Noch 30 Minuten später offen: Hinweis an Teamlead und Standortleitung des Standorts
    if (jetzt >= z2 + 30 * 60e3 && jetzt <= z2 + 3 * 3600e3) for (const l of q("SELECT * FROM people WHERE status='aktiv' AND rolle IN ('sl','tl') AND ort=? AND id!=?", x.ort, x.pid)) await notify(l, `cl3|${x.pid}|${g.T}|${x.tag}|${l.id}`, CL_N[x.tag] + ' fehlt', `${esc(p.name)} hat die ${esc(CL_N[x.tag])} heute noch nicht ausgefüllt.`, { mail: false, url: '/' });
  }
}
setInterval(() => checklistenLauf().catch(e => log('Checklisten', e.message)), 10 * 60e3);
// Anerkennen bzw. doch verpflichten (Standortleitung und COO)
app.post('/api/anerkennen', auth, (req, res) => {
  const p = q1('SELECT * FROM people WHERE id=?', String(req.body?.pid || '')), c = q1('SELECT * FROM courses WHERE id=?', +req.body?.cid);
  if (!p || !c || RANG[req.me.rolle] < 2 || !sieht(req.me, p)) return res.status(403).json({ err: 'Das darfst du nicht.' });
  const M = model(), pm = M.leute.find(x => x.id == p.id) || p, art = req.body?.art;
  if (art == 'anerkennen') { run('INSERT INTO progress(pid,cid,quiz,px,pv) VALUES(?,?,?,?,?) ON CONFLICT(pid,cid) DO UPDATE SET quiz=COALESCE(quiz,excluded.quiz),px=COALESCE(px,excluded.px),pv=COALESCE(pv,excluded.pv)', p.id, c.id, today(), today(), 'anerkannt'); run('DELETE FROM pflicht WHERE pid=? AND cid=?', p.id, c.id); }
  else if (art == 'pflicht') { if (c.phase && M.bestand(pm)) run('INSERT OR IGNORE INTO pflicht(pid,cid,tag) VALUES(?,?,?)', p.id, c.id, today()); run("DELETE FROM progress WHERE pid=? AND cid=? AND pv='anerkannt'", p.id, c.id); }
  else if (art == 'frei') run('DELETE FROM pflicht WHERE pid=? AND cid=?', p.id, c.id);
  else return res.status(400).end();
  log('Anerkennung', art, p.id, c.id, 'von', req.me.name); res.json({ ok: 1 });
});
app.put('/api/stichtag', auth, coo, (req, res) => { const d = String(req.body?.datum || ''), m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/); setS('stichtag', m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : 0); res.json({ ok: 1 }); });
app.put('/api/sperre', auth, coo, (req, res) => { setS('sperre', { an: !!req.body?.an, tage: Math.max(1, Math.min(60, +req.body?.tage || 3)) }); res.json({ ok: 1 }); });
async function stuendlich() {
  try {
    const T = today();
    for (const w of q('SELECT * FROM werte WHERE pend_tag IS NOT NULL AND pend_tag<=?', T)) setWert(w, w.pend_wert);
    const M = model(), h = new Date().getHours();
    // Überfällig: je Person eine gebündelte Nachricht, Eskalation an die Leitung ebenfalls gebündelt
    const schon = k => !!(q1('SELECT 1 FROM erinnert WHERE k=?', k) || q1('SELECT 1 FROM mail_log WHERE key=?', k)), merke = k => run('INSERT OR IGNORE INTO erinnert(k,tag) VALUES(?,?)', k, T);
    const bh = berlinJetzt().h;
    if (bh >= 9 && bh <= 19) {
      const eskal = {};
      for (const p of M.leute.filter(p => p.status == 'aktiv' && p.rolle != 'coo')) {
        const neu = [], esk = [];
        for (const c of M.zug(p)) {
          const s = M.st(p, c); if (s != 'late' && s != 'plate') continue;
          const d = s == 'plate' ? M.pdue(p, c) : M.due(p, c);
          if (s == 'late' && T >= d + 1 && !schon(`late|${p.id}|${c.id}|${d}`)) neu.push([c, d]);
          if (T >= d + 3 && !schon(`esc|${p.id}|${c.id}|${d}`)) esk.push([c, d, s]);
        }
        if (neu.length) { await notify(p, `lateB|${p.id}|${T}`, neu.length == 1 ? 'Überfällig: ' + neu[0][0].titel : `${neu.length} Kurse sind überfällig`, `Die Frist ist abgelaufen für: ${neu.map(([c, d]) => `<b>${esc(c.titel)}</b> (bis ${fd(d)})`).join(', ')}. Bitte hol ${neu.length == 1 ? 'ihn' : 'sie'} so schnell wie möglich nach.`, { mail: kursMail(p), url: '/#kurs-' + neu[0][0].id }); neu.forEach(([c, d]) => merke(`late|${p.id}|${c.id}|${d}`)); }
        if (esk.length) { (eskal[p.ort] = eskal[p.ort] || []).push([p, esk]); esk.forEach(([c, d]) => merke(`esc|${p.id}|${c.id}|${d}`)); }
      }
      for (const [ort, l] of Object.entries(eskal)) for (const le of M.leute.filter(x => x.ort == ort && (x.rolle == 'sl' || x.rolle == 'tl') && x.status == 'aktiv')) {
        const fuer = l.filter(([p]) => p.id != le.id); if (!fuer.length) continue;
        await notify(le, `escB|${le.id}|${T}`, fuer.length == 1 ? `Seit 3 Tagen überfällig: ${fuer[0][0].name}` : `${fuer.length} Personen seit 3 Tagen überfällig`, fuer.map(([p, k]) => `<b>${esc(p.name)}</b>: ${k.map(([c, , st]) => esc(c.titel) + (st == 'plate' ? ' (Praxis)' : '')).join(', ')}`).join('<br>') + '<br>Bitte sprich die Person an' + (fuer.some(([, k]) => k.some(x => x[2] == 'plate')) ? ' oder nimm die Praxis ab.' : '.'), { mail: false, url: '/#home' });
      }
    }
    await sperreLauf(M).catch(e => log('Sperre', e.message));
    await wochenquizLauf(M, bh, berlinJetzt().tag).catch(e => log('Wochenquiz', e.message));
    await levelLauf(M).catch(e => log('Level', e.message));
    if (bh >= 9) await safeErinnerung().catch(e => log('Schlüsselsafe', e.message));
    // Geburtstagsgruß um 9 Uhr (Berliner Zeit); am 28.2. auch für 29.2.-Kinder, wenn kein Schaltjahr
    { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })), j = d.getFullYear();
      if (bh >= 10 && d.getMonth() >= 1) for (const sl of q("SELECT * FROM people WHERE rolle='sl' AND status='aktiv'")) { const tf = teamfoto(sl.ort); if (!tf || tf.jahr < j) await notify(sl, 'teamfoto|' + sl.ort + '|' + j + '|' + d.getMonth(), 'Neues Teamfoto für ' + sl.ort, `Für ${j} gibt es noch kein Teamfoto von ${esc(sl.ort)}. Lad es in der App auf der Startseite hoch, dann sehen es alle Game Master und es kommt ins Showdown Wrapped.`, { mail: false, url: '/' }); } }
    try { const om = await ordioMails(); if (om.ergaenzt) log('Ordio', `${om.ergaenzt} E-Mail-Adressen aus Ordio ergänzt`); } catch (e) { log('Ordio', 'E-Mail-Abgleich: ' + e.message); }
    // Vorab-Zugänge ohne Übernahme ins HR-Sheet: 14 Tage vorher Hinweis an die Leitung, dann automatisch beenden
    if (bh >= 9) for (const v of q("SELECT * FROM people WHERE vorab=1 AND status!='ausgetreten'")) {
      const bis = vorabBis(v), leitung = q("SELECT * FROM people WHERE status='aktiv' AND (rolle='coo' OR (rolle='sl' AND ort=?))", v.ort);
      if (today() >= bis) { vorabSperren(v); for (const l of leitung) await notify(l, 'vorabende|' + v.id + '|' + l.id, 'Vorab-Zugang beendet', `Der Vorab-Zugang von ${esc(v.name)} (${esc(v.ort)}) ist abgelaufen, weil die Person nicht ins HR-Sheet übernommen wurde. Sie kann sich nicht mehr anmelden.`, { mail: false, url: '/' }); }
      else if (bis - today() <= 14) for (const l of leitung) await notify(l, 'vorabwarn|' + v.id + '|' + bis + '|' + l.id, 'Vorab-Zugang läuft bald ab', `Der Vorab-Zugang von ${esc(v.name)} (${esc(v.ort)}) endet am ${esc(new Date(bis * 864e5).toLocaleDateString('de-DE'))}. Wird die Person übernommen, reicht der Eintrag im HR-Sheet. Sonst kannst du den Zugang auf der Personenseite verlängern.`, { mail: false, url: '/' });
    }
    if (bh >= 9 && bh <= 20) { const g = gebHeute(), jahr = new Date().getFullYear(), schalt = new Date(jahr, 1, 29).getMonth() == 1, tage = g == '02-28' && !schalt ? ['02-28', '02-29'] : [g];
      for (const p of q(`SELECT * FROM people WHERE status='aktiv' AND geb IN (${tage.map(() => '?').join(',')})`, ...tage)) await notify(p, `geb|${p.id}|${jahr}`, `Alles Gute zum Geburtstag, ${p.name.split(' ')[0]}! 🎉`, 'Das ganze Showdown-Team wünscht dir einen großartigen Tag. Lass dich feiern!', { mail: false, url: '/' }); }
    if (new Date().getDay() == 1 && h >= 8) {
      const co = q1("SELECT * FROM people WHERE rolle='coo' AND status='aktiv'"), l = M.leute.filter(p => p.rolle != 'coo' && p.status == 'aktiv' && !p.vorab);
      if (co) await notify(co, 'woche|' + T, 'Wochenbericht Showdown Crew', ORTE.map(o => { const x = l.filter(p => p.ort == o), n = x.length ? Math.round(100 * x.filter(p => M.ps(p) != 'late').length / x.length) : 0; return `<b>${o}:</b> ${n} % aktuell, ${x.filter(p => M.ps(p) == 'late').length} überfällig`; }).join('<br>'), { push: false });
    }
    // Daten Ausgetretener nach 6 Monaten löschen
    for (const p of q("SELECT id FROM people WHERE status='ausgetreten' AND seen < ?", T - 183)) { run('DELETE FROM progress WHERE pid=?', p.id); run('DELETE FROM aend_ack WHERE pid=?', p.id); run('DELETE FROM people WHERE id=?', p.id); }
    run('DELETE FROM sessions WHERE expires<?', Date.now()); run('DELETE FROM erinnert WHERE tag<?', T - 200);
    if (h == 3 || !fs.existsSync(path.join(DATA, 'backup', `crew-${T}.db`))) { db.exec(`VACUUM INTO '${path.join(DATA, 'backup', `crew-${T}.db`).replace(/'/g, "''")}'`); for (const f of fs.readdirSync(path.join(DATA, 'backup'))) { const d = +f.match(/crew-(\d+)\.db/)?.[1]; if (d && d < T - 14) fs.unlinkSync(path.join(DATA, 'backup', f)); } }
  } catch (e) { log('Zeitplanfehler', e.message); }
}
setInterval(stuendlich, 60 * 60e3); setTimeout(stuendlich, 20e3);

// ---------- Oberfläche ----------
app.get('/sw.js', (req, res) => res.set('Service-Worker-Allowed', '/').sendFile(path.join(__dirname, 'public', 'sw.js')));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', setHeaders: (res, f) => { if (/\.(html|js|webmanifest)$/.test(f)) res.set('Cache-Control', 'no-cache'); } }));
app.get('/api/health', (req, res) => res.json({ ok: 1, kurse: q1('SELECT count(*) n FROM courses').n, mail: !!mailer, ki: !!ENV.GEMINI_API_KEY }));
if (process.argv[2] == 'mailtest') { (async () => { try { await mailer.verify(); console.log('Mailserver OK. Sende Test an', process.argv[3]); await mailer.sendMail({ from: `"Showdown Crew" <${ENV.MAIL_FROM || ENV.SMTP_USER}>`, to: process.argv[3], subject: 'Test von Showdown Crew', html: mailHtml('Test', 'Der E-Mail-Versand funktioniert.') }); console.log('Gesendet.'); } catch (e) { console.log('FEHLER:', e.message); } process.exit(0); })(); }
app.get(/^\/(?!api|media|plan\/).*/, (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((err, req, res, next) => { log('Fehler', req.method, req.path, err.message); res.status(500).json({ err: 'Da ist etwas schiefgelaufen. Bitte gleich noch einmal versuchen.' }); });

// ---------- Startinhalte (nur einmal je Version, überschreibt nichts) ----------
try {
  const si = JSON.parse(fs.readFileSync(path.join(__dirname, 'inhalte', 'startinhalte.json'), 'utf8'));
  if ((getS('startinhalte', 0) || 0) < si.version) {
    if ((getS('startinhalte', 0) || 0) < 2) run("DELETE FROM wiki WHERE von='Website yourshowdown.com'");
    for (const [ort, d] of Object.entries(si.standorte || {})) if (ORTE.includes(ort) && !q1('SELECT 1 FROM standorte WHERE ort=?', ort)) run('INSERT INTO standorte(ort,data,upd,von) VALUES(?,?,?,?)', ort, JSON.stringify(d), today(), 'Website yourshowdown.com');
    for (const w of si.wiki || []) if (!q1('SELECT 1 FROM wiki WHERE titel=?', w.titel)) run('INSERT INTO wiki(titel,kat,ort,text,upd,von) VALUES(?,?,?,?,?,?)', w.titel, w.kat, w.ort || 'alle', w.text, today(), 'Website yourshowdown.com');
    setS('startinhalte', si.version);
  }
} catch (e) { log('Startinhalte', e.message); }

// ---------- Erster Start / Befehle ----------
const cmd = process.argv[2];
if (cmd == 'coo') {
  const [nr, name, email] = process.argv.slice(3); if (!nr || !name) { console.log('Aufruf: node server.js coo <Personalnummer> "<Name>" <E-Mail>'); process.exit(1); }
  if (!q1('SELECT 1 FROM people WHERE id=?', nr)) run("INSERT INTO people(id,name,email,ort,rolle,status,start) VALUES(?,?,?,'alle','coo','aktiv',?)", nr, name, email || '', today());
  const pin = newPin(); run('UPDATE people SET pin_hash=? WHERE id=?', hash(pin), nr); console.log(`\nCOO-Zugang angelegt.\nPersonalnummer: ${nr}\nPIN: ${pin}\n`); process.exit(0);
} else if (cmd == 'demo') {
  require('./demo')({ q, q1, run, today, hash, ORTE }); console.log('Beispieldaten angelegt (PIN aller Beispielpersonen: 123456).'); process.exit(0);
} else if (!['mailtest', 'ordiotest', 'ordiodiagnose', 'ordiomails', 'fbcheck', 'ordioapi', 'ordioverf', 'feedbackfotos'].includes(cmd)) app.listen(PORT, '127.0.0.1', () => log(`Showdown Crew läuft auf Port ${PORT} (${BASE_URL}). Mail: ${mailer ? 'an' : 'aus'}, KI: ${ENV.GEMINI_API_KEY ? 'an' : 'aus'}`));
