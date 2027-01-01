import { failureFromEvent, verifyLettermintSignature } from "@/lib/delivery-events";
import { recordDeliveryFailure } from "@/lib/delivery-reports";
import { deliveryReportSecret } from "@/lib/mail";

/** Events are a few kilobytes; anything much larger is not from the mail provider. */
const MAX_BYTES = 256 * 1024;

/**
 * Delivery reports of Lettermint: mails that bounced, were given up or were not sent to a blocked address.
 * Open to the internet, so nothing is believed before the signature fits. Answers: 2xx = taken (also for events
 * that are of no interest here), 401 = not from Lettermint (not tried again), 5xx = try again later.
 */
export async function POST(request: Request) {
  const secret = deliveryReportSecret();
  // Lettermint tries again for hours: reports are not lost while the secret is being set up
  if (!secret) return Response.json({ error: "not_configured" }, { status: 503 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return Response.json({ error: "too_large" }, { status: 413 });
  const raw = await request.text();
  if (raw.length > MAX_BYTES) return Response.json({ error: "too_large" }, { status: 413 });
  const check = verifyLettermintSignature(raw, request.headers.get("x-lettermint-signature"), secret);
  if (!check.ok) return Response.json({ error: `signature_${check.reason}` }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const failure = failureFromEvent(payload);
  if (!failure) return Response.json({ ok: true, result: "ignored" });
  try {
    return Response.json({ ok: true, result: await recordDeliveryFailure(failure) });
  } catch (error) {
    console.error("[mail] Zustellbericht konnte nicht verarbeitet werden", error);
    return Response.json({ error: "try_again" }, { status: 500 });
  }
}
