import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { platformName } from "@/lib/platform";

export type Column = { header: string; width: number; align?: "left" | "right" };
export type Section = { title?: string; columns: Column[]; rows: string[][]; footer?: string[] };

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;
const INK = rgb(0.11, 0.15, 0.13);
const MUTED = rgb(0.42, 0.47, 0.44);
const ACCENT = rgb(0.18, 0.35, 0.27);

/** Characters the standard PDF fonts (WinAnsi) lack, mapped to the closest one they have. */
const REPLACEMENTS: Record<string, string> = {
  "\u2212": "-", // minus sign (used for expenses)
  "\u2010": "-",
  "\u2011": "-",
  "\u2012": "–",
  "\u2009": " ",
  "\u202f": " ",
  "\u2007": " ",
};

/** Makes text encodable in WinAnsi: known look-alikes are substituted, anything else becomes "?". */
export function safe(text: string) {
  return text.replace(/[\u2212\u2010-\u2012\u2009\u202f\u2007]/g, (c) => REPLACEMENTS[c]).replace(/[^\x20-\x7E\u00A0-\u00FF€–—„“”‚‘’…]/gu, "?");
}

function truncate(text: string, font: PDFFont, size: number, width: number) {
  let t = safe(text);
  if (font.widthOfTextAtSize(t, size) <= width) return t;
  while (t.length > 1 && font.widthOfTextAtSize(t + "…", size) > width) t = t.slice(0, -1);
  return t + "…";
}

export type PdfBrand = { name: string; color: string; logo?: { bytes: Uint8Array; type: "png" | "jpg" } | null };

function hexToRgb(hex: string) {
  const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : ACCENT;
}

export async function renderReport(opts: { title: string; subtitle: string; summary?: [string, string][]; sections: Section[]; brand?: PdfBrand }) {
  const doc = await PDFDocument.create();
  doc.setTitle(opts.title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const accent = opts.brand ? hexToRgb(opts.brand.color) : ACCENT;
  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - MARGIN;

  // letterhead: club logo top right, colour bar
  if (opts.brand) {
    page.drawRectangle({ x: 0, y: A4[1] - 8, width: A4[0], height: 8, color: accent });
    if (opts.brand.logo) {
      try {
        const img = opts.brand.logo.type === "png" ? await doc.embedPng(opts.brand.logo.bytes) : await doc.embedJpg(opts.brand.logo.bytes);
        const scale = Math.min(110 / img.width, 44 / img.height);
        page.drawImage(img, {
          x: A4[0] - MARGIN - img.width * scale,
          y: A4[1] - MARGIN - img.height * scale + 6,
          width: img.width * scale,
          height: img.height * scale,
        });
      } catch {
        // a broken logo must never break the report
      }
    }
  }

  const newPage = () => {
    page = doc.addPage(A4);
    y = A4[1] - MARGIN;
  };
  const ensure = (h: number) => {
    if (y - h < MARGIN + 20) newPage();
  };

  page.drawText(safe(opts.title), { x: MARGIN, y: y - 20, size: 20, font: bold, color: INK });
  y -= 38;
  page.drawText(safe(opts.subtitle), { x: MARGIN, y, size: 10, font, color: MUTED });
  y -= 24;

  if (opts.summary?.length) {
    for (const [label, value] of opts.summary) {
      page.drawText(safe(label), { x: MARGIN, y, size: 11, font, color: INK });
      page.drawText(safe(value), { x: MARGIN + 220 - bold.widthOfTextAtSize(safe(value), 11), y, size: 11, font: bold, color: INK });
      y -= 16;
    }
    y -= 12;
  }

  for (const section of opts.sections) {
    ensure(60);
    if (section.title) {
      page.drawText(safe(section.title), { x: MARGIN, y, size: 13, font: bold, color: accent });
      y -= 20;
    }
    const drawRow = (cells: string[], f: PDFFont, size: number) => {
      let x = MARGIN;
      section.columns.forEach((col, i) => {
        const text = truncate(cells[i] ?? "", f, size, col.width - 6);
        const tx = col.align === "right" ? x + col.width - 6 - f.widthOfTextAtSize(text, size) : x;
        page.drawText(text, { x: tx, y, size, font: f, color: INK });
        x += col.width;
      });
    };
    const drawHeader = () => {
      drawRow(
        section.columns.map((c) => c.header),
        bold,
        9,
      );
      y -= 5;
      page.drawLine({ start: { x: MARGIN, y }, end: { x: A4[0] - MARGIN, y }, thickness: 0.8, color: accent });
      y -= 13;
    };
    drawHeader();
    if (!section.rows.length) {
      page.drawText("Keine Einträge", { x: MARGIN, y, size: 9, font, color: MUTED });
      y -= 14;
    }
    for (const row of section.rows) {
      if (y < MARGIN + 30) {
        newPage();
        drawHeader();
      }
      drawRow(row, font, 9);
      y -= 14;
    }
    if (section.footer) {
      y += 4;
      page.drawLine({ start: { x: MARGIN, y }, end: { x: A4[0] - MARGIN, y }, thickness: 0.5, color: MUTED });
      y -= 12;
      drawRow(section.footer, bold, 9);
      y -= 14;
    }
    y -= 16;
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(`powered by ${platformName()}`, { x: MARGIN, y: 24, size: 7, font, color: MUTED });
    p.drawText(label, { x: A4[0] - MARGIN - font.widthOfTextAtSize(label, 8), y: 24, size: 8, font, color: MUTED });
  });
  return doc.save();
}

