import type { ReactNode } from 'react'
import { initials } from '../lib/format'
import type { Category, Role } from '../lib/types'

/**
 * Square avatars, not circles — the whole site is square, and this is the
 * fastest single tell that you are not on the Key Club site.
 */
export function Avatar({
  name,
  url,
  size = 40,
}: {
  name: string
  url?: string | null
  size?: number
}) {
  const style = { width: size, height: size, fontSize: size * 0.34 }
  if (url) {
    return (
      <img
        src={url}
        alt=""
        style={style}
        referrerPolicy="no-referrer"
        className="shrink-0 rounded-sm border border-[var(--rule)] object-cover"
      />
    )
  }
  return (
    <div
      style={style}
      className="grid shrink-0 place-items-center rounded-sm border border-[var(--rule)] bg-[var(--paper)] font-mono font-medium"
      aria-hidden
    >
      {initials(name)}
    </div>
  )
}

export function CategoryChip({ category }: { category: Category }) {
  return (
    <span className={category === 'notice' ? 'chip chip-accent' : 'chip'}>{category}</span>
  )
}

export function RoleChip({ role }: { role: Role }) {
  if (role === 'mentor') return null
  return <span className="chip chip-accent">{role}</span>
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-16 font-mono text-sm muted">
      <span className="size-3 animate-spin border-2 border-current border-t-transparent" />
      {label}…
    </div>
  )
}

/**
 * Empty states are left-aligned with a rule above, not centred in a card.
 * Key Club centres everything in a rounded box; this reads as a footnote.
 */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-t-2 border-[var(--rule)] py-8">
      <p className="display text-lg">{title}</p>
      {children && <p className="mt-1.5 max-w-md text-sm muted">{children}</p>}
    </div>
  )
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'error' | 'success'
  children: ReactNode
}) {
  // Tone is carried by a thick left rule rather than a tinted fill, so the
  // panel background stays the same everywhere on the page.
  const rules = {
    info: 'border-l-[var(--ink)]',
    error: 'border-l-[#b3261e] dark:border-l-[#ff8a80]',
    success: 'border-l-[var(--accent)]',
  }
  return (
    <div
      className={`border border-[var(--rule)] border-l-4 bg-[var(--panel)] px-4 py-3 text-sm ${rules[tone]}`}
      role="status"
    >
      {children}
    </div>
  )
}

/**
 * Page header. Deliberately inverted from Key Club's: the tag sits above a
 * left-aligned title, and the action button lives BELOW the subtitle on the
 * left rather than floating right — so even the muscle memory differs.
 */
export function PageHead({
  tag,
  title,
  subtitle,
  action,
}: {
  tag?: string
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <header className="mb-8 border-b-2 border-[var(--rule)] pb-6">
      {tag && <p className="tag">{tag}</p>}
      <h1 className="display mt-2 text-4xl sm:text-5xl">{title}</h1>
      {subtitle && <p className="mt-3 max-w-2xl text-sm muted">{subtitle}</p>}
      {action && <div className="mt-5 flex flex-wrap gap-2">{action}</div>}
    </header>
  )
}

/**
 * A number and its name. The number is mono and oversized; the label sits
 * above it in the tag style, which is the opposite order to a normal stat
 * card and makes a row of them scan like an instrument panel.
 */
export function Readout({
  value,
  label,
  accent = false,
}: {
  value: ReactNode
  label: string
  accent?: boolean
}) {
  return (
    <div
      className={`border border-[var(--rule)] px-4 py-3 ${
        accent ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'bg-[var(--panel)]'
      }`}
    >
      <div className={`tag ${accent ? 'text-[var(--on-accent)] opacity-70' : ''}`}>{label}</div>
      <div className="readout mt-1 text-2xl font-bold">{value}</div>
    </div>
  )
}

/** A titled block with the site's rule-above-tag-above-content rhythm. */
export function Section({
  tag,
  title,
  action,
  children,
}: {
  tag?: string
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--rule)] pb-2">
        <div>
          {tag && <p className="tag">{tag}</p>}
          <h2 className="display mt-0.5 text-xl">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
