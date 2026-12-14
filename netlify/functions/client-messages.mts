import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

export default async (req: Request, context: Context) => {
  const { response, user } = await requireAdmin()
  if (response || !user) return response ?? error('Unauthorized', 401)

  const clientId = Number(context.params?.id)
  if (!Number.isFinite(clientId)) return error('Invalid client id')

  const [client] = await db.sql`SELECT id, name FROM clients WHERE id = ${clientId}`
  if (!client) return error('Client not found', 404)

  if (req.method === 'GET') {
    const messages = await db.sql`
      SELECT m.id, m.client_id, m.project_id, m.author_role, m.author_label, m.body, m.created_at,
             p.title AS project_title
      FROM client_messages m
      LEFT JOIN projects p ON p.id = m.project_id
      WHERE m.client_id = ${clientId}
      ORDER BY m.created_at ASC, m.id ASC
    `
    return json({ messages })
  }

  if (req.method === 'POST') {
    const body = await readJson<{ message?: string; project_id?: number | null }>(req)
    const text = body.message?.trim() || ''
    if (!text) return error('Enter a message')

    let projectId: number | null = null
    if (body.project_id != null && String(body.project_id) !== '') {
      projectId = Number(body.project_id)
      if (!Number.isFinite(projectId)) return error('Invalid project')
      const [project] = await db.sql`
        SELECT id FROM projects WHERE id = ${projectId} AND client_id = ${clientId}
      `
      if (!project) return error('Project not found', 404)
    }

    const authorLabel = user.email || user.name || 'Tidal Studio'
    const [row] = await db.sql`
      INSERT INTO client_messages (client_id, project_id, author_role, author_label, body)
      VALUES (${clientId}, ${projectId}, 'admin', ${authorLabel}, ${text})
      RETURNING id, client_id, project_id, author_role, author_label, body, created_at
    `

    const place = await clientAndProject(clientId, projectId)
    await logActivity(
      'created',
      'message',
      Number(row.id),
      `Reply to ${place.clientName || 'client'}${place.projectTitle ? ` (${place.projectTitle})` : ''}`
    )

    return json({ message: row }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/clients/:id/messages' }