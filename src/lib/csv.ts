/**
 * One CSV cell. Text a spreadsheet could read as a formula (=, +, -, @, tab, return)
 * gets a leading apostrophe, so a name like "=HYPERLINK(…)" stays plain text.
 */
export function csvCell(value: unknown, { safe = false } = {}): string {
  let s = value == null ? "" : String(value);
  if (!safe && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV text with a byte-order mark, so Excel reads Arabic names correctly. */
export function toCsv(header: string[], rows: { value: unknown; safe?: boolean }[][]): string {
  const lines = [header.map((h) => csvCell(h)).join(","), ...rows.map((r) => r.map((c) => csvCell(c.value, c)).join(","))];
  return "﻿" + lines.join("\r\n") + "\r\n";
}
