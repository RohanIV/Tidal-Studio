import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { logActivity } from './lib/activity.mts'

function slugify(label: string) {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return base || 'type'
}

export default async (req: Request, _context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  if (req.method === 'GET') {
    const types = await db.sql`
      SELECT id, slug, label, created_at
      FROM document_types
      ORDER BY id ASC
    `
    return json({ types })
  }

  if (req.method === 'POST') {
    const body = await readJson<{ label?: string }>(req)
    const label = body.label?.trim()
    if (!label) return error('Enter a file type name')
    if (label.length > 60) return error('File type name is too long')

    const [duplicate] = await db.sql`
      SELECT id FROM document_types WHERE lower(label) = lower(${label}) LIMIT 1
    `
    if (duplicate) return error('A file type with this name already exists')

    const base = slugify(label)
    let slug = base
    let suffix = 2
    while (true) {
      const [taken] = await db.sql`SELECT id FROM document_types WHERE slug = ${slug} LIMIT 1`
      if (!taken) break
      slug = `${base}-${suffix}`
      suffix += 1
    }

    const [type] = await db.sql`
      INSERT INTO document_types (slug, label)
      VALUES (${slug}, ${label})
      RETURNING id, slug, label, created_at
    `
    await logActivity('created', 'document type', Number(type.id), `File type ${type.label} created for organising documents`)
    return json({ type }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/document-types' }
