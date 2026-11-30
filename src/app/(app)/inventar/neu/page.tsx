import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { PageHeader } from "@/components/ui/misc";
import { ItemForm } from "../forms";
import { saveItem } from "../actions";

export const metadata = { title: "Gegenstand anlegen" };

export default async function NewItemPage() {
  const user = await staff("members:write", "MITGLIEDER");
  const categories = await db.inventoryItem.findMany({
    where: { clubId: user.clubId, category: { not: null } },
    distinct: ["category"],
    select: { category: true },
  });
  return (
    <>
      <PageHeader title="Gegenstand anlegen" />
      <ItemForm action={saveItem.bind(null, null)} categories={categories.map((c) => c.category!)} cancelHref="/inventar" />
    </>
  );
}
