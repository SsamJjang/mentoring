import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, rpcCode, rpcMessage } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Session } from '../lib/types'
import {
  dateOf,
  elapsedLabel,
  formatClock,
  formatTimeOfDay,
  hoursLabel,
  minutesLabel,
} from '../lib/format'
import { Notice, PageHead, Spinner } from '../components/ui'

/**
 * The QR code on the learning-center wall points here (#/clock).
 *
 * The mentor never types a time. They type the day's sign-IN code to start
 * and the day's sign-OUT code to finish; the server stamps both instants.
 * Two codes rather than one because a single code, once read, works from
 * anywhere for the rest of the day — the second note is what makes leaving
 * prove presence too.
 *
 * Everything here that looks like a clock is a projection of SERVER time,
 * never the device's own — see `offset`.
 */

const CODE_LENGTH = 6

/**
 * The local instant a service date's cutoff falls at.
 *
 * Read in the device's timezone, which is the club's whenever someone is
 * standing in the room. Advisory either way: the server re-decides with
 * `cutoff_at()` in the club's own zone, and that is what counts.
 */
function cutoffFor(onDate: string, cutoffTime: string) {
  const [h, m] = cutoffTime.split(':')
  const d = dateOf(onDate)
  d.setHours(Number(h), Number(m), 0, 0)
  return d
}

/** Six single-character boxes that behave like one field. */
function CodeInput({
  value,
  onChange,
  onComplete,
  disabled,
  label,
}: {
  value: string
  onChange: (next: string) => void
  onComplete: () => void
  disabled?: boolean
  label: string
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])

  function setDigit(index: number, digit: string) {
    const next = value.padEnd(CODE_LENGTH, ' ').split('')
    next[index] = digit || ' '
    onChange(next.join('').replace(/\s+$/, '').replace(/\s/g, ''))
  }

  return (
    <div className="flex gap-2" role="group" aria-label={label}>
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          value={value[i] ?? ''}
          disabled={disabled}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={1}
          // The QR drops a mentor straight here on a phone, so the numeric
          // keypad should already be open when the page settles.
          autoFocus={i === 0}
          aria-label={`Digit ${i + 1}`}
          onChange={(e) => {
            // A paste lands entirely in one box; spread it across the rest.
            const digits = e.target.value.replace(/\D/g, '')
            if (digits.length > 1) {
              const merged = (value.slice(0, i) + digits).slice(0, CODE_LENGTH)
              onChange(merged)
              refs.current[Math.min(merged.length, CODE_LENGTH - 1)]?.focus()
              return
            }
            setDigit(i, digits)
            if (digits && i < CODE_LENGTH - 1) refs.current[i + 1]?.focus()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'Enter' && value.length === CODE_LENGTH) onComplete()
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowRight' && i < CODE_LENGTH - 1) refs.current[i + 1]?.focus()
          }}
          className="readout h-16 w-full min-w-0 rounded-lg border border-[var(--rule)] bg-[var(--panel)] text-center text-2xl font-semibold transition focus:border-[var(--accent)] focus:bg-[var(--accent-soft)] focus:text-[var(--accent-ink)] focus:outline-none disabled:opacity-40"
        />
      ))}
    </div>
  )
}

