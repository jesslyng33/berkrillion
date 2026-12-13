"use client";

import { TIER_LIST } from "@/lib/game/resolver";
import { useGameStore } from "@/store/useGameStore";
import { Modal } from "./ui";

function Toggle({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`btn btn-sm w-16 shrink-0 font-mono text-[10px] ${on ? "btn-gold" : ""}`}
    >
      {on ? "ON" : "OFF"}
    </button>
  );
}

export default function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { muted, toggleMute, colorblind, toggleColorblind, suggestCorrections, toggleSuggestCorrections, shareLink, toggleShareLink } = useGameStore();

  return (
    <Modal open={open} onClose={onClose} title="Settings">
      <ul className="grid gap-5">
        <li className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-base font-black">Sound</p>
            <p className="text-xs font-medium text-muted">Clicks, chimes and the Berkeley soundscape underneath.</p>
          </div>
          <Toggle on={!muted} onToggle={toggleMute} label="Sound" />
        </li>
        <li>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-base font-black">Colorblind mode</p>
              <p className="text-xs font-medium text-muted">Brighter, more distinct tier colors.</p>
            </div>
            <Toggle on={colorblind} onToggle={toggleColorblind} label="Colorblind mode" />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {TIER_LIST.filter((t) => t.pts > 0).map((t) => (
              <span
                key={t.pts}
                className="rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide"
                style={{ background: t.color, color: t.ink }}
              >
                {t.label}
              </span>
            ))}
          </div>
        </li>
        <li className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-base font-black">Answer corrections</p>
            <p className="text-xs font-medium text-muted">Show "Did you mean X?" for close-spelling guesses instead of just marking them wrong.</p>
          </div>
          <Toggle on={suggestCorrections} onToggle={toggleSuggestCorrections} label="Answer corrections" />
        </li>
        <li className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-base font-black">Share link</p>
            <p className="text-xs font-medium text-muted">Add the game link when sharing results.</p>
          </div>
          <Toggle on={shareLink} onToggle={toggleShareLink} label="Share link" />
        </li>
      </ul>
    </Modal>
  );
}
