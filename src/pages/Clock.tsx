import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, rpcCode, rpcMessage } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Session } from '../lib/types'
import { elapsedLabel, formatClock, hoursLabel, minutesLabel } from '../lib/format'
import { Notice, PageHead, Spinner } from '../components/ui'

/**
 * The QR code on the learning-center wall points here (#/clock).
 *
 * The mentor never types a time. They type the day's code to clock in, and
 * tap once to clock out; the server stamps both instants. Everything on this
 * page that looks like a clock is a projection of server time, never the
 * device's own — see `offset` below.
 */

const CODE_LENGTH = 6

/** Six single-character boxes that behave like one field. */
function CodeInput({
  value,
  onChange,
  onComplete,
  disabled,
}: {
  value: string
  onChange: (next: string) => void
  onComplete: () => void
  disabled?: boolean
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])

  function setDigit(index: number, digit: string) {
    const next = value.padEnd(CODE_LENGTH, ' ').split('')
    next[index] = digit || ' '
    const joined = next.join('').replace(/\s+$/, '')
    onChange(joined.replace(/\s/g, ''))
  }

  return (
    <div className="flex gap-2" role="group" aria-label="Today’s six-digit code">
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
          className="readout h-16 w-full min-w-0 border-2 border-[var(--rule)] bg-[var(--panel)] text-center text-2xl font-bold focus:bg-[var(--accent)] focus:text-[var(--on-accent)] focus:outline-none disabled:opacity-40"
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
    const rows = (openRes.data as Session[] | null) ?? []
    setOpen(rows[0] ?? null)
    if (nowRes.data) setOffset(new Date(nowRes.data as string).getTime() - Date.now())
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // One interval drives the running readout. It only re-renders while a
  // session is actually open.
  useEffect(() => {
    if (!open) return
    const id = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [open])

  const elapsedMs = open ? Date.now() + offset - new Date(open.clock_in_at).getTime() : 0
  const elapsedMinutes = Math.floor(elapsedMs / 60000)

  /**
   * What clocking out right now would credit. Mirrors round_generous() in
   * the schema — shown so nobody is surprised by the number, and so a mentor
   * can see that staying five more minutes is not worth it.
   */
  const projected = useMemo(() => {
    const billed = Math.min(elapsedMinutes, settings.max_session_minutes)
    if (billed < settings.grace_minutes) return 0
    return (Math.ceil(billed / settings.round_minutes) * settings.round_minutes) / 60
  }, [elapsedMinutes, settings])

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

    const { data, error } = await supabase.rpc('clock_out', { p_note: note || null })

    if (error) {
      setError(rpcMessage(error))
    } else if (data == null) {
      // A null row means the session was under the grace window: the server
      // deleted it rather than credit it. Not an error, just nothing logged.
      setError(
        `That was under ${settings.grace_minutes} minutes, so nothing was logged. Clock in again when you actually start.`,
      )
      setOpen(null)
      setNote('')
    } else {
      setDone(data as Session)
      setOpen(null)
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
            ? 'Tap out when you leave. If you forget, the session is capped and an officer can fix it.'
            : `Type the six digits on the sticky note by the door. Time is measured for you — you never type an hour.`
        }
      />

      {error && (
        <div className="mb-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {done && (
        <div className="mb-6">
          <Notice tone="success">
            <strong>{hoursLabel(done.hours)} logged.</strong> You were in for{' '}
            {minutesLabel(done.raw_minutes)}, rounded up to the nearest{' '}
            {settings.round_minutes} minutes.{' '}
            <Link to="/hours" className="underline">
              See your hours
            </Link>
            .
          </Notice>
        </div>
      )}

      {open ? (
        /* ---- clocked in ------------------------------------------- */
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div className="panel-offset">
            <div className="panel p-8">
              <div className="flex items-center gap-2">
                <span className="live-dot size-2.5 bg-[var(--accent)]" aria-hidden />
                <span className="tag">Running since {formatClock(open.clock_in_at)}</span>
              </div>

              <p className="readout mt-4 text-6xl font-bold sm:text-7xl">
                {elapsedLabel(elapsedMs)}
              </p>

              <p className="mt-4 text-sm muted">
                Clock out now and you’d be credited{' '}
                <span className="mark font-semibold">{projected.toFixed(1)} hrs</span>.
              </p>

              {elapsedMinutes < settings.grace_minutes && (
                <p className="mt-2 text-sm muted">
                  Sessions under {settings.grace_minutes} minutes don’t log anything — that’s the
                  mis-tap guard.
                </p>
              )}
            </div>
          </div>

          <div className="panel space-y-4 p-6">
            <div>
              <label className="label" htmlFor="note">
                What you worked on (optional)
              </label>
              <textarea
                id="note"
                rows={4}
                className="field resize-y"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Algebra II review with two sophomores."
              />
            </div>

            <button
              type="button"
              onClick={() => void clockOut()}
              disabled={busy}
              className="btn btn-accent w-full py-3 text-base"
            >
              {busy ? 'Clocking out…' : 'Clock out'}
            </button>

            <p className="text-xs muted">
              Anything over {Math.round(settings.max_session_minutes / 60)} hours is capped and
              flagged for an officer, so a forgotten clock-out never becomes a full night.
            </p>
          </div>
        </div>
      ) : (
        /* ---- clocked out ------------------------------------------ */
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div className="panel-offset">
            <form
              className="panel p-8"
              onSubmit={(e) => {
                e.preventDefault()
                void clockIn()
              }}
            >
              <p className="tag">Today’s code</p>
              <div className="mt-3">
                <CodeInput
                  value={code}
                  onChange={setCode}
                  onComplete={() => void clockIn()}
                  disabled={busy}
                />
              </div>

              <button
                type="submit"
                disabled={busy || code.length < CODE_LENGTH}
                className="btn btn-primary mt-6 w-full py-3 text-base"
              >
                {busy ? 'Checking…' : 'Clock in'}
              </button>

              <p className="mt-4 text-xs muted">
                Signed in as {profile?.email}. The code is on the wall by the QR poster and changes
                every day at midnight.
              </p>
            </form>
          </div>

          <div className="panel p-6">
            <p className="tag">How the maths works</p>
            <ul className="mt-3 space-y-3 text-sm">
              <li className="flex gap-3">
                <span className="readout shrink-0 font-semibold">1</span>
                <span>
                  The clock starts when you tap <strong>Clock in</strong> and stops when you tap{' '}
                  <strong>Clock out</strong>. Neither time is typed by anyone.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="readout shrink-0 font-semibold">2</span>
                <span>
                  Time is credited in {settings.round_minutes}-minute blocks, always{' '}
                  <span className="mark font-semibold">rounded up</span>. Being a few minutes early
                  or late costs you nothing.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="readout shrink-0 font-semibold">3</span>
                <span>
                  So {settings.round_minutes + 5} minutes counts as a full hour, and{' '}
                  {settings.round_minutes - 5} minutes counts as{' '}
                  {(settings.round_minutes / 60).toFixed(1)}.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="readout shrink-0 font-semibold">4</span>
                <span>
                  Under {settings.grace_minutes} minutes logs nothing, so a stray tap doesn’t
                  become an hour.
                </span>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
