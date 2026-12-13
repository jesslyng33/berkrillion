/** "✨ First found by NAME" under a prompt, or a teaser while its 100-point answer is still unfound. */
export default function FirstFindLine({ finder, className = "" }: { finder: string | undefined; className?: string }) {
  return (
    <p className={`text-[11px] font-semibold leading-snug ${className}`}>
      <span aria-hidden>✨ </span>
      {finder ? (
        <>
          <span className="text-muted">One in a Berkrillion first found by </span>
          <span className="font-extrabold" style={{ color: "color-mix(in srgb, var(--gold) 68%, var(--ink))" }}>
            {finder}
          </span>
        </>
      ) : (
        <span className="text-muted">No one has found the One in a Berkrillion yet</span>
      )}
    </p>
  );
}
