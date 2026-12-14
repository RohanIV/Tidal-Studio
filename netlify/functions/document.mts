import type { Config, Context } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed } from './lib/http.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid document id')

  if (req.method !== 'DELETE') return methodNotAllowed(['DELETE'])

  const [doc] = await db.sql`SELECT id, blob_key, filename, project_id, client_id, category FROM documents WHERE id = ${id}`
  if (!doc) return error('Document not found', 404)

  try {
    await getStore('client-uploads').delete(doc.blob_key)
  } catch {
    // The database row is still removed if the stored file is already gone.
  }

  await db.sql`DELETE FROM documents WHERE id = ${id}`
  const place = await clientAndProject(
    doc.client_id ? Number(doc.client_id) : null,
    doc.project_id ? Number(doc.project_id) : null
  )
  await logActivity(
    'deleted',
    'document',
    id,
    `Document ${doc.filename} deleted from ${place.projectTitle || 'a project'}${place.clientName ? ` for ${place.clientName}` : ''}${doc.category ? `, ${doc.category}` : ''}`
  )
  return json({ ok: true })
}

export const config: Config = { path: '/api/documents/:id' }
