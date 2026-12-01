"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";

const groupSchema = z.object({ name: zf.text("Name", 80), description: zf.optText(500) });

export async function saveGroup(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  let groupId = id;
  try {
    const user = await writer("members:write", "MITGLIEDER", "GRUPPEN");
    const parsed = groupSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    if (id) {
      const { count } = await db.group.updateMany({ where: { id, clubId: user.clubId }, data: parsed.data });
      if (!count) return { error: "Gruppe nicht gefunden." };
    } else {
      groupId = (await db.group.create({ data: { ...parsed.data, clubId: user.clubId } })).id;
    }
    await logActivity({ clubId: user.clubId, userId: user.id, action: "group_saved", detail: parsed.data.name });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return { error: "Eine Gruppe mit diesem Namen gibt es schon.", fieldErrors: { name: "Bereits vorhanden" } };
    return handleError(e);
  }
  await flash(id ? "Gruppe gespeichert." : "Gruppe angelegt. Wähle jetzt ihre Mitglieder aus.");
  revalidatePath("/mitglieder/gruppen");
  redirect(`/mitglieder/gruppen/${groupId}`);
}

/** Replaces the members (and leaders) of a group with the ticked ones. */
export async function saveGroupMembers(groupId: string, formData: FormData) {
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER", "GRUPPEN");
    const group = await db.group.findFirst({ where: { id: groupId, clubId: user.clubId } });
    if (!group) return;
    const ids = formData.getAll("member").map(String);
    const leaders = new Set(formData.getAll("leader").map(String));
    const members = await db.member.findMany({ where: { clubId: user.clubId, id: { in: ids } }, select: { id: true } });
    await db.$transaction([
      db.groupMember.deleteMany({ where: { groupId } }),
      db.groupMember.createMany({ data: members.map((m) => ({ groupId, memberId: m.id, leader: leaders.has(m.id) })) }),
    ]);
    await logActivity({ clubId: user.clubId, userId: user.id, action: "group_members_saved", detail: `${group.name}: ${members.length}` });
    await flash(`${group.name}: ${members.length} Mitglieder.`);
  });
  revalidatePath(`/mitglieder/gruppen/${groupId}`);
  redirect(`/mitglieder/gruppen/${groupId}`);
}

export async function deleteGroup(formData: FormData) {
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER", "GRUPPEN");
    const group = await db.group.findFirst({ where: { id: String(formData.get("id")), clubId: user.clubId } });
    if (!group) return;
    await db.group.delete({ where: { id: group.id } }); // its events become events of the whole club
    await logActivity({ clubId: user.clubId, userId: user.id, action: "group_deleted", detail: group.name });
    await flash(`Gruppe ${group.name} gelöscht. Ihre Termine gelten jetzt für den ganzen Verein.`);
  });
  revalidatePath("/mitglieder/gruppen");
  redirect("/mitglieder/gruppen");
}
