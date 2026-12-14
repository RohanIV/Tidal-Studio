import { api, logoutUser, requireAppSession, showLocalPreviewBanner } from './auth.js'
import { downloadInvoicePdf } from './invoice-pdf.js'

const BUILT = new Set(['home', 'projects', 'project', 'files', 'invoices', 'payments', 'proposals', 'proposal', 'messages'])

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

const STAGE_LABELS = {
  complete: 'Complete',
  in_progress: 'In progress',
  pending: 'Pending',
}

const PROPOSAL_STATUS_LABELS = {
  sent: 'Awaiting your response',
  accepted: 'Accepted',
  declined: 'Declined',
  revision_requested: 'Changes requested',
  signed: 'Signed',
}

const INVOICE_STATUS_LABELS = {
  sent: 'Sent',
  overdue: 'Overdue',
  paid: 'Paid',
}

const PAYMENT_METHOD_LABELS = {
  bank: 'Bank transfer',
  card: 'Card',
  cash: 'Cash',
}

const state = {
  me: null,
  projects: [],
  projectDetail: null,
  selectedProjectId: null,
  documents: [],
  invoices: [],
  payments: [],
  proposals: [],
  selectedProposalId: null,
  messages: [],
}

const NOTIF_SEEN_KEY = 'tidalPortalNotificationsSeen'

let messageTimer = 0
let notifPanelOpen = false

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

function formatMoney(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '£0.00'
  return amount.toLocaleString('en-GB', { style: 'currency', currency: 'GBP' })
}

function todayKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

function dateKey(value) {
  if (!value) return ''
  if (value instanceof Date) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`
  }
  const text = String(value)
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  return text
}

function invoiceDisplayStatus(invoice) {
  if (invoice.status === 'sent' && dateKey(invoice.due_date) && dateKey(invoice.due_date) < todayKey()) return 'overdue'
  return invoice.status
}

function projectProgress(project) {
  const stages = Array.isArray(project.stages) ? project.stages : []
  if (stages.length) {
    return Math.round((stages.filter((stage) => stage.status === 'complete').length / stages.length) * 100)
  }
  return Number(project.progress) || 0
}

function getNotificationSeen() {
  try {
    return JSON.parse(localStorage.getItem(NOTIF_SEEN_KEY) || '{}')
  } catch {
    return {}
  }
}

function markNotificationSeen(id) {
  if (!id) return
  const seen = getNotificationSeen()
  seen[id] = Date.now()
  localStorage.setItem(NOTIF_SEEN_KEY, JSON.stringify(seen))
  updateNotificationsUi()
}

function markNotificationsSeenForNav(nav) {
  const items = buildPortalNotifications()
  for (const item of items) {
    if (item.nav === nav) markNotificationSeen(item.id)
  }
}

function buildPortalNotifications() {
  const seen = getNotificationSeen()
  const items = []

  for (const proposal of state.proposals) {
    if (proposal.kind !== 'proposal' || proposal.status !== 'sent') continue
    const id = `proposal-${proposal.id}`
    if (seen[id]) continue
    items.push({
      id,
      nav: 'proposals',
      hash: `#proposals/${proposal.id}`,
      title: 'Proposal needs your response',
      body: proposal.title || 'Open your proposal',
    })
  }

  for (const invoice of state.invoices) {
    const display = invoiceDisplayStatus(invoice)
    if (display !== 'overdue' && display !== 'sent') continue
    const id = `invoice-${invoice.id}`
    if (seen[id]) continue
    items.push({
      id,
      nav: 'invoices',
      hash: '#invoices',
      title: display === 'overdue' ? 'Invoice overdue' : 'Invoice waiting',
      body: invoice.number ? `${invoice.number} · ${formatMoney(invoice.amount)}` : formatMoney(invoice.amount),
    })
  }

  for (const message of state.messages) {
    if (message.author_role !== 'admin') continue
    const id = `message-${message.id}`
    if (seen[id]) continue
    items.push({
      id,
      nav: 'messages',
      hash: '#messages',
      title: 'Message from Tidal Studio',
      body: message.body?.slice(0, 100) || 'Open messages',
    })
  }

  return items
}

