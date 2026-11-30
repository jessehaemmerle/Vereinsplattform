import "server-only";
import type { Club } from "@prisma/client";
import { db } from "@/lib/db";
import { formatDate, toNumber, viennaDateString, viennaDay } from "@/lib/format";
import { bookFeePayment, InvoiceError, markPaid, revertFeePayment } from "@/lib/invoices";
import { buildPain008, sequenceFor } from "@/lib/sepa";
import { mailBrand } from "@/lib/branding";
import { sendBulk } from "@/lib/mail";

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
  const candidates = (await debitCandidates(club.id, year)).filter((c) => wanted.has(c.member.id));
  if (!candidates.length) throw new InvoiceError("Keine der ausgewählten Personen kann eingezogen werden.");
  const previous = await db.directDebitItem.findMany({
    where: { mandateRef: { in: candidates.map((c) => c.member.sepaMandateRef!) }, run: { clubId: club.id } },
    select: { mandateRef: true, returnedAt: true },
  });
  const stamp = `${viennaDateString().replace(/-/g, "")}${Date.now().toString(36).toUpperCase().slice(-5)}`;
  const run = await db.directDebitRun.create({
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

/** After the bank has collected: fees and fee invoices count as paid on the collection date. */
export async function bookDebitRun(club: Club, runId: string) {
  const run = await db.directDebitRun.findFirst({ where: { id: runId, clubId: club.id, status: "CREATED" }, include: { items: true } });
  if (!run) throw new InvoiceError("Diese Lastschrift ist schon verbucht.");
  const issuer = { kind: "club" as const, club };
  for (const item of run.items) {
    if (item.returnedAt || !item.memberId) continue;
    const invoice = item.invoiceId ? await db.invoice.findFirst({ where: { id: item.invoiceId, issuerClubId: club.id, status: "ISSUED" } }) : null;
    if (invoice) await markPaid(issuer, invoice.id, run.collectionDate);
    else await db.$transaction((tx) => bookFeePayment(tx, club.id, item.memberId!, run.feeYear, item.amountCents, run.collectionDate, null));
  }
  await db.directDebitRun.update({ where: { id: run.id }, data: { status: "BOOKED", bookedAt: new Date() } });
  return run;
}

/** Rücklastschrift: the bank returned one collection – the fee is open again (and the next collection a first one). */
export async function returnDebitItem(club: Club, itemId: string) {
  const item = await db.directDebitItem.findFirst({ where: { id: itemId, returnedAt: null, run: { clubId: club.id } }, include: { run: true } });
  if (!item) return null;
  if (item.run.status === "CREATED") {
    // not collected yet: simply take it out of the file
    await db.$transaction([
      db.directDebitItem.delete({ where: { id: item.id } }),
      db.directDebitRun.update({ where: { id: item.runId }, data: { count: { decrement: 1 }, totalCents: { decrement: item.amountCents } } }),
    ]);
    return item;
  }
  if (item.memberId) await revertFeePayment({ kind: "club", club }, item.memberId, item.run.feeYear);
  await db.directDebitItem.update({ where: { id: item.id }, data: { returnedAt: new Date() } });
  return item;
}
