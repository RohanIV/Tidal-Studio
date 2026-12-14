const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89

function money(value) {
  const amount = Number(value)
  const safe = Number.isFinite(amount) ? amount : 0
  return `£${safe.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function longDate(value) {
  if (!value) return '—'
  const text = String(value).slice(0, 10)
  const date = new Date(`${text}T00:00:00`)
  if (Number.isNaN(date.getTime())) return text
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function encodeText(value) {
  const bytes = []
  for (const char of String(value ?? '')) {
    if (char === '\\' || char === '(' || char === ')') {
      bytes.push(92, char.charCodeAt(0))
      continue
    }
    if (char === '£') {
      bytes.push(163)
      continue
    }
    const code = char.charCodeAt(0)
    bytes.push(code >= 32 && code <= 126 ? code : 63)
  }
  return bytes
}

function ascii(value) {
  return [...String(value)].map((char) => char.charCodeAt(0))
}

function textWidth(value, size, bold) {
  let width = 0
  for (const char of String(value ?? '')) {
    if (char === ' ') width += 0.28
    else if (char === '.' || char === ',' || char === ':' || char === "'" || char === '·') width += 0.28
    else if (char >= '0' && char <= '9') width += 0.56
    else if (char === '£') width += 0.56
    else if (char >= 'A' && char <= 'Z') width += bold ? 0.72 : 0.68
    else width += bold ? 0.56 : 0.52
  }
  return width * size
}

function wrapText(value, size, maxWidth, bold = false) {
  const words = String(value ?? '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (textWidth(next, size, bold) <= maxWidth) line = next
    else {
      if (line) lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

async function logoJpeg() {
  const image = new Image()
  image.src = new URL('../images/logo/Logo%20Title%20Transparent%20Light.png', import.meta.url).href
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 520
  canvas.height = 520
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94))
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    width: canvas.width,
    height: canvas.height,
  }
}

function buildPdf(content, logo) {
  const objects = []
  const add = (parts) => {
    objects.push(parts)
    return objects.length
  }

  const catalog = add([])
  const pages = add([])
  const page = add([])
  const contents = add([])
  const image = add([])
  const regular = add([])
  const bold = add([])

  objects[catalog - 1] = [ascii(`<< /Type /Catalog /Pages ${pages} 0 R >>`)]
  objects[pages - 1] = [ascii(`<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`)]
  objects[page - 1] = [
    ascii(
      `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Contents ${contents} 0 R /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> /XObject << /Im1 ${image} 0 R >> >> >>`
    ),
  ]
  objects[contents - 1] = [ascii(`<< /Length ${content.length} >>\nstream\n`), content, ascii('\nendstream')]
  objects[image - 1] = [
    ascii(
      `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n`
    ),
    logo.bytes,
    ascii('\nendstream'),
  ]
  objects[regular - 1] = [ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')]
  objects[bold - 1] = [ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')]

  const chunks = [ascii('%PDF-1.4\n')]
  const offsets = [0]
  let position = chunks[0].length
  objects.forEach((parts, index) => {
    offsets.push(position)
    const header = ascii(`${index + 1} 0 obj\n`)
    const footer = ascii('\nendobj\n')
    chunks.push(header, ...parts, footer)
    position += header.length + parts.reduce((sum, part) => sum + part.length, 0) + footer.length
  })
  const xref = position
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i += 1) {
    table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  table += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`
  chunks.push(ascii(table))

  const total = chunks.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  chunks.forEach((part) => {
    out.set(part, offset)
    offset += part.length
  })
  return out
}

