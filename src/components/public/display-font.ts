import { Bitter } from "next/font/google";

/**
 * Headline face of the public pages: a sturdy slab serif, like the lettering on a club's Festschrift or poster.
 * Lives in its own module so only the landing page preloads it, not every club page.
 */
export const displayFont = Bitter({ subsets: ["latin", "latin-ext"], variable: "--font-display", display: "swap" });
