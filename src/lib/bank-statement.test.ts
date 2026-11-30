import { describe, expect, it } from "vitest";
import { decodeStatement, entryHash, parseAmount, parseCamt, parseCsv, parseStatement, suggestMatches, type StatementEntry } from "./bank-statement";

const camt = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt>
<Ntry><Amt Ccy="EUR">40.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-11-28</Dt></BookgDt>
 <NtryDtls><TxDtls><RltdPties><Dbtr><Pty><Nm>Gruber Anna</Nm></Pty></Dbtr><DbtrAcct><Id><IBAN>AT611904300234573201</IBAN></Id></DbtrAcct></RltdPties>
 <RmtInf><Ustrd>Mitgliedsbeitrag 2026 &amp; Danke</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">120.50</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-11-29</Dt></BookgDt>
 <NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Musikhaus Linz</Nm></Cdtr></RltdPties><RmtInf><Ustrd>Noten</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">65.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-11-30</Dt></BookgDt>
 <NtryDtls><TxDtls><AmtDtls><TxAmt><Amt Ccy="EUR">25.00</Amt></TxAmt></AmtDtls><RltdPties><Dbtr><Nm>Bauer Sophie</Nm></Dbtr></RltdPties></TxDtls>
 <TxDtls><AmtDtls><TxAmt><Amt Ccy="EUR">40.00</Amt></TxAmt></AmtDtls><RltdPties><Dbtr><Nm>Hofer Michael</Nm></Dbtr></RltdPties><RmtInf><Strd><CdtrRefInf><Ref>RE-2026-0007</Ref></CdtrRefInf></Strd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">10.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>PDNG</Cd></Sts><BookgDt><Dt>2026-11-30</Dt></BookgDt></Ntry>
</Stmt></BkToCstmrStmt></Document>`;

describe("camt.053", () => {
  it("reads entries, counterparties and splits batch bookings", () => {
    const e = parseCamt(camt);
    expect(e).toHaveLength(4);
    expect(e[0]).toMatchObject({ amountCents: 4000, name: "Gruber Anna", iban: "AT611904300234573201", text: "Mitgliedsbeitrag 2026 & Danke" });
    expect(e[0].bookingDate.toISOString().slice(0, 10)).toBe("2026-11-28");
    expect(e[1]).toMatchObject({ amountCents: -12050, name: "Musikhaus Linz", text: "Noten" });
    expect(e[2]).toMatchObject({ amountCents: 2500, name: "Bauer Sophie" });
    expect(e[3]).toMatchObject({ amountCents: 4000, name: "Hofer Michael", text: "RE-2026-0007" });
    expect(parseStatement(camt).format).toBe("camt");
  });
});

describe("CSV", () => {
  it("reads a George-style export with headings", () => {
    const csv = `Buchungsdatum;Partnername;Partner IBAN;Betrag;Währung;Buchungs-Info\n28.11.2026;Gruber Anna;AT61 1904 3002 3457 3201;40,00;EUR;Beitrag 2026\n29.11.2026;Musikhaus Linz;;-1.120,50;EUR;"Noten; Stimmen"`;
    const e = parseCsv(csv);
    expect(e).toHaveLength(2);
    expect(e[0]).toMatchObject({ amountCents: 4000, name: "Gruber Anna", iban: "AT611904300234573201", text: "Beitrag 2026" });
    expect(e[1]).toMatchObject({ amountCents: -112050, text: "Noten; Stimmen" });
  });

  it("reads separate credit/debit columns", () => {
    const e = parseCsv(`Datum,Auftraggeber,Verwendungszweck,Soll,Haben\n2026-11-28,Maria Huber,Beitrag,,40.00\n2026-11-29,Strom AG,Rechnung,55.10,`);
    expect(e.map((x) => x.amountCents)).toEqual([4000, -5510]);
  });

  it("reads a headerless ELBA export by content", () => {
    const e = parseCsv(`28.11.2026;Gutschrift Mitgliedsbeitrag Gruber Anna AT611904300234573201;28.11.2026;+40,00;EUR;28.11.2026 10:00:00`);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ amountCents: 4000, iban: "AT611904300234573201" });
  });

  it("parses amounts in Austrian and English notation", () => {
    expect(parseAmount("1.234,56")).toBe(123456);
    expect(parseAmount("-40,00")).toBe(-4000);
    expect(parseAmount("40.5")).toBe(4050);
    expect(parseAmount("€ 25")).toBe(2500);
    expect(parseAmount("abc")).toBeNull();
  });

  it("decodes Windows-1252 exports", () => {
    expect(decodeStatement(new Uint8Array([0x47, 0x72, 0xfc, 0x6e]))).toBe("Grün");
  });
});

describe("matching", () => {
  const day = new Date("2026-11-28T00:00:00Z");
  const entry = (amountCents: number, name: string | null, text: string | null, iban: string | null = null): StatementEntry => ({
    bookingDate: day,
    amountCents,
    name,
    text,
    iban,
  });
  const invoices = [
    { id: "inv7", number: "RE-2026-0007", grossCents: 4000, recipientMemberId: null, feeYear: null },
    { id: "feeinv", number: "RE-2026-0009", grossCents: 2500, recipientMemberId: "bauer", feeYear: 2026 },
  ];
  const fees = [
    { memberId: "gruber", firstName: "Anna", lastName: "Gruber", amountCents: 4000, iban: "AT611904300234573201" },
    { memberId: "bauer", firstName: "Sophie", lastName: "Bauer", amountCents: 2500, iban: null },
    { memberId: "moser", firstName: "Lukas", lastName: "Moser", amountCents: 2500, iban: null },
  ];

  it("finds invoices by number, fees by IBAN or name, fee invoices through the member", () => {
    const s = suggestMatches(
      [
        entry(4000, "Firma X", "Rg RE 2026 0007"),
        entry(4000, "Anna G.", "Beitrag", "AT61 1904 3002 3457 3201"),
        entry(2500, "SOPHIE BAUER", "Mitgliedsbeitrag"),
        entry(2500, null, "Beitrag Lukas Moser"),
        entry(9999, "Gruber Anna", null),
        entry(-4000, "Gruber Anna", "RE-2026-0007"),
      ],
      invoices,
      fees,
    );
    expect(s).toEqual([
      { kind: "invoice", invoiceId: "inv7" },
      { kind: "fee", memberId: "gruber" },
      { kind: "invoice", invoiceId: "feeinv" },
      { kind: "fee", memberId: "moser" },
      null,
      null,
    ]);
  });

  it("suggests each target only once", () => {
    const s = suggestMatches([entry(2500, null, "Lukas Moser"), entry(2500, null, "Lukas Moser")], [], fees);
    expect(s).toEqual([{ kind: "fee", memberId: "moser" }, null]);
  });

  it("keeps identical lines distinct in the fingerprint", () => {
    const seen = new Map<string, number>();
    const a = entryHash(entry(2500, null, "x"), seen);
    const b = entryHash(entry(2500, null, "x"), seen);
    expect(a).not.toBe(b);
    expect(entryHash(entry(2500, null, "x"), new Map())).toBe(a);
  });
});
