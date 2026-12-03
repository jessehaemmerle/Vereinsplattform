import "server-only";
import type { Club } from "@prisma/client";
import { db } from "@/lib/db";
import { toNumber } from "@/lib/format";
import { currentFeeYear, openFeeWhere } from "@/lib/fee-year";
import { bookFeePayment, InvoiceError, markPaid } from "@/lib/invoices";
import { assertBooksOpen } from "@/lib/audit";
import {
  debitLines,
  decodeStatement,
  entryHash,
  parseStatement,
  pickFeeYear,
  suggestMatches,
  type Collected,
  type DebitLinesSeen,
  type OpenFee,
  type OpenInvoice,
} from "@/lib/bank-statement";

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
          where: openFeeWhere(club.id, year),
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

/** Collections of booked direct debits around the dates of these statement lines. */
async function collectedDebits(clubId: string, entries: { bookingDate: Date }[]): Promise<{ collected: Collected[]; seen: DebitLinesSeen }> {
  if (!entries.length) return { collected: [], seen: {} };
  const times = entries.map((e) => e.bookingDate.getTime());
  const items = await db.directDebitItem.findMany({
    where: {
      run: {
        clubId,
        status: "BOOKED",
        collectionDate: { gte: new Date(Math.min(...times) - 70 * 86_400_000), lte: new Date(Math.max(...times) + 5 * 86_400_000) },
      },
    },
    include: { run: { select: { collectionDate: true } } },
  });
  // lines of these collections that an earlier statement brought: each collection explains one credit and one return
  const known = await db.bankEntry.findMany({
    where: { clubId, debitItemId: { in: items.map((i) => i.id) } },
    select: { debitItemId: true, amountCents: true },
  });
  return {
    collected: items.map((i) => ({
      itemId: i.id,
      iban: i.iban,
      amountCents: i.amountCents,
      date: i.run.collectionDate,
      refs: [i.endToEndId],
      mandate: i.mandateRef,
    })),
    seen: {
      credit: known.filter((k) => k.amountCents > 0).map((k) => k.debitItemId!),
      back: known.filter((k) => k.amountCents < 0).map((k) => k.debitItemId!),
    },
  };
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
  // Lines of a direct debit that is already booked (collection or its return) must not be offered as a payment
  // again: after a return the fee is open, and the collection line would look like the member paying it.
  const { collected, seen: seenDebits } = await collectedDebits(club.id, fresh);
  const debits = debitLines(fresh, collected, seenDebits);
  const others = suggestMatches(
    fresh.filter((_, i) => !debits[i]),
    targets.invoices,
    targets.fees,
  );
  const suggestions = fresh.map((_, i) => (debits[i] ? ({ kind: "debit", itemId: debits[i].itemId } as const) : others.shift()!));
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
          debitItemId: suggestions[i]?.kind === "debit" ? suggestions[i].itemId : null,
        })),
      },
    },
  });
}

export type Choice = { entryId: string; action: string; category: string };

async function feeYearFor(clubId: string, member: { id: string; feePaidYear: number | null }, bookingDate: Date, current: number) {
  const from = Math.min(bookingDate.getUTCFullYear(), current);
  const [invoice, bookings] = await Promise.all([
    db.invoice.findFirst({
      where: { issuerClubId: clubId, recipientMemberId: member.id, kind: "INVOICE", status: "ISSUED", feeYear: { gte: from, lte: current } },
      orderBy: { feeYear: "asc" },
      select: { feeYear: true },
    }),
    db.transaction.findMany({ where: { clubId, memberId: member.id, feeYear: { gte: from, lte: current } }, select: { feeYear: true } }),
  ]);
  return pickFeeYear({
    paymentYear: bookingDate.getUTCFullYear(),
    current,
    feePaidYear: member.feePaidYear,
    openInvoiceYear: invoice?.feeYear ?? null,
    booked: new Set(bookings.flatMap((t) => (t.feeYear === null ? [] : [t.feeYear]))),
  });
}

