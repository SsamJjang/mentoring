import { Suspense, lazy } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import Shell from './components/Shell'
import ProtectedRoute from './components/ProtectedRoute'
import Login from './pages/Login'
import Today from './pages/Today'
import Clock from './pages/Clock'
import Schedule from './pages/Schedule'
import Hours from './pages/Hours'
import Notices from './pages/Notices'
import NoticeDetail from './pages/NoticeDetail'
import Mentors from './pages/Mentors'
import MentorProfile from './pages/MentorProfile'
import MyProfile from './pages/MyProfile'
import Admin from './pages/Admin'
import { Empty, Spinner } from './components/ui'

// The rich text editor pulls in ProseMirror, which roughly triples the
// bundle. Only officers opening the editor should pay for it.
const NoticeEditor = lazy(() => import('./pages/NoticeEditor'))

/**
 * Hash routing on purpose: the app ships as static files to Cloudflare Pages
 * or GitHub Pages, neither of which is configured here to rewrite deep links
 * back to index.html. It also keeps the QR code's target — #/clock — stable
 * whatever host the site ends up on.
 */
export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route
            element={
              <ProtectedRoute>
                <Shell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Today />} />
            <Route path="clock" element={<Clock />} />
            <Route path="schedule" element={<Schedule />} />
            <Route path="hours" element={<Hours />} />
            <Route path="notices" element={<Notices />} />
            <Route path="notices/:slug" element={<NoticeDetail />} />
            <Route path="mentors" element={<Mentors />} />
            <Route path="mentors/:id" element={<MentorProfile />} />
            <Route path="me" element={<MyProfile />} />

            <Route
              path="admin"
              element={
                <ProtectedRoute officerOnly>
                  <Admin />
                </ProtectedRoute>
              }
            />
            <Route
              path="admin/notices/:id"
              element={
                <ProtectedRoute officerOnly>
                  <Suspense fallback={<Spinner label="Loading the editor" />}>
                    <NoticeEditor />
                  </Suspense>
                </ProtectedRoute>
              }
            />

            <Route
              path="*"
              element={<Empty title="Page not found">That link doesn’t go anywhere.</Empty>}
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </HashRouter>
  )
}
