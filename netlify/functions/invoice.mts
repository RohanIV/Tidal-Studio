import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { optionalDate } from './lib/stages.mts'
import { nextInstalmentIndex } from './lib/instalments.mts'
import { clientAndProject, invoiceActivitySummary, logActivity } from './lib/activity.mts'
import { invoiceIsCovered, syncInvoiceFromPayments } from './lib/payments.mts'

const KINDS = new Set(['deposit', 'final', 'other', 'instalment', 'extra', 'maintenance'])
const STATUSES = new Set(['draft', 'sent', 'paid', 'cancelled'])

function parseAmount(value: unknown) {
  const amount = Number(String(value ?? '').replace(/[£,\s]/g, ''))
  if (!Number.isFinite(amount) || amount <= 0) return null
  return Math.round(amount * 100) / 100
}

function parseOptionalAmount(value: unknown) {
  if (value === undefined || value === null || value === '') return null
  const amount = Number(String(value).replace(/[£,\s]/g, ''))
  if (!Number.isFinite(amount) || amount < 0) return null
  return Math.round(amount * 100) / 100
}

function parseCount(value: unknown, fallback: number) {
  const count = Number(value)
  if (!Number.isFinite(count) || count < 1) return fallback
  return Math.min(99, Math.round(count))
}

export default async (req: Request, context: Context) => {
  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid invoice id')

  const [existing] = await db.sql`SELECT * FROM invoices WHERE id = ${id}`
  if (!existing) return error('Invoice not found', 404)

  if (req.method === 'GET') {
    const { user, response, client } = await requireAdminOrClient()
    if (response || !user) return response ?? error('Unauthorized', 401)
    if (!isAdmin(user)) {
      if (existing.client_id !== client!.id) return error('Forbidden', 403)
      if (!['sent', 'paid'].includes(String(existing.status))) return error('Invoice not found', 404)
    }
    const [invoice] = await db.sql`
      SELECT i.*, c.name AS client_name, c.company AS client_company, p.title AS project_title
      FROM invoices i
      JOIN clients c ON c.id = i.client_id
      LEFT JOIN projects p ON p.id = i.project_id
      WHERE i.id = ${id}
    `
    return json({ invoice })
  }

  if (req.method === 'PATCH') {
    const { response } = await requireAdmin()
    if (response) return response
    const body = await readJson<{
      client_id?: number
      project_id?: number | string | null
      kind?: string
      amount?: string | number
      full_price?: string | number | null
      deposit_amount?: string | number | null
      instalment_count?: string | number | null
      status?: string
      issued_on?: string | null
      due_date?: string | null
      notes?: string
    }>(req)

    const clientId = body.client_id === undefined ? Number(existing.client_id) : Number(body.client_id)
    if (!Number.isFinite(clientId)) return error('Choose a client')
    const [client] = await db.sql`SELECT id FROM clients WHERE id = ${clientId}`
    if (!client) return error('Client not found', 404)

    const amount = body.amount === undefined ? Number(existing.amount) : parseAmount(body.amount)
    if (amount === null || !Number.isFinite(amount) || amount <= 0) return error('Enter an amount greater than zero')

    let projectId = existing.project_id == null ? null : Number(existing.project_id)
    if (body.project_id !== undefined) {
      projectId = body.project_id ? Number(body.project_id) : null
    }
    if (projectId) {
      const [project] = await db.sql`SELECT id, client_id FROM projects WHERE id = ${projectId}`
      if (!project || Number(project.client_id) !== clientId) {
        return error('That project does not belong to this client')
      }
    }

    const kind = body.kind && KINDS.has(body.kind) ? body.kind : existing.kind
    const requested = body.status && STATUSES.has(body.status) ? body.status : existing.status
    const covered = await invoiceIsCovered(id, amount)
    let status = requested === 'paid' ? existing.status : requested
    if (requested === 'cancelled') status = 'cancelled'
    else if (existing.status === 'paid' && covered && requested !== 'cancelled') status = 'paid'
    else if (status === 'paid' && !covered) status = existing.status === 'paid' ? 'sent' : existing.status
    else if (covered && status !== 'cancelled') status = 'paid'
    const issuedOn =
      body.issued_on === undefined ? existing.issued_on : optionalDate(body.issued_on ?? '')
    const dueDate = body.due_date === undefined ? existing.due_date : optionalDate(body.due_date ?? '')
    const notes = body.notes === undefined ? existing.notes : body.notes.trim()
    const fullPrice =
      body.full_price === undefined ? existing.full_price : parseOptionalAmount(body.full_price)
    const depositAmount =
      body.deposit_amount === undefined ? existing.deposit_amount : parseOptionalAmount(body.deposit_amount)
    const instalmentCount =
      kind === 'instalment'
        ? parseCount(body.instalment_count ?? existing.instalment_count, 2)
        : null
    let instalmentIndex = kind === 'instalment' ? existing.instalment_index : null
    if (kind === 'instalment' && !instalmentIndex) {
      instalmentIndex = await nextInstalmentIndex(clientId, projectId, id)
    }
    let paidOn = existing.paid_on
    if (status !== 'paid') paidOn = null

    const [invoice] = await db.sql`
      UPDATE invoices
      SET
        client_id = ${clientId},
        project_id = ${projectId},
        kind = ${kind},
        amount = ${amount},
        full_price = ${fullPrice},
        deposit_amount = ${depositAmount},
        instalment_count = ${instalmentCount},
        instalment_index = ${instalmentIndex},
        status = ${status},
        issued_on = ${issuedOn ?? null},
        due_date = ${dueDate ?? null},
        paid_on = ${paidOn},
        notes = ${notes || ''},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    if (status !== 'cancelled') await syncInvoiceFromPayments(id)
    const [saved] = await db.sql`SELECT * FROM invoices WHERE id = ${id}`
    const place = await clientAndProject(
      Number(saved.client_id),
      saved.project_id ? Number(saved.project_id) : null
    )
    const verb = saved.status === 'paid' && existing.status !== 'paid' ? 'marked paid' : 'updated'
    await logActivity(
      'updated',
      'invoice',
      Number(saved.id),
      invoiceActivitySummary(saved, place.clientName, place.projectTitle, verb)
    )
    return json({ invoice: saved })
  }

  if (req.method === 'DELETE') {
    const { response } = await requireAdmin()
    if (response) return response
    await db.sql`DELETE FROM invoices WHERE id = ${id}`
    const place = await clientAndProject(
      Number(existing.client_id),
      existing.project_id ? Number(existing.project_id) : null
    )
    await logActivity(
      'deleted',
      'invoice',
      id,
      invoiceActivitySummary(existing, place.clientName, place.projectTitle, 'deleted')
    )
    return json({ ok: true })
  }

  return methodNotAllowed(['GET', 'PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/invoices/:id' }