/** Applies the reviewed choices: pay invoices/fees, book other lines, ignore, or leave open. */
export async function applyChoices(club: Club, importId: string, choices: Choice[]) {
  const entries = await db.bankEntry.findMany({ where: { importId, clubId: club.id, state: "OPEN", id: { in: choices.map((c) => c.entryId) } } });
  const issuer = { kind: "club" as const, club };
  const current = currentFeeYear(club);
  const result = { invoices: 0, fees: 0, bookings: 0, ignored: 0, failed: 0, reasons: [] as string[], notes: [] as string[] };
  for (const entry of entries) {
    const choice = choices.find((c) => c.entryId === entry.id)!;
    const [kind, target] = choice.action.split(":");
    const handled = (kind === "invoice" && entry.amountCents > 0) || (kind === "fee" && entry.amountCents > 0) || kind === "booking" || kind === "ignore";
    if (!handled) continue;
    // claim the line first: a second tab or a repeated submit must not book it again
    const claimed = await db.bankEntry.updateMany({ where: { id: entry.id, state: "OPEN" }, data: { state: kind === "ignore" ? "IGNORED" : "APPLIED" } });
    if (!claimed.count) continue;
    try {
      if (kind === "invoice") {
        const invoice = await db.invoice.findFirst({ where: { id: target, issuerClubId: club.id, kind: "INVOICE", status: "ISSUED" } });
        if (!invoice) throw new InvoiceError("Die Rechnung ist nicht mehr offen.");
        // marking it paid books the invoice amount – with a different amount received, books and bank would differ
        if (invoice.grossCents !== entry.amountCents)
          throw new InvoiceError(`Der Betrag passt nicht zur Rechnung ${invoice.number} – solche Zeilen bitte als Buchung übernehmen.`);
        await markPaid(issuer, invoice.id, entry.bookingDate);
        await db.bankEntry.update({ where: { id: entry.id }, data: { matchKind: "invoice", invoiceId: invoice.id, appliedAt: new Date() } });
        result.invoices++;
      } else if (kind === "fee") {
        const member = await db.member.findFirst({ where: { id: target, clubId: club.id } });
        if (!member) throw new InvoiceError("Mitglied nicht gefunden.");
        const year = await feeYearFor(club.id, member, entry.bookingDate, current);
        if (!year)
          throw new InvoiceError(`Der Beitrag von ${member.firstName} ${member.lastName} ist schon verbucht – solche Zeilen bitte als Buchung übernehmen.`);
        const feeInvoice = await db.invoice.findFirst({
          where: { issuerClubId: club.id, recipientMemberId: member.id, feeYear: year, kind: "INVOICE", status: "ISSUED" },
        });
        // as for invoices: marking it paid books the invoice amount, which must be what the bank received
        if (feeInvoice && feeInvoice.grossCents !== entry.amountCents)
          throw new InvoiceError(`Der Betrag passt nicht zur Beitragsrechnung ${feeInvoice.number} – solche Zeilen bitte als Buchung übernehmen.`);
        if (feeInvoice) await markPaid(issuer, feeInvoice.id, entry.bookingDate);
        else await db.$transaction((tx) => bookFeePayment(tx, club.id, member.id, year, entry.amountCents, entry.bookingDate, null));
        // remember what this line paid, so that taking the payment back frees the line again
        const booking = await db.transaction.findUnique({ where: { memberId_feeYear: { memberId: member.id, feeYear: year } }, select: { id: true } });
        await db.bankEntry.update({
          where: { id: entry.id },
          data: { matchKind: "fee", memberId: member.id, invoiceId: feeInvoice?.id ?? null, transactionId: booking?.id ?? null, appliedAt: new Date() },
        });
        result.fees++;
        if (year !== current) result.notes.push(`Beitrag ${year} für ${member.firstName} ${member.lastName}`);
      } else if (kind === "booking") {
        await assertBooksOpen(club.id, entry.bookingDate);
        const description = [entry.name, entry.text].filter(Boolean).join(": ").slice(0, 300) || null;
        await db.$transaction(async (tx) => {
          const booking = await tx.transaction.create({
            data: {
              clubId: club.id,
              type: entry.amountCents > 0 ? "EINNAHME" : "AUSGABE",
              category: choice.category.trim().slice(0, 60) || (entry.amountCents > 0 ? "Sonstige Einnahmen" : "Sonstige Ausgaben"),
              amount: Math.abs(entry.amountCents) / 100,
              date: entry.bookingDate,
              description,
            },
          });
          await tx.bankEntry.update({ where: { id: entry.id }, data: { matchKind: "booking", transactionId: booking.id, appliedAt: new Date() } });
        });
        result.bookings++;
      } else {
        result.ignored++;
      }
    } catch (e) {
      // nothing was booked for this line: it is open again
      await db.bankEntry.update({ where: { id: entry.id }, data: { state: "OPEN" } });
      if (!(e instanceof InvoiceError)) throw e;
      result.failed++;
      if (!result.reasons.includes(e.message)) result.reasons.push(e.message);
    }
  }
  return result;
}