function updateNotificationsUi() {
  const items = buildPortalNotifications()
  const countEl = document.getElementById('notif-count')
  if (countEl) {
    countEl.textContent = items.length > 9 ? '9+' : String(items.length)
    countEl.classList.toggle('hidden', items.length === 0)
  }

  const listEl = document.getElementById('notif-list')
  const emptyEl = document.getElementById('notif-empty')
  if (listEl) {
    listEl.innerHTML = items.length
      ? items
          .map(
            (item) => `
        <li>
          <button type="button" data-notif-id="${escapeHtml(item.id)}" data-notif-hash="${escapeHtml(item.hash)}">
            <span class="notif-list__title">${escapeHtml(item.title)}</span>
            <span class="notif-list__body">${escapeHtml(item.body)}</span>
          </button>
        </li>`
          )
          .join('')
      : ''
  }
  emptyEl?.classList.toggle('hidden', items.length > 0)

  const navCounts = { proposals: 0, invoices: 0, messages: 0 }
  for (const item of items) {
    if (navCounts[item.nav] != null) navCounts[item.nav] += 1
  }
  document.querySelectorAll('[data-nav-badge]').forEach((badge) => {
    const nav = badge.dataset.navBadge
    const count = navCounts[nav] || 0
    badge.textContent = count > 9 ? '9+' : String(count)
    badge.classList.toggle('hidden', count === 0)
  })
}

function setNotifPanelOpen(open) {
  notifPanelOpen = open
  const panel = document.getElementById('notif-panel')
  const btn = document.getElementById('notif-btn')
  panel?.classList.toggle('hidden', !open)
  btn?.setAttribute('aria-expanded', String(open))
}

function setProposalRespondMode(mode) {
  const declineWrap = document.getElementById('decline-wrap')
  const changesWrap = document.getElementById('changes-wrap')
  const primary = document.getElementById('proposal-primary-actions')
  const hint = document.getElementById('proposal-actions-hint')
  const busy = mode === 'decline' || mode === 'changes'
  primary?.classList.toggle('hidden', busy)
  hint?.classList.toggle('hidden', busy)
  if (mode !== 'decline') declineWrap?.classList.add('hidden')
  if (mode !== 'changes') changesWrap?.classList.add('hidden')
}

function showMessage(text, isError = false) {
  const el = document.getElementById('app-message')
  if (!el) return
  el.textContent = text
  el.classList.toggle('error-text', isError)
  el.setAttribute('role', isError ? 'alert' : 'status')
  el.classList.remove('hidden')
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => el.classList.add('hidden'), isError ? 12000 : 3000)
}

function parseRoute() {
  const raw = (location.hash || '#home').slice(1)
  const [view, idPart] = raw.split('/')
  const id = idPart ? Number(idPart) : null
  return { view: view || 'home', id: Number.isFinite(id) ? id : null }
}

function setActiveNav(view) {
  const navView = view === 'project' ? 'projects' : view === 'proposal' ? 'proposals' : view
  document.querySelectorAll('.dash-nav a').forEach((link) => {
    link.classList.toggle('is-active', link.dataset.nav === navView)
  })
}

function showView(name) {
  const viewName = name === 'project' ? 'projects' : name === 'proposal' ? 'proposals' : name
  document.querySelectorAll('.view').forEach((section) => {
    section.classList.toggle('hidden', section.dataset.view !== viewName)
  })
}

function setSidebarOpen(open) {
  document.getElementById('sidebar').classList.toggle('is-open', open)
  document.getElementById('menu-btn').setAttribute('aria-expanded', String(open))
}

function activeProjects() {
  return state.projects.filter((project) => !['delivered', 'archived'].includes(project.status))
}

function nextProjectHint() {
  const candidates = activeProjects()
    .slice()
    .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')))
  const next = candidates[0]
  if (!next) return 'No active projects right now — your designer will update you soon.'
  const due = next.due_date ? ` Due ${dateKey(next.due_date)}.` : ''
  return `Next up: ${next.title} (${formatStatus(next.status)}).${due}`
}

