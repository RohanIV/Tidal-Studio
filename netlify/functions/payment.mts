import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { optionalDate } from './lib/stages.mts'
import { clientAndProject, logActivity } from './lib/activity.mts'
import { paymentSummary, resolvePaymentLinks, syncInvoiceFromPayments } from './lib/payments.mts'

const METHODS = new Set(['bank', 'card', 'cash'])

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid payment id')

  const [existing] = await db.sql`SELECT * FROM payments WHERE id = ${id}`
  if (!existing) return error('Payment not found', 404)

  if (req.method === 'PATCH') {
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

    const links = await resolvePaymentLinks(
      {
        client_id: body.client_id === undefined ? Number(existing.client_id) : body.client_id,
        project_id: body.project_id === undefined ? existing.project_id : body.project_id,
        invoice_id: body.invoice_id === undefined ? existing.invoice_id : body.invoice_id,
        amount: body.amount === undefined ? existing.amount : body.amount,
      },
      id
    )
    if ('error' in links) return error(links.error || 'Could not save payment')

    const requestedMethod = body.method || existing.method
    if (requestedMethod === 'other' && existing.method !== 'other') {
      return error('Choose bank transfer, card, or cash')
    }
    if (requestedMethod !== 'other' && !METHODS.has(requestedMethod)) {
      return error('Choose bank transfer, card, or cash')
    }
    const method = requestedMethod === 'other' ? 'other' : requestedMethod
    const paidOn =
      body.paid_on === undefined
        ? existing.paid_on
        : optionalDate(body.paid_on || '') || existing.paid_on
    const reference = body.reference === undefined ? existing.reference : body.reference.trim()
    const notes = body.notes === undefined ? existing.notes : body.notes.trim()

    const [payment] = await db.sql`
      UPDATE payments
      SET
        client_id = ${links.clientId},
        project_id = ${links.projectId},
        invoice_id = ${links.invoiceId},
        amount = ${links.amount},
        method = ${method},
        paid_on = ${paidOn},
        reference = ${reference || ''},
        notes = ${notes || ''},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `

    const previousInvoice = existing.invoice_id ? Number(existing.invoice_id) : null
    if (previousInvoice && previousInvoice !== links.invoiceId) {
      await syncInvoiceFromPayments(previousInvoice)
    }
    await syncInvoiceFromPayments(links.invoiceId)

    const place = await clientAndProject(links.clientId, links.projectId)
    await logActivity(
      'updated',
      'payment',
      id,
      await paymentSummary(payment, place.clientName, place.projectTitle, links.invoiceNumber, 'updated')
    )
    return json({ payment })
  }

  if (req.method === 'DELETE') {
    await db.sql`DELETE FROM payments WHERE id = ${id}`
    const invoiceId = existing.invoice_id ? Number(existing.invoice_id) : null
    await syncInvoiceFromPayments(invoiceId)
    const [invoice] = invoiceId
      ? await db.sql`SELECT number FROM invoices WHERE id = ${invoiceId}`
      : [null]
    const place = await clientAndProject(
      Number(existing.client_id),
      existing.project_id ? Number(existing.project_id) : null
    )
    await logActivity(
      'deleted',
      'payment',
      id,
      await paymentSummary(existing, place.clientName, place.projectTitle, invoice?.number || '', 'deleted')
    )
    return json({ ok: true })
  }

  return methodNotAllowed(['PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/payments/:id' }
