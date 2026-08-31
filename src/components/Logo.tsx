/**
 * The mark is drawn inline rather than loaded from public/logo.svg, so it
 * can pick up the theme's accent instead of being a fixed-colour bitmap the
 * way Key Club's silhouette is. `public/logo.svg` still exists — it is the
 * favicon, where CSS variables are not available.
 */
export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="3"
        fill="var(--ink)"
        stroke="var(--rule)"
        strokeWidth="2"
      />
      {/* An M drawn as two strokes meeting — one mentor, one student. */}
      <path
        d="M14 46V18h6.5l11.5 17.5L43.5 18H50v28h-7V31L32 47 21 31v15h-7z"
        fill="var(--accent)"
      />
    </svg>
  )
}

export function Wordmark({ size = 32 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <Logo size={size} />
      <span className="flex flex-col leading-none">
        <span className="display text-base">Mentoring</span>
        <span className="tag mt-0.5 text-[0.6rem]">Learning Center</span>
      </span>
    </span>
  )
}
