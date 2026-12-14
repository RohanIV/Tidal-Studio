import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { logActivity } from './lib/activity.mts'

export default async (req: Request, _context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  if (req.method === 'GET') {
    const clients = await db.sql`
      SELECT
        c.*,
        COUNT(p.id)::int AS project_count,
        COUNT(p.id) FILTER (
          WHERE p.status NOT IN ('delivered', 'archived')
        )::int AS active_project_count
      FROM clients c
      LEFT JOIN projects p ON p.client_id = c.id
      GROUP BY c.id
      ORDER BY c.created_at DESC
    `
    return json({ clients })
  }

  if (req.method === 'POST') {
    const body = await readJson<{
      name?: string
      company?: string
      email?: string
      phone?: string
      notes?: string
    }>(req)

    const name = body.name?.trim()
    const email = body.email?.trim().toLowerCase()
    if (!name || !email) return error('Name and email are required')

    try {
      const [client] = await db.sql`
        INSERT INTO clients (name, company, email, phone, notes)
        VALUES (
          ${name},
          ${body.company?.trim() || null},
          ${email},
          ${body.phone?.trim() || null},
          ${body.notes?.trim() || ''}
        )
        RETURNING *
      `
      await logActivity(
        'created',
        'client',
        Number(client.id),
        `Client ${client.company || client.name} created${client.company && client.company !== client.name ? ` for ${client.name}` : ''}, ${client.email}`
      )
      return json({ client }, 201)
    } catch {
      return error('Could not create client. Email may already exist.', 409)
    }
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/clients' }
