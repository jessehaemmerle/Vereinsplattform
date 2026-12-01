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
