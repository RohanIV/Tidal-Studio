import { api, logoutUser, requireAppSession } from './auth.js'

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

const state = {
  clients: [],
  projects: [],
  documents: [],
  selectedClientId: null,
  selectedProjectId: null,
}

const els = {
  userLabel: document.getElementById('user-label'),
  logoutBtn: document.getElementById('logout-btn'),
  statClients: document.getElementById('stat-clients'),
  statActive: document.getElementById('stat-active'),
  statReview: document.getElementById('stat-review'),
  statFiles: document.getElementById('stat-files'),
  clientsBody: document.getElementById('clients-body'),
  projectsBody: document.getElementById('projects-body'),
  filesList: document.getElementById('files-list'),
  clientForm: document.getElementById('client-form'),
  projectForm: document.getElementById('project-form'),
  projectClientSelect: document.getElementById('project-client-id'),
  detail: document.getElementById('detail-panel'),
  detailTitle: document.getElementById('detail-title'),
  detailForm: document.getElementById('detail-form'),
  detailEmpty: document.getElementById('detail-empty'),
  inviteBtn: document.getElementById('invite-btn'),
  detailMessage: document.getElementById('detail-message'),
  clientNotesForm: document.getElementById('client-notes-form'),
}

function formatStatus(status) {
  return STATUS_LABELS[status] || status
}

function showMessage(text, isError = false) {
  els.detailMessage.textContent = text
  els.detailMessage.classList.toggle('error-text', isError)
  els.detailMessage.classList.toggle('success-text', !isError)
  els.detailMessage.classList.remove('hidden')
}

async function refreshAll() {
  const [clientsRes, projectsRes, docsRes] = await Promise.all([
    api('/api/clients'),
    api('/api/projects'),
    api('/api/documents'),
  ])

  state.clients = clientsRes.clients || []
  state.projects = projectsRes.projects || []
  state.documents = docsRes.documents || []

  renderStats()
  renderClients()
  renderProjects()
  renderFiles()
  fillClientSelect()

  if (state.selectedProjectId) {
    await openProject(state.selectedProjectId)
  } else if (state.selectedClientId) {
    await openClient(state.selectedClientId)
  }
}

function renderStats() {
  const active = state.projects.filter((p) => !['delivered', 'archived'].includes(p.status))
  const review = state.projects.filter((p) => ['review', 'revisions'].includes(p.status))
  els.statClients.textContent = String(state.clients.length)
  els.statActive.textContent = String(active.length)
  els.statReview.textContent = String(review.length)
  els.statFiles.textContent = String(state.documents.length)
}

function renderClients() {
  if (!state.clients.length) {
    els.clientsBody.innerHTML = '<tr><td colspan="4" class="muted">No clients yet.</td></tr>'
    return
  }

  els.clientsBody.innerHTML = state.clients
    .map(
      (c) => `
      <tr data-client-id="${c.id}" class="${state.selectedClientId === c.id ? 'is-selected' : ''}">
        <td>${escapeHtml(c.name)}</td>
        <td>${escapeHtml(c.email)}</td>
        <td>${c.active_project_count || 0}</td>
        <td>${c.identity_user_id ? 'Linked' : 'Not invited'}</td>
      </tr>`
    )
    .join('')
}

function renderProjects() {
  if (!state.projects.length) {
    els.projectsBody.innerHTML = '<tr><td colspan="4" class="muted">No projects yet.</td></tr>'
    return
  }

  els.projectsBody.innerHTML = state.projects
    .map(
      (p) => `
      <tr data-project-id="${p.id}" class="${state.selectedProjectId === p.id ? 'is-selected' : ''}">
        <td>${escapeHtml(p.title)}</td>
        <td>${escapeHtml(p.client_name || '')}</td>
        <td><span class="badge">${escapeHtml(formatStatus(p.status))}</span></td>
        <td>${escapeHtml(p.tier || '—')}</td>
      </tr>`
    )
    .join('')
}

function renderFiles() {
  if (!state.documents.length) {
    els.filesList.innerHTML = '<li class="empty">No uploads yet.</li>'
    return
  }

  els.filesList.innerHTML = state.documents
    .slice(0, 20)
    .map(
      (d) => `
      <li>
        <div>
          <strong>${escapeHtml(d.filename)}</strong>
          <div class="muted">${escapeHtml(d.client_name || '')} · ${escapeHtml(d.project_title || '')}</div>
        </div>
        <a href="/api/documents/${d.id}/download">Download</a>
      </li>`
    )
    .join('')
}

function fillClientSelect() {
  els.projectClientSelect.innerHTML =
    '<option value="">Select client</option>' +
    state.clients
      .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
      .join('')
}

