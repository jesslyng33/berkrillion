import type { Metadata, Viewport } from "next";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import ViewportVars from "@/components/ViewportVars";

export const metadata: Metadata = {
  title: "BERKRILLION — the Berkeley deep-cut trivia climb",
  description:
    "A daily and ranked inverse-trivia game about Berkeley and Cal. Seven prompts, 25 seconds each: the more obscure your valid answer, the higher you climb.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F4EE" },
    { media: "(prefers-color-scheme: dark)", color: "#11151C" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="day" suppressHydrationWarning>
      <body className="antialiased">
        <ViewportVars />
        {children}
      </body>
    </html>
  );
}
