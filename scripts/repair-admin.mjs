import fs from 'fs'

const path = new URL('../public/assets/js/admin.js', import.meta.url)
let s = fs.readFileSync(path, 'utf8')

// Broken duplicate renderClients header merged into clientPendingTotal
s = s.replace(
  /function renderClients\(\) \{\n  const body = document\.getElementById\('clients-body'\)\n  const query = state\.clientQuery[\s\S]*?<td data-label="Active">\$\{client\.active_project_count \|\| 0\}<\/td>\n/,
  ''
)

// Orphan visibleProjects body after renderClients
s = s.replace(
  /: `<tr><td colspan="5" class="muted">\$\{state\.clients\.length \? 'No clients match this search\.' : 'No clients yet\.'\}<\/td><\/tr>`\n  \} else if \(state\.projectDate === 'overdue'\) \{[\s\S]*?return projects\n\}\n\nfunction renderProjects\(\)/,
  `: \`<tr><td colspan="5" class="muted">\${state.clients.length ? 'No clients match this search.' : 'No clients yet.'}</td></tr>\`
}

function visibleProjects() {
  const today = new Date()
  const todayKey = \`\${today.getFullYear()}-\${String(today.getMonth() + 1).padStart(2, '0')}-\${String(today.getDate()).padStart(2, '0')}\`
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

function renderProjects()`
)

// syncFilterButtons: add payment/expense/chart toggles
s = s.replace(
  /if \(invoiceBtn\) invoiceBtn\.classList\.toggle\('is-active', Boolean\(state\.invoiceStatus \|\| state\.invoiceClient\)\)\n\}/,
  `if (invoiceBtn) invoiceBtn.classList.toggle('is-active', Boolean(state.invoiceStatus || state.invoiceClient))
  const paymentBtn = document.getElementById('payment-filter-btn')
  if (paymentBtn) paymentBtn.classList.toggle('is-active', Boolean(state.paymentClient || state.paymentMethod || state.paymentDate))
  const expenseBtn = document.getElementById('expense-filter-btn')
  if (expenseBtn) expenseBtn.classList.toggle('is-active', Boolean(state.expenseCategory || state.expenseProject || state.expenseDate))
  const chartBtn = document.getElementById('chart-filter-btn')
  if (chartBtn) chartBtn.classList.toggle('is-active', !state.chartShowEarned || !state.chartShowSpent || !state.chartShowInvoices)
}`
)

// Fix syncFilterControls ordering
s = s.replace(
  /function syncFilterControls\(\) \{[\s\S]*?if \(invoiceClient\) invoiceClient\.value = state\.invoiceClient\n\}/,
  `function syncFilterControls() {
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
}`
)

