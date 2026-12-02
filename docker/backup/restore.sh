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
# never write over an existing set: restoring a "_vor-wiederherstellung" copy within the same minute would
# otherwise replace that very copy with a dump of the (by then empty) database
n=2
while [ -e "$BACKUP_DIR/daily/$safety" ]; do
  safety="$(date -u +%Y-%m-%d_%H%M)-${n}_vor-wiederherstellung"
  n=$((n + 1))
done
echo "Aktueller Stand wird gesichert als daily/$safety …"
mkdir -p "$BACKUP_DIR/daily/$safety"
pg_dump --format=custom --file="$BACKUP_DIR/daily/$safety/db.dump"
tar -C "$UPLOADS" -czf "$BACKUP_DIR/daily/$safety/uploads.tar.gz" .
(cd "$BACKUP_DIR/daily/$safety" && sha256sum db.dump uploads.tar.gz >SHA256SUMS)

echo "Datenbank wird wiederhergestellt …"
# Empty the database first, then load the dump in ONE transaction: either the whole backup is in, or nothing
# changed. (Dropping object by object, as pg_restore --clean does, fails halfway when the live database has
# tables from a newer version that the backup does not know.)
if ! {
  psql -v ON_ERROR_STOP=1 -q -d "${PGDATABASE:-postgres}" -c 'DROP SCHEMA IF EXISTS public CASCADE' -c 'CREATE SCHEMA public' &&
    pg_restore --no-owner --no-privileges --exit-on-error --single-transaction -d "${PGDATABASE:-postgres}" "$dir/db.dump"
}; then
  echo >&2
  echo "FEHLER: Die Datenbank konnte nicht wiederhergestellt werden und ist jetzt leer." >&2
  echo "Der Stand von vorhin ist gesichert. So holst du ihn zurück:" >&2
  echo "  CONFIRM=yes sh /scripts/restore.sh $safety" >&2
  exit 1
fi
echo "Dateien werden wiederhergestellt …"
find "$UPLOADS" -mindepth 1 -delete
tar -C "$UPLOADS" -xzf "$dir/uploads.tar.gz"
echo "Fertig. Jetzt die App wieder starten: docker compose start app"
