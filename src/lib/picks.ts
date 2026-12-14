import type { NightId } from "@/db/schema";

/** What the player taps on the Game screen, and the nights it stands for. */
export const PICKS = {
  tue: ["tue"],
  fri: ["fri"],
  both: ["tue", "fri"],
} as const satisfies Record<string, readonly NightId[]>;

export type Pick = keyof typeof PICKS;

export const PICK_IDS = Object.keys(PICKS) as Pick[];

export function pickFromFlags(tue: boolean, fri: boolean): Pick {
  return tue && fri ? "both" : tue ? "tue" : "fri";
}

export function pickLabel(pick: Pick): string {
  return { tue: "Tuesday nights", fri: "Friday nights", both: "Tuesday and Friday nights" }[pick];
}

/** Only https invite links on chat.whatsapp.com are ever handed to players. */
export function safeCommunityUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname === "chat.whatsapp.com" ? u.href : null;
  } catch {
    return null;
  }
}
