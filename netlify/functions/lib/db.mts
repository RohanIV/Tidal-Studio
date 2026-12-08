import { getDatabase } from '@netlify/database'

export const db = getDatabase()

export const PROJECT_STATUSES = [
  'enquiry',
  'quoted',
  'deposit_paid',
  'in_progress',
  'review',
  'revisions',
  'final_payment',
  'delivered',
  'archived',
] as const

export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export function isProjectStatus(value: string): value is ProjectStatus {
  return (PROJECT_STATUSES as readonly string[]).includes(value)
}
