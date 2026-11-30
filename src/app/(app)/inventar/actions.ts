"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { viennaDay } from "@/lib/format";

const itemSchema = z.object({
  name: zf.text("Bezeichnung", 120),
  category: zf.optText(60),
  identifier: zf.optText(60),
  condition: zf.optText(120),
  value: zf.optMoney("Wert"),
  location: zf.optText(120),
  notes: zf.optText(2000),
});

export async function saveItem(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  let itemId = id;
  try {
    const user = await writer("members:write", "MITGLIEDER");
    const parsed = itemSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    if (id) {
      const existing = await db.inventoryItem.findFirst({ where: { id, clubId: user.clubId } });
      if (!existing) return { error: "Gegenstand nicht gefunden." };
      await db.inventoryItem.update({ where: { id }, data: parsed.data });
    } else {
      itemId = (await db.inventoryItem.create({ data: { ...parsed.data, clubId: user.clubId } })).id;
    }
    await logActivity({ clubId: user.clubId, userId: user.id, action: id ? "item_updated" : "item_created", detail: parsed.data.name });
  } catch (e) {
    return handleError(e);
  }
  await flash(id ? "Gespeichert." : "Gegenstand angelegt.");
  revalidatePath("/inventar");
  redirect(`/inventar/${itemId}`);
}

export async function deleteItem(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER");
    const item = await db.inventoryItem.findFirst({ where: { id, clubId: user.clubId } });
    if (!item) return;
    await db.inventoryItem.delete({ where: { id } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "item_deleted", detail: item.name });
    await flash(`„${item.name}“ gelöscht.`);
  });
  revalidatePath("/inventar");
  redirect("/inventar");
}

const loanSchema = z
  .object({
    memberId: zf.optText(40),
    borrowerName: zf.optText(120),
    lentAt: zf.date("Ausgabedatum"),
    dueAt: zf.optDate(),
    notes: zf.optText(500),
  })
  .refine((d) => d.memberId || d.borrowerName, { message: "Wähle ein Mitglied oder trage einen Namen ein", path: ["memberId"] })
  .refine((d) => !d.dueAt || d.dueAt >= d.lentAt, { message: "Liegt vor dem Ausgabedatum", path: ["dueAt"] });

export async function lendItem(itemId: string, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("members:write", "MITGLIEDER");
    const parsed = loanSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    const item = await db.inventoryItem.findFirst({ where: { id: itemId, clubId: user.clubId }, include: { loans: { where: { returnedAt: null } } } });
    if (!item) return { error: "Gegenstand nicht gefunden." };
    if (item.loans.length) return { error: `Ist noch an ${item.loans[0].borrowerName} verliehen. Bitte zuerst zurücknehmen.` };
    let borrowerName = parsed.data.borrowerName ?? "";
    if (parsed.data.memberId) {
      const member = await db.member.findFirst({ where: { id: parsed.data.memberId, clubId: user.clubId } });
      if (!member) return { error: "Mitglied nicht gefunden.", fieldErrors: { memberId: "Nicht gefunden" } };
      borrowerName = `${member.firstName} ${member.lastName}`;
    }
    await db.loan.create({
      data: {
        clubId: user.clubId,
        itemId,
        memberId: parsed.data.memberId,
        borrowerName,
        lentAt: parsed.data.lentAt,
        dueAt: parsed.data.dueAt,
        notes: parsed.data.notes,
      },
    });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "item_lent", detail: `${item.name} an ${borrowerName}` });
    revalidatePath(`/inventar/${itemId}`);
    revalidatePath("/inventar");
    return { ok: `An ${borrowerName} verliehen.` };
  } catch (e) {
    return handleError(e);
  }
}

export async function returnLoan(formData: FormData) {
  const id = String(formData.get("id"));
  const back = String(formData.get("back") ?? "/inventar");
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER");
    const loan = await db.loan.findFirst({ where: { id, clubId: user.clubId, returnedAt: null }, include: { item: true } });
    if (!loan) return;
    await db.loan.update({ where: { id }, data: { returnedAt: viennaDay() } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "item_returned", detail: `${loan.item.name} von ${loan.borrowerName}` });
    await flash(`„${loan.item.name}“ zurückgenommen.`);
  });
  revalidatePath("/inventar");
  redirect(back.startsWith("/") ? back : "/inventar");
}
