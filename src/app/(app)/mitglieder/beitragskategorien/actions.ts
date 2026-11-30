"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { fromZod, handleError, formObject, zf, type FormState } from "@/lib/form";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { formatEur } from "@/lib/format";

const schema = z.object({
  name: zf.text("Name", 60),
  amount: zf.money("Beitrag"),
  assignSame: zf.checkbox(),
});

/**
 * Creates or changes a fee category. Every member of the category gets its amount, so a fee
 * increase is one change here. New categories can take over all members who pay exactly that amount.
 */
export async function saveFeeCategory(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("fees:write", "MITGLIEDER");
    const parsed = schema.safeParse({ assignSame: "false", ...formObject(formData) });
    if (!parsed.success) return fromZod(parsed.error);
    const { name, amount, assignSame } = parsed.data;
    const result = await db.$transaction(async (tx) => {
      let categoryId = id;
      if (id) {
        const existing = await tx.feeCategory.findFirst({ where: { id, clubId: user.clubId } });
        if (!existing) return null;
        await tx.feeCategory.update({ where: { id }, data: { name, amount } });
      } else {
        const created = await tx.feeCategory.create({ data: { clubId: user.clubId, name, amount } });
        categoryId = created.id;
        if (assignSame) {
          await tx.member.updateMany({ where: { clubId: user.clubId, feeCategoryId: null, fee: amount }, data: { feeCategoryId: categoryId } });
        }
      }
      const updated = await tx.member.updateMany({ where: { clubId: user.clubId, feeCategoryId: categoryId }, data: { fee: amount } });
      return updated.count;
    });
    if (result === null) return { error: "Kategorie nicht gefunden." };
    await logActivity({ clubId: user.clubId, userId: user.id, action: "fee_category_saved", detail: `${name}: ${formatEur(amount)}` });
    revalidatePath("/mitglieder");
    return { ok: `„${name}“ gespeichert: ${result} ${result === 1 ? "Mitglied zahlt" : "Mitglieder zahlen"} jetzt ${formatEur(amount)}.` };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return { error: "Diese Kategorie gibt es schon.", fieldErrors: { name: "Bereits vergeben" } };
    return handleError(e);
  }
}

/** Deletes a category; its members keep their current amount as an individual fee. */
export async function deleteFeeCategory(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await writer("fees:write", "MITGLIEDER");
    const category = await db.feeCategory.findFirst({ where: { id, clubId: user.clubId } });
    if (!category) return;
    await db.feeCategory.delete({ where: { id } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "fee_category_deleted", detail: category.name });
    await flash(`Kategorie „${category.name}“ gelöscht. Ihre Mitglieder behalten den bisherigen Beitrag.`);
  });
  revalidatePath("/mitglieder/beitragskategorien");
}
