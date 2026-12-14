import { db } from './db.mts'

const METHOD_LABELS: Record<string, string> = {
  bank: 'bank transfer',
  card: 'card',
  cash: 'cash',
  other: 'other',
}

function parseAmount(value: unknown) {
  const amount = Number(String(value ?? '').replace(/[£,\s]/g, ''))
  if (!Number.isFinite(amount) || amount <= 0) return null
  return Math.round(amount * 100) / 100
}

function moneyText(value: unknown) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return ''
  return `£${amount.toFixed(2)}`
}

async function projectForClient(projectId: number | null, clientId: number) {
  if (!projectId) return null
  const [project] = await db.sql`SELECT id, client_id FROM projects WHERE id = ${projectId}`
  if (!project) return undefined
  if (Number(project.client_id) !== clientId) return undefined
  return projectId
}

export async function paymentSummary(
  payment: { amount?: unknown; method?: string; reference?: string },
  clientName: string,
  projectTitle: string,
  invoiceNumber: string,
  verb: string
) {
  const who = clientName || 'a client'
  const project = projectTitle ? `, ${projectTitle}` : ''
  const invoice = invoiceNumber ? ` for ${invoiceNumber}` : ''
  const method = METHOD_LABELS[payment.method || ''] || payment.method || ''
  const reference = payment.reference ? `, ref ${payment.reference}` : ''
  return `Payment ${verb} for ${who}${project}${invoice}, ${moneyText(payment.amount)}${method ? `, ${method}` : ''}${reference}`
}

export async function resolvePaymentLinks(
  body: {
    client_id?: number
    project_id?: number | string | null
    invoice_id?: number | string | null
    amount?: string | number
  },
  excludePaymentId = 0
) {
  const amount = parseAmount(body.amount)
  if (amount === null) return { error: 'Enter an amount greater than zero' }

  let clientId = Number(body.client_id)
  let projectId = body.project_id ? Number(body.project_id) : null
  const invoiceId = body.invoice_id ? Number(body.invoice_id) : null
  let invoiceNumber = ''

  if (invoiceId) {
    if (!Number.isFinite(invoiceId)) return { error: 'Invalid invoice' }
    const [invoice] = await db.sql`SELECT * FROM invoices WHERE id = ${invoiceId}`
    if (!invoice) return { error: 'Invoice not found' }
    if (invoice.status === 'cancelled') return { error: 'A cancelled invoice cannot take a payment' }
    if (Number.isFinite(clientId) && clientId !== Number(invoice.client_id)) {
      return { error: 'That invoice does not belong to this client' }
    }
    clientId = Number(invoice.client_id)
    projectId = invoice.project_id ? Number(invoice.project_id) : null
    invoiceNumber = invoice.number || ''
    const already = await invoicePaidTotal(invoiceId, excludePaymentId)
    const remaining = Math.round((Number(invoice.amount) - already) * 100) / 100
    if (amount - remaining > 0.001) {
      return {
        error:
          remaining > 0
            ? `This payment is more than the £${remaining.toFixed(2)} still due`
            : 'This invoice is already fully paid',
      }
    }
  }

  if (!Number.isFinite(clientId)) return { error: 'Choose a client' }
  const [client] = await db.sql`SELECT id FROM clients WHERE id = ${clientId}`
  if (!client) return { error: 'Client not found' }

  if (projectId && !Number.isFinite(projectId)) return { error: 'Invalid project' }
  const linked = await projectForClient(projectId, clientId)
  if (projectId && linked === undefined) return { error: 'That project does not belong to this client' }

  return {
    amount,
    clientId,
    projectId: linked ?? null,
    invoiceId: invoiceId || null,
    invoiceNumber,
  }
}

function money(value: unknown) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return 0
  return Math.round(amount * 100) / 100
}

function dateOnly(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getUTCFullYear()
    const month = String(value.getUTCMonth() + 1).padStart(2, '0')
    const day = String(value.getUTCDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  const text = String(value ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  if (text) {
    const parsed = new Date(text)
    if (!Number.isNaN(parsed.getTime())) return dateOnly(parsed)
  }
  return new Date().toISOString().slice(0, 10)
}

export async function invoicePaidTotal(invoiceId: number, excludePaymentId = 0) {
  const [row] = await db.sql`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM payments
    WHERE invoice_id = ${invoiceId}
      AND id <> ${excludePaymentId}
  `
  return money(row?.total)
}

export async function invoiceIsCovered(invoiceId: number, amount?: unknown) {
  const [invoice] = await db.sql`SELECT amount FROM invoices WHERE id = ${invoiceId}`
  const due = money(amount ?? invoice?.amount)
  const paid = await invoicePaidTotal(invoiceId)
  return due > 0 && paid + 0.001 >= due
}

export async function syncInvoiceFromPayments(invoiceId: number | null) {
  if (!invoiceId) return
  const [invoice] = await db.sql`SELECT id, amount, status, paid_on FROM invoices WHERE id = ${invoiceId}`
  if (!invoice || invoice.status === 'cancelled') return

  const paid = await invoicePaidTotal(invoiceId)
  const due = money(invoice.amount)
  if (paid + 0.001 >= due && due > 0) {
    if (invoice.status !== 'paid') {
      const [latest] = await db.sql`
        SELECT paid_on FROM payments
        WHERE invoice_id = ${invoiceId}
        ORDER BY paid_on DESC, id DESC
        LIMIT 1
      `
      await db.sql`
        UPDATE invoices
        SET status = 'paid',
            paid_on = ${dateOnly(latest?.paid_on ?? new Date().toISOString().slice(0, 10))},
            updated_at = NOW()
        WHERE id = ${invoiceId}
      `
    }
    return
  }

  if (invoice.status === 'paid') {
    await db.sql`
      UPDATE invoices
      SET status = 'sent',
          paid_on = NULL,
          updated_at = NOW()
      WHERE id = ${invoiceId}
    `
  }
}

export async function recordPaymentForPaidInvoice(invoice: {
  id: number
  client_id: number
  project_id?: number | null
  number?: string
  amount: unknown
  status?: string
  paid_on?: string | null
  issued_on?: string | null
}) {
  if (invoice.status !== 'paid') return
  const due = money(invoice.amount)
  const already = await invoicePaidTotal(Number(invoice.id))
  const remainder = Math.round((due - already) * 100) / 100
  if (remainder <= 0) return
  const paidOn = dateOnly(invoice.paid_on || invoice.issued_on || new Date().toISOString().slice(0, 10))
  await db.sql`
    INSERT INTO payments (client_id, project_id, invoice_id, amount, method, paid_on, reference, notes)
    VALUES (
      ${Number(invoice.client_id)},
      ${invoice.project_id ? Number(invoice.project_id) : null},
      ${Number(invoice.id)},
      ${remainder},
      'other',
      ${paidOn},
      ${invoice.number || ''},
      'Recorded when this invoice was marked paid'
    )
  `
}
