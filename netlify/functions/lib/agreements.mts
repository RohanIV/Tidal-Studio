import type { getDatabase } from '@netlify/database'
import { optionalDate } from './stages.mts'

type Db = ReturnType<typeof getDatabase>

function queryErrorMessage(err: unknown) {
  if (err instanceof Error && err.cause instanceof Error) return err.cause.message
  if (err instanceof Error) return err.message
  return String(err)
}

export function isMissingAgreementsTable(err: unknown) {
  return queryErrorMessage(err).includes('relation "agreements" does not exist')
}

/** Local dev can record a migration without creating the table; repair idempotently. */
export async function ensureAgreementsTable(db: Db) {
  await db.sql`
    CREATE TABLE IF NOT EXISTS agreements (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
      parent_id INTEGER REFERENCES agreements(id) ON DELETE SET NULL,
      kind TEXT NOT NULL CHECK (kind IN ('proposal', 'contract')),
      title TEXT NOT NULL DEFAULT '',
      amount NUMERIC(12, 2) CHECK (amount IS NULL OR amount > 0),
      status TEXT NOT NULL DEFAULT 'draft',
      scope TEXT DEFAULT '',
      sent_on DATE,
      completed_on DATE,
      notes TEXT DEFAULT '',
      decline_reason TEXT DEFAULT '',
      client_message TEXT DEFAULT '',
      responded_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await db.sql`ALTER TABLE agreements ADD COLUMN IF NOT EXISTS decline_reason TEXT DEFAULT ''`
  await db.sql`ALTER TABLE agreements ADD COLUMN IF NOT EXISTS client_message TEXT DEFAULT ''`
  await db.sql`ALTER TABLE agreements ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ`
  await db.sql`CREATE INDEX IF NOT EXISTS agreements_client_id_idx ON agreements(client_id)`
  await db.sql`CREATE INDEX IF NOT EXISTS agreements_project_id_idx ON agreements(project_id)`
  await db.sql`CREATE INDEX IF NOT EXISTS agreements_parent_id_idx ON agreements(parent_id)`
  await db.sql`CREATE INDEX IF NOT EXISTS agreements_kind_idx ON agreements(kind)`
  await db.sql`CREATE INDEX IF NOT EXISTS agreements_status_idx ON agreements(status)`
}

export async function withAgreementsSchema<T>(db: Db, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (!isMissingAgreementsTable(err)) throw err
    await ensureAgreementsTable(db)
    return await run()
  }
}

export const PROPOSAL_STATUSES = [
  'draft',
  'sent',
  'accepted',
  'declined',
  'revision_requested',
  'cancelled',
] as const
export const CONTRACT_STATUSES = ['draft', 'sent', 'signed', 'cancelled'] as const

export function parseAgreementAmount(value: unknown) {
  if (value === undefined || value === null || value === '') return null
  const amount = Number(String(value).replace(/[£,\s]/g, ''))
  if (!Number.isFinite(amount) || amount <= 0) return null
  return Math.round(amount * 100) / 100
}

export function isProposalStatus(kind: string, status: string) {
  if (kind === 'contract') return (CONTRACT_STATUSES as readonly string[]).includes(status)
  return (PROPOSAL_STATUSES as readonly string[]).includes(status)
}

export function agreementSummary(
  row: {
    kind?: string
    title?: string
    amount?: unknown
    status?: string
  },
  clientName: string,
  projectTitle: string,
  verb: string
) {
  const typeLabel = row.kind === 'contract' ? 'Contract' : 'Proposal'
  const who = clientName || 'a client'
  const project = projectTitle ? `, ${projectTitle}` : ''
  const title = row.title ? ` “${row.title}”` : ''
  const amount = row.amount != null ? `, £${Number(row.amount).toFixed(2)}` : ''
  const status = row.status ? `, ${row.status}` : ''
  return `${typeLabel}${title} ${verb} for ${who}${project}${amount}${status}`
}

export { optionalDate }