function renderHome() {
  const active = activeProjects()
  document.getElementById('stat-projects').textContent = String(active.length)
  const openInvoices = state.invoices.filter((invoice) => invoice.status === 'sent')
  document.getElementById('stat-invoices').textContent = String(openInvoices.length)
  const waiting = state.proposals.filter(
    (item) => item.kind === 'proposal' && (item.status === 'sent' || item.status === 'revision_requested')
  )
  document.getElementById('stat-proposals').textContent = String(waiting.length)
  document.getElementById('home-next').textContent = nextProjectHint()

  const list = document.getElementById('home-projects')
  list.innerHTML = active.length
    ? active
        .slice(0, 5)
        .map((project) => {
          const progress = projectProgress(project)
          return `
          <article class="progress-item portal-up-next-item">
            <button type="button" class="linkish" data-open-project="${project.id}">${escapeHtml(project.title)}</button>
            <div class="progress-item__meta">
              <span class="badge">${escapeHtml(formatStatus(project.status))}</span>
              <span class="muted">${progress}% complete</span>
            </div>
          </article>`
        })
        .join('')
    : '<p class="empty">No active projects yet.</p>'
}

function renderProjects() {
  const body = document.getElementById('projects-body')
  const items = state.projects
  body.innerHTML = items.length
    ? items
        .map((project) => {
          const progress = projectProgress(project)
          return `
          <tr data-project-id="${project.id}" class="is-clickable" data-open-project="${project.id}" tabindex="0" role="button">
            <td data-label="Project"><button type="button" class="linkish" data-open-project="${project.id}">${escapeHtml(project.title)}</button></td>
            <td data-label="Status"><span class="badge">${escapeHtml(formatStatus(project.status))}</span></td>
            <td data-label="Due">${project.due_date ? escapeHtml(dateKey(project.due_date)) : '—'}</td>
            <td data-label="Progress">${progress}%</td>
          </tr>`
        })
        .join('')
    : '<tr><td colspan="4" class="muted">No projects assigned yet.</td></tr>'
}

function renderProjectDetail(data) {
  const project = data.project
  state.projectDetail = data
  state.selectedProjectId = project.id
  document.getElementById('projects-list-wrap').classList.add('hidden')
  document.getElementById('project-detail').classList.remove('hidden')
  document.getElementById('project-detail-title').textContent = project.title
  document.getElementById('project-detail-meta').textContent = `${project.project_type || 'Project'} · ${formatStatus(project.status)}`

  const progress = projectProgress(project)
  document.getElementById('project-progress-label').textContent = `${progress}%`
  const bar = document.getElementById('project-progress-bar')
  bar.style.width = `${progress}%`

  const stages = Array.isArray(project.stages) ? project.stages : []
  document.getElementById('project-stages').innerHTML = stages.length
    ? stages
        .map(
          (stage) => `
      <li>
        <span class="stage-dot is-${escapeHtml(stage.status)}"></span>
        <span>${escapeHtml(stage.label)}</span>
        <span class="muted">${escapeHtml(STAGE_LABELS[stage.status] || stage.status)}</span>
      </li>`
        )
        .join('')
    : '<li class="empty">Stages will appear here as work progresses.</li>'

  const websiteWrap = document.getElementById('project-website-wrap')
  const websiteLink = document.getElementById('project-website')
  if (project.website_url) {
    websiteWrap.classList.remove('hidden')
    websiteLink.href = project.website_url
    websiteLink.textContent = project.website_url
  } else {
    websiteWrap.classList.add('hidden')
  }

  document.getElementById('project-design-notes').textContent = project.design_notes?.trim() || '—'

  const tasks = data.tasks || []
  document.getElementById('project-tasks').innerHTML = tasks.length
    ? tasks
        .map(
          (task) => `<li>${escapeHtml(task.title)}${task.due_date ? ` · due ${escapeHtml(dateKey(task.due_date))}` : ''}</li>`
        )
        .join('')
    : '<li class="empty">No upcoming tasks listed.</li>'

  const feedbackForm = document.getElementById('feedback-form')
  feedbackForm.dataset.projectId = String(project.id)
  feedbackForm.elements.feedback.value = project.feedback || ''

  const files = data.documents || []
  document.getElementById('project-files').innerHTML = files.length
    ? files
        .map(
          (doc) => `
        <li>
          <div><strong>${escapeHtml(doc.filename)}</strong><div class="muted">${Math.round((doc.byte_size || 0) / 1024)} KB</div></div>
          <a href="/api/documents/${doc.id}/download">Download</a>
        </li>`
        )
        .join('')
    : '<li class="empty">No files on this project yet.</li>'
}

