#!/bin/sh
# Restores a backup made by backup.sh: database and uploaded files.
#
#   docker compose stop app
#   docker compose exec backup restore.sh                  # lists the backups
#   docker compose exec backup restore.sh 2026-12-01_0200  # restores this one (asks for confirmation)
#   docker compose start app
#
# The current state is saved first as daily/<now>_vor-wiederherstellung, so a wrong restore can be undone.
set -eu

BACKUP_DIR=${BACKUP_DIR:-/backups}
UPLOADS=${UPLOAD_DIR:-/data/uploads}

if [ $# -lt 1 ]; then
  echo "Vorhandene Sicherungen (neueste zuerst):"
  for kind in daily weekly monthly; do
    [ -d "$BACKUP_DIR/$kind" ] && ls -1 "$BACKUP_DIR/$kind" | sort -r | sed "s|^|  $kind/|"
  done
  echo
  echo "Wiederherstellen: restore.sh <Name>, z. B. restore.sh $(ls -1 "$BACKUP_DIR/daily" 2>/dev/null | sort -r | head -n1)"
  exit 0
fi

name=$1
dir=""
for kind in daily weekly monthly; do
  [ -d "$BACKUP_DIR/$kind/$name" ] && dir="$BACKUP_DIR/$kind/$name" && break
done
[ -n "$dir" ] || { echo "Sicherung $name nicht gefunden." >&2; exit 1; }
(cd "$dir" && sha256sum -c SHA256SUMS >/dev/null) || { echo "Prüfsummen stimmen nicht – die Sicherung ist beschädigt." >&2; exit 1; }

if [ "${CONFIRM:-}" != yes ]; then
  printf 'Datenbank und Dateien werden durch den Stand %s ersetzt. Ist die App gestoppt (docker compose stop app)? Fortfahren mit "ja": ' "$name"
  read -r answer
  [ "$answer" = ja ] || { echo "Abgebrochen."; exit 1; }
fi

safety="$(date -u +%Y-%m-%d_%H%M)_vor-wiederherstellung"
echo "Aktueller Stand wird gesichert als daily/$safety …"
mkdir -p "$BACKUP_DIR/daily/$safety"
pg_dump --format=custom --file="$BACKUP_DIR/daily/$safety/db.dump"
tar -C "$UPLOADS" -czf "$BACKUP_DIR/daily/$safety/uploads.tar.gz" .
(cd "$BACKUP_DIR/daily/$safety" && sha256sum db.dump uploads.tar.gz >SHA256SUMS)

echo "Datenbank wird wiederhergestellt …"
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error -d "${PGDATABASE:-postgres}" "$dir/db.dump"
echo "Dateien werden wiederhergestellt …"
find "$UPLOADS" -mindepth 1 -delete
tar -C "$UPLOADS" -xzf "$dir/uploads.tar.gz"
echo "Fertig. Jetzt die App wieder starten: docker compose start app"
