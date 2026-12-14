import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter, Poppins, Rakkas } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter" });
const barlow = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["800", "900"],
  style: ["normal", "italic"],
  variable: "--font-barlow",
});
const poppins = Poppins({ subsets: ["latin"], weight: "900", style: "italic", variable: "--font-poppins" });
const rakkas = Rakkas({ subsets: ["arabic"], weight: "400", variable: "--font-rakkas" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3300"),
  title: "Weekly football near JVC · Hawi",
  description:
    "Casual weekly football 10 minutes from JVC, Tuesday and Friday at 8:30 PM. Nothing to pay to sign up. AED 50 a game when you play.",
  openGraph: {
    title: "Weekly football near JVC · Hawi",
    description: "Tuesday and Friday nights at 8:30 PM, 10 minutes from JVC. Pay AED 50 only when you play.",
    type: "website",
    images: [{ url: "/img/pitch.webp", width: 1280, height: 720 }],
  },
};

export const viewport: Viewport = {
  themeColor: "#1A1A1A",
  viewportFit: "cover",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${barlow.variable} ${poppins.variable} ${rakkas.variable}`}>
      <body>{children}</body>
    </html>
  );
}
