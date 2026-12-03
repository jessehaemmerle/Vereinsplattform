#!/bin/sh
set -e
echo "Datenbank-Migrationen werden angewendet …"
prisma migrate deploy
exec node server.js
