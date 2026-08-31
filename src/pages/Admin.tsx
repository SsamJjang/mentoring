import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Session } from '../lib/types'
import { dayKey } from '../lib/format'
import { PageHead, Readout } from '../components/ui'
import CodeTab from '../components/admin/CodeTab'
import SessionsTab from '../components/admin/SessionsTab'
import ScheduleTab from '../components/admin/ScheduleTab'
import RosterTab from '../components/admin/RosterTab'
import NoticesTab from '../components/admin/NoticesTab'
import SettingsTab from '../components/admin/SettingsTab'

type Tab = 'code' | 'sessions' | 'schedule' | 'roster' | 'notices' | 'settings'

const TABS: { key: Tab; label: string }[] = [
  { key: 'code', label: 'Daily code' },
  { key: 'sessions', label: 'Hours' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'roster', label: 'Roster' },
  { key: 'notices', label: 'Notices' },
  { key: 'settings', label: 'Settings' },
]

export default function Admin() {
  // The code is the tab an officer opens this page for, so it opens first.
  const [tab, setTab] = useState<Tab>('code')
  const [counts, setCounts] = useState({ onClock: 0, todayHours: 0, mentors: 0, shifts: 0 })

  useEffect(() => {
    async function load() {
      const today = dayKey(new Date())
      const [sessions, mentors, shifts] = await Promise.all([
        supabase.from('sessions').select('hours, clock_out_at, on_date').eq('on_date', today),
        supabase.from('mentors').select('email', { count: 'exact', head: true }),
        supabase.from('shifts').select('id', { count: 'exact', head: true }).eq('active', true),
      ])
      const rows = (sessions.data as Pick<Session, 'hours' | 'clock_out_at'>[]) ?? []
      setCounts({
        onClock: rows.filter((r) => !r.clock_out_at).length,
        todayHours: rows.reduce((sum, r) => sum + Number(r.hours ?? 0), 0),
        mentors: mentors.count ?? 0,
        shifts: shifts.count ?? 0,
      })
    }
    void load()
  }, [tab])

  return (
    <div className="enter">
      <PageHead
        tag="Officers only"
        title="Admin"
        subtitle="The daily code, the rota, the hours log, and the roster."
        action={
          <Link to="/admin/notices/new" className="btn btn-primary">
            + New notice
          </Link>
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Readout value={counts.onClock} label="On the clock" accent />
        <Readout value={counts.todayHours.toFixed(1)} label="Hours today" />
        <Readout value={counts.mentors} label="On roster" />
        <Readout value={counts.shifts} label="Weekly shifts" />
      </div>

      {/* Tabs are a single bordered strip with hard dividers, matching the
          filter control on the notices page. */}
      <div className="mb-6 flex overflow-x-auto border border-[var(--rule)]">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            aria-pressed={tab === t.key}
            className={`shrink-0 border-r border-[var(--rule)] px-4 py-2 text-sm font-medium transition last:border-r-0 ${
              tab === t.key ? 'bg-[var(--ink)] text-[var(--paper)]' : 'muted hover:bg-[var(--panel)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'code' && <CodeTab />}
      {tab === 'sessions' && <SessionsTab />}
      {tab === 'schedule' && <ScheduleTab />}
      {tab === 'roster' && <RosterTab />}
      {tab === 'notices' && <NoticesTab />}
      {tab === 'settings' && <SettingsTab />}
    </div>
  )
}
