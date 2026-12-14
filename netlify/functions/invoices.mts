import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { optionalDate } from './lib/stages.mts'
import { nextInstalmentIndex } from './lib/instalments.mts'
import { clientAndProject, invoiceActivitySummary, logActivity } from './lib/activity.mts'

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

async function projectForClient(projectId: number | null, clientId: number) {
  if (!projectId) return null
  const [project] = await db.sql`SELECT id, client_id FROM projects WHERE id = ${projectId}`
  if (!project) return undefined
  if (Number(project.client_id) !== clientId) return undefined
  return projectId
}

export default async (req: Request, _context: Context) => {
  if (req.method === 'GET') {
    const { user, response, client } = await requireAdminOrClient()
    if (response || !user) return response ?? error('Unauthorized', 401)

    if (isAdmin(user)) {
      const invoices = await db.sql`
        SELECT i.*, c.name AS client_name, c.company AS client_company, p.title AS project_title
        FROM invoices i
        JOIN clients c ON c.id = i.client_id
        LEFT JOIN projects p ON p.id = i.project_id
        ORDER BY i.created_at DESC
      `
      return json({ invoices })
    }

    const invoices = await db.sql`
      SELECT i.*, c.name AS client_name, c.company AS client_company, p.title AS project_title
      FROM invoices i
      JOIN clients c ON c.id = i.client_id
      LEFT JOIN projects p ON p.id = i.project_id
      WHERE i.client_id = ${client!.id} AND i.status IN ('sent', 'paid')
      ORDER BY i.created_at DESC
    `
    return json({ invoices })
  }

  if (req.method === 'POST') {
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
      issued_on?: string
      due_date?: string
      notes?: string
    }>(req)

    const clientId = Number(body.client_id)
    if (!Number.isFinite(clientId)) return error('Choose a client')
    const [client] = await db.sql`SELECT id FROM clients WHERE id = ${clientId}`
    if (!client) return error('Client not found', 404)

    const amount = parseAmount(body.amount)
    if (amount === null) return error('Enter an amount greater than zero')

    const projectId = body.project_id ? Number(body.project_id) : null
    if (projectId && !Number.isFinite(projectId)) return error('Invalid project')
    const linked = await projectForClient(projectId, clientId)
    if (projectId && linked === undefined) return error('That project does not belong to this client')

    const kind = body.kind && KINDS.has(body.kind) ? body.kind : 'deposit'
    const status = body.status && STATUSES.has(body.status) ? body.status : 'draft'
    const issuedOn = optionalDate(body.issued_on || new Date().toISOString().slice(0, 10))
    const dueDate = optionalDate(body.due_date ?? '')
    const paidOn = status === 'paid' ? new Date().toISOString().slice(0, 10) : null
    const fullPrice = parseOptionalAmount(body.full_price)
    const depositAmount = parseOptionalAmount(body.deposit_amount)
    const instalmentCount = kind === 'instalment' ? parseCount(body.instalment_count, 2) : null
    const instalmentIndex = kind === 'instalment' ? await nextInstalmentIndex(clientId, linked ?? null) : null

    const [seq] = await db.sql`SELECT nextval('invoice_number_seq') AS n`
    const number = `INV-${String(seq.n).padStart(4, '0')}`

    const [invoice] = await db.sql`
      INSERT INTO invoices (
        client_id, project_id, number, kind, amount, full_price, deposit_amount,
        instalment_count, instalment_index, status, issued_on, due_date, paid_on, notes
      )
      VALUES (
        ${clientId},
        ${linked ?? null},
        ${number},
        ${kind},
        ${amount},
        ${fullPrice},
        ${depositAmount},
        ${instalmentCount},
        ${instalmentIndex},
        ${status},
        ${issuedOn ?? null},
        ${dueDate ?? null},
        ${paidOn},
        ${body.notes?.trim() || ''}
      )
      RETURNING *
    `
    if (status === 'paid') await recordPaymentForPaidInvoice(invoice)
    const place = await clientAndProject(clientId, linked ?? null)
    await logActivity(
      'created',
      'invoice',
      Number(invoice.id),
      invoiceActivitySummary(invoice, place.clientName, place.projectTitle, 'created')
    )
    return json({ invoice }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/invoices' }
