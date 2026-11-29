#!/usr/bin/env bash
# Rolls out the current version on the server: newest code from main, newest image, restart, health check.
#
# Called by GitHub Actions over SSH as the forced command of the deploy key (see docs/deployment.md),
# or by hand: ./scripts/deploy.sh
# The only input accepted from the caller is a commit hash (via SSH_ORIGINAL_COMMAND or $1); it is
# checked to be part of main, nothing of it is ever executed.
set -euo pipefail

# Everything runs inside main(): bash has read the whole function before "git merge" may replace this file.
main() {
  cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.."

  exec 9>"${TMPDIR:-/tmp}/vereinsplattform-deploy.lock"
  if ! flock -n 9; then
    echo "Ein anderer Deploy läuft gerade – abgebrochen."
    exit 1
  fi

  local wanted="${1:-${SSH_ORIGINAL_COMMAND:-}}"
  if [[ -n "$wanted" && ! "$wanted" =~ ^[0-9a-f]{7,40}$ ]]; then
    echo "Ungültige Version: nur ein Commit-Hash ist erlaubt."
    exit 2
  fi

  echo "== Code von main holen"
  git fetch --quiet origin main
  git merge --ff-only --quiet origin/main
  if [[ -n "$wanted" ]] && ! git merge-base --is-ancestor "$wanted" HEAD 2>/dev/null; then
    echo "Commit $wanted ist (noch) nicht auf main – abgebrochen."
    exit 3
  fi
  echo "Stand: $(git log -1 --format='%h %s')"

  echo "== Image laden"
  docker compose pull --quiet app

  echo "== Container starten (Migrationen laufen beim Start)"
  docker compose up -d --remove-orphans

  echo "== Warten, bis die App gesund ist"
  local cid status=""
  cid="$(docker compose ps -q app)"
  for _ in $(seq 1 60); do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || echo missing)"
    [[ "$status" == "healthy" ]] && break
    if [[ "$status" == "unhealthy" || "$status" == "missing" ]]; then break; fi
    sleep 3
  done
  if [[ "$status" != "healthy" ]]; then
    echo "Die App ist nicht gesund (Status: $status). Letzte Log-Zeilen:"
    docker compose logs --tail 40 app || true
    exit 4
  fi

  docker image prune -f >/dev/null || true
  echo "Deploy erfolgreich: $(git rev-parse --short HEAD)"
}

main "$@"
exit
