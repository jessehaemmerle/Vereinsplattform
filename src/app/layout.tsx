import type { Metadata } from "next";
import { headers } from "next/headers";
import { readFlash } from "@/lib/flash";
import { fontVariables } from "@/lib/fonts";
import { getTenant } from "@/lib/tenant";
import { assetUrl, brandCss } from "@/lib/branding";
import { FlashToast } from "@/components/flash";
import "./globals.css";
import { platformName } from "@/lib/platform";

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getTenant();
  const club = tenant.kind === "club" ? tenant.club : null;
  if (!club) {
    const name = tenant.kind === "admin" ? "Plattform-Verwaltung" : platformName();
    return { title: { default: name, template: `%s · ${name}` }, description: "Mitglieder, Finanzen, Termine und Dokumente deines Vereins an einem Ort." };
  }
  const icon = assetUrl(club, "favicon") ?? assetUrl(club, "logo");
  return {
    title: { default: club.name, template: `%s · ${club.name}` },
    description: `Mitgliederbereich und Verwaltung des ${club.name}`,
    icons: { ...(icon ? { icon } : {}), apple: "/api/app-icon?size=180" },
    // installable as an app on phones (home screen), with push notifications
    manifest: "/app.webmanifest",
    appleWebApp: { capable: true, title: club.name, statusBarStyle: "default" },
    robots: { index: false },
  };
}

const themeScript = `try{var t=localStorage.getItem("vp-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [flash, tenant, h] = await Promise.all([readFlash(), getTenant(), headers()]);
  const nonce = h.get("x-nonce") ?? undefined;
  const club = tenant.kind === "club" ? tenant.club : null;
  return (
    <html lang="de-AT" className={fontVariables} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
        {club && <style dangerouslySetInnerHTML={{ __html: brandCss(club) }} />}
      </head>
      <body className="min-h-dvh antialiased">
        {children}
        {flash && <FlashToast key={flash.raw} flash={flash} />}
      </body>
    </html>
  );
}
