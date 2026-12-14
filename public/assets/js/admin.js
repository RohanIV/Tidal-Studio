import { api, requireAppSession, showLocalPreviewBanner } from './auth.js'
import { downloadInvoicePdf } from './invoice-pdf.js'

const adminSession = await requireAppSession({ adminOnly: true })
if (!adminSession) {
  throw new Error('redirecting')
}
showLocalPreviewBanner()

const STATUS_LABELS = {
  enquiry: 'Enquiry',
  quoted: 'Quoted',
  deposit_paid: 'Deposit paid',
  in_progress: 'In progress',
  review: 'Review',
  revisions: 'Revisions',
  final_payment: 'Final payment',
  delivered: 'Delivered',
  archived: 'Archived',
}

const ENQUIRY_LABELS = {
  new: 'New',
  contacted: 'Contacted',
  quoted: 'Quoted',
  closed: 'Closed',
}

const STAGE_LABELS = {
  complete: 'Complete',
  in_progress: 'In progress',
  pending: 'Pending',
}

const LATER = {
  analytics: 'Analytics',
  time: 'Time Tracking',
  messages: 'Messages',
  websites: 'Websites',
  domains: 'Domains & Hosting',
  maintenance: 'Maintenance',
  notifications: 'Notifications',
}

const BUILT = new Set([
  'dashboard',
  'clients',
  'projects',
  'tasks',
  'calendar',
  'documents',
  'enquiries',
  'proposals',
  'invoices',
  'payments',
  'revenue',
  'activity',
  'settings',
])

const state = {
  clients: [],
  projects: [],
  documents: [],
  tasks: [],
  enquiries: [],
  proposals: [],
  invoicePrefill: null,
  invoices: [],
  payments: [],
  expenses: [],
  activity: [],
  activityPage: 1,
  activityPageSize: 10,
  selectedPaymentId: null,
  paymentQuery: '',
  paymentClient: '',
  paymentMethod: '',
  paymentDate: '',
  activityDate: '',
  activityUser: '',
  invoicePage: 1,
  invoicePageSize: 10,
  paymentPage: 1,
  paymentPageSize: 10,
  expensePage: 1,
  expensePageSize: 10,
  clientPage: 1,
  clientPageSize: 10,
  checkedClientIds: [],
  activityAction: '',
  selectedClientId: null,
  selectedProjectId: null,
  selectedEnquiryId: null,
  projectDetail: null,
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  taskProject: '',
  taskSort: 'earliest',
  hideCompleted: true,
  enquiryStatus: '',
  proposalQuery: '',
  proposalKind: '',
  proposalStatus: '',
  proposalClient: '',
  proposalPage: 1,
  proposalPageSize: 10,
  selectedProposalId: null,
  documentProject: '',
  documentType: '',
  documentTypes: [],
  projectStatus: '',
  projectDate: 'all',
  projectSort: 'earliest',
  projectQuery: '',
  clientQuery: '',
  invoiceQuery: '',
  invoiceStatus: '',
  invoiceClient: '',
  selectedInvoiceId: null,
  calView: 'days',
  calPopOpen: false,
  calYearStart: new Date().getFullYear() - (new Date().getFullYear() % 12),
  selectedExpenseId: null,
  expenseQuery: '',
  expenseCategory: '',
  expenseProject: '',
  expenseDate: '',
  chartShowEarned: true,
  chartShowSpent: true,
  chartShowInvoices: true,
  chartZoom: 1,
  chartPan: 0.5,
}

const selectedFileIds = new Set()
const selectedInvoiceIds = new Set()
let messageTimer = 0

const openDocGroups = new Map()

const statusOptions = Object.entries(STATUS_LABELS)
  .map(([value, label]) => `<option value="${value}">${label}</option>`)
  .join('')

document.getElementById('project-status-create').innerHTML = statusOptions
document.getElementById('detail-status').innerHTML = statusOptions
document.getElementById('project-filter-status').innerHTML =
  '<option value="">All statuses</option>' + statusOptions

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function formatStatus(status) {
  return STATUS_LABELS[status] || status
}

function formatSize(bytes) {
  const size = Number(bytes) || 0
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function priceAmount(value) {
  return String(value ?? '').replace(/[^\d.,]/g, '')
}

function formatPrice(value) {
  const amount = priceAmount(value)
  return amount ? `£${amount}` : ''
}

function formatMoney(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '£0.00'
  return amount.toLocaleString('en-GB', { style: 'currency', currency: 'GBP' })
}

const INVOICE_KIND_LABELS = {
  deposit: 'Deposit',
  final: 'Final payment',
  instalment: 'Instalment',
  other: 'Full price',
  extra: 'Other',
  maintenance: 'Maintenance',
}

const EXPENSE_CATEGORY_LABELS = {
  software: 'Software',
  domains: 'Domains',
  hosting: 'Hosting',
  hardware: 'Hardware',
  travel: 'Travel',
  subcontract: 'Subcontractor',
  marketing: 'Marketing',
  other: 'Other',
}

const INVOICE_STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  overdue: 'Overdue',
  paid: 'Paid',
  cancelled: 'Cancelled',
}

const AGREEMENT_KIND_LABELS = {
  proposal: 'Proposal',
  contract: 'Contract',
}

const PROPOSAL_STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  revision_requested: 'Changes requested',
  cancelled: 'Cancelled',
}

const CONTRACT_STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  signed: 'Signed',
  cancelled: 'Cancelled',
}

function todayKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

function invoiceDisplayStatus(invoice) {
  if (invoice.status === 'sent' && dateKey(invoice.due_date) && dateKey(invoice.due_date) < todayKey()) return 'overdue'
  return invoice.status
}

