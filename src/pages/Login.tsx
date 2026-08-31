import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { isConfigured } from '../lib/supabase'
import { Notice, Spinner } from '../components/ui'
import Logo from '../components/Logo'

/**
 * A single centred column on the paper background — no split hero, no
 * blurred colour orbs. Key Club's login is a two-panel marketing page; this
 * one is a door, and looks like one.
 */
export default function Login() {
  const { session, loading, authError, signIn } = useAuth()
  const [busy, setBusy] = useState(false)

  if (loading) return <Spinner label="Checking the roster" />
  if (session) return <Navigate to="/" replace />

  async function handleSignIn() {
    setBusy(true)
    await signIn()
    setBusy(false)
  }

  return (
    <div className="grid min-h-dvh place-items-center px-6 py-16">
      <div className="enter w-full max-w-md">
        <div className="flex items-center gap-3">
          <Logo size={44} />
          <div>
            <p className="display text-xl">Mentoring Club</p>
            <p className="tag mt-0.5">Learning Center</p>
          </div>
        </div>

        <h1 className="display mt-10 text-4xl sm:text-5xl">
          Clock in.
          <br />
          <span className="mark">Log the hour.</span>
          <br />
          Go home.
        </h1>

        <p className="mt-5 text-sm muted">
          Members only. Sign in with the school Google account that’s on the mentor roster — there
          is no sign-up form.
        </p>

        {!isConfigured && (
          <div className="mt-6">
            <Notice tone="error">
              Supabase isn’t configured. Copy <code>.env.example</code> to <code>.env</code> and add
              your project URL and anon key.
            </Notice>
          </div>
        )}

        {authError && (
          <div className="mt-6">
            <Notice tone="error">{authError}</Notice>
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleSignIn()}
          disabled={busy || !isConfigured}
          className="btn btn-primary mt-8 w-full py-3.5 text-base"
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.46 14.97.5 12 .5a11 11 0 0 0-9.82 6.05l3.66 2.84c.87-2.6 3.3-4.64 6.16-4.64Z"
            />
          </svg>
          {busy ? 'Opening Google…' : 'Continue with Google'}
        </button>

        <p className="mt-6 border-t border-[var(--rule-soft)] pt-4 text-xs muted">
          Not on the roster? Ask an officer to add your address, then sign in again.
        </p>
      </div>
    </div>
  )
}
