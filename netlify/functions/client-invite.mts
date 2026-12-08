import type { Config, Context } from '@netlify/functions'
import { admin, requestPasswordRecovery } from '@netlify/identity'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed } from './lib/http.mts'

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%'
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

export default async (req: Request, context: Context) => {
  if (req.method !== 'POST') return methodNotAllowed(['POST'])

  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid client id')

  const [client] = await db.sql<{
    id: number
    name: string
    email: string
    identity_user_id: string | null
  }>`SELECT id, name, email, identity_user_id FROM clients WHERE id = ${id}`

  if (!client) return error('Client not found', 404)

  try {
    let identityUserId = client.identity_user_id

    if (!identityUserId) {
      try {
        const created = await admin.createUser({
          email: client.email,
          password: randomPassword(),
          data: {
            app_metadata: { roles: ['client'] },
            user_metadata: { full_name: client.name },
          },
        })
        identityUserId = created.id
      } catch {
        const existingUsers = await admin.listUsers({ perPage: 100 })
        const existing = existingUsers.find(
          (u) => u.email?.toLowerCase() === client.email.toLowerCase()
        )
        if (!existing) throw new Error('Could not create or find Identity user for this email')
        identityUserId = existing.id
        await admin.updateUser(identityUserId, {
          app_metadata: { roles: ['client'] },
          user_metadata: { full_name: client.name },
        })
      }

      await db.sql`
        UPDATE clients SET identity_user_id = ${identityUserId} WHERE id = ${client.id}
      `
    } else {
      await admin.updateUser(identityUserId, {
        app_metadata: { roles: ['client'] },
      })
    }

    await requestPasswordRecovery(client.email)

    return json({
      ok: true,
      identityUserId,
      message:
        'Client account ready. A password setup email was sent to ' + client.email + '.',
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invite failed'
    return error(message, 500)
  }
}

export const config: Config = { path: '/api/clients/:id/invite' }