function formatDate(value) {
  if (!value) return '—'
  const text = String(value).slice(0, 10)
  const date = new Date(`${text}T00:00:00`)
  if (Number.isNaN(date.getTime())) return text
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function dateKey(value) {
  if (!value) return ''
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getUTCFullYear()
    const month = String(value.getUTCMonth() + 1).padStart(2, '0')
    const day = String(value.getUTCDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  const text = String(value)
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  const parsed = new Date(text)
  if (Number.isNaN(parsed.getTime())) return ''
  const year = parsed.getUTCFullYear()
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0')
  const day = String(parsed.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function showMessage(text, isError = false) {
  const el = document.getElementById('app-message')
  el.textContent = text
  el.classList.toggle('error-text', isError)
  el.setAttribute('role', isError ? 'alert' : 'status')
  el.classList.remove('hidden')
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => el.classList.add('hidden'), isError ? 12000 : 3000)
}

function showLoadError(text) {
  const el = document.getElementById('app-message')
  if (!el) return
  el.textContent = text
  el.classList.add('error-text')
  el.setAttribute('role', 'alert')
  el.classList.remove('hidden')
  clearTimeout(messageTimer)
}

function dashboardLoadHint(err) {
  if (location.protocol === 'file:') {
    return 'This dashboard needs Netlify dev — do not open the HTML file directly. Run netlify dev, then open http://localhost:8888/pages/admin.html'
  }
  const port = location.port
  if (port === '5500' || port === '5501') {
    return 'Live Server cannot run dashboard APIs. Stop Live Server, run netlify dev, then open http://localhost:8888/pages/admin.html'
  }
  if (err?.status === 404) {
    return 'Dashboard APIs were not found on this server. Use Netlify dev: http://localhost:8888/pages/admin.html'
  }
  if (err?.status === 500) {
    return 'A dashboard API failed (500). Restart netlify dev, run netlify database migrations apply, then hard-refresh http://localhost:8888/pages/admin.html'
  }
  return err?.message || 'Could not load dashboard'
}

function setUploading(form, busy) {
  const status = form.querySelector('[data-upload-status]')
  const button = form.querySelector('[type="submit"]')
  if (status) status.classList.toggle('hidden', !busy)
  if (button) button.disabled = busy
}

function crc32(bytes) {
  let crc = ~0
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i]
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return ~crc >>> 0
}

function uniqueZipName(name, used) {
  const clean = String(name || 'file').replace(/[\\/]/g, '-')
  if (!used.has(clean.toLowerCase())) {
    used.add(clean.toLowerCase())
    return clean
  }
  const dot = clean.lastIndexOf('.')
  const base = dot > 0 ? clean.slice(0, dot) : clean
  const ext = dot > 0 ? clean.slice(dot) : ''
  let n = 2
  let next = `${base}-${n}${ext}`
  while (used.has(next.toLowerCase())) {
    n += 1
    next = `${base}-${n}${ext}`
  }
  used.add(next.toLowerCase())
  return next
}

function zipStore(files) {
  const encoder = new TextEncoder()
  const parts = []
  const central = []
  let offset = 0
  files.forEach((file) => {
    const name = encoder.encode(file.name)
    const data = file.data
    const crc = crc32(data)
    const local = new Uint8Array(30 + name.length)
    const view = new DataView(local.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true)
    view.setUint16(6, 0x0800, true)
    view.setUint16(8, 0, true)
    view.setUint32(14, crc, true)
    view.setUint32(18, data.length, true)
    view.setUint32(22, data.length, true)
    view.setUint16(26, name.length, true)
    local.set(name, 30)
    parts.push(local, data)

    const dir = new Uint8Array(46 + name.length)
    const dview = new DataView(dir.buffer)
    dview.setUint32(0, 0x02014b50, true)
    dview.setUint16(4, 20, true)
    dview.setUint16(6, 20, true)
    dview.setUint16(8, 0x0800, true)
    dview.setUint32(16, crc, true)
    dview.setUint32(20, data.length, true)
    dview.setUint32(24, data.length, true)
    dview.setUint16(28, name.length, true)
    dview.setUint32(42, offset, true)
    dir.set(name, 46)
    central.push(dir)
    offset += local.length + data.length
  })
  const centralSize = central.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const eview = new DataView(end.buffer)
  eview.setUint32(0, 0x06054b50, true)
  eview.setUint16(8, files.length, true)
  eview.setUint16(10, files.length, true)
  eview.setUint32(12, centralSize, true)
  eview.setUint32(16, offset, true)
  return new Blob([...parts, ...central, end], { type: 'application/zip' })
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function visibleDocuments() {
  let docs = state.documents.slice()
  if (state.documentProject) {
    docs = docs.filter((doc) => String(doc.project_id) === String(state.documentProject))
  }
  if (state.documentType) {
    docs = docs.filter((doc) => (doc.category || 'project') === state.documentType)
  }
  return docs
}

function projectVisibleDocs(projectId) {
  return visibleDocuments().filter((doc) => String(doc.project_id || 'none') === String(projectId))
}

async function downloadDocuments(docs, zipName) {
  if (!docs.length) {
    showMessage('Select at least one file to download.', true)
    return
  }
  if (docs.length === 1) {
    const link = document.createElement('a')
    link.href = `/api/documents/${docs[0].id}/download`
    link.download = docs[0].filename
    link.click()
    showMessage('Download started')
    return
  }
  showMessage('Preparing download')
  const used = new Set()
  const files = []
  for (const doc of docs) {
    const res = await fetch(`/api/documents/${doc.id}/download`, { credentials: 'include' })
    if (!res.ok) throw new Error('Could not download one of the files.')
    files.push({
      name: uniqueZipName(doc.filename, used),
      data: new Uint8Array(await res.arrayBuffer()),
    })
  }
  saveBlob(zipStore(files), zipName)
  showMessage('Download started')
}

function parseRoute() {
  const raw = (location.hash || '#dashboard').slice(1)
  const [view, id] = raw.split('/')
  return { view: view || 'dashboard', id: id ? Number(id) : null }
}

function setActiveNav(view) {
  document.querySelectorAll('.dash-nav a').forEach((link) => {
    link.classList.toggle('is-active', link.dataset.nav === view)
  })
}

function showView(name) {
  document.querySelectorAll('.view').forEach((section) => {
    section.classList.toggle('hidden', section.dataset.view !== name)
  })
}

function fillSelect(select, items, placeholder, labelFn) {
  if (!select) return
  const current = select.value
  select.innerHTML =
    `<option value="">${placeholder}</option>` +
    items.map((item) => `<option value="${item.id}">${escapeHtml(labelFn(item))}</option>`).join('')
  if ([...select.options].some((opt) => opt.value === current)) select.value = current
}

function fillClientSelects() {
  fillSelect(document.getElementById('project-client-id'), state.clients, 'Select client', (c) => c.name)
  fillSelect(document.getElementById('detail-client-id'), state.clients, 'Select client', (c) => c.name)
  fillSelect(document.getElementById('invoice-client-id'), state.clients, 'Select client', (c) => c.company || c.name)
  fillSelect(document.getElementById('invoice-edit-client-id'), state.clients, 'Select client', (c) => c.company || c.name)
  const clientFilter = document.getElementById('invoice-filter-client')
  if (clientFilter) {
    const current = state.invoiceClient
    clientFilter.innerHTML =
      '<option value="">All clients</option>' +
      state.clients.map((client) => `<option value="${client.id}">${escapeHtml(client.company || client.name)}</option>`).join('')
    clientFilter.value = current
  }
  fillInvoiceProjects('invoice-project-id', document.getElementById('invoice-client-id')?.value)
  fillInvoiceProjects('invoice-edit-project-id', document.getElementById('invoice-edit-client-id')?.value)
  fillSelect(document.getElementById('proposal-client-id'), state.clients, 'Select client', (c) => c.company || c.name)
  fillSelect(document.getElementById('proposal-edit-client-id'), state.clients, 'Select client', (c) => c.company || c.name)
  const proposalClientFilter = document.getElementById('proposal-filter-client')
  if (proposalClientFilter) {
    const current = state.proposalClient
    proposalClientFilter.innerHTML =
      '<option value="">All clients</option>' +
      state.clients.map((client) => `<option value="${client.id}">${escapeHtml(client.company || client.name)}</option>`).join('')
    proposalClientFilter.value = current
  }
  fillInvoiceProjects('proposal-project-id', document.getElementById('proposal-client-id')?.value)
  fillInvoiceProjects('proposal-edit-project-id', document.getElementById('proposal-edit-client-id')?.value)
}

function fillInvoiceProjects(selectId, clientId, selectedId = '') {
  const select = document.getElementById(selectId)
  if (!select) return
  const current = selectedId || select.value
  const projects = state.projects.filter((project) => !clientId || String(project.client_id) === String(clientId))
  select.innerHTML =
    '<option value="">No project</option>' +
    projects.map((project) => `<option value="${project.id}">${escapeHtml(project.title)}</option>`).join('')
  if ([...select.options].some((option) => option.value === String(current))) select.value = String(current)
}

function typeLabel(slug) {
  return state.documentTypes.find((type) => type.slug === slug)?.label || slug || 'Files'
}

function fillDocumentTypeSelects() {
  const options = state.documentTypes
    .map((type) => `<option value="${escapeHtml(type.slug)}">${escapeHtml(type.label)}</option>`)
    .join('')
  const upload = document.getElementById('document-upload-type')
  const projectUpload = document.getElementById('project-upload-type')
  const filter = document.getElementById('document-filter-type')
  if (upload) {
    const current = upload.value
    upload.innerHTML = options
    if ([...upload.options].some((opt) => opt.value === current)) upload.value = current
    else if ([...upload.options].some((opt) => opt.value === 'project')) upload.value = 'project'
  }
  if (projectUpload) {
    const current = projectUpload.value
    projectUpload.innerHTML = options
    if ([...projectUpload.options].some((opt) => opt.value === current)) projectUpload.value = current
    else if ([...projectUpload.options].some((opt) => opt.value === 'project')) projectUpload.value = 'project'
  }
  if (filter) {
    const current = state.documentType
    filter.innerHTML = '<option value="">All files</option>' + options
    filter.value = current
  }
}

function renderDocumentTypes() {
  const list = document.getElementById('document-types-list')
  if (!list) return
  list.innerHTML = state.documentTypes.length
    ? state.documentTypes
        .map(
          (type) => `
          <li>
            <input value="${escapeHtml(type.label)}" maxlength="60" data-type-label="${type.id}" aria-label="${escapeHtml(type.label)} name">
            <button type="button" class="app-btn" data-type-save="${type.id}">Save</button>
            <button type="button" class="app-btn" data-type-delete="${type.id}">Remove</button>
          </li>`
        )
        .join('')
    : '<li class="empty">No file types yet.</li>'
  fillDocumentTypeSelects()
}

function fillProjectSelects() {
  fillSelect(document.getElementById('task-project-id'), state.projects, 'No project', (p) => p.title)
  fillSelect(document.getElementById('document-project-id'), state.projects, 'Select project', (p) => p.title)
  const docFilter = document.getElementById('document-filter-project')
  if (docFilter) {
    const current = state.documentProject
    docFilter.innerHTML =
      '<option value="">All projects</option>' +
      state.projects.map((project) => `<option value="${project.id}">${escapeHtml(project.title)}</option>`).join('')
    docFilter.value = current
  }
  const filter = document.getElementById('task-filter-project')
  if (filter) {
    const current = state.taskProject
    filter.innerHTML =
      '<option value="">All projects</option>' +
      state.projects.map((project) => `<option value="${project.id}">${escapeHtml(project.title)}</option>`).join('')
    filter.value = current
  }
}

function stageLabel(project) {
  const stages = Array.isArray(project.stages) ? project.stages : []
  const active = stages.find((stage) => stage.status === 'in_progress')
  if (active) return active.label
  const next = stages.find((stage) => stage.status === 'pending')
  if (next) return next.label
  return formatStatus(project.status)
}

function isActiveProject(project) {
  return !['delivered', 'archived'].includes(project.status)
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
  fillSelect(document.getElementById('expense-project-id'), state.projects, 'No project', (project) => project.title)
  fillSelect(document.getElementById('expense-edit-project-id'), state.projects, 'No project', (project) => project.title)
  const expenseFilter = document.getElementById('expense-filter-project')
  if (expenseFilter) {
    const current = state.expenseProject
    expenseFilter.innerHTML =
      '<option value="">All projects</option><option value="none">No project</option>' +
      state.projects.map((project) => `<option value="${project.id}">${escapeHtml(project.title)}</option>`).join('')
    expenseFilter.value = current
  }
}

function inThisWeek(value) {
  if (!value) return false
  const due = startOfDay(new Date(`${dateKey(value)}T00:00:00`))
  const today = startOfDay(new Date())
  const end = new Date(today)
  end.setDate(today.getDate() + 7)
  return due >= today && due <= end
}

function upcomingDeadlines() {
  const items = []
  state.projects.forEach((project) => {
    if (project.due_date && inThisWeek(project.due_date) && isActiveProject(project)) {
      items.push({
        kind: 'project',
        id: project.id,
        title: project.title,
        due: project.due_date,
      })
    }
  })
  state.tasks.forEach((task) => {
    if (task.status === 'open' && task.due_date && inThisWeek(task.due_date)) {
      items.push({
        kind: 'task',
        id: task.id,
        title: task.title,
        due: task.due_date,
        projectId: task.project_id,
      })
    }
  })
  return items.sort((a, b) => dateKey(a.due).localeCompare(dateKey(b.due)))
}

function renderDashboard() {
  const active = state.projects.filter(isActiveProject)
  const pending = state.tasks.filter((task) => task.status === 'open')
  document.getElementById('stat-active').textContent = String(active.length)
  document.getElementById('stat-clients').textContent = String(state.clients.length)
  document.getElementById('stat-tasks').textContent = String(pending.length)
  document.getElementById('stat-invoices').textContent = String(
    state.invoices.filter((invoice) => invoice.status === 'sent').length
  )

  const deadlines = upcomingDeadlines()
  const note = document.getElementById('deadline-note')
  note.textContent = deadlines.length
    ? `You have ${deadlines.length} upcoming deadline${deadlines.length === 1 ? '' : 's'} this week.`
    : 'No upcoming deadlines this week.'

  const count = document.getElementById('notify-count')
  const signature = deadlines.map((item) => `${item.kind}:${item.id}:${dateKey(item.due)}`).join('|')
  const seen = localStorage.getItem('notify-seen') === signature
  count.textContent = String(deadlines.length)
  count.classList.toggle('hidden', deadlines.length === 0 || seen)
  count.dataset.signature = signature

  const list = document.getElementById('dash-projects')
  list.innerHTML = active.length
    ? active
        .slice(0, 6)
        .map((project) => {
          const progress = Number(project.progress) || 0
          return `
            <div class="progress-item" data-open-project="${project.id}">
              <div class="progress-item__top">
                <strong>${escapeHtml(project.title)}</strong>
                <span>${progress}%</span>
              </div>
              <div class="progress-item__stage">${escapeHtml(stageLabel(project))}</div>
              <div class="progress-track"><i class="${progress >= 80 ? 'is-high' : ''}" style="width:${progress}%"></i></div>
            </div>`
        })
        .join('')
    : '<p class="empty">No active projects yet.</p>'

  const upcoming = pending
    .slice()
    .sort((a, b) => {
      if (!a.due_date && !b.due_date) return 0
      if (!a.due_date) return 1
      if (!b.due_date) return -1
      return dateKey(a.due_date).localeCompare(dateKey(b.due_date))
    })
    .slice(0, 6)

  document.getElementById('dash-tasks').innerHTML = upcoming.length
    ? upcoming
        .map(
          (task) => `
          <li>
            <button type="button" class="linkish" data-open-task="${task.id}">${escapeHtml(task.title)}</button>
            <span class="muted">${escapeHtml(formatDate(task.due_date))}</span>
          </li>`
        )
        .join('')
    : '<li class="empty">No pending tasks.</li>'

  document.getElementById('dash-clients').innerHTML = state.clients.length
    ? state.clients
        .slice(0, 6)
        .map(
          (client) => `
          <li>
            <button type="button" class="linkish" data-open-client="${client.id}">${escapeHtml(client.company || client.name)}</button>
            <span class="muted">${escapeHtml(client.name)}</span>
          </li>`
        )
        .join('')
    : '<li class="empty">No clients yet.</li>'
}

function clientPendingTotal(clientId) {
  return pendingPaymentRows()
    .filter((row) => Number(row.clientId) === Number(clientId))
    .reduce((sum, row) => sum + row.pending, 0)
}

function pageSlice(items, pageKey, sizeKey) {
  const size = state[sizeKey] === 'all' ? items.length || 1 : Number(state[sizeKey]) || 10
  const pages = Math.max(1, Math.ceil(items.length / size) || 1)
  if (state[pageKey] > pages) state[pageKey] = pages
  if (state[pageKey] < 1) state[pageKey] = 1
  const start = (state[pageKey] - 1) * size
  return { items: items.slice(start, start + size), pages, page: state[pageKey] }
}

function renderListPager(prefix, pageKey, count, pages) {
  const sizeSelect = document.getElementById(`${prefix}-page-size`)
  const sizeKey = `${prefix}PageSize`
  if (sizeSelect) sizeSelect.value = String(state[sizeKey])
  const label = document.getElementById(`${prefix}-page-label`)
  if (label) label.textContent = count ? `Page ${state[pageKey]} of ${pages}` : 'Page 1 of 1'
  const prev = document.getElementById(`${prefix}-prev`)
  const next = document.getElementById(`${prefix}-next`)
  if (prev) prev.disabled = state[pageKey] <= 1
  if (next) next.disabled = state[pageKey] >= pages
}

function syncClientBulkBar() {
  const bar = document.getElementById('client-bulk-actions')
  const countEl = document.getElementById('client-bulk-count')
  const n = state.checkedClientIds.length
  bar?.classList.toggle('hidden', n === 0)
  if (countEl) countEl.textContent = String(n)
}

function toggleClientChecked(id, checked) {
  const key = Number(id)
  if (!Number.isFinite(key)) return
  const set = new Set(state.checkedClientIds.map(Number))
  if (checked) set.add(key)
  else set.delete(key)
  state.checkedClientIds = [...set]
  syncClientBulkBar()
}

function renderClients() {
  const body = document.getElementById('clients-body')
  if (!body) return
  const query = state.clientQuery.trim().toLowerCase()
  const clients = query
    ? state.clients.filter((client) =>
        [client.name, client.company, client.email].some((value) => String(value || '').toLowerCase().includes(query))
      )
    : state.clients
  const paged = pageSlice(clients, 'clientPage', 'clientPageSize')
  renderListPager('client', 'clientPage', clients.length, paged.pages)
  const checked = new Set(state.checkedClientIds.map(Number))
  const pageIds = paged.items.map((client) => Number(client.id))
  const selectAll = document.getElementById('client-select-all')
  if (selectAll) {
    selectAll.checked = pageIds.length > 0 && pageIds.every((id) => checked.has(id))
    selectAll.indeterminate = pageIds.some((id) => checked.has(id)) && !selectAll.checked
  }
  body.innerHTML = paged.items.length
    ? paged.items
        .map((client) => {
          const pending = clientPendingTotal(client.id)
          const isChecked = checked.has(Number(client.id))
          return `
          <tr data-client-id="${client.id}" class="${state.selectedClientId === client.id ? 'is-selected' : ''}">
            <td class="client-select-col" data-label="Select">
              <input type="checkbox" class="client-row-check" data-client-check="${client.id}" ${isChecked ? 'checked' : ''} aria-label="Select ${escapeHtml(client.name)}">
            </td>
            <td data-label="Name">${escapeHtml(client.name)}</td>
            <td data-label="Company">${escapeHtml(client.company || '—')}</td>
            <td data-label="Email">${escapeHtml(client.email)}</td>
            <td data-label="Active">${client.active_project_count || 0}</td>
            <td data-label="Pending">${pending > 0.001 ? escapeHtml(formatMoney(pending)) : '—'}</td>
          </tr>`
        })
        .join('')
    : `<tr><td colspan="6" class="muted">${state.clients.length ? 'No clients match this search.' : 'No clients yet.'}</td></tr>`
  syncClientBulkBar()
}

function visibleProjects() {
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  let projects = state.projects.slice()
  const query = state.projectQuery.trim().toLowerCase()
  if (query) {
    projects = projects.filter((project) =>
      [project.title, project.client_name].some((value) => String(value || '').toLowerCase().includes(query))
    )
  }
  if (state.projectStatus) {
    projects = projects.filter((project) => project.status === state.projectStatus)
  }
  if (state.projectDate === 'upcoming') {
    projects = projects.filter((project) => dateKey(project.due_date) && dateKey(project.due_date) >= todayKey)
  } else if (state.projectDate === 'overdue') {
    projects = projects.filter((project) => dateKey(project.due_date) && dateKey(project.due_date) < todayKey)
  } else if (state.projectDate === 'none') {
    projects = projects.filter((project) => !dateKey(project.due_date))
  }
  projects.sort((a, b) => {
    const left = dateKey(a.due_date)
    const right = dateKey(b.due_date)
    if (!left && !right) return 0
    if (!left) return 1
    if (!right) return -1
    return state.projectSort === 'latest' ? right.localeCompare(left) : left.localeCompare(right)
  })
  return projects
}

function renderProjects() {
  const body = document.getElementById('projects-body')
  const projects = visibleProjects()
  syncFilterButtons()
  body.innerHTML = projects.length
    ? projects
        .map(
          (project) => `
          <tr data-project-id="${project.id}" class="${state.selectedProjectId === project.id ? 'is-selected' : ''}">
            <td data-label="Project">${escapeHtml(project.title)}</td>
            <td data-label="Client">${escapeHtml(project.client_name || '')}</td>
            <td data-label="Status"><span class="badge badge--${escapeHtml(project.status)}">${escapeHtml(formatStatus(project.status))}</span></td>
            <td data-label="Due">${escapeHtml(formatDate(project.due_date))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="muted">${state.projects.length ? 'No projects match these filters.' : 'No projects yet.'}</td></tr>`
}

function taskDateValue(task) {
  return dateKey(task.due_date) || String(task.created_at || '').slice(0, 10)
}

function visibleTasks() {
  let tasks = state.tasks.slice()
  if (state.taskProject) {
    tasks = tasks.filter((task) => String(task.project_id) === String(state.taskProject))
  }
  if (state.hideCompleted) {
    tasks = tasks.filter((task) => task.status !== 'done')
  }
  tasks.sort((a, b) => {
    const left = taskDateValue(a)
    const right = taskDateValue(b)
    if (!left && !right) return 0
    if (!left) return 1
    if (!right) return -1
    return state.taskSort === 'latest' ? right.localeCompare(left) : left.localeCompare(right)
  })
  return tasks
}

function renderTasks() {
  const list = document.getElementById('tasks-list')
  const tasks = visibleTasks()
  syncFilterButtons()
  list.innerHTML = tasks.length
    ? tasks
        .map(
          (task) => `
          <li>
            <label>
              <input type="checkbox" data-task-toggle="${task.id}" ${task.status === 'done' ? 'checked' : ''}>
              <span class="${task.status === 'done' ? 'task-done' : ''}">${escapeHtml(task.title)}</span>
            </label>
            <span class="task-meta"><span>${escapeHtml(task.project_title || 'No project')}</span><span>${escapeHtml(formatDate(task.due_date))}</span></span>
            <button type="button" class="app-btn" data-task-delete="${task.id}">Delete</button>
          </li>`
        )
        .join('')
    : '<li class="empty">No tasks match these filters.</li>'
}

function rememberDocOpen() {
  document.querySelectorAll('#files-list details[data-doc-key]').forEach((el) => {
    openDocGroups.set(el.dataset.docKey, el.open)
  })
}

function docOpenAttr(key) {
  if (!openDocGroups.has(key)) return ' open'
  return openDocGroups.get(key) ? ' open' : ''
}

function documentFileRow(doc) {
  return `
    <li class="has-check">
      <input type="checkbox" class="file-check" data-file-check="${doc.id}" ${selectedFileIds.has(doc.id) ? 'checked' : ''} aria-label="Select ${escapeHtml(doc.filename)}">
      <div>
        <strong>${escapeHtml(doc.filename)}</strong>
        <div class="muted">${escapeHtml(doc.uploaded_by)} · ${formatSize(doc.byte_size)} · ${escapeHtml(formatDate(doc.created_at))}</div>
      </div>
      <div class="file-actions">
        <a href="/api/documents/${doc.id}/download">Download</a>
        <button type="button" class="app-btn" data-file-delete="${doc.id}">Remove</button>
      </div>
    </li>`
}

function syncDocumentFilterBtn() {
  syncFilterButtons()
}

function syncFilterButtons() {
  const projectBtn = document.getElementById('project-filter-btn')
  const taskBtn = document.getElementById('task-filter-btn')
  const documentBtn = document.getElementById('document-filter-btn')
  const enquiryBtn = document.getElementById('enquiry-filter-btn')
  const invoiceBtn = document.getElementById('invoice-filter-btn')
  if (projectBtn) {
    projectBtn.classList.toggle(
      'is-active',
      Boolean(state.projectStatus || state.projectDate !== 'all' || state.projectSort !== 'earliest')
    )
  }
  if (taskBtn) {
    taskBtn.classList.toggle('is-active', Boolean(state.taskProject || state.taskSort !== 'earliest' || !state.hideCompleted))
  }
  if (documentBtn) documentBtn.classList.toggle('is-active', Boolean(state.documentProject || state.documentType))
  if (enquiryBtn) enquiryBtn.classList.toggle('is-active', Boolean(state.enquiryStatus))
  if (invoiceBtn) invoiceBtn.classList.toggle('is-active', Boolean(state.invoiceStatus || state.invoiceClient))
  const paymentBtn = document.getElementById('payment-filter-btn')
  if (paymentBtn) paymentBtn.classList.toggle('is-active', Boolean(state.paymentClient || state.paymentMethod || state.paymentDate))
  const expenseBtn = document.getElementById('expense-filter-btn')
  if (expenseBtn) expenseBtn.classList.toggle('is-active', Boolean(state.expenseCategory || state.expenseProject || state.expenseDate))
  const chartBtn = document.getElementById('chart-filter-btn')
  if (chartBtn) chartBtn.classList.toggle('is-active', !state.chartShowEarned || !state.chartShowSpent || !state.chartShowInvoices)
  const proposalBtn = document.getElementById('proposal-filter-btn')
  if (proposalBtn) {
    proposalBtn.classList.toggle('is-active', Boolean(state.proposalKind || state.proposalStatus || state.proposalClient))
  }
}

function syncFilterControls() {
  const projectStatus = document.getElementById('project-filter-status')
  const projectDate = document.getElementById('project-filter-date')
  const projectSort = document.getElementById('project-filter-sort')
  const taskProject = document.getElementById('task-filter-project')
  const taskSort = document.getElementById('task-filter-sort')
  const hideDone = document.getElementById('task-filter-hide-done')
  const documentProject = document.getElementById('document-filter-project')
  const documentType = document.getElementById('document-filter-type')
  const enquiryStatus = document.getElementById('enquiry-filter-status')
  const invoiceStatus = document.getElementById('invoice-filter-status')
  const invoiceClient = document.getElementById('invoice-filter-client')
  const paymentClient = document.getElementById('payment-filter-client')
  const paymentMethod = document.getElementById('payment-filter-method')
  const paymentDate = document.getElementById('payment-filter-date')
  const expenseCategory = document.getElementById('expense-filter-category')
  const expenseProject = document.getElementById('expense-filter-project')
  const expenseDate = document.getElementById('expense-filter-date')
  const chartEarned = document.getElementById('chart-filter-earned')
  const chartSpent = document.getElementById('chart-filter-spent')
  const chartInvoices = document.getElementById('chart-filter-invoices')
  const proposalKind = document.getElementById('proposal-filter-kind')
  const proposalStatus = document.getElementById('proposal-filter-status')
  const proposalClient = document.getElementById('proposal-filter-client')
  if (projectStatus) projectStatus.value = state.projectStatus
  if (projectDate) projectDate.value = state.projectDate
  if (projectSort) projectSort.value = state.projectSort
  if (taskProject) taskProject.value = state.taskProject
  if (taskSort) taskSort.value = state.taskSort
  if (hideDone) hideDone.checked = state.hideCompleted
  if (documentProject) documentProject.value = state.documentProject
  if (documentType) documentType.value = state.documentType
  if (enquiryStatus) enquiryStatus.value = state.enquiryStatus
  if (invoiceStatus) invoiceStatus.value = state.invoiceStatus
  if (invoiceClient) invoiceClient.value = state.invoiceClient
  if (paymentClient) paymentClient.value = state.paymentClient
  if (paymentMethod) paymentMethod.value = state.paymentMethod
  if (paymentDate) paymentDate.value = state.paymentDate
  if (expenseCategory) expenseCategory.value = state.expenseCategory
  if (expenseProject) expenseProject.value = state.expenseProject
  if (expenseDate) expenseDate.value = state.expenseDate
  if (chartEarned) chartEarned.checked = state.chartShowEarned
  if (chartSpent) chartSpent.checked = state.chartShowSpent
  if (chartInvoices) chartInvoices.checked = state.chartShowInvoices
  if (proposalKind) proposalKind.value = state.proposalKind
  if (proposalStatus) proposalStatus.value = state.proposalStatus
  if (proposalClient) proposalClient.value = state.proposalClient
}

function closeAllFilters() {
  document.querySelectorAll('.filter-pop').forEach((panel) => {
    panel.classList.add('hidden')
    panel.closest('.filter-wrap')?.querySelector('.filter-btn')?.setAttribute('aria-expanded', 'false')
  })
  syncFilterControls()
}

function setDocumentFiltersOpen(open) {
  if (!open) {
    closeAllFilters()
    return
  }
  const panel = document.getElementById('document-filters')
  const btn = document.getElementById('document-filter-btn')
  if (!panel || !btn) return
  panel.classList.remove('hidden')
  btn.setAttribute('aria-expanded', 'true')
}

function applyFilters(kind) {
  if (kind === 'projects') {
    state.projectStatus = document.getElementById('project-filter-status').value
    state.projectDate = document.getElementById('project-filter-date').value
    state.projectSort = document.getElementById('project-filter-sort').value
    renderProjects()
  }
  if (kind === 'tasks') {
    state.taskProject = document.getElementById('task-filter-project').value
    state.taskSort = document.getElementById('task-filter-sort').value
    state.hideCompleted = document.getElementById('task-filter-hide-done').checked
    renderTasks()
  }
  if (kind === 'documents') {
    state.documentProject = document.getElementById('document-filter-project').value
    state.documentType = document.getElementById('document-filter-type').value
    renderDocuments()
  }
  if (kind === 'enquiries') {
    state.enquiryStatus = document.getElementById('enquiry-filter-status').value
    renderEnquiries()
  }
  if (kind === 'proposals') {
    state.proposalKind = document.getElementById('proposal-filter-kind').value
    state.proposalStatus = document.getElementById('proposal-filter-status').value
    state.proposalClient = document.getElementById('proposal-filter-client').value
    state.proposalPage = 1
    renderProposals()
  }
  if (kind === 'invoices') {
    state.invoiceStatus = document.getElementById('invoice-filter-status').value
    state.invoiceClient = document.getElementById('invoice-filter-client').value
    state.invoicePage = 1
    renderInvoices()
  }
  if (kind === 'payments') {
    state.paymentClient = document.getElementById('payment-filter-client').value
    state.paymentMethod = document.getElementById('payment-filter-method').value
    state.paymentDate = document.getElementById('payment-filter-date').value
    state.paymentPage = 1
    renderPayments()
  }
  if (kind === 'expenses') {
    state.expenseCategory = document.getElementById('expense-filter-category').value
    state.expenseProject = document.getElementById('expense-filter-project').value
    state.expenseDate = document.getElementById('expense-filter-date').value
    state.expensePage = 1
    renderRevenue()
  }
  if (kind === 'chart') {
    state.chartShowEarned = document.getElementById('chart-filter-earned').checked
    state.chartShowSpent = document.getElementById('chart-filter-spent').checked
    state.chartShowInvoices = document.getElementById('chart-filter-invoices').checked
    renderRevenueChart()
  }
  syncFilterButtons()
}

function renderDocuments() {
  const list = document.getElementById('files-list')
  if (!list) return
  rememberDocOpen()
  syncDocumentFilterBtn()
  const docs = visibleDocuments()
  const groups = new Map()
  docs.forEach((doc) => {
    const key = String(doc.project_id || 'none')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(doc)
  })

  const known = new Set(state.documentTypes.map((type) => type.slug))
  list.innerHTML = [...groups.entries()]
    .map(([projectId, items]) => {
      const sample = items[0]
      const groupKey = `project-${projectId}`
      const sections = state.documentTypes
        .map((type) => ({ slug: type.slug, label: type.label, rows: items.filter((doc) => (doc.category || 'project') === type.slug) }))
        .filter((section) => section.rows.length)
      const other = items.filter((doc) => !known.has(doc.category || 'project'))
      if (other.length) sections.push({ slug: 'other', label: 'Other files', rows: other })
      const body = sections
        .map((section) => {
          const sectionKey = `${groupKey}-${section.slug}`
          return `
            <details class="doc-section" data-doc-key="${escapeHtml(sectionKey)}"${docOpenAttr(sectionKey)}>
              <summary>${escapeHtml(section.label)} · ${section.rows.length}</summary>
              <ul class="file-list">${section.rows.map(documentFileRow).join('')}</ul>
            </details>`
        })
        .join('')
      return `
        <details class="doc-group" data-doc-key="${escapeHtml(groupKey)}"${docOpenAttr(groupKey)}>
          <summary>${escapeHtml(sample.project_title || 'Untitled project')} · ${escapeHtml(sample.client_name || '')} · ${items.length} file${items.length === 1 ? '' : 's'}</summary>
          <div class="doc-group__bar">
            <button type="button" class="app-btn" data-download-all="${escapeHtml(projectId)}">Download all</button>
            <button type="button" class="app-btn" data-download-selected="${escapeHtml(projectId)}">Download selected</button>
          </div>
          ${body}
        </details>`
    })
    .join('')
}

function renderEnquiries() {
  syncFilterButtons()
  const body = document.getElementById('enquiries-body')
  const items = state.enquiryStatus
    ? state.enquiries.filter((item) => item.status === state.enquiryStatus)
    : state.enquiries
  body.innerHTML = items.length
    ? items
        .map(
          (item) => `
          <tr data-enquiry-id="${item.id}" class="${state.selectedEnquiryId === item.id ? 'is-selected' : ''}">
            <td data-label="Name">${escapeHtml(item.name)}</td>
            <td data-label="Email">${escapeHtml(item.email)}</td>
            <td data-label="Status"><span class="badge badge--enquiry-${escapeHtml(item.status)}">${escapeHtml(ENQUIRY_LABELS[item.status] || item.status)}</span></td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="3" class="muted">No enquiries match this filter.</td></tr>'
}

function agreementStatusLabel(agreement) {
  if (agreement.kind === 'contract') return CONTRACT_STATUS_LABELS[agreement.status] || agreement.status
  return PROPOSAL_STATUS_LABELS[agreement.status] || agreement.status
}

function agreementStatusOptions(kind) {
  const labels = kind === 'contract' ? CONTRACT_STATUS_LABELS : PROPOSAL_STATUS_LABELS
  return Object.entries(labels)
    .map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`)
    .join('')
}

function syncProposalStatusSelect(form) {
  const kindSelect = form.elements.kind
  const statusSelect = form.elements.status
  if (!kindSelect || !statusSelect) return
  const current = statusSelect.value
  statusSelect.innerHTML = agreementStatusOptions(kindSelect.value)
  if ([...statusSelect.options].some((option) => option.value === current)) statusSelect.value = current
}

function visibleProposals() {
  const query = state.proposalQuery.trim().toLowerCase()
  return state.proposals.filter((item) => {
    if (state.proposalKind && item.kind !== state.proposalKind) return false
    if (state.proposalStatus && item.status !== state.proposalStatus) return false
    if (state.proposalClient && String(item.client_id) !== String(state.proposalClient)) return false
    if (!query) return true
    return [item.title, item.scope, item.client_name, item.client_company, item.project_title, AGREEMENT_KIND_LABELS[item.kind]]
      .some((value) => String(value || '').toLowerCase().includes(query))
  })
}

function renderProposals() {
  syncFilterButtons()
  const body = document.getElementById('proposals-body')
  if (!body) return
  const items = visibleProposals()
  const paged = pageSlice(items, 'proposalPage', 'proposalPageSize')
  renderListPager('proposal', 'proposalPage', items.length, paged.pages)
  body.innerHTML = paged.items.length
    ? paged.items
        .map((item) => {
          const badgeKind = item.kind === 'contract' ? 'contract' : 'proposal'
          const attention = item.kind === 'proposal' && item.status === 'revision_requested'
          return `
          <tr data-proposal-id="${item.id}" class="${state.selectedProposalId === item.id ? 'is-selected' : ''}${attention ? ' is-attention' : ''}">
            <td data-label="Title">${escapeHtml(item.title)}${attention ? ' <span class="muted">· client feedback</span>' : ''}</td>
            <td data-label="Client">${escapeHtml(item.client_company || item.client_name || '')}<div class="muted">${escapeHtml(item.project_title || 'No project')}</div></td>
            <td data-label="Type">${escapeHtml(AGREEMENT_KIND_LABELS[item.kind] || item.kind)}</td>
            <td data-label="Amount">${item.amount != null ? escapeHtml(formatMoney(item.amount)) : '—'}</td>
            <td data-label="Status"><span class="badge badge--agreement-${escapeHtml(badgeKind)}-${escapeHtml(item.status)}">${escapeHtml(agreementStatusLabel(item))}</span></td>
          </tr>`
        })
        .join('')
    : `<tr><td colspan="5" class="muted">${state.proposals.length ? 'No proposals match these filters.' : 'No proposals or contracts yet.'}</td></tr>`
}

function openProposal(id) {
  const item = state.proposals.find((row) => Number(row.id) === Number(id))
  if (!item) return
  state.selectedProposalId = item.id
  const panel = document.getElementById('proposal-detail')
  const form = document.getElementById('proposal-edit-form')
  const listWrap = document.getElementById('proposals-list-wrap')
  panel.classList.remove('hidden')
  if (listWrap) listWrap.classList.add('hidden')
  document.getElementById('proposal-detail-title').textContent =
    item.kind === 'contract' ? 'Contract' : 'Proposal'
  form.dataset.proposalId = String(item.id)
  form.elements.kind.value = item.kind || 'proposal'
  syncProposalStatusSelect(form)
  form.elements.client_id.value = String(item.client_id)
  fillInvoiceProjects('proposal-edit-project-id', item.client_id, item.project_id || '')
  form.elements.title.value = item.title || ''
  form.elements.amount.value = item.amount != null ? String(item.amount) : ''
  form.elements.scope.value = item.scope || ''
  form.elements.status.value = item.status || 'draft'
  form.elements.sent_on.value = dateKey(item.sent_on)
  form.elements.completed_on.value = dateKey(item.completed_on)
  form.elements.notes.value = item.notes || ''

  const links = document.getElementById('proposal-links')
  const toContract = document.getElementById('proposal-to-contract')
  const toInvoice = document.getElementById('proposal-to-invoice')
  const openContract = document.getElementById('proposal-open-contract')
  const openParent = document.getElementById('proposal-open-parent')
  const canContract = item.kind === 'proposal' && item.status === 'accepted' && !item.contract_id
  const canInvoice =
    item.amount != null &&
    ((item.kind === 'proposal' && item.status === 'accepted') ||
      (item.kind === 'contract' && item.status === 'signed'))
  if (toContract) toContract.hidden = !canContract
  if (toInvoice) {
    toInvoice.hidden = !canInvoice
    toInvoice.textContent = item.kind === 'contract' ? 'Create deposit invoice' : 'Create deposit invoice'
  }
  if (openContract) openContract.hidden = !item.contract_id
  if (openParent) openParent.hidden = !item.parent_id
  if (links) {
    const bits = []
    if (item.contract_id) bits.push(`Linked contract #${item.contract_id}`)
    if (item.parent_id) bits.push(`From proposal #${item.parent_id}`)
    links.textContent = bits.join(' · ')
  }
  const responsePanel = document.getElementById('proposal-client-response')
  const declineEl = document.getElementById('proposal-decline-reason')
  const messageEl = document.getElementById('proposal-client-message')
  const respondedEl = document.getElementById('proposal-responded-at')
  const hasResponse = Boolean(item.decline_reason || item.client_message || item.responded_at)
  if (responsePanel) {
    responsePanel.classList.toggle('hidden', !hasResponse)
    responsePanel.classList.toggle(
      'proposal-client-response-highlight',
      item.status === 'revision_requested' && Boolean(item.client_message)
    )
    if (respondedEl) {
      const statusNote =
        item.status === 'revision_requested'
          ? 'Changes requested by client'
          : item.status === 'declined'
            ? 'Declined by client'
            : item.status === 'accepted'
              ? 'Accepted by client'
              : 'Client responded'
      respondedEl.textContent = item.responded_at
        ? `${statusNote} · ${dateKey(item.responded_at)}`
        : hasResponse
          ? statusNote
          : ''
    }
    if (declineEl) {
      declineEl.classList.toggle('hidden', !item.decline_reason)
      declineEl.textContent = item.decline_reason ? `Decline reason: ${item.decline_reason}` : ''
    }
    if (messageEl) {
      messageEl.classList.toggle('hidden', !item.client_message)
      messageEl.textContent = item.client_message
        ? item.status === 'revision_requested'
          ? `Requested changes: ${item.client_message}`
          : `Client message: ${item.client_message}`
        : ''
    }
  }
  renderProposals()
}

function applyInvoicePrefill() {
  const prefill = state.invoicePrefill
  if (!prefill) return
  state.invoicePrefill = null
  const form = document.getElementById('invoice-form')
  if (!form) return
  form.elements.client_id.value = String(prefill.client_id)
  fillInvoiceProjects('invoice-project-id', prefill.client_id, prefill.project_id || '')
  if (prefill.project_id) form.elements.project_id.value = String(prefill.project_id)
  if (prefill.full_price != null) {
    form.elements.full_price.value = Number(prefill.full_price).toFixed(2)
    if (prefill.deposit_amount != null) {
      form.elements.deposit_amount.value = Number(prefill.deposit_amount).toFixed(2)
    }
  } else {
    fillInvoicePriceFields(form)
  }
  if (prefill.kind) form.elements.kind.value = prefill.kind
  applySuggestedInvoiceAmount(form)
  if (prefill.notes) form.elements.notes.value = prefill.notes
  form.elements.status.value = prefill.status || 'draft'
  if (prefill.issued_on) form.elements.issued_on.value = prefill.issued_on
  else {
    const issued = form.elements.issued_on
    if (issued && !issued.value) issued.value = todayKey()
  }
}

function startDepositInvoiceFromAgreement(item) {
  const full = Number(item.amount)
  if (!Number.isFinite(full) || full <= 0) {
    showMessage('Add an amount on this record first', true)
    return
  }
  const deposit = roundMoney(full / 2)
  state.invoicePrefill = {
    client_id: item.client_id,
    project_id: item.project_id,
    kind: 'deposit',
    full_price: full,
    deposit_amount: deposit,
    notes: `From ${item.kind} “${item.title}” (#${item.id})`,
    status: 'draft',
    issued_on: todayKey(),
  }
  go('#invoices')
}

function visibleInvoices() {
  const query = state.invoiceQuery.trim().toLowerCase()
  return state.invoices.filter((invoice) => {
    if (state.invoiceClient && String(invoice.client_id) !== String(state.invoiceClient)) return false
    if (state.invoiceStatus && invoiceDisplayStatus(invoice) !== state.invoiceStatus) return false
    if (!query) return true
    return [invoice.number, invoice.client_name, invoice.client_company, invoice.project_title, INVOICE_KIND_LABELS[invoice.kind]]
      .some((value) => String(value || '').toLowerCase().includes(query))
  })
}

function syncInvoiceSelection(items) {
  const existing = new Set(state.invoices.map((invoice) => invoice.id))
  ;[...selectedInvoiceIds].forEach((id) => {
    if (!existing.has(id)) selectedInvoiceIds.delete(id)
  })
  const selectAll = document.getElementById('invoice-select-all')
  if (!selectAll) return
  const visibleIds = items.map((invoice) => invoice.id)
  const selectedVisible = visibleIds.filter((id) => selectedInvoiceIds.has(id)).length
  selectAll.checked = visibleIds.length > 0 && selectedVisible === visibleIds.length
  selectAll.indeterminate = selectedVisible > 0 && selectedVisible < visibleIds.length
  selectAll.disabled = visibleIds.length === 0
  const deleteSelected = document.getElementById('invoice-delete-selected')
  const deleteAll = document.getElementById('invoice-delete-all')
  if (deleteSelected) deleteSelected.disabled = selectedInvoiceIds.size === 0
  if (deleteAll) deleteAll.disabled = state.invoices.length === 0
}

function renderInvoices() {
  syncFilterButtons()
  const body = document.getElementById('invoices-body')
  if (!body) return
  const items = visibleInvoices()
  const paged = pageSlice(items, 'invoicePage', 'invoicePageSize')
  renderListPager('invoice', 'invoicePage', items.length, paged.pages)
  syncInvoiceSelection(paged.items)
  body.innerHTML = paged.items.length
    ? paged.items
        .map((invoice) => {
          const status = invoiceDisplayStatus(invoice)
          return `
          <tr data-invoice-id="${invoice.id}" class="${state.selectedInvoiceId === invoice.id ? 'is-selected' : ''}">
            <td class="invoice-check" data-label="Select">
              <input type="checkbox" data-invoice-check="${invoice.id}" ${selectedInvoiceIds.has(invoice.id) ? 'checked' : ''} aria-label="Select ${escapeHtml(invoice.number)}">
            </td>
            <td data-label="Invoice">${escapeHtml(invoice.number)}<div class="muted">${escapeHtml(invoiceKindLabel(invoice))}</div></td>
            <td data-label="Client">${escapeHtml(invoice.client_company || invoice.client_name || '')}<div class="muted">${escapeHtml(invoice.project_title || 'No project')}</div></td>
            <td data-label="Full price">${escapeHtml(formatMoney(invoiceFullPrice(invoice)))}</td>
            <td data-label="Amount">${escapeHtml(formatMoney(invoice.amount))}</td>
            <td data-label="Status"><span class="badge badge--invoice-${escapeHtml(status)}">${escapeHtml(INVOICE_STATUS_LABELS[status] || status)}</span></td>
            <td data-label="Due">${escapeHtml(formatDate(invoice.due_date))}</td>
          </tr>`
        })
        .join('')
    : `<tr><td colspan="7" class="muted">${state.invoices.length ? 'No invoices match these filters.' : 'No invoices yet.'}</td></tr>`
}

async function deleteInvoices(ids, message) {
  if (!ids.length) return
  if (!window.confirm(message)) return
  try {
    for (const id of ids) {
      await api(`/api/invoices/${id}`, { method: 'DELETE' })
      selectedInvoiceIds.delete(id)
    }
    if (ids.includes(state.selectedInvoiceId)) {
      document.getElementById('invoice-detail').classList.add('hidden')
      state.selectedInvoiceId = null
    }
    await refreshAll()
    go('#invoices')
    showMessage(message.includes('Delete') ? 'Invoice deleted' : 'Invoices deleted')
  } catch (err) {
    showMessage(err.message, true)
  }
}

function formatActivityTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function activitySummary(entry) {
  const summary = String(entry.summary || '')
  if (entry.entity !== 'invoice' || !entry.invoice_client) return summary
  if (summary.includes(` for ${entry.invoice_client}`)) return summary
  const project = entry.invoice_project ? `, ${entry.invoice_project}` : ''
  return `${summary} for ${entry.invoice_client}${project}`
}

function activityDateKey(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function filteredActivity() {
  return state.activity.filter((entry) => {
    if (state.activityDate && activityDateKey(entry.created_at) !== state.activityDate) return false
    if (state.activityUser && String(entry.actor_name || 'Admin') !== state.activityUser) return false
    if (state.activityAction && entry.action !== state.activityAction) return false
    return true
  })
}

function syncActivityFilters() {
  const date = document.getElementById('activity-filter-date')
  const user = document.getElementById('activity-filter-user')
  const action = document.getElementById('activity-filter-action')
  if (date) date.value = state.activityDate
  if (action) action.value = state.activityAction
  if (!user) return
  const users = [...new Set(state.activity.map((entry) => String(entry.actor_name || 'Admin')))].sort()
  user.innerHTML =
    '<option value="">All users</option>' +
    users.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')
  user.value = users.includes(state.activityUser) ? state.activityUser : ''
  if (user.value !== state.activityUser) state.activityUser = user.value
}

function activityPageCount(entries = filteredActivity()) {
  const size = state.activityPageSize === 'all' ? entries.length || 1 : Number(state.activityPageSize) || 10
  return Math.max(1, Math.ceil(entries.length / size))
}

function renderActivity() {
  const list = document.getElementById('activity-list')
  if (!list) return
  const sizeSelect = document.getElementById('activity-page-size')
  if (sizeSelect) sizeSelect.value = String(state.activityPageSize)
  syncActivityFilters()
  const entries = filteredActivity()
  const pages = activityPageCount(entries)
  if (state.activityPage > pages) state.activityPage = pages
  if (state.activityPage < 1) state.activityPage = 1
  const size = state.activityPageSize === 'all' ? entries.length || 1 : Number(state.activityPageSize) || 10
  const start = (state.activityPage - 1) * size
  const page = entries.slice(start, start + size)
  const filtersOn = Boolean(state.activityDate || state.activityUser || state.activityAction)
  list.innerHTML = page.length
    ? page
        .map(
          (entry) => `
          <li>
            <span class="activity-label">Time</span>
            <time datetime="${escapeHtml(entry.created_at)}">${escapeHtml(formatActivityTime(entry.created_at))}</time>
            <span class="activity-label">User</span>
            <span class="activity-user">${escapeHtml(entry.actor_name || 'Admin')}</span>
            <span class="activity-label">Action</span>
            <span class="activity-action activity-action--${escapeHtml(entry.action)}">${escapeHtml(entry.action)}</span>
            <span class="activity-label">Description</span>
            <strong>${escapeHtml(activitySummary(entry))}</strong>
          </li>`
        )
        .join('')
    : `<li class="empty">${filtersOn ? 'No activity matches these filters.' : 'No activity yet.'}</li>`
  const label = document.getElementById('activity-page-label')
  if (label) {
    label.textContent = entries.length
      ? `Page ${state.activityPage} of ${pages}`
      : 'Page 1 of 1'
  }
  const prev = document.getElementById('activity-prev')
  const next = document.getElementById('activity-next')
  if (prev) prev.disabled = state.activityPage <= 1
  if (next) next.disabled = state.activityPage >= pages
}

function refreshTaskViews() {
  renderDashboard()
  renderTasks()
  renderCalendar()
  if (state.projectDetail) renderProjectTasks(state.projectDetail.tasks || [])
}

function renderProjectTasks(tasks) {
  document.getElementById('project-tasks').innerHTML = tasks.length
    ? tasks
        .map(
          (task) => `
          <li>
            <label>
              <input type="checkbox" data-task-toggle="${task.id}" ${task.status === 'done' ? 'checked' : ''}>
              <span class="${task.status === 'done' ? 'task-done' : ''}">${escapeHtml(task.title)}</span>
            </label>
            <span class="task-meta">${escapeHtml(formatDate(task.due_date))}</span>
            <button type="button" class="app-btn" data-task-delete="${task.id}">Delete</button>
          </li>`
        )
        .join('')
    : '<li class="empty">No tasks on this project.</li>'
}

function fileRow(doc) {
  return `
    <li>
      <div>
        <strong>${escapeHtml(doc.filename)}</strong>
        <div class="muted">${escapeHtml(doc.uploaded_by)} · ${formatSize(doc.byte_size)}</div>
      </div>
      <a href="/api/documents/${doc.id}/download">Download</a>
    </li>`
}

function renderCalPop() {
  const pop = document.getElementById('cal-pop')
  const openBtn = document.getElementById('cal-open')
  if (!pop) return
  pop.classList.toggle('hidden', !state.calPopOpen)
  if (openBtn) openBtn.setAttribute('aria-expanded', state.calPopOpen ? 'true' : 'false')
  if (!state.calPopOpen) {
    pop.innerHTML = ''
    return
  }

  const year = state.calYear
  const month = state.calMonth
  if (state.calView === 'years') {
    const start = state.calYearStart
    pop.innerHTML = `
      <div class="cal-years-bar">
        <button type="button" data-year-shift="-12">Earlier</button>
        <button type="button" class="cal-pick" data-cal-months>${start} – ${start + 11}</button>
        <button type="button" data-year-shift="12">Later</button>
      </div>
      <div class="calendar calendar--pick">
        ${Array.from({ length: 12 }, (_, index) => {
          const value = start + index
          const current = value === year ? ' is-current' : ''
          return `<button type="button" class="${current.trim()}" data-cal-year="${value}">${value}</button>`
        }).join('')}
      </div>`
    return
  }

  pop.innerHTML = `
    <button type="button" class="cal-pick cal-pop__year" data-cal-years>${year}</button>
    <div class="calendar calendar--pick">
      ${Array.from({ length: 12 }, (_, index) => {
        const label = new Date(year, index, 1).toLocaleDateString('en-GB', { month: 'short' })
        const current = index === month ? ' is-current' : ''
        return `<button type="button" class="${current.trim()}" data-cal-month="${index}">${label}</button>`
      }).join('')}
    </div>`
}

function renderCalendar() {
  const year = state.calYear
  const month = state.calMonth
  const monthName = new Date(year, month, 1).toLocaleDateString('en-GB', { month: 'long' })
  const title = document.getElementById('cal-title')
  const grid = document.getElementById('calendar-grid')
  if (!title || !grid) return
  grid.classList.remove('calendar--pick')
  title.innerHTML = `<button type="button" class="cal-pick" id="cal-open" data-cal-open aria-expanded="${state.calPopOpen ? 'true' : 'false'}" aria-controls="cal-pop">${monthName} ${year}</button>`
  renderCalPop()

  const first = new Date(year, month, 1)
  const startPad = (first.getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    .map((day) => `<div class="calendar__dow">${day}</div>`)

  for (let i = 0; i < startPad; i += 1) {
    cells.push('<div class="calendar__day is-empty"></div>')
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const events = []
    state.projects.forEach((project) => {
      if (dateKey(project.due_date) === key) {
        events.push(`<button type="button" class="cal-event cal-event--project" data-open-project="${project.id}">${escapeHtml(project.title)}</button>`)
      }
    })
    state.tasks.forEach((task) => {
      if (task.status !== 'done' && dateKey(task.due_date) === key) {
        events.push(`<button type="button" class="cal-event cal-event--task" data-open-task="${task.id}">${escapeHtml(task.title)}</button>`)
      }
    })
    state.invoices.forEach((invoice) => {
      if (invoice.status === 'cancelled' || dateKey(invoice.due_date) !== key) return
      const status = invoiceDisplayStatus(invoice)
      events.push(
        `<button type="button" class="cal-event cal-event--invoice-${escapeHtml(status)}" data-open-invoice="${invoice.id}">${escapeHtml(invoice.number)}</button>`
      )
    })
    const today = new Date()
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    const todayClass = key === todayKey ? ' is-today' : ''
    cells.push(`<div class="calendar__day${todayClass}"${todayClass ? ' aria-current="date"' : ''}><strong>${day}</strong>${events.join('')}</div>`)
  }

  grid.innerHTML = cells.join('')
}

const PAYMENT_METHOD_LABELS = {
  bank: 'Bank transfer',
  card: 'Card',
  cash: 'Cash',
  other: 'Other',
}

function invoicePaidAmount(invoiceId, excludePaymentId = null) {
  return state.payments
    .filter((payment) => Number(payment.invoice_id) === Number(invoiceId) && Number(payment.id) !== Number(excludePaymentId))
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
}

function fillPaymentProjects(selectId, clientId, selectedId = '') {
  fillInvoiceProjects(selectId, clientId, selectedId)
}

function invoiceJobReceived(invoice, excludePaymentId = null) {
  const relatedIds = new Set(
    relatedInvoices(invoice.client_id, invoice.project_id, invoice.id).map((item) => Number(item.id))
  )
  relatedIds.add(Number(invoice.id))
  return state.payments
    .filter((payment) => relatedIds.has(Number(payment.invoice_id)) && Number(payment.id) !== Number(excludePaymentId))
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
}

function fillPaymentInvoices(selectId, clientId, selectedId = '', excludePaymentId = null) {
  const select = document.getElementById(selectId)
  if (!select) return
  const current = selectedId || select.value
  const invoices = state.invoices.filter((invoice) => {
    if (invoice.status === 'cancelled') return false
    if (clientId && String(invoice.client_id) !== String(clientId)) return false
    const remaining = Number(invoice.amount) - invoicePaidAmount(invoice.id, excludePaymentId)
    return remaining > 0.001 || String(invoice.id) === String(current)
  })
  select.innerHTML =
    '<option value="">No invoice</option>' +
    invoices
      .map((invoice) => {
        const remaining = Math.max(0, Number(invoice.amount) - invoicePaidAmount(invoice.id, excludePaymentId))
        const received = invoicePaidAmount(invoice.id, excludePaymentId)
        const unpaid = excludePaymentId
          ? `${formatMoney(remaining)} can be applied`
          : received > 0.001
            ? `${formatMoney(remaining)} still to pay`
            : `${formatMoney(remaining)} unpaid`
        return `<option value="${invoice.id}">${escapeHtml(invoice.number)} · ${escapeHtml(unpaid)}</option>`
      })
      .join('')
  if ([...select.options].some((option) => option.value === String(current))) select.value = String(current)
  else select.value = ''
}

function paymentRemainingText(invoiceId, excludePaymentId = null) {
  const invoice = state.invoices.find((item) => String(item.id) === String(invoiceId))
  if (!invoice) return ''
  const received = invoicePaidAmount(invoice.id, excludePaymentId)
  const available = Math.max(0, Number(invoice.amount) - received)
  const receivedText =
    received > 0.001
      ? `${formatMoney(received)} already received on ${invoice.number}.`
      : `Nothing received yet on ${invoice.number}.`
  const full = Number(invoice.full_price)
  const jobLeft = Number.isFinite(full) && full > 0 ? Math.max(0, roundMoney(full - invoiceJobReceived(invoice, excludePaymentId ? null : excludePaymentId))) : null
  const jobText =
    jobLeft == null
      ? ''
      : jobLeft <= 0.001
        ? ` The ${formatMoney(full)} full price is paid.`
        : ` ${formatMoney(jobLeft)} of the ${formatMoney(full)} full price is still unpaid.`
  if (excludePaymentId) {
    const recorded = invoicePaidAmount(invoice.id)
    return `${formatMoney(recorded)} is recorded on ${invoice.number}. Up to ${formatMoney(available)} can be applied to this payment.${jobText} A payment that covers the rest marks it paid.`
  }
  return `${receivedText} ${formatMoney(available)} is still to pay on this invoice.${jobText} A payment that covers the rest marks it paid.`
}

function syncPaymentChoice(form, invoiceSelectId, projectSelectId, remainingId, excludePaymentId = null, fillAmount = false) {
  const invoiceId = form.elements.invoice_id.value
  const invoice = state.invoices.find((item) => String(item.id) === String(invoiceId))
  const remaining = document.getElementById(remainingId)
  if (invoice) {
    form.elements.client_id.value = String(invoice.client_id)
    fillPaymentInvoices(invoiceSelectId, invoice.client_id, invoice.id, excludePaymentId)
    fillPaymentProjects(projectSelectId, invoice.client_id, invoice.project_id || '')
    form.elements.project_id.disabled = true
    if (fillAmount) {
      const left = Math.max(0, Number(invoice.amount) - invoicePaidAmount(invoice.id, excludePaymentId))
      form.elements.amount.value = left ? left.toFixed(2) : ''
    }
    if (!form.elements.reference.value) form.elements.reference.value = invoice.number
  } else {
    form.elements.project_id.disabled = false
    fillPaymentProjects(projectSelectId, form.elements.client_id.value, form.elements.project_id.value)
  }
  if (remaining) remaining.textContent = paymentRemainingText(invoiceId, excludePaymentId)
}

function visiblePayments() {
  const query = state.paymentQuery.trim().toLowerCase()
  return state.payments.filter((payment) => {
    if (state.paymentClient && String(payment.client_id) !== String(state.paymentClient)) return false
    if (state.paymentMethod && payment.method !== state.paymentMethod) return false
    if (state.paymentDate && dateKey(payment.paid_on) !== state.paymentDate) return false
    if (!query) return true
    return [
      payment.client_name,
      payment.client_company,
      payment.project_title,
      payment.invoice_number,
      payment.reference,
      PAYMENT_METHOD_LABELS[payment.method],
    ].some((value) => String(value || '').toLowerCase().includes(query))
  })
}

function invoiceReceivedAmount(invoiceId) {
  return state.payments
    .filter((payment) => Number(payment.invoice_id) === Number(invoiceId))
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
}

function invoiceUnpaidAmount(invoice) {
  if (!invoice || invoice.status === 'cancelled') return 0
  return Math.max(0, roundMoney(Number(invoice.amount || 0) - invoiceReceivedAmount(invoice.id)))
}

function pendingPaymentRows() {
  const rows = []
  state.clients.forEach((client) => {
    const invoices = state.invoices.filter(
      (invoice) => Number(invoice.client_id) === Number(client.id) && invoice.status !== 'cancelled'
    )
    const groups = new Map()
    invoices.forEach((invoice) => {
      const key = String(invoice.project_id || '')
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(invoice)
    })
    groups.forEach((group, projectKey) => {
      const project = group.find((invoice) => invoice.project_title)?.project_title || 'No project'
      const job = group.filter((invoice) => !isStandaloneInvoice(invoice))
      const extras = group.filter((invoice) => isStandaloneInvoice(invoice))
      if (job.length) {
        const priced = job.find((invoice) => Number(invoice.full_price) > 0) || job[0]
        const full = invoiceFullPrice(priced)
        const jobIds = new Set(job.map((invoice) => Number(invoice.id)))
        const received = state.payments
          .filter((payment) => {
            if (Number(payment.client_id) !== Number(client.id)) return false
            if (payment.invoice_id && jobIds.has(Number(payment.invoice_id))) return true
            return !payment.invoice_id && String(payment.project_id || '') === projectKey
          })
          .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
        const unpaidInvoices = job.filter((invoice) => invoiceUnpaidAmount(invoice) > 0.001)
        const unpaid = unpaidInvoices.reduce((sum, invoice) => sum + invoiceUnpaidAmount(invoice), 0)
        const remaining = full > 0 ? Math.max(0, roundMoney(full - received)) : unpaid
        const pending = Math.max(remaining, unpaid)
        if (pending > 0.001) {
          const detail = unpaidInvoices.length
            ? `Unpaid ${unpaidInvoices.map((invoice) => invoice.number).join(', ')}`
            : full > 0
              ? `${formatMoney(received)} received of ${formatMoney(full)}`
              : 'Still unpaid'
          rows.push({
            clientId: client.id,
            client: client.company || client.name,
            project,
            pending,
            detail,
          })
        }
      }
      extras.forEach((invoice) => {
        const unpaid = invoiceUnpaidAmount(invoice)
        if (unpaid <= 0.001) return
        rows.push({
          clientId: client.id,
          client: client.company || client.name,
          project,
          pending: unpaid,
          detail: `${invoice.number} · ${invoiceKindLabel(invoice)}`,
        })
      })
    })
  })
  return rows.sort((a, b) => b.pending - a.pending || String(a.client).localeCompare(String(b.client)))
}

function renderPendingPayments() {
  const body = document.getElementById('pending-payments-body')
  const totalEl = document.getElementById('payment-pending')
  const rows = pendingPaymentRows()
  const total = rows.reduce((sum, row) => sum + row.pending, 0)
  if (totalEl) totalEl.textContent = formatMoney(total)
  if (!body) return
  body.innerHTML = rows.length
    ? rows
        .map(
          (row) => `
          <tr data-client-id="${row.clientId}">
            <td data-label="Client">${escapeHtml(row.client)}</td>
            <td data-label="Job">${escapeHtml(row.project)}</td>
            <td data-label="Still to pay">${escapeHtml(formatMoney(row.pending))}</td>
            <td data-label="Details">${escapeHtml(row.detail)}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="4" class="muted">No clients have a pending payment.</td></tr>'
}

function renderPayments() {
  syncFilterButtons()
  renderPendingPayments()
  const body = document.getElementById('payments-body')
  if (!body) return
  const total = state.payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
  const month = todayKey().slice(0, 7)
  const monthTotal = state.payments
    .filter((payment) => dateKey(payment.paid_on).startsWith(month))
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
  const totalEl = document.getElementById('payment-total')
  const monthEl = document.getElementById('payment-month')
  if (totalEl) totalEl.textContent = formatMoney(total)
  if (monthEl) monthEl.textContent = formatMoney(monthTotal)

  const items = visiblePayments()
  const paged = pageSlice(items, 'paymentPage', 'paymentPageSize')
  renderListPager('payment', 'paymentPage', items.length, paged.pages)
  body.innerHTML = paged.items.length
    ? paged.items
        .map(
          (payment) => `
          <tr data-payment-id="${payment.id}" class="${state.selectedPaymentId === payment.id ? 'is-selected' : ''}">
            <td data-label="Date">${escapeHtml(formatDate(payment.paid_on))}</td>
            <td data-label="Client">${escapeHtml(payment.client_company || payment.client_name || '')}<div class="muted">${escapeHtml(payment.project_title || 'No project')}</div></td>
            <td data-label="Invoice">${escapeHtml(payment.invoice_number || '—')}<div class="muted">${escapeHtml(payment.reference || '')}</div></td>
            <td data-label="Amount">${escapeHtml(formatMoney(payment.amount))}</td>
            <td data-label="Method">${escapeHtml(PAYMENT_METHOD_LABELS[payment.method] || payment.method)}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="5" class="muted">${state.payments.length ? 'No payments match these filters.' : 'No payments yet.'}</td></tr>`
}

function openPayment(id) {
  const payment = state.payments.find((item) => item.id === id)
  if (!payment) return
  state.selectedPaymentId = id
  const panel = document.getElementById('payment-detail')
  const form = document.getElementById('payment-edit-form')
  panel.classList.remove('hidden')
  document.getElementById('payments-list-wrap').classList.add('hidden')
  form.dataset.paymentId = String(id)
  form.elements.client_id.value = String(payment.client_id)
  fillPaymentInvoices('payment-edit-invoice-id', payment.client_id, payment.invoice_id || '', payment.id)
  form.elements.invoice_id.value = payment.invoice_id ? String(payment.invoice_id) : ''
  fillPaymentProjects('payment-edit-project-id', payment.client_id, payment.project_id || '')
  form.elements.amount.value = String(payment.amount ?? '')
  const methodSelect = form.elements.method
  const otherOption = methodSelect.querySelector('option[value="other"]')
  if (payment.method === 'other') {
    if (!otherOption) methodSelect.insertAdjacentHTML('beforeend', '<option value="other">Other</option>')
  } else if (otherOption) {
    otherOption.remove()
  }
  methodSelect.value = payment.method || 'bank'
  form.elements.paid_on.value = dateKey(payment.paid_on)
  form.elements.reference.value = payment.reference || ''
  form.elements.notes.value = payment.notes || ''
  form.elements.project_id.disabled = Boolean(payment.invoice_id)
  document.getElementById('payment-edit-remaining').textContent = paymentRemainingText(payment.invoice_id, payment.id)
  renderPayments()
}

function paymentBody(form) {
  return {
    client_id: Number(form.elements.client_id.value),
    project_id: form.elements.project_id.value || null,
    invoice_id: form.elements.invoice_id.value || null,
    amount: form.elements.amount.value,
    method: form.elements.method.value,
    paid_on: form.elements.paid_on.value,
    reference: form.elements.reference.value.trim(),
    notes: form.elements.notes.value.trim(),
  }
}

function monthLabel(key) {
  const date = new Date(`${key}-01T00:00:00`)
  if (Number.isNaN(date.getTime())) return key
  return date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

function visibleExpenses() {
  const query = state.expenseQuery.trim().toLowerCase()
  return state.expenses.filter((expense) => {
    if (state.expenseCategory && expense.category !== state.expenseCategory) return false
    if (state.expenseProject === 'none' && expense.project_id) return false
    if (state.expenseProject && state.expenseProject !== 'none' && String(expense.project_id) !== String(state.expenseProject)) return false
    if (state.expenseDate && dateKey(expense.spent_on) !== state.expenseDate) return false
    if (!query) return true
    return [
      expense.description,
      EXPENSE_CATEGORY_LABELS[expense.category],
      expense.project_title,
      expense.notes,
      expense.amount,
    ].some((value) => String(value || '').toLowerCase().includes(query))
  })
}

function revenueMonths() {
  const months = new Map()
  const add = (key, field, amount) => {
    if (!key) return
    if (!months.has(key)) months.set(key, { key, revenue: 0, expenses: 0 })
    months.get(key)[field] += amount
  }
  state.payments.forEach((payment) => {
    add(dateKey(payment.paid_on).slice(0, 7), 'revenue', Number(payment.amount) || 0)
  })
  state.expenses.forEach((expense) => {
    add(dateKey(expense.spent_on).slice(0, 7), 'expenses', Number(expense.amount) || 0)
  })
  return [...months.values()].sort((a, b) => b.key.localeCompare(a.key))
}

function chartDays() {
  const days = new Map()
  const touch = (key) => {
    if (!key) return null
    if (!days.has(key)) days.set(key, { key, earned: 0, spent: 0 })
    return days.get(key)
  }
  state.payments.forEach((payment) => {
    const day = touch(dateKey(payment.paid_on))
    if (day) day.earned += Number(payment.amount) || 0
  })
  state.expenses.forEach((expense) => {
    const day = touch(dateKey(expense.spent_on))
    if (day) day.spent += Number(expense.amount) || 0
  })
  return [...days.values()].sort((a, b) => a.key.localeCompare(b.key))
}

function chartInvoices() {
  return state.invoices
    .filter((invoice) => invoice.status !== 'cancelled')
    .map((invoice) => ({
      id: invoice.id,
      number: invoice.number || 'Invoice',
      key: dateKey(invoice.issued_on) || dateKey(invoice.due_date),
      amount: Number(invoice.amount) || 0,
      client: invoice.client_company || invoice.client_name || '',
    }))
    .filter((invoice) => invoice.key && invoice.amount > 0)
    .sort((a, b) => a.key.localeCompare(b.key) || a.amount - b.amount || String(a.number).localeCompare(String(b.number)))
}

const MS_DAY = 86400000

function chartTimeExtents(days, invoices) {
  const keys = [
    ...days.map((day) => day.key),
    ...invoices.map((invoice) => invoice.key),
  ].filter(Boolean)
  if (!keys.length) return { minT: 0, maxT: MS_DAY }
  const times = keys.map((key) => new Date(`${key}T00:00:00`).getTime())
  let minT = Math.min(...times)
  let maxT = Math.max(...times)
  if (minT === maxT) maxT = minT + MS_DAY
  return { minT, maxT }
}

function chartViewportExtents(dataMinT, dataMaxT, zoom = state.chartZoom, pan = state.chartPan) {
  const full = Math.max(MS_DAY, dataMaxT - dataMinT)
  const z = Math.min(8, Math.max(1, Number(zoom) || 1))
  const span = full / z
  if (z <= 1) return { minT: dataMinT, maxT: dataMaxT, zoom: z }
  const slack = Math.max(0, full - span)
  const start = dataMinT + slack * Math.min(1, Math.max(0, Number(pan) || 0.5))
  return { minT: start, maxT: start + span, zoom: z }
}

function chartPreserveCenterOnZoom(nextZoom) {
  const days = chartDays()
  const invoices = chartInvoices()
  const { minT: dataMinT, maxT: dataMaxT } = chartTimeExtents(days, invoices)
  const before = chartViewportExtents(dataMinT, dataMaxT)
  const center = (before.minT + before.maxT) / 2
  const z = Math.min(8, Math.max(1, nextZoom))
  state.chartZoom = z
  const full = Math.max(MS_DAY, dataMaxT - dataMinT)
  const span = full / z
  const slack = Math.max(0, full - span)
  if (slack <= 0) {
    state.chartPan = 0.5
    return
  }
  state.chartPan = Math.min(1, Math.max(0, (center - dataMinT - span / 2) / slack))
}

function chartPanByPixels(deltaPx, plotWidthPx) {
  if (state.chartZoom <= 1 || !plotWidthPx) return
  const days = chartDays()
  const invoices = chartInvoices()
  const { minT: dataMinT, maxT: dataMaxT } = chartTimeExtents(days, invoices)
  const full = Math.max(MS_DAY, dataMaxT - dataMinT)
  const span = full / state.chartZoom
  const slack = Math.max(0, full - span)
  if (slack <= 0) return
  const timePerPx = span / plotWidthPx
  state.chartPan = Math.min(1, Math.max(0, state.chartPan - (deltaPx * timePerPx) / slack))
}

function chartXAxisTicks(viewMinT, viewMaxT) {
  const span = Math.max(MS_DAY, viewMaxT - viewMinT)
  const spanDays = span / MS_DAY
  let count = 7
  if (spanDays <= 5) count = Math.max(2, Math.ceil(spanDays) + 1)
  else if (spanDays <= 14) count = 8
  else if (spanDays <= 45) count = 7
  else count = 6
  const ticks = []
  for (let i = 0; i < count; i += 1) {
    ticks.push(viewMinT + (i / Math.max(1, count - 1)) * span)
  }
  return ticks
}

function formatChartAxisDate(time, longSpan = false) {
  const date = new Date(time)
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(longSpan || date.getFullYear() !== new Date().getFullYear() ? { year: '2-digit' } : {}),
  })
}

function ensureChartViewportHandlers(wrap) {
  if (wrap.dataset.viewportBound === '1') return
  wrap.dataset.viewportBound = '1'
  let dragging = false
  let lastX = 0

  wrap.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    if (state.chartZoom <= 1) return
    dragging = true
    lastX = event.clientX
    wrap.classList.add('is-panning')
    wrap.setPointerCapture(event.pointerId)
  })

  const endDrag = (event) => {
    if (!dragging) return
    dragging = false
    wrap.classList.remove('is-panning')
    if (event.pointerId != null) wrap.releasePointerCapture(event.pointerId)
  }

  wrap.addEventListener('pointermove', (event) => {
    if (!dragging) return
    const svg = wrap.querySelector('.money-chart')
    const padLeft = 78
    const padRight = 16
    const plotWidth = svg ? Math.max(1, svg.clientWidth * (1 - (padLeft + padRight) / 440)) : wrap.clientWidth
    const dx = event.clientX - lastX
    lastX = event.clientX
    chartPanByPixels(dx, plotWidth)
    renderRevenueChart()
  })

  wrap.addEventListener('pointerup', endDrag)
  wrap.addEventListener('pointercancel', endDrag)

  wrap.addEventListener(
    'wheel',
    (event) => {
      if (!wrap.contains(event.target)) return
      event.preventDefault()
      const step = event.deltaY > 0 ? -0.35 : 0.35
      chartPreserveCenterOnZoom(state.chartZoom + step)
      renderRevenueChart()
    },
    { passive: false }
  )
}

function renderRevenueChart() {
  const wrap = document.getElementById('revenue-chart')
  if (!wrap) return
  const days = chartDays()
  const invoices = chartInvoices()
  if (!days.length && !invoices.length) {
    wrap.innerHTML = '<p class="muted">No revenue, expenses, or invoices yet.</p>'
    return
  }

  const showEarned = state.chartShowEarned
  const showSpent = state.chartShowSpent
  const showInvoices = state.chartShowInvoices
  const visibleDays = days.filter((day) => (showEarned && day.earned > 0) || (showSpent && day.spent > 0))
  const visibleInvoices = showInvoices ? invoices : []
  if (!showEarned && !showSpent && !showInvoices) {
    wrap.innerHTML = '<p class="muted">Nothing selected to show.</p>'
    return
  }
  if (!visibleDays.length && !visibleInvoices.length) {
    wrap.innerHTML = '<p class="muted">No matching chart data.</p>'
    return
  }

  const width = 440
  const height = 176
  const pad = { top: 22, right: 16, bottom: 46, left: 78 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const peakValues = [
    ...(showEarned ? days.map((day) => day.earned) : []),
    ...(showSpent ? days.map((day) => day.spent) : []),
    ...visibleInvoices.map((invoice) => invoice.amount),
  ]
  const peak = Math.max(1, ...peakValues)
  const niceMax = Math.ceil(peak / 100) * 100
  const { minT: dataMinT, maxT: dataMaxT } = chartTimeExtents(days, invoices)
  const view = chartViewportExtents(dataMinT, dataMaxT)
  const viewSpan = Math.max(MS_DAY, view.maxT - view.minT)
  const longXSpan = viewSpan > MS_DAY * 45
  const xForTime = (time) => pad.left + ((time - view.minT) / viewSpan) * innerW
  const xFor = (key) => xForTime(new Date(`${key}T00:00:00`).getTime())
  const yFor = (value) => pad.top + innerH - (value / niceMax) * innerH

  const yParts = [0, 0.25, 0.5, 0.75, 1]
  const yAxis = yParts
    .map((part) => {
      const value = niceMax * part
      const y = pad.top + innerH - part * innerH
      return `<text class="money-chart__label" x="${pad.left - 8}" y="${y + 3}" text-anchor="end">${escapeHtml(formatMoney(value))}</text>`
    })
    .join('')

  const xTickTimes = chartXAxisTicks(view.minT, view.maxT)
  const xAxis = xTickTimes
    .map((time) => {
      const x = xForTime(time)
      return `<text class="money-chart__label" x="${x.toFixed(1)}" y="${pad.top + innerH + 18}" text-anchor="middle">${escapeHtml(formatChartAxisDate(time, longXSpan))}</text>`
    })
    .join('')

  const plotGridH = yParts
    .map((part) => {
      const y = pad.top + innerH - part * innerH
      return `<line class="money-chart__grid" x1="${pad.left}" x2="${width - pad.right}" y1="${y}" y2="${y}"></line>`
    })
    .join('')

  const plotGridV = xTickTimes
    .map((time) => {
      const x = xForTime(time)
      return `<line class="money-chart__grid money-chart__grid--vert" x1="${x}" x2="${x}" y1="${pad.top}" y2="${pad.top + innerH}"></line>`
    })
    .join('')

  const earnedDays = showEarned ? days.filter((day) => day.earned > 0) : []
  const spentDays = showSpent ? days.filter((day) => day.spent > 0) : []
  const line = (points, field, className) => {
    if (points.length < 2) return ''
    const coords = points.map((day) => `${xFor(day.key).toFixed(1)},${yFor(day[field]).toFixed(1)}`).join(' ')
    return `<polyline class="${className}" points="${coords}"></polyline>`
  }

  const invoiceLine =
    visibleInvoices.length < 2
      ? ''
      : `<polyline class="money-chart__invoice-line" points="${visibleInvoices
          .map((invoice) => `${xFor(invoice.key).toFixed(1)},${yFor(invoice.amount).toFixed(1)}`)
          .join(' ')}"></polyline>`

  const seen = new Map()
  const invoiceDots = visibleInvoices
    .map((invoice) => {
      const slot = `${invoice.key}:${invoice.amount}`
      const count = seen.get(slot) || 0
      seen.set(slot, count + 1)
      const x = xFor(invoice.key) + count * 5
      const who = invoice.client ? ` · ${invoice.client}` : ''
      return `
        <circle class="money-chart__invoice" cx="${x.toFixed(1)}" cy="${yFor(invoice.amount).toFixed(1)}" r="2.6">
          <title>${escapeHtml(invoice.number)} ${escapeHtml(formatMoney(invoice.amount))} on ${escapeHtml(formatDate(invoice.key))}${escapeHtml(who)}</title>
        </circle>`
    })
    .join('')

  const dots = [
    invoiceDots,
    ...earnedDays.map(
      (day) => `
        <circle class="money-chart__earned" cx="${xFor(day.key).toFixed(1)}" cy="${yFor(day.earned).toFixed(1)}" r="2.8">
          <title>Earned ${escapeHtml(formatMoney(day.earned))} on ${escapeHtml(formatDate(day.key))}</title>
        </circle>`
    ),
    ...spentDays.map(
      (day) => `
        <circle class="money-chart__spent" cx="${xFor(day.key).toFixed(1)}" cy="${yFor(day.spent).toFixed(1)}" r="2.8">
          <title>Spent ${escapeHtml(formatMoney(day.spent))} on ${escapeHtml(formatDate(day.key))}</title>
        </circle>`
    ),
  ].join('')

  const plotSeries = `${plotGridH}${plotGridV}${invoiceLine}${line(earnedDays, 'earned', 'money-chart__earned-line')}${line(spentDays, 'spent', 'money-chart__spent-line')}${dots}`

  const frame = `
    <rect class="money-chart__frame" x="${pad.left}" y="${pad.top}" width="${innerW}" height="${innerH}" rx="2"></rect>
    <text class="money-chart__axis" transform="translate(16 ${pad.top + innerH / 2}) rotate(-90)" text-anchor="middle">Amount (£)</text>
    <text class="money-chart__axis" x="${pad.left + innerW / 2}" y="${height - 6}" text-anchor="middle">Date</text>
    ${yAxis}
    ${xAxis}`

  const earned = days.reduce((sum, day) => sum + day.earned, 0)
  const spent = days.reduce((sum, day) => sum + day.spent, 0)
  const invoiced = invoices.reduce((sum, invoice) => sum + invoice.amount, 0)
  const panHint = state.chartZoom > 1 ? ' Drag to pan.' : ''

  wrap.innerHTML = `<svg class="money-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Earned ${escapeHtml(formatMoney(earned))}, spent ${escapeHtml(formatMoney(spent))}, and invoiced ${escapeHtml(formatMoney(invoiced))}.${panHint}">
    <defs>
      <clipPath id="money-chart-plot-clip">
        <rect x="${pad.left}" y="${pad.top}" width="${innerW}" height="${innerH}"></rect>
      </clipPath>
    </defs>
    ${frame}
    <g clip-path="url(#money-chart-plot-clip)">${plotSeries}</g>
  </svg>`
  ensureChartViewportHandlers(wrap)
  wrap.classList.toggle('is-zoomable', state.chartZoom > 1)
}

function renderRevenue() {
  syncFilterButtons()
  const month = todayKey().slice(0, 7)
  const revenue = state.payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
  const revenueMonth = state.payments
    .filter((payment) => dateKey(payment.paid_on).startsWith(month))
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
  const expenses = state.expenses.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)
  const expensesMonth = state.expenses
    .filter((expense) => dateKey(expense.spent_on).startsWith(month))
    .reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)

  const setText = (id, value) => {
    const el = document.getElementById(id)
    if (el) el.textContent = value
  }
  setText('revenue-total', formatMoney(revenue))
  setText('revenue-month', `This month ${formatMoney(revenueMonth)}`)
  setText('expense-total', formatMoney(expenses))
  setText('expense-month', `This month ${formatMoney(expensesMonth)}`)
  setText('profit-total', formatMoney(roundMoney(revenue - expenses)))
  setText('profit-month', formatMoney(roundMoney(revenueMonth - expensesMonth)))
  renderRevenueChart()

  const monthsBody = document.getElementById('revenue-months-body')
  if (monthsBody) {
    const months = revenueMonths()
    monthsBody.innerHTML = months.length
      ? months
          .map(
            (row) => `
            <tr>
              <td data-label="Month">${escapeHtml(monthLabel(row.key))}</td>
              <td data-label="Revenue">${escapeHtml(formatMoney(row.revenue))}</td>
              <td data-label="Expenses">${escapeHtml(formatMoney(row.expenses))}</td>
              <td data-label="Profit">${escapeHtml(formatMoney(roundMoney(row.revenue - row.expenses)))}</td>
            </tr>`
          )
          .join('')
      : '<tr><td colspan="4" class="muted">No revenue or expenses yet.</td></tr>'
  }

  const body = document.getElementById('expenses-body')
  if (!body) return
  const items = visibleExpenses()
  const paged = pageSlice(items, 'expensePage', 'expensePageSize')
  renderListPager('expense', 'expensePage', items.length, paged.pages)
  body.innerHTML = paged.items.length
    ? paged.items
        .map(
          (expense) => `
          <tr data-expense-id="${expense.id}" class="${state.selectedExpenseId === expense.id ? 'is-selected' : ''}">
            <td data-label="Date">${escapeHtml(formatDate(expense.spent_on))}</td>
            <td data-label="Description">${escapeHtml(expense.description)}<div class="muted">${escapeHtml(expense.project_title || 'No project')}</div></td>
            <td data-label="Category">${escapeHtml(EXPENSE_CATEGORY_LABELS[expense.category] || expense.category)}</td>
            <td data-label="Amount">${escapeHtml(formatMoney(expense.amount))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="muted">${state.expenses.length ? 'No expenses match these filters.' : 'No expenses yet.'}</td></tr>`
}

function openExpense(id) {
  const expense = state.expenses.find((item) => Number(item.id) === Number(id))
  if (!expense) return
  state.selectedExpenseId = expense.id
  const panel = document.getElementById('expense-detail')
  const form = document.getElementById('expense-edit-form')
  panel.classList.remove('hidden')
  document.getElementById('expenses-list-wrap').classList.add('hidden')
  form.dataset.expenseId = String(expense.id)
  form.elements.description.value = expense.description || ''
  form.elements.category.value = expense.category || 'other'
  form.elements.project_id.value = expense.project_id ? String(expense.project_id) : ''
  form.elements.amount.value = String(expense.amount ?? '')
  form.elements.spent_on.value = dateKey(expense.spent_on)
  form.elements.notes.value = expense.notes || ''
  renderRevenue()
}

function expenseBody(form) {
  return {
    description: form.elements.description.value.trim(),
    category: form.elements.category.value,
    project_id: form.elements.project_id.value || null,
    amount: form.elements.amount.value,
    spent_on: form.elements.spent_on.value,
    notes: form.elements.notes.value.trim(),
  }
}

function renderAll() {
  fillClientSelects()
  fillProjectSelects()
  renderDocumentTypes()
  renderDashboard()
  renderClients()
  renderProjects()
  renderTasks()
  renderDocuments()
  renderEnquiries()
  renderProposals()
  renderInvoices()
  renderPayments()
  renderRevenue()
  renderActivity()
  const spent = document.getElementById('expense-form')?.elements.spent_on
  if (spent && !spent.value) spent.value = todayKey()
  const received = document.getElementById('payment-form')?.elements.paid_on
  if (received && !received.value) received.value = todayKey()
  const paymentForm = document.getElementById('payment-form')
  if (paymentForm) {
    fillPaymentInvoices('payment-invoice-id', paymentForm.elements.client_id.value, paymentForm.elements.invoice_id.value)
    fillPaymentProjects('payment-project-id', paymentForm.elements.client_id.value, paymentForm.elements.project_id.value)
  }
  const issued = document.getElementById('invoice-form')?.elements.issued_on
  if (issued && !issued.value) issued.value = todayKey()
  applyInvoicePrefill()
  renderCalendar()
  const theme = document.getElementById('theme-select')
  if (theme) {
    theme.value = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
  }
}

const REFRESH_LOADS = {
  clients: { path: '/api/clients', apply: (data) => { state.clients = data.clients || [] } },
  projects: { path: '/api/projects', apply: (data) => { state.projects = data.projects || [] } },
  documents: { path: '/api/documents', apply: (data) => { state.documents = data.documents || [] } },
  tasks: { path: '/api/tasks', apply: (data) => { state.tasks = data.tasks || [] } },
  enquiries: { path: '/api/enquiries', apply: (data) => { state.enquiries = data.enquiries || [] } },
  proposals: { path: '/api/proposals', apply: (data) => { state.proposals = data.proposals || [] } },
  documentTypes: {
    path: '/api/document-types',
    apply: (data) => { state.documentTypes = data.types || [] },
  },
  invoices: { path: '/api/invoices', apply: (data) => { state.invoices = data.invoices || [] } },
  payments: { path: '/api/payments', apply: (data) => { state.payments = data.payments || [] } },
  expenses: { path: '/api/expenses', apply: (data) => { state.expenses = data.expenses || [] } },
  activity: { path: '/api/activity', apply: (data) => { state.activity = data.entries || [] } },
}

async function refreshPartial(keys) {
  const loads = keys.map((key) => REFRESH_LOADS[key]).filter(Boolean)
  if (!loads.length) return
  const results = await Promise.allSettled(loads.map((item) => api(item.path)))
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') loads[index].apply(result.value)
    else loads[index].apply({})
  })
  renderAll()
}

async function refreshAll() {
  const loads = [
    { label: 'clients', path: '/api/clients', apply: (data) => { state.clients = data.clients || [] } },
    { label: 'projects', path: '/api/projects', apply: (data) => { state.projects = data.projects || [] } },
    { label: 'documents', path: '/api/documents', apply: (data) => { state.documents = data.documents || [] } },
    { label: 'tasks', path: '/api/tasks', apply: (data) => { state.tasks = data.tasks || [] } },
    { label: 'enquiries', path: '/api/enquiries', apply: (data) => { state.enquiries = data.enquiries || [] } },
    { label: 'proposals', path: '/api/proposals', apply: (data) => { state.proposals = data.proposals || [] } },
    {
      label: 'document types',
      path: '/api/document-types',
      apply: (data) => { state.documentTypes = data.types || [] },
    },
    { label: 'invoices', path: '/api/invoices', apply: (data) => { state.invoices = data.invoices || [] } },
    { label: 'payments', path: '/api/payments', apply: (data) => { state.payments = data.payments || [] } },
    { label: 'expenses', path: '/api/expenses', apply: (data) => { state.expenses = data.expenses || [] } },
    { label: 'activity', path: '/api/activity', apply: (data) => { state.activity = data.entries || [] } },
  ]
  const results = await Promise.allSettled(loads.map((item) => api(item.path)))
  const failed = []
  results.forEach((result, index) => {
    const item = loads[index]
    if (result.status === 'fulfilled') {
      item.apply(result.value)
      return
    }
    failed.push(item.label)
    item.apply({})
  })
  renderAll()
  if (failed.length === loads.length) {
    throw results.find((r) => r.status === 'rejected')?.reason
  }
  if (failed.length) {
    showMessage(`Could not load: ${failed.join(', ')}. Other dashboard data is shown.`, true)
  }
}

function formatClientMessageTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

function renderClientMessages(messages) {
  const thread = document.getElementById('client-message-thread')
  if (!thread) return
  const items = messages || []
  thread.innerHTML = items.length
    ? items
        .map((msg) => {
          const who = msg.author_role === 'admin' ? msg.author_label || 'You' : msg.author_label || 'Client'
          const project = msg.project_title ? ` · ${msg.project_title}` : ''
          return `
          <article class="message-bubble ${msg.author_role === 'admin' ? 'is-admin' : ''}">
            <div class="message-bubble__meta">${escapeHtml(who)}${escapeHtml(project)} · ${escapeHtml(formatClientMessageTime(msg.created_at))}</div>
            <p class="pre-wrap">${escapeHtml(msg.body)}</p>
          </article>`
        })
        .join('')
    : '<p class="muted">No messages yet.</p>'
  if (items.length) thread.scrollTop = thread.scrollHeight
}

async function openClient(id) {
  state.selectedClientId = id
  const data = await api(`/api/clients/${id}`)
  const panel = document.getElementById('client-profile')
  const form = document.getElementById('client-profile-form')
  panel.classList.remove('hidden')
  document.getElementById('client-profile-title').textContent = data.client.name
  form.dataset.clientId = String(id)
  form.elements.name.value = data.client.name || ''
  form.elements.company.value = data.client.company || ''
  form.elements.email.value = data.client.email || ''
  form.elements.phone.value = data.client.phone || ''
  form.elements.notes.value = data.client.notes || ''

  const projects = data.projects || []
  const messageProjectSelect = document.getElementById('client-message-project')
  if (messageProjectSelect) {
    messageProjectSelect.innerHTML =
      '<option value="">General</option>' +
      projects.map((p) => `<option value="${p.id}">${escapeHtml(p.title)}</option>`).join('')
  }
  const deleteConfirm = document.getElementById('client-delete-confirm')
  const deleteBtn = document.getElementById('client-delete-btn')
  if (deleteConfirm) deleteConfirm.checked = false
  if (deleteBtn) deleteBtn.disabled = true

  let messageData = { messages: [] }
  try {
    messageData = await api(`/api/clients/${id}/messages`)
  } catch {
  }
  renderClientMessages(messageData.messages || [])

  document.getElementById('client-projects').innerHTML = projects.length
    ? projects
        .map(
          (project) => `
          <li>
            <button type="button" class="linkish" data-open-project="${project.id}">${escapeHtml(project.title)}</button>
            <span class="badge">${escapeHtml(formatStatus(project.status))}</span>
          </li>`
        )
        .join('')
    : '<li class="empty">No linked projects.</li>'

  const files = data.documents || []
  document.getElementById('client-files').innerHTML = files.length
    ? files
        .map(
          (doc) => `
          <li>
            <div><strong>${escapeHtml(doc.filename)}</strong></div>
            <a href="/api/documents/${doc.id}/download">Download</a>
          </li>`
        )
        .join('')
    : '<li class="empty">No files for this client.</li>'

  const pendingEl = document.getElementById('client-pending')
  if (pendingEl) {
    const pendingRows = pendingPaymentRows().filter((row) => Number(row.clientId) === Number(id))
    const pendingTotal = pendingRows.reduce((sum, row) => sum + row.pending, 0)
    pendingEl.textContent = pendingRows.length
      ? `${formatMoney(pendingTotal)} still to pay. ${pendingRows.map((row) => `${row.project}: ${formatMoney(row.pending)}`).join('. ')}.`
      : 'No pending payment.'
  }

  const invoices = state.invoices.filter((invoice) => Number(invoice.client_id) === Number(id))
  const shownInvoices = invoices.slice(0, 5)
  const invoiceList = document.getElementById('client-invoices')
  const invoiceAll = document.getElementById('client-invoices-all')
  const invoiceNote = document.getElementById('client-invoices-note')
  if (invoiceAll) {
    invoiceAll.classList.toggle('hidden', invoices.length <= 5)
    invoiceAll.dataset.clientId = String(id)
  }
  if (invoiceNote) {
    invoiceNote.classList.toggle('hidden', invoices.length <= 5)
    invoiceNote.textContent = invoices.length > 5 ? `Latest 5 of ${invoices.length}` : ''
  }
  if (invoiceList) {
    invoiceList.innerHTML = shownInvoices.length
      ? shownInvoices
          .map((invoice) => {
            const status = invoiceDisplayStatus(invoice)
            return `<li>
              <button type="button" class="linkish" data-open-invoice="${invoice.id}">${escapeHtml(invoice.number)} · ${escapeHtml(formatMoney(invoice.amount))}</button>
              <span class="badge badge--invoice-${escapeHtml(status)}">${escapeHtml(INVOICE_STATUS_LABELS[status] || status)}</span>
            </li>`
          })
          .join('')
      : '<li class="empty">No invoices for this client.</li>'
  }

  const payments = state.payments.filter((payment) => Number(payment.client_id) === Number(id))
  const shownPayments = payments.slice(0, 5)
  const paymentList = document.getElementById('client-payments')
  const paymentAll = document.getElementById('client-payments-all')
  const paymentNote = document.getElementById('client-payments-note')
  if (paymentAll) {
    paymentAll.classList.toggle('hidden', payments.length <= 5)
    paymentAll.dataset.clientId = String(id)
  }
  if (paymentNote) {
    paymentNote.classList.toggle('hidden', payments.length <= 5)
    paymentNote.textContent = payments.length > 5 ? `Latest 5 of ${payments.length}` : ''
  }
  if (paymentList) {
    paymentList.innerHTML = shownPayments.length
      ? shownPayments
          .map(
            (payment) => `<li>
              <button type="button" class="linkish" data-open-payment="${payment.id}">${escapeHtml(formatMoney(payment.amount))} · ${escapeHtml(formatDate(payment.paid_on))}</button>
              <span class="muted">${escapeHtml(payment.invoice_number || 'No invoice')}</span>
            </li>`
          )
          .join('')
      : '<li class="empty">No payments for this client.</li>'
  }

  renderClients()
}

function renderProjectDetail(data) {
  const project = data.project
  state.projectDetail = data
  state.selectedProjectId = project.id
  document.getElementById('projects-list-wrap').classList.add('hidden')
  document.getElementById('project-detail').classList.remove('hidden')
  document.getElementById('project-detail-title').textContent = project.title
  document.getElementById('project-detail-meta').textContent =
    `${project.project_type || 'Website project'} · ${project.client_name || ''}`
  document.getElementById('project-detail-status').textContent = formatStatus(project.status)

  const stagesForProgress = Array.isArray(project.stages) ? project.stages : []
  const progress = stagesForProgress.length
    ? Math.round(
        (stagesForProgress.filter((stage) => stage.status === 'complete').length / stagesForProgress.length) * 100
      )
    : Number(project.progress) || 0
  document.getElementById('project-progress-label').textContent = `${progress}%`
  const bar = document.getElementById('project-progress-bar')
  bar.style.width = `${progress}%`
  bar.classList.toggle('is-high', progress >= 80)
  bar.style.display = 'block'
  bar.style.height = '100%'
  bar.style.background = progress >= 80 ? '#34d399' : 'var(--color-accent)'

  const stages = Array.isArray(project.stages) ? project.stages : []
  document.getElementById('project-stages').innerHTML = stages.length
    ? stages
        .map(
          (stage) => `
      <li>
        <span class="stage-dot is-${escapeHtml(stage.status)}"></span>
        <span>${escapeHtml(stage.label)}</span>
        <select data-stage-id="${escapeHtml(stage.id)}" aria-label="${escapeHtml(stage.label)} status">
          ${Object.entries(STAGE_LABELS)
            .map(
              ([value, label]) =>
                `<option value="${value}" ${stage.status === value ? 'selected' : ''}>${label}</option>`
            )
            .join('')}
        </select>
        <button type="button" class="app-btn" data-stage-remove="${escapeHtml(stage.id)}">Remove</button>
      </li>`
        )
        .join('')
    : '<li class="empty">No stages yet. Add one below.</li>'

  const form = document.getElementById('detail-form')
  form.dataset.projectId = String(project.id)
  form.elements.title.value = project.title || ''
  form.elements.client_id.value = String(project.client_id || '')
  form.elements.project_type.value = project.project_type || ''
  form.elements.status.value = project.status
  form.elements.due_date.value = dateKey(project.due_date)
  form.elements.progress.value = String(progress)
  form.elements.tier.value = project.tier || ''
  form.elements.quoted_price.value = priceAmount(project.quoted_price)
  form.elements.website_url.value = project.website_url || ''
  form.elements.repo_url.value = project.repo_url || ''
  form.elements.design_notes.value = project.design_notes || ''
  form.elements.payment_info.value = project.payment_info || ''
  form.elements.notes.value = project.notes || ''
  form.elements.feedback.value = project.feedback || ''

  document.getElementById('project-client-details').innerHTML = `
    ${escapeHtml(project.client_name || '')}
    ${project.client_company ? ` · ${escapeHtml(project.client_company)}` : ''}
    · ${escapeHtml(project.client_email || '')}
    ${project.client_phone ? ` · ${escapeHtml(project.client_phone)}` : ''}
    <button type="button" class="profile-btn" data-open-client="${project.client_id}">Open profile</button>
  `

  renderProjectTasks(data.tasks || [])

  const files = data.documents || []
  const latest = (items) =>
    items.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0]
  const summaries = state.documentTypes
    .map((type) => {
      const match = latest(files.filter((doc) => (doc.category || 'project') === type.slug))
      if (!match) return ''
      return `<div class="file-summary"><h4>${escapeHtml(type.label)}</h4><ul class="file-list">${fileRow(match)}</ul></div>`
    })
    .join('')
  document.getElementById('project-file-summaries').innerHTML =
    summaries || '<p class="empty">No files on this project.</p>'
  document.getElementById('project-files-all').href = `#documents/${project.id}`
  fillDocumentTypeSelects()
}

async function openProject(id) {
  const data = await api(`/api/projects/${id}`)
  renderProjectDetail(data)
  renderProjects()
}

function openInvoice(id) {
  const invoice = state.invoices.find((item) => item.id === id)
  if (!invoice) return
  state.selectedInvoiceId = id
  document.getElementById('invoices-list-wrap').classList.add('hidden')
  const panel = document.getElementById('invoice-detail')
  const form = document.getElementById('invoice-edit-form')
  panel.classList.remove('hidden')
  document.getElementById('invoice-detail-title').textContent = invoice.number
  form.dataset.invoiceId = String(id)
  form.elements.client_id.value = String(invoice.client_id)
  fillInvoiceProjects('invoice-edit-project-id', invoice.client_id, invoice.project_id || '')
  form.elements.kind.value = invoice.kind
  const full = invoiceFullPrice(invoice)
  const deposit = invoiceDepositAmount(invoice)
  form.elements.full_price.value = full ? full.toFixed(2) : ''
  form.elements.deposit_amount.value = Number.isFinite(deposit) ? deposit.toFixed(2) : ''
  form.elements.instalment_count.value = String(invoice.instalment_count || 2)
  form.elements.amount.value = String(invoice.amount ?? '')
  const statusSelect = form.elements.status
  const paidOption = statusSelect.querySelector('option[value="paid"]')
  if (invoice.status === 'paid') {
    if (!paidOption) statusSelect.insertAdjacentHTML('beforeend', '<option value="paid">Paid</option>')
  } else if (paidOption) {
    paidOption.remove()
  }
  statusSelect.value = invoice.status
  form.elements.issued_on.value = dateKey(invoice.issued_on)
  form.elements.due_date.value = dateKey(invoice.due_date)
  form.elements.notes.value = invoice.notes || ''
  syncInstalmentField(form)
  renderInvoiceBalance(invoice, document.getElementById('invoice-balance'))
  renderInvoices()
}

function openEnquiry(id) {
  const item = state.enquiries.find((entry) => entry.id === id)
  if (!item) return
  state.selectedEnquiryId = id
  const panel = document.getElementById('enquiry-detail')
  const form = document.getElementById('enquiry-edit-form')
  panel.classList.remove('hidden')
  form.dataset.enquiryId = String(id)
  form.elements.name.value = item.name || ''
  form.elements.company.value = item.company || ''
  form.elements.email.value = item.email || ''
  form.elements.phone.value = item.phone || ''
  form.elements.status.value = item.status
  form.elements.message.value = item.message || ''
  renderEnquiries()
}

function setSidebarOpen(open) {
  document.getElementById('sidebar').classList.toggle('is-open', open)
  document.getElementById('menu-btn').setAttribute('aria-expanded', String(open))
}

async function applyRoute() {
  const { view, id } = parseRoute()
  setSidebarOpen(false)

  if (LATER[view]) {
    showView('later')
    setActiveNav(view)
    document.getElementById('later-title').textContent = LATER[view]
    document.getElementById('later-copy').textContent = `${LATER[view]} is planned for a later phase.`
    return
  }

  const safeView = BUILT.has(view) ? view : 'dashboard'
  showView(safeView)
  setActiveNav(safeView)

  if (safeView === 'clients') {
    if (id) await openClient(id)
    else {
      state.selectedClientId = null
      document.getElementById('client-profile').classList.add('hidden')
      renderClients()
    }
  }

  if (safeView === 'projects') {
    if (id) await openProject(id)
    else {
      state.selectedProjectId = null
      document.getElementById('project-detail').classList.add('hidden')
      document.getElementById('projects-list-wrap').classList.remove('hidden')
      renderProjects()
    }
  }

  if (safeView === 'enquiries' && id) openEnquiry(id)

  if (safeView === 'proposals') {
    await refreshPartial(['proposals'])
    if (id) openProposal(id)
    else {
      state.selectedProposalId = null
      document.getElementById('proposal-detail')?.classList.add('hidden')
      document.getElementById('proposals-list-wrap')?.classList.remove('hidden')
      renderProposals()
    }
  }

  if (safeView === 'revenue') {
    if (id) openExpense(id)
    else {
      state.selectedExpenseId = null
      document.getElementById('expense-detail').classList.add('hidden')
      document.getElementById('expenses-list-wrap').classList.remove('hidden')
      renderRevenue()
    }
  }

  if (safeView === 'payments') {
    if (id) openPayment(id)
    else {
      state.selectedPaymentId = null
      document.getElementById('payment-detail').classList.add('hidden')
      document.getElementById('payments-list-wrap').classList.remove('hidden')
      renderPayments()
    }
  }

  if (safeView === 'invoices') {
    if (id) openInvoice(id)
    else {
      state.selectedInvoiceId = null
      document.getElementById('invoice-detail').classList.add('hidden')
      document.getElementById('invoices-list-wrap').classList.remove('hidden')
      renderInvoices()
      applyInvoicePrefill()
    }
  }

  if (safeView === 'documents') {
    state.documentProject = id ? String(id) : ''
    const filter = document.getElementById('document-filter-project')
    if (filter) filter.value = state.documentProject
    renderDocuments()
  }

  if (safeView === 'calendar') renderCalendar()

  if (safeView === 'dashboard') renderDashboard()

  if (safeView === 'tasks') renderTasks()

  if (safeView === 'activity') renderActivity()

  if (safeView === 'settings') syncFilterControls()
}

function go(hash) {
  if (location.hash === hash) applyRoute().catch((err) => showMessage(err.message, true))
  else location.hash = hash
}

function hasDuplicateName(projectId, filename) {
  const name = String(filename || '').trim().toLowerCase()
  return state.documents.some(
    (doc) => Number(doc.project_id) === Number(projectId) && String(doc.filename).trim().toLowerCase() === name
  )
}

async function uploadFile(projectId, file, category = 'project') {
  if (!file) throw new Error('Choose a file to upload')
  if (hasDuplicateName(projectId, file.name)) {
    throw new Error('A file with this name already exists on this project.')
  }
  const body = new FormData()
  body.append('project_id', String(projectId))
  body.append('file', file)
  body.append('category', category || 'project')
  const result = await api('/api/documents', { method: 'POST', body })
  const project = state.projects.find((item) => item.id === Number(projectId))
  const client = state.clients.find((item) => item.id === project?.client_id)
  if (result.document) {
    state.documents = [
      {
        ...result.document,
        project_title: project?.title || '',
        client_name: client?.name || '',
      },
      ...state.documents,
    ]
    renderDocuments()
  }
  return result.document
}

async function saveStages(stages) {
  const id = state.projectDetail.project.id
  const result = await api(`/api/projects/${id}`, { method: 'PATCH', body: { stages } })
  const project = result.project
  state.projectDetail.project = { ...state.projectDetail.project, ...project }
  const index = state.projects.findIndex((item) => item.id === id)
  if (index >= 0) state.projects[index] = { ...state.projects[index], ...project }
  renderProjectDetail(state.projectDetail)
  renderDashboard()
  renderProjects()
}

try {
  await refreshAll()
  await applyRoute()
} catch (err) {
  showLoadError(dashboardLoadHint(err))
  try {
    await applyRoute()
  } catch {
    /* shell only */
  }
}

document.getElementById('activity-filter-date')?.addEventListener('change', (event) => {
  state.activityDate = event.currentTarget.value
  state.activityPage = 1
  renderActivity()
})

document.getElementById('activity-filter-user')?.addEventListener('change', (event) => {
  state.activityUser = event.currentTarget.value
  state.activityPage = 1
  renderActivity()
})

document.getElementById('activity-filter-action')?.addEventListener('change', (event) => {
  state.activityAction = event.currentTarget.value
  state.activityPage = 1
  renderActivity()
})

document.getElementById('activity-page-size')?.addEventListener('change', (event) => {
  const value = event.currentTarget.value
  state.activityPageSize = value === 'all' ? 'all' : Number(value) || 10
  state.activityPage = 1
  renderActivity()
})

document.getElementById('activity-prev')?.addEventListener('click', () => {
  state.activityPage -= 1
  renderActivity()
})

document.getElementById('activity-next')?.addEventListener('click', () => {
  state.activityPage += 1
  renderActivity()
})

document.getElementById('menu-btn').addEventListener('click', () => {
  const open = !document.getElementById('sidebar').classList.contains('is-open')
  setSidebarOpen(open)
})

document.getElementById('sidebar').addEventListener('click', (event) => {
  if (event.target.closest('a')) setSidebarOpen(false)
})

document.addEventListener('click', (event) => {
  const side = document.getElementById('sidebar')
  if (side.classList.contains('is-open') && !event.target.closest('#sidebar') && !event.target.closest('#menu-btn')) {
    setSidebarOpen(false)
  }
  const ok = event.target.closest('[data-filter-ok]')
  if (ok) {
    applyFilters(ok.dataset.filterOk)
    closeAllFilters()
    return
  }
  const filterBtn = event.target.closest('.filter-btn')
  if (filterBtn) {
    const panel = document.getElementById(filterBtn.getAttribute('aria-controls'))
    const willOpen = panel?.classList.contains('hidden')
    closeAllFilters()
    if (willOpen && panel) {
      syncFilterControls()
      panel.classList.remove('hidden')
      filterBtn.setAttribute('aria-expanded', 'true')
    }
    return
  }
  if (!event.target.closest('.filter-wrap')) closeAllFilters()
})

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  setSidebarOpen(false)
  closeAllFilters()
})

