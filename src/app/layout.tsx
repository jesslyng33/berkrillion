import type { Metadata, Viewport } from "next";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import ViewportVars from "@/components/ViewportVars";
import { SCENE_DAY_ART } from "@/components/scene/art";

const FAVICON_VERSION = 2;

export const metadata: Metadata = {
  title: "BERKRILLION — the Berkeley deep-cut trivia climb",
  description:
    "A daily and ranked inverse-trivia game about Berkeley and Cal. Seven prompts, 25 seconds each: the more obscure your valid answer, the higher you climb.",
  // The ?v= makes browsers fetch the icon fresh: ones that cached an old icon link (the removed PNG pack, now
  // 404s) otherwise keep showing no icon. Bump it whenever public/favicon.ico changes.
  icons: { icon: [{ url: `/favicon.ico?v=${FAVICON_VERSION}`, sizes: "any" }], shortcut: `/favicon.ico?v=${FAVICON_VERSION}` },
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
      <head>
        {/* Start downloading the scene art with the HTML, not after the JavaScript runs. */}
        {SCENE_DAY_ART.map((src) => (
          <link key={src} rel="preload" as="image" href={src} fetchPriority="high" />
        ))}
      </head>
      <body className="antialiased">
        <ViewportVars />
        {children}
      </body>
    </html>
  );
}
