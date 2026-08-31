import { useCallback, useEffect, useState } from 'react'
import { supabase, rpcMessage } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import type { DailyCode } from '../../lib/types'
import { formatClock, formatDate } from '../../lib/format'
import { Notice, Spinner } from '../ui'

/**
 * Today's code, for the sticky note under the QR poster.
 *
 * The code is never sent to a mentor's browser: `today_code()` is SECURITY
 * DEFINER and checks is_officer() itself, and `daily_codes` has no select
 * policy at all. This tab is the only place it is ever rendered.
 */
export default function CodeTab() {
  const { settings } = useAuth()
  const [code, setCode] = useState<DailyCode | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<'in' | 'out' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('today_code')
    if (error) setError(rpcMessage(error))
    else setCode(((data as DailyCode[] | null) ?? [])[0] ?? null)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function rotate(which: 'in' | 'out' | 'both') {
    const what =
      which === 'both' ? 'both codes' : which === 'in' ? 'the sign-in code' : 'the sign-out code'
    const ok = window.confirm(
      `Issue a new value for ${what}?\n\n` +
        'Anyone who already wrote down the old one will be turned away until the note ' +
        'is replaced. Sessions already running keep running — but whoever is on the ' +
        'clock will need the new sign-out code to finish.',
    )
    if (!ok) return

    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc('rotate_code', { p_which: which })
    if (error) setError(rpcMessage(error))
    else setCode(((data as DailyCode[] | null) ?? [])[0] ?? null)
    setBusy(false)
  }

  async function copy(which: 'in' | 'out') {
    if (!code) return
    await navigator.clipboard?.writeText((which === 'in' ? code.in_code : code.out_code).trim())
    setCopied(which)
    setTimeout(() => setCopied(null), 2000)
  }

  // The QR on the wall encodes THIS, and never has to be reprinted — only
  // the code beneath it changes.
  const clockUrl = `${settings.site_url?.replace(/\/+$/, '') ?? window.location.origin + window.location.pathname.replace(/\/+$/, '')}/#/clock`

  if (loading) return <Spinner label="Fetching today’s code" />

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        {/* Two codes, shown side by side so an officer copies the right one
            onto the right note. They are generated independently — knowing
            one tells you nothing about the other. */}
        {([
          {
            key: 'in' as const,
            label: 'Sign-in code',
            value: code?.in_code,
            hint: 'Goes on the note by the door, under the QR poster.',
          },
          {
            key: 'out' as const,
            label: 'Sign-out code',
            value: code?.out_code,
            hint: 'Goes on a second note at the desk. This is what stops a mentor clocking out from home.',
          },
        ]).map((c) => (
          <div key={c.key} className="panel p-6 text-center">
            <p className="tag">{c.label}</p>

            <p className="readout mt-3 text-4xl font-semibold tracking-[0.12em]">
              {c.value ? c.value.trim() : '——————'}
            </p>

            <p className="mt-3 text-sm muted">{c.hint}</p>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => void copy(c.key)}>
                {copied === c.key ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => void rotate(c.key)}
              >
                Reissue
              </button>
            </div>
          </div>
        ))}

        <p className="text-sm muted">
          Issued {code ? formatClock(code.created_at) : '—'} for {formatDate(code?.on_date)}. Both
          stop working at midnight ({settings.timezone}) and a fresh pair appears here on its own.
        </p>

        <button
          type="button"
          className="btn btn-ghost w-full"
          disabled={busy}
          onClick={() => void rotate('both')}
        >
          {busy ? 'Issuing…' : 'Reissue both'}
        </button>
      </div>

      <div className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}

        <div className="panel p-6">
          <p className="tag">The wall poster</p>
          <p className="mt-3 text-sm">
            The QR code is <strong>permanent</strong> — it points at the clock page and never
            changes. Generate it once from this URL and laminate it:
          </p>
          <code className="mt-3 block break-all border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 font-mono text-xs">
            {clockUrl}
          </code>
          <p className="mt-3 text-sm muted">
            Underneath it go <strong>two</strong> notes: the sign-in code by the door, and the
            sign-out code at the desk. Those two notes are the only part anyone has to replace each
            morning.
          </p>
        </div>

        <div className="panel p-6">
          <p className="tag">Why two codes</p>
          <p className="mt-3 text-sm muted">
            A QR code alone proves nothing — it can be photographed and scanned from home. A code on
            paper inside the room is evidence of being in the room. But one code would only prove
            it once: read it in the morning and you could clock out from anywhere that evening. A
            separate sign-out code means being at the desk to finish as well as to start.
          </p>
          <p className="mt-3 text-sm muted">
            Both are checked inside the database, so neither is ever sent to a mentor’s browser or
            readable from the network tab.
          </p>
        </div>

        <Notice>
          If someone photographs the sticky note and shares it, issue a new code and write the new
          one up. Nothing else needs changing.
        </Notice>
      </div>
    </div>
  )
}
