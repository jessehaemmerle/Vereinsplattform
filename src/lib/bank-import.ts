import "server-only";
import type { Club } from "@prisma/client";
import { db } from "@/lib/db";
import { toNumber } from "@/lib/format";
import { currentFeeYear } from "@/lib/fee-year";
import { bookFeePayment, InvoiceError, markPaid } from "@/lib/invoices";
import { decodeStatement, entryHash, parseStatement, suggestMatches, type OpenFee, type OpenInvoice } from "@/lib/bank-statement";

export const MAX_STATEMENT_BYTES = 2 * 1024 * 1024;

/** Open invoices and fees of the club a payment could settle. */
export async function openTargets(club: Club) {
  const year = currentFeeYear(club);
  const [invoices, members] = await Promise.all([
    db.invoice.findMany({
      where: { issuerClubId: club.id, kind: "INVOICE", status: "ISSUED", number: { not: null } },
      select: { id: true, number: true, grossCents: true, recipientMemberId: true, recipientName: true, feeYear: true },
      orderBy: { number: "asc" },
    }),
    club.modules.includes("MITGLIEDER")
      ? db.member.findMany({
          where: { clubId: club.id, status: { not: "AUSGETRETEN" }, fee: { gt: 0 }, OR: [{ feePaidYear: null }, { feePaidYear: { not: year } }] },
          select: { id: true, firstName: true, lastName: true, fee: true, sepaIban: true },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        })
      : [],
  ]);
  const fees: (OpenFee & { label: string })[] = members.map((m) => ({
    memberId: m.id,
    firstName: m.firstName,
    lastName: m.lastName,
    amountCents: Math.round(toNumber(m.fee) * 100),
    iban: m.sepaIban,
    label: `${m.lastName} ${m.firstName}`,
  }));
  return { year, invoices: invoices as (OpenInvoice & { recipientName: string })[], fees };
}

/** Reads the file, skips lines imported before, stores the rest with a suggestion. */
export async function importStatement(club: Club, fileName: string, bytes: Uint8Array) {
  const { format, entries } = parseStatement(decodeStatement(bytes));
  if (!entries.length) throw new InvoiceError("In der Datei wurden keine Buchungen erkannt. Unterstützt: camt.053 (XML) und CSV-Export des Online-Bankings.");
  const seen = new Map<string, number>();
  const hashed = entries.map((e) => ({ ...e, hash: entryHash(e, seen) }));
  const existing = new Set(
    (await db.bankEntry.findMany({ where: { clubId: club.id, hash: { in: hashed.map((e) => e.hash) } }, select: { hash: true } })).map((e) => e.hash),
  );
  const fresh = hashed.filter((e) => !existing.has(e.hash));
  const targets = await openTargets(club);
  const suggestions = suggestMatches(fresh, targets.invoices, targets.fees);
  return db.bankImport.create({
    data: {
      clubId: club.id,
      fileName: fileName.slice(0, 200),
      format,
      skipped: hashed.length - fresh.length,
      entries: {
        create: fresh.map((e, i) => ({
          clubId: club.id,
          hash: e.hash,
          bookingDate: e.bookingDate,
          amountCents: e.amountCents,
          name: e.name?.slice(0, 200) ?? null,
          iban: e.iban?.slice(0, 40) ?? null,
          text: e.text?.slice(0, 500) ?? null,
          matchKind: suggestions[i]?.kind ?? null,
          invoiceId: suggestions[i]?.kind === "invoice" ? suggestions[i].invoiceId : null,
          memberId: suggestions[i]?.kind === "fee" ? suggestions[i].memberId : null,
        })),
      },
    },
  });
}

export type Choice = { entryId: string; action: string; category: string };

/** Applies the reviewed choices: pay invoices/fees, book other lines, ignore, or leave open. */
export async function applyChoices(club: Club, importId: string, choices: Choice[]) {
  const entries = await db.bankEntry.findMany({ where: { importId, clubId: club.id, state: "OPEN", id: { in: choices.map((c) => c.entryId) } } });
  const issuer = { kind: "club" as const, club };
  const year = currentFeeYear(club);
  const result = { invoices: 0, fees: 0, bookings: 0, ignored: 0, failed: 0 };
  for (const entry of entries) {
    const choice = choices.find((c) => c.entryId === entry.id)!;
    const [kind, target] = choice.action.split(":");
    try {
      if (kind === "invoice" && entry.amountCents > 0) {
        await markPaid(issuer, target, entry.bookingDate);
        await db.bankEntry.update({ where: { id: entry.id }, data: { state: "APPLIED", matchKind: "invoice", invoiceId: target, appliedAt: new Date() } });
        result.invoices++;
      } else if (kind === "fee" && entry.amountCents > 0) {
        const member = await db.member.findFirst({ where: { id: target, clubId: club.id } });
        if (!member) throw new InvoiceError("Mitglied nicht gefunden");
        const feeInvoice = await db.invoice.findFirst({
          where: { issuerClubId: club.id, recipientMemberId: member.id, feeYear: year, kind: "INVOICE", status: "ISSUED" },
        });
        if (feeInvoice) await markPaid(issuer, feeInvoice.id, entry.bookingDate);
        else await db.$transaction((tx) => bookFeePayment(tx, club.id, member.id, year, entry.amountCents, entry.bookingDate, null));
        await db.bankEntry.update({ where: { id: entry.id }, data: { state: "APPLIED", matchKind: "fee", memberId: member.id, appliedAt: new Date() } });
        result.fees++;
      } else if (kind === "booking") {
        const description = [entry.name, entry.text].filter(Boolean).join(": ").slice(0, 300) || null;
        const tx = await db.transaction.create({
          data: {
            clubId: club.id,
            type: entry.amountCents > 0 ? "EINNAHME" : "AUSGABE",
            category: choice.category.trim().slice(0, 60) || (entry.amountCents > 0 ? "Sonstige Einnahmen" : "Sonstige Ausgaben"),
            amount: Math.abs(entry.amountCents) / 100,
            date: entry.bookingDate,
            description,
          },
        });
        await db.bankEntry.update({ where: { id: entry.id }, data: { state: "APPLIED", matchKind: "booking", transactionId: tx.id, appliedAt: new Date() } });
        result.bookings++;
      } else if (kind === "ignore") {
        await db.bankEntry.update({ where: { id: entry.id }, data: { state: "IGNORED" } });
        result.ignored++;
      }
    } catch (e) {
      if (!(e instanceof InvoiceError)) throw e;
      result.failed++;
    }
  }
  return result;
}
