import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { logActivity } from './lib/activity.mts'

const STATUSES = new Set(['new', 'contacted', 'quoted', 'closed'])

export default async (req: Request, context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  const id = Number(context.params?.id)
  if (!Number.isFinite(id)) return error('Invalid enquiry id')

  const [existing] = await db.sql`SELECT * FROM enquiries WHERE id = ${id}`
  if (!existing) return error('Enquiry not found', 404)

  if (req.method === 'PATCH') {
    const body = await readJson<{
      name?: string
      company?: string | null
      email?: string
      phone?: string | null
      message?: string
      status?: string
    }>(req)

    if (body.status && !STATUSES.has(body.status)) return error('Invalid status')

    const name = body.name?.trim() ?? existing.name
    const email = body.email?.trim().toLowerCase() ?? existing.email
    const company =
      body.company === undefined ? existing.company : body.company?.trim() || null
    const phone = body.phone === undefined ? existing.phone : body.phone?.trim() || null
    const message = body.message === undefined ? existing.message : body.message
    const status = body.status ?? existing.status

    const [enquiry] = await db.sql`
      UPDATE enquiries
      SET
        name = ${name},
        company = ${company},
        email = ${email},
        phone = ${phone},
        message = ${message},
        status = ${status},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    const statusNote =
      status !== existing.status
        ? `status changed from ${existing.status} to ${enquiry.status}`
        : `status ${enquiry.status}`
    await logActivity(
      'updated',
      'enquiry',
      Number(enquiry.id),
      `Enquiry from ${enquiry.name}${enquiry.company ? ` at ${enquiry.company}` : ''} updated, ${statusNote}`
    )
    return json({ enquiry })
  }

  if (req.method === 'DELETE') {
    await db.sql`DELETE FROM enquiries WHERE id = ${id}`
    await logActivity(
      'deleted',
      'enquiry',
      id,
      `Enquiry from ${existing.name}${existing.company ? ` at ${existing.company}` : ''} deleted, was ${existing.status}`
    )
    return json({ ok: true })
  }

  return methodNotAllowed(['PATCH', 'DELETE'])
}

export const config: Config = { path: '/api/enquiries/:id' }
