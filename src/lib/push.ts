import "server-only";
import * as webpush from "web-push";
import { db } from "@/lib/db";
import { open, seal } from "@/lib/secret-box";
import { rootUrl } from "@/lib/hosts";

export type PushMessage = { title: string; body: string; url?: string; tag?: string };

/**
 * Hosts of the browsers' push services. The server POSTs to whatever endpoint a browser hands over,
 * so only these are accepted – otherwise a login could make the server call internal addresses (SSRF).
 */
const PUSH_HOST_SUFFIXES = [".googleapis.com", ".mozilla.com", ".mozaws.net", ".push.apple.com", ".notify.windows.com"];

export function isPushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && PUSH_HOST_SUFFIXES.some((s) => url.hostname.endsWith(s));
  } catch {
    return false;
  }
}

let cached: { publicKey: string; privateKey: string } | null = null;

/** VAPID keys: from the environment, otherwise generated once and kept (private key sealed) in the database. */
export async function vapidKeys() {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return cached;
  }
  await db.platformSettings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });
  let settings = await db.platformSettings.findUniqueOrThrow({ where: { id: "default" } });
  if (!settings.vapidPublicKey || !settings.vapidPrivateKeyEnc) {
    const keys = webpush.generateVAPIDKeys();
    // only the first of two concurrent requests stores its pair
    await db.platformSettings.updateMany({
      where: { id: "default", vapidPublicKey: null },
      data: { vapidPublicKey: keys.publicKey, vapidPrivateKeyEnc: seal(keys.privateKey) },
    });
    settings = await db.platformSettings.findUniqueOrThrow({ where: { id: "default" } });
  }
  cached = { publicKey: settings.vapidPublicKey!, privateKey: open(settings.vapidPrivateKeyEnc!) };
  return cached;
}

async function subject() {
  const settings = await db.platformSettings.findUnique({ where: { id: "default" }, select: { contactEmail: true, email: true } });
  const mail = settings?.contactEmail ?? settings?.email ?? process.env.DEFAULT_ADMIN_EMAIL;
  return mail ? `mailto:${mail}` : rootUrl("/");
}

/** Sends a notification to every device of these users. Dead subscriptions (unsubscribed, expired) are removed. */
export async function pushToUsers(userIds: string[], message: PushMessage) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return { sent: 0, removed: 0 };
  const subs = await db.pushSubscription.findMany({ where: { userId: { in: ids } } });
  if (!subs.length) return { sent: 0, removed: 0 };
  const keys = await vapidKeys();
  const options = { vapidDetails: { subject: await subject(), ...keys }, TTL: 24 * 3600, timeout: 10_000 };
  const payload = JSON.stringify({ title: message.title.slice(0, 120), body: message.body.slice(0, 300), url: message.url ?? "/", tag: message.tag });
  let sent = 0;
  const dead: string[] = [];
  const ok: string[] = [];
  // a few at a time: clubs have hundreds of devices at most
  for (let i = 0; i < subs.length; i += 10) {
    await Promise.all(
      subs.slice(i, i + 10).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, options);
          sent++;
          ok.push(s.id);
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) dead.push(s.id);
          else console.warn("[push] Zustellung fehlgeschlagen", status ?? (e as Error).message);
        }
      }),
    );
  }
  if (dead.length) await db.pushSubscription.deleteMany({ where: { id: { in: dead } } });
  if (ok.length) await db.pushSubscription.updateMany({ where: { id: { in: ok } }, data: { lastSuccessAt: new Date() } });
  return { sent, removed: dead.length };
}

/** Same for members: only those with a login receive anything. */
export async function pushToMembers(memberIds: string[], message: PushMessage) {
  if (!memberIds.length) return { sent: 0, removed: 0 };
  const members = await db.member.findMany({
    where: { id: { in: memberIds }, userId: { not: null }, status: { not: "AUSGETRETEN" } },
    select: { userId: true },
  });
  return pushToUsers(
    members.map((m) => m.userId!),
    message,
  );
}

/** Never lets a push problem break the action that triggered it. */
export async function safePush(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (e) {
    console.error("[push] fehlgeschlagen", e);
  }
}
