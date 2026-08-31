import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Spinner } from './ui'

/**
 * Gate for every signed-in page.
 *
 * A session with no readable profile means the account exists in auth but
 * the roster row is gone or deactivated — RLS is denying reads. That is a
 * revoked mentor, not a loading state.
 */
export default function ProtectedRoute({
  children,
  officerOnly = false,
}: {
  children: React.ReactNode
  officerOnly?: boolean
}) {
  const { session, profile, loading, isOfficer, signOut } = useAuth()
  const location = useLocation()

  if (loading) return <Spinner label="Checking the roster" />

  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />

  if (!profile) {
    return (
      <div className="mx-auto max-w-md px-6 py-24">
        <p className="tag">Access</p>
        <h1 className="display mt-2 text-3xl">This account is inactive</h1>
        <p className="mt-3 text-sm muted">
          You are signed in, but this address is no longer on the mentor roster. Ask an officer to
          reactivate it.
        </p>
        <button type="button" className="btn btn-ghost mt-6" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    )
  }

  if (officerOnly && !isOfficer) return <Navigate to="/" replace />

  return <>{children}</>
}
