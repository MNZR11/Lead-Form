/**
 * Browser-side funnel events, sent to the Meta Pixel when it is set up.
 * Never pass names, numbers or receipts here.
 */
export type TrackEvent =
  | { name: "landing_viewed"; props: { source: string; campaign?: string; creative?: string } }
  | { name: "night_selected"; props: { night: string } }
  | { name: "details_viewed"; props: { night: string } }
  | { name: "community_tapped"; props: { nights: string } };

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * The Pixel's Lead, sent once when a request is saved. The event id matches the Lead the
 * server sends to the Conversions API, so Meta counts it once. No name or number.
 */
export function trackLead(eventId: string, nights: string) {
  if (process.env.NODE_ENV === "development") console.debug("[track] Lead", { nights, eventId });
  window.fbq?.("track", "Lead", { nights }, { eventID: eventId });
}

export function track<E extends TrackEvent>(name: E["name"], props: E["props"]) {
  const clean = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined));
  if (process.env.NODE_ENV === "development") console.debug("[track]", name, clean);
  window.fbq?.("trackCustom", name, clean);
}
