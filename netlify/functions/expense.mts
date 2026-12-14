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

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid expense id')

  const [existing] = await db.sql`SELECT * FROM expenses WHERE id = ${id}`
  if (!existing) return error('Expense not found', 404)

  if (req.method === 'PATCH') {
    const body = await readJson<{
      project_id?: number | string | null
      description?: string
      category?: string
      amount?: string | number
      spent_on?: string
      notes?: string
    }>(req)

    const description = body.description === undefined ? String(existing.description) : body.description.trim()
    if (!description) return error('Enter what this expense was for')
    if (description.length > 160) return error('Keep the description to 160 characters')

    const amount = body.amount === undefined ? Number(existing.amount) : parseExpenseAmount(body.amount)
    if (amount == null || !Number.isFinite(amount) || amount <= 0) return error('Enter an amount greater than zero')

    const category = body.category === undefined ? String(existing.category) : body.category
    if (!EXPENSE_CATEGORIES.has(category)) return error('Choose a category')

    const spentOn =
      body.spent_on === undefined
        ? existing.spent_on
        : expenseDate(body.spent_on, undefined)
    if (!spentOn) return error('Enter a valid date')

    const projectId =
      body.project_id === undefined
        ? existing.project_id
          ? Number(existing.project_id)
          : null
        : await resolveExpenseProject(body.project_id)
    if (projectId === undefined) return error('Choose a project that exists')

    const notes = body.notes === undefined ? String(existing.notes || '') : body.notes.trim().slice(0, 2000)

    const [expense] = await db.sql`
      UPDATE expenses
      SET
        project_id = ${projectId},
        description = ${description},
        category = ${category},
        amount = ${amount},
        spent_on = ${spentOn},
        notes = ${notes},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    await logActivity('updated', 'expense', id, await expenseSummary(expense, 'updated'))
    return json({ expense })
  }

  if (req.method === 'DELETE') {
    await db.sql`DELETE FROM expenses WHERE id = ${id}`
    await logActivity('deleted', 'expense', id, await expenseSummary(existing, 'deleted'))
    return json({ ok: true })
  }

  return methodNotAllowed(['PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/expenses/:id' }
