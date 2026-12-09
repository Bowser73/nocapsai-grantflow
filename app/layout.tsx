import type { Metadata } from "next";
import { PlayContext } from "@/components/play-context";
import { Archivo, Courier_Prime, Public_Sans } from "next/font/google";
import "./globals.css";

const sans = Public_Sans({ subsets: ["latin"], display: "swap", variable: "--font-sans" });
const display = Archivo({ subsets: ["latin"], display: "swap", variable: "--font-display", axes: ["wdth"] });
const typed = Courier_Prime({ subsets: ["latin"], display: "swap", weight: ["400", "700"], variable: "--font-type" });
export const metadata: Metadata = {
  title: {
    default: "GrantFlow — find funders, draft honestly, never miss a deadline",
    template: "%s | GrantFlow",
  },
  description:
    "GrantFlow helps small nonprofits and small businesses find funders, draft grant applications from their own facts, and keep every deadline in view.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${display.variable} ${typed.variable}`}>
      <body className="min-h-screen antialiased"><PlayContext>{children}</PlayContext></body>
    </html>
  );
}
