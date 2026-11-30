import "server-only";
import { db } from "@/lib/db";

/** Categories of a club for the member form (amount as plain decimal string). */
export async function feeCategoryOptions(clubId: string) {
  const categories = await db.feeCategory.findMany({ where: { clubId }, orderBy: [{ sortOrder: "asc" }, { amount: "desc" }, { name: "asc" }] });
  return categories.map((c) => ({ id: c.id, name: c.name, amount: c.amount.toFixed(2) }));
}
