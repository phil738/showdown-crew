#!/usr/bin/env bash
# Showdown Crew – Installation auf Ubuntu 24.04 (als root ausführen)
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Bitte als root ausführen."; exit 1; }
echo; echo "=== Showdown Crew wird installiert ==="; echo
read -rp "Adresse der App [crew.yourshowdown.com]: " DOMAIN; DOMAIN=${DOMAIN:-crew.yourshowdown.com}
IP=$(curl -s4 https://ifconfig.me || true); DNS=$(getent ahostsv4 "$DOMAIN" | awk '{print $1; exit}' || true)
if [ "$IP" != "$DNS" ]; then echo; echo "ACHTUNG: $DOMAIN zeigt noch nicht auf diesen Server ($IP, gefunden: ${DNS:-nichts})."; echo "Ohne passenden DNS-Eintrag gibt es kein HTTPS-Zertifikat."; read -rp "Trotzdem weitermachen? (j/n) " W; [ "$W" = j ] || exit 1; fi
echo; echo "--- E-Mail-Versand über Google Workspace ---"
read -rp "Google-Konto, über das gesendet wird (z. B. crew@yourshowdown.com): " SMTP_USER
read -rsp "App-Passwort dieses Kontos (16 Zeichen, wird nicht angezeigt): " SMTP_PASS; echo; SMTP_PASS=${SMTP_PASS// /}
read -rp "Absenderadresse [$SMTP_USER]: " MAIL_FROM; MAIL_FROM=${MAIL_FROM:-$SMTP_USER}
echo; read -rsp "Gemini-API-Schlüssel (wird nicht angezeigt, leer lassen = ohne KI): " GEMINI; echo
echo; echo "--- Dein COO-Zugang ---"
read -rp "Deine Personalnummer: " COO_NR; read -rp "Dein Name: " COO_NAME; read -rp "Deine E-Mail: " COO_MAIL

echo; echo ">> System aktualisieren und Pakete installieren (dauert ein paar Minuten) …"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get upgrade -yq
apt-get install -yq ca-certificates curl gnupg ffmpeg ufw unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -yq nodejs
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
apt-get update -q && apt-get install -yq caddy
dpkg-reconfigure -f noninteractive unattended-upgrades
timedatectl set-timezone Europe/Berlin

echo ">> Firewall …"
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable

echo ">> App einrichten …"
id crew >/dev/null 2>&1 || useradd --system --home /opt/crew --shell /usr/sbin/nologin crew
mkdir -p /opt/crew /var/lib/crew
cp -r server.js demo.js package.json package-lock.json public inhalte /opt/crew/
cd /opt/crew && npm ci --omit=dev --no-audit --no-fund && cd - >/dev/null
chown -R crew:crew /opt/crew /var/lib/crew
if [ ! -f /etc/crew.env ]; then
cat > /etc/crew.env <<ENV
BASE_URL=https://$DOMAIN
DATA_DIR=/var/lib/crew
PORT=3000
STANDORTE=München,Berlin,Düsseldorf,Hamburg
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=$SMTP_USER
SMTP_PASS=$SMTP_PASS
MAIL_FROM=$MAIL_FROM
GEMINI_API_KEY=$GEMINI
GEMINI_MODEL=gemini-flash-latest
HR_TOKEN=$(openssl rand -hex 24)
FEEDBACK_KEY=$(openssl rand -hex 24)
FEEDBACK_ORIGIN=https://feedback.yourshowdown.com
NODE_OPTIONS=--disable-warning=ExperimentalWarning
ENV
fi
chmod 600 /etc/crew.env

cat > /etc/systemd/system/crew.service <<'UNIT'
[Unit]
Description=Showdown Crew
After=network.target
[Service]
User=crew
WorkingDirectory=/opt/crew
EnvironmentFile=/etc/crew.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/crew
ProtectHome=true
PrivateTmp=true
[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	encode gzip
	request_body {
		max_size 2GB
	}
	reverse_proxy 127.0.0.1:3000 {
		transport http {
			read_timeout 30m
			write_timeout 30m
		}
	}
	header Strict-Transport-Security "max-age=31536000"
}
CADDY

systemctl daemon-reload && systemctl enable --now crew && systemctl restart caddy
sleep 3
cd /opt/crew && set -a && . /etc/crew.env && set +a && sudo -E -u crew node server.js coo "$COO_NR" "$COO_NAME" "$COO_MAIL"

echo; echo "=== Fertig ==="
echo "App: https://$DOMAIN  (das HTTPS-Zertifikat kann beim ersten Aufruf ein paar Sekunden dauern)"
echo "Melde dich mit der Personalnummer und PIN oben an. Notier dir die PIN."
echo; echo "Für das HR-Sheet und das Feedback-Tool brauchst du diese zwei Schlüssel:"
grep -E '^(HR_TOKEN|FEEDBACK_KEY)=' /etc/crew.env
echo; echo "Status prüfen: systemctl status crew   |   Protokoll: journalctl -u crew -f"
