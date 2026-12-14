import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { optionalDate } from './lib/stages.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid task id')

  const [existing] = await db.sql`SELECT * FROM tasks WHERE id = ${id}`
  if (!existing) return error('Task not found', 404)

  if (req.method === 'PATCH') {
    const body = await readJson<{
      title?: string
      project_id?: number | null
      status?: string
      due_date?: string | null
    }>(req)

    const title = body.title?.trim() ?? existing.title
    if (!title) return error('Title is required')

    let projectId = existing.project_id
    if (body.project_id !== undefined) {
      if (body.project_id === null || body.project_id === ('' as unknown)) {
        projectId = null
      } else {
        const nextId = Number(body.project_id)
        if (!Number.isFinite(nextId)) return error('Invalid project')
        const [project] = await db.sql`SELECT id FROM projects WHERE id = ${nextId}`
        if (!project) return error('Project not found', 404)
        projectId = nextId
      }
    }

    const status =
      body.status === undefined ? existing.status : body.status === 'done' ? 'done' : 'open'
    const dueDate =
      body.due_date === undefined ? existing.due_date : optionalDate(body.due_date) ?? null

    const [task] = await db.sql`
      UPDATE tasks
      SET title = ${title}, project_id = ${projectId}, status = ${status}, due_date = ${dueDate}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    const place = await clientAndProject(null, task.project_id ? Number(task.project_id) : null)
    const where = place.projectTitle
      ? ` on ${place.projectTitle}${place.clientName ? ` for ${place.clientName}` : ''}`
      : ''
    const summary =
      status === 'done' && existing.status !== 'done'
        ? `Task ${task.title} marked complete${where}`
        : `Task ${task.title} updated${where}${task.due_date ? `, due ${String(task.due_date).slice(0, 10)}` : ''}`
    await logActivity('updated', 'task', Number(task.id), summary)
    return json({ task })
  }

  if (req.method === 'DELETE') {
    await db.sql`DELETE FROM tasks WHERE id = ${id}`
    const place = await clientAndProject(null, existing.project_id ? Number(existing.project_id) : null)
    const where = place.projectTitle
      ? ` from ${place.projectTitle}${place.clientName ? ` for ${place.clientName}` : ''}`
      : ''
    await logActivity('deleted', 'task', id, `Task ${existing.title} deleted${where}`)
    return json({ ok: true })
  }

  return methodNotAllowed(['PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/tasks/:id' }
