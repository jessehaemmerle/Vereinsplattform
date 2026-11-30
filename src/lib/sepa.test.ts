import { describe, expect, it } from "vitest";
import { buildPain008, formatIban, isValidCreditorId, isValidIban, mandateReference, sepaText, sequenceFor } from "./sepa";

describe("IBAN and creditor ID", () => {
  it("checks IBANs with mod 97", () => {
    expect(isValidIban("AT61 1904 3002 3457 3201")).toBe(true);
    expect(isValidIban("AT611904300234573202")).toBe(false);
    expect(isValidIban("AT6119043002345732")).toBe(false); // wrong length for AT
    expect(isValidIban("DE89370400440532013000")).toBe(true);
    expect(formatIban("at611904300234573201")).toBe("AT61 1904 3002 3457 3201");
  });

  it("checks creditor IDs without the business code", () => {
    expect(isValidCreditorId("AT14ZZZ00000123456")).toBe(true);
    expect(isValidCreditorId("AT14ABC00000123456")).toBe(true); // business code is free
    expect(isValidCreditorId("AT15ZZZ00000123456")).toBe(false);
    expect(isValidCreditorId("DE98ZZZ09999999999")).toBe(true);
  });
});

describe("pain.008", () => {
  const file = {
    msgId: "VP-20261201ABCDE",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    collectionDate: new Date("2026-12-10T00:00:00Z"),
    creditor: { name: "Musikverein Grünbach & Co", iban: "AT611904300234573201", bic: "RZOOAT2L", creditorId: "AT14ZZZ00000123456" },
    transactions: [
      {
        endToEndId: "E1",
        amountCents: 4000,
        mandateRef: "MITGL-1",
        mandateDate: new Date("2026-01-10T00:00:00Z"),
        sequence: "FRST" as const,
        name: "Thomas Berger",
        iban: "AT48 3200 0000 1234 5864",
        text: "Mitgliedsbeitrag 2026",
      },
      {
        endToEndId: "E2",
        amountCents: 2550,
        mandateRef: "MITGL-2",
        mandateDate: new Date("2025-01-10T00:00:00Z"),
        sequence: "RCUR" as const,
        name: "Sophie Bäuerle",
        iban: "AT242011182221219800",
        bic: "GIBAATWW",
        text: "Beitrag <2026>",
      },
    ],
  };
  const xml = buildPain008(file);

  it("has header totals and one block per sequence type", () => {
    expect(xml).toContain('xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08"');
    expect(xml).toContain("<NbOfTxs>2</NbOfTxs>");
    expect(xml).toContain("<CtrlSum>65.50</CtrlSum>");
    expect(xml.match(/<PmtInf>/g)).toHaveLength(2);
    expect(xml).toContain("<SeqTp>FRST</SeqTp>");
    expect(xml).toContain("<SeqTp>RCUR</SeqTp>");
    expect(xml).toContain("<ReqdColltnDt>2026-12-10</ReqdColltnDt>");
    expect(xml).toContain("<Id>AT14ZZZ00000123456</Id>");
  });

  it("uses the SEPA character set and BIC fallbacks", () => {
    expect(xml).toContain("<Nm>Musikverein Gruenbach + Co</Nm>");
    expect(xml).toContain("<Nm>Sophie Baeuerle</Nm>");
    expect(xml).toContain("<Ustrd>Beitrag 2026</Ustrd>");
    expect(xml).toContain("<IBAN>AT483200000012345864</IBAN>");
    expect(xml).toContain("<Othr><Id>NOTPROVIDED</Id></Othr>");
    expect(xml).toContain("<BICFI>GIBAATWW</BICFI>");
    expect(xml).not.toMatch(/[äöüß&](?!amp;|lt;|gt;)/);
  });

  it("is well-formed enough to have balanced tags", () => {
    const opens = (xml.match(/<[A-Za-z]+(\s[^>]*)?>/g) ?? []).length;
    const closes = (xml.match(/<\/[A-Za-z]+>/g) ?? []).length;
    expect(opens).toBe(closes);
  });
});

describe("helpers", () => {
  it("transliterates and limits text", () => {
    expect(sepaText("Grünbach – Ölberg & Söhne", 70)).toBe("Gruenbach Oelberg + Soehne");
    expect(sepaText("x".repeat(200), 35)).toHaveLength(35);
  });

  it("picks FRST until a collection went through", () => {
    expect(sequenceFor([])).toBe("FRST");
    expect(sequenceFor([{ returnedAt: new Date() }])).toBe("FRST");
    expect(sequenceFor([{ returnedAt: null }])).toBe("RCUR");
  });

  it("creates mandate references within 35 characters", () => {
    const ref = mandateReference("clx9a8b7c6d5e4f3g2h1", new Date("2026-12-01T00:00:00Z"));
    expect(ref.length).toBeLessThanOrEqual(35);
    expect(ref).toMatch(/^MITGL-[A-Z0-9]+-[A-Z0-9]+$/);
  });
});
