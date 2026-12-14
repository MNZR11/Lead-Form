import "server-only";
import { z } from "zod";
import { requestSource, requestStatus } from "@/db/schema";
import type { Fail, Filters } from "./admin";
import { json } from "./http";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(v)));
const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

export const FiltersSchema = z.object({
  night: z.preprocess(blankToUndefined, z.enum(["tue", "fri"]).optional()),
  status: z.preprocess(blankToUndefined, z.enum(requestStatus.enumValues).optional()),
  source: z.preprocess(blankToUndefined, z.enum(requestSource.enumValues).optional()),
  from: z.preprocess(blankToUndefined, day.optional()),
  to: z.preprocess(blankToUndefined, day.optional()),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(100_000).optional()),
});

/** Filters come from the query string: none of them is personal. */
export function filtersFrom(url: string): (Filters & { page?: number }) | null {
  const params = Object.fromEntries(new URL(url).searchParams);
  const parsed = FiltersSchema.safeParse(params);
  return parsed.success ? parsed.data : null;
}

/** Search terms travel in the body, never the URL, so they stay out of logs and history. */
export const SearchBody = FiltersSchema.extend({ q: z.string().max(100) });

const Nights = z.enum(["tue", "fri", "both"]);
const Phone = { countryCode: z.string().regex(/^\d{1,4}$/), phone: z.string().max(40) };

export const AddBody = z.object({
  fullName: z.string().max(200),
  ...Phone,
  nights: Nights,
  status: z.enum(requestStatus.enumValues).optional(),
  notes: z.string().max(4000).nullable().optional(),
});

export const PatchBody = z
  .object({
    status: z.enum(requestStatus.enumValues).optional(),
    notes: z.string().max(4000).nullable().optional(),
    fullName: z.string().max(200).optional(),
    countryCode: Phone.countryCode.optional(),
    phone: Phone.phone.optional(),
    nights: Nights.optional(),
  })
  .refine((b) => Object.keys(b).length > 0);

export const NightBody = z.object({ status: z.enum(["open", "paused"]) });
export const SettingsBody = z.object({ communityUrl: z.string().max(500) });

const STATUS: Record<string, number> = {
  not_found: 404,
  admin_only: 403,
  exists: 409,
  nothing_to_change: 409,
};

export const failure = (f: Fail) => json(f, STATUS[f.error] ?? 400);