document.getElementById('new-project-btn').addEventListener('click', () => {
  go('#projects')
  setTimeout(() => document.querySelector('#project-form [name="title"]')?.focus(), 0)
})

document.getElementById('notify-btn').addEventListener('click', () => {
  const pop = document.getElementById('notify-pop')
  const open = pop.classList.toggle('hidden') === false
  document.getElementById('notify-btn').setAttribute('aria-expanded', String(open))
  const items = upcomingDeadlines()
  const signature = items.map((item) => `${item.kind}:${item.id}:${dateKey(item.due)}`).join('|')
  localStorage.setItem('notify-seen', signature)
  document.getElementById('notify-count').classList.add('hidden')
  pop.innerHTML = items.length
    ? items
        .map((item) => {
          const target = item.kind === 'project' ? `data-open-project="${item.id}"` : `data-open-task="${item.id}"`
          return `<button type="button" ${target}>${escapeHtml(item.title)} · ${escapeHtml(formatDate(item.due))}</button>`
        })
        .join('')
    : '<p class="empty">No deadlines this week.</p>'
})

document.getElementById('global-search').addEventListener('input', (event) => {
  const query = event.target.value.trim().toLowerCase()
  const box = document.getElementById('search-results')
  if (!query) {
    box.classList.add('hidden')
    box.innerHTML = ''
    return
  }

  const hits = []
  state.clients.forEach((client) => {
    const hay = `${client.name} ${client.company || ''} ${client.email}`.toLowerCase()
    if (hay.includes(query)) hits.push({ label: `Client: ${client.name}`, hash: `#clients/${client.id}` })
  })
  state.projects.forEach((project) => {
    const hay = `${project.title} ${project.client_name || ''}`.toLowerCase()
    if (hay.includes(query)) hits.push({ label: `Project: ${project.title}`, hash: `#projects/${project.id}` })
  })
  state.tasks.forEach((task) => {
    if (task.title.toLowerCase().includes(query)) hits.push({ label: `Task: ${task.title}`, hash: '#tasks' })
  })
  state.documents.forEach((doc) => {
    if ((doc.filename || '').toLowerCase().includes(query)) {
      hits.push({ label: `File: ${doc.filename}`, hash: '#documents' })
    }
  })
  state.enquiries.forEach((item) => {
    const hay = `${item.name} ${item.email} ${item.company || ''}`.toLowerCase()
    if (hay.includes(query)) hits.push({ label: `Enquiry: ${item.name}`, hash: `#enquiries/${item.id}` })
  })
  state.proposals.forEach((item) => {
    const hay = `${item.title} ${item.client_name || ''} ${item.client_company || ''}`.toLowerCase()
    if (hay.includes(query)) {
      hits.push({
        label: `${AGREEMENT_KIND_LABELS[item.kind] || 'Record'}: ${item.title}`,
        hash: `#proposals/${item.id}`,
      })
    }
  })
  state.invoices.forEach((invoice) => {
    const hay = `${invoice.number} ${invoice.client_name || ''} ${invoice.client_company || ''} ${invoice.project_title || ''}`.toLowerCase()
    if (hay.includes(query)) hits.push({ label: `Invoice: ${invoice.number}`, hash: `#invoices/${invoice.id}` })
  })
  state.payments.forEach((payment) => {
    const hay = `${payment.client_name || ''} ${payment.client_company || ''} ${payment.invoice_number || ''} ${payment.reference || ''} ${payment.project_title || ''}`.toLowerCase()
    if (hay.includes(query)) hits.push({ label: `Payment: ${formatMoney(payment.amount)}`, hash: `#payments/${payment.id}` })
  })
  state.expenses.forEach((expense) => {
    const hay = `${expense.description || ''} ${EXPENSE_CATEGORY_LABELS[expense.category] || ''} ${expense.project_title || ''} ${expense.notes || ''}`.toLowerCase()
    if (hay.includes(query)) hits.push({ label: `Expense: ${expense.description}`, hash: `#revenue/${expense.id}` })
  })

  box.classList.remove('hidden')
  box.innerHTML = hits.length
    ? hits
        .slice(0, 8)
        .map((hit) => `<button type="button" data-search-hash="${hit.hash}">${escapeHtml(hit.label)}</button>`)
        .join('')
    : '<p class="empty">No matches.</p>'
})

