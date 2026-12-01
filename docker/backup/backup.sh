#!/bin/sh
# Automatic backup of the platform: database dump + uploaded files, once a day.
#
#  - keeps the last BACKUP_KEEP_DAILY daily, BACKUP_KEEP_WEEKLY weekly (Sundays) and
#    BACKUP_KEEP_MONTHLY monthly (1st of the month) backups (weekly/monthly are hard links, no extra space)
#  - restores every new dump into a scratch database and compares it with the live one (restore test)
#  - copies everything to a second location with rclone if BACKUP_RCLONE_REMOTE is set (strongly recommended:
#    a backup on the same disk does not survive the loss of the server)
#  - writes status.json, which the app shows to platform admins and e-mails them about when it goes stale
#
# Usage: backup.sh          wait for BACKUP_HOUR_UTC every day (container entrypoint)
#        backup.sh now      one backup right away
set -eu

BACKUP_DIR=${BACKUP_DIR:-/backups}
UPLOADS=${UPLOAD_DIR:-/data/uploads}
HOUR=${BACKUP_HOUR_UTC:-2}
KEEP_DAILY=${BACKUP_KEEP_DAILY:-14}
KEEP_WEEKLY=${BACKUP_KEEP_WEEKLY:-8}
KEEP_MONTHLY=${BACKUP_KEEP_MONTHLY:-12}
REMOTE=${BACKUP_RCLONE_REMOTE:-}
STATUS="$BACKUP_DIR/status.json"

log() { echo "[backup] $(date -u +%FT%TZ) $*"; }

# JSON string without quotes, backslashes or control characters
clean() { printf '%s' "$1" | tr -d '"\\' | tr '\n\r\t' '   ' | cut -c1-300; }

last_success() {
  [ -f "$STATUS" ] && sed -n 's/.*"lastSuccessAt":"\([^"]*\)".*/\1/p' "$STATUS" || true
}

write_status() { # ok name message db_bytes uploads_bytes tables clubs members offsite
  now=$(date -u +%FT%TZ)
  if [ "$1" = true ]; then success=$now; else success=$(last_success); fi
  tmp="$STATUS.tmp"
  printf '{"ok":%s,"finishedAt":"%s","lastSuccessAt":"%s","name":"%s","message":"%s","dbBytes":%s,"uploadsBytes":%s,"tables":%s,"clubs":%s,"members":%s,"offsite":"%s","keep":{"daily":%s,"weekly":%s,"monthly":%s}}\n' \
    "$1" "$now" "$success" "$(clean "$2")" "$(clean "$3")" "${4:-0}" "${5:-0}" "${6:-0}" "${7:-0}" "${8:-0}" "$(clean "${9:-off}")" \
    "$KEEP_DAILY" "$KEEP_WEEKLY" "$KEEP_MONTHLY" >"$tmp"
  mv "$tmp" "$STATUS"
}

count() { # database query
  psql -d "$1" -tAc "$2" 2>/dev/null | tr -d ' ' || echo 0
}

prune() { # directory keep
  [ -d "$1" ] || return 0
  ls -1 "$1" | sort -r | tail -n +"$(($2 + 1))" | while read -r old; do
    rm -rf "${1:?}/$old"
    log "entfernt: $1/$old"
  done
}

