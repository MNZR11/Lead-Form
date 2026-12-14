import { describe, expect, it } from "vitest";
import { cleanName, greetName } from "@/lib/name";
import { maskPhone, normalizePhone } from "@/lib/phone";
import { safeCommunityUrl } from "@/lib/picks";

describe("normalizePhone", () => {
  it.each([
    ["971", "050 123 4567", "+971501234567"],
    ["971", "50-123-4567", "+971501234567"],
    ["971", "+971 (0)50 123 4567", "+971501234567"],
    ["971", "00971501234567", "+971501234567"],
    ["971", "971501234567", "+971501234567"],
    ["971", "+9710501234567", "+971501234567"],
    ["971", "٠٥٠١٢٣٤٥٦٧", "+971501234567"],
    ["44", "07911 123456", "+447911123456"],
    ["91", "98765 43210", "+919876543210"],
  ])("%s %s → %s", (cc, raw, out) => {
    expect(normalizePhone(cc, raw)).toBe(out);
  });

  it.each([
    ["971", "04 123 4567"], // UAE landline, not WhatsApp-able mobile
    ["971", "050 123"],
    ["971", "hello"],
    ["971", ""],
    ["44", "123"],
  ])("rejects %s %s", (cc, raw) => {
    expect(normalizePhone(cc, raw)).toBeNull();
  });

  it("masks for display", () => {
    expect(maskPhone("+971501234567")).toBe("+971 ••• 4567");
  });
});

describe("names", () => {
  it("cleans spaces and control characters", () => {
    expect(cleanName("  Layla \u0007  Haddad ")).toBe("Layla Haddad");
  });
  it("rejects names with no letters or over 60 characters", () => {
    expect(cleanName("12345")).toBeNull();
    expect(cleanName("⚽")).toBeNull();
    expect(cleanName("a".repeat(61))).toBeNull();
  });
  it("keeps any script", () => {
    expect(cleanName("ليلى حداد")).toBe("ليلى حداد");
  });
  it("greets by first name and skips titles", () => {
    expect(greetName("Dr. Sara Al Mansoori")).toBe("Sara");
    expect(greetName("Muhammad-Abdulrahman Al-Hashimi")).toBe("Muhammad-Abdulrahman");
    expect(greetName("ليلى حداد")).toBe("ليلى");
  });
});

describe("community link", () => {
  it("only allows https on chat.whatsapp.com", () => {
    expect(safeCommunityUrl("https://chat.whatsapp.com/AbC123")).toBe("https://chat.whatsapp.com/AbC123");
    expect(safeCommunityUrl("http://chat.whatsapp.com/AbC123")).toBeNull();
    expect(safeCommunityUrl("https://evil.example/chat.whatsapp.com")).toBeNull();
    expect(safeCommunityUrl("javascript:alert(1)")).toBeNull();
  });
});