document.addEventListener('click', (event) => {
  const searchHit = event.target.closest('[data-search-hash]')
  if (searchHit) {
    document.getElementById('search-results').classList.add('hidden')
    go(searchHit.dataset.searchHash)
    return
  }

  const projectBtn = event.target.closest('[data-open-project]')
  if (projectBtn) {
    document.getElementById('notify-pop').classList.add('hidden')
    go(`#projects/${projectBtn.dataset.openProject}`)
    return
  }

  const clientBtn = event.target.closest('[data-open-client]')
  if (clientBtn) {
    go(`#clients/${clientBtn.dataset.openClient}`)
    return
  }

  const taskBtn = event.target.closest('[data-open-task]')
  if (taskBtn) {
    document.getElementById('notify-pop').classList.add('hidden')
    go('#tasks')
    return
  }

  const invoiceBtn = event.target.closest('[data-open-invoice]')
  if (invoiceBtn && !invoiceBtn.closest('#client-invoices')) {
    go(`#invoices/${invoiceBtn.dataset.openInvoice}`)
    return
  }

  const paymentOpen = event.target.closest('[data-open-payment]')
  if (paymentOpen) {
    go(`#payments/${paymentOpen.dataset.openPayment}`)
    return
  }

  if (!event.target.closest('.dash-search') && !event.target.closest('#search-results')) {
    document.getElementById('search-results').classList.add('hidden')
  }
  if (!event.target.closest('#notify-btn') && !event.target.closest('#notify-pop')) {
    document.getElementById('notify-pop').classList.add('hidden')
  }
})

