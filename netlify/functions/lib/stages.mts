export const DEFAULT_STAGES = [
  { id: 'consultation', label: 'Client consultation', status: 'pending' },
  { id: 'requirements', label: 'Requirements gathering', status: 'pending' },
  { id: 'wireframing', label: 'Wireframing', status: 'pending' },
  { id: 'design', label: 'UI/UX design', status: 'pending' },
  { id: 'development', label: 'Development', status: 'pending' },
  { id: 'testing', label: 'Testing', status: 'pending' },
  { id: 'approval', label: 'Client approval', status: 'pending' },
  { id: 'deployment', label: 'Deployment', status: 'pending' },
  { id: 'maintenance', label: 'Maintenance', status: 'pending' },
] as const

const STAGE_STATUSES = new Set(['complete', 'in_progress', 'pending'])

export type Stage = {
  id: string
  label: string
  status: 'complete' | 'in_progress' | 'pending'
}

export function normalizeStages(value: unknown): Stage[] {
  let parsed = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      parsed = null
    }
  }

  if (!Array.isArray(parsed)) {
    return DEFAULT_STAGES.map((stage) => ({
      id: stage.id,
      label: stage.label,
      status: stage.status,
    }))
  }

  return parsed
    .filter((item) => item && typeof item === 'object')
    .map((item, index) => {
      const stage = item as Partial<Stage>
      const label = String(stage.label || '').trim() || `Stage ${index + 1}`
      const status =
        stage.status && STAGE_STATUSES.has(stage.status) ? stage.status : 'pending'
      const id = String(stage.id || `stage-${index + 1}`).slice(0, 80)
      return { id, label: label.slice(0, 80), status }
    })
}

export function progressFromStages(stages: Stage[]) {
  if (!stages.length) return 0
  const complete = stages.filter((stage) => stage.status === 'complete').length
  return Math.round((complete / stages.length) * 100)
}

export function currentStageLabel(stages: Stage[]) {
  const active = stages.find((stage) => stage.status === 'in_progress')
  if (active) return active.label
  const next = stages.find((stage) => stage.status === 'pending')
  if (next) return next.label
  return stages[stages.length - 1]?.label || 'Development'
}

export function clampProgress(value: unknown, fallback = 0) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(0, Math.min(100, Math.round(num)))
}

export function optionalDate(value: unknown) {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const text = String(value).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  return text
}

export function normalizeQuotedPrice(value: unknown) {
  if (value === undefined) return undefined
  if (value === null) return null
  const amount = String(value).replace(/[^\d.,]/g, '').trim()
  return amount ? `£${amount}` : null
}

export function optionalText(value: unknown) {
  if (value === undefined) return undefined
  if (value === null) return null
  const text = String(value).trim()
  return text || null
}
