import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import type { ClubSettings } from '../../lib/types'
import { Notice, Spinner } from '../ui'

/**
 * The numbers that govern the clock. They live in the database rather than
 * in the code so a club can tighten or loosen them without a redeploy — and
 * so the rule the mentor is shown on the clock page is always the rule the
 * server is actually applying.
 */
export default function SettingsTab() {
  const { refreshProfile } = useAuth()
  const [settings, setSettings] = useState<ClubSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    supabase
      .from('club_settings')
      .select('*')
      .maybeSingle()
      .then(({ data }) => setSettings(data as ClubSettings | null))
  }, [])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!settings) return
    setSaving(true)
    setMsg(null)

    const { error } = await supabase
      .from('club_settings')
      .update({
        club_name: settings.club_name,
        school_year: settings.school_year,
        timezone: settings.timezone.trim(),
        hours_goal: Number(settings.hours_goal),
        round_minutes: Number(settings.round_minutes),
        grace_minutes: Number(settings.grace_minutes),
        max_session_minutes: Number(settings.max_session_minutes),
        absence_notice_hours: Number(settings.absence_notice_hours),
        site_url: settings.site_url || null,
      })
      .eq('id', true)

    if (error) setMsg({ tone: 'error', text: error.message })
    else {
      setMsg({ tone: 'success', text: 'Saved. Everyone sees the new rules on their next load.' })
      await refreshProfile()
    }
    setSaving(false)
  }

  if (!settings) return <Spinner />

  const example = (mins: number) =>
    ((Math.ceil(mins / settings.round_minutes) * settings.round_minutes) / 60).toFixed(1)

  return (
    <form onSubmit={save} className="panel max-w-2xl space-y-6 p-6">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Club name</label>
          <input
            className="field"
            value={settings.club_name}
            onChange={(e) => setSettings({ ...settings, club_name: e.target.value })}
          />
        </div>
        <div>
          <label className="label">School year</label>
          <input
            className="field"
            value={settings.school_year}
            onChange={(e) => setSettings({ ...settings, school_year: e.target.value })}
          />
        </div>
        <div>
          <label className="label">Timezone</label>
          <input
            className="field"
            value={settings.timezone}
            onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
            placeholder="Asia/Seoul"
          />
          <p className="mt-1 text-xs muted">
            An IANA name. This is what decides when the daily code rolls over.
          </p>
        </div>
        <div>
          <label className="label">Yearly hours goal</label>
          <input
            type="number"
            min="1"
            className="field"
            value={settings.hours_goal}
            onChange={(e) => setSettings({ ...settings, hours_goal: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="border-t border-[var(--rule)] pt-5">
        <h3 className="display text-lg">The clock</h3>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Round up to (minutes)</label>
            <input
              type="number"
              min="5"
              max="120"
              step="5"
              className="field"
              value={settings.round_minutes}
              onChange={(e) => setSettings({ ...settings, round_minutes: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label">Ignore sessions under (minutes)</label>
            <input
              type="number"
              min="0"
              max="60"
              className="field"
              value={settings.grace_minutes}
              onChange={(e) => setSettings({ ...settings, grace_minutes: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label">Cap a session at (minutes)</label>
            <input
              type="number"
              min="30"
              className="field"
              value={settings.max_session_minutes}
              onChange={(e) =>
                setSettings({ ...settings, max_session_minutes: Number(e.target.value) })
              }
            />
            <p className="mt-1 text-xs muted">A forgotten clock-out stops here and gets flagged.</p>
          </div>
          <div>
            <label className="label">Absence notice (hours)</label>
            <input
              type="number"
              min="0"
              className="field"
              value={settings.absence_notice_hours}
              onChange={(e) =>
                setSettings({ ...settings, absence_notice_hours: Number(e.target.value) })
              }
            />
            <p className="mt-1 text-xs muted">
              How far ahead a mentor must call out. Officers can always override.
            </p>
          </div>
        </div>

        <div className="mt-4 border border-[var(--rule)] bg-[var(--paper)] p-4">
          <p className="tag">With these numbers</p>
          <ul className="readout mt-2 space-y-1 text-sm">
            <li>5 min in the room → {Number(5) < settings.grace_minutes ? 'nothing logged' : `${example(5)} hrs`}</li>
            <li>{settings.round_minutes - 5} min → {example(settings.round_minutes - 5)} hrs</li>
            <li>{settings.round_minutes + 5} min → {example(settings.round_minutes + 5)} hrs</li>
            <li>120 min → {example(120)} hrs</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[var(--rule)] pt-5">
        <label className="label">Site URL</label>
        <input
          className="field"
          value={settings.site_url ?? ''}
          onChange={(e) => setSettings({ ...settings, site_url: e.target.value })}
          placeholder="https://mentoring.pages.dev"
        />
        <p className="mt-1 text-xs muted">
          Used to build the QR code’s target on the Daily code tab. Set it once the site is live.
        </p>
      </div>

      <button type="submit" className="btn btn-primary" disabled={saving}>
        {saving ? 'Saving…' : 'Save settings'}
      </button>
    </form>
  )
}