document.getElementById('clients-body').addEventListener('click', (event) => {
  if (event.target.closest('[data-client-check]')) return
  const row = event.target.closest('tr[data-client-id]')
  if (!row) return
  go(`#clients/${row.dataset.clientId}`)
})

document.getElementById('clients-body')?.addEventListener('change', (event) => {
  const check = event.target.closest('[data-client-check]')
  if (check) {
    toggleClientChecked(check.dataset.clientCheck, check.checked)
    return
  }
})

document.getElementById('client-select-all')?.addEventListener('change', (event) => {
  const checked = event.target.checked
  const body = document.getElementById('clients-body')
  if (!body) return
  const pageIds = [...body.querySelectorAll('[data-client-check]')].map((el) => Number(el.dataset.clientCheck))
  const set = new Set(state.checkedClientIds.map(Number))
  for (const id of pageIds) {
    if (checked) set.add(id)
    else set.delete(id)
  }
  state.checkedClientIds = [...set]
  renderClients()
})

document.getElementById('client-bulk-delete')?.addEventListener('click', async () => {
  const ids = [...new Set(state.checkedClientIds.map(Number))].filter(Number.isFinite)
  if (!ids.length) return
  if (
    !window.confirm(`Delete ${ids.length} client${ids.length === 1 ? '' : 's'} and all linked projects? This cannot be undone.`)
  ) {
    return
  }
  try {
    for (const id of ids) {
      await api(`/api/clients/${id}`, { method: 'DELETE' })
    }
    state.checkedClientIds = []
    document.getElementById('client-profile')?.classList.add('hidden')
    await refreshPartial(['clients', 'projects', 'documents', 'invoices', 'payments', 'activity'])
    go('#clients')
    showMessage(ids.length === 1 ? 'Client deleted' : `${ids.length} clients deleted`)
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('pending-payments-body').addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-client-id]')
  if (!row) return
  go(`#clients/${row.dataset.clientId}`)
})

