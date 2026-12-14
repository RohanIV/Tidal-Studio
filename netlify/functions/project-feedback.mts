import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

export default async (req: Request, context: Context) => {
  if (req.method !== 'PATCH') return methodNotAllowed(['PATCH'])

  const { user, response, client } = await requireAdminOrClient()
  if (response || !user) return response ?? error('Unauthorized', 401)
  if (isAdmin(user)) return error('Use the admin dashboard to edit project feedback', 403)

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid project id')

  const [project] = await db.sql`SELECT id, client_id, title FROM projects WHERE id = ${id}`
  if (!project) return error('Project not found', 404)
  if (project.client_id !== client!.id) return error('Forbidden', 403)

  const body = await readJson<{ feedback?: string }>(req)
  const feedback = body.feedback?.trim() ?? ''
  if (!feedback) return error('Enter your feedback')

  const [updated] = await db.sql`
    UPDATE projects
    SET feedback = ${feedback}, updated_at = NOW()
    WHERE id = ${id}
    RETURNING id, title, feedback, updated_at
  `

  const place = await clientAndProject(Number(project.client_id), id)
  await logActivity(
    'updated',
    'project',
    id,
    `Client feedback submitted on ${project.title} for ${place.clientName || 'a client'}`
  )

  return json({ project: updated })
}

export const config: Config = { path: '/api/projects/:id/feedback' }