function fillUploadProjects() {
  const select = document.getElementById('upload-project')
  select.innerHTML =
    '<option value="">Select project</option>' +
    state.projects.map((project) => `<option value="${project.id}">${escapeHtml(project.title)}</option>`).join('')
}

function renderFiles() {
  fillUploadProjects()
  const list = document.getElementById('files-list')
  const docs = state.documents
  list.innerHTML = docs.length
    ? docs
        .map(
          (doc) => `
        <li>
          <div>
            <strong>${escapeHtml(doc.filename)}</strong>
            <div class="muted">${escapeHtml(doc.project_title || '')} · ${Math.round((doc.byte_size || 0) / 1024)} KB</div>
          </div>
          <a href="/api/documents/${doc.id}/download">Download</a>
        </li>`
        )
        .join('')
    : '<li class="empty">You have not uploaded any files yet.</li>'
}

function renderInvoices() {
  const body = document.getElementById('invoices-body')
  body.innerHTML = state.invoices.length
    ? state.invoices
        .map((invoice) => {
          const status = invoiceDisplayStatus(invoice)
          return `
          <tr>
            <td data-label="Number">${escapeHtml(invoice.number)}</td>
            <td data-label="Project">${escapeHtml(invoice.project_title || '—')}</td>
            <td data-label="Amount">${escapeHtml(formatMoney(invoice.amount))}</td>
            <td data-label="Status"><span class="badge badge--invoice-${escapeHtml(status)}">${escapeHtml(INVOICE_STATUS_LABELS[status] || status)}</span></td>
            <td data-label="Due">${invoice.due_date ? escapeHtml(dateKey(invoice.due_date)) : '—'}</td>
            <td data-label=""><button type="button" class="text-link" data-invoice-pdf="${invoice.id}">PDF</button></td>
          </tr>`
        })
        .join('')
    : '<tr><td colspan="6" class="muted">No invoices yet.</td></tr>'
}

