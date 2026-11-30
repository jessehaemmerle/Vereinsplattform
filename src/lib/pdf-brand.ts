import "server-only";
import type { Club } from "@prisma/client";
import type { PdfBrand } from "@/lib/pdf";
import { buildTheme } from "@/lib/color";
import { readStoredFile, sniffImage } from "@/lib/storage";

/** Letterhead of a club for generated PDFs: brand colour and logo (if PNG/JPG). */
export async function clubPdfBrand(club: Club): Promise<PdfBrand> {
  const bytes = club.logoPath ? await readStoredFile(club.logoPath).catch(() => null) : null;
  const type = bytes ? sniffImage(bytes) : null;
  return {
    name: club.name,
    color: buildTheme(club.primaryColor, club.accentColor).light["--loden"],
    logo: bytes && (type === "png" || type === "jpg") ? { bytes: new Uint8Array(bytes), type } : null,
  };
}
