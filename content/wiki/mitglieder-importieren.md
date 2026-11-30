---
title: Mitglieder importieren
description: Die bestehende Mitgliederliste aus Excel oder einer anderen Vereinssoftware als CSV-Datei übernehmen.
---

Statt jedes Mitglied einzeln anzulegen, übernimmst du eure Liste in einem Schritt. Du brauchst sie als **CSV-Datei** – das kann jede Tabellenkalkulation speichern.

![Seite Mitglieder importieren](/hilfe-bilder/import.webp "Mitglieder → Importieren")

## So geht's

1. Öffne **Mitglieder → Importieren** und klicke **Vorlage herunterladen**. Die Vorlage enthält bereits alle Spaltenüberschriften.
2. Kopiere eure Daten in die Vorlage – oder benenne die Spalten in eurer eigenen Liste so wie in der Vorlage.
3. Speichere die Datei in Excel mit **Datei → Speichern unter → CSV UTF-8 (durch Trennzeichen getrennt)**.
4. Wähle die Datei unter **CSV-Datei** aus und klicke **Importieren**.

Nach dem Import siehst du, wie viele Mitglieder übernommen und wie viele übersprungen wurden.

## Aufbau der Datei

| Spalte | Pflicht | Hinweise |
|---|---|---|
| Vorname | ja | |
| Nachname | ja | |
| Email | ja | gültige Adresse, im Verein eindeutig |
| Telefon | | |
| Geburtstag | | `31.12.1980` oder `1980-12-31` |
| Strasse | | Straße und Hausnummer |
| PLZ | | |
| Ort | | |
| Eintrittsdatum | | wie Geburtstag |
| Status | | `aktiv`, `passiv`, `ehrenmitglied`, `ausgetreten` (`inaktiv` wird zu passiv); leer = aktiv |
| Funktion | | zum Beispiel Kapellmeister, Jugendwart |
| Mitgliedsbeitrag | | Jahresbeitrag, `45` oder `45,50` |

- Als Trennzeichen gehen **Strichpunkt** (Standard bei deutschem Excel) und **Komma**.
- Die **Reihenfolge der Spalten** ist egal, nur die Überschriften müssen stimmen.

## Was passiert bei Fehlern?

- Mitglieder, deren **E-Mail-Adresse schon im Verein vorkommt**, werden übersprungen. Du kannst dieselbe Datei also gefahrlos ein zweites Mal importieren, etwa nach einer Korrektur.
- Zeilen mit einem Fehler – fehlende Pflichtangabe, ungültige E-Mail, unlesbarer Beitrag – werden **nicht** übernommen, alle anderen schon. Die Meldung nennt die betroffenen Zeilen, zum Beispiel `Zeile 14: E-Mail ungültig`. Korrigiere sie und importiere die Datei erneut; bereits übernommene Mitglieder werden dabei übersprungen.
- Die Datei darf höchstens **2 MB** groß sein – das reicht für viele tausend Mitglieder.
- Erlaubt eure Lizenz weniger Mitglieder als in der Datei stehen, bricht der Import mit einem Hinweis ab.

> **Tipp:** Umlaute erscheinen falsch? Dann wurde die Datei nicht als UTF-8 gespeichert. Wähle in Excel ausdrücklich **CSV UTF-8**.
