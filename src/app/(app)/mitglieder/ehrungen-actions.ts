"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { viennaDay } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";

const honorSchema = z.object({ title: zf.text("Ehrung", 120), awardedOn: zf.date("Datum"), note: zf.optText(500) });

export async function addHonor(memberId: string, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("members:write", "MITGLIEDER", "EHRUNGEN");
    const member = await db.member.findFirst({ where: { id: memberId, clubId: user.clubId } });
    if (!member) return { error: "Mitglied nicht gefunden." };
    const parsed = honorSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    await db.honor.create({ data: { ...parsed.data, memberId, clubId: user.clubId } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "honor_added", detail: `${member.firstName} ${member.lastName}: ${parsed.data.title}` });
    revalidatePath(`/mitglieder/${memberId}`);
    return { ok: "Ehrung eingetragen." };
  } catch (e) {
    return handleError(e);
  }
}

/** One click on the jubilee list: records the jubilee as an honour with today's date. */
export async function recordJubilee(formData: FormData) {
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER", "EHRUNGEN");
    const member = await db.member.findFirst({ where: { id: String(formData.get("memberId")), clubId: user.clubId } });
    const title = zf.text("Ehrung", 120).safeParse(formData.get("title"));
    if (!member || !title.success) return;
    await db.honor.create({ data: { clubId: user.clubId, memberId: member.id, title: title.data, awardedOn: viennaDay() } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "honor_added", detail: `${member.firstName} ${member.lastName}: ${title.data}` });
    await flash(`Eingetragen: ${title.data} für ${member.firstName} ${member.lastName}.`);
  });
  revalidatePath("/mitglieder/jubilaeen");
}

export async function deleteHonor(formData: FormData) {
  let memberId = "";
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER", "EHRUNGEN");
    const honor = await db.honor.findFirst({ where: { id: String(formData.get("id")), clubId: user.clubId } });
    if (!honor) return;
    memberId = honor.memberId;
    await db.honor.delete({ where: { id: honor.id } });
  });
  if (memberId) revalidatePath(`/mitglieder/${memberId}`);
}