run_backup() {
  stamp=$(date -u +%Y-%m-%d_%H%M)
  work="$BACKUP_DIR/.work-$stamp"
  check="restore_check_$$"
  mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"
  rm -rf "$BACKUP_DIR"/.work-*
  mkdir -p "$work"

  fail() {
    log "FEHLER: $1"
    dropdb --if-exists "$check" >/dev/null 2>&1 || true
    rm -rf "$work"
    write_status false "$stamp" "$1"
    return 1
  }

  log "Datenbank wird gesichert …"
  pg_dump --format=custom --compress=6 --file="$work/db.dump" || { fail "pg_dump fehlgeschlagen"; return 1; }
  log "Dateien werden gesichert …"
  if [ -d "$UPLOADS" ]; then
    tar -C "$UPLOADS" -czf "$work/uploads.tar.gz" . || { fail "Sichern der Dateien fehlgeschlagen"; return 1; }
  else
    tar -czf "$work/uploads.tar.gz" -T /dev/null
  fi
  tar -tzf "$work/uploads.tar.gz" >/dev/null || { fail "Datei-Archiv ist beschädigt"; return 1; }

  log "Wiederherstellungsprobe …"
  dropdb --if-exists "$check" >/dev/null 2>&1 || true
  createdb "$check" || { fail "Prüf-Datenbank konnte nicht angelegt werden"; return 1; }
  pg_restore --no-owner --no-privileges --exit-on-error -d "$check" "$work/db.dump" >/dev/null || { fail "Wiederherstellung der Sicherung schlägt fehl"; return 1; }
  q_tables="select count(*) from information_schema.tables where table_schema='public'"
  live_tables=$(count "${PGDATABASE:-postgres}" "$q_tables")
  tables=$(count "$check" "$q_tables")
  clubs=$(count "$check" 'select count(*) from "Club"')
  members=$(count "$check" 'select count(*) from "Member"')
  live_clubs=$(count "${PGDATABASE:-postgres}" 'select count(*) from "Club"')
  dropdb "$check" >/dev/null 2>&1 || true
  if [ "$tables" != "$live_tables" ] || [ "$tables" = 0 ]; then
    fail "Sicherung unvollständig: $tables von $live_tables Tabellen"
    return 1
  fi
  # clubs are only ever added or deleted by hand: a big gap means the dump is not what is live
  if [ "$clubs" -lt "$live_clubs" ] && [ $((live_clubs - clubs)) -gt 1 ]; then
    fail "Sicherung unvollständig: $clubs von $live_clubs Vereinen"
    return 1
  fi

  (cd "$work" && sha256sum db.dump uploads.tar.gz >SHA256SUMS)
  db_bytes=$(wc -c <"$work/db.dump" | tr -d ' ')
  up_bytes=$(wc -c <"$work/uploads.tar.gz" | tr -d ' ')
  rm -rf "${BACKUP_DIR:?}/daily/$stamp" "${BACKUP_DIR:?}/weekly/$stamp" "${BACKUP_DIR:?}/monthly/$stamp" # a second run in the same minute replaces it
  mv "$work" "$BACKUP_DIR/daily/$stamp"
  log "Sicherung $stamp fertig ($db_bytes + $up_bytes Bytes, $clubs Vereine, $members Mitglieder)"

  # weekly and monthly copies share the files with the daily one (hard links)
  if [ "$(date -u +%u)" = 7 ]; then cp -al "$BACKUP_DIR/daily/$stamp" "$BACKUP_DIR/weekly/$stamp" 2>/dev/null || cp -a "$BACKUP_DIR/daily/$stamp" "$BACKUP_DIR/weekly/$stamp"; fi
  if [ "$(date -u +%d)" = 01 ]; then cp -al "$BACKUP_DIR/daily/$stamp" "$BACKUP_DIR/monthly/$stamp" 2>/dev/null || cp -a "$BACKUP_DIR/daily/$stamp" "$BACKUP_DIR/monthly/$stamp"; fi
  prune "$BACKUP_DIR/daily" "$KEEP_DAILY"
  prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"
  prune "$BACKUP_DIR/monthly" "$KEEP_MONTHLY"

  offsite=off
  if [ -n "$REMOTE" ]; then
    log "Kopie nach $REMOTE …"
    if rclone sync "$BACKUP_DIR" "$REMOTE" --exclude ".work-*/**" --exclude "status.json*" --links --quiet; then
      offsite=ok
    else
      offsite=failed
      write_status false "$stamp" "Sicherung erstellt, aber die Kopie nach $REMOTE ist fehlgeschlagen" "$db_bytes" "$up_bytes" "$tables" "$clubs" "$members" "$offsite"
      return 1
    fi
  fi
  write_status true "$stamp" "" "$db_bytes" "$up_bytes" "$tables" "$clubs" "$members" "$offsite"
}

if [ -n "$REMOTE" ] && ! command -v rclone >/dev/null 2>&1; then
  log "rclone wird installiert …"
  apk add --no-cache rclone >/dev/null
fi

if [ "${1:-loop}" = now ]; then
  run_backup
  exit $?
fi

log "Tägliche Sicherung um $HOUR:00 UTC, Ablage $BACKUP_DIR${REMOTE:+, Kopie nach $REMOTE}"
# a first backup soon after the first start, so nobody waits a day to see it work
if [ ! -f "$STATUS" ]; then
  sleep 120
  run_backup || true
fi
while true; do
  now=$(date -u +%s)
  next=$((now - now % 86400 + HOUR * 3600))
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  run_backup || true
done
