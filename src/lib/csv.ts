import Papa from "papaparse";

/**
 * Prevents spreadsheet formula injection from user-entered text. Values made of digits and punctuation only
 * (negative amounts, phone numbers like "+43 664 1234567") cannot call a function and stay as they are, so
 * an export can be read by people and imported again.
 */
export function neutralize(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /^[=+\-@\t\r]/.test(text) && !/^[+-]?[\d ()/.,-]+$/.test(text) ? `'${text}` : text;
}

export function csvResponse(filename: string, rows: (string | number | null | undefined)[][]) {
  const body =
    "﻿" +
    // every cell is neutralised: names and booking texts come from members, applicants and bank statements
    Papa.unparse(
      rows.map((r) => r.map(neutralize)),
      { delimiter: ";" },
    );
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
