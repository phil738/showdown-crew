#!/usr/bin/env bash
# Einmalig: richtet automatische Updates aus GitHub ein (als root, nach dem Klonen nach /opt/crew-src)
set -euo pipefail
git -C /opt/crew-src config core.sshCommand "ssh -i /root/.ssh/crew_deploy -o StrictHostKeyChecking=accept-new"
install -m 755 /opt/crew-src/deploy/crew-update.sh /usr/local/bin/crew-update
cat > /etc/systemd/system/crew-update.service <<'U'
[Unit]
Description=Showdown Crew Update
[Service]
Type=oneshot
ExecStart=/usr/local/bin/crew-update
U
cat > /etc/systemd/system/crew-update.timer <<'U'
[Unit]
Description=Showdown Crew: alle 10 Minuten auf Updates prüfen
[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
[Install]
WantedBy=timers.target
U
cat > /etc/systemd/system/crew-update.path <<'U'
[Unit]
Description=Showdown Crew: Update sofort nach Klick in der App
[Path]
PathExists=/var/lib/crew/update-requested
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload
systemctl enable --now crew-update.timer crew-update.path
echo ">> Erste Version aus GitHub einspielen …"
/usr/local/bin/crew-update --jetzt
cat /var/lib/crew/update-status
echo "Fertig. Updates erscheinen ab jetzt in der App unter Übersicht."
