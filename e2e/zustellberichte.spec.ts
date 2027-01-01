import { test } from "@playwright/test";
import { signLettermintBody } from "../src/lib/delivery-events";
import { testDb } from "./db";
import { ADMIN, ADMIN_STATE, CLUB, ROOT, expect, login } from "./helpers";

// Mails that come back after the mail provider took them: Lettermint reports them to a signed webhook, the line
// in the delivery log turns to "Nicht zustellbar". The summary mail to the sender is a background job
// (src/lib/delivery-reports.ts) and is not driven from here.
const db = testDb();
const slug = "musikverein-gruenbach";
const stamp = Date.now();
const secret = process.env.LETTERMINT_WEBHOOK_SECRET ?? "";
const hook = `${ROOT}/api/webhooks/lettermint`;
let clubId = "";
let groupId = "";

test.beforeAll(async () => {
  expect(secret, "LETTERMINT_WEBHOOK_SECRET must be set for the app and the tests").not.toBe("");
  clubId = (await db.club.findUniqueOrThrow({ where: { slug } })).id;
  const group = await db.group.create({ data: { clubId, name: `Rücklauf ${stamp}` } });
  groupId = group.id;
  for (const [firstName, email] of [
    ["Gerda", `gerda.r${stamp}@demo.at`],
    ["Kurt", `kurt.r${stamp}@demo.at`],
  ]) {
    const member = await db.member.create({ data: { clubId, firstName, lastName: `Rücklauf ${stamp}`, email } });
    await db.groupMember.create({ data: { groupId, memberId: member.id } });
  }
});
test.afterAll(async () => {
  await db.emailLog.deleteMany({ where: { clubId, subject: { contains: String(stamp) } } });
  await db.member.deleteMany({ where: { clubId, lastName: `Rücklauf ${stamp}` } });
  await db.group.deleteMany({ where: { id: groupId } });
  await db.$disconnect();
});

const bounce = (messageId: string, extra: Record<string, unknown> = {}) => ({
  id: `evt-${messageId}`,
  event: "message.hard_bounced",
  timestamp: new Date().toISOString(),
  data: {
    message_id: messageId,
    subject: "Probe",
    recipient: `kurt.r${stamp}@demo.at`,
    response: { status_code: 550, enhanced_status_code: "5.1.1", content: "5.1.1 The email account that you tried to reach does not exist." },
    metadata: {},
    ...extra,
  },
});