export async function downloadInvoicePdf(invoice, client, statusLabel, kindLabel, balance) {
  const logo = await logoJpeg()
  const ops = []
  const push = (value) => ops.push(...ascii(value))
  const text = (value, x, y, size, bold = false, color = '0.10 0.10 0.18') => {
    push(`BT\n/${bold ? 'F2' : 'F1'} ${size} Tf\n${color} rg\n1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm\n(`)
    ops.push(...encodeText(value))
    push(') Tj\nET\n')
  }
  const rightText = (value, right, y, size, bold = false, color = '0.10 0.10 0.18') => {
    text(value, right - textWidth(value, size, bold), y, size, bold, color)
  }

  push('0.15 0.39 0.92 rg\n0 821.89 595.28 20 re f\n')
  push(`q\n86 0 0 86 42 724 cm\n/Im1 Do\nQ\n`)
  text('INVOICE', 392, 786, 26, true, '0.10 0.10 0.18')
  rightText(invoice.number || '', 553, 764, 12, true, '0.15 0.39 0.92')
  rightText(statusLabel || '', 553, 748, 10, false, '0.38 0.41 0.47')

  text('Tidal Studio', 140, 792, 14, true)
  text('tidalstudio.co.uk', 140, 776, 9, false, '0.38 0.41 0.47')
  text('hello@tidalstudio.co.uk', 140, 763, 9, false, '0.38 0.41 0.47')

  push('0.90 0.91 0.93 RG\n1 w\n42 708 m\n553 708 l S\n')

  text('BILL TO', 42, 684, 8, true, '0.38 0.41 0.47')
  text(client?.company || invoice.client_company || client?.name || invoice.client_name || 'Client', 42, 666, 12, true)
  let billY = 650
  const billLines = [
    client?.name && client?.company && client.name !== client.company ? client.name : '',
    client?.email || '',
    client?.phone || '',
  ].filter(Boolean)
  billLines.forEach((line) => {
    text(line, 42, billY, 10, false, '0.25 0.27 0.32')
    billY -= 14
  })

  text('DETAILS', 340, 684, 8, true, '0.38 0.41 0.47')
  const details = [
    ['Issued', longDate(invoice.issued_on)],
    ['Due', longDate(invoice.due_date)],
    ['Status', statusLabel || ''],
  ]
  if (invoice.paid_on) details.push(['Paid', longDate(invoice.paid_on)])
  details.forEach((row, index) => {
    const y = 666 - index * 16
    text(row[0], 340, y, 10, false, '0.38 0.41 0.47')
    rightText(row[1], 553, y, 10, true)
  })

  const tableTop = 560
  push('0.96 0.97 0.98 rg\n42 548 511 24 re f\n')
  text('DESCRIPTION', 54, tableTop, 8, true, '0.38 0.41 0.47')
  rightText('AMOUNT', 541, tableTop, 8, true, '0.38 0.41 0.47')

  const project = invoice.project_title ? ` for ${invoice.project_title}` : ''
  const description = `${kindLabel || 'Invoice'}${project}`
  text(description, 54, 524, 11, true)
  rightText(money(invoice.amount), 541, 524, 11, true)

  let noteY = 506
  if (invoice.notes) {
    wrapText(invoice.notes, 9, 360).slice(0, 6).forEach((line) => {
      text(line, 54, noteY, 9, false, '0.38 0.41 0.47')
      noteY -= 12
    })
  }

  let totalsY = Math.min(noteY - 18, 460)
  push(`0.90 0.91 0.93 RG\n42 ${totalsY + 22} m\n553 ${totalsY + 22} l S\n`)

  const paid = invoice.status === 'paid'
  if (balance) {
    const rows = [
      ['Full price', money(balance.full)],
      ['Deposit', money(balance.deposit)],
      ['Already paid', money(balance.alreadyPaid)],
    ]
    if (!paid) rows.push(['Amount due', money(balance.due)])
    rows.forEach((row, index) => {
      const y = totalsY - index * 16
      text(row[0], 300, y, 10, false, '0.38 0.41 0.47')
      rightText(row[1], 541, y, 10, true)
    })
    totalsY -= rows.length * 16 + 8

    if (balance.schedule) {
      text('INSTALMENTS', 42, totalsY, 8, true, '0.38 0.41 0.47')
      totalsY -= 16
      balance.schedule.items.forEach((item) => {
        const amount = item.amount == null ? '' : money(item.amount)
        const label = `${item.index} of ${item.count}  ${item.status}`
        if (item.current) {
          text(label, 42, totalsY, 11, true)
          if (amount) rightText(amount, 280, totalsY, 11, true)
        } else {
          text(label, 42, totalsY, 8, false, '0.38 0.41 0.47')
          if (amount) rightText(amount, 280, totalsY, 8, false, '0.38 0.41 0.47')
        }
        totalsY -= item.current ? 15 : 12
      })
      text(balance.schedule.leftNote, 42, totalsY, 8, false, '0.38 0.41 0.47')
      totalsY -= 18
    }
  }

  text('Total due', 360, totalsY, 11, true)
  rightText(money(paid ? 0 : invoice.amount), 541, totalsY, 13, true, '0.15 0.39 0.92')

  const depositAmount = Number(balance?.deposit ?? invoice.deposit_amount ?? 0)
  const depositText = money(depositAmount)
  push(`0.96 0.97 0.98 rg\n42 ${totalsY - 118} 511 92 re f\n`)
  text('PAYMENT', 54, totalsY - 48, 8, true, '0.38 0.41 0.47')
  const terms = paid
    ? ['This invoice has been paid.', 'Nothing is due on this invoice.']
    : [
        'Please pay by bank transfer, quoting the invoice number as the reference.',
        depositAmount > 0
          ? `A deposit of ${depositText} is required before work begins. The remaining balance is due before handover.`
          : `Please pay ${money(invoice.amount)} for this invoice. The remaining balance is due before handover.`,
        'Payment is due by the date shown above.',
      ]
  terms.forEach((line, index) => {
    text(line, 54, totalsY - 66 - index * 14, 9, false, '0.25 0.27 0.32')
  })

  push('0.90 0.91 0.93 RG\n42 54 m\n553 54 l S\n')
  text('Thank you for working with Tidal Studio.', 42, 36, 9, false, '0.38 0.41 0.47')
  rightText('tidalstudio.co.uk', 553, 36, 9, false, '0.38 0.41 0.47')

  const pdf = buildPdf(Uint8Array.from(ops), logo)
  const blob = new Blob([pdf], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${invoice.number || 'invoice'}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
