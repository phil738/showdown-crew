#!/usr/bin/env python3
"""Showdown Crew – Türbrücke (läuft auf einem Raspberry Pi im Netz der DoorBird).

Hört an der DoorBird mit, ob es klingelt, meldet das der Crew-App und führt dort freigegebene
Türöffnungen aus. Alle Verbindungen gehen nach außen, am Router muss nichts geöffnet werden.
Zugangsdaten stehen nur in /etc/crew-tuer.env auf diesem Gerät. Braucht nur Python 3 (keine Pakete).

  bruecke.py          Dienst starten
  bruecke.py test     Verbindungen prüfen (öffnet NICHT)
"""
import base64, json, os, sys, threading, time, urllib.error, urllib.parse, urllib.request

E = os.environ
CREW = E.get('CREW_URL', 'https://crew.yourshowdown.com').rstrip('/')
KEY, ORT = E.get('TUER_KEY', ''), E.get('TUER_ORT', '')
DB = 'http://' + E.get('DOORBIRD_IP', '')
AUTH = 'Basic ' + base64.b64encode(f"{E.get('DOORBIRD_USER', '')}:{E.get('DOORBIRD_PASS', '')}".encode()).decode()
RELAIS = E.get('DOORBIRD_RELAIS', '1')
db_sperre = threading.Lock()   # DoorBird erlaubt nur eine neue Verbindung pro Sekunde
db_zuletzt = 0.0


def log(*a):
    print(*a, flush=True)


def doorbird(pfad, timeout=6):
    """Aufruf an die Türstation im lokalen Netz."""
    global db_zuletzt
    with db_sperre:
        warte = db_zuletzt + 1.05 - time.monotonic()
        if warte > 0:
            time.sleep(warte)
        db_zuletzt = time.monotonic()
    return urllib.request.urlopen(urllib.request.Request(DB + pfad, headers={'Authorization': AUTH}), timeout=timeout)


def crew(pfad, daten=None, typ='application/json', timeout=12):
    if daten is not None and not isinstance(daten, bytes):
        daten = json.dumps(daten).encode()
    kopf = {'x-key': KEY, 'x-ort': urllib.parse.quote(ORT), 'content-type': typ, 'user-agent': 'crew-tuer/1'}
    r = urllib.request.urlopen(urllib.request.Request(CREW + pfad, data=daten, headers=kopf), timeout=timeout)
    with r:
        t = r.read()
        return r.status, (json.loads(t) if t else {})


def fehler(e):
    if isinstance(e, urllib.error.HTTPError):
        return f'HTTP {e.code}'
    return str(getattr(e, 'reason', e))[:120]


def geklingelt():
    log('Es klingelt')
    for _ in range(3):
        try:
            crew('/api/tuer/klingel', {})
            break
        except Exception as e:
            log('Klingeln melden:', fehler(e))
            time.sleep(1)
    try:
        with doorbird('/bha-api/image.cgi') as r:
            bild = r.read(900_000) if r.status == 200 else b''
        if bild[:2] == b'\xff\xd8':
            crew('/api/tuer/bild', bild, 'image/jpeg')
    except Exception as e:
        log('Bild:', fehler(e))


def mithoeren():
    """Klingel-Meldungen der DoorBird (Dauerverbindung, bei Abbruch neu)."""
    pause, gemeldet = 2, 0.0
    while True:
        try:
            with doorbird('/bha-api/monitor.cgi?ring=doorbell', timeout=180) as r:
                log('DoorBird verbunden, höre auf die Klingel')
                pause = 2
                for zeile in iter(r.readline, b''):
                    if zeile.strip().lower() == b'doorbell:h' and time.monotonic() - gemeldet > 5:
                        gemeldet = time.monotonic()
                        threading.Thread(target=geklingelt, daemon=True).start()
        except TimeoutError:
            continue   # lange still: Verbindung vorsorglich neu aufbauen
        except Exception as e:
            log('DoorBird-Verbindung:', fehler(e))
        time.sleep(pause)
        pause = min(pause * 2, 60)


def oeffnen():
    try:
        with doorbird('/bha-api/open-door.cgi?r=' + urllib.parse.quote(RELAIS, safe='@')) as r:
            if r.status == 204:
                return False, 'DoorBird-Benutzer darf die Tür nicht öffnen (Recht „dauerhaft“ fehlt)'
            t = r.read().decode('utf-8', 'replace')
        try:
            rc = str(json.loads(t).get('BHA', {}).get('RETURNCODE', '1'))
        except Exception:
            rc = '1'
        return rc == '1', '' if rc == '1' else f'DoorBird meldet Code {rc}'
    except Exception as e:
        return False, 'DoorBird: ' + fehler(e)


def befehle():
    """Wartet auf Öffnungen aus der Crew-App (die Anfrage bleibt bis zu 25 Sekunden offen)."""
    pause = 1
    while True:
        try:
            _, b = crew('/api/tuer/warten', timeout=35)
            pause = 1
            if b.get('id'):
                ok, info = oeffnen()
                log('Tür geöffnet' if ok else 'Öffnen fehlgeschlagen: ' + info)
                crew('/api/tuer/ergebnis', {'id': b['id'], 'ok': ok, 'info': info})
        except Exception as e:
            log('Crew-App:', fehler(e))
            time.sleep(pause)
            pause = min(pause * 2, 30)


def test():
    gut = True
    try:
        with doorbird('/bha-api/info.cgi') as r:
            v = json.loads(r.read())['BHA']['VERSION'][0]
        log('✓ DoorBird erreichbar:', v.get('DEVICE-TYPE', '?'), '| Relais:', ', '.join(v.get('RELAYS', [])) or '1')
    except Exception as e:
        gut = False
        log('✗ DoorBird:', fehler(e), '(401 = Benutzer oder Passwort falsch)')
    try:
        with doorbird('/bha-api/image.cgi') as r:
            if r.status == 204:
                gut = False
                log('✗ Dem DoorBird-Benutzer fehlt das Recht „dauerhaft“ (Watch always), ohne das kann er nicht öffnen.')
            else:
                log('✓ Kamerabild und Berechtigung in Ordnung')
    except Exception as e:
        log('✗ Kamerabild:', fehler(e))
    try:
        crew('/api/tuer/hallo', {})
        log('✓ Crew-App erreichbar, Schlüssel passt, Standort', ORT)
    except Exception as e:
        gut = False
        log('✗ Crew-App:', fehler(e), '(403 = Schlüssel falsch, 400 = Standort unbekannt)')
    return gut


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'test':
        sys.exit(0 if test() else 1)
    threading.Thread(target=mithoeren, daemon=True).start()
    befehle()
