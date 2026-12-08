import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'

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
      SELECT * FROM documents WHERE client_id = ${id} ORDER BY created_at DESC
    `

    return json({ client, projects, documents })
  }

  if (req.method === 'PATCH') {
    const body = await readJson<{
      name?: string
      email?: string
      phone?: string | null
      notes?: string
    }>(req)

    const [existing] = await db.sql`SELECT * FROM clients WHERE id = ${id}`
    if (!existing) return error('Client not found', 404)

    const name = body.name?.trim() ?? existing.name
    const email = body.email?.trim().toLowerCase() ?? existing.email
    const phone = body.phone === undefined ? existing.phone : body.phone?.trim() || null
    const notes = body.notes === undefined ? existing.notes : body.notes

    try {
      const [client] = await db.sql`
        UPDATE clients
        SET name = ${name}, email = ${email}, phone = ${phone}, notes = ${notes}
        WHERE id = ${id}
        RETURNING *
      `
      return json({ client })
    } catch {
      return error('Could not update client. Email may already exist.', 409)
    }
  }

  return methodNotAllowed(['GET', 'PATCH'])
}

export const config: Config = { path: '/api/clients/:id' }
