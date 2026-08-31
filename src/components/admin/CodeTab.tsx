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
  const [copied, setCopied] = useState(false)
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

  async function rotate() {
    const ok = window.confirm(
      'Issue a new code for today?\n\n' +
        'Anyone who already wrote down the old one will be turned away until ' +
        'the sticky note is replaced. Sessions already running are unaffected.',
    )
    if (!ok) return

    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc('rotate_code')
    if (error) setError(rpcMessage(error))
    else setCode(((data as DailyCode[] | null) ?? [])[0] ?? null)
    setBusy(false)
  }

  async function copy() {
    if (!code) return
    await navigator.clipboard?.writeText(code.code.trim())
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // The QR on the wall encodes THIS, and never has to be reprinted — only
  // the code beneath it changes.
  const clockUrl = `${settings.site_url?.replace(/\/+$/, '') ?? window.location.origin + window.location.pathname.replace(/\/+$/, '')}/#/clock`

  if (loading) return <Spinner label="Fetching today’s code" />

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <div className="panel-offset">
        <div className="panel p-8 text-center">
          <p className="tag">Code for {formatDate(code?.on_date)}</p>

          <p className="readout mt-4 text-6xl font-bold tracking-[0.15em] sm:text-7xl">
            {code ? code.code.trim() : '——————'}
          </p>

          <p className="mt-4 text-sm muted">
            Issued {code ? formatClock(code.created_at) : '—'}. It stops working at midnight
            ({settings.timezone}) and a new one appears here on its own.
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void rotate()}>
              {busy ? 'Issuing…' : 'Issue a new one'}
            </button>
          </div>
        </div>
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
            Underneath it, stick a note with the six digits above. That note is the only part
            anyone has to replace each morning.
          </p>
        </div>

        <div className="panel p-6">
          <p className="tag">Why a code at all</p>
          <p className="mt-3 text-sm muted">
            A QR code alone proves nothing — it can be photographed and scanned from home. The code
            is written on paper inside the room, so having it is evidence of being in the room. It
            is checked inside the database, so it is never sent to a mentor’s browser and cannot be
            read out of the network tab.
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
