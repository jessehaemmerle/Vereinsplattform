---
title: Rundschreiben und Vorlagen
description: E-Mails an Mitgliedergruppen oder offene Beiträge senden, Platzhalter und wiederverwendbare Vorlagen.
---

Unter **Nachrichten** schreibt ihr Rundschreiben an eure Mitglieder. Senden dürfen Vereins-Admin und Schriftführer.

![Nachrichten](/hilfe-bilder/nachrichten.webp "Rundschreiben mit Empfängergruppen und Vorlagen.")

## Rundschreiben senden

1. Wähle die **Empfänger**: aktive Mitglieder, passive Mitglieder, Ehrenmitglieder – einzeln oder kombiniert. Ausgetretene bekommen nie Rundschreiben.
2. Optional **Nur mit offenem Beitrag** für Zahlungserinnerungen.
3. Wähle eine **Vorlage** oder schreibe **Betreff** und **Nachricht** selbst.
4. **Senden**.

**Jede Person bekommt eine eigene E-Mail.** Niemand sieht die Adressen der anderen. Antworten gehen an die **Kontakt-E-Mail** des Vereins aus den Einstellungen. Nach dem Senden landest du im **Versandprotokoll**.

## Versandprotokoll

Zu jedem Versand gibt es eine Liste aller Empfänger mit dem Stand: **Gesendet**, **Fehlgeschlagen** (mit dem Grund, den der Mail-Server nennt), oder **Wartet**, solange der Versand noch läuft. Du findest sie später unter **Zuletzt gesendet**, mit einem Klick auf den Betreff.

- **Große Verteiler:** Der Versand läuft im Hintergrund weiter. Du kannst die Seite verlassen.
- **Fehlgeschlagen:** Mit **Erneut senden** geht die Nachricht nur an die Personen, bei denen es nicht geklappt hat. Alle anderen bekommen nichts doppelt. War eine Adresse falsch, korrigiere sie zuerst beim Mitglied; der neue Versuch nimmt die aktuelle Adresse.
- **Gesendet** heißt: an den Mail-Server übergeben. Ob die Nachricht im Postfach oder im Spam gelandet ist, sieht die Plattform nicht.

Dasselbe Protokoll gibt es für Einladungen zu [Terminen](/termine-und-kalender) und [Versammlungen](/versammlungen) und für Nachrichten an ein einzelnes Mitglied. Wird ein Mitglied gelöscht, verschwindet seine Zeile aus den Protokollen. Ist ein Mitglied inzwischen ausgetreten, bekommt es bei einem neuen Versuch keine E-Mail mehr.

## Platzhalter

Platzhalter in doppelten geschweiften Klammern werden für jede Person ersetzt:

| Platzhalter | wird zu |
|---|---|
| `{{vorname}}` | Vorname des Mitglieds |
| `{{nachname}}` | Nachname |
| `{{verein}}` | Name eures Vereins |
| `{{beitrag}}` | Jahresbeitrag des Mitglieds |
| `{{iban}}` | IBAN des Vereins |

> **Beispiel:** „Hallo {{vorname}}, bitte überweise deinen Beitrag von {{beitrag}} auf {{iban}}.“

## Vorlagen

Wiederkehrende Texte wie Zahlungserinnerung oder Einladung zur Generalversammlung speicherst du unter **Vorlagen → Neu** mit Name, Betreff und Text. Beim Schreiben wählst du sie dann aus und passt sie bei Bedarf an.

Die Vorlage **Geburtstagsgruß** ist von Anfang an da und hat eine feste Aufgabe: Sie geht automatisch an Mitglieder mit dem Haken **Geburtstagsmail versenden**, sobald euer Verein die [Geburtstagsgrüße](/vereinsdaten-und-zugaenge) eingeschaltet hat. Betreff und Text könnt ihr ändern; löschen und umbenennen lässt sie sich nicht.

## Einzelne Nachricht

Eine E-Mail an nur ein Mitglied schickst du auf dessen Detailseite mit **Nachricht**.
