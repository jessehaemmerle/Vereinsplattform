"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireClubUser } from "@/lib/auth";
import { isPushEndpoint, pushToUsers, vapidKeys } from "@/lib/push";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

export async function pushPublicKey() {
  await requireClubUser();
  return (await vapidKeys()).publicKey;
}

/** Stores the browser's push subscription for the signed-in user (one row per device). */
export async function savePushSubscription(input: unknown, userAgent: string) {
  const user = await requireClubUser();
  if (user.impersonating) return { error: "Im Vereins-Modus nicht möglich." };
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success || !isPushEndpoint(parsed.data.endpoint)) return { error: "Dieser Browser liefert keine gültige Push-Adresse." };
  const { endpoint, keys } = parsed.data;
  const data = { userId: user.id, p256dh: keys.p256dh, auth: keys.auth, userAgent: userAgent.slice(0, 200) };
  await db.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
  // at most 10 devices per person: the oldest go
  const all = await db.pushSubscription.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (all.length > 10) await db.pushSubscription.deleteMany({ where: { id: { in: all.slice(10).map((s) => s.id) } } });
  return { ok: true };
}

export async function deletePushSubscription(endpoint: string) {
  const user = await requireClubUser();
  await db.pushSubscription.deleteMany({ where: { endpoint: String(endpoint), userId: user.id } });
  return { ok: true };
}

export async function sendTestPush() {
  const user = await requireClubUser();
  const { sent } = await pushToUsers([user.id], {
    title: user.club.name,
    body: "So sehen Benachrichtigungen vom Verein aus.",
    url: user.member ? "/mein-bereich" : "/dashboard",
    tag: "test",
  });
  return sent ? { ok: true } : { error: "Keine Benachrichtigung zugestellt. Prüfe die Einstellungen für Mitteilungen auf diesem Gerät." };
}
