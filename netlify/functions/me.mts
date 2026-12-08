import type { Config, Context } from '@netlify/functions'
import { getLinkedClient, isAdmin, isClient, requireUser } from './lib/auth.mts'
import { error, json, methodNotAllowed } from './lib/http.mts'

export default async (req: Request, _context: Context) => {
  if (req.method !== 'GET') return methodNotAllowed(['GET'])

  const { user, response } = await requireUser()
  if (response || !user) return response ?? error('Unauthorized', 401)

  const admin = isAdmin(user)
  const clientRole = isClient(user)
  const client = admin ? null : await getLinkedClient(user)

  return json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      roles: user.roles ?? [],
      role: user.role,
    },
    isAdmin: admin,
    isClient: clientRole || Boolean(client),
    client,
  })
}

export const config: Config = { path: '/api/me' }
