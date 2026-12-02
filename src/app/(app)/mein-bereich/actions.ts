"use server";

import { visibleEventsFor } from "@/lib/groups";
import { signUp } from "@/lib/shifts";
import { flash } from "@/lib/flash";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireClubUser } from "@/lib/auth";
import { assertLicensed } from "@/lib/license";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { logActivity } from "@/lib/activity";
import { viennaDay } from "@/lib/format";
import { ibanField, mandateReference } from "@/lib/sepa";

const schema = z.object({ phone: zf.optText(50), street: zf.optText(200), zip: zf.optText(20), city: zf.optText(120) });

export async function updateOwnContact(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await requireClubUser();
    if (!user.member) return { error: "Mit deinem Zugang ist kein Mitglied verknüpft." };
    await assertLicensed(user.clubId);
    const parsed = schema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    await db.member.update({ where: { id: user.member.id }, data: parsed.data });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "member_updated", detail: "eigene Kontaktdaten" });
    revalidatePath("/mein-bereich");
    return { ok: "Deine Daten sind gespeichert." };
  } catch (e) {
    return handleError(e);
  }
}

const RSVP = { YES: "Zusage", NO: "Absage", MAYBE: "Vielleicht" } as const;

/** A member accepts or declines an event (until it has started). */
export async function respondToEvent(formData: FormData) {
  const user = await requireClubUser();
  if (!user.member || !user.club.modules.includes("EVENTS")) return;
  await assertLicensed(user.clubId);
  const status = z.enum(["YES", "NO", "MAYBE"]).safeParse(formData.get("status"));
  const comment = zf.optText(200).safeParse(formData.get("comment") ?? "");
  if (!status.success || !comment.success) return;
  const eventId = String(formData.get("eventId"));
  const event = await db.event.findFirst({
    where: { id: eventId, clubId: user.clubId, public: true, rsvp: true, startsAt: { gt: new Date() }, ...visibleEventsFor(user.club, user.member.id) },
  });
  if (!event) return;
  const memberId = user.member.id;
  await db.eventResponse.upsert({
    where: { eventId_memberId: { eventId, memberId } },
    create: { eventId, memberId, status: status.data, comment: comment.data },
    update: { status: status.data, comment: comment.data },
  });
  await logActivity({ clubId: user.clubId, userId: user.id, action: "event_response", detail: `${event.title}: ${RSVP[status.data]}` });
  revalidatePath("/mein-bereich");
}

const mandateSchema = z.object({
  sepaIban: ibanField().refine((v) => v !== null, "IBAN fehlt"),
  sepaHolder: zf.optText(70),
  consent: z.literal("on", { error: "Bitte stimme dem Mandat zu" }),
});

/** The member grants a SEPA mandate online (the club must have a creditor ID). */
export async function grantMandate(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await requireClubUser();
    if (!user.member) return { error: "Mit deinem Zugang ist kein Mitglied verknüpft." };
    if (!user.club.creditorId || !user.club.iban) return { error: "Der Verein bietet keine Lastschrift an." };
    await assertLicensed(user.clubId);
    const parsed = mandateSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    await db.member.update({
      where: { id: user.member.id },
      data: {
        sepaIban: parsed.data.sepaIban,
        sepaBic: null,
        sepaHolder: parsed.data.sepaHolder,
        sepaMandateRef: mandateReference(user.member.id),
        sepaMandateDate: viennaDay(),
        sepaMandateOnline: true,
      },
    });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "mandate_granted", detail: `${user.member.firstName} ${user.member.lastName}` });
    revalidatePath("/mein-bereich");
    return { ok: "Danke! Das Lastschrift-Mandat ist erteilt." };
  } catch (e) {
    return handleError(e);
  }
}

export async function revokeMandate() {
  const user = await requireClubUser();
  if (!user.member?.sepaMandateRef) return;
  await db.member.update({
    where: { id: user.member.id },
    data: { sepaIban: null, sepaBic: null, sepaHolder: null, sepaMandateRef: null, sepaMandateDate: null, sepaMandateOnline: false },
  });
  await logActivity({ clubId: user.clubId, userId: user.id, action: "mandate_revoked", detail: `${user.member.firstName} ${user.member.lastName}` });
  revalidatePath("/mein-bereich");
}

/** The member signs up for (or leaves) a helper shift of an event they can see. */
export async function toggleShift(formData: FormData) {
  const user = await requireClubUser();
  if (!user.member || !user.club.features.includes("DIENSTPLAENE") || !user.club.modules.includes("EVENTS")) return;
  await assertLicensed(user.clubId);
  const shift = await db.shift.findFirst({
    where: {
      id: String(formData.get("shiftId")),
      clubId: user.clubId,
      startsAt: { gt: new Date() },
      event: { public: true, ...visibleEventsFor(user.club, user.member.id) },
    },
    include: { event: true },
  });
  if (!shift) return;
  const memberId = user.member.id;
  const existing = await db.shiftSignup.findUnique({ where: { shiftId_memberId: { shiftId: shift.id, memberId } } });
  if (existing) {
    await db.shiftSignup.delete({ where: { id: existing.id } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "shift_left", detail: `${shift.event.title}: ${shift.title}` });
    await flash(`Du bist aus „${shift.title}“ ausgetragen.`);
  } else {
    const error = await signUp(shift.id, memberId);
    if (error) await flash(error, "error");
    else {
      await logActivity({ clubId: user.clubId, userId: user.id, action: "shift_joined", detail: `${shift.event.title}: ${shift.title}` });
      // the reminder for this shift may already have gone out
      await flash(`Danke! Du bist für „${shift.title}“ eingetragen.${shift.reminderSentAt ? "" : " Am Vortag bekommst du eine Erinnerung."}`);
    }
  }
  revalidatePath("/mein-bereich");
}

/** A member replaces the personal calendar link, e.g. after passing it on by mistake. Subscriptions with the old link end. */
export async function renewOwnCalendarLink() {
  const user = await requireClubUser();
  if (!user.member) return;
  await db.member.update({ where: { id: user.member.id }, data: { calendarToken: crypto.randomUUID() } });
  await flash("Neuer Kalender-Link erstellt. Der alte funktioniert nicht mehr.");
  revalidatePath("/mein-bereich");
}
