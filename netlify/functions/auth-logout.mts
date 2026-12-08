import type { Config, Context } from '@netlify/functions'
import { logout, verifyRequestOrigin } from '@netlify/identity'
import { error, json, methodNotAllowed } from './lib/http.mts'

export default async (req: Request, _context: Context) => {
  if (req.method !== 'POST') return methodNotAllowed(['POST'])

  try {
    verifyRequestOrigin(req)
  } catch {
    return error('Invalid request origin', 403)
  }

  try {
    await logout()
  } catch {
    // Always succeed from the app's point of view — cookies are cleared by logout().
  }

  return json({ ok: true })
}

export const config: Config = { path: '/api/auth/logout' }
