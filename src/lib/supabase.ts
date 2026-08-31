import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = Boolean(url && anonKey)

if (!isConfigured) {
  console.warn(
    'Supabase is not configured. Copy .env.example to .env and fill in ' +
      'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
  )
}

export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'anon', {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

/**
 * Where Google sends the browser back to. Hash routing means the app lives
 * at the document root no matter which host serves it, so the origin plus
 * the deploy sub-path is exactly right — root on Cloudflare Pages,
 * /mentoring/ on a GitHub Pages project site.
 */
export function redirectUrl() {
  return window.location.origin + window.location.pathname
}

/**
 * Postgres raises errors as `tag: human sentence`. The tag is for us; the
 * sentence is for the mentor standing at the desk. Strip the tag and any
 * PostgREST framing so the UI can show the sentence on its own.
 */
export function rpcMessage(error: { message?: string } | null | undefined): string {
  const raw = error?.message ?? 'Something went wrong.'
  const cleaned = raw
    .replace(/^.*?\b(?:P0001|22023|42501)\b[:\s]*/i, '')
    .replace(/^[a-z_]+:\s*/, '')
    .trim()
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1) || raw
}

/** The machine-readable half of the same error, for branching on. */
export function rpcCode(error: { message?: string } | null | undefined): string | null {
  return /(^|\s)([a-z][a-z_]{3,}):/.exec(error?.message ?? '')?.[2] ?? null
}
