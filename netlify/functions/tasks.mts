import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { optionalDate } from './lib/stages.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

export default async (req: Request, _context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  if (req.method === 'GET') {
    const tasks = await db.sql`
      SELECT t.*, p.title AS project_title, p.client_id, c.name AS client_name
      FROM tasks t
      LEFT JOIN projects p ON p.id = t.project_id
      LEFT JOIN clients c ON c.id = p.client_id
      ORDER BY
        CASE WHEN t.status = 'open' THEN 0 ELSE 1 END,
        t.due_date NULLS LAST,
        t.created_at DESC
    `
    return json({ tasks })
  }

  if (req.method === 'POST') {
    const body = await readJson<{
      title?: string
      project_id?: number | null
      status?: string
      due_date?: string | null
    }>(req)

    const title = body.title?.trim()
    if (!title) return error('Title is required')

    const projectId =
      body.project_id === undefined || body.project_id === null || body.project_id === ('' as unknown)
        ? null
        : Number(body.project_id)

    if (projectId !== null) {
      if (!Number.isFinite(projectId)) return error('Invalid project')
      const [project] = await db.sql`SELECT id FROM projects WHERE id = ${projectId}`
      if (!project) return error('Project not found', 404)
    }

    const status = body.status === 'done' ? 'done' : 'open'
    const dueDate = optionalDate(body.due_date) ?? null

    const [task] = await db.sql`
      INSERT INTO tasks (project_id, title, status, due_date)
      VALUES (${projectId}, ${title}, ${status}, ${dueDate})
      RETURNING *
    `
    const place = await clientAndProject(null, task.project_id ? Number(task.project_id) : null)
    const where = place.projectTitle
      ? ` on ${place.projectTitle}${place.clientName ? ` for ${place.clientName}` : ''}`
      : ' with no project'
    await logActivity(
      'created',
      'task',
      Number(task.id),
      `Task ${task.title} created${where}${task.due_date ? `, due ${String(task.due_date).slice(0, 10)}` : ''}`
    )
    return json({ task }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/tasks' }
