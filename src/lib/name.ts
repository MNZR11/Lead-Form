import { NAME_MAX } from "./constants";

const TITLES = /^(dr|mr|mrs|ms|miss|mx|eng|engr|prof|sir|sheikh|sheikha|capt|د|م)$/i;

/** Trim, collapse spaces and drop control characters. Returns null if no usable name is left. */
export function cleanName(input: unknown): string | null {
  const n = String(input ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return n && n.length <= NAME_MAX && /\p{L}/u.test(n) ? n : null;
}

/** The word to greet someone by: the first word with a letter in it that isn't a title. */
export function greetName(fullName: string): string | null {
  return (
    fullName
      .split(" ")
      .map((w) => w.replace(/[.,]+$/, ""))
      .find((w) => /\p{L}/u.test(w) && !TITLES.test(w)) ?? null
  );
}
