import type { Config, Context } from '@netlify/functions'
import {
  ensureAdminRole,
  getLinkedClient,
  isAdmin,
  isClient,
  publicUser,
  requireUser,
} from './lib/auth.mts'
import { error, json, methodNotAllowed } from './lib/http.mts'

export default async (req: Request, _context: Context) => {
  if (req.method !== 'GET') return methodNotAllowed(['GET'])

  const { user, response } = await requireUser()
  if (response || !user) return response ?? error('Unauthorized', 401)

  const synced = await ensureAdminRole(user)
  const adminUser = isAdmin(synced)
  const clientRole = isClient(synced)
  const client = adminUser ? null : await getLinkedClient(synced)

  return json({
    user: publicUser(synced),
    isAdmin: adminUser,
    isClient: clientRole || Boolean(client),
    client,
  })
}

export const config: Config = { path: '/api/me' }