function renderPayments() {
  const body = document.getElementById('payments-body')
  body.innerHTML = state.payments.length
    ? state.payments
        .map(
          (payment) => `
          <tr>
            <td data-label="Date">${escapeHtml(dateKey(payment.paid_on))}</td>
            <td data-label="Amount">${escapeHtml(formatMoney(payment.amount))}</td>
            <td data-label="Method">${escapeHtml(PAYMENT_METHOD_LABELS[payment.method] || payment.method)}</td>
            <td data-label="Project">${escapeHtml(payment.project_title || '—')}</td>
            <td data-label="Invoice">${escapeHtml(payment.invoice_number || '—')}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="5" class="muted">No payments recorded yet.</td></tr>'
}

function proposalStatusLabel(item) {
  if (item.kind === 'contract') return item.status === 'signed' ? 'Signed' : 'Contract sent'
  return PROPOSAL_STATUS_LABELS[item.status] || item.status
}

function renderProposals() {
  const body = document.getElementById('proposals-body')
  body.innerHTML = state.proposals.length
    ? state.proposals
        .map(
          (item) => `
          <tr data-proposal-id="${item.id}" class="is-clickable" data-open-proposal="${item.id}" tabindex="0" role="button">
            <td data-label="Title"><button type="button" class="linkish" data-open-proposal="${item.id}">${escapeHtml(item.title)}</button></td>
            <td data-label="Project">${escapeHtml(item.project_title || '—')}</td>
            <td data-label="Amount">${item.amount != null ? escapeHtml(formatMoney(item.amount)) : '—'}</td>
            <td data-label="Status">${escapeHtml(proposalStatusLabel(item))}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="4" class="muted">No proposals to show.</td></tr>'
}

async function openProposal(id) {
  let item = state.proposals.find((row) => Number(row.id) === Number(id))
  if (!item) {
    await refreshPortal()
    item = state.proposals.find((row) => Number(row.id) === Number(id))
  }
  if (!item) {
    showMessage('Proposal not found or no longer available.', true)
    go('#proposals')
    return
  }
  state.selectedProposalId = item.id
  document.getElementById('proposals-list-wrap').classList.add('hidden')
  document.getElementById('proposal-detail').classList.remove('hidden')
  document.getElementById('proposal-detail-title').textContent = item.title
  document.getElementById('proposal-meta').textContent = `${item.project_title || 'No project'} · ${proposalStatusLabel(item)}`
  document.getElementById('proposal-scope').textContent = item.scope?.trim() || '—'
  document.getElementById('proposal-amount').textContent =
    item.amount != null ? `Amount: ${formatMoney(item.amount)}` : ''

  const canRespond = item.kind === 'proposal' && (item.status === 'sent' || item.status === 'revision_requested')
  document.getElementById('proposal-actions').classList.toggle('hidden', !canRespond)
  setProposalRespondMode(null)
  document.getElementById('decline-reason').value = ''
  document.getElementById('changes-message').value = ''

  const note = document.getElementById('proposal-response-note')
  if (item.status === 'accepted') {
    note.textContent = item.completed_on ? `Accepted on ${dateKey(item.completed_on)}.` : 'You accepted this proposal.'
    note.classList.remove('hidden')
  } else if (item.status === 'declined') {
    note.textContent = item.decline_reason ? `Declined: ${item.decline_reason}` : 'You declined this proposal.'
    note.classList.remove('hidden')
  } else if (item.status === 'revision_requested') {
    note.textContent = item.client_message ? `Changes requested: ${item.client_message}` : 'You requested changes.'
    note.classList.remove('hidden')
  } else {
    note.classList.add('hidden')
    note.textContent = ''
  }
}

async function openProject(id) {
  const data = await api(`/api/projects/${id}`)
  renderProjectDetail(data)
  renderProjects()
}

async function refreshPortal() {
  const loads = await Promise.allSettled([
    api('/api/projects'),
    api('/api/documents'),
    api('/api/invoices'),
    api('/api/payments'),
    api('/api/portal/proposals'),
    api('/api/portal/messages'),
  ])
  const [projectsRes, docsRes, invoicesRes, paymentsRes, proposalsRes, messagesRes] = loads
  state.projects = projectsRes.status === 'fulfilled' ? projectsRes.value.projects || [] : []
  state.documents = docsRes.status === 'fulfilled' ? docsRes.value.documents || [] : []
  state.invoices = invoicesRes.status === 'fulfilled' ? invoicesRes.value.invoices || [] : []
  state.payments = paymentsRes.status === 'fulfilled' ? paymentsRes.value.payments || [] : []
  state.proposals = proposalsRes.status === 'fulfilled' ? proposalsRes.value.proposals || [] : []
  state.messages = messagesRes.status === 'fulfilled' ? messagesRes.value.messages || [] : []
}

function formatMessageTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

function fillMessageProjects() {
  const select = document.getElementById('message-project')
  if (!select) return
  select.innerHTML =
    '<option value="">General</option>' +
    state.projects.map((p) => `<option value="${p.id}">${escapeHtml(p.title)}</option>`).join('')
}

function renderMessages() {
  fillMessageProjects()
  const thread = document.getElementById('message-thread')
  const empty = document.getElementById('messages-empty')
  if (!thread) return
  const items = state.messages
  empty?.classList.toggle('hidden', items.length > 0)
  thread.innerHTML = items.length
    ? items
        .map((msg) => {
          const who = msg.author_role === 'admin' ? msg.author_label || 'Tidal Studio' : 'You'
          const project = msg.project_title ? ` · ${msg.project_title}` : ''
          return `
          <article class="message-bubble ${msg.author_role === 'client' ? 'is-you' : 'is-admin'}">
            <div class="message-bubble__meta">${escapeHtml(who)}${escapeHtml(project)} · ${escapeHtml(formatMessageTime(msg.created_at))}</div>
            <p class="pre-wrap">${escapeHtml(msg.body)}</p>
          </article>`
        })
        .join('')
    : ''
  if (items.length) thread.scrollTop = thread.scrollHeight
}

function renderAll() {
  renderHome()
  renderProjects()
  renderFiles()
  renderInvoices()
  renderPayments()
  renderProposals()
  renderMessages()
  updateNotificationsUi()
}

async function applyRoute() {
  const route = parseRoute()
  setSidebarOpen(false)
  const safeView = BUILT.has(route.view) ? route.view : 'home'
  showView(safeView)
  setActiveNav(safeView)

  if (safeView === 'home') renderHome()

  if (safeView === 'projects') {
    if (route.id) {
      await openProject(route.id)
    } else {
      state.selectedProjectId = null
      state.projectDetail = null
      document.getElementById('project-detail').classList.add('hidden')
      document.getElementById('projects-list-wrap').classList.remove('hidden')
      renderProjects()
    }
  }

  if (safeView === 'files') renderFiles()

  if (safeView === 'invoices') {
    renderInvoices()
    markNotificationsSeenForNav('invoices')
  }
  if (safeView === 'payments') renderPayments()

  if (safeView === 'messages') {
    renderMessages()
    markNotificationsSeenForNav('messages')
  }

  if (safeView === 'proposals') {
    if (route.id) {
      await openProposal(route.id)
      const proposal = state.proposals.find((row) => Number(row.id) === Number(route.id))
      if (proposal?.status === 'sent') markNotificationSeen(`proposal-${route.id}`)
    } else {
      state.selectedProposalId = null
      document.getElementById('proposal-detail').classList.add('hidden')
      document.getElementById('proposals-list-wrap').classList.remove('hidden')
      renderProposals()
      markNotificationsSeenForNav('proposals')
    }
  }
}

function go(hash) {
  if (location.hash === hash) applyRoute().catch((err) => showMessage(err.message, true))
  else location.hash = hash
}

async function respondProposal(action, extra = {}) {
  const id = state.selectedProposalId
  if (!id) return
  await api(`/api/portal/proposals/${id}/respond`, {
    method: 'PATCH',
    body: { action, ...extra },
  })
  await refreshPortal()
  renderAll()
  openProposal(id)
  markNotificationSeen(`proposal-${id}`)
  showMessage('Response saved')
}

const session = await requireAppSession({ clientOnly: true })
if (!session) {
  throw new Error('redirecting')
}

state.me = session
showLocalPreviewBanner()
const clientName = session.client?.name || session.user?.name || session.user?.email || 'there'
document.getElementById('welcome-line').textContent = `Welcome back, ${clientName}`
document.getElementById('user-label').textContent = session.user?.email || clientName
if (session.isAdmin) document.getElementById('admin-link').classList.remove('hidden')

const denied = new URLSearchParams(location.search).get('denied')
if (denied === 'admin') {
  showMessage('This account uses the client portal. Open Admin only with an admin login.', true)
}

document.getElementById('menu-btn').addEventListener('click', () => {
  const open = !document.getElementById('sidebar').classList.contains('is-open')
  setSidebarOpen(open)
})

document.getElementById('logout-btn').addEventListener('click', async () => {
  await logoutUser()
  window.location.href = '/pages/login.html'
})

document.getElementById('project-back').addEventListener('click', () => go('#projects'))
document.getElementById('proposal-back').addEventListener('click', () => go('#proposals'))

document.getElementById('feedback-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const projectId = form.dataset.projectId
  try {
    await api(`/api/projects/${projectId}/feedback`, {
      method: 'PATCH',
      body: { feedback: form.elements.feedback.value.trim() },
    })
    showMessage('Feedback sent')
    if (state.selectedProjectId) await openProject(state.selectedProjectId)
  } catch (err) {
    showMessage(err.message, true)
  }
})

