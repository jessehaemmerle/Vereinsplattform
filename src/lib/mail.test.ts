import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { fromHeader, renderHtml } = await import("./mail");

const brand = {
  name: "SV <Grün>",
  senderName: 'SV "Grün"\r\nBcc: x',
  color: "#123456",
  logoUrl: "https://sv.example.at/api/branding/logo?v=1",
  footer: "Vereinsweg 1",
  replyTo: null,
};

describe("branded mail", () => {
  it("uses the club name with the platform address and strips header injection", () => {
    process.env.SMTP_FROM = "Vereinsplattform <noreply@plattform.at>";
    expect(fromHeader(brand)).toBe('"SV GrünBcc: x" <noreply@plattform.at>');
    expect(fromHeader(null)).toBe("Vereinsplattform <noreply@plattform.at>");
  });
  it("escapes club-controlled text and shows the platform hint", () => {
    const html = renderHtml("Hallo <b>\nhttps://x.at/a", brand);
    expect(html).toContain("SV &lt;Grün&gt;");
    expect(html).toContain("background:#123456");
    expect(html).toContain("Hallo &lt;b&gt;");
    expect(html).toContain("powered by Vereinsplattform");
  });
  it("ignores an invalid colour", () => {
    expect(renderHtml("x", { ...brand, color: "red;background:url(x)" })).toContain("background:#2e5a44");
  });
});

describe("describeMailError", async () => {
  const { describeMailError } = await import("./mail");
  it("explains common SMTP problems in plain words", () => {
    expect(describeMailError({ code: "ESOCKET", message: "connect ECONNREFUSED 127.0.0.1:2599" })).toContain("lehnt die Verbindung ab");
    expect(describeMailError({ code: "EDNS", message: "getaddrinfo ENOTFOUND smtp.x" })).toContain("nicht gefunden");
    expect(describeMailError({ code: "EAUTH", responseCode: 535 })).toContain("SMTP_USER");
    expect(describeMailError({ code: "ESOCKET", message: "Greeting never received" })).toContain("Keine Antwort");
  });
});

describe("mail server that never answers", () => {
  /** Fresh module per case: the transporter is created once per process. */
  async function verifyAgainst(port: number, secure: boolean) {
    vi.resetModules();
    Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_SECURE: String(secure), SMTP_TIMEOUT_SECONDS: "1" });
    const { verifyMailSetup } = await import("./mail");
    const started = Date.now();
    const result = await verifyMailSetup();
    return { ...result, ms: Date.now() - started };
  }

  async function server(onConnection: (socket: import("node:net").Socket) => void) {
    const net = await import("node:net");
    const srv = net.createServer(onConnection);
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    return { srv, port: (srv.address() as import("node:net").AddressInfo).port };
  }

  afterEach(() => {
    for (const key of ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_TIMEOUT_SECONDS"]) delete process.env[key];
  });

  it("gives up after the timeout instead of hanging (e.g. port 465 without SMTP_SECURE)", async () => {
    const sockets: import("node:net").Socket[] = [];
    const { srv, port } = await server((s) => sockets.push(s)); // accepts, never greets
    const result = await verifyAgainst(port, false);
    sockets.forEach((s) => s.destroy());
    srv.close();
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Keine Antwort vom Mailserver");
    expect(result.ms).toBeLessThan(5000);
  });

  it("names the encryption when SMTP_SECURE=true meets a plain SMTP port", async () => {
    const { srv, port } = await server((s) => s.write("220 mail.example ESMTP\r\n"));
    const result = await verifyAgainst(port, true);
    srv.close();
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Verschlüsselung passt nicht zum Port");
  });
});

describe("smtpConfigHint", async () => {
  const { smtpConfigHint } = await import("./mail");
  it("spots port and encryption that do not belong together", () => {
    expect(smtpConfigHint(465, false)).toContain("SMTP_SECURE=true");
    expect(smtpConfigHint(587, true)).toContain("SMTP_SECURE=false");
    expect(smtpConfigHint(25, false)).toContain("Port 25");
    expect(smtpConfigHint(587, false)).toBe("");
    expect(smtpConfigHint(465, true)).toBe("");
  });
});

