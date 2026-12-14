import { parsePhoneNumberFromString } from "libphonenumber-js";

const toAsciiDigits = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/**
 * Turn what a player typed into an E.164 number, or null if it isn't one.
 * Accepts spaces, dashes, dots, brackets, "(0)", a leading 0, a leading 00 or +,
 * the country code typed again, and Arabic digits. UAE numbers must be mobiles.
 */
export function normalizePhone(countryCode: string, raw: string): string | null {
  const cc = String(countryCode ?? "").replace(/\D/g, "");
  const s = toAsciiDigits(String(raw ?? ""))
    .trim()
    .replace(/\(0\)/g, "")
    .replace(/[\s().\- ]/g, "");
  if (!/^\+?\d+$/.test(s) || !cc) return null;

  let digits: string;
  if (s.startsWith("+")) digits = s.slice(1);
  else if (s.startsWith("00")) digits = s.slice(2);
  else if (cc === "971" && /^9715\d{8}$/.test(s)) digits = s;
  else digits = cc + s.replace(/^0+/, "");

  if (/^9710\d/.test(digits)) digits = "971" + digits.slice(4);
  if (!/^\d{8,15}$/.test(digits)) return null;
  if (digits.startsWith("971")) return /^9715\d{8}$/.test(digits) ? `+${digits}` : null;

  const parsed = parsePhoneNumberFromString(`+${digits}`);
  return parsed?.isValid() ? parsed.number : null;
}

/** "+971501234567" → "+971 ••• 4567", for places where staff don't need the whole number. */
export function maskPhone(e164: string): string {
  const cc = e164.startsWith("+971") ? "+971" : e164.slice(0, 3);
  return `${cc} ••• ${e164.slice(-4)}`;
}

/** "+971501234567" → "+971 50 123 4567" for staff screens. */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}

/** Opens a WhatsApp chat with the number. Only staff screens use it. */
export const whatsappLink = (e164: string) => `https://wa.me/${e164.replace(/^\+/, "")}`;
