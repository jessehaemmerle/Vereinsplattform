import { Manrope } from "next/font/google";

/**
 * Headline face of the public pages. Lives in its own module so only those pages preload it,
 * not every club page.
 */
export const displayFont = Manrope({ subsets: ["latin", "latin-ext"], variable: "--font-display", display: "swap" });
