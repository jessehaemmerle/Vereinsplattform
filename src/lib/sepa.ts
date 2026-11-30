import { z } from "zod";

/** Remainder of a long digit string modulo 97 (chunked, no BigInt needed). */
function mod97(digits: string) {
  let rest = 0;
  for (let i = 0; i < digits.length; i += 7) rest = Number(String(rest) + digits.slice(i, i + 7)) % 97;
  return rest;
}

const toDigits = (s: string) => s.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));

export function normalizeIban(value: string) {
  return value.replace(/\s/g, "").toUpperCase();
}

export function isValidIban(value: string) {
  const iban = normalizeIban(value);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  if (iban.startsWith("AT") && iban.length !== 20) return false;
  if (iban.startsWith("DE") && iban.length !== 22) return false;
  return mod97(toDigits(iban.slice(4) + iban.slice(0, 4))) === 1;
}

export function formatIban(value: string) {
  return normalizeIban(value)
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

/** SEPA creditor identifier, e.g. AT61ZZZ01234567890: check digits cover country + national part, not the business code. */
export function isValidCreditorId(value: string) {
  const ci = value.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{3}[A-Z0-9]{1,28}$/.test(ci)) return false;
  return mod97(toDigits(ci.slice(7) + ci.slice(0, 4))) === 1;
}

const optional = (v: unknown) => (typeof v === "string" ? v.replace(/\s/g, "").toUpperCase() || null : (v ?? null));

export const creditorIdField = () =>
  z.preprocess(optional, z.string().refine(isValidCreditorId, "Gläubiger-ID ungültig (z. B. AT12ZZZ00000000001)").nullable());

export const ibanField = () => z.preprocess(optional, z.string().refine(isValidIban, "IBAN ungültig – bitte Tippfehler prüfen").nullable());

export const bicField = () =>
  z.preprocess(
    optional,
    z
      .string()
      .regex(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/, "BIC ungültig")
      .nullable(),
  );

/** Mandate reference of a member (max. 35 characters, SEPA character set). */
export function mandateReference(memberId: string, now = new Date()) {
  return `MITGL-${memberId.slice(-10).toUpperCase()}-${now.getTime().toString(36).toUpperCase()}`.slice(0, 35);
}

const TRANSLIT: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  ß: "ss",
  é: "e",
  è: "e",
  á: "a",
  à: "a",
  ó: "o",
  ç: "c",
  "&": "+",
};

/** Text in the SEPA character set (Latin basic): umlauts transliterated, anything else becomes a space. */
export function sepaText(value: string, max: number) {
  return value
    .replace(/[äöüÄÖÜßéèáàóç&]/g, (c) => TRANSLIT[c])
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const amount = (cents: number) => (cents / 100).toFixed(2);
const agent = (bic: string | null | undefined) =>
  bic ? `<FinInstnId><BICFI>${esc(bic)}</BICFI></FinInstnId>` : "<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>";

export type DebitTx = {
  endToEndId: string;
  amountCents: number;
  mandateRef: string;
  mandateDate: Date;
  sequence: "FRST" | "RCUR";
  name: string;
  iban: string;
  bic?: string | null;
  text: string;
};

export type DebitFile = {
  msgId: string;
  createdAt: Date;
  collectionDate: Date;
  creditor: { name: string; iban: string; bic?: string | null; creditorId: string };
  transactions: DebitTx[];
};

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/**
 * SEPA core direct debit initiation, ISO 20022 pain.008.001.08 (the version Austrian and German banks expect since 2025).
 * One payment block per sequence type (first and recurring collections must not be mixed).
 */
export function buildPain008(file: DebitFile) {
  const total = file.transactions.reduce((a, t) => a + t.amountCents, 0);
  const groups = (["FRST", "RCUR"] as const).map((seq) => ({ seq, txs: file.transactions.filter((t) => t.sequence === seq) })).filter((g) => g.txs.length);
  const creditorName = esc(sepaText(file.creditor.name, 70));
  const blocks = groups.map(({ seq, txs }) => {
    const sum = txs.reduce((a, t) => a + t.amountCents, 0);
    const items = txs
      .map(
        (t) => `      <DrctDbtTxInf>
        <PmtId><EndToEndId>${esc(sepaText(t.endToEndId, 35))}</EndToEndId></PmtId>
        <InstdAmt Ccy="EUR">${amount(t.amountCents)}</InstdAmt>
        <DrctDbtTx><MndtRltdInf><MndtId>${esc(sepaText(t.mandateRef, 35))}</MndtId><DtOfSgntr>${isoDate(t.mandateDate)}</DtOfSgntr></MndtRltdInf></DrctDbtTx>
        <DbtrAgt>${agent(t.bic)}</DbtrAgt>
        <Dbtr><Nm>${esc(sepaText(t.name, 70))}</Nm></Dbtr>
        <DbtrAcct><Id><IBAN>${normalizeIban(t.iban)}</IBAN></Id></DbtrAcct>
        <RmtInf><Ustrd>${esc(sepaText(t.text, 140))}</Ustrd></RmtInf>
      </DrctDbtTxInf>`,
      )
      .join("\n");
    return `    <PmtInf>
      <PmtInfId>${esc(sepaText(`${file.msgId}-${seq}`, 35))}</PmtInfId>
      <PmtMtd>DD</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${txs.length}</NbOfTxs>
      <CtrlSum>${amount(sum)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><LclInstrm><Cd>CORE</Cd></LclInstrm><SeqTp>${seq}</SeqTp></PmtTpInf>
      <ReqdColltnDt>${isoDate(file.collectionDate)}</ReqdColltnDt>
      <Cdtr><Nm>${creditorName}</Nm></Cdtr>
      <CdtrAcct><Id><IBAN>${normalizeIban(file.creditor.iban)}</IBAN></Id></CdtrAcct>
      <CdtrAgt>${agent(file.creditor.bic)}</CdtrAgt>
      <ChrgBr>SLEV</ChrgBr>
      <CdtrSchmeId><Id><PrvtId><Othr><Id>${esc(file.creditor.creditorId)}</Id><SchmeNm><Prtry>SEPA</Prtry></SchmeNm></Othr></PrvtId></Id></CdtrSchmeId>
${items}
    </PmtInf>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrDrctDbtInitn>
    <GrpHdr>
      <MsgId>${esc(sepaText(file.msgId, 35))}</MsgId>
      <CreDtTm>${file.createdAt.toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${file.transactions.length}</NbOfTxs>
      <CtrlSum>${amount(total)}</CtrlSum>
      <InitgPty><Nm>${creditorName}</Nm></InitgPty>
    </GrpHdr>
${blocks.join("\n")}
  </CstmrDrctDbtInitn>
</Document>
`;
}

/** First collection unless an earlier, not returned collection with the same mandate exists. */
export function sequenceFor(previous: { returnedAt: Date | null }[]): "FRST" | "RCUR" {
  return previous.some((p) => !p.returnedAt) ? "RCUR" : "FRST";
}