async function openClient(id) {
  state.selectedClientId = id
  state.selectedProjectId = null
  const data = await api(`/api/clients/${id}`)
  els.detailEmpty.classList.add('hidden')
  els.detail.classList.remove('hidden')
  els.detailTitle.textContent = data.client.name
  els.inviteBtn.classList.remove('hidden')
  els.inviteBtn.dataset.clientId = String(id)

  els.detailForm.classList.add('hidden')
  els.clientNotesForm.classList.remove('hidden')
  els.clientNotesForm.elements.notes.value = data.client.notes || ''
  els.clientNotesForm.dataset.clientId = String(id)

  renderClients()
  renderProjects()
}

async function openProject(id) {
  state.selectedProjectId = id
  const data = await api(`/api/projects/${id}`)
  const p = data.project
  state.selectedClientId = p.client_id

  els.detailEmpty.classList.add('hidden')
  els.detail.classList.remove('hidden')
  els.clientNotesForm.classList.add('hidden')
  els.detailForm.classList.remove('hidden')
  els.inviteBtn.classList.add('hidden')
  els.detailTitle.textContent = p.title

  els.detailForm.elements.title.value = p.title
  els.detailForm.elements.status.value = p.status
  els.detailForm.elements.tier.value = p.tier || ''
  els.detailForm.elements.quoted_price.value = p.quoted_price || ''
  els.detailForm.elements.notes.value = p.notes || ''
  els.detailForm.dataset.projectId = String(id)

  const files = data.documents || []
  const list = document.getElementById('detail-files')
  list.innerHTML = files.length
    ? files
        .map(
          (d) => `
        <li>
          <div>
            <strong>${escapeHtml(d.filename)}</strong>
            <div class="muted">${escapeHtml(d.uploaded_by)} · ${Math.round((d.byte_size || 0) / 1024)} KB</div>
          </div>
          <a href="/api/documents/${d.id}/download">Download</a>
        </li>`
        )
        .join('')
    : '<li class="empty">No files on this project.</li>'

  renderClients()
  renderProjects()
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

els.clientsBody.addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-client-id]')
  if (!row) return
  openClient(Number(row.dataset.clientId)).catch((err) => showMessage(err.message, true))
})

els.projectsBody.addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-project-id]')
  if (!row) return
  openProject(Number(row.dataset.projectId)).catch((err) => showMessage(err.message, true))
})

els.clientForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const payload = {
    name: form.elements.name.value.trim(),
    email: form.elements.email.value.trim(),
    phone: form.elements.phone.value.trim(),
    notes: form.elements.notes.value.trim(),
  }
  try {
    await api('/api/clients', { method: 'POST', body: payload })
    form.reset()
    await refreshAll()
    showMessage('Client created')
  } catch (err) {
    showMessage(err.message, true)
  }
})

els.projectForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const payload = {
    client_id: Number(form.elements.client_id.value),
    title: form.elements.title.value.trim(),
    status: form.elements.status.value,
    tier: form.elements.tier.value.trim(),
    quoted_price: form.elements.quoted_price.value.trim(),
    notes: form.elements.notes.value.trim(),
  }
  try {
    await api('/api/projects', { method: 'POST', body: payload })
    form.reset()
    await refreshAll()
    showMessage('Project created')
  } catch (err) {
    showMessage(err.message, true)
  }
})

els.detailForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const id = Number(els.detailForm.dataset.projectId)
  const payload = {
    title: els.detailForm.elements.title.value.trim(),
    status: els.detailForm.elements.status.value,
    tier: els.detailForm.elements.tier.value.trim(),
    quoted_price: els.detailForm.elements.quoted_price.value.trim(),
    notes: els.detailForm.elements.notes.value,
  }
  try {
    await api(`/api/projects/${id}`, { method: 'PATCH', body: payload })
    await refreshAll()
    showMessage('Project updated')
  } catch (err) {
    showMessage(err.message, true)
  }
})

els.clientNotesForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const id = Number(els.clientNotesForm.dataset.clientId)
  try {
    await api(`/api/clients/${id}`, {
      method: 'PATCH',
      body: { notes: els.clientNotesForm.elements.notes.value },
    })
    await refreshAll()
    showMessage('Client notes saved')
  } catch (err) {
    showMessage(err.message, true)
  }
})

els.inviteBtn.addEventListener('click', async () => {
  const id = Number(els.inviteBtn.dataset.clientId)
  els.inviteBtn.disabled = true
  try {
    const result = await api(`/api/clients/${id}/invite`, { method: 'POST' })
    showMessage(result.message || 'Invite sent')
    await refreshAll()
  } catch (err) {
    showMessage(err.message, true)
  } finally {
    els.inviteBtn.disabled = false
  }
})

els.logoutBtn.addEventListener('click', async () => {
  await logoutUser()
  window.location.href = '/pages/login.html'
})

const user = await requireAppSession({ adminOnly: true })
if (!user) {
  // requireAppSession already redirected non-admins to the portal
} else {
  els.userLabel.textContent = user.email || user.name || 'Admin'
  try {
    await refreshAll()
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      window.location.href = '/pages/login.html?next=admin'
    } else {
      showMessage(err.message || 'Could not load dashboard', true)
    }
  }
}
