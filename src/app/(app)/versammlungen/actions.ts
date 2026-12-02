"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { fromDateTimeInput, formatDateTime } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { fillPlaceholders, sendBulk } from "@/lib/mail";
import { mailBrand } from "@/lib/branding";
import { daysUntil } from "@/lib/meetings";

const meetingSchema = z.object({
  title: zf.text("Titel", 120),
  startsAt: z.preprocess((v) => (typeof v === "string" && v ? fromDateTimeInput(v) : undefined), z.date({ error: "Beginn fehlt" })),
  location: zf.optText(200),
  agenda: zf.text("Tagesordnung", 10_000),
  calendar: zf.checkbox(),
});

export async function saveMeeting(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  let meetingId = id;
  try {
    const user = await writer("notes:write", "NOTIZEN");
    const parsed = meetingSchema.safeParse({ calendar: "false", ...formObject(formData) });
    if (!parsed.success) return fromZod(parsed.error);
    const { calendar, ...data } = parsed.data;
    const withEvents = calendar && user.club.modules.includes("EVENTS");
    await db.$transaction(async (tx) => {
      const existing = id ? await tx.meeting.findFirst({ where: { id, clubId: user.clubId } }) : null;
      if (id && !existing) throw new Error("not found");
      const meeting = existing
        ? await tx.meeting.update({ where: { id: existing.id }, data })
        : await tx.meeting.create({ data: { ...data, clubId: user.clubId } });
      meetingId = meeting.id;
      // optional calendar entry, kept in sync
      const event = { title: data.title, startsAt: data.startsAt, location: data.location, description: "Tagesordnung im Einladungsschreiben", public: true };
      if (withEvents && meeting.eventId) await tx.event.update({ where: { id: meeting.eventId }, data: event });
      else if (withEvents) {
        const created = await tx.event.create({ data: { ...event, clubId: user.clubId } });
        await tx.meeting.update({ where: { id: meeting.id }, data: { eventId: created.id } });
      } else if (!calendar && meeting.eventId && user.club.modules.includes("EVENTS")) {
        // only when the form could offer the checkbox: while the calendar module is off, the linked event stays
        await tx.event.delete({ where: { id: meeting.eventId } });
      }
    });
    await logActivity({ clubId: user.clubId, userId: user.id, action: id ? "meeting_updated" : "meeting_created", detail: data.title });
  } catch (e) {
    if (e instanceof Error && e.message === "not found") return { error: "Versammlung nicht gefunden." };
    return handleError(e);
  }
  await flash(id ? "Gespeichert." : "Versammlung angelegt.");
  revalidatePath("/versammlungen");
  redirect(`/versammlungen/${meetingId}`);
}

export async function deleteMeeting(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await writer("notes:write", "NOTIZEN");
    const meeting = await db.meeting.findFirst({ where: { id, clubId: user.clubId } });
    if (!meeting) return;
    await db.$transaction([db.meeting.delete({ where: { id } }), ...(meeting.eventId ? [db.event.deleteMany({ where: { id: meeting.eventId } })] : [])]);
    await logActivity({ clubId: user.clubId, userId: user.id, action: "meeting_deleted", detail: meeting.title });
    await flash("Versammlung gelöscht.");
  });
  revalidatePath("/versammlungen");
  redirect("/versammlungen");
}