document.getElementById('projects-body').addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-project-id]')
  if (!row) return
  go(`#projects/${row.dataset.projectId}`)
})

document.getElementById('invoices-body').addEventListener('click', (event) => {
  if (event.target.closest('input[data-invoice-check]')) return
  const row = event.target.closest('tr[data-invoice-id]')
  if (!row) return
  go(`#invoices/${row.dataset.invoiceId}`)
})

document.getElementById('invoices-body').addEventListener('change', (event) => {
  const box = event.target.closest('input[data-invoice-check]')
  if (!box) return
  const id = Number(box.dataset.invoiceCheck)
  if (box.checked) selectedInvoiceIds.add(id)
  else selectedInvoiceIds.delete(id)
  syncInvoiceSelection(visibleInvoices())
})

document.getElementById('invoice-select-all').addEventListener('change', (event) => {
  const items = pageSlice(visibleInvoices(), 'invoicePage', 'invoicePageSize').items
  items.forEach((invoice) => {
    if (event.target.checked) selectedInvoiceIds.add(invoice.id)
    else selectedInvoiceIds.delete(invoice.id)
  })
  renderInvoices()
})

document.getElementById('invoice-delete-selected').addEventListener('click', () => {
  const ids = [...selectedInvoiceIds]
  deleteInvoices(ids, ids.length === 1 ? 'Delete the selected invoice?' : `Delete ${ids.length} selected invoices?`)
})

document.getElementById('invoice-delete-all').addEventListener('click', () => {
  const ids = state.invoices.map((invoice) => invoice.id)
  deleteInvoices(ids, ids.length === 1 ? 'Delete this invoice?' : `Delete all ${ids.length} invoices?`)
})

document.getElementById('payments-body').addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-payment-id]')
  if (!row) return
  go(`#payments/${row.dataset.paymentId}`)
})

document.getElementById('expenses-body').addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-expense-id]')
  if (!row) return
  go(`#revenue/${row.dataset.expenseId}`)
})

document.getElementById('chart-zoom-in')?.addEventListener('click', () => {
  chartPreserveCenterOnZoom(Math.round((state.chartZoom + 0.5) * 10) / 10)
  renderRevenueChart()
})
document.getElementById('chart-zoom-out')?.addEventListener('click', () => {
  chartPreserveCenterOnZoom(Math.round((state.chartZoom - 0.5) * 10) / 10)
  renderRevenueChart()
})
document.getElementById('chart-zoom-reset')?.addEventListener('click', () => {
  state.chartZoom = 1
  state.chartPan = 0.5
  renderRevenueChart()
})

document.getElementById('expense-search').addEventListener('input', (event) => {
  state.expenseQuery = event.target.value
  state.expensePage = 1
  renderRevenue()
})

document.getElementById('expense-page-size')?.addEventListener('change', (event) => {
  const value = event.currentTarget.value
  state.expensePageSize = value === 'all' ? 'all' : Number(value) || 10
  state.expensePage = 1
  renderRevenue()
})

document.getElementById('expense-prev')?.addEventListener('click', () => {
  state.expensePage -= 1
  renderRevenue()
})

document.getElementById('expense-next')?.addEventListener('click', () => {
  state.expensePage += 1
  renderRevenue()
})

