import type { Metadata } from "next";
import { platformName } from "@/lib/platform";
import { WikiHeader } from "@/components/wiki/wiki-chrome";
import { SiteFooter } from "@/components/public/site-chrome";

export async function generateMetadata(): Promise<Metadata> {
  const name = `${platformName()} Hilfe`;
  return { title: { default: name, template: `%s · ${name}` }, robots: { index: true } };
}

export default function WikiLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site bg-paper text-ink flex min-h-dvh flex-col">
      <WikiHeader />
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
