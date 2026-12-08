import { api, logoutUser, requireAppSession, isAdminUser } from './auth.js'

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

const els = {
  userLabel: document.getElementById('user-label'),
  welcome: document.getElementById('welcome'),
  logoutBtn: document.getElementById('logout-btn'),
  projectsBody: document.getElementById('projects-body'),
  uploadProject: document.getElementById('upload-project'),
  uploadForm: document.getElementById('upload-form'),
  uploadMessage: document.getElementById('upload-message'),
  filesList: document.getElementById('files-list'),
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function showUploadMessage(text, isError = false) {
  els.uploadMessage.textContent = text
  els.uploadMessage.classList.toggle('error-text', isError)
  els.uploadMessage.classList.toggle('success-text', !isError)
  els.uploadMessage.classList.remove('hidden')
}

async function loadPortal() {
  const [me, projectsRes, docsRes] = await Promise.all([
    api('/api/me'),
    api('/api/projects'),
    api('/api/documents'),
  ])

  if (me.client?.name) {
    els.welcome.textContent = `Hi ${me.client.name}. Upload briefs, logos, copy, and reference files securely.`
  }

  const projects = projectsRes.projects || []
  const documents = docsRes.documents || []

  if (!projects.length) {
    els.projectsBody.innerHTML =
      '<tr><td colspan="3" class="muted">No projects assigned yet. Your designer will add one soon.</td></tr>'
  } else {
    els.projectsBody.innerHTML = projects
      .map(
        (p) => `
        <tr>
          <td>${escapeHtml(p.title)}</td>
          <td><span class="badge">${escapeHtml(STATUS_LABELS[p.status] || p.status)}</span></td>
          <td>${escapeHtml(p.tier || '—')}</td>
        </tr>`
      )
      .join('')
  }

  els.uploadProject.innerHTML =
    '<option value="">Select project</option>' +
    projects.map((p) => `<option value="${p.id}">${escapeHtml(p.title)}</option>`).join('')

  if (!documents.length) {
    els.filesList.innerHTML = '<li class="empty">You have not uploaded any files yet.</li>'
  } else {
    els.filesList.innerHTML = documents
      .map(
        (d) => `
        <li>
          <div>
            <strong>${escapeHtml(d.filename)}</strong>
            <div class="muted">${escapeHtml(d.project_title || '')} · ${Math.round((d.byte_size || 0) / 1024)} KB</div>
          </div>
          <a href="/api/documents/${d.id}/download">Download</a>
        </li>`
      )
      .join('')
  }
}

els.uploadForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.currentTarget
  const fileInput = form.elements.file
  const projectId = form.elements.project_id.value
  if (!fileInput.files?.[0] || !projectId) return

  const body = new FormData()
  body.append('file', fileInput.files[0])
  body.append('project_id', projectId)

  const submitBtn = form.querySelector('button[type="submit"]')
  submitBtn.disabled = true
  try {
    await api('/api/documents', { method: 'POST', body })
    form.reset()
    showUploadMessage('Upload complete')
    await loadPortal()
  } catch (err) {
    showUploadMessage(err.message || 'Upload failed', true)
  } finally {
    submitBtn.disabled = false
  }
})

els.logoutBtn.addEventListener('click', async () => {
  await logoutUser()
  window.location.href = '/pages/login.html'
})

const user = await requireAppSession()
if (user) {
  els.userLabel.textContent = user.email || user.name || 'Client'
  if (isAdminUser(user)) {
    const adminLink = document.createElement('a')
    adminLink.href = '/pages/admin.html'
    adminLink.className = 'app-btn app-btn--ghost'
    adminLink.textContent = 'Admin'
    els.logoutBtn.before(adminLink)
  }
  await loadPortal()
}