document.getElementById('upload-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const fileInput = form.elements.file
  const projectId = form.elements.project_id.value
  if (!fileInput.files?.[0] || !projectId) return
  const body = new FormData()
  body.append('file', fileInput.files[0])
  body.append('project_id', projectId)
  body.append('category', 'project')
  const submitBtn = form.querySelector('button[type="submit"]')
  submitBtn.disabled = true
  try {
    await api('/api/documents', { method: 'POST', body })
    form.reset()
    await refreshPortal()
    renderAll()
    showMessage('Upload complete')
  } catch (err) {
    showMessage(err.message || 'Upload failed', true)
  } finally {
    submitBtn.disabled = false
  }
})

document.body.addEventListener('click', async (event) => {
  if (event.target.closest('a')) return
  const proposalEl = event.target.closest('[data-open-proposal]')
  if (proposalEl?.dataset.openProposal) {
    go(`#proposals/${proposalEl.dataset.openProposal}`)
    return
  }
  const projectEl = event.target.closest('[data-open-project]')
  if (projectEl?.dataset.openProject) {
    go(`#projects/${projectEl.dataset.openProject}`)
    return
  }
  const pdfBtn = event.target.closest('[data-invoice-pdf]')
  if (pdfBtn) {
    const invoice = state.invoices.find((row) => String(row.id) === pdfBtn.dataset.invoicePdf)
    if (!invoice) return
    try {
      await downloadInvoicePdf(
        invoice,
        { name: state.me.client?.name || '', company: state.me.client?.company || '' },
        INVOICE_STATUS_LABELS[invoiceDisplayStatus(invoice)] || invoice.status,
        invoice.kind || 'Invoice',
        null
      )
    } catch (err) {
      showMessage(err.message, true)
    }
  }
})

