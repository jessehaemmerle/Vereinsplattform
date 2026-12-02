import "server-only";
import { readFile } from "node:fs/promises";
import { db } from "@/lib/db";
import { sendMail } from "@/lib/mail";
import { adminUrl } from "@/lib/hosts";

export type BackupStatus = {
  ok: boolean;
  finishedAt: string;
  lastSuccessAt: string;
  name: string;
  message: string;
  dbBytes: number;
  uploadsBytes: number;
  clubs: number;
  members: number;
  offsite: "ok" | "off" | "failed";
};

export type BackupHealth = { state: "ok" | "failed" | "stale" | "missing" | "unconfigured"; status: BackupStatus | null; message: string };

/** A daily backup is overdue after this long (a day plus a margin for a slow run). */
export const STALE_AFTER_MS = 27 * 3_600_000;

export async function readBackupStatus(): Promise<BackupStatus | null> {
  const file = process.env.BACKUP_STATUS_FILE;
  if (!file) return null;
  try {
    return JSON.parse(await readFile(file, "utf8")) as BackupStatus;
  } catch {
    return null;
  }
}

/** How the backup is doing, in words for the platform admin. */
export function backupHealth(status: BackupStatus | null, configured: boolean, now = new Date()): BackupHealth {
  if (!configured)
    return { state: "unconfigured", status, message: "Die automatische Datensicherung ist nicht eingerichtet (Dienst „backup“ in docker-compose.yml)." };
  if (!status) return { state: "missing", status, message: "Es gibt noch keine Datensicherung. Läuft der Dienst „backup“?" };
  const last = status.lastSuccessAt ? new Date(status.lastSuccessAt) : null;
  if (!status.ok) return { state: "failed", status, message: `Die letzte Datensicherung ist fehlgeschlagen: ${status.message || "unbekannter Fehler"}.` };
  if (!last || now.getTime() - last.getTime() > STALE_AFTER_MS)
    return { state: "stale", status, message: "Die letzte erfolgreiche Datensicherung ist älter als einen Tag." };
  return {
    state: "ok",
    status,
    message:
      status.offsite === "ok"
        ? "Datensicherung aktuell, Kopie am zweiten Ort vorhanden."
        : "Datensicherung aktuell, aber nur auf diesem Server – richte eine Kopie an einem zweiten Ort ein.",
  };
}

/** E-mails the platform admins when the backup is missing or failing, at most once every 20 hours. */
export async function checkBackups(now = new Date()) {
  const health = backupHealth(await readBackupStatus(), !!process.env.BACKUP_STATUS_FILE, now);
  if (health.state === "ok" || health.state === "unconfigured") return;
  // a fresh installation gets a day to make its first backup
  // (no club yet = brand new: the backup container has not even had time for its first run)
  const firstStart = await db.club.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  if (health.state === "missing" && (!firstStart || now.getTime() - firstStart.createdAt.getTime() < STALE_AFTER_MS)) return;
  const settings = await db.platformSettings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });
  if (settings.backupAlertAt && now.getTime() - settings.backupAlertAt.getTime() < 20 * 3_600_000) return;
  const admins = await db.user.findMany({ where: { isPlatformAdmin: true }, select: { email: true } });
  for (const { email } of admins) {
    await sendMail({
      to: email,
      subject: "Datensicherung: bitte prüfen",
      text: `${health.message}\n\nStatus in der Plattform-Verwaltung:\n${adminUrl("/admin")}\n\nLog des Dienstes: docker compose logs --tail 50 backup`,
    }).catch((e) => console.error("[backup] Warn-E-Mail fehlgeschlagen", e));
  }
  await db.platformSettings.update({ where: { id: "default" }, data: { backupAlertAt: now } });
}
