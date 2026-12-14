import type { Config, Context } from '@netlify/functions'
import { login, verifyRequestOrigin } from '@netlify/identity'
import { ensureAdminRole, getLinkedClient, isAdmin, isClient, publicUser } from './lib/auth.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'

export default async (req: Request, _context: Context) => {
  if (req.method !== 'POST') return methodNotAllowed(['POST'])

  try {
    verifyRequestOrigin(req)
  } catch {
    return error('Invalid request origin', 403)
  }

  const body = await readJson<{ email?: string; password?: string }>(req)
  const email = body.email?.trim()
  const password = body.password

  if (!email || !password) return error('Email and password are required')

  try {
    const user = await login(email, password)
    const synced = await ensureAdminRole(user)
    const adminUser = isAdmin(synced)
    const client = adminUser ? null : await getLinkedClient(synced)
    return json({
      user: publicUser(synced),
      isAdmin: adminUser,
      isClient: isClient(synced) || Boolean(client),
      client,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed'
    return error(message, 401)
  }
}

export const config: Config = { path: '/api/auth/login' }
