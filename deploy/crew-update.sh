#!/usr/bin/env bash
# Showdown Crew – Updater. Läuft als root per systemd (alle 10 Minuten und sofort nach Klick in der App).
set -uo pipefail
SRC=/opt/crew-src; APP=/opt/crew; D=/var/lib/crew
exec 9>/run/crew-update.lock; flock -n 9 || exit 0
cd "$SRC" || exit 1
git fetch -q origin main || exit 0
NEW=$(git rev-parse origin/main); CUR=$(cat "$D/.deployed" 2>/dev/null || echo none)
if [ "$NEW" = "$CUR" ]; then rm -f "$D/update-available" "$D/update-requested"; exit 0; fi
printf '%s\n%s\n' "$NEW" "$(git log -1 --format=%s origin/main)" > "$D/update-available"
chmod 644 "$D/update-available"
AUTO=$(grep -c '^AUTO_UPDATE=1' /etc/crew.env || true)
[ -f "$D/update-requested" ] || [ "${AUTO:-0}" != 0 ] || [ "${1:-}" = "--jetzt" ] || exit 0

deploy() { git --work-tree="$APP" checkout -f "$1" -- . && (cd "$APP" && npm ci --omit=dev --no-audit --no-fund -q) && chown -R crew:crew "$APP" && systemctl restart crew; }
gesund() { for i in $(seq 1 20); do sleep 2; curl -sf http://127.0.0.1:3000/api/health >/dev/null && return 0; done; return 1; }
rm -f "$D/update-requested"
cp "$D/crew.db" "$D/backup/vor-update-$(date +%F-%H%M).db" 2>/dev/null || true
if deploy "$NEW" && gesund; then
  echo "$NEW" > "$D/.deployed"; rm -f "$D/update-available"
  echo "ok $(date '+%d.%m.%Y %H:%M')" > "$D/update-status"
else
  [ "$CUR" != none ] && deploy "$CUR" && gesund
  echo "fehler $(date '+%d.%m.%Y %H:%M'), Version ${NEW:0:7}" > "$D/update-status"
fi
chmod 644 "$D/update-status" "$D/.deployed" 2>/dev/null || true
