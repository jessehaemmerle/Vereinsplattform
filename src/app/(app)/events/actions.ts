"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { fromDateTimeInput, formatDateTime, viennaDay } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { startMailing } from "@/lib/mailing";
import { mailingSummary } from "@/lib/mailing-text";
import { inGroups } from "@/lib/groups";
import { can } from "@/lib/permissions";
import { auditClosed } from "@/lib/audit";
import { after } from "next/server";
import { pushToMembers, safePush } from "@/lib/push";

const dt = (label: string, required: boolean) =>
  z.preprocess(
    (v) => (typeof v === "string" && v ? fromDateTimeInput(v) : required ? undefined : null),
    required ? z.date({ error: `${label} fehlt` }) : z.date().nullable(),
  );

const eventSchema = z
  .object({
    title: zf.text("Titel", 120),
    description: zf.optText(5000),
    location: zf.optText(200),
    startsAt: dt("Beginn", true),
    endsAt: dt("Ende", false),
    cost: zf.optMoney("Kosten"),
    public: zf.checkbox(),
    rsvp: zf.checkbox(),
    groupId: zf.optText(40),
  })
  .refine((d) => !d.endsAt || d.endsAt >= (d.startsAt as Date), { message: "Ende liegt vor dem Beginn", path: ["endsAt"] });

export async function saveEvent(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("events:write", "EVENTS");
    const parsed = eventSchema.safeParse({ public: "false", rsvp: "false", ...formObject(formData) });
    if (!parsed.success) return fromZod(parsed.error);
    const data = {
      ...parsed.data,
      startsAt: parsed.data.startsAt as Date,
      endsAt: parsed.data.endsAt as Date | null,
      cost: parsed.data.cost && parsed.data.cost > 0 ? parsed.data.cost : null,
    };
    const existing = id ? await db.event.findFirst({ where: { id, clubId: user.clubId }, include: { transaction: true } }) : null;
    if (id && !existing) return { error: "Termin nicht gefunden." };
    // costs are bookkeeping: only who may write the cash book sets or changes them, for everyone else they stay as they are
    if (!(can(user.role, "finance:write") && user.club.modules.includes("FINANZEN"))) data.cost = existing?.cost ? Number(existing.cost) : null;
    if (data.groupId && !(user.club.features.includes("GRUPPEN") && (await db.group.findFirst({ where: { id: data.groupId, clubId: user.clubId } }))))
      return { error: "Gruppe nicht gefunden.", fieldErrors: { groupId: "Nicht gefunden" } };
    // the form only offers groups while the feature is on; without the field the event keeps its group
    if (!formData.has("groupId")) delete (data as { groupId?: unknown }).groupId;

    // keep the linked expense booking in sync with the event cost
    const booking = {
      type: "AUSGABE" as const,
      category: "Eventkosten",
      amount: data.cost ?? 0,
      date: viennaDay(data.startsAt),
      description: `Kosten für Termin: ${data.title}`,
    };
    const old = existing?.transaction;
    const bookingChanges = data.cost
      ? !old || Number(old.amount) !== booking.amount || old.date.getTime() !== booking.date.getTime() || old.description !== booking.description
      : !!old;
    if (bookingChanges) {
      const closed = await auditClosed(user.clubId, old?.date, data.cost ? booking.date : null);
      if (closed) return { error: `${closed} Die Kosten dieses Termins stehen in diesem Zeitraum im Kassabuch.` };
    }

    let createdId: string | null = null;
    await db.$transaction(async (tx) => {
      const event = id ? await tx.event.update({ where: { id }, data }) : await tx.event.create({ data: { ...data, clubId: user.clubId } });
      if (!id) createdId = event.id;
      // a postponed event takes its helper shifts along; they are reminded again for the new date
      const moved = existing ? data.startsAt.getTime() - existing.startsAt.getTime() : 0;
      if (moved) {
        const shifts = await tx.shift.findMany({ where: { eventId: event.id }, select: { id: true, startsAt: true, endsAt: true } });
        for (const s of shifts) {
          await tx.shift.update({
            where: { id: s.id },
            data: { startsAt: new Date(s.startsAt.getTime() + moved), endsAt: s.endsAt ? new Date(s.endsAt.getTime() + moved) : null, reminderSentAt: null },
          });
        }
      }
      if (!bookingChanges) return;
      if (data.cost) {
        await tx.transaction.upsert({ where: { eventId: event.id }, create: { ...booking, clubId: user.clubId, eventId: event.id }, update: booking });
      } else {
        await tx.transaction.deleteMany({ where: { eventId: event.id } });
      }
    });
    await logActivity({ clubId: user.clubId, userId: user.id, action: id ? "event_updated" : "event_created", detail: data.title });
    if (createdId && data.public && data.startsAt > new Date()) {
      const groupId = (data as { groupId?: string | null }).groupId;
      after(() =>
        safePush(async () => {
          const members = await db.member.findMany({
            where: {
              clubId: user.clubId,
              status: { not: "AUSGETRETEN" },
              userId: { not: user.id },
              ...(groupId && user.club.features.includes("GRUPPEN") ? { groups: { some: { groupId } } } : {}),
            },
            select: { id: true },
          });
          await pushToMembers(
            members.map((m) => m.id),
            {
              title: `Neuer Termin: ${data.title}`,
              body: `${formatDateTime(data.startsAt)}${data.location ? `, ${data.location}` : ""}${data.rsvp ? " – bitte zu- oder absagen" : ""}`,
              url: "/mein-bereich",
              tag: `event-${createdId}`,
            },
          );
        }),
      );
    }
  } catch (e) {
    return handleError(e);
  }
  await flash(id ? "Termin gespeichert." : "Termin angelegt.");
  revalidatePath("/events");
  redirect("/events");
}

