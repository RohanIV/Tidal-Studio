import {
  acceptInvite,
  getUser,
  handleAuthCallback,
  login,
  logout,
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

  const user = await getUser()
  return { type: user ? 'session' : 'none', user }
}

export async function loginWithPassword(email, password) {
  const user = await login(email, password)
  try {
    await refreshSession()
  } catch {
    // Session from login is still usable if refresh is unavailable
  }
  return (await getUser()) || user
}

export async function acceptInviteWithPassword(token, password) {
  return acceptInvite(token, password)
}

export async function setPassword(password) {
  return updateUser({ password })
}

export async function logoutUser() {
  await logout()
}

export async function currentUser() {
  return getUser()
}

export function isAdminUser(user) {
  return Boolean(user?.roles?.includes('admin') || user?.role === 'admin')
}

export async function requireAppSession({ adminOnly = false } = {}) {
  let user = await getUser()
  if (user) {
    try {
      await refreshSession()
      user = (await getUser()) || user
    } catch {
      // keep existing session
    }
  }
  if (!user) {
    window.location.href = '/pages/login.html'
    return null
  }
  if (adminOnly && !isAdminUser(user)) {
    window.location.href = '/pages/portal.html?denied=admin'
    return null
  }
  return user
}

export { getUser, logout }
