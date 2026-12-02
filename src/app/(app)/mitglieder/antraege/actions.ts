"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { zf } from "@/lib/form";
import { assertMemberCapacity } from "@/lib/license";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { trySendMail } from "@/lib/mail";
import { mailBrand } from "@/lib/branding";
import { clubUrl } from "@/lib/hosts";
import { viennaDay } from "@/lib/format";
import { mandateReference } from "@/lib/sepa";

/** Turns an application into a member (with the SEPA mandate given in the form) and deletes the application. */
export async function acceptApplication(formData: FormData) {
  let memberId: string | null = null;
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER", "BEITRITT");
    const app = await db.membershipApplication.findFirst({ where: { id: String(formData.get("id")), clubId: user.clubId }, include: { feeCategory: true } });
    if (!app) return;
    const known = await db.member.findFirst({ where: { clubId: user.clubId, email: app.email } });
    if (known?.status === "AUSGETRETEN") {
      // a former member applies again: the old record (history, payments) is taken up again instead of a second one
      await flash(
        `${known.firstName} ${known.lastName} war schon einmal Mitglied. Stelle in der Mitgliederliste den Status wieder auf „Aktiv“ und lösche dann den Antrag.`,
        "error",
      );
      return;
    }
    if (known) {
      await flash(`Es gibt schon ein Mitglied mit ${app.email}. Lösche den Antrag oder ändere zuerst die Adresse des bestehenden Mitglieds.`, "error");
      return;
    }
    await assertMemberCapacity(user.clubId);
    const { createdAt, feeCategory, sepaIban, sepaBic, sepaHolder } = app;
    // the mandate given in the form is only valid while the club can collect at all
    const mandateDropped = !!sepaIban && !user.club.creditorId;
    let member;
    try {
      member = await db.$transaction(async (tx) => {
        const created = await tx.member.create({
          data: {
            clubId: user.clubId,
            firstName: app.firstName,
            lastName: app.lastName,
            email: app.email,
            phone: app.phone,
            birthday: app.birthday,
            street: app.street,
            zip: app.zip,
            city: app.city,
            notes:
              [app.message && `Aus dem Beitrittsantrag: ${app.message}`, mandateDropped && `Im Antrag angegebene IBAN für Lastschrift: ${sepaIban}`]
                .filter(Boolean)
                .join("\n") || null,
            status: "AKTIV",
            joinedAt: viennaDay(),
            fee: feeCategory?.amount ?? 0,
            feeCategoryId: feeCategory?.id ?? null,
          },
        });
        if (sepaIban && user.club.creditorId) {
          await tx.member.update({
            where: { id: created.id },
            data: {
              sepaIban,
              sepaBic,
              sepaHolder,
              sepaMandateRef: mandateReference(created.id),
              sepaMandateDate: viennaDay(createdAt),
              sepaMandateOnline: true,
            },
          });
        }
        await tx.membershipApplication.delete({ where: { id: app.id } });
        return created;
      });
    } catch (e) {
      // a second click, or the member was added by hand in the meantime
      if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2002" || e.code === "P2025")) {
        await flash(`${app.firstName} ${app.lastName} wurde inzwischen schon aufgenommen oder der Antrag ist nicht mehr offen.`, "error");
        return;
      }
      throw e;
    }
    memberId = member.id;
    await logActivity({ clubId: user.clubId, userId: user.id, action: "application_accepted", detail: `${app.firstName} ${app.lastName}` });
    let note = "";
    if (formData.get("welcome") === "on") {
      const sent = await trySendMail({
        to: app.email,
        subject: `Willkommen beim ${user.club.name}`,
        text: `Hallo ${app.firstName},\n\nschön, dass du dabei bist: Der Vorstand hat deinen Antrag angenommen. Du bist ab heute Mitglied beim ${user.club.name}.\n\nIm Mitgliederbereich siehst du Termine, Dokumente und deinen Beitrag. Den Zugang forderst du hier an:\n${clubUrl(user.club.slug, "/registrieren")}`,
        replyTo: user.club.email ?? user.email,
        brand: mailBrand(user.club),
      });
      note = sent ? " Willkommens-E-Mail gesendet." : " Die Willkommens-E-Mail konnte nicht gesendet werden.";
    }
    await flash(
      `${app.firstName} ${app.lastName} ist jetzt Mitglied.${note}${mandateDropped ? " Das Lastschrift-Mandat wurde nicht übernommen, weil keine Gläubiger-ID hinterlegt ist. Die IBAN steht in der Notiz." : ""}`,
      mandateDropped ? "error" : "success",
    );
  });
  revalidatePath("/mitglieder");
  redirect(memberId ? `/mitglieder/${memberId}` : "/mitglieder/antraege");
}

/** Declines (or just deletes, e.g. spam) an application; the applicant can be told why. */
export async function rejectApplication(formData: FormData) {
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER", "BEITRITT");
    const app = await db.membershipApplication.findFirst({ where: { id: String(formData.get("id")), clubId: user.clubId } });
    if (!app) return;
    await db.membershipApplication.delete({ where: { id: app.id } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "application_rejected", detail: `${app.firstName} ${app.lastName}` });
    const reason = zf.optText(2000).safeParse(formData.get("reason"));
    if (formData.get("notify") === "on") {
      await trySendMail({
        to: app.email,
        subject: `Dein Beitrittsantrag beim ${user.club.name}`,
        text: `Hallo ${app.firstName},\n\nleider können wir deinen Antrag auf Mitgliedschaft nicht annehmen.${reason.success && reason.data ? `\n\n${reason.data}` : ""}\n\nBei Fragen antworte einfach auf diese E-Mail.`,
        replyTo: user.club.email ?? user.email,
        brand: mailBrand(user.club),
      });
      await flash("Antrag abgelehnt und gelöscht, die Person wurde informiert.");
    } else await flash("Antrag gelöscht.");
  });
  revalidatePath("/mitglieder/antraege");
  redirect("/mitglieder/antraege");
}
