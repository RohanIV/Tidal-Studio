import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { logActivity } from './lib/activity.mts'

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid client id')

  if (req.method === 'GET') {
    const [client] = await db.sql`SELECT * FROM clients WHERE id = ${id}`
    if (!client) return error('Client not found', 404)

    const projects = await db.sql`
      SELECT * FROM projects WHERE client_id = ${id} ORDER BY updated_at DESC
    `
    const documents = await db.sql`
      SELECT id, project_id, client_id, filename, content_type, byte_size, uploaded_by, category, created_at
      FROM documents WHERE client_id = ${id} ORDER BY created_at DESC
    `

    return json({ client, projects, documents })
  }

  if (req.method === 'PATCH') {
    const body = await readJson<{
      name?: string
      company?: string | null
      email?: string
      phone?: string | null
      notes?: string
    }>(req)

    const [existing] = await db.sql`SELECT * FROM clients WHERE id = ${id}`
    if (!existing) return error('Client not found', 404)

    const name = body.name?.trim() ?? existing.name
    const company =
      body.company === undefined ? existing.company : body.company?.trim() || null
    const email = body.email?.trim().toLowerCase() ?? existing.email
    const phone = body.phone === undefined ? existing.phone : body.phone?.trim() || null
    const notes = body.notes === undefined ? existing.notes : body.notes

    try {
      const [client] = await db.sql`
        UPDATE clients
        SET name = ${name}, company = ${company}, email = ${email}, phone = ${phone}, notes = ${notes}
        WHERE id = ${id}
        RETURNING *
      `
      await logActivity(
        'updated',
        'client',
        Number(client.id),
        `Client ${client.company || client.name} updated${client.company && client.company !== client.name ? ` (${client.name})` : ''}, ${client.email}`
      )
      return json({ client })
    } catch {
      return error('Could not update client. Email may already exist.', 409)
    }
  }

  if (req.method === 'DELETE') {
    const [existing] = await db.sql`SELECT * FROM clients WHERE id = ${id}`
    if (!existing) return error('Client not found', 404)

    await db.sql`DELETE FROM clients WHERE id = ${id}`
    await logActivity(
      'deleted',
      'client',
      id,
      `Client ${existing.company || existing.name} (${existing.email}) deleted`
    )
    return json({ ok: true })
  }

  return methodNotAllowed(['GET', 'PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/clients/:id' }
