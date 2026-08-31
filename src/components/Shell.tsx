import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../lib/theme'
import { Avatar } from './ui'
import Logo, { Wordmark } from './Logo'

/**
 * Navigation is a fixed LEFT RAIL on desktop and a BOTTOM TAB BAR on mobile.
 * Key Club uses a top bar with a burger menu in both cases; putting the same
 * links in a different place is the single biggest thing that stops the two
 * sites from feeling like one template with the colours swapped.
 *
 * Clock is first and visually loudest because it is the thing a mentor opens
 * the site to do — usually from the QR code, standing at the desk.
 */
const LINKS = [
  { to: '/', label: 'Today', glyph: '◱', end: true },
  { to: '/clock', label: 'Clock', glyph: '◷' },
  { to: '/schedule', label: 'Schedule', glyph: '▦' },
  { to: '/hours', label: 'Hours', glyph: '∑' },
  { to: '/notices', label: 'Notices', glyph: '❏' },
  { to: '/mentors', label: 'Mentors', glyph: '☰' },
]

export default function Shell() {
  const { profile, isOfficer, signOut } = useAuth()
  const { dark, toggle } = useTheme()
  const location = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  const links = isOfficer ? [...LINKS, { to: '/admin', label: 'Admin', glyph: '⚙' }] : LINKS

  // The bottom bar holds five tabs comfortably; anything past that moves to
  // the mobile top strip rather than being hidden behind a burger.
  const tabs = links.slice(0, 5)
  const overflow = links.slice(5)

  return (
    <div className="min-h-dvh md:flex">
      {/* ---- desktop left rail ---------------------------------------- */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--panel)] md:flex">
        <Link to="/" className="block border-b border-[var(--rule)] px-5 py-5">
          <Wordmark size={30} />
        </Link>

        <nav className="flex-1 overflow-y-auto py-3">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={'end' in l ? l.end : false}
              className={({ isActive }) =>
                // The active marker is a filled accent block flush to the
                // rail's inner edge, not a rounded pill.
                `flex items-center gap-3 border-l-4 px-5 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'border-l-[var(--accent)] bg-[var(--paper)] text-[var(--ink)]'
                    : 'border-l-transparent muted hover:border-l-[var(--rule)] hover:text-[var(--ink)]'
                }`
              }
            >
              <span className="w-4 text-center font-mono text-base" aria-hidden>
                {l.glyph}
              </span>
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[var(--rule)] p-3">
          {profile && (
            <Link
              to="/me"
              className="flex items-center gap-2.5 border border-transparent p-2 transition hover:border-[var(--rule)]"
            >
              <Avatar name={profile.full_name} url={profile.avatar_url} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{profile.full_name}</span>
                <span className="tag text-[0.6rem]">{profile.role}</span>
              </span>
            </Link>
          )}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={toggle}
              className="btn btn-ghost flex-1 px-2 py-1.5 text-xs"
              aria-pressed={dark}
            >
              {dark ? 'Light' : 'Dark'}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="btn btn-ghost flex-1 px-2 py-1.5 text-xs"
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* ---- mobile top strip ----------------------------------------- */}
      <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-[var(--rule)] bg-[var(--panel)] px-4 py-3 md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <Logo size={26} />
          <span className="display text-sm">Mentoring</span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          {overflow.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `btn btn-ghost px-2 py-1 text-xs ${isActive ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : ''}`
              }
            >
              {l.label}
            </NavLink>
          ))}
          <button type="button" onClick={toggle} className="btn btn-ghost px-2 py-1 text-xs">
            {dark ? '☀' : '☾'}
          </button>
          {profile && (
            <Link to="/me">
              <Avatar name={profile.full_name} url={profile.avatar_url} size={28} />
            </Link>
          )}
        </div>
      </header>

      {/* pb-20 clears the fixed mobile tab bar. */}
      <main className="w-full min-w-0 flex-1 px-4 pb-24 pt-6 sm:px-8 sm:pt-10 md:pb-12">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>

      {/* ---- mobile bottom tabs --------------------------------------- */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-[var(--rule)] bg-[var(--panel)] md:hidden">
        {tabs.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={'end' in l ? (l as { end?: boolean }).end : false}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 border-t-2 py-2 text-[0.65rem] font-medium transition ${
                isActive
                  ? 'border-t-[var(--accent)] text-[var(--ink)]'
                  : 'border-t-transparent muted'
              }`
            }
          >
            <span className="font-mono text-base" aria-hidden>
              {l.glyph}
            </span>
            {l.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
