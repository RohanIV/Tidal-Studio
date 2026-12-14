import { db } from './db.mts'
import { optionalDate } from './stages.mts'

export const EXPENSE_CATEGORIES = new Set([
  'software',
  'domains',
  'hosting',
  'hardware',
  'travel',
  'subcontract',
  'marketing',
  'other',
])

const CATEGORY_LABELS: Record<string, string> = {
  software: 'Software',
  domains: 'Domains',
  hosting: 'Hosting',
  hardware: 'Hardware',
  travel: 'Travel',
  subcontract: 'Subcontractor',
  marketing: 'Marketing',
  other: 'Other',
}

export function parseExpenseAmount(value: unknown) {
  const amount = Number(String(value ?? '').replace(/[£,\s]/g, ''))
  if (!Number.isFinite(amount) || amount <= 0) return null
  return Math.round(amount * 100) / 100
}

export async function resolveExpenseProject(value: unknown) {
  if (value === undefined || value === null || value === '') return null
  const id = Number(value)
  if (!Number.isFinite(id)) return undefined
  const [project] = await db.sql`SELECT id FROM projects WHERE id = ${id}`
  if (!project) return undefined
  return id
}

export function expenseDate(value: unknown, fallback?: string) {
  if (value === undefined || value === null || value === '') {
    return fallback || new Date().toISOString().slice(0, 10)
  }
  return optionalDate(value) || null
}

export async function expenseSummary(
  expense: { description?: string; category?: string; amount?: unknown; project_id?: number | null },
  verb: string
) {
  const [project] = expense.project_id
    ? await db.sql`SELECT title FROM projects WHERE id = ${expense.project_id}`
    : [null]
  const category = CATEGORY_LABELS[expense.category || ''] || expense.category || 'Other'
  const amount = Number(expense.amount)
  const money = Number.isFinite(amount) ? `£${amount.toFixed(2)}` : ''
  const place = project?.title ? `, ${project.title}` : ''
  return `Expense ${verb}: ${expense.description || 'Studio cost'}, ${category}${money ? `, ${money}` : ''}${place}`
}
