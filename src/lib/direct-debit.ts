import "server-only";
import type { Club, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { formatDate, toNumber, viennaDateString, viennaDay } from "@/lib/format";
import { bookFeePayment, InvoiceError, markPaid, syncFeePaidYear } from "@/lib/invoices";
import { buildPain008, sequenceFor } from "@/lib/sepa";
import { mailBrand } from "@/lib/branding";
import { sendBulk } from "@/lib/mail";
import { assertBooksOpen } from "@/lib/audit";

/** Members whose fee for the year can be collected now: mandate, open fee, not already in a file. */
export async function debitCandidates(clubId: string, year: number) {
  const members = await db.member.findMany({
    where: { clubId, status: { not: "AUSGETRETEN" }, fee: { gt: 0 }, sepaMandateRef: { not: null }, sepaIban: { not: null } },
    include: {
      invoices: {
        where: { feeYear: year, kind: "INVOICE", status: { in: ["ISSUED", "PAID"] } },
        select: { id: true, status: true, grossCents: true, number: true },
      },
      transactions: { where: { feeYear: year }, select: { id: true } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  const inFiles = await db.directDebitItem.findMany({
    where: { memberId: { in: members.map((m) => m.id) }, returnedAt: null, run: { clubId, feeYear: year } },
    select: { memberId: true },
  });
  const taken = new Set(inFiles.map((i) => i.memberId));
  return members
    .filter((m) => m.feePaidYear !== year && !m.transactions.length && !m.invoices.some((i) => i.status === "PAID") && !taken.has(m.id))
    .map((m) => {
      const invoice = m.invoices.find((i) => i.status === "ISSUED") ?? null;
      return { member: m, invoice, amountCents: invoice ? invoice.grossCents : Math.round(toNumber(m.fee) * 100) };
    })
    .filter((c) => c.amountCents > 0);
}

export function missingCreditorData(club: Club) {
  const missing: string[] = [];
  if (!club.creditorId) missing.push("Gläubiger-ID");
  if (!club.iban) missing.push("IBAN des Vereins");
  return missing;
}

/** Earliest collection date we allow: banks need the file a few business days ahead; we ask for at least 2 days. */
export function earliestCollectionDate(now = new Date()) {
  const d = viennaDay(now);
  d.setUTCDate(d.getUTCDate() + 2);
  return d;
}

export async function createDebitRun(club: Club, year: number, memberIds: string[], collectionDate: Date, notify: boolean) {
  const missing = missingCreditorData(club);
  if (missing.length) throw new InvoiceError(`Für Lastschriften fehlen noch: ${missing.join(", ")} (Rechnungen → Einstellungen).`);
  if (collectionDate < earliestCollectionDate()) throw new InvoiceError(`Das Einzugsdatum muss frühestens am ${formatDate(earliestCollectionDate())} liegen.`);
  const wanted = new Set(memberIds);
  // One file at a time per club and year: a second treasurer (or tab) waits here and then sees who is already in a file.
  const { run, candidates } = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`debit:${club.id}:${year}`}))`;
      return createRunLocked(tx, club, year, wanted, collectionDate);
    },
    { timeout: 60_000, maxWait: 15_000 },
  );
  let notified = 0;
  if (notify) {
    const brand = mailBrand(club);
    const amount = (cents: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(cents / 100);
    const result = await sendBulk(
      candidates.map((c) => ({
        to: c.member.email,
        subject: `Ankündigung: Mitgliedsbeitrag ${year} per Lastschrift`,
        text: `Liebe/r ${c.member.firstName},\n\nwir ziehen den Mitgliedsbeitrag ${year} über ${amount(c.amountCents)} am ${formatDate(collectionDate)} von deinem Konto ${c.member.sepaIban!.slice(0, 4)} … ${c.member.sepaIban!.slice(-4)} ein.\n\nMandatsreferenz: ${c.member.sepaMandateRef}\nGläubiger-ID: ${club.creditorId}\n\nBitte sorge für ausreichende Deckung. Danke!\n${club.name}`,
        replyTo: club.email ?? undefined,
        brand,
      })),
    );
    notified = result.sent;
  }
  return { run, notified };
}

async function createRunLocked(tx: Prisma.TransactionClient, club: Club, year: number, wanted: Set<string>, collectionDate: Date) {
  // read with the plain client: it sees what a run committed just before us created
  const candidates = (await debitCandidates(club.id, year)).filter((c) => wanted.has(c.member.id));
  if (!candidates.length) throw new InvoiceError("Keine der ausgewählten Personen kann eingezogen werden.");
  const previous = await db.directDebitItem.findMany({
    where: { mandateRef: { in: candidates.map((c) => c.member.sepaMandateRef!) }, run: { clubId: club.id } },
    select: { mandateRef: true, returnedAt: true },
  });
  const stamp = `${viennaDateString().replace(/-/g, "")}${Date.now().toString(36).toUpperCase().slice(-5)}`;
  const run = await tx.directDebitRun.create({
    data: {
      clubId: club.id,
      msgId: `VP-${stamp}`,
      feeYear: year,
      collectionDate,
      totalCents: candidates.reduce((a, c) => a + c.amountCents, 0),
      count: candidates.length,
      items: {
        create: candidates.map((c, i) => ({
          memberId: c.member.id,
          invoiceId: c.invoice?.id ?? null,
          name: c.member.sepaHolder || `${c.member.firstName} ${c.member.lastName}`,
          iban: c.member.sepaIban!,
          bic: c.member.sepaBic,
          mandateRef: c.member.sepaMandateRef!,
          mandateDate: c.member.sepaMandateDate ?? viennaDay(),
          sequence: sequenceFor(previous.filter((p) => p.mandateRef === c.member.sepaMandateRef)),
          amountCents: c.amountCents,
          endToEndId: `${stamp}-${i + 1}`,
        })),
      },
    },
  });
  return { run, candidates };
}

export async function debitRunXml(club: Club, runId: string) {
  const run = await db.directDebitRun.findFirst({ where: { id: runId, clubId: club.id }, include: { items: { orderBy: { endToEndId: "asc" } } } });
  if (!run) return null;
  return {
    run,
    xml: buildPain008({
      msgId: run.msgId,
      createdAt: run.createdAt,
      collectionDate: run.collectionDate,
      creditor: { name: club.name, iban: club.iban!, bic: club.bic, creditorId: club.creditorId! },
      transactions: run.items.map((i) => ({
        endToEndId: i.endToEndId,
        amountCents: i.amountCents,
        mandateRef: i.mandateRef,
        mandateDate: i.mandateDate,
        sequence: i.sequence,
        name: i.name,
        iban: i.iban,
        bic: i.bic,
        text: `Mitgliedsbeitrag ${run.feeYear} ${i.name}`,
      })),
    }),
  };
}

/**
 * After the bank has collected: fees and fee invoices count as paid on the collection date.
 * All or nothing, so a failure halfway never leaves a run that is partly booked. Money collected for a fee that
 * was paid another way in the meantime (or for a member deleted since) is still booked as income – the bank has
 * it – and reported as `extra` so the treasurer can refund it.
 */
export async function bookDebitRun(club: Club, runId: string) {
  const issuer = { kind: "club" as const, club };
  return db.$transaction(
    async (tx) => {
      const run = await tx.directDebitRun.findFirst({ where: { id: runId, clubId: club.id, status: "CREATED" }, include: { items: true } });
      if (!run) throw new InvoiceError("Diese Lastschrift ist schon verbucht.");
      await assertBooksOpen(club.id, run.collectionDate);
      // claim it: two clicks at the same moment book once
      const { count } = await tx.directDebitRun.updateMany({ where: { id: run.id, status: "CREATED" }, data: { status: "BOOKED", bookedAt: new Date() } });
      if (!count) throw new InvoiceError("Diese Lastschrift ist schon verbucht.");
      const extra: string[] = [];
      for (const item of run.items) {
        if (item.returnedAt) continue;
        // a fee booking that is already there was not paid by this collection
        const feeKey = item.memberId ? { memberId_feeYear: { memberId: item.memberId, feeYear: run.feeYear } } : null;
        const before = feeKey ? await tx.transaction.findUnique({ where: feeKey, select: { id: true } }) : null;
        const invoice = item.invoiceId ? await tx.invoice.findFirst({ where: { id: item.invoiceId, issuerClubId: club.id, status: "ISSUED" } }) : null;
        let booking: { id: string } | null = null;
        if (invoice) {
          await markPaid(issuer, invoice.id, run.collectionDate, tx);
          booking = await tx.transaction.findFirst({ where: { clubId: club.id, invoiceId: invoice.id }, select: { id: true } });
        } else if (feeKey && !before && (await bookFeePayment(tx, club.id, item.memberId!, run.feeYear, item.amountCents, run.collectionDate, null))) {
          booking = await tx.transaction.findUnique({ where: feeKey, select: { id: true } });
        }
        // remembered on the item: if the bank returns this collection, exactly this booking is taken back
        if (booking && booking.id !== before?.id) {
          await tx.directDebitItem.update({ where: { id: item.id }, data: { transactionId: booking.id } });
          continue;
        }
        const member = item.memberId ? await tx.member.findFirst({ where: { id: item.memberId, clubId: club.id }, select: { id: true } }) : null;
        const plain = await tx.transaction.create({
          data: {
            clubId: club.id,
            memberId: member?.id ?? null,
            type: "EINNAHME",
            category: "Mitgliedsbeitrag",
            amount: item.amountCents / 100,
            date: run.collectionDate,
            description: `Lastschrift ${run.msgId} – ${item.name} (Beitrag ${run.feeYear} war schon verbucht oder Mitglied gelöscht, bitte prüfen)`,
          },
        });
        await tx.directDebitItem.update({ where: { id: item.id }, data: { transactionId: plain.id, extra: true } });
        extra.push(item.name);
      }
      return { run, extra };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

/**
 * Rücklastschrift: the bank returned one collection. The money came in and went out again, and the cash book
 * shows exactly that: the income stays, a reversal booking of today takes it back. Nothing is deleted, so the
 * history stays readable and a year the auditors already closed is not touched. The fee is open again (and the
 * next collection a first one).
 */
export async function returnDebitItem(club: Club, itemId: string) {
  const item = await db.directDebitItem.findFirst({ where: { id: itemId, returnedAt: null, run: { clubId: club.id } }, include: { run: true } });
  if (!item) return null;
  // "extra": this collection could not settle the fee when it was booked (it was paid another way), so the fee stays paid
  const result = { item, reversed: false, extra: item.extra };
  if (item.run.status === "CREATED") {
    // not collected yet: simply take it out of the file
    await db.$transaction([
      db.directDebitItem.delete({ where: { id: item.id } }),
      db.directDebitRun.update({ where: { id: item.runId }, data: { count: { decrement: 1 }, totalCents: { decrement: item.amountCents } } }),
    ]);
    return result;
  }
  const today = viennaDay();
  await assertBooksOpen(club.id, today);
  const claimed = await db.$transaction(async (tx) => {
    // claim it: two clicks book one reversal
    const { count } = await tx.directDebitItem.updateMany({ where: { id: item.id, returnedAt: null }, data: { returnedAt: new Date() } });
    if (!count) return false;
    // The booking this collection created. It is remembered on the item; if someone deleted it since, there is
    // nothing to take back – never some other payment of the same fee. Runs booked by older versions did not
    // remember it: there the payment of the fee invoice or of the fee year is the one.
    const income = item.transactionId
      ? await tx.transaction.findFirst({ where: { id: item.transactionId, clubId: club.id } })
      : (item.invoiceId && (await tx.transaction.findFirst({ where: { clubId: club.id, invoiceId: item.invoiceId } }))) ||
        (item.memberId && (await tx.transaction.findFirst({ where: { clubId: club.id, memberId: item.memberId, feeYear: item.run.feeYear } }))) ||
        null;
    if (income) {
      result.reversed = true;
      await tx.transaction.create({
        data: {
          clubId: club.id,
          memberId: income.memberId,
          type: "AUSGABE",
          category: "Rücklastschrift",
          amount: item.amountCents / 100,
          date: today,
          description: `Rücklastschrift ${item.run.msgId} – ${item.name} (Beitrag ${item.run.feeYear})`,
        },
      });
    }
    if (item.extra) return true;
    if (income) {
      // the income no longer settles the fee: a fee invoice it paid is open again and can be paid anew
      if (income.invoiceId) await tx.invoice.updateMany({ where: { id: income.invoiceId, status: "PAID" }, data: { status: "ISSUED", paidAt: null } });
      await tx.transaction.update({ where: { id: income.id }, data: { feeYear: null, invoiceId: null } });
    }
    if (item.memberId && (await tx.member.findFirst({ where: { id: item.memberId, clubId: club.id }, select: { id: true } })))
      await syncFeePaidYear(tx, item.memberId);
    return true;
  });
  // lost against a second click: that one reports the outcome
  return claimed ? result : null;
}
