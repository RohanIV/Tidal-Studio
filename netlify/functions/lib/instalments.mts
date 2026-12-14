import { db } from './db.mts'

export async function nextInstalmentIndex(
  clientId: number,
  projectId: number | null,
  excludeId = 0
) {
  const rows = await db.sql`
    SELECT instalment_index
    FROM invoices
    WHERE client_id = ${clientId}
      AND project_id IS NOT DISTINCT FROM ${projectId}
      AND kind = 'instalment'
      AND status <> 'cancelled'
      AND id <> ${excludeId}
  `
  const used = new Set(
    rows
      .map((row) => Number(row.instalment_index))
      .filter((index) => Number.isFinite(index) && index > 0)
  )
  let index = 1
  while (used.has(index)) index += 1
  return index
}
