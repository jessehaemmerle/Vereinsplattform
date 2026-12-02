"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { formatDate } from "@/lib/format";
import { InvoiceError } from "@/lib/invoices";
import { bookDebitRun, createDebitRun, returnDebitItem } from "@/lib/direct-debit";

async function debitWriter() {
  const user = await writer("finance:write", "FINANZEN");
  if (!user.club.modules.includes("MITGLIEDER")) throw new InvoiceError("Lastschriften brauchen das Modul Mitglieder.");
  return user;
}

export async function runDirectDebit(formData: FormData) {
  let target = "/finanzen/lastschrift";
  await guarded(async () => {
    const user = await debitWriter();
    const year = z.coerce.number().int().min(2000).max(2100).parse(formData.get("year"));
    const date = z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .safeParse(formData.get("collectionDate"));
    const ids = formData.getAll("ids").map(String);
    try {
      if (!date.success) throw new InvoiceError("Bitte ein Einzugsdatum wählen.");
      const { run, notified } = await createDebitRun(user.club, year, ids, new Date(`${date.data}T00:00:00Z`), formData.get("notify") === "on");
      await logActivity({ clubId: user.clubId, userId: user.id, action: "direct_debit_created", detail: `${run.count} × Beitrag ${year}` });
      await flash(
        `Lastschrift mit ${run.count} Einzügen für den ${formatDate(run.collectionDate)} erstellt${notified ? `, ${notified} Mitglieder vorab informiert` : ""}. Lade jetzt die Datei herunter und übergib sie deiner Bank.`,
      );
      target = `/finanzen/lastschrift/${run.id}`;
    } catch (e) {
      if (!(e instanceof InvoiceError)) throw e;
      await flash(e.message, "error");
      target = `/finanzen/lastschrift?jahr=${year}`;
    }
  });
  revalidatePath("/finanzen");
  redirect(target);
}

export async function bookDirectDebit(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await debitWriter();
    try {
      const { run, extra } = await bookDebitRun(user.club, id);
      await logActivity({ clubId: user.clubId, userId: user.id, action: "direct_debit_booked", detail: run.msgId });
      if (extra.length)
        await flash(
          `Verbucht. Achtung: Bei ${extra.join(", ")} war der Beitrag schon anders bezahlt (oder das Mitglied gelöscht). Der Einzug steht als eigene Einnahme im Kassabuch – bitte prüfen und zurückzahlen.`,
          "error",
        );
      else await flash("Verbucht: Die Beiträge gelten als bezahlt und stehen im Kassabuch.");
    } catch (e) {
      if (!(e instanceof InvoiceError)) throw e;
      await flash(e.message, "error");
    }
  });
  revalidatePath("/finanzen");
  revalidatePath("/mitglieder");
  redirect(`/finanzen/lastschrift/${id}`);
}

export async function returnDirectDebitItem(formData: FormData) {
  const id = String(formData.get("id"));
  let runId = "";
  await guarded(async () => {
    const user = await debitWriter();
    const result = await returnDebitItem(user.club, id);
    if (!result) return;
    const { item, reversed, extra } = result;
    runId = item.runId;
    const booked = item.run.status === "BOOKED";
    await logActivity({ clubId: user.clubId, userId: user.id, action: booked ? "direct_debit_returned" : "direct_debit_item_removed", detail: item.name });
    if (!booked) await flash(`${item.name} aus der Lastschrift entfernt.`);
    else if (!reversed)
      await flash(`Rücklastschrift für ${item.name} erfasst. Im Kassabuch gab es zu diesem Einzug keine Buchung mehr, deshalb wurde nichts gegengebucht.`);
    else if (extra)
      await flash(
        `Rücklastschrift für ${item.name} erfasst und als Gegenbuchung ins Kassabuch eingetragen. Der Beitrag bleibt bezahlt, weil er schon anders beglichen war.`,
      );
    else await flash(`Rücklastschrift für ${item.name} erfasst und als Gegenbuchung ins Kassabuch eingetragen. Der Beitrag ist wieder offen.`);
  });
  revalidatePath("/finanzen");
  redirect(runId ? `/finanzen/lastschrift/${runId}` : "/finanzen/lastschrift");
}

export async function deleteDirectDebit(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await debitWriter();
    const deleted = await db.directDebitRun.deleteMany({ where: { id, clubId: user.clubId, status: "CREATED" } });
    if (deleted.count) await flash("Lastschrift gelöscht. Die Mitglieder können wieder eingezogen werden.");
  });
  redirect("/finanzen/lastschrift");
}