document.getElementById('proposal-accept').addEventListener('click', () => {
  respondProposal('accept').catch((err) => showMessage(err.message, true))
})
document.getElementById('proposal-decline-btn').addEventListener('click', () => {
  setProposalRespondMode('decline')
})
document.getElementById('proposal-changes-btn').addEventListener('click', () => {
  setProposalRespondMode('changes')
})
document.getElementById('notif-btn')?.addEventListener('click', (event) => {
  event.stopPropagation()
  setNotifPanelOpen(!notifPanelOpen)
})
document.getElementById('notif-list')?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-notif-id]')
  if (!btn) return
  markNotificationSeen(btn.dataset.notifId)
  setNotifPanelOpen(false)
  go(btn.dataset.notifHash || '#home')
})
document.addEventListener('click', (event) => {
  if (!notifPanelOpen) return
  if (event.target.closest('.notif-wrap')) return
  setNotifPanelOpen(false)
})
document.getElementById('proposal-decline-submit').addEventListener('click', () => {
  respondProposal('decline', { reason: document.getElementById('decline-reason').value.trim() }).catch((err) =>
    showMessage(err.message, true)
  )
})
document.getElementById('proposal-changes-submit').addEventListener('click', () => {
  respondProposal('request_changes', { message: document.getElementById('changes-message').value.trim() }).catch(
    (err) => showMessage(err.message, true)
  )
})

document.getElementById('message-form')?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const text = form.elements.message.value.trim()
  const projectId = form.elements.project_id.value
  const submitBtn = form.querySelector('button[type="submit"]')
  submitBtn.disabled = true
  try {
    await api('/api/portal/messages', {
      method: 'POST',
      body: {
        message: text,
        project_id: projectId ? Number(projectId) : null,
      },
    })
    form.elements.message.value = ''
    await refreshPortal()
    renderMessages()
    showMessage('Message sent')
  } catch (err) {
    showMessage(err.message, true)
  } finally {
    submitBtn.disabled = false
  }
})

window.addEventListener('hashchange', () => {
  applyRoute().catch((err) => showMessage(err.message, true))
})

try {
  await refreshPortal()
  renderAll()
  await applyRoute()
} catch (err) {
  showMessage(err.message || 'Could not load portal data', true)
}