document.getElementById('expense-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    await api('/api/expenses', { method: 'POST', body: expenseBody(form) })
    form.reset()
    form.elements.spent_on.value = todayKey()
    await refreshAll()
    showMessage('Expense added')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('expense-edit-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const id = Number(form.dataset.expenseId)
  try {
    await api(`/api/expenses/${id}`, { method: 'PATCH', body: expenseBody(form) })
    await refreshAll()
    openExpense(id)
    showMessage('Expense saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('expense-close').addEventListener('click', () => {
  document.getElementById('expense-detail').classList.add('hidden')
  document.getElementById('expenses-list-wrap').classList.remove('hidden')
  go('#revenue')
})

document.getElementById('expense-delete').addEventListener('click', async () => {
  const id = Number(document.getElementById('expense-edit-form').dataset.expenseId)
  if (!window.confirm('Delete this expense?')) return
  try {
    await api(`/api/expenses/${id}`, { method: 'DELETE' })
    document.getElementById('expense-detail').classList.add('hidden')
    document.getElementById('expenses-list-wrap').classList.remove('hidden')
    state.selectedExpenseId = null
    await refreshAll()
    go('#revenue')
    showMessage('Expense deleted')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('payment-search').addEventListener('input', (event) => {
  state.paymentQuery = event.target.value
  state.paymentPage = 1
  renderPayments()
})

document.getElementById('payment-page-size')?.addEventListener('change', (event) => {
  const value = event.currentTarget.value
  state.paymentPageSize = value === 'all' ? 'all' : Number(value) || 10
  state.paymentPage = 1
  renderPayments()
})

document.getElementById('payment-prev')?.addEventListener('click', () => {
  state.paymentPage -= 1
  renderPayments()
})

document.getElementById('payment-next')?.addEventListener('click', () => {
  state.paymentPage += 1
  renderPayments()
})

document.getElementById('payment-client-id').addEventListener('change', () => {
  const form = document.getElementById('payment-form')
  form.elements.invoice_id.value = ''
  fillPaymentInvoices('payment-invoice-id', form.elements.client_id.value)
  fillPaymentProjects('payment-project-id', form.elements.client_id.value)
  form.elements.project_id.disabled = false
  document.getElementById('payment-remaining').textContent = ''
})

document.getElementById('payment-invoice-id').addEventListener('change', () => {
  syncPaymentChoice(document.getElementById('payment-form'), 'payment-invoice-id', 'payment-project-id', 'payment-remaining', null, true)
})

document.getElementById('payment-edit-client-id').addEventListener('change', () => {
  const form = document.getElementById('payment-edit-form')
  form.elements.invoice_id.value = ''
  fillPaymentInvoices('payment-edit-invoice-id', form.elements.client_id.value, '', Number(form.dataset.paymentId))
  fillPaymentProjects('payment-edit-project-id', form.elements.client_id.value)
  form.elements.project_id.disabled = false
  document.getElementById('payment-edit-remaining').textContent = ''
})

document.getElementById('payment-edit-invoice-id').addEventListener('change', () => {
  const form = document.getElementById('payment-edit-form')
  syncPaymentChoice(form, 'payment-edit-invoice-id', 'payment-edit-project-id', 'payment-edit-remaining', Number(form.dataset.paymentId), true)
})

document.getElementById('payment-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    await api('/api/payments', { method: 'POST', body: paymentBody(form) })
    form.reset()
    form.elements.paid_on.value = todayKey()
    form.elements.project_id.disabled = false
    document.getElementById('payment-remaining').textContent = ''
    await refreshAll()
    fillPaymentInvoices('payment-invoice-id', form.elements.client_id.value)
    showMessage('Payment recorded')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('payment-edit-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const id = Number(form.dataset.paymentId)
  try {
    await api(`/api/payments/${id}`, { method: 'PATCH', body: paymentBody(form) })
    await refreshAll()
    openPayment(id)
    showMessage('Payment saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('payment-close').addEventListener('click', () => {
  document.getElementById('payment-detail').classList.add('hidden')
  document.getElementById('payments-list-wrap').classList.remove('hidden')
  go('#payments')
})

document.getElementById('payment-delete').addEventListener('click', async () => {
  const id = Number(document.getElementById('payment-edit-form').dataset.paymentId)
  if (!window.confirm('Delete this payment?')) return
  try {
    await api(`/api/payments/${id}`, { method: 'DELETE' })
    document.getElementById('payment-detail').classList.add('hidden')
    document.getElementById('payments-list-wrap').classList.remove('hidden')
    state.selectedPaymentId = null
    await refreshAll()
    go('#payments')
    showMessage('Payment deleted')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('client-invoices')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-open-invoice]')
  if (!button) return
  go(`#invoices/${button.dataset.openInvoice}`)
})

document.getElementById('invoice-search')?.addEventListener('input', (event) => {
  state.invoiceQuery = event.target.value
  state.invoicePage = 1
  renderInvoices()
})

document.getElementById('invoice-page-size')?.addEventListener('change', (event) => {
  const value = event.currentTarget.value
  state.invoicePageSize = value === 'all' ? 'all' : Number(value) || 10
  state.invoicePage = 1
  renderInvoices()
})

document.getElementById('invoice-prev')?.addEventListener('click', () => {
  state.invoicePage -= 1
  renderInvoices()
})

document.getElementById('invoice-next')?.addEventListener('click', () => {
  state.invoicePage += 1
  renderInvoices()
})

document.getElementById('client-page-size')?.addEventListener('change', (event) => {
  const value = event.currentTarget.value
  state.clientPageSize = value === 'all' ? 'all' : Number(value) || 10
  state.clientPage = 1
  renderClients()
})

document.getElementById('client-prev')?.addEventListener('click', () => {
  state.clientPage -= 1
  renderClients()
})

document.getElementById('client-next')?.addEventListener('click', () => {
  state.clientPage += 1
  renderClients()
})

document.getElementById('client-invoices-all')?.addEventListener('click', (event) => {
  const clientId = event.currentTarget.dataset.clientId
  if (!clientId) return
  state.invoiceClient = clientId
  state.invoiceStatus = ''
  state.invoiceQuery = ''
  state.invoicePage = 1
  const search = document.getElementById('invoice-search')
  if (search) search.value = ''
  go('#invoices')
  renderInvoices()
})

document.getElementById('client-payments-all')?.addEventListener('click', (event) => {
  const clientId = event.currentTarget.dataset.clientId
  if (!clientId) return
  state.paymentClient = clientId
  state.paymentMethod = ''
  state.paymentDate = ''
  state.paymentQuery = ''
  state.paymentPage = 1
  const search = document.getElementById('payment-search')
  if (search) search.value = ''
  go('#payments')
  renderPayments()
})

function moneyNumber(value) {
  const amount = Number(String(value ?? '').replace(/[£,\s]/g, ''))
  return Number.isFinite(amount) ? amount : NaN
}

function projectQuotedPrice(projectId) {
  const project = state.projects.find((item) => String(item.id) === String(projectId))
  const quoted = Number(String(priceAmount(project?.quoted_price)).replace(/,/g, ''))
  return Number.isFinite(quoted) && quoted > 0 ? quoted : 0
}

function invoiceFullPrice(invoice) {
  if (invoice?.full_price != null && invoice.full_price !== '') {
    const stored = Number(invoice.full_price)
    if (Number.isFinite(stored)) return stored
  }
  return projectQuotedPrice(invoice?.project_id)
}

function invoiceDepositAmount(invoice) {
  if (invoice?.deposit_amount != null && invoice.deposit_amount !== '') {
    const stored = Number(invoice.deposit_amount)
    if (Number.isFinite(stored)) return stored
  }
  return invoiceFullPrice(invoice) / 2
}

function invoiceKindLabel(invoice) {
  if (invoice?.kind === 'instalment' && invoice.instalment_index && invoice.instalment_count) {
    return `Instalment ${invoice.instalment_index} of ${invoice.instalment_count}`
  }
  return INVOICE_KIND_LABELS[invoice?.kind] || invoice?.kind || 'Invoice'
}

function relatedInvoices(clientId, projectId, excludeId) {
  return state.invoices.filter(
    (invoice) =>
      invoice.status !== 'cancelled' &&
      String(invoice.client_id) === String(clientId) &&
      String(invoice.project_id || '') === String(projectId || '') &&
      String(invoice.id) !== String(excludeId || '')
  )
}

function isStandaloneInvoice(invoice) {
  return invoice?.kind === 'extra' || invoice?.kind === 'maintenance'
}

function paidTotal(invoices) {
  return invoices
    .filter((invoice) => invoice.status === 'paid' && !isStandaloneInvoice(invoice))
    .reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0)
}

function syncInstalmentField(form) {
  const wrap = form.querySelector('[data-instalments]')
  if (wrap) wrap.classList.toggle('hidden', form.elements.kind.value !== 'instalment')
}

function roundMoney(value) {
  return Math.round(value * 100) / 100
}

function nextInstalmentIndex(invoice) {
  if (invoice.instalment_index) return Number(invoice.instalment_index)
  const used = new Set(
    relatedInvoices(invoice.client_id, invoice.project_id, invoice.id)
      .filter((item) => item.kind === 'instalment')
      .map((item) => Number(item.instalment_index) || 0)
  )
  let index = 1
  while (used.has(index)) index += 1
  return index
}

function instalmentSchedule(invoice) {
  if (invoice?.kind !== 'instalment') return null
  const current = nextInstalmentIndex(invoice)
  const count = Math.max(1, Number(invoice.instalment_count) || 2, current)
  const others = relatedInvoices(invoice.client_id, invoice.project_id, invoice.id).filter(
    (item) => item.kind === 'instalment'
  )
  const items = []
  for (let index = 1; index <= count; index += 1) {
    const match =
      index === current
        ? invoice
        : others.find((item) => item.status !== 'cancelled' && Number(item.instalment_index) === index)
    const isCurrent = index === current
    let status = 'still to come'
    let amount = null
    if (isCurrent) {
      status = invoice.status === 'paid' ? 'paid' : 'due now'
      amount = Number(invoice.amount || 0)
    } else if (match) {
      status = match.status === 'paid' ? 'paid' : index < current ? 'unpaid' : 'still to come'
      amount = Number(match.amount || 0)
    } else if (index < current) {
      status = 'unpaid'
    }
    items.push({ index, count, current: isCurrent, status, amount })
  }
  const laterLeft = items.filter((item) => item.index > current && item.status !== 'paid').length
  const unpaidIncludingThis = items.filter((item) => item.status !== 'paid').length
  let leftNote = 'This is the last payment.'
  if (laterLeft === 1) leftNote = '1 payment still left.'
  else if (laterLeft > 1) leftNote = `${laterLeft} payments still left.`
  else if (invoice.status !== 'paid' && current < count) leftNote = 'This is the last payment.'
  if (invoice.status === 'paid' && unpaidIncludingThis === 0 && laterLeft === 0) {
    leftNote = current >= count ? 'This is the last payment.' : leftNote
  }
  return { items, leftNote, current, count }
}

function invoiceBalance(invoice) {
  const full = invoiceFullPrice(invoice)
  const deposit = invoiceDepositAmount(invoice)
  const others = relatedInvoices(invoice.client_id, invoice.project_id, invoice.id)
  const paidBefore = paidTotal(others)
  const due = Number(invoice.amount || 0)
  const alreadyPaid = paidBefore + (invoice.status === 'paid' ? due : 0)
  const left =
    invoice.status === 'paid'
      ? Math.max(0, roundMoney(full - alreadyPaid))
      : Math.max(0, roundMoney(full - paidBefore))
  const depositPaid = others.some((item) => item.kind === 'deposit' && item.status === 'paid')
  const schedule = instalmentSchedule(invoice)
  const show =
    !isStandaloneInvoice(invoice) &&
    (invoice.kind === 'deposit' ||
      depositPaid ||
      invoice.kind === 'instalment' ||
      (invoice.kind === 'deposit' && invoice.status === 'paid'))
  return {
    full,
    deposit,
    alreadyPaid,
    due: invoice.status === 'paid' ? 0 : due,
    left,
    paid: invoice.status === 'paid',
    show: show || (depositPaid && !isStandaloneInvoice(invoice)),
    schedule,
  }
}

function balanceRows(balance) {
  const rows = [
    ['Full price', balance.full],
    ['Deposit', balance.deposit],
    ['Already paid', balance.alreadyPaid],
  ]
  if (!balance.paid) rows.push(['Amount due', balance.due])
  const rowHtml = rows
    .map(
      ([label, value]) =>
        `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(formatMoney(value))}</strong></div>`
    )
    .join('')
  if (!balance.schedule) return rowHtml
  const schedule = balance.schedule.items
    .map((item) => {
      const amount = item.amount == null ? '' : ` · ${escapeHtml(formatMoney(item.amount))}`
      const label = `${item.index} of ${item.count} · ${item.status}${amount}`
      return item.current
        ? `<div class="invoice-instalment is-current"><span>${escapeHtml(`${item.index} of ${item.count}`)}</span><strong>${escapeHtml(item.status)}${amount}</strong></div>`
        : `<div class="invoice-instalment"><span>${escapeHtml(label)}</span></div>`
    })
    .join('')
  return `${rowHtml}<div class="invoice-schedule">${schedule}<p>${escapeHtml(balance.schedule.leftNote)}</p></div>`
}

function renderInvoiceBalance(invoice, target) {
  if (!target) return
  const balance = invoiceBalance(invoice)
  const visible = balance.show && (balance.full || balance.schedule)
  target.classList.toggle('hidden', !visible)
  target.innerHTML = visible ? balanceRows(balance) : ''
}

function draftInvoiceFromForm(form) {
  const saved = state.invoices.find((item) => String(item.id) === String(form.dataset.invoiceId || ''))
  return {
    id: form.dataset.invoiceId || '',
    client_id: form.elements.client_id.value,
    project_id: form.elements.project_id.value || null,
    kind: form.elements.kind.value,
    amount: form.elements.amount.value,
    full_price: form.elements.full_price.value,
    deposit_amount: form.elements.deposit_amount.value,
    status: form.elements.status.value || saved?.status || 'draft',
    instalment_count: form.elements.instalment_count?.value,
    instalment_index: saved?.kind === 'instalment' ? saved.instalment_index : null,
  }
}

function refreshFormBalance(form) {
  const target =
    form.id === 'invoice-edit-form'
      ? document.getElementById('invoice-balance')
      : document.getElementById('invoice-create-balance')
  renderInvoiceBalance(draftInvoiceFromForm(form), target)
}

function relatedJobFullPrice(form) {
  const related = relatedInvoices(
    form.elements.client_id.value,
    form.elements.project_id.value,
    form.dataset.invoiceId
  )
  const match = related.find((invoice) => !isStandaloneInvoice(invoice) && Number(invoice.full_price) > 0)
  const full = Number(match?.full_price)
  return Number.isFinite(full) && full > 0 ? full : 0
}

function depositAlreadyPaid(form) {
  return relatedInvoices(
    form.elements.client_id.value,
    form.elements.project_id.value,
    form.dataset.invoiceId
  ).some((invoice) => invoice.kind === 'deposit' && invoice.status === 'paid')
}

function suggestedInvoiceAmount(form) {
  const full = moneyNumber(form.elements.full_price.value)
  const deposit = moneyNumber(form.elements.deposit_amount.value)
  const kind = form.elements.kind.value
  const excludeId = form.dataset.invoiceId || ''
  const related = relatedInvoices(form.elements.client_id.value, form.elements.project_id.value, excludeId)
  const paid = paidTotal(related)
  if (kind === 'extra' || kind === 'maintenance') return ''
  if (kind === 'deposit') {
    return Number.isFinite(deposit) && deposit > 0 ? deposit.toFixed(2) : ''
  }
  if (kind === 'other') {
    return Number.isFinite(full) && full > 0 ? full.toFixed(2) : ''
  }
  if (kind === 'final') {
    if (!Number.isFinite(full) || full <= 0) return ''
    const depositPaid = depositAlreadyPaid(form)
    const remaining = paid > 0 || depositPaid ? full - paid : full - (Number.isFinite(deposit) ? deposit : 0)
    return Math.max(0, remaining).toFixed(2)
  }
  if (kind === 'instalment') {
    if (!Number.isFinite(full) || full <= 0) return ''
    const count = Math.max(1, Number(form.elements.instalment_count.value) || 2)
    const existingItems = related.filter((invoice) => invoice.kind === 'instalment')
    const leftCount = Math.max(1, count - existingItems.length)
    const unpaidBase = paid > 0 ? full - paid : full - (Number.isFinite(deposit) ? deposit : 0)
    const alreadyIssued = existingItems
      .filter((invoice) => invoice.status !== 'paid')
      .reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0)
    return Math.max(0, (unpaidBase - alreadyIssued) / leftCount).toFixed(2)
  }
  return ''
}

function applySuggestedInvoiceAmount(form) {
  form.elements.amount.value = suggestedInvoiceAmount(form)
  syncInstalmentField(form)
  refreshFormBalance(form)
}

function defaultDepositAmount(form) {
  const kind = form.elements.kind.value
  if (kind === 'extra' || kind === 'maintenance') return ''
  if (kind !== 'deposit' && depositAlreadyPaid(form)) return ''
  const full = moneyNumber(form.elements.full_price.value)
  if (kind === 'deposit') {
    return Number.isFinite(full) && full > 0 ? (full / 2).toFixed(2) : ''
  }
  const related = relatedInvoices(
    form.elements.client_id.value,
    form.elements.project_id.value,
    form.dataset.invoiceId
  )
  const depositInvoice = related.find((invoice) => invoice.kind === 'deposit')
  if (depositInvoice) {
    if (depositInvoice.deposit_amount != null && depositInvoice.deposit_amount !== '') {
      const stored = Number(depositInvoice.deposit_amount)
      if (Number.isFinite(stored)) return stored.toFixed(2)
    }
    return Number(depositInvoice.amount || 0).toFixed(2)
  }
  return '0.00'
}

function fillInvoicePriceFields(form) {
  const quoted = projectQuotedPrice(form.elements.project_id.value)
  const relatedFull = relatedJobFullPrice(form)
  const full = quoted || relatedFull
  form.elements.full_price.value = full ? full.toFixed(2) : ''
  form.elements.deposit_amount.value = defaultDepositAmount(form)
  const related = relatedInvoices(form.elements.client_id.value, form.elements.project_id.value, form.dataset.invoiceId)
  const previous = related.find((invoice) => invoice.kind === 'instalment' && invoice.instalment_count)
  if (form.elements.instalment_count) {
    form.elements.instalment_count.value = String(previous?.instalment_count || 2)
  }
  applySuggestedInvoiceAmount(form)
}

function applyInvoiceClientChoice(form, projectSelectId) {
  const clientId = form.elements.client_id.value
  fillInvoiceProjects(projectSelectId, clientId)
  const matches = state.projects.filter((project) => String(project.client_id) === String(clientId))
  if (matches.length === 1) document.getElementById(projectSelectId).value = String(matches[0].id)
  fillInvoicePriceFields(form)
}

function bindInvoicePriceFields(form) {
  if (!form?.elements?.full_price) return
  form.elements.full_price.addEventListener('input', () => {
    form.elements.deposit_amount.value = defaultDepositAmount(form)
    applySuggestedInvoiceAmount(form)
  })
  form.elements.deposit_amount.addEventListener('input', () => {
    applySuggestedInvoiceAmount(form)
  })
  if (form.elements.instalment_count) {
    form.elements.instalment_count.addEventListener('input', () => {
      applySuggestedInvoiceAmount(form)
    })
  }
  form.elements.amount.addEventListener('input', () => {
    refreshFormBalance(form)
  })
}

function applyInvoiceKindChoice(form) {
  if (!form.elements.full_price.value) {
    const quoted = projectQuotedPrice(form.elements.project_id.value)
    const relatedFull = relatedJobFullPrice(form)
    const full = quoted || relatedFull
    if (full) form.elements.full_price.value = full.toFixed(2)
  }
  form.elements.deposit_amount.value = defaultDepositAmount(form)
  applySuggestedInvoiceAmount(form)
}

bindInvoicePriceFields(document.getElementById('invoice-form'))
bindInvoicePriceFields(document.getElementById('invoice-edit-form'))

document.getElementById('invoice-client-id')?.addEventListener('change', () => {
  applyInvoiceClientChoice(document.getElementById('invoice-form'), 'invoice-project-id')
})

document.getElementById('invoice-edit-client-id')?.addEventListener('change', () => {
  applyInvoiceClientChoice(document.getElementById('invoice-edit-form'), 'invoice-edit-project-id')
})

document.getElementById('invoice-project-id')?.addEventListener('change', () => {
  fillInvoicePriceFields(document.getElementById('invoice-form'))
})

document.getElementById('invoice-edit-project-id')?.addEventListener('change', () => {
  fillInvoicePriceFields(document.getElementById('invoice-edit-form'))
})

document.getElementById('invoice-form')?.elements.kind.addEventListener('change', () => {
  applyInvoiceKindChoice(document.getElementById('invoice-form'))
})

document.getElementById('invoice-edit-form')?.elements.kind.addEventListener('change', () => {
  applyInvoiceKindChoice(document.getElementById('invoice-edit-form'))
})

document.getElementById('invoice-form')?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    await api('/api/invoices', {
      method: 'POST',
      body: {
        client_id: Number(form.elements.client_id.value),
        project_id: form.elements.project_id.value || null,
        kind: form.elements.kind.value,
        amount: form.elements.amount.value,
        full_price: form.elements.full_price.value,
        deposit_amount: form.elements.deposit_amount.value,
        instalment_count: form.elements.instalment_count.value,
        status: form.elements.status.value,
        issued_on: form.elements.issued_on.value,
        due_date: form.elements.due_date.value,
        notes: form.elements.notes.value.trim(),
      },
    })
    form.reset()
    fillInvoiceProjects('invoice-project-id', '')
    form.elements.deposit_amount.value = '0.00'
    syncInstalmentField(form)
    document.getElementById('invoice-create-balance')?.classList.add('hidden')
    await refreshAll()
    showMessage('Invoice created')
  } catch (err) {
    showMessage(err.message, true)
  }
})

function invoiceEditStatus(form) {
  const saved = state.invoices.find((item) => String(item.id) === String(form.dataset.invoiceId || ''))
  if (saved?.status === 'paid' && form.elements.status.value !== 'cancelled') return 'paid'
  return form.elements.status.value
}

function invoiceEditBody(form) {
  return {
    client_id: Number(form.elements.client_id.value),
    project_id: form.elements.project_id.value || null,
    kind: form.elements.kind.value,
    amount: form.elements.amount.value,
    full_price: form.elements.full_price.value,
    deposit_amount: form.elements.deposit_amount.value,
    instalment_count: form.elements.instalment_count.value,
    status: invoiceEditStatus(form),
    issued_on: form.elements.issued_on.value,
    due_date: form.elements.due_date.value,
    notes: form.elements.notes.value.trim(),
  }
}

document.getElementById('invoice-edit-form')?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const id = Number(form.dataset.invoiceId)
  try {
    await api(`/api/invoices/${id}`, { method: 'PATCH', body: invoiceEditBody(form) })
    await refreshAll()
    openInvoice(id)
    showMessage('Invoice saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('invoice-download')?.addEventListener('click', async () => {
  const id = Number(document.getElementById('invoice-edit-form').dataset.invoiceId)
  const invoice = state.invoices.find((item) => item.id === id)
  if (!invoice) return
  const client = state.clients.find((item) => item.id === invoice.client_id)
  try {
    const balance = invoiceBalance(invoice)
    await downloadInvoicePdf(
      invoice,
      client,
      INVOICE_STATUS_LABELS[invoiceDisplayStatus(invoice)] || invoice.status,
      invoiceKindLabel(invoice),
      balance.show && (balance.full || balance.schedule) ? balance : null
    )
    showMessage('Invoice downloaded')
  } catch (err) {
    showMessage(err.message || 'Could not create the PDF', true)
  }
})

document.getElementById('invoice-close')?.addEventListener('click', () => {
  document.getElementById('invoice-detail').classList.add('hidden')
  document.getElementById('invoices-list-wrap').classList.remove('hidden')
  go('#invoices')
})

document.getElementById('invoice-delete')?.addEventListener('click', async () => {
  const id = Number(document.getElementById('invoice-edit-form').dataset.invoiceId)
  await deleteInvoices([id], 'Delete this invoice?')
})


document.getElementById('proposals-body')?.addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-proposal-id]')
  if (!row) return
  go(`#proposals/${row.dataset.proposalId}`)
})

document.getElementById('proposal-search')?.addEventListener('input', (event) => {
  state.proposalQuery = event.target.value
  state.proposalPage = 1
  renderProposals()
})

document.getElementById('proposal-page-size')?.addEventListener('change', (event) => {
  const value = event.currentTarget.value
  state.proposalPageSize = value === 'all' ? 'all' : Number(value) || 10
  state.proposalPage = 1
  renderProposals()
})

document.getElementById('proposal-prev')?.addEventListener('click', () => {
  state.proposalPage -= 1
  renderProposals()
})

document.getElementById('proposal-next')?.addEventListener('click', () => {
  state.proposalPage += 1
  renderProposals()
})

document.getElementById('proposal-client-id')?.addEventListener('change', () => {
  fillInvoiceProjects('proposal-project-id', document.getElementById('proposal-client-id').value)
})

document.getElementById('proposal-edit-client-id')?.addEventListener('change', () => {
  fillInvoiceProjects('proposal-edit-project-id', document.getElementById('proposal-edit-client-id').value)
})

document.getElementById('proposal-edit-kind')?.addEventListener('change', (event) => {
  syncProposalStatusSelect(event.currentTarget.form)
})

