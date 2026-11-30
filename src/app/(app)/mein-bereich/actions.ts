"use server";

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
  const event = await db.event.findFirst({ where: { id: eventId, clubId: user.clubId, public: true, rsvp: true, startsAt: { gt: new Date() } } });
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
