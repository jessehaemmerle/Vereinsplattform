import "server-only";
import { db } from "@/lib/db";

const DAY = 24 * 3_600_000;

/**
 * Removes rows nobody can use any more: expired sessions, and one-time links (password, invitation, "Als Verein
 * einloggen") a week after they ran out. Without it these tables only ever grow. Returns how many rows went.
 */
export async function cleanupExpired(now = new Date()): Promise<number> {
  const stale = new Date(now.getTime() - 7 * DAY);
  const [sessions, tokens, tickets] = await db.$transaction([
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.token.deleteMany({ where: { expiresAt: { lt: stale } } }),
    db.impersonationTicket.deleteMany({ where: { expiresAt: { lt: stale } } }),
  ]);
  return sessions.count + tokens.count + tickets.count;
}
