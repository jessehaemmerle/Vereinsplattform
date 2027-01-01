"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentFeeYear, openFeeWhere } from "@/lib/fee-year";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { startMailing, retryMailing } from "@/lib/mailing";
import { mailingSummary } from "@/lib/mailing-text";
import { formatEur } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { inGroups } from "@/lib/groups";
import { after } from "next/server";
import { pushToMembers, safePush } from "@/lib/push";

export async function sendCircular(_: FormState, formData: FormData): Promise<FormState> {
  let logId = "";
  let summary: ReturnType<typeof mailingSummary>;
  try {
    const user = await writer("mail:send", "KOMMUNIKATION");
    const parsed = z
      .object({
        subject: zf.text("Betreff", 200),
        body: zf.text("Nachricht", 20_000),
        statuses: z.array(z.enum(["AKTIV", "PASSIV", "EHRENMITGLIED"])).min(1, "Wähle mindestens eine Gruppe"),
        onlyUnpaid: zf.checkbox(),
      })
      .safeParse({ onlyUnpaid: "false", ...formObject(formData), statuses: formData.getAll("statuses") });
    if (!parsed.success) return fromZod(parsed.error);
    const year = currentFeeYear(user.club);
    const where: Prisma.MemberWhereInput = {
      clubId: user.clubId,
      status: { in: parsed.data.statuses },
      ...(await inGroups(user.club, formData.getAll("groups").map(String))),
    };
    if (parsed.data.onlyUnpaid) {
      const { OR, fee } = openFeeWhere(user.clubId, year);
      Object.assign(where, { OR, fee });
    }
    const members = await db.member.findMany({ where });
    if (!members.length) return { error: "Niemand entspricht der Auswahl." };
    const result = await startMailing(user.club, {
      senderId: user.id,
      kind: "CIRCULAR",
      subject: parsed.data.subject,
      body: parsed.data.body,
      replyTo: user.club.email ?? user.email,
      recipients: members.map((m) => ({
        memberId: m.id,
        email: m.email,
        name: `${m.firstName} ${m.lastName}`,
        values: { vorname: m.firstName, nachname: m.lastName, verein: user.club.name, beitrag: formatEur(m.fee), iban: user.club.iban ?? "" },
      })),
    });
    logId = result.id;
    summary = mailingSummary(result);
    await logActivity({ clubId: user.clubId, userId: user.id, action: "circular_sent", detail: `${result.total} Empfänger` });
    // a nudge on the phone; the text itself stays in the e-mail
    const subject = parsed.data.subject.replace(/\{\{\s*\w+\s*\}\}/g, "").trim();
    after(() =>
      safePush(() =>
        pushToMembers(
          members.map((m) => m.id),
          {
            title: `${user.club.name}: ${subject}`,
            body: "Neues Rundschreiben – die Nachricht ist in deinem E-Mail-Postfach.",
            url: "/mein-bereich",
            tag: "circular",
          },
        ),
      ),
    );
  } catch (e) {
    return handleError(e);
  }
  // On to the log, with an empty form behind: sending the same text again would reach everyone twice.
  await flash(summary.text, summary.tone);
  revalidatePath("/nachrichten");
  redirect(`/nachrichten/versand/${logId}`);
}

/** Sends a mailing again to those who did not get it. */
export async function resendFailed(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await writer("mail:send");
    const result = await retryMailing(user.clubId, id, user.id);
    if (!result) {
      await flash("Bei diesem Versand ist niemand offen.", "error");
      return;
    }
    await logActivity({ clubId: user.clubId, userId: user.id, action: "mailing_retried", detail: `${result.total} Empfänger` });
    const summary = mailingSummary(result);
    await flash(summary.text, summary.tone);
  });
  revalidatePath("/nachrichten");
  redirect(`/nachrichten/versand/${id}`);
}

const templateSchema = z.object({ name: zf.text("Name", 100), subject: zf.text("Betreff", 200), body: zf.text("Text", 20_000) });

export async function saveTemplate(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("mail:send", "KOMMUNIKATION");
    const parsed = templateSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    if (id) {
      const existing = await db.emailTemplate.findFirst({ where: { id, clubId: user.clubId }, select: { purpose: true, name: true } });
      if (!existing) return { error: "Vorlage nicht gefunden." };
      // a template with a fixed job keeps its name: the settings and the guide refer to it
      const data = existing.purpose ? { ...parsed.data, name: existing.name } : parsed.data;
      await db.emailTemplate.updateMany({ where: { id, clubId: user.clubId }, data });
    } else await db.emailTemplate.create({ data: { ...parsed.data, clubId: user.clubId } });
  } catch (e) {
    return handleError(e);
  }
  await flash("Vorlage gespeichert.");
  redirect("/nachrichten");
}

export async function deleteTemplate(formData: FormData) {
  await guarded(async () => {
    const user = await writer("mail:send", "KOMMUNIKATION");
    // templates the platform sends from (birthday greeting) stay
    const { count } = await db.emailTemplate.deleteMany({ where: { id: String(formData.get("id")), clubId: user.clubId, purpose: null } });
    await flash(count ? "Vorlage gelöscht." : "Diese Vorlage gehört fest zu den Geburtstagsgrüßen und lässt sich nicht löschen.", count ? "success" : "error");
  });
  redirect("/nachrichten");
}
