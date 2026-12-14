import type { Config, Context } from '@netlify/functions'
import { requireAdmin } from './lib/auth.mts'
import { db } from './lib/db.mts'
import { error, json, methodNotAllowed, readJson } from './lib/http.mts'
import { logActivity } from './lib/activity.mts'

const STATUSES = new Set(['new', 'contacted', 'quoted', 'closed'])

export default async (req: Request, _context: Context) => {
  const { response } = await requireAdmin()
  if (response) return response

  if (req.method === 'GET') {
    const enquiries = await db.sql`
      SELECT * FROM enquiries ORDER BY created_at DESC
    `
    return json({ enquiries })
  }

  if (req.method === 'POST') {
    const body = await readJson<{
      name?: string
      company?: string
      email?: string
      phone?: string
      message?: string
      status?: string
    }>(req)

    const name = body.name?.trim()
    const email = body.email?.trim().toLowerCase()
    if (!name || !email) return error('Name and email are required')

    const status = body.status && STATUSES.has(body.status) ? body.status : 'new'
    const [enquiry] = await db.sql`
      INSERT INTO enquiries (name, company, email, phone, message, status)
      VALUES (
        ${name},
        ${body.company?.trim() || null},
        ${email},
        ${body.phone?.trim() || null},
        ${body.message?.trim() || ''},
        ${status}
      )
      RETURNING *
    `
    await logActivity(
      'created',
      'enquiry',
      Number(enquiry.id),
      `Enquiry from ${enquiry.name}${enquiry.company ? ` at ${enquiry.company}` : ''} created, ${enquiry.email}, status ${enquiry.status}`
    )
    return json({ enquiry }, 201)
  }

  return methodNotAllowed(['GET', 'POST'])
}

export const config: Config = { path: '/api/enquiries' }
