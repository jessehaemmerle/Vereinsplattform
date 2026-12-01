import "server-only";
import type { ClubFeature, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hasFeature } from "@/lib/features";

type ClubLike = { id: string; features: ClubFeature[] };

/** Groups of a club for selects and filters; empty while the feature is off. */
export async function groupOptions(club: ClubLike) {
  if (!hasFeature(club, "GRUPPEN")) return [];
  return db.group.findMany({ where: { clubId: club.id }, orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { members: true } } } });
}

/** Restricts a member query to the chosen groups (only ids of this club count). */
export async function inGroups(club: ClubLike, groupIds: string[]): Promise<Prisma.MemberWhereInput> {
  if (!groupIds.length || !hasFeature(club, "GRUPPEN")) return {};
  const valid = await db.group.findMany({ where: { clubId: club.id, id: { in: groupIds } }, select: { id: true } });
  return { groups: { some: { groupId: { in: valid.map((g) => g.id) } } } };
}

/**
 * Events a member sees: everything for the whole club, plus events of the groups they belong to.
 * While the feature is off, group events are shown to everyone (nothing disappears when it is switched off).
 */
export function visibleEventsFor(club: ClubLike, memberId: string): Prisma.EventWhereInput {
  if (!hasFeature(club, "GRUPPEN")) return {};
  return { OR: [{ groupId: null }, { group: { members: { some: { memberId } } } }] };
}
