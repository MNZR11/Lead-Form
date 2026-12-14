import type { Metadata } from "next";
import { NightsView } from "./nights-view";

export const metadata: Metadata = { title: "Nights" };

export default function NightsPage() {
  return <NightsView />;
}