export default function Clock() {
  const { profile, settings } = useAuth()
  const [open, setOpen] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Session | null>(null)
  /** serverNow - deviceNow, in ms. Added to Date.now() everywhere below. */
  const [offset, setOffset] = useState(0)
  const [, tick] = useState(0)

  const load = useCallback(async () => {
    const [openRes, nowRes] = await Promise.all([
      supabase.rpc('my_open_session'),
      supabase.rpc('server_now'),
    ])
    setOpen(((openRes.data as Session[] | null) ?? [])[0] ?? null)
    if (nowRes.data) setOffset(new Date(nowRes.data as string).getTime() - Date.now())
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // One interval drives the running readout, and only while a session is open.
  useEffect(() => {
    if (!open) return
    const id = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [open])

  const serverNow = Date.now() + offset
  const elapsedMs = open ? serverNow - new Date(open.clock_in_at).getTime() : 0
  const elapsedMinutes = Math.floor(elapsedMs / 60000)

  const cutoffLabel = formatTimeOfDay(settings.cutoff_time)
  const cutoff = useMemo(
    () => cutoffFor(open?.on_date ?? new Date().toISOString().slice(0, 10), settings.cutoff_time),
    [open?.on_date, settings.cutoff_time],
  )
  const pastCutoff = serverNow > cutoff.getTime()

  /**
   * What clocking out right now would credit. Mirrors round_generous() and
   * the cutoff rule in the schema, so the number on screen is the number the
   * server will write — and so a mentor can see the deadline coming.
   */
  const projected = useMemo(() => {
    if (pastCutoff) return 0
    if (elapsedMinutes < settings.grace_minutes) return 0
    return (Math.ceil(elapsedMinutes / settings.round_minutes) * settings.round_minutes) / 60
  }, [elapsedMinutes, settings, pastCutoff])

  async function clockIn() {
    setBusy(true)
    setError(null)
    setDone(null)

    const { data, error } = await supabase.rpc('clock_in', { p_code: code })

    if (error) {
      setError(rpcMessage(error))
      // A wrong code clears the boxes; anything else keeps them, because the
      // code was probably right and something else went wrong.
      if (rpcCode(error) === 'bad_code') setCode('')
    } else {
      setOpen(data as Session)
      setCode('')
    }
    setBusy(false)
  }

  async function clockOut() {
    setBusy(true)
    setError(null)

    const { data, error } = await supabase.rpc('clock_out', {
      p_code: code,
      p_note: note || null,
    })

    if (error) {
      setError(rpcMessage(error))
      if (rpcCode(error) === 'bad_code') setCode('')
    } else if (data == null) {
      // A null row means the session was under the grace window: the server
      // deleted it rather than credit it. Not an error, just nothing logged.
      setError(
        `That was under ${settings.grace_minutes} minutes, so nothing was logged. Clock in again when you actually start.`,
      )
      setOpen(null)
      setCode('')
      setNote('')
    } else {
      setDone(data as Session)
      setOpen(null)
      setCode('')
      setNote('')
    }
    setBusy(false)
  }

  if (loading) return <Spinner label="Checking the desk" />

  return (
    <div className="enter">
      <PageHead
        tag="Learning Center"
        title={open ? 'You’re on the clock' : 'Clock in'}
        subtitle={
          open
            ? `Tap out with the sign-out code before ${cutoffLabel}. After that the session doesn’t count.`
            : 'Type the six digits on the sign-in note by the door. Time is measured for you — you never type an hour.'
        }
      />

      {error && (
        <div className="mb-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {done && (
        <div className="mb-6">
          <Notice tone={done.voided ? 'error' : 'success'}>
            {done.voided ? (
              <>
                <strong>Nothing was logged.</strong> That session was still open at {cutoffLabel},
                so it doesn’t count. Tell an officer if you really were here — they can correct it.
              </>
            ) : (
              <>
                <strong>{hoursLabel(done.hours)} logged.</strong> You were in for{' '}
                {minutesLabel(done.raw_minutes)}, rounded up to the nearest{' '}
                {settings.round_minutes} minutes.{' '}
                <Link to="/hours" className="underline">
                  See your hours
                </Link>
                .
              </>
            )}
          </Notice>
        </div>
      )}

      {open ? (
        /* ---- clocked in ------------------------------------------- */
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="panel-offset">
            <div className="panel p-8">
              <div className="flex items-center gap-2">
                <span className="live-dot size-2.5 rounded-full bg-[var(--sage)]" aria-hidden />
                <span className="tag">Running since {formatClock(open.clock_in_at)}</span>
              </div>

              <p className="readout mt-4 text-4xl font-semibold sm:text-5xl">
                {elapsedLabel(elapsedMs)}
              </p>

              {pastCutoff ? (
                <p className="mt-4 text-sm">
                  It’s past {cutoffLabel}, so this session{' '}
                  <span className="mark font-medium">will not count</span>. Clock out anyway so the
                  desk is clear, then ask an officer to correct it.
                </p>
              ) : (
                <p className="mt-4 text-sm muted">
                  Clock out now and you’d be credited{' '}
                  <span className="mark font-medium">{projected.toFixed(1)} hrs</span>.
                </p>
              )}

              {!pastCutoff && elapsedMinutes < settings.grace_minutes && (
                <p className="mt-2 text-sm muted">
                  Sessions under {settings.grace_minutes} minutes don’t log anything — that’s the
                  mis-tap guard.
                </p>
              )}
            </div>
          </div>

          <form
            className="panel space-y-4 p-6"
            onSubmit={(e) => {
              e.preventDefault()
              void clockOut()
            }}
          >
            <div>
              <span className="label">Sign-out code</span>
              <CodeInput
                value={code}
                onChange={setCode}
                onComplete={() => void clockOut()}
                disabled={busy}
                label="Today’s sign-out code"
              />
              <p className="mt-2 text-xs muted">
                A different six digits from the one you came in with — it’s on the second note at
                the desk.
              </p>
            </div>

            <div>
              <label className="label" htmlFor="note">
                What you worked on (optional)
              </label>
              <textarea
                id="note"
                rows={3}
                className="field resize-y"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Algebra II review with two sophomores."
              />
            </div>

            <button
              type="submit"
              disabled={busy || code.length < CODE_LENGTH}
              className="btn btn-accent w-full py-3 text-base"
            >
              {busy ? 'Clocking out…' : 'Clock out'}
            </button>
          </form>
        </div>
      ) : (
        /* ---- clocked out ------------------------------------------ */
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="panel-offset">
            <form
              className="panel p-8"
              onSubmit={(e) => {
                e.preventDefault()
                void clockIn()
              }}
            >
              <span className="label">Sign-in code</span>
              <CodeInput
                value={code}
                onChange={setCode}
                onComplete={() => void clockIn()}
                disabled={busy}
                label="Today’s sign-in code"
              />

              <button
                type="submit"
                disabled={busy || code.length < CODE_LENGTH}
                className="btn btn-primary mt-6 w-full py-3 text-base"
              >
                {busy ? 'Checking…' : 'Clock in'}
              </button>

              <p className="mt-4 text-xs muted">
                Signed in as {profile?.email}. Both codes change every day at midnight.
              </p>
            </form>
          </div>

          <div className="panel p-6">
            <p className="tag">How it works</p>
            <ul className="mt-3 space-y-3 text-sm">
              <li className="flex gap-3">
                <span className="readout shrink-0 muted">1</span>
                <span>
                  The sign-in code starts your clock. A different sign-out code stops it — so you
                  have to be at the desk at both ends.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="readout shrink-0 muted">2</span>
                <span>
                  Time is credited in {settings.round_minutes}-minute blocks, always{' '}
                  <span className="mark font-medium">rounded up</span>. A few minutes early or late
                  costs you nothing.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="readout shrink-0 muted">3</span>
                <span>
                  So {settings.round_minutes + 5} minutes counts as a full hour, and{' '}
                  {settings.round_minutes - 5} minutes counts as{' '}
                  {(settings.round_minutes / 60).toFixed(1)}.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="readout shrink-0 muted">4</span>
                <span>
                  <strong>Clock out before {cutoffLabel}.</strong> A session still open then is
                  worth nothing at all — it isn’t capped, it’s cancelled.
                </span>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
