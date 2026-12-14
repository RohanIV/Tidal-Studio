import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { json, methodNotAllowed } from './lib/http.mts'

export default async (req: Request, _context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  if (req.method !== 'GET') return methodNotAllowed(['GET'])

  const entries = await db.sql`
    SELECT
      a.id,
      a.action,
      a.entity,
      a.entity_id,
      a.summary,
      a.actor_name,
      a.created_at,
      COALESCE(c.company, c.name) AS invoice_client,
      p.title AS invoice_project
    FROM activity_log a
    LEFT JOIN invoices i ON a.entity = 'invoice' AND i.id = a.entity_id
    LEFT JOIN clients c ON c.id = i.client_id
    LEFT JOIN projects p ON p.id = i.project_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 300
  `
  return json({ entries })
}

export const config: Config = { path: '/api/activity' }
