import { useEffect, useRef, useState } from 'react'
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import Navbar from './components/Navbar'
import Home from './pages/Home'
import Directory from './pages/Directory'
import OrgPage from './pages/OrgPage'
import Login from './pages/Login'
import Admin from './pages/Admin'
import OrgRepDashboard from './pages/OrgRepDashboard'
import PageBuilder from './pages/PageBuilder'
import Profile from './pages/Profile'
import FeeClearance from './pages/FeeClearance'
import { supabase } from './lib/supabaseClient'
import { getCurrentRole, signOut } from './lib/auth'
import { setDocumentTitle } from './lib/documentTitle'

// Tab title per route. Org pages (/org/:slug) set their own title (the org's name).
const ROUTE_TITLES = {
  '/': 'Home',
  '/organizations': 'Organizations',
  '/payment': 'Fee Clearance',
  '/login': 'Login',
  '/profile': 'Profile',
  '/admin': 'Admin',
  '/dashboard': 'My Organization',
  '/dashboard/builder': 'Page Builder',
}

const FullPageLoader = () => (
  <div className="flex items-center justify-center gap-2 py-24 text-slate-400">
    <Loader2 className="h-5 w-5 animate-spin" /> Loading…
  </div>
)

// Defined at module scope (NOT inside App) so its component identity is stable —
// otherwise every App re-render (e.g. an auth event on tab focus) would remount
// the guarded page and wipe its state.
const Guard = ({ authReady, session, roleResolved, role, allow, children }) => {
  if (!authReady || (session && !roleResolved)) return <FullPageLoader />
  if (!session) return <Navigate to="/login" replace />
  if (allow && role !== allow) {
    return <Navigate to={role === 'org_rep' ? '/dashboard' : role === 'admin' ? '/admin' : '/'} replace />
  }
  return children
}

// Neutral "Dashboard" target: waits for the role to resolve, then sends the user
// to the correct dashboard. Avoids guessing /admin before role is known.
const DashboardRedirect = ({ authReady, session, roleResolved, role }) => {
  if (!authReady || (session && !roleResolved)) return <FullPageLoader />
  if (!session) return <Navigate to="/login" replace />
  if (role === 'admin') return <Navigate to="/admin" replace />
  if (role === 'org_rep') return <Navigate to="/dashboard" replace />
  return <Navigate to="/" replace />
}

const App = () => {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [session, setSession] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [role, setRole] = useState(null)
  // The user id the current `role` was resolved for. "Resolved" is derived from
  // it, so a session that just arrived is never treated as resolved with the
  // previous (logged-out) role — that race used to bounce /admin and
  // /dashboard/builder to Home on reload or direct link.
  const [roleUserId, setRoleUserId] = useState(undefined)
  // Bumped on token refresh so a role lookup that FAILED (e.g. because the JWT
  // had expired while the tab was idle) gets another try with the fresh token.
  const [roleCheck, setRoleCheck] = useState(0)
  // Only re-check after a failure. Re-checking on every refresh is a loop when
  // the device clock is wrong: each check sees an "expired" token, refreshes,
  // fires TOKEN_REFRESHED, checks again… until Supabase rejects the reused
  // refresh token and signs the user out (looked like "login, then kicked out").
  const roleFailed = useRef(false)

  // Supabase auth state is the source of truth for whether someone is logged in.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession)
      if (event === 'TOKEN_REFRESHED' && roleFailed.current) {
        roleFailed.current = false
        setRoleCheck((n) => n + 1)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // Resolve role when the user changes (stable id avoids refresh loops). RPC
  // errors are retried with backoff instead of being treated as "no role" —
  // caching a null role used to bounce /dashboard to Home until a fresh tab.
  const userId = session?.user?.id ?? null
  const roleResolved = authReady && roleUserId === userId
  useEffect(() => {
    let active = true
    let timer
    const resolve = async (attempt) => {
      let r = null
      if (userId) {
        try {
          r = await getCurrentRole()
        } catch {
          if (active && attempt < 5) {
            timer = setTimeout(() => resolve(attempt + 1), 500 * 2 ** attempt)
            return
          }
          roleFailed.current = true // let the next token refresh retry once
        }
      }
      if (active) {
        setRole(r)
        setRoleUserId(userId)
      }
    }
    resolve(0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [userId, roleCheck])

  const handleLogout = async () => {
    await signOut()
    navigate('/')
  }

  useEffect(() => {
    if (!pathname.startsWith('/org/')) setDocumentTitle(ROUTE_TITLES[pathname.replace(/\/+$/, '') || '/'])
  }, [pathname])

  // Shared guard props so the module-level <Guard> knows the current auth state.
  const guardProps = { authReady, session, roleResolved, role }

  // Org public pages are standalone websites, and the builder is a focused
  // full-screen editor — no global org-cafe header on either.
  const hideChrome = pathname.startsWith('/org/') || pathname.startsWith('/dashboard/builder')

  return (
    <div className="min-h-screen bg-slate-100">
      {!hideChrome && <Navbar isAuthenticated={!!session} authReady={authReady} onLogout={handleLogout} />}

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/organizations" element={<Directory />} />
        <Route path="/payment" element={<FeeClearance />} />
        <Route path="/org/:slug" element={<OrgPage />} />
        <Route path="/app" element={<DashboardRedirect {...guardProps} />} />
        <Route
          path="/login"
          element={session ? <Navigate to="/app" replace /> : <Login />}
        />
        <Route
          path="/profile"
          element={
            <Guard {...guardProps}>
              <Profile email={session?.user?.email} name={session?.user?.user_metadata?.full_name} />
            </Guard>
          }
        />
        <Route
          path="/admin"
          element={
            <Guard {...guardProps} allow="admin">
              <Admin email={session?.user?.email} />
            </Guard>
          }
        />
        <Route
          path="/dashboard"
          element={
            <Guard {...guardProps} allow="org_rep">
              <OrgRepDashboard />
            </Guard>
          }
        />
        <Route
          path="/dashboard/builder"
          element={
            <Guard {...guardProps} allow="org_rep">
              <PageBuilder />
            </Guard>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

export default App
