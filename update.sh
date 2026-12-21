#!/usr/bin/env bash
# Neue Version einspielen: bash update.sh  (im entpackten Ordner, als root)
set -euo pipefail; cd "$(dirname "$0")"
cp /var/lib/crew/crew.db "/var/lib/crew/backup/vor-update-$(date +%F-%H%M).db" 2>/dev/null || true
cp -r server.js demo.js demo-*.js package.json package-lock.json public inhalte /opt/crew/
cd /opt/crew && npm ci --omit=dev --no-audit --no-fund && chown -R crew:crew /opt/crew && systemctl restart crew
echo "Aktualisiert. Status: systemctl status crew"
