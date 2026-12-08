import {
  acceptInvite,
  getUser,
  handleAuthCallback,
  hydrateSession,
  refreshSession,
  updateUser,
} from 'https://esm.sh/@netlify/identity@2.0.1'

export async function api(path, options = {}) {
  const opts = { credentials: 'include', ...options }
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === 'object') {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) }
    opts.body = JSON.stringify(opts.body)
  }

  const res = await fetch(path, opts)
  const contentType = res.headers.get('content-type') || ''
  const data = contentType.includes('application/json') ? await res.json() : null

  if (!res.ok) {
    const message = data?.error || res.statusText || 'Request failed'
    const err = new Error(message)
    err.status = res.status
    err.data = data
    throw err
  }

  return data
}

export async function bootstrapAuth() {
  // Drop any credentials that leaked into the query string (failed GET form submit).
  const url = new URL(window.location.href)
  if (url.searchParams.has('password') || url.searchParams.has('email')) {
    url.searchParams.delete('password')
    url.searchParams.delete('email')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  }

  const callback = await handleAuthCallback()
  if (callback?.type === 'invite' && callback.token) {
    return { type: 'invite', token: callback.token, user: null }
  }
  if (callback?.type === 'recovery' && callback.user) {
    return { type: 'recovery', user: callback.user }
  }
  if (callback?.user) {
    return { type: callback.type || 'session', user: callback.user }
  }

  await hydrateSession()
  try {
    await refreshSession()
  } catch {
    // ignore
  }

  const user = await getUser()
  return { type: user ? 'session' : 'none', user }
}

export async function loginWithPassword(email, password) {
  const result = await api('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  })
  await hydrateSession()
  return result
}

export async function acceptInviteWithPassword(token, password) {
  return acceptInvite(token, password)
}

export async function setPassword(password) {
  return updateUser({ password })
}

export async function logoutUser() {
  try {
    await api('/api/auth/logout', { method: 'POST', body: {} })
  } catch {
    // continue
  }
  await hydrateSession()
}

export async function currentUser() {
  await hydrateSession()
  return getUser()
}

export function isAdminUser(user) {
  const roles = []
  if (Array.isArray(user?.roles)) roles.push(...user.roles)
  if (user?.role) roles.push(user.role)
  if (Array.isArray(user?.appMetadata?.roles)) roles.push(...user.appMetadata.roles)
  if (user?.appMetadata?.role) roles.push(user.appMetadata.role)
  return roles.map((role) => String(role).toLowerCase()).includes('admin')
}

export async function requireAppSession({ adminOnly = false } = {}) {
  await hydrateSession()
  let user = await getUser()

  if (!user) {
    // Cookie session may exist even if browser SDK has no local session yet.
    try {
      const me = await api('/api/me')
      user = me.user
    } catch {
      user = null
    }
  }

  if (!user) {
    window.location.href = '/pages/login.html' + (adminOnly ? '?next=admin' : '')
    return null
  }

  if (adminOnly) {
    try {
      const me = await api('/api/me')
      if (!me.isAdmin) {
        window.location.href = '/pages/portal.html?denied=admin'
        return null
      }
      return me.user || user
    } catch (err) {
      if (err.status === 401) {
        window.location.href = '/pages/login.html?next=admin'
        return null
      }
      window.location.href = '/pages/portal.html?denied=admin'
      return null
    }
  }

  return user
}

export { getUser }
