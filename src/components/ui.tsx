"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DIVISIONS } from "@/lib/game/ranked";
import { tierInfo } from "@/lib/game/resolver";

export const fmt = (n: number): string => n.toLocaleString("en-US");

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
  compact = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  /** Small, centered on every screen size, and more see-through (e.g. the date picker). */
  compact?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Portaled straight to <body>, outside any ancestor that creates its own stacking context (e.g. the root
  // layout's `isolate`), so z-[100] here is compared directly against everything else on the page instead of
  // being trapped inside that ancestor's own bubble.
  const modal = (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`fixed inset-0 z-[100] flex justify-center ${compact ? "items-center bg-black/30 p-4" : "items-end bg-black/55 p-0 sm:items-center sm:p-4"}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`card flex max-h-[92dvh] w-full flex-col ${compact ? "max-w-[300px]" : `rounded-b-none sm:rounded-b-[10px] ${wide ? "sm:max-w-3xl" : "sm:max-w-xl"}`}`}
            style={compact ? { background: "color-mix(in srgb, var(--surface) 75%, transparent)" } : undefined}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 22 }}
          >
            <div className={`flex items-center justify-between gap-3 border-b-2 border-ink ${compact ? "px-3 py-2" : "px-4 py-3"}`}>
              <h2 className={compact ? "font-mono text-xs font-bold uppercase tracking-widest" : "font-display text-xl font-black"}>{title}</h2>
              <button className="btn btn-icon" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto ${compact ? "p-3" : "p-4"}`}>{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document === "undefined" ? modal : createPortal(modal, document.body);
}

export function TierChip({ pts, small = false }: { pts: number; small?: boolean }) {
  const t = tierInfo(pts);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border-2 border-ink font-extrabold uppercase tracking-wide ${small ? "px-1.5 py-0 text-[10px]" : "px-2 py-0.5 text-xs"}`}
      style={{ background: t.color, color: t.ink }}
    >
      <span aria-hidden>{t.emoji}</span>
      {t.label}
    </span>
  );
}

/** Custom division emblems: one shield, seven glyphs. */
export function DivisionEmblem({ id, size = 40 }: { id: number; size?: number }) {
  const d = DIVISIONS[Math.min(DIVISIONS.length - 1, Math.max(0, id))];
  const glyph = [
    // Incoming Admit: the big envelope
    <g key="0" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round">
      <rect x="13" y="18" width="22" height="15" rx="1.5" />
      <path d="M13 19.5l11 8 11-8" />
    </g>,
    // Telegraph Pedestrian: a crosswalk
    <g key="1" fill="#fff">
      <rect x="13" y="16" width="4" height="18" />
      <rect x="19.5" y="16" width="4" height="18" />
      <rect x="26" y="16" width="4" height="18" />
      <rect x="32.5" y="16" width="3" height="18" />
    </g>,
    // Soda Hall All-Nighter: crescent moon over a cursor
    <g key="2">
      <path d="M30 13a8.5 8.5 0 1 0 5 13.5A7 7 0 0 1 30 13z" fill="#fff" />
      <path d="M13 34h9" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M13 28l3 2-3 2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </g>,
    // Gourmet Ghetto Regular: a slice with holes
    <g key="3">
      <path d="M24 14l11 20H13z" fill="#fff" />
      <circle cx="24" cy="24" r="2" fill={d.color} />
      <circle cx="20" cy="30" r="1.6" fill={d.color} />
      <circle cx="28.5" cy="30" r="1.8" fill={d.color} />
    </g>,
    // Grizzly Peak Sunsetter: sun dropping behind a ridge
    <g key="4">
      <circle cx="24" cy="23" r="7" fill="#FDB515" />
      <path d="M10 35l8-10 5 5 5-8 10 13z" fill="#fff" />
    </g>,
    // Co-op Kitchen Legend: the forty-quart pot
    <g key="5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 22h20v9a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" fill="#fff" />
      <path d="M11 24h3M34 24h3M19 17c0-2 2-2 2-4M26 17c0-2 2-2 2-4" />
    </g>,
    // Chancellor of Niche: Campanile under a crown
    <g key="6" fill="#FDB515">
      <path d="M15 17l3 4 3-5 3 5 3-5 3 5 3-4-1.5 8h-15z" />
      <rect x="21" y="27" width="6" height="9" />
      <path d="M20 27h8l-4-3.2z" />
    </g>,
  ][d.id];

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${d.name} emblem`}>
      <path
        d="M24 3l17 5v15c0 11-7.5 18-17 22C14.500 41 7 34 7 23V8z"
        fill={d.color}
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M24 7l13 4v12c0 8.500-5.500 14-13 17.500" fill="#000" opacity="0.14" />
      {glyph}
    </svg>
  );
}
