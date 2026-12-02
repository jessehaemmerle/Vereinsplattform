import { db } from "@/lib/db";
import { buildCalendar } from "@/lib/ical";
import { getTenant } from "@/lib/tenant";
import { baseHostname } from "@/lib/hosts";
import { visibleEventsFor } from "@/lib/groups";

/**
 * Calendar feed. Two kinds of link lead here:
 *  - the club's link (for the board): every event released to members
 *  - a member's personal link: the same, minus events of groups the member is not in; it ends when the member leaves
 */
export async function GET(_: Request, ctx: { params: Promise<{ token: string }> }) {
  const token = (await ctx.params).token.replace(/\.ics$/, "");
  const tenant = await getTenant();
  const notFound = () => new Response("Nicht gefunden", { status: 404 });
  if (tenant.kind !== "club" || !tenant.club) return notFound();
  let club = await db.club.findUnique({ where: { calendarToken: token } });
  let own = {};
  if (!club) {
    const member = await db.member.findUnique({ where: { calendarToken: token }, include: { club: true } });
    if (!member || member.status === "AUSGETRETEN") return notFound();
    club = member.club;
    own = visibleEventsFor(club, member.id);
  }
  // a feed is only served on its own club's host
  if (tenant.club.id !== club.id || !club.modules.includes("EVENTS")) return notFound();
  const events = await db.event.findMany({
    where: { clubId: club.id, public: true, startsAt: { gte: new Date(Date.now() - 365 * 86_400_000) }, ...own },
    orderBy: { startsAt: "asc" },
  });
  return new Response(buildCalendar(club.name, events, `${club.slug}.${baseHostname()}`), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900" },
  });
}
