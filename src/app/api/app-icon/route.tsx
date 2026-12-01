import { ImageResponse } from "next/og";
import { getTenant } from "@/lib/tenant";
import { buildTheme } from "@/lib/color";
import { readStoredFile, sniffImage } from "@/lib/storage";

const SIZES = new Set([96, 180, 192, 512]);

function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(der|die|das|des|und|von|für)$/i.test(w));
  return ((words[0]?.[0] ?? name[0] ?? "V") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

/**
 * App icon of the club (home screen, notifications): its logo on white if it is a PNG or JPEG,
 * otherwise its initials on the brand colour. Maskable icons keep the content inside the safe zone.
 */
export async function GET(req: Request) {
  const tenant = await getTenant();
  const club = tenant.kind === "club" ? tenant.club : null;
  if (!club) return new Response(null, { status: 404 });
  const params = new URL(req.url).searchParams;
  const size = SIZES.has(Number(params.get("size"))) ? Number(params.get("size")) : 192;
  const maskable = params.get("maskable") === "1";
  const theme = buildTheme(club.primaryColor, club.accentColor).light;

  let logo: string | null = null;
  const path = club.logoPath ?? club.faviconPath;
  if (path) {
    const bytes = await readStoredFile(path).catch(() => null);
    const type = bytes ? sniffImage(new Uint8Array(bytes)) : null;
    // huge photos as logos would make every icon request slow: those fall back to the initials
    if (bytes && bytes.length < 1_500_000 && (type === "png" || type === "jpg"))
      logo = `data:image/${type === "jpg" ? "jpeg" : "png"};base64,${Buffer.from(bytes).toString("base64")}`;
  }
  const inner = Math.round(size * (maskable ? 0.6 : 0.78));

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: logo ? "#ffffff" : theme["--loden"],
        borderRadius: maskable ? 0 : size * 0.18,
      }}
    >
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} width={inner} height={inner} style={{ objectFit: "contain" }} alt="" />
      ) : (
        <span style={{ color: "#ffffff", fontSize: inner * 0.5, fontWeight: 700, letterSpacing: -inner * 0.01 }}>{initials(club.name)}</span>
      )}
    </div>,
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
