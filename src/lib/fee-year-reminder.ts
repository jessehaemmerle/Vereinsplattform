import "server-only";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { mailBrand } from "@/lib/branding";
import { currentFeeYear, feeDueWhere, feeYearOverdue } from "@/lib/fee-year";
import { viennaYear } from "@/lib/format";
import { clubUrl } from "@/lib/hosts";
import { activeLicense } from "@/lib/license";
import { trySendMail } from "@/lib/mail";
import { STAFF_ROLES, can } from "@/lib/permissions";
import { pushToUsers } from "@/lib/push";

/** Roles that book fees and can close the fee year. */
const FEE_ROLES = STAFF_ROLES.filter((r) => can(r, "fees:write"));

/**
 * The fee year does not change by itself. Two weeks into the new calendar year, the people who book the fees
 * get one e-mail (and a push message) per club if the old fee year is still running. Idempotent: the club
 * remembers the calendar year it was reminded in, so running this as often as wanted sends nothing twice.
 */
export async function sendFeeYearReminders(now = new Date()) {
  const calendarYear = viennaYear(now);
  const clubs = await db.club.findMany({
    where: { modules: { has: "MITGLIEDER" }, OR: [{ feeYearReminded: null }, { feeYearReminded: { lt: calendarYear } }] },
  });
  let sent = 0;
  for (const club of clubs) {
    if (!feeYearOverdue(club, now)) continue;
    // a club that collects no fees has nothing to close
    if (!(await db.member.count({ where: feeDueWhere(club.id) }))) continue;
    if (!(await activeLicense(club.id))) continue;
    // claim first, so two instances (or two runs) never mail twice
    const { count } = await db.club.updateMany({
      where: { id: club.id, OR: [{ feeYearReminded: null }, { feeYearReminded: { lt: calendarYear } }] },
      data: { feeYearReminded: calendarYear },
    });
    if (!count) continue;

    const year = currentFeeYear(club);
    const users = await db.user.findMany({
      where: { clubId: club.id, role: { in: FEE_ROLES }, passwordHash: { not: null } },
      select: { id: true, name: true, email: true, emailNotifications: true },
    });
    const link = clubUrl(club.slug, "/mitglieder");
    for (const user of users.filter((u) => u.emailNotifications)) {
      const ok = await trySendMail({
        to: user.email,
        subject: `Beitragsjahr ${year} läuft noch`,
        text:
          `Hallo ${user.name},\n\n` +
          `bei ${club.name} läuft noch das Beitragsjahr ${year}, obwohl schon ${calendarYear} ist. Das Beitragsjahr wechselt nicht von selbst, ` +
          `damit Zahlungen, die noch für ${year} eingehen, richtig gebucht werden können.\n\n` +
          `Sind alle Beiträge für ${year} gebucht, schließe das Jahr unter „Mitglieder“ ab („${year} abschließen, ${year + 1} beginnen“):\n${link}\n\n` +
          `Danach stehen alle Beiträge für ${year + 1} auf offen. Die Zahlungen von ${year} bleiben im Kassabuch.\n\n` +
          `Diese Erinnerung kommt heuer nur dieses eine Mal.`,
        brand: mailBrand(club),
      });
      if (ok) sent++;
    }
    await pushToUsers(
      users.map((u) => u.id),
      {
        title: `Beitragsjahr ${year} läuft noch`,
        body: `Sind alle Beiträge für ${year} gebucht? Dann das Jahr abschließen.`,
        url: "/mitglieder",
        tag: `fee-year-${calendarYear}`,
      },
    ).catch((e) => console.warn("[reminders] Push zum Beitragsjahr fehlgeschlagen", e));
    await logActivity({ clubId: club.id, action: "fee_year_reminded", detail: String(year) });
  }
  return sent;
}
