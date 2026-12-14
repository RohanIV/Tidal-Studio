import type { Config, Context } from '@netlify/functions'
import { requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

export default async (req: Request, _context: Context) => {
  const { response, client, user } = await requireAdminOrClient()
  if (response || !client || !user) return response ?? error('Forbidden', 403)

  if (req.method === 'GET') {
    const messages = await db.sql`
      SELECT m.id, m.client_id, m.project_id, m.author_role, m.author_label, m.body, m.created_at,
             p.title AS project_title
      FROM client_messages m
      LEFT JOIN projects p ON p.id = m.project_id
      WHERE m.client_id = ${client.id}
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
        SELECT id FROM projects WHERE id = ${projectId} AND client_id = ${client.id}
      `
      if (!project) return error('Project not found', 404)
    }

    const authorLabel = client.name || user.email || 'Client'
    const [row] = await db.sql`
      INSERT INTO client_messages (client_id, project_id, author_role, author_label, body)
      VALUES (${client.id}, ${projectId}, 'client', ${authorLabel}, ${text})
      RETURNING id, client_id, project_id, author_role, author_label, body, created_at
    `

    const place = await clientAndProject(client.id, projectId)
    await logActivity(
      'created',
      'message',
      Number(row.id),
      `Client message from ${place.clientName || authorLabel}${place.projectTitle ? ` (${place.projectTitle})` : ''}`
    )

    return json({ message: row }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/portal/messages' }