export async function deleteEvent(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await writer("events:write", "EVENTS");
    const event = await db.event.findFirst({ where: { id, clubId: user.clubId } });
    if (!event) return;
    await db.event.delete({ where: { id } }); // the cost booking stays in the books (eventId becomes null)
    await logActivity({ clubId: user.clubId, userId: user.id, action: "event_deleted", detail: event.title });
    await flash("Termin gelöscht.");
  });
  revalidatePath("/events");
  redirect("/events");
}

export async function inviteToEvent(eventId: string, _: FormState, formData: FormData): Promise<FormState> {
  let logId = "";
  let summary: ReturnType<typeof mailingSummary>;
  try {
    const user = await writer("mail:send", "KOMMUNIKATION");
    const parsed = z
      .object({
        subject: zf.text("Betreff", 200),
        body: zf.text("Nachricht", 20_000),
        statuses: z.array(z.enum(["AKTIV", "PASSIV", "EHRENMITGLIED"])).min(1, "Wähle mindestens eine Gruppe"),
      })
      .safeParse({ ...formObject(formData), statuses: formData.getAll("statuses") });
    if (!parsed.success) return fromZod(parsed.error);
    const event = await db.event.findFirst({ where: { id: eventId, clubId: user.clubId } });
    if (!event) return { error: "Termin nicht gefunden." };
    const members = await db.member.findMany({
      where: { clubId: user.clubId, status: { in: parsed.data.statuses }, ...(await inGroups(user.club, formData.getAll("groups").map(String))) },
    });
    if (!members.length) return { error: "In den gewählten Gruppen gibt es keine Mitglieder." };
    const extra = { termin: event.title, datum: formatDateTime(event.startsAt), ort: event.location ?? "" };
    const result = await startMailing(user.club, {
      senderId: user.id,
      kind: "EVENT",
      subject: parsed.data.subject,
      body: parsed.data.body,
      replyTo: user.club.email ?? user.email,
      recipients: members.map((m) => ({
        memberId: m.id,
        email: m.email,
        name: `${m.firstName} ${m.lastName}`,
        values: { vorname: m.firstName, nachname: m.lastName, verein: user.club.name, ...extra },
      })),
    });
    logId = result.id;
    summary = mailingSummary(result);
  } catch (e) {
    return handleError(e);
  }
  await flash(summary.text, summary.tone);
  // everything out: back to the events; otherwise to the log, where the open ones can be sent again
  redirect(summary.tone === "success" && summary.done ? "/events" : `/nachrichten/versand/${logId}`);
}

/** Records who attended: every listed member gets attended = checked. */
export async function saveAttendance(eventId: string, formData: FormData) {
  await guarded(async () => {
    const user = await writer("events:write", "EVENTS");
    const event = await db.event.findFirst({ where: { id: eventId, clubId: user.clubId } });
    if (!event) return;
    const listed = formData.getAll("listed").map(String);
    const present = new Set(formData.getAll("present").map(String));
    const members = await db.member.findMany({ where: { clubId: user.clubId, id: { in: listed } }, select: { id: true } });
    await db.$transaction([
      ...members.map((m) =>
        db.eventResponse.upsert({
          where: { eventId_memberId: { eventId, memberId: m.id } },
          create: { eventId, memberId: m.id, attended: present.has(m.id) },
          update: { attended: present.has(m.id) },
        }),
      ),
      db.event.update({ where: { id: eventId }, data: { attendanceRecordedAt: new Date() } }),
    ]);
    await logActivity({ clubId: user.clubId, userId: user.id, action: "attendance_recorded", detail: event.title });
    await flash(`Anwesenheit gespeichert: ${present.size} von ${members.length} da.`);
  });
  revalidatePath(`/events/${eventId}/teilnahme`);
  redirect(`/events/${eventId}/teilnahme`);
}
