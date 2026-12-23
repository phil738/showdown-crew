#!/usr/bin/env bash
# Richtet die Türbrücke (DoorBird <-> Crew-App) auf einem Raspberry Pi ein. Erneut ausführen = neu einrichten.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo starten."; exit 1; }
CREW_URL="${CREW_URL:-https://crew.yourshowdown.com}"
# Es wird nichts nachinstalliert, damit andere Programme auf dem Gerät unverändert bleiben
command -v python3 >/dev/null || { echo "Python 3 fehlt auf diesem Gerät. Abbruch, es wurde nichts verändert."; exit 1; }
mkdir -p /opt/crew-tuer
curl -fsSL "$CREW_URL/tools/tuer/bruecke.py" -o /opt/crew-tuer/bruecke.py
chmod 755 /opt/crew-tuer; chmod 644 /opt/crew-tuer/bruecke.py

echo; echo "Die Eingaben bleiben auf diesem Gerät."
read -rp "Standort [Hamburg]: " ORT; ORT="${ORT:-Hamburg}"
read -rp "IP-Adresse der DoorBird (z. B. 192.168.178.40): " IP
read -rp "DoorBird-Benutzer: " BN
read -rsp "DoorBird-Passwort (wird nicht angezeigt): " PW; echo
read -rp "Relais [1]: " RL; RL="${RL:-1}"
read -rsp "TUER_KEY aus /etc/crew.env (wird nicht angezeigt): " KEY; echo

q() { printf '%s' "$1" | sed 's/[\\"$`]/\\&/g'; }
umask 077
cat > /etc/crew-tuer.env <<ENV
CREW_URL="$(q "$CREW_URL")"
TUER_ORT="$(q "$ORT")"
TUER_KEY="$(q "$KEY")"
DOORBIRD_IP="$(q "$IP")"
DOORBIRD_USER="$(q "$BN")"
DOORBIRD_PASS="$(q "$PW")"
DOORBIRD_RELAIS="$(q "$RL")"
ENV
umask 022
cat > /etc/systemd/system/crew-tuer.service <<'UNIT'
[Unit]
Description=Showdown Crew Tuerbruecke (DoorBird)
Wants=network-online.target
After=network-online.target
[Service]
EnvironmentFile=/etc/crew-tuer.env
ExecStart=/usr/bin/python3 /opt/crew-tuer/bruecke.py
Restart=always
RestartSec=5
DynamicUser=yes
# Vorrang für andere Programme auf dem Gerät (z. B. Game-Show-Programm)
Nice=15
CPUWeight=10
CPUQuota=20%
MemoryMax=100M
IOSchedulingClass=idle
ProtectHome=yes
NoNewPrivileges=yes
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
echo; echo "Prüfung (die Tür wird dabei nicht geöffnet):"
if ( set -a; . /etc/crew-tuer.env; set +a; python3 /opt/crew-tuer/bruecke.py test ); then
  systemctl enable -q crew-tuer; systemctl restart crew-tuer
  echo; echo "Fertig. Die Türbrücke läuft und startet nach einem Stromausfall von selbst."
else
  systemctl disable -q --now crew-tuer 2>/dev/null || true
  echo; echo "Noch nicht gestartet. Bitte die Zeilen mit ✗ beheben und dieses Skript erneut ausführen."; exit 1
fi