export async function sendInvitation(meetingId: string, _: FormState, formData: FormData): Promise<FormState> {
  let summary = "";
  try {
    const user = await writer("mail:send");
    if (!user.club.modules.includes("NOTIZEN")) return { error: "Nicht verfügbar." };
    const parsed = z
      .object({
        subject: zf.text("Betreff", 200),
        body: zf.text("Einladung", 20_000),
        statuses: z.array(z.enum(["AKTIV", "PASSIV", "EHRENMITGLIED"])).min(1, "Wähle mindestens eine Gruppe"),
        late: zf.checkbox(),
      })
      .safeParse({ late: "false", ...formObject(formData), statuses: formData.getAll("statuses") });
    if (!parsed.success) return fromZod(parsed.error);
    const meeting = await db.meeting.findFirst({ where: { id: meetingId, clubId: user.clubId } });
    if (!meeting) return { error: "Versammlung nicht gefunden." };
    const left = daysUntil(meeting.startsAt);
    if (left < 0) return { error: "Die Versammlung liegt in der Vergangenheit." };
    if (left < user.club.meetingNoticeDays && !parsed.data.late) {
      return {
        error: `Laut Statuten muss die Einladung ${user.club.meetingNoticeDays} Tage vorher hinausgehen, es sind nur noch ${left}. Bestätige unten, wenn du trotzdem senden willst.`,
        fieldErrors: { late: "Bitte bestätigen" },
      };
    }
    const members = await db.member.findMany({ where: { clubId: user.clubId, status: { in: parsed.data.statuses } } });
    if (!members.length) return { error: "In den gewählten Gruppen gibt es keine Mitglieder." };
    const brand = mailBrand(user.club);
    const result = await sendBulk(
      members.map((m) => {
        const values = {
          vorname: m.firstName,
          nachname: m.lastName,
          verein: user.club.name,
          datum: formatDateTime(meeting.startsAt),
          ort: meeting.location ?? "",
        };
        return {
          to: m.email,
          subject: fillPlaceholders(parsed.data.subject, values),
          text: fillPlaceholders(parsed.data.body, values),
          replyTo: user.club.email ?? user.email,
          brand,
        };
      }),
    );
    await db.$transaction([
      db.meeting.update({ where: { id: meeting.id }, data: { invitationSentAt: new Date(), invitationCount: result.sent } }),
      db.emailLog.create({ data: { clubId: user.clubId, subject: parsed.data.subject, recipients: result.sent, failed: result.failed } }),
    ]);
    await logActivity({ clubId: user.clubId, userId: user.id, action: "meeting_invited", detail: `${meeting.title}: ${result.sent}` });
    summary = result.failed
      ? `Einladung an ${result.sent} Mitglieder gesendet, ${result.failed} fehlgeschlagen.`
      : `Einladung an ${result.sent} Mitglieder gesendet.`;
  } catch (e) {
    return handleError(e);
  }
  await flash(summary);
  redirect(`/versammlungen/${meetingId}`);
}

export async function saveMinutes(meetingId: string, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("notes:write", "NOTIZEN");
    const minutes = zf.optText(100_000).safeParse(formData.get("minutes"));
    if (!minutes.success) return { error: "Das Protokoll ist zu lang." };
    const updated = await db.meeting.updateMany({ where: { id: meetingId, clubId: user.clubId }, data: { minutes: minutes.data } });
    if (!updated.count) return { error: "Versammlung nicht gefunden." };
    revalidatePath(`/versammlungen/${meetingId}`);
    return { ok: "Protokoll gespeichert." };
  } catch (e) {
    return handleError(e);
  }
}

const votes = () => zf.optInt();
const resolutionSchema = z.object({
  text: zf.text("Beschluss", 2000),
  result: z.enum(["ANGENOMMEN", "ABGELEHNT", "VERTAGT"]),
  votesYes: votes(),
  votesNo: votes(),
  votesAbstain: votes(),
});

export async function addResolution(meetingId: string, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("notes:write", "NOTIZEN");
    const parsed = resolutionSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    const meeting = await db.meeting.findFirst({ where: { id: meetingId, clubId: user.clubId } });
    if (!meeting) return { error: "Versammlung nicht gefunden." };
    // next number after the highest one: counting would reuse a number after a resolution was deleted
    const last = await db.resolution.aggregate({ where: { meetingId }, _max: { position: true } });
    await db.resolution.create({ data: { ...parsed.data, meetingId, clubId: user.clubId, position: (last._max.position ?? 0) + 1 } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "resolution_added", detail: meeting.title });
    revalidatePath(`/versammlungen/${meetingId}`);
    return { ok: "Beschluss festgehalten." };
  } catch (e) {
    return handleError(e);
  }
}

export async function deleteResolution(formData: FormData) {
  const id = String(formData.get("id"));
  let meetingId = "";
  await guarded(async () => {
    const user = await writer("notes:write", "NOTIZEN");
    const resolution = await db.resolution.findFirst({ where: { id, clubId: user.clubId } });
    if (!resolution) return;
    meetingId = resolution.meetingId;
    await db.resolution.delete({ where: { id } });
    await flash("Beschluss entfernt.");
  });
  revalidatePath("/versammlungen");
  redirect(meetingId ? `/versammlungen/${meetingId}` : "/versammlungen");
}

export async function saveNoticeDays(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("club:manage", "NOTIZEN");
    const days = z.coerce.number().int().min(0, "Mindestens 0").max(120, "Höchstens 120").safeParse(formData.get("meetingNoticeDays"));
    if (!days.success) return { error: days.error.issues[0].message, fieldErrors: { meetingNoticeDays: days.error.issues[0].message } };
    await db.club.update({ where: { id: user.clubId }, data: { meetingNoticeDays: days.data } });
    revalidatePath("/versammlungen");
    return { ok: `Einladungsfrist: ${days.data} Tage.` };
  } catch (e) {
    return handleError(e);
  }
}
