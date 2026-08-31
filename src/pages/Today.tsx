import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Absence, MentorHours, Post, Session, Shift } from '../lib/types'
import { formatClock, formatTimeOfDay, hoursLabel } from '../lib/format'
import { WEEKDAY_SHORT, nextShiftFor, shiftsOn } from '../lib/schedule'
import { Avatar, Empty, Notice, Readout, Section, Spinner } from '../components/ui'
import PostCard from '../components/PostCard'

const SHIFT_SELECT =
  '*, profile:profiles!user_id(id, full_name, avatar_url, grade, subjects), location:locations!location_id(*)'

/**
 * The landing page answers three questions in order: am I on the clock, when
 * am I next on the desk, and what did I miss. Everything else is a link.
 */
export default function Today() {
  const { profile, settings } = useAuth()
  const [open, setOpen] = useState<Session | null>(null)
  const [shifts, setShifts] = useState<Shift[]>([])
  const [absences, setAbsences] = useState<Absence[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [mine, setMine] = useState<MentorHours | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profile) return
    let cancelled = false

    Promise.all([
      supabase.rpc('my_open_session'),
      supabase.from('shifts').select(SHIFT_SELECT).eq('active', true),
      supabase.from('absences').select('*'),
      supabase
        .from('posts')
        .select('*, author:profiles!author_id(id, full_name, avatar_url)')
        .eq('published', true)
        .order('pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(4),
      supabase.from('mentor_hours').select('*').eq('user_id', profile.id).maybeSingle(),
    ]).then(([openRes, shiftRes, absenceRes, postRes, hoursRes]) => {
      if (cancelled) return
      setOpen(((openRes.data as Session[] | null) ?? [])[0] ?? null)
      setShifts((shiftRes.data as Shift[]) ?? [])
      setAbsences((absenceRes.data as Absence[]) ?? [])
      setPosts((postRes.data as Post[]) ?? [])
      setMine(hoursRes.data as MentorHours | null)
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [profile])

  if (loading) return <Spinner label="Opening up" />

  const today = new Date()
  const onDeskToday = shiftsOn(shifts, today)
  const next = profile ? nextShiftFor(shifts, profile.id, absences) : null
  const total = Number(mine?.total_hours ?? 0)
  const goal = Number(settings.hours_goal)
  const pct = goal > 0 ? Math.min(100, Math.round((total / goal) * 100)) : 0

  return (
    <div className="enter space-y-12">
      {/* Greeting — left-aligned, mono date above a heavy title. */}
      <header className="border-b-2 border-[var(--rule)] pb-6">
        <p className="tag">
          {today.toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </p>
        <h1 className="display mt-2 text-4xl sm:text-5xl">
          {profile?.full_name.split(' ')[0] ?? 'Hello'}.
        </h1>
      </header>

      {/* The clock is the first thing on the page, always. */}
      {open ? (
        <Notice tone="success">
          You’ve been clocked in since <strong>{formatClock(open.clock_in_at)}</strong>.{' '}
          <Link to="/clock" className="underline">
            Clock out
          </Link>{' '}
          when you leave.
        </Notice>
      ) : (
        <div className="panel-offset">
          <div className="panel flex flex-wrap items-center gap-4 p-6">
            <div className="min-w-0 flex-1">
              <p className="tag">At the desk?</p>
              <p className="display mt-1 text-2xl">Clock in with today’s code</p>
              <p className="mt-1 text-sm muted">
                Scan the QR by the door, or tap through here. Time is credited in{' '}
                {settings.round_minutes}-minute blocks, rounded up.
              </p>
            </div>
            <Link to="/clock" className="btn btn-accent px-6 py-3 text-base">
              Clock in
            </Link>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Readout value={total.toFixed(1)} label="Your hours" accent />
        <Readout value={`${pct}%`} label={`Of ${goal} goal`} />
        <Readout value={mine?.session_count ?? 0} label="Sessions" />
      </div>

      <Section
        tag="Next up"
        title="Your shift"
        action={
          <Link to="/schedule" className="text-sm font-semibold underline">
            Full week →
          </Link>
        }
      >
        {next ? (
          <div className="panel flex flex-wrap items-center gap-4 p-5">
            <div className="readout border border-[var(--rule)] bg-[var(--accent)] px-4 py-3 text-center text-[var(--on-accent)]">
              <div className="text-xs font-medium">{WEEKDAY_SHORT[next.date.getDay()]}</div>
              <div className="text-2xl font-bold">{next.date.getDate()}</div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="display text-lg">
                {formatTimeOfDay(next.shift.starts_at)}–{formatTimeOfDay(next.shift.ends_at)}
              </p>
              <p className="mt-0.5 text-sm muted">
                {next.shift.location?.name ?? 'Location TBC'}
                {next.shift.location?.room && ` · ${next.shift.location.room}`}
              </p>
            </div>
            <Link to="/schedule" className="btn btn-ghost">
              Can’t make it?
            </Link>
          </div>
        ) : (
          <Empty title="No upcoming shift">
            You’re not on the rota for the next two weeks. An officer assigns shifts from the admin
            page.
          </Empty>
        )}
      </Section>

      <Section tag="Coverage" title={`On the desk ${WEEKDAY_SHORT[today.getDay()]}`}>
        {onDeskToday.length === 0 ? (
          <Empty title="Nobody scheduled today" />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {onDeskToday.map((s) => (
              <li key={s.id} className="panel flex items-center gap-3 p-4">
                <Avatar name={s.profile?.full_name ?? '?'} url={s.profile?.avatar_url} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.profile?.full_name}</p>
                  <p className="readout text-xs muted">
                    {formatTimeOfDay(s.starts_at)}–{formatTimeOfDay(s.ends_at)}
                    {s.location && ` · ${s.location.name}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        tag="Board"
        title="Notices"
        action={
          <Link to="/notices" className="text-sm font-semibold underline">
            All notices →
          </Link>
        }
      >
        {posts.length === 0 ? (
          <Empty title="Nothing posted yet" />
        ) : (
          <div className="border-t border-[var(--rule)]">
            {posts.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
          </div>
        )}
      </Section>

      <p className="border-t border-[var(--rule-soft)] pt-4 text-xs muted">
        Lifetime credit: {hoursLabel(total)} across {mine?.session_count ?? 0} sessions.
      </p>
    </div>
  )
}
