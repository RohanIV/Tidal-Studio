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

export default async (req: Request, _context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  if (req.method === 'GET') {
    const rows = await withAgreementsSchema(db, () => db.sql`
      SELECT
        a.*,
        c.name AS client_name,
        c.company AS client_company,
        p.title AS project_title
      FROM agreements a
      JOIN clients c ON c.id = a.client_id
      LEFT JOIN projects p ON p.id = a.project_id
      ORDER BY a.updated_at DESC, a.id DESC
    `)
    const contractByParent = new Map<number, number>()
    for (const row of rows) {
      if (row.kind === 'contract' && row.parent_id) {
        const parentId = Number(row.parent_id)
        if (!contractByParent.has(parentId)) contractByParent.set(parentId, Number(row.id))
      }
    }
    const proposals = rows.map((row) => ({
      ...row,
      contract_id: row.kind === 'proposal' ? contractByParent.get(Number(row.id)) ?? null : null,
    }))
    return json({ proposals })
  }

  if (req.method === 'POST') {
    const body = await readJson<{
      client_id?: number
      project_id?: number | string | null
      parent_id?: number | string | null
      kind?: string
      title?: string
      amount?: string | number | null
      status?: string
      scope?: string
      sent_on?: string | null
      completed_on?: string | null
      notes?: string
    }>(req)

    let clientId = Number(body.client_id)
    if (!Number.isFinite(clientId)) return error('Choose a client')
    const [client] = await db.sql`SELECT id FROM clients WHERE id = ${clientId}`
    if (!client) return error('Client not found', 404)

    const kind = body.kind && KINDS.has(body.kind) ? body.kind : 'proposal'
    let projectId = body.project_id ? Number(body.project_id) : null
    if (projectId && !Number.isFinite(projectId)) return error('Invalid project')

    let parentId = body.parent_id ? Number(body.parent_id) : null
    let title = body.title?.trim() || (kind === 'contract' ? 'Contract' : 'Proposal')
    let amount = parseAgreementAmount(body.amount)
    let scope = body.scope?.trim() || ''
    let notes = body.notes?.trim() || ''

    if (parentId) {
      const [parent] = await db.sql`
        SELECT * FROM agreements WHERE id = ${parentId} AND kind = 'proposal'
      `
      if (!parent) return error('Proposal not found for this contract')
      if (kind !== 'contract') return error('Only contracts can link to a proposal')
      const [existingContract] = await db.sql`
        SELECT id FROM agreements WHERE parent_id = ${parentId} AND kind = 'contract' LIMIT 1
      `
      if (existingContract) return error('This proposal already has a contract')
      clientId = Number(parent.client_id)
      if (!projectId && parent.project_id) projectId = Number(parent.project_id)
      title = body.title?.trim() || `Contract — ${parent.title}`
      amount = amount ?? parseAgreementAmount(parent.amount)
      scope = body.scope?.trim() || parent.scope || ''
      notes = body.notes?.trim() || parent.notes || ''
    }

    const linked = projectId ? await projectForClient(projectId, clientId) : null
    if (projectId && linked === undefined) return error('That project does not belong to this client')

    const status = body.status && isProposalStatus(kind, body.status) ? body.status : 'draft'
    const sentOn = optionalDate(body.sent_on ?? '')
    const completedOn = optionalDate(body.completed_on ?? '')
    const finalProjectId = linked ?? null

    const [row] = await db.sql`
      INSERT INTO agreements (
        client_id, project_id, parent_id, kind, title, amount, status,
        scope, sent_on, completed_on, notes
      )
      VALUES (
        ${clientId},
        ${finalProjectId ? Number(finalProjectId) : null},
        ${parentId},
        ${kind},
        ${title},
        ${amount},
        ${status},
        ${scope},
        ${sentOn},
        ${completedOn},
        ${notes}
      )
      RETURNING *
    `

    const place = await clientAndProject(clientId, row.project_id ? Number(row.project_id) : null)
    await logActivity(
      'created',
      'proposal',
      Number(row.id),
      agreementSummary(row, place.clientName, place.projectTitle, 'created')
    )
    return json({ proposal: row }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/proposals' }