import { db } from './db.mts'
import { requireAdmin } from './auth.mts'

function money(value: unknown) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return ''
  return `£${amount.toFixed(2)}`
}

function words(value: unknown) {
  return String(value || '')
    .replaceAll('_', ' ')
    .trim()
}

export async function clientAndProject(clientId: number | null, projectId: number | null) {
  let clientName = ''
  let projectTitle = ''
  if (projectId) {
    const [project] = await db.sql`
      SELECT p.title, c.name, c.company
      FROM projects p
      JOIN clients c ON c.id = p.client_id
      WHERE p.id = ${projectId}
    `
    projectTitle = project?.title || ''
    clientName = project?.company || project?.name || ''
  }
  if (!clientName && clientId) {
    const [client] = await db.sql`SELECT name, company FROM clients WHERE id = ${clientId}`
    clientName = client?.company || client?.name || ''
  }
  return { clientName, projectTitle }
}

export function invoiceActivitySummary(
  invoice: {
    number?: string
    kind?: string
    amount?: unknown
    status?: string
    instalment_index?: number | null
    instalment_count?: number | null
  },
  clientName: string,
  projectTitle: string,
  verb: string
) {
  const kind =
    invoice.kind === 'instalment'
      ? invoice.instalment_index && invoice.instalment_count
        ? `instalment ${invoice.instalment_index} of ${invoice.instalment_count}`
        : 'instalment'
      : invoice.kind === 'final'
        ? 'final payment'
        : invoice.kind === 'other'
          ? 'full price'
          : invoice.kind === 'extra'
            ? 'other'
            : invoice.kind === 'maintenance'
              ? 'maintenance'
              : 'deposit'
  const who = clientName || 'a client'
  const project = projectTitle ? `, ${projectTitle}` : ''
  const amount = money(invoice.amount)
  const status = words(invoice.status)
  return `Invoice ${invoice.number} ${verb} for ${who}${project}, ${kind}${amount ? `, ${amount}` : ''}${status ? `, ${status}` : ''}`
}

export async function logActivity(
  action: string,
  entity: string,
  entityId: number | null,
  summary: string
) {
  try {
    const { user } = await requireAdmin()
    const actor = user?.name || user?.email || 'Admin'
    await db.sql`
      INSERT INTO activity_log (action, entity, entity_id, summary, actor_name)
      VALUES (${action}, ${entity}, ${entityId}, ${summary}, ${actor})
    `
  } catch (err) {
    console.error('Could not write activity', err)
  }
}
