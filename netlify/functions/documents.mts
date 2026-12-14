import type { Config, Context } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { isAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed } from './lib/http.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

const MAX_BYTES = 10 * 1024 * 1024
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
  'application/x-zip-compressed',
  'text/plain',
])

function extensionAllowed(name: string) {
  return /\.(pdf|png|jpe?g|webp|docx?|zip|txt)$/i.test(name)
}

export default async (req: Request, _context: Context) => {
  const { user, response, client } = await requireAdminOrClient()
  if (response || !user) return response ?? error('Unauthorized', 401)

  if (req.method === 'GET') {
    const url = new URL(req.url)
    const projectId = Number(url.searchParams.get('project_id'))

    if (Number.isFinite(projectId) && projectId > 0) {
      const [project] = await db.sql`SELECT * FROM projects WHERE id = ${projectId}`
      if (!project) return error('Project not found', 404)
      if (!isAdmin(user) && project.client_id !== client!.id) {
        return error('Forbidden', 403)
      }

      const documents = await db.sql`
        SELECT id, project_id, client_id, filename, content_type, byte_size, uploaded_by, category, created_at
        FROM documents
        WHERE project_id = ${projectId}
        ORDER BY created_at DESC
      `
      return json({ documents })
    }

    if (isAdmin(user)) {
      const documents = await db.sql`
        SELECT
          d.id, d.project_id, d.client_id, d.filename, d.content_type,
          d.byte_size, d.uploaded_by, d.category, d.created_at,
          p.title AS project_title, c.name AS client_name
        FROM documents d
        JOIN projects p ON p.id = d.project_id
        JOIN clients c ON c.id = d.client_id
        ORDER BY d.created_at DESC
      `
      return json({ documents })
    }

    const documents = await db.sql`
      SELECT
        d.id, d.project_id, d.client_id, d.filename, d.content_type,
        d.byte_size, d.uploaded_by, d.category, d.created_at,
        p.title AS project_title
      FROM documents d
      JOIN projects p ON p.id = d.project_id
      WHERE d.client_id = ${client!.id}
      ORDER BY d.created_at DESC
    `
    return json({ documents })
  }

  if (req.method === 'POST') {
    const form = await req.formData()
    const file = form.get('file')
    const projectId = Number(form.get('project_id'))
    const requestedCategory = String(form.get('category') || 'project').trim()
    const [matchedType] = await db.sql`
      SELECT slug FROM document_types WHERE slug = ${requestedCategory} LIMIT 1
    `
    if (!matchedType) return error('Choose a file type')
    const category = matchedType.slug as string

    if (!(file instanceof File)) return error('file is required')
    if (!Number.isFinite(projectId) || projectId <= 0) {
      return error('project_id is required')
    }
    if (file.size <= 0) return error('Empty file')
    if (file.size > MAX_BYTES) return error('File too large (max 10MB)')
    if (!extensionAllowed(file.name)) {
      return error('File type not allowed. Use pdf, png, jpg, webp, doc, docx, zip, or txt.')
    }
    if (file.type && !ALLOWED_TYPES.has(file.type)) {
      // Some browsers send empty type; extension check already passed
      if (file.type !== 'application/octet-stream') {
        return error('File type not allowed')
      }
    }

    const [project] = await db.sql`SELECT * FROM projects WHERE id = ${projectId}`
    if (!project) return error('Project not found', 404)

    if (!isAdmin(user) && project.client_id !== client!.id) {
      return error('Forbidden', 403)
    }
    if (!isAdmin(user) && category !== 'project') {
      return error('Clients can only upload project files')
    }

    const [duplicate] = await db.sql`
      SELECT id FROM documents
      WHERE project_id = ${projectId}
        AND lower(filename) = lower(${file.name})
      LIMIT 1
    `
    if (duplicate) return error('A file with this name already exists on this project.', 409)

    const uploadedBy = isAdmin(user) ? 'admin' : 'client'
    const ownerClientId = project.client_id as number
    const blobKey = `project-${projectId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, '_')}`

    const store = getStore('client-uploads')
    await store.set(blobKey, file, {
      metadata: {
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        projectId: String(projectId),
        clientId: String(ownerClientId),
      },
    })

    const [document] = await db.sql`
      INSERT INTO documents (
        project_id, client_id, blob_key, filename, content_type, byte_size, uploaded_by, category
      )
      VALUES (
        ${projectId},
        ${ownerClientId},
        ${blobKey},
        ${file.name},
        ${file.type || 'application/octet-stream'},
        ${file.size},
        ${uploadedBy},
        ${category}
      )
      RETURNING id, project_id, client_id, filename, content_type, byte_size, uploaded_by, category, created_at
    `

    const place = await clientAndProject(ownerClientId, projectId)
    await logActivity(
      'created',
      'document',
      Number(document.id),
      `Document ${document.filename} uploaded to ${place.projectTitle || 'a project'}${place.clientName ? ` for ${place.clientName}` : ''} as ${category}, by ${uploadedBy}`
    )
    return json({ document }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/documents' }
