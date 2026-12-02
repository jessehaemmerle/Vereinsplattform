"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guarded, writer } from "@/lib/guard";
import { handleError, type FormState } from "@/lib/form";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { InvoiceError } from "@/lib/invoices";
import { applyChoices, importStatement, MAX_STATEMENT_BYTES } from "@/lib/bank-import";

export async function uploadStatement(_: FormState, formData: FormData): Promise<FormState> {
  let target = "";
  try {
    const user = await writer("finance:write", "FINANZEN");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Bitte eine Datei auswählen.", fieldErrors: { file: "Fehlt" } };
    if (file.size > MAX_STATEMENT_BYTES) return { error: "Die Datei ist größer als 2 MB.", fieldErrors: { file: "Zu groß" } };
    const created = await importStatement(user.club, file.name, new Uint8Array(await file.arrayBuffer()));
    await logActivity({ clubId: user.clubId, userId: user.id, action: "statement_imported", detail: file.name });
    target = `/finanzen/kontoauszug/${created.id}`;
  } catch (e) {
    if (e instanceof InvoiceError) return { error: e.message };
    return handleError(e);
  }
  redirect(target);
}

export async function applyStatement(importId: string, formData: FormData) {
  await guarded(async () => {
    const user = await writer("finance:write", "FINANZEN");
    const choices = formData.getAll("entry").map((v) => {
      const entryId = String(v);
      return { entryId, action: String(formData.get(`c_${entryId}`) ?? ""), category: String(formData.get(`k_${entryId}`) ?? "") };
    });
    const r = await applyChoices(user.club, importId, choices);
    const parts = [
      r.invoices && `${r.invoices} Rechnungen bezahlt`,
      r.fees && `${r.fees} Beiträge verbucht${r.notes.length ? ` (davon ${r.notes.join(", ")})` : ""}`,
      r.bookings && `${r.bookings} Buchungen übernommen`,
      r.ignored && `${r.ignored} ignoriert`,
    ].filter(Boolean);
    if (parts.length) await logActivity({ clubId: user.clubId, userId: user.id, action: "statement_applied", detail: parts.join(", ") });
    await flash(
      parts.length || r.failed
        ? `${parts.length ? `${parts.join(", ")}. ` : ""}${r.failed ? `${r.failed} ${r.failed === 1 ? "Zeile blieb" : "Zeilen blieben"} offen: ${r.reasons.join(" ")}` : ""}`.trim()
        : "Nichts ausgewählt.",
      r.failed ? "error" : "success",
    );
  });
  revalidatePath("/finanzen");
  redirect(`/finanzen/kontoauszug/${importId}`);
}