/** Splits text into lines that fit the width (words longer than a line are cut). */
export function wrapText(text: string, width: number, measure: (t: string) => number) {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const paragraph = safe(raw.replace(/\t/g, " "));
    if (!paragraph.trim()) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      let rest = word;
      while (measure(rest) > width && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(rest.slice(0, cut)) > width) cut--;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    out.push(line);
  }
  return out;
}

export type TextBlock = { heading?: string; text: string };

/** Running text document (minutes, letters): headings and wrapped paragraphs, with the club's colour bar (no logo). */
export async function renderDocument(opts: { title: string; subtitle: string; blocks: TextBlock[]; brand?: PdfBrand }) {
  const doc = await PDFDocument.create();
  doc.setTitle(opts.title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const accent = opts.brand ? hexToRgb(opts.brand.color) : ACCENT;
  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - MARGIN;
  if (opts.brand) page.drawRectangle({ x: 0, y: A4[1] - 8, width: A4[0], height: 8, color: accent });
  const width = A4[0] - 2 * MARGIN;
  const ensure = (h: number) => {
    if (y - h < MARGIN + 20) {
      page = doc.addPage(A4);
      y = A4[1] - MARGIN;
    }
  };

  for (const line of wrapText(opts.title, width, (t) => bold.widthOfTextAtSize(t, 18))) {
    page.drawText(line, { x: MARGIN, y: y - 18, size: 18, font: bold, color: INK });
    y -= 24;
  }
  y -= 4;
  page.drawText(safe(opts.subtitle), { x: MARGIN, y, size: 10, font, color: MUTED });
  y -= 28;

  for (const block of opts.blocks) {
    if (block.heading) {
      ensure(40);
      page.drawText(safe(block.heading), { x: MARGIN, y, size: 12, font: bold, color: accent });
      y -= 18;
    }
    for (const line of wrapText(block.text, width, (t) => font.widthOfTextAtSize(t, 10))) {
      ensure(14);
      if (line) page.drawText(line, { x: MARGIN, y, size: 10, font, color: INK });
      y -= 14;
    }
    y -= 12;
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(`powered by ${platformName()}`, { x: MARGIN, y: 24, size: 7, font, color: MUTED });
    p.drawText(label, { x: A4[0] - MARGIN - font.widthOfTextAtSize(label, 8), y: 24, size: 8, font, color: MUTED });
  });
  return doc.save();
}

/** HTTP response for a generated PDF; never cached, because it shows live club data. */
export function pdfResponse(pdf: Uint8Array, filename: string, disposition: "inline" | "attachment" = "attachment") {
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="${filename}"`, "Cache-Control": "private, no-store" },
  });
}