// Remove corrupted setDocumentFiltersOpen duplicate block
s = s.replace(
  /function setDocumentFiltersOpen\(open\) \{\n  if \(!open\) \{\n    closeAllFilters\(\)\n    return\n  \}\n  const panel = document\.getElementById\('document-filters'\)\n  const btn = document\.getElementById\('document-filter-btn'\)\n  const paymentClient[\s\S]*?if \(chartInvoices\) chartInvoices\.checked = state\.chartShowInvoices\n\}\n\nfunction closeAllFilters\(\) \{[\s\S]*?syncFilterControls\(\)\n\}\n\nfunction setDocumentFiltersOpen\(open\) \{/,
  `function setDocumentFiltersOpen(open) {`
)

// Fix applyFilters corruption and restore renderDocuments
s = s.replace(
  /if \(kind === 'payments'\) \{\n    state\.paymentClient[\s\S]*?function renderEnquiries\(\)/,
  `if (kind === 'payments') {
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
      const groupKey = \`project-\${projectId}\`
      const sections = state.documentTypes
        .map((type) => ({ slug: type.slug, label: type.label, rows: items.filter((doc) => (doc.category || 'project') === type.slug) }))
        .filter((section) => section.rows.length)
      const other = items.filter((doc) => !known.has(doc.category || 'project'))
      if (other.length) sections.push({ slug: 'other', label: 'Other files', rows: other })
      const body = sections
        .map((section) => {
          const sectionKey = \`\${groupKey}-\${section.slug}\`
          return \`
            <details class="doc-section" data-doc-key="\${escapeHtml(sectionKey)}"\${docOpenAttr(sectionKey)}>
              <summary>\${escapeHtml(section.label)} · \${section.rows.length}</summary>
              <ul class="file-list">\${section.rows.map(documentFileRow).join('')}</ul>
            </details>\`
        })
        .join('')
      return \`
        <details class="doc-group" data-doc-key="\${escapeHtml(groupKey)}"\${docOpenAttr(groupKey)}>
          <summary>\${escapeHtml(sample.project_title || 'Untitled project')} · \${escapeHtml(sample.client_name || '')} · \${items.length} file\${items.length === 1 ? '' : 's'}</summary>
          <div class="doc-group__bar">
            <button type="button" class="app-btn" data-download-all="\${escapeHtml(projectId)}">Download all</button>
            <button type="button" class="app-btn" data-download-selected="\${escapeHtml(projectId)}">Download selected</button>
          </div>
          \${body}
        </details>\`
    })
    .join('')
}

function renderEnquiries()`
)

// Remove broken first renderAll
s = s.replace(
  /function renderAll\(\) \{\n  fillClientSelects\(\)\n  fillProjectSelects\(\)\n  renderDocumentTypes\(\)\n  renderDashboard\(\)\n  renderClients\(\)\n  renderProjects\(\)\n  renderTasks\(\)\n  renderDocuments\(\)\n  renderEnquiries\(\)\n  renderInvoices\(\)\n  renderActivity\(\)\n  const issued = document\.getElementById\('invoice-form'\)\?\.elements\.issued_on\n  if \(issued && !issued\.value\) issued\.value = todayKey\(\)\n  renderCalendar\(\)\n  document\.getElementById\('theme-select'\)\.value =\n    document\.documentElement\.getAttribute\('data-theme'\) === 'light' \? 'light' : 'dark'\nconst PAYMENT_METHOD_LABELS/,
  `const PAYMENT_METHOD_LABELS`
)

// INVOICE_KIND_LABELS extra kinds
s = s.replace(
  /const INVOICE_KIND_LABELS = \{\n  deposit: 'Deposit',\n  final: 'Final payment',\n  instalment: 'Instalment',\n  other: 'Full price',\n\}/,
  `const INVOICE_KIND_LABELS = {
  deposit: 'Deposit',
  final: 'Final payment',
  instalment: 'Instalment',
  other: 'Full price',
  extra: 'Other',
  maintenance: 'Maintenance',
}`
)

s = s.replace(
  /const INVOICE_STATUS_LABELS = \{\n  draft: 'Draft',\n  sent: 'Sent',\n  overdue: 'Overdue',\n  paid: 'Paid',\n  extra: 'Other',\n  maintenance: 'Maintenance',\n  cancelled: 'Cancelled',\n\}/,
  `const INVOICE_STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  overdue: 'Overdue',
  paid: 'Paid',
  cancelled: 'Cancelled',
}`
)

// State fields
s = s.replace(
  /  expenses: \[\],\n  activityPageSize: 10,/,
  `  expenses: [],
  activity: [],
  activityPage: 1,
  activityPageSize: 10,
  selectedPaymentId: null,
  paymentQuery: '',
  paymentClient: '',
  paymentMethod: '',
  paymentDate: '',`
)

// Invoice section corruption after payment-delete
const invoiceRepair = `document.getElementById('client-invoices')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-open-invoice]')
  if (!button) return
  go(\`#invoices/\${button.dataset.openInvoice}\`)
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
  const amount = Number(String(value ?? '').replace(/[£,\\s]/g, ''))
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
    return \`Instalment \${invoice.instalment_index} of \${invoice.instalment_count}\`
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
  else if (laterLeft > 1) leftNote = \`\${laterLeft} payments still left.\`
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
        \`<div><span>\${escapeHtml(label)}</span><strong>\${escapeHtml(formatMoney(value))}</strong></div>\`
    )
    .join('')
  if (!balance.schedule) return rowHtml
  const schedule = balance.schedule.items
    .map((item) => {
      const amount = item.amount == null ? '' : \` · \${escapeHtml(formatMoney(item.amount))}\`
      const label = \`\${item.index} of \${item.count} · \${item.status}\${amount}\`
      return item.current
        ? \`<div class="invoice-instalment is-current"><span>\${escapeHtml(\`\${item.index} of \${item.count}\`)}</span><strong>\${escapeHtml(item.status)}\${amount}</strong></div>\`
        : \`<div class="invoice-instalment"><span>\${escapeHtml(label)}</span></div>\`
    })
    .join('')
  return \`\${rowHtml}<div class="invoice-schedule">\${schedule}<p>\${escapeHtml(balance.schedule.leftNote)}</p></div>\`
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
  if (!form) return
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
    await api(\`/api/invoices/\${id}\`, { method: 'PATCH', body: invoiceEditBody(form) })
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
`

s = s.replace(
  /\n\n  const project = state\.projects\.find\([\s\S]*?document\.getElementById\('enquiries-body'\)\.addEventListener/,
  `\n\n${invoiceRepair}\n\ndocument.getElementById('enquiries-body').addEventListener`
)

s = s.replace(/\n  state\.clientPage = 1\n\ndocument\.getElementById\('cal-pop'\)/, `\n\ndocument.getElementById('cal-pop')`)

// Duplicate function definitions after PAYMENT_METHOD block - remove if renderAll was removed wrong
// Remove duplicate invoice* between PAYMENT_METHOD and invoicePaidAmount if still duplicated

fs.writeFileSync(path, s)
console.log('repair-admin.mjs applied')