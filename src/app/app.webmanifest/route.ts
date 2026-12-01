import { getTenant } from "@/lib/tenant";
import { buildTheme } from "@/lib/color";

/** Web app manifest of the club addressed by the host: installs the member area as an app on phones. */
export async function GET() {
  const tenant = await getTenant();
  const club = tenant.kind === "club" ? tenant.club : null;
  if (!club) return new Response(null, { status: 404 });
  const theme = buildTheme(club.primaryColor, club.accentColor);
  const manifest = {
    id: "/",
    name: club.name,
    short_name:
      club.name.length > 14
        ? club.name
            .split(/\s+/)
            .filter((w) => w.length > 2)
            .slice(-1)[0]
            ?.slice(0, 14) || club.name.slice(0, 14)
        : club.name,
    description: `Mitgliederbereich des ${club.name}`,
    lang: "de-AT",
    start_url: "/login",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: theme.light["--rail"],
    icons: [
      { src: "/api/app-icon?size=192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/api/app-icon?size=512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/api/app-icon?size=512&maskable=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
