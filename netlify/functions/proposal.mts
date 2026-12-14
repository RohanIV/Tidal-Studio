import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'
import {
  agreementSummary,
  isProposalStatus,
  optionalDate,
  parseAgreementAmount,
  withAgreementsSchema,
} from './lib/agreements.mts'

const KINDS = new Set(['proposal', 'contract'])

async function projectForClient(projectId: number | null, clientId: number) {
  if (!projectId) return null
  const [project] = await db.sql`SELECT id, client_id FROM projects WHERE id = ${projectId}`
  if (!project) return undefined
  if (Number(project.client_id) !== clientId) return undefined
  return projectId
}

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid id')

  const [existing] = await withAgreementsSchema(db, () => db.sql`SELECT * FROM agreements WHERE id = ${id}`)
  if (!existing) return error('Record not found', 404)

  if (req.method === 'PATCH') {
    const body = await readJson<{
      client_id?: number
      project_id?: number | string | null
      kind?: string
      title?: string
      amount?: string | number | null
      status?: string
      scope?: string
      sent_on?: string | null
      completed_on?: string | null
      notes?: string
    }>(req)

    const kind = body.kind && KINDS.has(body.kind) ? body.kind : existing.kind
    const clientId =
      body.client_id === undefined ? Number(existing.client_id) : Number(body.client_id)
    if (!Number.isFinite(clientId)) return error('Choose a client')

    let projectId = existing.project_id == null ? null : Number(existing.project_id)
    if (body.project_id !== undefined) {
      projectId = body.project_id ? Number(body.project_id) : null
    }
    if (projectId) {
      const linked = await projectForClient(projectId, clientId)
      if (linked === undefined) return error('That project does not belong to this client')
    }

    const status =
      body.status && isProposalStatus(kind, body.status) ? body.status : existing.status
    const title = body.title === undefined ? existing.title : body.title.trim() || existing.title
    const amount =
      body.amount === undefined ? existing.amount : parseAgreementAmount(body.amount)
    const scope = body.scope === undefined ? existing.scope : body.scope.trim()
    const notes = body.notes === undefined ? existing.notes : body.notes.trim()
    const sentOn =
      body.sent_on === undefined ? existing.sent_on : optionalDate(body.sent_on ?? '')
    const completedOn =
      body.completed_on === undefined
        ? existing.completed_on
        : optionalDate(body.completed_on ?? '')

    const [row] = await db.sql`
      UPDATE agreements
      SET
        client_id = ${clientId},
        project_id = ${projectId},
        kind = ${kind},
        title = ${title},
        amount = ${amount},
        status = ${status},
        scope = ${scope},
        sent_on = ${sentOn},
        completed_on = ${completedOn},
        notes = ${notes},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    const place = await clientAndProject(clientId, projectId ? Number(projectId) : null)
    await logActivity(
      'updated',
      'proposal',
      Number(row.id),
      agreementSummary(row, place.clientName, place.projectTitle, 'updated')
    )
    return json({ proposal: row })
  }

  if (req.method === 'DELETE') {
    await db.sql`DELETE FROM agreements WHERE id = ${id}`
    const place = await clientAndProject(
      Number(existing.client_id),
      existing.project_id ? Number(existing.project_id) : null
    )
    await logActivity(
      'deleted',
      'proposal',
      id,
      agreementSummary(existing, place.clientName, place.projectTitle, 'deleted')
    )
    return json({ ok: true })
  }

  return methodNotAllowed(['PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/proposals/:id' }