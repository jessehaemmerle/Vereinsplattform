---
title: Kontoauszug importieren
description: Den Kontoauszug hochladen – die Plattform erkennt Zahlungen zu Rechnungen und Beiträgen und bucht sie mit einem Klick.
---

Statt jede Zahlung einzeln als bezahlt zu markieren, ladet ihr den Kontoauszug aus dem Online-Banking hoch. Importieren dürfen Vereins-Admin und Kassier.

## Datei aus dem Online-Banking

Unterstützt sind **camt.053** (XML) und der **CSV-Export** der meisten Banken:

- **George** (Erste, Sparkassen): Konto → Umsätze → Exportieren.
- **Raiffeisen ELBA / Mein ELBA**: Umsätze → Export → CSV.
- Andere Banken: Umsatzexport als CSV oder camt.053.

## Hochladen und zuordnen

1. **Finanzen → Kontoauszug**, Datei wählen, **Hochladen und zuordnen**.
2. Die Plattform schlägt für jede eingehende Zahlung eine Zuordnung vor (grün hinterlegt):
   - **Rechnung**, wenn die Rechnungsnummer im Verwendungszweck steht und der Betrag stimmt.
   - **Mitgliedsbeitrag**, wenn IBAN oder Name des Mitglieds und der Betrag passen. Hat das Mitglied eine offene Beitragsrechnung, wird diese bezahlt.
   - **Lastschrift**: Zeilen, die zu einem schon verbuchten [Lastschrift-Einzug](/lastschrift) gehören (der Einzug selbst oder seine Rückgabe), stehen auf **Ignorieren**, mit einem Hinweis auf die Lastschrift. Sie sind schon im Kassabuch. Ist eine Rückgabe bei der Lastschrift noch nicht erfasst, sagt der Hinweis das, und die Zeile bleibt offen, bis du sie dort erfasst hast. Jeder Einzug erklärt nur eine Gutschrift und eine Rückgabe, auch über mehrere Auszüge hinweg: Überweist das Mitglied den Beitrag danach selbst, wird diese Zahlung wie gewohnt als Beitrag vorgeschlagen.
3. Für die anderen Zeilen wählst du: **Als Einnahme/Ausgabe buchen** (mit Kategorie), **Ignorieren** (schon erfasst) oder **Später entscheiden**.
4. **Zuordnungen übernehmen**.

Als Zahlungsdatum gilt das Buchungsdatum aus dem Auszug.

## Doppelte Buchungen vermeiden

Jede Zeile wird nur einmal importiert. Lädst du einen Auszug mit überlappendem Zeitraum hoch, werden bekannte Zeilen übersprungen. Zeilen, die du auf **Später** gelassen hast, findest du wieder unter **Bisherige Importe**.