describe("Lettermint API (for hosters that block SMTP ports)", () => {
  type Seen = { method?: string; url?: string; token?: string; body?: Record<string, unknown> };

  /** A stand-in for api.lettermint.co that records the request and answers with the given status. */
  async function fakeApi(status: number, answer: object | string) {
    const http = await import("node:http");
    const seen: Seen = {};
    const srv = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        Object.assign(seen, { method: req.method, url: req.url, token: req.headers["x-lettermint-token"], body: raw ? JSON.parse(raw) : undefined });
        res.writeHead(status, { "content-type": typeof answer === "string" ? "text/html" : "application/json" });
        res.end(typeof answer === "string" ? answer : JSON.stringify(answer));
      });
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = (srv.address() as import("node:net").AddressInfo).port;
    vi.resetModules();
    Object.assign(process.env, {
      LETTERMINT_API_TOKEN: "test-token",
      LETTERMINT_API_URL: `http://127.0.0.1:${port}/v1`,
      MAIL_FROM: "Vereinsplattform <noreply@plattform.at>",
      SMTP_HOST: "smtp.should-not-be-used.invalid",
    });
    return { srv, seen, mail: await import("./mail") };
  }

  afterEach(() => {
    for (const key of ["LETTERMINT_API_TOKEN", "LETTERMINT_API_URL", "MAIL_FROM", "SMTP_HOST"]) delete process.env[key];
  });

  it("sends through the API with the club's sender name, reply-to and attachments", async () => {
    const { srv, seen, mail } = await fakeApi(202, { message_id: "m1", status: "pending" });
    await mail.sendMail({
      to: "anna@example.org",
      subject: "Rechnung RE-2026-0001",
      text: "Hallo Anna",
      replyTo: "kassier@verein.at",
      brand: { name: "SV Tal", senderName: "SV Tal", color: "#123456", logoUrl: null, footer: "Talweg 1", replyTo: null },
      attachments: [{ filename: "rechnung.pdf", content: Buffer.from("%PDF-1.7"), contentType: "application/pdf" }],
    });
    srv.close();
    expect(seen.method).toBe("POST");
    expect(seen.url).toBe("/v1/send");
    expect(seen.token).toBe("test-token");
    expect(seen.body).toMatchObject({
      from: '"SV Tal" <noreply@plattform.at>',
      to: ["anna@example.org"],
      subject: "Rechnung RE-2026-0001",
      reply_to: ["kassier@verein.at"],
      attachments: [{ filename: "rechnung.pdf", content: Buffer.from("%PDF-1.7").toString("base64"), content_type: "application/pdf" }],
    });
    expect(seen.body?.text).toContain("Talweg 1");
    expect(seen.body?.html).toContain("Hallo Anna");
  });

  it("checks the token with /ping", async () => {
    const { srv, seen, mail } = await fakeApi(200, "pong");
    const result = await mail.verifyMailSetup();
    srv.close();
    expect(seen.url).toBe("/v1/ping");
    expect(result).toEqual({ ok: true, message: "Verbindung zu Lettermint funktioniert." });
  });

  it("explains a wrong token and an unverified sender in plain words", async () => {
    const bad = await fakeApi(401, { message: "The project API token is missing or invalid." });
    const result = await bad.mail.verifyMailSetup();
    bad.srv.close();
    expect(result.message).toContain("LETTERMINT_API_TOKEN prüfen");

    const rejected = await fakeApi(422, { message: "The given data was invalid.", errors: { from: ["The sender domain is not verified."] } });
    const error = await rejected.mail.sendMail({ to: "a@example.org", subject: "x", text: "Hallo" }).catch((e) => e);
    rejected.srv.close();
    expect(rejected.mail.describeMailError(error)).toContain("The sender domain is not verified.");
    expect(rejected.mail.describeMailError(error)).toContain("Absenderadresse");
  });
});
