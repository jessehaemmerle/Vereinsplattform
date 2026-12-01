"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { fromDateTimeInput } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { signUp } from "@/lib/shifts";

const shiftSchema = z
  .object({
    title: zf.text("Dienst", 120),
    startsAt: z.preprocess((v) => (typeof v === "string" && v ? fromDateTimeInput(v) : undefined), z.date({ error: "Beginn fehlt" })),
    endsAt: z.preprocess((v) => (typeof v === "string" && v ? fromDateTimeInput(v) : null), z.date().nullable()),
    slots: z.coerce.number({ error: "Anzahl fehlt" }).int("Ganze Zahl").min(1, "Mindestens 1").max(200, "Höchstens 200"),
    notes: zf.optText(500),
  })
  .refine((d) => !d.endsAt || d.endsAt > d.startsAt, { message: "Ende liegt vor dem Beginn", path: ["endsAt"] });

const board = () => writer("events:write", "EVENTS", "DIENSTPLAENE");

export async function addShift(eventId: string, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await board();
    const event = await db.event.findFirst({ where: { id: eventId, clubId: user.clubId } });
    if (!event) return { error: "Termin nicht gefunden." };
    const parsed = shiftSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    await db.shift.create({ data: { ...parsed.data, eventId, clubId: user.clubId } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "shift_created", detail: `${event.title}: ${parsed.data.title}` });
    revalidatePath(`/events/${eventId}/dienste`);
    return { ok: "Dienst angelegt." };
  } catch (e) {
    return handleError(e);
  }
}

export async function deleteShift(formData: FormData) {
  let eventId = "";
  await guarded(async () => {
    const user = await board();
    const shift = await db.shift.findFirst({ where: { id: String(formData.get("id")), clubId: user.clubId } });
    if (!shift) return;
    eventId = shift.eventId;
    await db.shift.delete({ where: { id: shift.id } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "shift_deleted", detail: shift.title });
    await flash("Dienst gelöscht.");
  });
  if (eventId) revalidatePath(`/events/${eventId}/dienste`);
}

/** The board enters someone into a shift (e.g. after a phone call). */
export async function assignShift(formData: FormData) {
  let eventId = "";
  await guarded(async () => {
    const user = await board();
    const shift = await db.shift.findFirst({ where: { id: String(formData.get("id")), clubId: user.clubId } });
    const member = await db.member.findFirst({ where: { id: String(formData.get("memberId")), clubId: user.clubId } });
    if (!shift || !member) return;
    eventId = shift.eventId;
    const error = await signUp(shift.id, member.id);
    await flash(error ?? `${member.firstName} ${member.lastName} eingetragen.`, error ? "error" : "success");
  });
  if (eventId) revalidatePath(`/events/${eventId}/dienste`);
}

export async function removeSignup(formData: FormData) {
  let eventId = "";
  await guarded(async () => {
    const user = await board();
    const signup = await db.shiftSignup.findFirst({ where: { id: String(formData.get("id")), shift: { clubId: user.clubId } }, include: { shift: true } });
    if (!signup) return;
    eventId = signup.shift.eventId;
    await db.shiftSignup.delete({ where: { id: signup.id } });
  });
  if (eventId) revalidatePath(`/events/${eventId}/dienste`);
}
