import { getUser, type User } from '@netlify/identity'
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

export function isAdmin(user: User) {
  return Boolean(user.roles?.includes('admin') || user.role === 'admin')
}

export function isClient(user: User) {
  return Boolean(user.roles?.includes('client'))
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
  if (!isAdmin(result.user)) {
    return { user: result.user, response: error('Forbidden', 403) }
  }
  return result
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

  if (isAdmin(result.user)) {
    return { ...result, client: null as ClientRow | null }
  }

  const client = await getLinkedClient(result.user)
  if (!client) {
    return { user: result.user, response: error('No client profile linked to this account', 403), client: null }
  }

  return { user: result.user, response: null as Response | null, client }
}
