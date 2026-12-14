import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db, isProjectStatus } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import {
  clampProgress,
  DEFAULT_STAGES,
  normalizeQuotedPrice,
  optionalDate,
  optionalText,
} from './lib/stages.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

export default async (req: Request, _context: Context) => {
  const { user, response, client } = await requireAdminOrClient()
  if (response || !user) return response ?? error('Unauthorized', 401)

  if (req.method === 'GET') {
    if (isAdmin(user)) {
      const projects = await db.sql`
        SELECT p.*, c.name AS client_name, c.email AS client_email, c.company AS client_company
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
      project_type?: string
      due_date?: string
      progress?: number
      website_url?: string
      repo_url?: string
    }>(req)

    const clientId = Number(body.client_id)
    const title = body.title?.trim()
    if (!Number.isFinite(clientId) || !title) {
      return error('client_id and title are required')
    }

    const status = body.status && isProjectStatus(body.status) ? body.status : 'enquiry'
    const [exists] = await db.sql`SELECT id FROM clients WHERE id = ${clientId}`
    if (!exists) return error('Client not found', 404)

    const dueDate = optionalDate(body.due_date) ?? null
    const progress = clampProgress(body.progress, 0)
    const stagesJson = JSON.stringify(DEFAULT_STAGES)

    const [project] = await db.sql`
      INSERT INTO projects (
        client_id, title, status, tier, quoted_price, notes,
        project_type, due_date, progress, website_url, repo_url, stages
      )
      VALUES (
        ${clientId},
        ${title},
        ${status},
        ${body.tier?.trim() || null},
        ${normalizeQuotedPrice(body.quoted_price) ?? null},
        ${body.notes?.trim() || ''},
        ${optionalText(body.project_type) ?? null},
        ${dueDate},
        ${progress},
        ${optionalText(body.website_url) ?? null},
        ${optionalText(body.repo_url) ?? null},
        ${stagesJson}::jsonb
      )
      RETURNING *
    `
    const place = await clientAndProject(clientId, Number(project.id))
    await logActivity(
      'created',
      'project',
      Number(project.id),
      `Project ${project.title} created for ${place.clientName || 'a client'}, status ${String(project.status).replaceAll('_', ' ')}${project.quoted_price ? `, quoted ${project.quoted_price}` : ''}`
    )
    return json({ project }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/projects' }
