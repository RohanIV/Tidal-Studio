import type { Config, Context } from '@netlify/functions'
import { isAdmin, requireAdmin, requireAdminOrClient } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { optionalDate } from './lib/stages.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'
import { paymentSummary, resolvePaymentLinks, syncInvoiceFromPayments } from './lib/payments.mts'

const METHODS = new Set(['bank', 'card', 'cash'])

export default async (req: Request, _context: Context) => {
  if (req.method === 'GET') {
    const { user, response, client } = await requireAdminOrClient()
    if (response || !user) return response ?? error('Unauthorized', 401)

    if (isAdmin(user)) {
      const payments = await db.sql`
        SELECT
          pay.*,
          c.name AS client_name,
          c.company AS client_company,
          p.title AS project_title,
          i.number AS invoice_number
        FROM payments pay
        JOIN clients c ON c.id = pay.client_id
        LEFT JOIN projects p ON p.id = pay.project_id
        LEFT JOIN invoices i ON i.id = pay.invoice_id
        ORDER BY pay.paid_on DESC, pay.id DESC
      `
      return json({ payments })
    }

    const payments = await db.sql`
      SELECT
        pay.*,
        c.name AS client_name,
        c.company AS client_company,
        p.title AS project_title,
        i.number AS invoice_number
      FROM payments pay
      JOIN clients c ON c.id = pay.client_id
      LEFT JOIN projects p ON p.id = pay.project_id
      LEFT JOIN invoices i ON i.id = pay.invoice_id
      WHERE pay.client_id = ${client!.id}
      ORDER BY pay.paid_on DESC, pay.id DESC
    `
    return json({ payments })
  }

  if (req.method === 'POST') {
    const { response } = await requireAdmin()
    if (response) return response
    const body = await readJson<{
      client_id?: number
      project_id?: number | string | null
      invoice_id?: number | string | null
      amount?: string | number
      method?: string
      paid_on?: string
      reference?: string
      notes?: string
    }>(req)

    const links = await resolvePaymentLinks(body)
    if ('error' in links) return error(links.error || 'Could not save payment')

    if (body.method === 'other') return error('Choose bank transfer, card, or cash')
    const method = body.method && METHODS.has(body.method) ? body.method : 'bank'
    const paidOn = optionalDate(body.paid_on || new Date().toISOString().slice(0, 10)) || new Date().toISOString().slice(0, 10)

    const [payment] = await db.sql`
      INSERT INTO payments (client_id, project_id, invoice_id, amount, method, paid_on, reference, notes)
      VALUES (
        ${links.clientId},
        ${links.projectId},
        ${links.invoiceId},
        ${links.amount},
        ${method},
        ${paidOn},
        ${body.reference?.trim() || ''},
        ${body.notes?.trim() || ''}
      )
      RETURNING *
    `
    await syncInvoiceFromPayments(links.invoiceId)
    const place = await clientAndProject(links.clientId, links.projectId)
    await logActivity(
      'created',
      'payment',
      Number(payment.id),
      await paymentSummary(payment, place.clientName, place.projectTitle, links.invoiceNumber, 'recorded')
    )
    return json({ payment }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/payments' }
