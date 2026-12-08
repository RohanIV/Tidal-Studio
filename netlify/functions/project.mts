import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db, isProjectStatus } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'

export default async (req: Request, context: Context) => {
  const { user, response, client } = await requireAdminOrClient()
  if (response || !user) return response ?? error('Unauthorized', 401)

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid project id')

  const [project] = await db.sql`
    SELECT p.*, c.name AS client_name, c.email AS client_email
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
      SELECT id, project_id, client_id, filename, content_type, byte_size, uploaded_by, created_at
      FROM documents
      WHERE project_id = ${id}
      ORDER BY created_at DESC
    `
    return json({ project, documents })
  }

  if (req.method === 'PATCH') {
    if (!isAdmin(user)) return error('Forbidden', 403)

    const body = await readJson<{
      title?: string
      status?: string
      tier?: string | null
      quoted_price?: string | null
      notes?: string
    }>(req)

    if (body.status && !isProjectStatus(body.status)) {
      return error('Invalid status')
    }

    const title = body.title?.trim() ?? project.title
    const status = body.status ?? project.status
    const tier = body.tier === undefined ? project.tier : body.tier?.trim() || null
    const quotedPrice =
      body.quoted_price === undefined
        ? project.quoted_price
        : body.quoted_price?.trim() || null
    const notes = body.notes === undefined ? project.notes : body.notes

    const [updated] = await db.sql`
      UPDATE projects
      SET
        title = ${title},
        status = ${status},
        tier = ${tier},
        quoted_price = ${quotedPrice},
        notes = ${notes},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    return json({ project: updated })
  }

  return methodNotAllowed(['GET', 'PATCH'])
}

export const config: Config = { path: '/api/projects/:id' }
