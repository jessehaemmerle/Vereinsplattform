---
title: SEPA-Lastschrift
description: Mitgliedsbeiträge per Lastschrift einziehen – vom Mandat über die Bankdatei bis zur Rücklastschrift.
---

Mit Lastschrift zieht der Verein die Beiträge von den Konten der Mitglieder ein. Ihr braucht dafür eine **Gläubiger-ID** und ein **Mandat** von jedem Mitglied.

## Voraussetzungen

1. **Gläubiger-ID** bei der Oesterreichischen Nationalbank beantragen (kostenlos, Format `AT12ZZZ…`).
2. Bei eurer Bank Lastschriften freischalten lassen.
3. Gläubiger-ID und Vereins-IBAN unter **Rechnungen → Einstellungen** eintragen.

## Mandate

Ein Mitglied erteilt das Mandat auf zwei Wegen:

- **Auf Papier:** Im Mitgliederformular unter **SEPA-Lastschrift** IBAN und Datum der Unterschrift eintragen. Die Mandatsreferenz vergibt die Plattform.
- **Online:** Im [Mitgliederbereich](/mitgliederbereich) unter **Beitrag per Lastschrift** gibt das Mitglied seine IBAN ein und bestätigt den Mandatstext. Dort kann es das Mandat auch widerrufen.

Ändert sich die IBAN, gilt das als neues Mandat. Die nächste Abbuchung ist dann wieder eine Erstlastschrift.

## Lastschrift erstellen

1. **Finanzen → Lastschrift**. Aufgelistet sind alle mit Mandat und offenem Beitrag. Hat jemand eine offene [Beitragsrechnung](/beitragsrechnungen), wird deren Betrag eingezogen.
2. Auswahl prüfen, **Einzug am** wählen (frühestens in zwei Tagen).
3. **Mitglieder vorab per E-Mail informieren** angehakt lassen: Mitglieder müssen vor dem Einzug über Betrag und Datum informiert werden.
4. **Lastschrift erstellen**, dann **SEPA-Datei (XML)** herunterladen und im Online-Banking hochladen.

Die Datei folgt dem Format pain.008.001.08, das österreichische und deutsche Banken verlangen.

## Nach dem Einzug

**Als eingezogen verbuchen**: Die Beiträge gelten als bezahlt, offene Beitragsrechnungen ebenso, und alles steht im [Kassabuch](/kassabuch).

Kommt ein Einzug zurück, etwa wegen fehlender Deckung oder Widerspruch: beim Eintrag **Rücklastschrift**. Der Beitrag ist dann wieder offen.

Im Kassabuch bleibt die Einnahme stehen, und eine Gegenbuchung mit dem heutigen Datum (Kategorie **Rücklastschrift**) nimmt sie zurück. So zeigt das Kassabuch dasselbe wie der Kontoauszug: Das Geld kam und ging wieder. Beides ist damit schon gebucht. Der [Kontoauszug-Import](/kontoauszug-import) erkennt die Zeile des Einzugs und die Zeile der Rückgabe und stellt sie von selbst auf **Ignorieren**. Überweist das Mitglied den Beitrag danach selbst, wird diese Zahlung wie gewohnt als Beitrag vorgeschlagen. Verrechnet die Bank eine Gebühr für die Rücklastschrift, buche sie als eigene Ausgabe.

Noch nicht bei der Bank? Dann kannst du einzelne Einträge **entfernen** oder die ganze Lastschrift **löschen**.
