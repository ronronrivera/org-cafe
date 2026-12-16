import { supabase } from './supabaseClient'

// A login that fails AFTER the password check (role lookup) signs the user back
// out. By then the app has already swapped the login page out for a redirect,
// so the message is kept here and shown when the login page mounts again.
let pendingLoginError = null
export const takeLoginError = () => {
  const e = pendingLoginError
  pendingLoginError = null
  return e
}

// Role-check failure → user-facing message. An "expired" token right after
// logging in almost always means the device clock is wrong.
const roleCheckError = (err, what) => {
  const expired = /jwt expired|token.*expired|invalid jwt/i.test(err?.message || '')
  const msg = expired
    ? `Could not verify ${what}: your login was rejected as expired. Check that your computer's date, time and time zone are correct, then try again.`
    : `Could not verify ${what}${err?.message ? ` (${err.message})` : ''}. Please try again.`
  pendingLoginError = msg
  return msg
}

/**
 * Sign in an administrator (LCO/OSAS).
 *
 * Both admins and org_reps use the same Supabase Auth email/password login;
 * the admin role is verified server-side via the `is_admin()` SECURITY DEFINER
 * function (see supabase/migrations/..._create_rls_policies.sql). The `admins`
 * table itself is hidden from the API, so we must go through the RPC.
 *
 * If the signed-in user is not an admin, the session is immediately revoked so
 * a non-admin can never hold an "admin" session.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ user: import('@supabase/supabase-js').User | null, error: string | null }>}
 */
export async function signInAsAdmin(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })

  if (error) {
    return { user: null, error: error.message }
  }

  const { data: isAdmin, error: rpcError } = await supabase.rpc('is_admin')

  if (rpcError) {
    const msg = roleCheckError(rpcError, 'admin privileges')
    await supabase.auth.signOut()
    return { user: null, error: msg }
  }

  if (!isAdmin) {
    pendingLoginError = 'This account does not have administrator access.'
    await supabase.auth.signOut()
    return { user: null, error: pendingLoginError }
  }

  return { user: data.user, error: null }
}

/**
 * Sign in an organization representative.
 *
 * Same email/password flow as admins, but verified via get_user_org_id() — a
 * non-null org id means the user is a mapped org_rep. If not, the session is
 * revoked so only real org_reps get an org_rep session.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ user: import('@supabase/supabase-js').User | null, orgId: number | null, error: string | null }>}
 */
export async function signInAsOrgRep(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error) return { user: null, orgId: null, error: error.message }

  const { data: orgId, error: rpcError } = await supabase.rpc('get_user_org_id')
  if (rpcError) {
    const msg = roleCheckError(rpcError, 'organization access')
    await supabase.auth.signOut()
    return { user: null, orgId: null, error: msg }
  }
  if (!orgId) {
    pendingLoginError = 'This account is not linked to an organization.'
    await supabase.auth.signOut()
    return { user: null, orgId: null, error: pendingLoginError }
  }
  return { user: data.user, orgId, error: null }
}

/**
 * Sign the current user out.
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut()
  return { error: error?.message ?? null }
}

/**
 * Update the signed-in user's display name (stored in user_metadata).
 */
export async function updateName(fullName) {
  const { error } = await supabase.auth.updateUser({ data: { full_name: fullName.trim() } })
  return { error: error?.message ?? null }
}

/**
 * Change the signed-in user's email. Supabase sends a confirmation link; the
 * change only takes effect once the user confirms it from their inbox.
 *
 * @param {string} newEmail
 * @returns {Promise<{ error: string | null }>}
 */
export async function updateEmail(newEmail) {
  const { error } = await supabase.auth.updateUser({ email: newEmail.trim() })
  return { error: error?.message ?? null }
}

/**
 * Change the signed-in user's password.
 *
 * `supabase.auth.updateUser` does NOT verify the current password, so we first
 * re-authenticate with it — otherwise anyone with an open session (e.g. a shared
 * computer) could silently change the password. Only on successful re-auth do we
 * apply the new password.
 *
 * @param {string} currentPassword
 * @param {string} newPassword
 * @returns {Promise<{ error: string | null }>}
 */
export async function updatePassword(currentPassword, newPassword) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) {
    return { error: 'No active session. Please sign in again.' }
  }

  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  })
  if (reauthError) {
    return { error: 'Current password is incorrect.' }
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword })
  return { error: error?.message ?? null }
}

/**
 * Resolve the current session's role without exposing the hidden mapping tables.
 * Returns 'admin', 'org_rep', or null (not signed in / no role).
 *
 * Note: this does NOT call supabase.auth.getSession() — doing so can trigger a
 * token refresh, and if called reactively on every auth event it creates a
 * refresh loop. The RPCs run against the current session automatically (or as
 * anon, in which case they return false/null). Call this only when signed in.
 *
 * Throws if either RPC fails (e.g. expired JWT mid-refresh, network blip), so a
 * transient error is never mistaken for "this user has no role".
 */
export async function getCurrentRole() {
  const { data: isAdmin, error: adminError } = await supabase.rpc('is_admin')
  if (adminError) throw adminError
  if (isAdmin) return 'admin'

  const { data: orgId, error: orgError } = await supabase.rpc('get_user_org_id')
  if (orgError) throw orgError
  if (orgId) return 'org_rep'

  return null
}