test("Rückläufer: Lettermint meldet eine unzustellbare Adresse, das Protokoll zeigt sie", async ({ page, request }) => {
  const send = (payload: unknown, header?: string | null) => {
    const body = JSON.stringify(payload);
    const signature = header === undefined ? signLettermintBody(body, secret) : header;
    return request.post(hook, { data: body, headers: { "content-type": "application/json", ...(signature ? { "x-lettermint-signature": signature } : {}) } });
  };

  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/nachrichten`);
  await page.getByLabel(new RegExp(`Rücklauf ${stamp} \\(2\\)`)).check();
  await page.getByLabel("Betreff").fill(`Rücklauf ${stamp}`);
  await page.getByLabel("Nachricht").fill("Hallo {{vorname}}, die Probe ist am Freitag.");
  await page.getByRole("button", { name: "Senden" }).click();
  await expect(page.getByText("Nachricht an 2 Mitglieder gesendet.")).toBeVisible();

  // the mailing knows who sent it: that person gets the summary
  const obfrau = await db.user.findFirstOrThrow({ where: { clubId, email: "obfrau@demo.at" } });
  const log = await db.emailLog.findFirstOrThrow({ where: { clubId, subject: `Rücklauf ${stamp}` }, include: { deliveries: true } });
  expect(log.senderId).toBe(obfrau.id);
  const kurt = log.deliveries.find((d) => d.name.startsWith("Kurt"))!;
  const gerda = log.deliveries.find((d) => d.name.startsWith("Gerda"))!;
  // the test server has no mail provider: give the line the id Lettermint would have answered with
  const messageId = `msg-${stamp}`;
  await db.emailDelivery.update({ where: { id: kurt.id }, data: { providerId: messageId } });

  // nothing is believed without a fitting signature
  expect((await send(bounce(messageId), null)).status()).toBe(401);
  expect((await send(bounce(messageId), signLettermintBody(JSON.stringify(bounce(messageId)), "whsec_falsch"))).status()).toBe(401);
  const stale = JSON.stringify(bounce(messageId));
  expect(
    (await request.post(hook, { data: stale, headers: { "x-lettermint-signature": signLettermintBody(stale, secret, Date.now() - 3_600_000) } })).status(),
  ).toBe(401);
  expect((await db.emailDelivery.findUniqueOrThrow({ where: { id: kurt.id } })).status).toBe("SENT");

  // events that are no failure, and failures of mails that are no mailing, are taken and change nothing
  expect(await (await send({ id: "t", event: "webhook.test", test: true, data: { message: "This is a test webhook delivery" } })).json()).toEqual({
    ok: true,
    result: "ignored",
  });
  expect(await (await send({ ...bounce(messageId), event: "message.delivered" })).json()).toEqual({ ok: true, result: "ignored" });
  expect(await (await send(bounce(`fremd-${stamp}`))).json()).toEqual({ ok: true, result: "unknown" });

  // the real thing, and the same delivery once more (Lettermint repeats after a timeout)
  expect(await (await send(bounce(messageId))).json()).toEqual({ ok: true, result: "recorded" });
  expect(await (await send(bounce(messageId))).json()).toEqual({ ok: true, result: "known" });

  await page.reload();
  const row = page.getByRole("row", { name: /Kurt Rücklauf/ });
  await expect(row.getByText("Nicht zustellbar")).toBeVisible();
  await expect(row.getByText(/Diese Adresse gibt es nicht\. Antwort des Mail-Servers: „550 5\.1\.1/)).toBeVisible();
  await expect(page.getByText("Eine E-Mail ist nicht angekommen.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Gerda Rücklauf/ }).getByText("Gesendet")).toBeVisible();

  const after = await db.emailLog.findUniqueOrThrow({ where: { id: log.id }, include: { deliveries: true } });
  expect([after.recipients, after.failed]).toEqual([1, 1]);
  // the mailing was finished when it went out, not when the mail came back
  expect(after.finishedAt).toEqual(log.finishedAt);
  const bounced = after.deliveries.find((d) => d.id === kurt.id)!;
  expect([bounced.status, !!bounced.bouncedAt, bounced.failureReportedAt]).toEqual(["FAILED", true, null]);

  // address corrected, sent again to this one person: a new mail, the old report no longer sticks to the line
  await db.member.update({ where: { id: kurt.memberId }, data: { email: `kurt.neu${stamp}@demo.at` } });
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Erneut senden" }).click();
  await expect(page.getByText("Nachricht an 2 Mitglieder gesendet.")).toBeVisible();
  const again = await db.emailDelivery.findUniqueOrThrow({ where: { id: kurt.id } });
  expect([again.status, again.email, again.bouncedAt, again.providerId, again.attempts]).toEqual(["SENT", `kurt.neu${stamp}@demo.at`, null, null, 2]);
  // a late repeat of the report about the first mail does not touch the second
  expect(await (await send(bounce(messageId))).json()).toEqual({ ok: true, result: "unknown" });

  // a report that is faster than the note of the provider's id: the metadata sent along names line and attempt
  await db.emailDelivery.update({ where: { id: gerda.id }, data: { status: "SENDING" } });
  expect(await (await send(bounce(`früh-${stamp}`, { metadata: { delivery: gerda.id, attempt: "7" } }))).json()).toEqual({ ok: true, result: "unknown" });
  expect(await (await send(bounce(`früh-${stamp}`, { metadata: { delivery: gerda.id, attempt: "1" } }))).json()).toEqual({ ok: true, result: "recorded" });
  const early = await db.emailDelivery.findUniqueOrThrow({ where: { id: gerda.id } });
  expect([early.status, early.providerId, !!early.bouncedAt]).toEqual(["FAILED", `früh-${stamp}`, true]);
});

test.describe("Plattform-Verwaltung", () => {
  test.use({ storageState: ADMIN_STATE });
  test("zeigt, ob Zustellberichte eingerichtet sind", async ({ page }) => {
    await page.goto(`${ADMIN}/admin/rechtliches`);
    // the test server sends no mail through Lettermint
    await expect(page.getByTestId("delivery-reports")).toContainText("Zustellberichte gibt es beim Versand über Lettermint");
  });
});
