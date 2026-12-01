# Datensicherung

Der Dienst `backup` in `docker-compose.yml` sichert jede Nacht die Datenbank und alle hochgeladenen Dateien (Logos, Dokumente, Belege). Er startet mit `docker compose up -d` automatisch und braucht keine weitere Einrichtung.

## Was passiert jede Nacht

1. **Sicherung:** Der Dienst schreibt einen Datenbank-Dump (`pg_dump`) und ein Archiv aller Dateien in einen neuen Ordner unter `daily/`. Das passiert um `BACKUP_HOUR_UTC` (Standard 2 Uhr UTC, also 3 Uhr Wiener Winterzeit).
2. **Wiederherstellungsprobe:** Der Dump wird in eine leere Prüf-Datenbank eingespielt und mit der echten Datenbank verglichen (Tabellen, Vereine). Schlägt die Probe fehl, gilt die Sicherung als fehlgeschlagen.
3. **Prüfsummen:** `SHA256SUMS` hält fest, dass die Dateien später unverändert sind.
4. **Aufbewahrung:** Es bleiben die letzten 14 täglichen, 8 wöchentlichen (Sonntag) und 12 monatlichen (Monatserster) Sicherungen erhalten. Wöchentliche und monatliche Sicherungen sind Hardlinks und brauchen keinen zusätzlichen Platz.
5. **Kopie an einen zweiten Ort:** Diese Kopie wird nur gemacht, wenn sie eingerichtet ist (siehe unten).
6. **Status:** `status.json` hält das Ergebnis fest. Die Plattform-Verwaltung zeigt es oben auf der Seite „Vereine“ an. Fehlt eine Sicherung oder schlägt sie fehl, bekommen alle Plattform-Admins höchstens einmal am Tag eine E-Mail.

Die erste Sicherung läuft zwei Minuten nach dem ersten Start des Dienstes. Eine Sicherung sofort startest du mit:

```bash
docker compose exec backup sh /scripts/backup.sh now
```

## Einstellungen (.env)

| Variable               | Standard                | Bedeutung                                              |
| ---------------------- | ----------------------- | ------------------------------------------------------ |
| `BACKUP_HOUR_UTC`      | `2`                     | Stunde der täglichen Sicherung (UTC)                   |
| `BACKUP_KEEP_DAILY`    | `14`                    | Anzahl täglicher Sicherungen                           |
| `BACKUP_KEEP_WEEKLY`   | `8`                     | Anzahl wöchentlicher Sicherungen                       |
| `BACKUP_KEEP_MONTHLY`  | `12`                    | Anzahl monatlicher Sicherungen                         |
| `BACKUP_PATH`          | Docker-Volume `backups` | Ablageort auf dem Server, z. B. `/mnt/backup`          |
| `BACKUP_RCLONE_REMOTE` | leer                    | Zweiter Ablageort, z. B. `storagebox:vereinsplattform` |

## Wichtig: eine Kopie an einem zweiten Ort

Eine Sicherung auf demselben Server hilft bei einem Bedienfehler oder einem kaputten Update. Fällt aber der Server oder seine Festplatte aus, ist sie mit weg. Richte deshalb eine Kopie an einem zweiten Ort ein, zum Beispiel eine Hetzner Storage Box oder einen S3-Speicher. Die Plattform-Verwaltung zeigt eine Warnung, solange diese Kopie fehlt.

Der Dienst nutzt dafür [rclone](https://rclone.org). Beispiel für eine Storage Box per SFTP, verschlüsselt:

1. Lege die Datei `docker/backup/rclone/rclone.conf` an. Sie ist in `.gitignore` und landet nie im Repository:

   ```ini
   [storagebox-raw]
   type = sftp
   host = u123456.your-storagebox.de
   port = 23
   user = u123456
   pass = <mit "rclone obscure DEIN-PASSWORT" erzeugt>

   [storagebox]
   type = crypt
   remote = storagebox-raw:vereinsplattform
   password = <mit "rclone obscure LANGES-ZUFALLSPASSWORT" erzeugt>
   ```

   Mit `crypt` sind die Dateien auf der Storage Box verschlüsselt. **Bewahre das Crypt-Passwort getrennt vom Server auf**, etwa in einem Passwort-Manager. Ohne dieses Passwort ist die Kopie wertlos.

2. Trage in `.env` ein: `BACKUP_RCLONE_REMOTE=storagebox:`
3. Starte den Dienst neu und löse eine Sicherung aus:

   ```bash
   docker compose up -d backup
   docker compose exec backup sh /scripts/backup.sh now
   ```

`rclone` wird beim Start des Dienstes automatisch installiert, sobald `BACKUP_RCLONE_REMOTE` gesetzt ist.

## Wiederherstellen

```bash
docker compose stop app
docker compose exec backup sh /scripts/restore.sh                    # zeigt alle Sicherungen
docker compose exec backup sh /scripts/restore.sh 2026-12-01_0200    # stellt diese wieder her
docker compose start app
```

`restore.sh` prüft zuerst die Prüfsummen und fragt dann nach. Vor dem Einspielen sichert es den aktuellen Stand als `daily/<Zeitpunkt>_vor-wiederherstellung`. So lässt sich auch eine versehentliche Wiederherstellung rückgängig machen.

**Nach einem Totalausfall des Servers:** Richte den neuen Server nach `docs/deployment.md` ein und starte ihn mit derselben `.env`. Dasselbe `APP_SECRET` ist nötig, sonst funktionieren Zwei-Faktor-Codes und Einmal-Passwörter nicht mehr. Hole dann die letzte Sicherung zurück, zum Beispiel mit `docker compose exec backup rclone copy storagebox:daily/<Name> /backups/daily/<Name>`, und stelle sie wie oben wieder her.

## Regelmäßig üben

Die nächtliche Probe beweist, dass sich die Datenbank einspielen lässt. Einmal im Jahr sollte trotzdem jemand die ganze Wiederherstellung auf einem Testserver durchspielen. Nur so weiß man im Ernstfall, wie lange es dauert und was fehlt.
