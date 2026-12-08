import type { Config, Context } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { isAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, methodNotAllowed } from './lib/http.mts'

export default async (req: Request, context: Context) => {
  if (req.method !== 'GET') return methodNotAllowed(['GET'])

  const { user, response, client } = await requireAdminOrClient()
  if (response || !user) return response ?? error('Unauthorized', 401)

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid document id')

  const [doc] = await db.sql<{
    id: number
    client_id: number
    blob_key: string
    filename: string
    content_type: string | null
  }>`
    SELECT id, client_id, blob_key, filename, content_type
    FROM documents
    WHERE id = ${id}
  `

  if (!doc) return error('Document not found', 404)
  if (!isAdmin(user) && doc.client_id !== client!.id) {
    return error('Forbidden', 403)
  }

  const store = getStore('client-uploads')
  const data = await store.get(doc.blob_key, { type: 'arrayBuffer' })
  if (data === null) return error('File missing from storage', 404)

  const safeName = doc.filename.replace(/"/g, '')
  return new Response(data, {
    status: 200,
    headers: {
      'Content-Type': doc.content_type || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}

export const config: Config = { path: '/api/documents/:id/download' }
