import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { logActivity } from './lib/activity.mts'
import {
  EXPENSE_CATEGORIES,
  expenseDate,
  expenseSummary,
  parseExpenseAmount,
  resolveExpenseProject,
} from './lib/expenses.mts'

export default async (req: Request, _context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  if (req.method === 'GET') {
    const expenses = await db.sql`
      SELECT
        e.*,
        p.title AS project_title
      FROM expenses e
      LEFT JOIN projects p ON p.id = e.project_id
      ORDER BY e.spent_on DESC, e.id DESC
    `
    return json({ expenses })
  }

  if (req.method === 'POST') {
    const body = await readJson<{
      project_id?: number | string | null
      description?: string
      category?: string
      amount?: string | number
      spent_on?: string
      notes?: string
    }>(req)

    const description = body.description?.trim() || ''
    if (!description) return error('Enter what this expense was for')
    if (description.length > 160) return error('Keep the description to 160 characters')

    const amount = parseExpenseAmount(body.amount)
    if (amount == null) return error('Enter an amount greater than zero')

    const category = body.category && EXPENSE_CATEGORIES.has(body.category) ? body.category : ''
    if (!category) return error('Choose a category')

    const spentOn = expenseDate(body.spent_on)
    if (!spentOn) return error('Enter a valid date')

    const projectId = await resolveExpenseProject(body.project_id)
    if (projectId === undefined) return error('Choose a project that exists')

    const notes = (body.notes || '').trim().slice(0, 2000)

    const [expense] = await db.sql`
      INSERT INTO expenses (project_id, description, category, amount, spent_on, notes)
      VALUES (${projectId}, ${description}, ${category}, ${amount}, ${spentOn}, ${notes})
      RETURNING *
    `
    await logActivity('created', 'expense', Number(expense.id), await expenseSummary(expense, 'recorded'))
    return json({ expense }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/expenses' }
