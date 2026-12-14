import type { Config, Context } from '@netlify/functions'
import { requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed } from './lib/http.mts'
import { withAgreementsSchema } from './lib/agreements.mts'

export default async (req: Request, _context: Context) => {
  if (req.method !== 'GET') return methodNotAllowed(['GET'])

  const { response, client } = await requireAdminOrClient()
  if (response || !client) return response ?? error('Forbidden', 403)

  const rows = await withAgreementsSchema(db, () => db.sql`
    SELECT
      a.id,
      a.client_id,
      a.project_id,
      a.kind,
      a.title,
      a.amount,
      a.status,
      a.scope,
      a.sent_on,
      a.completed_on,
      a.decline_reason,
      a.client_message,
      a.responded_at,
      a.updated_at,
      p.title AS project_title
    FROM agreements a
    LEFT JOIN projects p ON p.id = a.project_id
    WHERE a.client_id = ${client.id}
      AND (
        (a.kind = 'proposal' AND a.status IN ('sent', 'accepted', 'declined', 'revision_requested'))
        OR (a.kind = 'contract' AND a.status IN ('sent', 'signed'))
      )
    ORDER BY a.updated_at DESC, a.id DESC
  `)

  return json({ proposals: rows })
}

export const config: Config = { path: '/api/portal/proposals' }