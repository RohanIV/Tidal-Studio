import { admin, getUser, type User } from '@netlify/identity'
import { getDatabase } from '@netlify/database'
import { error } from './http.mts'

const db = getDatabase()

export type ClientRow = {
  id: number
  name: string
  email: string
  phone: string | null
  identity_user_id: string | null
  notes: string | null
  created_at: string
}

function normalizeRoleList(value: unknown): string[] {
  if (!value) return []
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim().toLowerCase()).filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(/[,\s]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  }
  return []
}

function rolesFromUser(user: User): string[] {
  const fromRoles = normalizeRoleList(user.roles)
  const fromRole = normalizeRoleList(user.role)
  const meta = user.appMetadata || {}
  const fromMetaRoles = normalizeRoleList(meta.roles)
  const fromMetaRole = normalizeRoleList(meta.role)
  return [...new Set([...fromRoles, ...fromRole, ...fromMetaRoles, ...fromMetaRole])]
}

function adminEmailsFromEnv(): string[] {
  const raw =
    Netlify.env.get('SITE_ADMIN_EMAILS') ||
    Netlify.env.get('SITE_ADMIN_EMAIL') ||
    ''
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

export function isAllowlistedAdmin(user: User) {
  const email = user.email?.trim().toLowerCase()
  if (!email) return false
  return adminEmailsFromEnv().includes(email)
}

export function isAdmin(user: User) {
  if (rolesFromUser(user).includes('admin')) return true
  return isAllowlistedAdmin(user)
}

export function isClient(user: User) {
  return rolesFromUser(user).includes('client')
}

export async function ensureAdminRole(user: User) {
  if (!isAllowlistedAdmin(user)) return user
  if (rolesFromUser(user).includes('admin')) return user

  try {
    const existingRoles = normalizeRoleList(user.appMetadata?.roles ?? user.roles)
    const nextRoles = [...new Set([...existingRoles, 'admin'])]
    return await admin.updateUser(user.id, {
      app_metadata: {
        ...(user.appMetadata || {}),
        roles: nextRoles,
      },
    })
  } catch {
    return user
  }
}

export async function requireUser() {
  const user = await getUser()
  if (!user) {
    return { user: null as User | null, response: error('Unauthorized', 401) }
  }
  return { user, response: null as Response | null }
}

export async function requireAdmin() {
  const result = await requireUser()
  if (result.response || !result.user) return result

  const user = await ensureAdminRole(result.user)
  if (!isAdmin(user)) {
    return { user, response: error('Forbidden', 403) }
  }
  return { user, response: null as Response | null }
}

export async function getLinkedClient(user: User): Promise<ClientRow | null> {
  const rows = await db.sql<ClientRow>`
    SELECT * FROM clients WHERE identity_user_id = ${user.id} LIMIT 1
  `
  if (rows[0]) return rows[0]

  if (user.email) {
    const byEmail = await db.sql<ClientRow>`
      SELECT * FROM clients WHERE lower(email) = lower(${user.email}) LIMIT 1
    `
    if (byEmail[0]) {
      await db.sql`
        UPDATE clients
        SET identity_user_id = ${user.id}
        WHERE id = ${byEmail[0].id} AND identity_user_id IS NULL
      `
      return { ...byEmail[0], identity_user_id: user.id }
    }
  }

  return null
}

export async function requireAdminOrClient() {
  const result = await requireUser()
  if (result.response || !result.user) return { ...result, client: null as ClientRow | null }

  const user = await ensureAdminRole(result.user)
  if (isAdmin(user)) {
    return { user, response: null as Response | null, client: null as ClientRow | null }
  }

  const client = await getLinkedClient(user)
  if (!client) {
    return {
      user,
      response: error('No client profile linked to this account', 403),
      client: null,
    }
  }

  return { user, response: null as Response | null, client }
}

export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roles: rolesFromUser(user),
    role: user.role,
  }
}
