"use client";

import { useEffect, useState } from "react";

const MAX = 2000;

/** The FEEDBACK button's popup: a plain text box that sends to /api/feedback (the feedback table). */
export default function FeedbackModal({ open, onClose, playerName }: { open: boolean; onClose: () => void; playerName: string }) {
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  // Start fresh each time it opens, and close on Escape.
  useEffect(() => {
    if (!open) return;
    if (status === "sent") {
      setMessage("");
      setStatus("idle");
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function send() {
    if (!message.trim() || status === "sending") return;
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, name: playerName.trim() || undefined }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "Couldn't send that. Try again later.");
      setStatus("sent");
    } catch (err) {
      setError((err as Error).message);
      setStatus("error");
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-x-0 z-50 flex items-center justify-center bg-black/30 p-4 font-sans"
      // Fills only what a phone keyboard leaves visible (vars set by ViewportVars), so Send is never under it.
      style={{ top: "var(--vv-top, 0px)", height: "var(--vv-height, 100dvh)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Feedback" className="max-h-full w-full max-w-sm overflow-y-auto rounded-lg bg-surface p-4 text-ink shadow-lg">
        {status === "sent" ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">Thanks for the feedback!</p>
            <button className="text-sm text-muted hover:text-ink" onClick={onClose}>
              Close
            </button>
          </div>
        ) : (
          <>
            <textarea
              className="h-[min(8rem,calc(var(--vv-height,100dvh)-9rem))] w-full resize-none rounded-md bg-canvas p-2 text-base outline-none sm:text-sm"
              value={message}
              maxLength={MAX}
              placeholder="Feedback"
              autoFocus
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
              }}
            />
            <div className="mt-2 flex items-center justify-between gap-3 text-sm">
              <span className={status === "error" ? "text-crimson" : "text-muted"}>{status === "error" ? error : ""}</span>
              <div className="flex gap-4">
                <button className="text-muted hover:text-ink" onClick={onClose}>
                  Cancel
                </button>
                <button className="font-medium disabled:opacity-40" disabled={!message.trim() || status === "sending"} onClick={send}>
                  {status === "sending" ? "Sending…" : "Send"}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