document.getElementById('proposal-form')?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    await api('/api/proposals', {
      method: 'POST',
      body: {
        client_id: Number(form.elements.client_id.value),
        project_id: form.elements.project_id.value || null,
        kind: 'proposal',
        title: form.elements.title.value.trim(),
        amount: form.elements.amount.value || null,
        status: form.elements.status.value,
        scope: form.elements.scope.value.trim(),
        sent_on: form.elements.sent_on.value,
        notes: form.elements.notes.value.trim(),
      },
    })
    form.reset()
    fillInvoiceProjects('proposal-project-id', '')
    await refreshAll()
    showMessage('Proposal saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('proposal-edit-form')?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const id = Number(form.dataset.proposalId)
  try {
    await api(`/api/proposals/${id}`, {
      method: 'PATCH',
      body: {
        client_id: Number(form.elements.client_id.value),
        project_id: form.elements.project_id.value || null,
        kind: form.elements.kind.value,
        title: form.elements.title.value.trim(),
        amount: form.elements.amount.value || null,
        status: form.elements.status.value,
        scope: form.elements.scope.value.trim(),
        sent_on: form.elements.sent_on.value,
        completed_on: form.elements.completed_on.value,
        notes: form.elements.notes.value.trim(),
      },
    })
    await refreshAll()
    openProposal(id)
    showMessage('Saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('proposal-close')?.addEventListener('click', () => {
  document.getElementById('proposal-detail').classList.add('hidden')
  document.getElementById('proposals-list-wrap').classList.remove('hidden')
  go('#proposals')
})

document.getElementById('proposal-delete')?.addEventListener('click', async () => {
  const id = Number(document.getElementById('proposal-edit-form').dataset.proposalId)
  if (!window.confirm('Delete this record?')) return
  try {
    await api(`/api/proposals/${id}`, { method: 'DELETE' })
    document.getElementById('proposal-detail').classList.add('hidden')
    document.getElementById('proposals-list-wrap').classList.remove('hidden')
    state.selectedProposalId = null
    await refreshAll()
    go('#proposals')
    showMessage('Deleted')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('proposal-to-contract')?.addEventListener('click', async () => {
  const form = document.getElementById('proposal-edit-form')
  const parentId = Number(form.dataset.proposalId)
  const parent = state.proposals.find((row) => row.id === parentId)
  if (!parent) return
  try {
    const result = await api('/api/proposals', {
      method: 'POST',
      body: {
        client_id: parent.client_id,
        project_id: parent.project_id,
        parent_id: parentId,
        kind: 'contract',
        title: `Contract — ${parent.title}`,
        amount: parent.amount,
        scope: parent.scope,
        notes: parent.notes,
        status: 'draft',
      },
    })
    await refreshAll()
    if (result.proposal?.id) go(`#proposals/${result.proposal.id}`)
    showMessage('Contract created — mark it sent, then signed when the client agrees')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('proposal-to-invoice')?.addEventListener('click', () => {
  const id = Number(document.getElementById('proposal-edit-form').dataset.proposalId)
  const item = state.proposals.find((row) => row.id === id)
  if (item) startDepositInvoiceFromAgreement(item)
})

document.getElementById('proposal-open-contract')?.addEventListener('click', () => {
  const id = Number(document.getElementById('proposal-edit-form').dataset.proposalId)
  const item = state.proposals.find((row) => row.id === id)
  if (item?.contract_id) go(`#proposals/${item.contract_id}`)
})

document.getElementById('proposal-open-parent')?.addEventListener('click', () => {
  const form = document.getElementById('proposal-edit-form')
  const id = Number(form.dataset.proposalId)
  const item = state.proposals.find((row) => row.id === id)
  const parentId = item?.parent_id || item?.proposal_id
  if (parentId) go(`#proposals/${parentId}`)
})

document.getElementById('enquiries-body').addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-enquiry-id]')
  if (!row) return
  go(`#enquiries/${row.dataset.enquiryId}`)
})

document.getElementById('client-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    const result = await api('/api/clients', {
      method: 'POST',
      body: {
        name: form.elements.name.value.trim(),
        company: form.elements.company.value.trim(),
        email: form.elements.email.value.trim(),
        phone: form.elements.phone.value.trim(),
        notes: form.elements.notes.value.trim(),
      },
    })
    form.reset()
    const label = result.client?.company || result.client?.name || 'Client'
    await refreshPartial(['clients', 'activity'])
    showMessage(`${label} added to Clients — open their profile to invite them to the portal.`)
    if (result.client?.id) go(`#clients/${result.client.id}`)
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('client-profile-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    await api(`/api/clients/${form.dataset.clientId}`, {
      method: 'PATCH',
      body: {
        name: form.elements.name.value.trim(),
        company: form.elements.company.value.trim(),
        email: form.elements.email.value.trim(),
        phone: form.elements.phone.value.trim(),
        notes: form.elements.notes.value,
      },
    })
    await refreshPartial(['clients', 'projects', 'activity'])
    await openClient(Number(form.dataset.clientId))
    showMessage('Client saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('client-delete-confirm')?.addEventListener('change', (event) => {
  const btn = document.getElementById('client-delete-btn')
  if (btn) btn.disabled = !event.target.checked
})

document.getElementById('client-delete-btn')?.addEventListener('click', async () => {
  const form = document.getElementById('client-profile-form')
  const id = form?.dataset.clientId
  if (!id || !document.getElementById('client-delete-confirm')?.checked) return
  if (!window.confirm('Delete this client and all linked projects? This cannot be undone.')) return
  try {
    await api(`/api/clients/${id}`, { method: 'DELETE' })
    document.getElementById('client-profile').classList.add('hidden')
    await refreshPartial(['clients', 'projects', 'documents', 'invoices', 'payments', 'activity'])
    go('#clients')
    showMessage('Client deleted')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('client-message-form')?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const clientId = document.getElementById('client-profile-form')?.dataset.clientId
  if (!clientId) return
  const btn = form.querySelector('button[type="submit"]')
  btn.disabled = true
  try {
    await api(`/api/clients/${clientId}/messages`, {
      method: 'POST',
      body: {
        message: form.elements.message.value.trim(),
        project_id: form.elements.project_id.value ? Number(form.elements.project_id.value) : null,
      },
    })
    form.elements.message.value = ''
    const data = await api(`/api/clients/${clientId}/messages`)
    renderClientMessages(data.messages || [])
    showMessage('Reply sent')
  } catch (err) {
    showMessage(err.message, true)
  } finally {
    btn.disabled = false
  }
})

document.getElementById('client-portal-invite')?.addEventListener('click', async () => {
  const form = document.getElementById('client-profile-form')
  const statusEl = document.getElementById('client-invite-status')
  const clientId = form?.dataset.clientId
  if (!clientId) return
  const button = document.getElementById('client-portal-invite')
  button.disabled = true
  if (statusEl) {
    statusEl.classList.add('hidden')
    statusEl.classList.remove('error-text', 'success-text')
  }
  try {
    const result = await api(`/api/clients/${clientId}/invite`, { method: 'POST', body: {} })
    if (statusEl) {
      statusEl.textContent = result.message || 'Invite sent.'
      statusEl.classList.remove('hidden')
      statusEl.classList.add('success-text')
    }
    showMessage(result.message || 'Portal invite sent')
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = err.message || 'Invite failed'
      statusEl.classList.remove('hidden')
      statusEl.classList.add('error-text')
    }
    showMessage(err.message, true)
  } finally {
    button.disabled = false
  }
})

document.getElementById('client-profile-close').addEventListener('click', () => go('#clients'))
document.getElementById('project-back').addEventListener('click', () => go('#projects'))

document.getElementById('project-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    const result = await api('/api/projects', {
      method: 'POST',
      body: {
        client_id: Number(form.elements.client_id.value),
        title: form.elements.title.value.trim(),
        project_type: form.elements.project_type.value.trim(),
        status: form.elements.status.value,
        due_date: form.elements.due_date.value,
        tier: form.elements.tier.value.trim(),
        quoted_price: formatPrice(form.elements.quoted_price.value),
        notes: form.elements.notes.value.trim(),
      },
    })
    form.reset()
    await refreshPartial(['projects', 'clients', 'activity'])
    showMessage('Project created')
    if (result.project?.id) go(`#projects/${result.project.id}`)
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('detail-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const id = Number(form.dataset.projectId)
  try {
    await api(`/api/projects/${id}`, {
      method: 'PATCH',
      body: {
        title: form.elements.title.value.trim(),
        client_id: Number(form.elements.client_id.value),
        project_type: form.elements.project_type.value.trim(),
        status: form.elements.status.value,
        due_date: form.elements.due_date.value,
        tier: form.elements.tier.value.trim(),
        quoted_price: formatPrice(form.elements.quoted_price.value),
        website_url: form.elements.website_url.value.trim(),
        repo_url: form.elements.repo_url.value.trim(),
        design_notes: form.elements.design_notes.value,
        payment_info: form.elements.payment_info.value,
        notes: form.elements.notes.value,
        feedback: form.elements.feedback.value,
      },
    })
    await refreshPartial(['projects', 'activity'])
    await openProject(id)
    showMessage('Project updated')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('project-stages').addEventListener('change', async (event) => {
  const select = event.target.closest('select[data-stage-id]')
  if (!select || !state.projectDetail) return
  const stages = (state.projectDetail.project.stages || []).map((stage) =>
    stage.id === select.dataset.stageId ? { ...stage, status: select.value } : stage
  )
  try {
    await saveStages(stages)
    showMessage('Stage updated')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('project-stages').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-stage-remove]')
  if (!button || !state.projectDetail) return
  const stages = (state.projectDetail.project.stages || []).filter(
    (stage) => stage.id !== button.dataset.stageRemove
  )
  try {
    await saveStages(stages)
    showMessage('Stage removed')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('stage-add-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const label = form.elements.label.value.trim()
  if (!label || !state.projectDetail) return
  const stages = [
    ...(state.projectDetail.project.stages || []),
    { id: `stage-${Date.now()}`, label, status: 'pending' },
  ]
  try {
    await saveStages(stages)
    form.reset()
    showMessage('Stage added')
  } catch (err) {
    showMessage(err.message, true)
  }
})

function rememberTask(task) {
  const project = state.projects.find((item) => item.id === task.project_id)
  const stored = {
    ...task,
    project_title: project?.title || task.project_title || null,
  }
  state.tasks = [stored, ...state.tasks.filter((item) => item.id !== stored.id)]
  if (state.projectDetail && stored.project_id === state.projectDetail.project.id) {
    const current = state.projectDetail.tasks || []
    state.projectDetail.tasks = [stored, ...current.filter((item) => item.id !== stored.id)]
  }
  refreshTaskViews()
}

document.getElementById('project-task-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const projectId = state.selectedProjectId
  try {
    const result = await api('/api/tasks', {
      method: 'POST',
      body: {
        title: form.elements.title.value.trim(),
        project_id: projectId,
        due_date: form.elements.due_date.value,
      },
    })
    form.reset()
    rememberTask(result.task)
    showMessage('Task added')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('task-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    const result = await api('/api/tasks', {
      method: 'POST',
      body: {
        title: form.elements.title.value.trim(),
        project_id: form.elements.project_id.value ? Number(form.elements.project_id.value) : null,
        due_date: form.elements.due_date.value,
      },
    })
    form.reset()
    rememberTask(result.task)
    showMessage('Task created')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.addEventListener('change', async (event) => {
  const toggle = event.target.closest('[data-task-toggle]')
  if (!toggle) return
  const id = Number(toggle.dataset.taskToggle)
  const previous = state.tasks.find((task) => task.id === id)
  const nextStatus = toggle.checked ? 'done' : 'open'
  if (previous) {
    previous.status = nextStatus
    if (state.projectDetail?.tasks) {
      const detailTask = state.projectDetail.tasks.find((task) => task.id === id)
      if (detailTask) detailTask.status = nextStatus
    }
    refreshTaskViews()
  }
  try {
    const result = await api(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: { status: nextStatus },
    })
    rememberTask({ ...previous, ...result.task })
  } catch (err) {
    if (previous) previous.status = nextStatus === 'done' ? 'open' : 'done'
    refreshTaskViews()
    showMessage(err.message, true)
  }
})

document.addEventListener('click', async (event) => {
  const del = event.target.closest('[data-task-delete]')
  if (!del) return
  const id = Number(del.dataset.taskDelete)
  const previous = state.tasks
  state.tasks = state.tasks.filter((task) => task.id !== id)
  if (state.projectDetail?.tasks) {
    state.projectDetail.tasks = state.projectDetail.tasks.filter((task) => task.id !== id)
  }
  refreshTaskViews()
  try {
    await api(`/api/tasks/${id}`, { method: 'DELETE' })
    showMessage('Task deleted')
  } catch (err) {
    state.tasks = previous
    refreshTaskViews()
    showMessage(err.message, true)
  }
})


document.getElementById('project-search').addEventListener('input', (event) => {
  state.projectQuery = event.target.value
  renderProjects()
})

document.getElementById('client-search').addEventListener('input', (event) => {
  state.clientQuery = event.target.value
  renderClients()
})

document.addEventListener('change', (event) => {
  const box = event.target.closest('[data-file-check]')
  if (!box) return
  const id = Number(box.dataset.fileCheck)
  if (box.checked) selectedFileIds.add(id)
  else selectedFileIds.delete(id)
})

document.getElementById('cal-title').addEventListener('click', (event) => {
  if (!event.target.closest('[data-cal-open]')) return
  state.calPopOpen = !state.calPopOpen
  state.calView = 'months'
  renderCalendar()
})

document.getElementById('cal-pop').addEventListener('click', (event) => {
  if (event.target.closest('[data-cal-months]')) {
    state.calView = 'months'
    renderCalendar()
    return
  }
  if (event.target.closest('[data-cal-years]')) {
    state.calYearStart = state.calYear - (state.calYear % 12)
    state.calView = 'years'
    renderCalendar()
    return
  }
  const monthBtn = event.target.closest('[data-cal-month]')
  if (monthBtn) {
    state.calMonth = Number(monthBtn.dataset.calMonth)
    state.calView = 'days'
    state.calPopOpen = false
    renderCalendar()
    return
  }
  const yearBtn = event.target.closest('[data-cal-year]')
  if (yearBtn) {
    state.calYear = Number(yearBtn.dataset.calYear)
    state.calView = 'months'
    renderCalendar()
    return
  }
  const shift = event.target.closest('[data-year-shift]')
  if (shift) {
    state.calYearStart += Number(shift.dataset.yearShift)
    renderCalendar()
  }
})

document.addEventListener('click', (event) => {
  if (!state.calPopOpen) return
  if (!event.target.isConnected) return
  if (event.target.closest('.cal-title-wrap')) return
  state.calPopOpen = false
  renderCalPop()
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.calPopOpen) {
    state.calPopOpen = false
    renderCalPop()
  }
})

document.getElementById('document-type-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    const result = await api('/api/document-types', {
      method: 'POST',
      body: { label: form.elements.label.value.trim() },
    })
    if (result.type) state.documentTypes = [...state.documentTypes, result.type]
    form.reset()
    renderDocumentTypes()
    renderDocuments()
    showMessage('File type added')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.addEventListener('click', async (event) => {
  const saveType = event.target.closest('[data-type-save]')
  if (saveType) {
    const id = Number(saveType.dataset.typeSave)
    const input = document.querySelector(`[data-type-label="${id}"]`)
    try {
      const result = await api(`/api/document-types/${id}`, {
        method: 'PATCH',
        body: { label: input.value.trim() },
      })
      state.documentTypes = state.documentTypes.map((type) => (type.id === id ? result.type : type))
      renderDocumentTypes()
      renderDocuments()
      if (state.projectDetail) renderProjectDetail(state.projectDetail)
      showMessage('File type saved')
    } catch (err) {
      showMessage(err.message, true)
    }
    return
  }

  const deleteType = event.target.closest('[data-type-delete]')
  if (deleteType) {
    const id = Number(deleteType.dataset.typeDelete)
    const type = state.documentTypes.find((item) => item.id === id)
    const inUse = state.documents.some((doc) => (doc.category || 'project') === type?.slug)
    if (inUse) {
      showMessage('Remove the files in this type before deleting it.', true)
      return
    }
    try {
      await api(`/api/document-types/${id}`, { method: 'DELETE' })
      state.documentTypes = state.documentTypes.filter((item) => item.id !== id)
      if (state.documentType === type?.slug) state.documentType = ''
      renderDocumentTypes()
      renderDocuments()
      showMessage('File type removed')
    } catch (err) {
      showMessage(err.message, true)
    }
    return
  }

  const downloadAll = event.target.closest('[data-download-all]')
  if (downloadAll) {
    const projectId = downloadAll.dataset.downloadAll
    const docs = projectVisibleDocs(projectId)
    const title = docs[0]?.project_title || 'project'
    try {
      await downloadDocuments(docs, `${title.replace(/[^\w.-]+/g, '-')}-files.zip`)
    } catch (err) {
      showMessage(err.message, true)
    }
    return
  }

  const downloadSelected = event.target.closest('[data-download-selected]')
  if (downloadSelected) {
    const projectId = downloadSelected.dataset.downloadSelected
    const docs = projectVisibleDocs(projectId).filter((doc) => selectedFileIds.has(doc.id))
    const title = docs[0]?.project_title || 'project'
    try {
      await downloadDocuments(docs, `${title.replace(/[^\w.-]+/g, '-')}-selected.zip`)
    } catch (err) {
      showMessage(err.message, true)
    }
    return
  }

  const deleteFile = event.target.closest('[data-file-delete]')
  if (!deleteFile) return
  const id = Number(deleteFile.dataset.fileDelete)
  try {
    await api(`/api/documents/${id}`, { method: 'DELETE' })
    selectedFileIds.delete(id)
    state.documents = state.documents.filter((doc) => doc.id !== id)
    if (state.projectDetail?.documents) {
      state.projectDetail.documents = state.projectDetail.documents.filter((doc) => doc.id !== id)
    }
    renderDocuments()
    showMessage('File removed')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('cal-today').addEventListener('click', () => {
  const now = new Date()
  state.calYear = now.getFullYear()
  state.calMonth = now.getMonth()
  state.calView = 'days'
  state.calPopOpen = false
  renderCalendar()
})

document.getElementById('cal-prev').addEventListener('click', () => {
  state.calMonth -= 1
  if (state.calMonth < 0) {
    state.calMonth = 11
    state.calYear -= 1
  }
  renderCalendar()
})

document.getElementById('cal-next').addEventListener('click', () => {
  state.calMonth += 1
  if (state.calMonth > 11) {
    state.calMonth = 0
    state.calYear += 1
  }
  renderCalendar()
})

document.getElementById('document-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  setUploading(form, true)
  try {
    await uploadFile(
      Number(form.elements.project_id.value),
      form.elements.file.files[0],
      form.elements.category.value
    )
    form.reset()
    showMessage('Document uploaded')
  } catch (err) {
    showMessage(err.message, true)
  } finally {
    setUploading(form, false)
  }
})

document.getElementById('project-upload-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const projectId = state.selectedProjectId
  setUploading(form, true)
  try {
    const uploaded = await uploadFile(projectId, form.elements.file.files[0], form.elements.category.value)
    form.reset()
    if (uploaded && state.projectDetail) {
      state.projectDetail.documents = [uploaded, ...(state.projectDetail.documents || [])]
      renderProjectDetail(state.projectDetail)
    }
    showMessage('File uploaded')
  } catch (err) {
    showMessage(err.message, true)
  } finally {
    setUploading(form, false)
  }
})

document.getElementById('enquiry-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  try {
    const result = await api('/api/enquiries', {
      method: 'POST',
      body: {
        name: form.elements.name.value.trim(),
        company: form.elements.company.value.trim(),
        email: form.elements.email.value.trim(),
        phone: form.elements.phone.value.trim(),
        message: form.elements.message.value.trim(),
      },
    })
    form.reset()
    if (result.enquiry) state.enquiries = [result.enquiry, ...state.enquiries]
    renderEnquiries()
    showMessage('Enquiry saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('enquiry-edit-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const id = Number(form.dataset.enquiryId)
  try {
    await api(`/api/enquiries/${id}`, {
      method: 'PATCH',
      body: {
        name: form.elements.name.value.trim(),
        company: form.elements.company.value.trim(),
        email: form.elements.email.value.trim(),
        phone: form.elements.phone.value.trim(),
        status: form.elements.status.value,
        message: form.elements.message.value,
      },
    })
    await refreshAll()
    openEnquiry(id)
    showMessage('Enquiry saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('enquiry-close').addEventListener('click', () => {
  document.getElementById('enquiry-detail').classList.add('hidden')
  go('#enquiries')
})

document.getElementById('enquiry-delete').addEventListener('click', async () => {
  const id = Number(document.getElementById('enquiry-edit-form').dataset.enquiryId)
  try {
    await api(`/api/enquiries/${id}`, { method: 'DELETE' })
    document.getElementById('enquiry-detail').classList.add('hidden')
    await refreshAll()
    go('#enquiries')
    showMessage('Enquiry deleted')
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('enquiry-to-client').addEventListener('click', async () => {
  const form = document.getElementById('enquiry-edit-form')
  try {
    const result = await api('/api/clients', {
      method: 'POST',
      body: {
        name: form.elements.name.value.trim(),
        company: form.elements.company.value.trim(),
        email: form.elements.email.value.trim(),
        phone: form.elements.phone.value.trim(),
        notes: form.elements.message.value,
      },
    })
    await api(`/api/enquiries/${form.dataset.enquiryId}`, {
      method: 'PATCH',
      body: { status: 'contacted' },
    })
    const label = result.client?.company || result.client?.name || 'Client'
    await refreshPartial(['clients', 'enquiries', 'activity'])
    showMessage(`${label} created from enquiry — invite them to the portal when ready.`)
    if (result.client?.id) go(`#clients/${result.client.id}`)
    return
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('settings-form').addEventListener('submit', (event) => {
  event.preventDefault()
  const theme = document.getElementById('theme-select').value === 'light' ? 'light' : 'dark'
  localStorage.setItem('theme', theme)
  document.documentElement.setAttribute('data-theme', theme)
  showMessage('Settings saved')
})

window.addEventListener('hashchange', () => {
  applyRoute().catch((err) => showMessage(err.message, true))
})
