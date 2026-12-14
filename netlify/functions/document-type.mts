import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { logActivity } from './lib/activity.mts'

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid file type')

  const [existing] = await db.sql`SELECT id, slug, label FROM document_types WHERE id = ${id}`
  if (!existing) return error('File type not found', 404)

  if (req.method === 'PATCH') {
    const body = await readJson<{ label?: string }>(req)
    const label = body.label?.trim()
    if (!label) return error('Enter a file type name')
    if (label.length > 60) return error('File type name is too long')

    const [duplicate] = await db.sql`
      SELECT id FROM document_types
      WHERE lower(label) = lower(${label}) AND id <> ${id}
      LIMIT 1
    `
    if (duplicate) return error('A file type with this name already exists')

    const [type] = await db.sql`
      UPDATE document_types
      SET label = ${label}
      WHERE id = ${id}
      RETURNING id, slug, label, created_at
    `
    await logActivity(
      'updated',
      'document type',
      Number(type.id),
      existing.label === type.label
        ? `File type ${type.label} updated`
        : `File type renamed from ${existing.label} to ${type.label}`
    )
    return json({ type })
  }

  if (req.method === 'DELETE') {
    const [{ count }] = await db.sql`
      SELECT COUNT(*)::int AS count
      FROM documents
      WHERE category = ${existing.slug}
    `
    if (Number(count) > 0) {
      return error('Remove the files in this type before deleting it.')
    }

    const [{ total }] = await db.sql`SELECT COUNT(*)::int AS total FROM document_types`
    if (Number(total) <= 1) return error('Keep at least one file type.')

    await db.sql`DELETE FROM document_types WHERE id = ${id}`
    await logActivity('deleted', 'document type', id, `File type ${existing.label} deleted from document organisation`)
    return json({ ok: true })
  }

  return methodNotAllowed(['PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/document-types/:id' }
