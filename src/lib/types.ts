export type Role = 'mentor' | 'officer' | 'admin'
export type Category = 'news' | 'notice'

export interface Profile {
  id: string
  email: string
  full_name: string
  grade: number | null
  graduation_year: number | null
  phone: string | null
  role: Role
  avatar_url: string | null
  pronouns: string | null
  /** Free text — 'Algebra II, Chemistry'. Not a lookup table on purpose. */
  subjects: string | null
  bio: string | null
  created_at: string
  updated_at: string
}

export interface Mentor {
  email: string
  full_name: string
  grade: number | null
  graduation_year: number | null
  phone: string | null
  role: Role
  active: boolean
  notes: string | null
  created_at: string
}

export interface ClubLocation {
  id: string
  name: string
  room: string | null
  sort_order: number
  active: boolean
}

export interface Shift {
  id: string
  user_id: string
  /** 0 = Sunday, matching JS Date#getDay(). */
  weekday: number
  location_id: string | null
  /** 'HH:MM:SS' as Postgres returns it. */
  starts_at: string
  ends_at: string
  active: boolean
  note: string | null
  created_at: string
  profile?: Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'grade' | 'subjects'> | null
  location?: ClubLocation | null
}

export interface Absence {
  id: string
  shift_id: string
  user_id: string
  on_date: string
  reason: string | null
  created_at: string
  profile?: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null
  shift?: Shift | null
}

export interface Session {
  id: string
  user_id: string
  on_date: string
  clock_in_at: string
  clock_out_at: string | null
  /** What the clock measured, before rounding. Null while still running. */
  raw_minutes: number | null
  /** What was credited, after rounding up to the nearest unit. */
  hours: number | null
  note: string | null
  source: 'clock' | 'manual'
  /** Closed by the system rather than by the mentor tapping out. */
  auto_closed: boolean
  /** Settled but worth nothing — not clocked out before the cutoff. */
  voided: boolean
  edited_by: string | null
  created_at: string
  profile?: Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'grade'> | null
}

export interface MentorHours {
  user_id: string
  total_hours: number
  session_count: number
  last_served_on: string | null
}

export interface Post {
  id: string
  slug: string
  title: string
  summary: string | null
  body: string
  category: Category
  cover_url: string | null
  pinned: boolean
  published: boolean
  author_id: string | null
  created_at: string
  updated_at: string
  author?: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null
}

export interface ClubSettings {
  id: boolean
  club_name: string
  school_year: string
  timezone: string
  round_minutes: number
  grace_minutes: number
  /** Local 'HH:MM:SS'. A session not closed by this counts for nothing. */
  cutoff_time: string
  absence_notice_hours: number
  site_url: string | null
}

export interface DailyCode {
  on_date: string
  /** Posted by the door — needed to start a session. */
  in_code: string
  /** Posted alongside it — needed to finish one, so leaving proves presence too. */
  out_code: string
  created_at: string
  /** Which officer issued them. */
  created_by: string | null
}

export const ROLE_LABEL: Record<Role, string> = {
  mentor: 'Mentor',
  officer: 'Officer',
  admin: 'Admin',
}

export const CATEGORY_LABEL: Record<Category, string> = {
  news: 'News',
  notice: 'Notice',
}

export function isOfficer(role: Role | undefined) {
  return role === 'admin' || role === 'officer'
}
