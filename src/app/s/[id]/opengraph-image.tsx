import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { tierInfo, TOWER_FT } from "@/lib/game/resolver";
import { loadShareCard } from "@/lib/leaderboard/share";

/** The preview image when a share link is posted (iMessage, Slack, X…): a simple score card. */

export const runtime = "nodejs";
export const alt = "BERKRILLION score card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#18181B";
const GOLD = "#FDB515";
const PAPER = "#F6F4EE";

/** next/og (Satori) cannot read the app's CSS fonts, so these static files are loaded into the image. */
async function ogFonts() {
  const dir = join(process.cwd(), "public/og-fonts");
  const [display, mono] = await Promise.all([readFile(join(dir, "fraunces-900.ttf")), readFile(join(dir, "jetbrains-mono-700.ttf"))]);
  return [
    { name: "Fraunces", data: display, weight: 900 as const, style: "normal" as const },
    { name: "JetBrains Mono", data: mono, weight: 700 as const, style: "normal" as const },
  ];
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const fonts = await ogFonts();
  const card = await loadShareCard((await params).id);
  if (!card) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#4a9be6" }}>
          <div style={{ fontSize: 120, fontWeight: 900, color: GOLD, fontFamily: "Fraunces" }}>BERKRILLION</div>
        </div>
      ),
      { ...size, fonts },
    );
  }
  const { run, day, dateLabel, standing } = card;
  const headline = standing ? `Better than ${standing.betterThan}% of today's players` : `${run.feet} ft up the Campanile`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(180deg, #4a9be6 0%, #8cc8f2 60%, #d6ecfa 100%)",
          fontFamily: "Fraunces",
        }}
      >
        <div style={{ fontSize: 76, fontWeight: 900, color: GOLD, letterSpacing: -2, textShadow: `5px 5px 0 ${INK}`, fontFamily: "Fraunces" }}>BERKRILLION</div>
        <div
          style={{
            marginTop: 28,
            width: 880,
            display: "flex",
            flexDirection: "column",
            background: PAPER,
            border: `5px solid ${INK}`,
            borderRadius: 18,
            boxShadow: `10px 10px 0 ${INK}`,
            overflow: "hidden",
          }}
        >
          <div style={{ display: "flex", background: GOLD, borderBottom: `5px solid ${INK}`, padding: "18px 36px", fontSize: 40, fontWeight: 900, color: INK, fontFamily: "Fraunces" }}>
            {headline}
          </div>
          <div style={{ display: "flex", flexDirection: "column", padding: "24px 36px 32px" }}>
            <div style={{ display: "flex", fontSize: 24, fontWeight: 700, color: "#5b6472", letterSpacing: 2, fontFamily: "JetBrains Mono" }}>
              {`${run.name.toUpperCase()} · #${day} · ${dateLabel.toUpperCase()}`}
            </div>
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 6 }}>
              <div style={{ display: "flex", alignItems: "flex-end", fontSize: 120, fontWeight: 900, color: INK, lineHeight: 1, fontFamily: "Fraunces" }}>
                {String(run.score)}
                <span style={{ fontSize: 36, fontWeight: 700, color: "#5b6472", marginLeft: 12, marginBottom: 14, fontFamily: "JetBrains Mono" }}>pts</span>
              </div>
              <div style={{ display: "flex", fontSize: 36, fontWeight: 700, color: INK, marginBottom: 14, fontFamily: "JetBrains Mono" }}>{`${run.feet} / ${TOWER_FT} ft`}</div>
            </div>
            <div style={{ display: "flex", marginTop: 22 }}>
              {run.tiers.map((t, i) => (
                <div key={i} style={{ width: 72, height: 72, marginRight: 14, borderRadius: 10, border: `5px solid ${INK}`, background: tierInfo(t).color }} />
              ))}
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
