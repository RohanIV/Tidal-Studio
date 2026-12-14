import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db, isProjectStatus } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import {
  normalizeQuotedPrice,
  normalizeStages,
  optionalDate,
  optionalText,
  progressFromStages,
} from './lib/stages.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

function clientVisibleProject(project: Record<string, unknown>, stages: ReturnType<typeof normalizeStages>) {
  return {
    id: project.id,
    client_id: project.client_id,
    title: project.title,
    status: project.status,
    project_type: project.project_type,
    due_date: project.due_date,
    progress: project.progress,
    website_url: project.website_url,
    design_notes: project.design_notes,
    feedback: project.feedback,
    stages,
    updated_at: project.updated_at,
    client_name: project.client_name,
  }
}

export default async (req: Request, context: Context) => {
  const { user, response, client } = await requireAdminOrClient()
  if (response || !user) return response ?? error('Unauthorized', 401)

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid project id')

  const [project] = await db.sql`
    SELECT p.*, c.name AS client_name, c.email AS client_email, c.company AS client_company,
           c.phone AS client_phone, c.notes AS client_notes
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    WHERE p.id = ${id}
  `

  if (!project) return error('Project not found', 404)

  if (!isAdmin(user) && project.client_id !== client!.id) {
    return error('Forbidden', 403)
  }

  if (req.method === 'GET') {
    const documents = await db.sql`
      SELECT id, project_id, client_id, filename, content_type, byte_size, uploaded_by, category, created_at
      FROM documents
      WHERE project_id = ${id}
      ORDER BY created_at DESC
    `
    const tasks = await db.sql`
      SELECT * FROM tasks WHERE project_id = ${id} ORDER BY due_date NULLS LAST, created_at DESC
    `
    const stages = normalizeStages(project.stages)
    const visibleProject = isAdmin(user)
      ? { ...project, stages }
      : clientVisibleProject(project, stages)
    const clientTasks = isAdmin(user)
      ? tasks
      : tasks.map((task) => ({
          id: task.id,
          title: task.title,
          due_date: task.due_date,
          status: task.status,
          project_id: task.project_id,
        }))
    return json({
      project: visibleProject,
      documents,
      tasks: clientTasks,
    })
  }

  if (req.method === 'PATCH') {
    if (!isAdmin(user)) return error('Forbidden', 403)

    const body = await readJson<{
      title?: string
      status?: string
      tier?: string | null
      quoted_price?: string | null
      notes?: string
      project_type?: string | null
      due_date?: string | null
      progress?: number
      website_url?: string | null
      repo_url?: string | null
      design_notes?: string | null
      payment_info?: string | null
      feedback?: string | null
      stages?: unknown
      client_id?: number
    }>(req)

    if (body.status && !isProjectStatus(body.status)) {
      return error('Invalid status')
    }

    const title = body.title?.trim() ?? project.title
    const status = body.status ?? project.status
    const tier = body.tier === undefined ? project.tier : body.tier?.trim() || null
    const quotedPrice =
      body.quoted_price === undefined
        ? normalizeQuotedPrice(project.quoted_price) ?? null
        : normalizeQuotedPrice(body.quoted_price) ?? null
    const notes = body.notes === undefined ? project.notes : body.notes
    const projectType =
      body.project_type === undefined
        ? project.project_type
        : optionalText(body.project_type) ?? null
    const dueDate =
      body.due_date === undefined ? project.due_date : optionalDate(body.due_date) ?? null
    const websiteUrl =
      body.website_url === undefined
        ? project.website_url
        : optionalText(body.website_url) ?? null
    const repoUrl =
      body.repo_url === undefined ? project.repo_url : optionalText(body.repo_url) ?? null
    const designNotes =
      body.design_notes === undefined ? project.design_notes : body.design_notes
    const paymentInfo =
      body.payment_info === undefined ? project.payment_info : body.payment_info
    const feedback = body.feedback === undefined ? project.feedback : body.feedback
    const stages =
      body.stages === undefined ? normalizeStages(project.stages) : normalizeStages(body.stages)
    const progress = progressFromStages(stages)

    let clientId = project.client_id
    if (body.client_id !== undefined) {
      const nextClient = Number(body.client_id)
      if (!Number.isFinite(nextClient)) return error('Invalid client')
      const [exists] = await db.sql`SELECT id FROM clients WHERE id = ${nextClient}`
      if (!exists) return error('Client not found', 404)
      clientId = nextClient
    }

    const [updated] = await db.sql`
      UPDATE projects
      SET
        client_id = ${clientId},
        title = ${title},
        status = ${status},
        tier = ${tier},
        quoted_price = ${quotedPrice},
        notes = ${notes},
        project_type = ${projectType},
        due_date = ${dueDate},
        progress = ${progress},
        website_url = ${websiteUrl},
        repo_url = ${repoUrl},
        design_notes = ${designNotes},
        payment_info = ${paymentInfo},
        feedback = ${feedback},
        stages = ${JSON.stringify(stages)}::jsonb,
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    const place = await clientAndProject(Number(updated.client_id), Number(updated.id))
    const statusNote =
      status !== project.status
        ? `status changed from ${String(project.status).replaceAll('_', ' ')} to ${String(updated.status).replaceAll('_', ' ')}`
        : `status ${String(updated.status).replaceAll('_', ' ')}`
    await logActivity(
      'updated',
      'project',
      Number(updated.id),
      `Project ${updated.title} for ${place.clientName || 'a client'} updated, ${statusNote}`
    )
    return json({ project: { ...updated, stages: normalizeStages(updated.stages) } })
  }

  return methodNotAllowed(['GET', 'PATCH'])
}

export const config: Config = { path: '/api/projects/:id' }
