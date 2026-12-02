import { createHash } from "node:crypto";

/** One booking line of a bank statement. amountCents > 0 = money in. */
export type StatementEntry = {
  bookingDate: Date;
  amountCents: number;
  name: string | null;
  iban: string | null;
  text: string | null;
  /** References the bank reports next to the text (end-to-end id, mandate). Not part of the line's identity. */
  refs?: string | null;
  /** Account of the other side of the booking, where the bank names both (a returned debit keeps the roles of the collection). */
  otherIban?: string | null;
};

const decodeXml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");

/** Content of the first element with this local name (namespace prefixes ignored). */
function tag(xml: string, name: string) {
  const m = new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(xml);
  return m ? m[1] : null;
}

function tags(xml: string, name: string) {
  const re = new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

const text = (xml: string | null) =>
  xml === null
    ? null
    : decodeXml(xml.replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim() || null;

function camtDate(xml: string) {
  const raw = text(tag(tag(xml, "BookgDt") ?? "", "Dt")) ?? text(tag(tag(xml, "BookgDt") ?? "", "DtTm")) ?? text(tag(tag(xml, "ValDt") ?? "", "Dt"));
  return raw ? new Date(`${raw.slice(0, 10)}T00:00:00Z`) : null;
}

function cents(raw: string | null) {
  if (!raw) return null;
  const n = Math.round(Number(raw.trim()) * 100);
  return Number.isFinite(n) ? n : null;
}

/**
 * Bank statement as ISO 20022 camt.053 (also camt.052/054): one entry per booking, batch bookings
 * with several transaction details are split. Debtor (incoming) or creditor (outgoing) is the counterparty.
 */
export function parseCamt(xml: string): StatementEntry[] {
  const out: StatementEntry[] = [];
  for (const ntry of tags(xml, "Ntry")) {
    const date = camtDate(ntry);
    const credit = text(tag(ntry, "CdtDbtInd")) === "CRDT";
    const status = text(tag(ntry, "Sts"));
    if (!date || (status && /PDNG|INFO/.test(status))) continue; // pending bookings are not final
    const details = tags(ntry, "TxDtls");
    const parts = details.length > 1 ? details : [details[0] ?? ntry];
    for (const part of parts) {
      const amount =
        cents(text(tag(tag(part, "AmtDtls") ?? "", "Amt")) ?? text(tag(part, "Amt"))) ?? (parts.length === 1 ? cents(text(tag(ntry, "Amt"))) : null);
      if (amount === null) continue;
      const party = tag(tag(part, "RltdPties") ?? "", credit ? "Dbtr" : "Cdtr");
      const account = tag(tag(part, "RltdPties") ?? "", credit ? "DbtrAcct" : "CdtrAcct");
      const remittance = [...tags(tag(part, "RmtInf") ?? "", "Ustrd").map(text), text(tag(tag(part, "CdtrRefInf") ?? "", "Ref"))].filter(Boolean).join(" ");
      const other = tag(tag(part, "RltdPties") ?? "", credit ? "CdtrAcct" : "DbtrAcct");
      const refs = [text(tag(tag(part, "Refs") ?? "", "EndToEndId")), text(tag(tag(part, "Refs") ?? "", "MndtId"))]
        .filter((r) => r && r !== "NOTPROVIDED")
        .join(" ");
      out.push({
        bookingDate: date,
        amountCents: credit ? Math.abs(amount) : -Math.abs(amount),
        name: party ? text(tag(party, "Nm")) : null,
        iban: account ? text(tag(account, "IBAN")) : null,
        text: remittance || text(tag(ntry, "AddtlNtryInf")),
        refs: refs || null,
        otherIban: other ? text(tag(other, "IBAN")) : null,
      });
    }
  }
  return out;
}

/** "1.234,56", "-40,00", "40.00", "+25" → cents. */
export function parseAmount(raw: string) {
  let s = raw.replace(/[\s€"]|EUR/g, "");
  if (!s) return null;
  const negative = /^-|-$/.test(s);
  s = s.replace(/^[+-]|[+-]$/g, "");
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100);
  return negative ? -n : n;
}

export function parseDate(raw: string) {
  const s = raw.trim().replace(/"/g, "");
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(s);
  if (m) {
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[1])));
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

/** Splits one CSV line (quotes may contain the delimiter). */
function splitLine(line: string, delimiter: string) {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === delimiter && !quoted) {
      cells.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

const find = (header: string[], patterns: RegExp[]) => {
  for (const p of patterns) {
    const i = header.findIndex((h) => p.test(h));
    if (i >= 0) return i;
  }
  return -1;
};

/**
 * CSV export of an online banking (George, ELBA, Bank Austria, N26 …). Columns are recognised by
 * their headings; exports without a heading row (e.g. ELBA) are read by content: first date, signed amount, longest text.
 */
export function parseCsv(content: string): StatementEntry[] {
  const lines = content
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (!lines.length) return [];
  const delimiter = [";", "\t", ","].map((d) => ({ d, n: splitLine(lines[0], d).length })).sort((a, b) => b.n - a.n)[0].d;
  const first = splitLine(lines[0], delimiter).map((h) => h.toLowerCase());
  const hasHeader = !first.some((c) => parseDate(c)) && first.some((c) => /[a-zäöü]{3}/.test(c));
  const rows = (hasHeader ? lines.slice(1) : lines).map((l) => splitLine(l, delimiter));

  if (hasHeader) {
    const iDate = find(first, [/^buchungsdatum/, /buchungstag/, /^datum/, /booking date/, /^date/, /valuta/]);
    const iAmount = find(first, [/^betrag/, /amount/, /^umsatz/]);
    const iIn = find(first, [/haben|gutschrift|eingang|credit/]);
    const iOut = find(first, [/soll|lastschrift|ausgang|debit/]);
    const iName = find(first, [/partnername|auftraggeber|empfänger|zahlungspflichtiger|partner|name|payee/]);
    const iIban = find(first, [/iban|kontonummer|partner.?konto/]);
    const iText = [/verwendungszweck|zahlungsreferenz|buchungs-?info|buchungstext|reference|text|beschreibung/]
      .map((p) => first.map((h, i) => (p.test(h) && i !== iName && i !== iIban ? i : -1)).filter((i) => i >= 0))
      .flat();
    if (iDate < 0 || (iAmount < 0 && iIn < 0)) return [];
    return rows
      .map((r) => {
        const date = parseDate(r[iDate] ?? "");
        let amount = iAmount >= 0 ? parseAmount(r[iAmount] ?? "") : null;
        if (amount === null && iIn >= 0) {
          const plus = parseAmount(r[iIn] ?? "") ?? 0;
          const minus = iOut >= 0 ? (parseAmount(r[iOut] ?? "") ?? 0) : 0;
          amount = plus - Math.abs(minus);
        }
        if (!date || amount === null || amount === 0) return null;
        const textValue = [...new Set(iText.map((i) => r[i]).filter(Boolean))].join(" ").trim();
        return { bookingDate: date, amountCents: amount, name: r[iName]?.trim() || null, iban: r[iIban]?.replace(/\s/g, "") || null, text: textValue || null };
      })
      .filter((e): e is StatementEntry => e !== null);
  }

  return rows
    .map((r): StatementEntry | null => {
      const iDate = r.findIndex((c) => parseDate(c));
      const iAmount = r.findIndex((c, i) => i > iDate && !parseDate(c) && /\d/.test(c) && parseAmount(c) !== null);
      if (iDate < 0 || iAmount < 0) return null;
      const amount = parseAmount(r[iAmount])!;
      const textValue =
        r.filter((c, i) => i !== iDate && i !== iAmount && !parseDate(c) && parseAmount(c) === null).sort((a, b) => b.length - a.length)[0] ?? "";
      const iban = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/.exec(textValue)?.[0].replace(/\s/g, "") ?? null;
      return amount ? { bookingDate: parseDate(r[iDate])!, amountCents: amount, name: null, iban, text: textValue || null } : null;
    })
    .filter((e): e is StatementEntry => e !== null);
}

/** Decodes an upload: UTF-8 if valid, else Windows-1252 (typical for Austrian bank exports). */
export function decodeStatement(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function parseStatement(content: string): { format: "camt" | "csv"; entries: StatementEntry[] } {
  if (/^\s*(<\?xml|<Document|<\w+:Document)/.test(content) || /<(\w+:)?BkToCstmr/.test(content)) return { format: "camt", entries: parseCamt(content) };
  return { format: "csv", entries: parseCsv(content) };
}

export function entryHash(e: StatementEntry, sameKey: Map<string, number>) {
  const key = [e.bookingDate.toISOString().slice(0, 10), e.amountCents, e.name ?? "", e.iban ?? "", e.text ?? ""].join("|");
  // identical lines in one file (e.g. two equal fees on one day) stay distinct
  const n = (sameKey.get(key) ?? 0) + 1;
  sameKey.set(key, n);
  return createHash("sha256").update(`${key}|${n}`).digest("hex");
}

// ------------------------------------------------------------------------------------------
// Matching

export type OpenInvoice = { id: string; number: string; grossCents: number; recipientMemberId: string | null; feeYear: number | null };
export type OpenFee = { memberId: string; firstName: string; lastName: string; amountCents: number; iban: string | null };
export type Suggestion = { kind: "invoice"; invoiceId: string } | { kind: "fee"; memberId: string } | null;

const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** A collection of a booked direct debit: its money is in the cash book already (and taken back again if it was returned). */
export type Collected = {
  itemId: string;
  iban: string;
  amountCents: number;
  date: Date;
  /** names this one collection (end-to-end id) */
  refs: string[];
  /** names the member's mandate: the same for every collection from this member */
  mandate?: string | null;
};
/** Collections whose credit or return line is known from an earlier statement. */
export type DebitLinesSeen = { credit?: Iterable<string>; back?: Iterable<string> };

const DAY = 86_400_000;

/**
 * Statement lines that are a direct debit of the club: the credit of the collection, or its return (negative).
 * Certain when the line names the collection (end-to-end id); otherwise the account or the mandate, the
 * exact amount and a date close to the collection (returns may come up to eight weeks later). Each collection
 * explains one credit and one return at most – across statements, see `seen` – so a transfer the member makes
 * after a return is not swallowed. Lines that name their collection are placed first; of several collections
 * that fit by account, the one the date points to wins.
 */
export function debitLines(entries: StatementEntry[], collected: Collected[], seen: DebitLinesSeen = {}): (Collected | null)[] {
  const used = { credit: new Set(seen.credit ?? []), back: new Set(seen.back ?? []) };
  const sideOf = (e: StatementEntry) => (e.amountCents > 0 ? used.credit : used.back);
  const out: (Collected | null)[] = entries.map(() => null);
  const take = (i: number, hit: Collected) => {
    sideOf(entries[i]).add(hit.itemId);
    out[i] = hit;
  };
  const refs = collected.map((c) => ({ c, keys: c.refs.map(squash).filter((r) => r.length >= 8) }));

  entries.forEach((e, i) => {
    const hay = squash(`${e.text ?? ""} ${e.refs ?? ""}`);
    const amount = Math.abs(e.amountCents);
    // the longest reference found is the one meant: "…-1" is also the beginning of "…-10"
    let best: { c: Collected; length: number } | null = null;
    for (const { c, keys } of refs) {
      if (c.amountCents !== amount) continue;
      for (const key of keys) if (hay.includes(key) && (!best || key.length > best.length)) best = { c, length: key.length };
    }
    if (best && !sideOf(e).has(best.c.itemId)) take(i, best.c);
  });

  entries.forEach((e, i) => {
    if (out[i]) return;
    const ibans = [e.iban, e.otherIban].filter((x): x is string => !!x).map(squash);
    const hay = squash(`${e.text ?? ""} ${e.refs ?? ""}`);
    const sameAccount = (c: Collected) => ibans.includes(squash(c.iban)) || (!!c.mandate && squash(c.mandate).length >= 8 && hay.includes(squash(c.mandate)));
    const amount = Math.abs(e.amountCents);
    const credit = e.amountCents > 0;
    const days = (c: Collected) => (e.bookingDate.getTime() - c.date.getTime()) / DAY;
    const fits = collected.filter(
      (c) => c.amountCents === amount && !sideOf(e).has(c.itemId) && sameAccount(c) && days(c) >= -3 && days(c) <= (credit ? 5 : 60),
    );
    if (!fits.length) return;
    // a credit belongs to the collection nearest in time, a return to the last collection before it
    const rank = (c: Collected) => (credit ? Math.abs(days(c)) : days(c) >= 0 ? days(c) : 1000 - days(c));
    take(
      i,
      fits.reduce((a, b) => (rank(b) < rank(a) ? b : a)),
    );
  });
  return out;
}

/**
 * Suggests what an incoming payment pays: an open invoice whose number is in the payment text with the
 * exact amount, else an open membership fee by IBAN or by name with the exact amount. Each invoice/fee is suggested once.
 */
export function suggestMatches(entries: StatementEntry[], invoices: OpenInvoice[], fees: OpenFee[]): Suggestion[] {
  const usedInvoices = new Set<string>();
  const usedMembers = new Set<string>();
  return entries.map((e) => {
    if (e.amountCents <= 0) return null;
    const haystack = squash(`${e.text ?? ""} ${e.name ?? ""}`);
    const byNumber = invoices.find((i) => !usedInvoices.has(i.id) && i.grossCents === e.amountCents && haystack.includes(squash(i.number)));
    if (byNumber) {
      usedInvoices.add(byNumber.id);
      if (byNumber.recipientMemberId) usedMembers.add(byNumber.recipientMemberId);
      return { kind: "invoice", invoiceId: byNumber.id };
    }
    const iban = e.iban ? squash(e.iban) : null;
    const tokens = new Set(words(`${e.name ?? ""} ${e.text ?? ""}`));
    const fee =
      (iban && fees.find((f) => !usedMembers.has(f.memberId) && f.amountCents === e.amountCents && f.iban && squash(f.iban) === iban)) ||
      fees.find(
        (f) =>
          !usedMembers.has(f.memberId) &&
          f.amountCents === e.amountCents &&
          words(f.lastName).every((w) => tokens.has(w)) &&
          words(f.firstName).some((w) => tokens.has(w)),
      );
    if (!fee) return null;
    usedMembers.add(fee.memberId);
    // a fee with an open fee invoice is settled through that invoice
    const feeInvoice = invoices.find(
      (i) => !usedInvoices.has(i.id) && i.recipientMemberId === fee.memberId && i.feeYear !== null && i.grossCents === e.amountCents,
    );
    if (feeInvoice) {
      usedInvoices.add(feeInvoice.id);
      return { kind: "invoice", invoiceId: feeInvoice.id };
    }
    return { kind: "fee", memberId: fee.memberId };
  });
}

/**
 * The fee year a payment settles. Normally the current one. An earlier year only when it is certain that the
 * member still owes it: an open fee invoice for that year, or the member has paid before and the years since
 * are not booked (a December transfer imported in January settles last year's fee, not the new one).
 * A member who never paid has no known arrears, so the payment counts for the current year.
 * Null if everything up to the current fee year is already booked.
 */
export function pickFeeYear(o: {
  paymentYear: number;
  current: number;
  feePaidYear: number | null;
  openInvoiceYear: number | null;
  booked: ReadonlySet<number>;
}) {
  if (o.openInvoiceYear !== null) return o.openInvoiceYear;
  const from = Math.min(o.paymentYear, o.current);
  const start = o.feePaidYear === null ? o.current : Math.max(from, o.feePaidYear + 1);
  for (let year = start; year <= o.current; year++) if (!o.booked.has(year)) return year;
  return null;
}
