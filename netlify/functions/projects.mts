import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db, isProjectStatus } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'

export default async (req: Request, _context: Context) => {
  const { user, response, client } = await requireAdminOrClient()
  if (response || !user) return response ?? error('Unauthorized', 401)

  if (req.method === 'GET') {
    if (isAdmin(user)) {
      const projects = await db.sql`
        SELECT p.*, c.name AS client_name, c.email AS client_email
        FROM projects p
        JOIN clients c ON c.id = p.client_id
        ORDER BY
          CASE WHEN p.status IN ('delivered', 'archived') THEN 1 ELSE 0 END,
          p.updated_at DESC
      `
      return json({ projects })
    }

    const projects = await db.sql`
      SELECT p.*, c.name AS client_name, c.email AS client_email
      FROM projects p
      JOIN clients c ON c.id = p.client_id
      WHERE p.client_id = ${client!.id}
      ORDER BY p.updated_at DESC
    `
    return json({ projects })
  }

  if (req.method === 'POST') {
    if (!isAdmin(user)) return error('Forbidden', 403)

    const body = await readJson<{
      client_id?: number
      title?: string
      status?: string
      tier?: string
      quoted_price?: string
      notes?: string
    }>(req)

    const clientId = Number(body.client_id)
    const title = body.title?.trim()
    if (!Number.isFinite(clientId) || !title) {
      return error('client_id and title are required')
    }

    const status = body.status && isProjectStatus(body.status) ? body.status : 'enquiry'
    const [exists] = await db.sql`SELECT id FROM clients WHERE id = ${clientId}`
    if (!exists) return error('Client not found', 404)

    const [project] = await db.sql`
      INSERT INTO projects (client_id, title, status, tier, quoted_price, notes)
      VALUES (
        ${clientId},
        ${title},
        ${status},
        ${body.tier?.trim() || null},
        ${body.quoted_price?.trim() || null},
        ${body.notes?.trim() || ''}
      )
      RETURNING *
    `
    return json({ project }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/projects' }
