# Automatischer Deploy

Nach jedem Merge auf `main` läuft:

1. **CI** – Lint, Typprüfung, Unit- und E2E-Tests.
2. **Docker-Image** – nur wenn die CI grün ist: Image bauen, nach `ghcr.io/jessehaemmerle/vereinsplattform` hochladen.
3. **Deploy** – GitHub verbindet sich per SSH mit dem Server und führt dort `scripts/deploy.sh` aus:
   - neuesten Code von `main` holen (nur Fast-Forward),
   - neues Image laden, Container neu starten (Migrationen laufen beim Start),
   - warten, bis die App „healthy“ meldet, sonst schlägt der Lauf fehl und zeigt die letzten Log-Zeilen.

Ohne hinterlegte Secrets wird Schritt 3 übersprungen. Manuell neu ausrollen: *Actions → Docker-Image → Run workflow*.

## Sicherheit

- Der Deploy-Schlüssel ist ein **eigener** SSH-Schlüssel, nur für diesen Zweck.
- Auf dem Server darf er **nur** `scripts/deploy.sh` ausführen (`command=` in `authorized_keys`), ohne Terminal und ohne Weiterleitungen. Wer den Schlüssel stiehlt, kann damit nur einen Deploy auslösen.
- Der Fingerabdruck des Servers ist fest hinterlegt (`DEPLOY_KNOWN_HOSTS`): GitHub verbindet sich nur mit genau diesem Server.
- Die Zugangsdaten liegen nur in den GitHub-Secrets, nicht im Code.

## Einrichtung (einmalig, ca. 10 Minuten)

Voraussetzung: Der Server läuft bereits mit `docker compose` aus einem `git clone` dieses Repositorys (z. B. in `/opt/vereinsplattform`), und der Benutzer, der deployt, darf `docker` ausführen (Gruppe `docker`).

### 1. Auf dem Server: Image-Login und Git prüfen

Als der Benutzer, der später deployt:

```bash
cd /opt/vereinsplattform            # dein Pfad
git pull                            # muss ohne Passwortabfrage funktionieren
echo <TOKEN> | docker login ghcr.io -u jessehaemmerle --password-stdin   # Token mit „read:packages“
docker compose pull app             # muss das Image laden
```

Bei einem privaten Repository braucht `git pull` einen Zugang ohne Rückfrage, z. B. einen [Deploy-Key mit Leserecht](https://docs.github.com/de/authentication/connecting-to-github-with-ssh/managing-deploy-keys) oder ein Token in der Remote-URL.

### 2. Deploy-Schlüssel erzeugen

Auf deinem eigenen Rechner (nicht auf dem Server):

```bash
ssh-keygen -t ed25519 -N "" -C "github-deploy-vereinsplattform" -f vereinsplattform-deploy
```

Das erzeugt `vereinsplattform-deploy` (privat, kommt zu GitHub) und `vereinsplattform-deploy.pub` (öffentlich, kommt auf den Server).

### 3. Öffentlichen Schlüssel auf dem Server eintragen

In `~/.ssh/authorized_keys` des Deploy-Benutzers **eine** Zeile ergänzen, Pfad anpassen, danach den Inhalt von `vereinsplattform-deploy.pub`:

```
command="/opt/vereinsplattform/scripts/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA… github-deploy-vereinsplattform
```

Test von deinem Rechner – das löst bereits einen Deploy aus:

```bash
ssh -i vereinsplattform-deploy <benutzer>@<server>
```

### 4. Fingerabdruck des Servers

```bash
ssh-keyscan -t ed25519 <server> 2>/dev/null
```

Ergibt eine Zeile wie `<server> ssh-ed25519 AAAA…`. Zur Kontrolle auf dem Server `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` ausführen und mit `ssh-keyscan -t ed25519 <server> | ssh-keygen -lf -` vergleichen – beide Fingerabdrücke müssen gleich sein. Läuft SSH nicht auf Port 22: `ssh-keyscan -p <port> …`, die Zeile beginnt dann mit `[<server>]:<port>`.

### 5. Secrets bei GitHub hinterlegen

*Repository → Settings → Secrets and variables → Actions → New repository secret*:

| Name | Inhalt |
|---|---|
| `DEPLOY_HOST` | Hostname oder IP des Servers |
| `DEPLOY_USER` | Benutzer auf dem Server |
| `DEPLOY_SSH_KEY` | kompletter Inhalt der Datei `vereinsplattform-deploy` (privater Schlüssel) |
| `DEPLOY_KNOWN_HOSTS` | die Zeile aus Schritt 4 |
| `DEPLOY_PORT` | nur wenn SSH nicht auf Port 22 läuft |

Danach die private Schlüsseldatei auf deinem Rechner löschen oder sicher verwahren.

Optional: Unter *Settings → Environments → production* lässt sich eine Freigabe einstellen („Required reviewers“). Dann wartet jeder Deploy auf deinen Klick.

### 6. Ausprobieren

*Actions → Docker-Image → Run workflow*. Der Job „deploy“ zeigt die Ausgabe von `scripts/deploy.sh` und endet mit `Deploy erfolgreich: <commit>`.

## Fehlerbehebung

| Meldung | Ursache |
|---|---|
| `Host key verification failed` | `DEPLOY_KNOWN_HOSTS` passt nicht zum Server (oder falscher Port). |
| `Permission denied (publickey)` | Öffentlicher Schlüssel fehlt in `authorized_keys` oder falscher `DEPLOY_USER`. |
| `Connection timed out` | Firewall lässt GitHub nicht auf den SSH-Port; GitHub nutzt [wechselnde IP-Adressen](https://api.github.com/meta). |
| `Not possible to fast-forward` | Auf dem Server wurden Dateien im Repository geändert – mit `git status` prüfen und lokale Änderungen in `.env` verschieben. |
| `denied` beim Image | `docker login ghcr.io` auf dem Server fehlt oder Token abgelaufen. |
| `Die App ist nicht gesund` | Die neue Version startet nicht – Logs stehen im Job. Zurück auf die vorige Version: auf dem Server `APP_IMAGE=ghcr.io/jessehaemmerle/vereinsplattform:<alter-commit> docker compose up -d`. |

Von Hand ausrollen geht weiterhin: auf dem Server `./scripts/deploy.sh`.
