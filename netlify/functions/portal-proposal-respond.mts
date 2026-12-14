import type { Config, Context } from '@netlify/functions'
import { requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { agreementSummary, withAgreementsSchema } from './lib/agreements.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'

const ACTIONS = new Set(['accept', 'decline', 'request_changes'])

export default async (req: Request, context: Context) => {
  if (req.method !== 'PATCH') return methodNotAllowed(['PATCH'])

  const { response, client } = await requireAdminOrClient()
  if (response || !client) return response ?? error('Forbidden', 403)

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid proposal id')

  const body = await readJson<{ action?: string; reason?: string; message?: string }>(req)
  const action = body.action?.trim().toLowerCase()
  if (!action || !ACTIONS.has(action)) return error('Choose accept, decline, or request_changes')

  const [existing] = await withAgreementsSchema(db, () => db.sql`
    SELECT * FROM agreements WHERE id = ${id} AND kind = 'proposal'
  `)
  if (!existing) return error('Proposal not found', 404)
  if (Number(existing.client_id) !== client.id) return error('Forbidden', 403)
  if (existing.status !== 'sent' && existing.status !== 'revision_requested') {
    return error('This proposal cannot be responded to in its current state')
  }

  let status = existing.status
  let declineReason = existing.decline_reason || ''
  let clientMessage = existing.client_message || ''
  let completedOn = existing.completed_on

  if (action === 'accept') {
    status = 'accepted'
    declineReason = ''
    clientMessage = ''
    completedOn = new Date().toISOString().slice(0, 10)
  } else if (action === 'decline') {
    declineReason = body.reason?.trim() || ''
    if (!declineReason) return error('Please share why you are declining')
    status = 'declined'
    clientMessage = ''
    completedOn = null
  } else {
    clientMessage = body.message?.trim() || ''
    if (!clientMessage) return error('Describe the changes you would like')
    status = 'revision_requested'
    declineReason = ''
    completedOn = null
  }

  const [row] = await db.sql`
    UPDATE agreements
    SET
      status = ${status},
      decline_reason = ${declineReason},
      client_message = ${clientMessage},
      responded_at = NOW(),
      completed_on = ${completedOn},
      updated_at = NOW()
    WHERE id = ${id}
    RETURNING *
  `

  const place = await clientAndProject(client.id, row.project_id ? Number(row.project_id) : null)
  const verb =
    action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : 'requested changes on'
  await logActivity(
    'updated',
    'proposal',
    id,
    agreementSummary(row, place.clientName, place.projectTitle, verb)
  )

  return json({ proposal: row })
}

export const config: Config = { path: '/api/portal/proposals/:id/respond' }