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

export const AUTH_HASH_PATTERN =
  /^#(confirmation_token|recovery_token|invite_token|email_change_token|access_token)=/

export function hasIdentityCallbackHash() {
  return AUTH_HASH_PATTERN.test(window.location.hash || '')
}

export async function processIdentityCallback() {
  if (!hasIdentityCallbackHash()) return null
  return handleAuthCallback()
}

export async function bootstrapAuth() {
  const url = new URL(window.location.href)
  if (url.searchParams.has('password') || url.searchParams.has('email')) {
    url.searchParams.delete('password')
    url.searchParams.delete('email')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  }

  const callback = hasIdentityCallbackHash() ? await handleAuthCallback() : null
  if (callback?.type === 'invite' && callback.token) {
    return { type: 'invite', token: callback.token, user: null }
  }
  if (callback?.type === 'recovery') {
    return { type: 'recovery', user: callback.user ?? null }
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
  const user = await acceptInvite(token, password)
  await hydrateSession()
  const email = user?.email?.trim()
  if (!email) {
    throw new Error('Account created. Sign in with your email and password.')
  }
  // Browser acceptInvite does not always set nf_jwt for Functions; server login does.
  return loginWithPassword(email, password)
}

export async function setPasswordAndLogin(password, emailHint = '') {
  await updateUser({ password })
  await hydrateSession()
  const user = await getUser()
  const email = (emailHint || user?.email || '').trim()
  if (!email) {
    throw new Error('Password updated. Sign in with your email and new password.')
  }
  return loginWithPassword(email, password)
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

export function isLocalDevHost() {
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

/** Local UI preview only (?preview=1 on localhost). Auth does not work under netlify dev. */
export function isLocalUiPreview() {
  return isLocalDevHost() && new URLSearchParams(window.location.search).get('preview') === '1'
}

export function mockPortalSession() {
  return {
    user: { email: 'preview@local.test', name: 'Preview Client' },
    isAdmin: false,
    isClient: true,
    client: {
      id: 0,
      name: 'Preview Client',
      email: 'preview@local.test',
      company: 'Preview Co',
    },
  }
}

export function mockAdminSession() {
  return {
    user: { email: 'preview@local.test', name: 'Preview Admin' },
    isAdmin: true,
    isClient: false,
    client: null,
  }
}

export function showLocalPreviewBanner() {
  if (!isLocalUiPreview()) return
  const host = document.querySelector('.dash-top') || document.querySelector('.app-main')
  if (!host || document.getElementById('local-preview-banner')) return
  const bar = document.createElement('p')
  bar.id = 'local-preview-banner'
  bar.className = 'local-preview-banner'
  bar.setAttribute('role', 'status')
  bar.textContent =
    'Local layout preview — login and live data need the deployed site. Remove ?preview=1 to try sign-in locally.'
  host.prepend(bar)
}

export function isAdminUser(user) {
  const roles = []
  if (Array.isArray(user?.roles)) roles.push(...user.roles)
  if (user?.role) roles.push(user.role)
  if (Array.isArray(user?.appMetadata?.roles)) roles.push(...user.appMetadata.roles)
  if (user?.appMetadata?.role) roles.push(user.appMetadata.role)
  return roles.map((role) => String(role).toLowerCase()).includes('admin')
}

export async function requireAppSession({ adminOnly = false, clientOnly = false } = {}) {
  if (isLocalUiPreview()) {
    return adminOnly ? mockAdminSession() : clientOnly ? mockPortalSession() : mockAdminSession()
  }

  await hydrateSession()
  let user = await getUser()

  if (!user) {
    try {
      const me = await api('/api/me')
      user = me.user
    } catch {
      user = null
    }
  }

  if (!user) {
    const params = adminOnly ? '?next=admin' : clientOnly ? '?next=portal' : ''
    window.location.href = '/pages/login.html' + params
    return null
  }

  try {
    const me = await api('/api/me')
    if (adminOnly && !me.isAdmin) {
      window.location.href = me.isClient
        ? '/pages/portal.html?denied=admin'
        : '/pages/login.html?next=admin'
      return null
    }
    if (clientOnly && me.isAdmin) {
      window.location.href = '/pages/admin.html'
      return null
    }
    if (clientOnly && !me.isClient && !me.client) {
      window.location.href = '/pages/login.html?next=portal'
      return null
    }
    return me
  } catch (err) {
    if (err.status === 401) {
      const params = adminOnly ? '?next=admin' : clientOnly ? '?next=portal' : ''
      window.location.href = '/pages/login.html' + params
      return null
    }
    throw err
  }
}

export { getUser }