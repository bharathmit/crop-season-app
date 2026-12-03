import { alignOf, cellParts, cellText, isNumeric, isValueOf, tintHex, type Group, type Report } from './report'

// PDF and Excel downloads. Libraries load only when a download is asked for.

// Financial-report PDF: A4 portrait, report date only under the title, headline tiles, compact tables
// (small tables narrow, wide ones full width), tinted header per table type, zebra rows, page header / footer.
type RGB = [number, number, number]
const INK: RGB = [31, 41, 55]
const MUTED: RGB = [107, 114, 128]
const RULE: RGB = [221, 225, 230]
const BRAND: RGB = [22, 101, 52]
const NEG: RGB = [185, 28, 28]
const ZEBRA: RGB = [244, 246, 249]
const TONES: Record<string, { fill: RGB; text: RGB; line: RGB; foot?: RGB }> = {
  expense: { fill: [254, 226, 226], text: [153, 27, 27], line: [248, 113, 113] },
  income: { fill: [220, 252, 231], text: [22, 101, 52], line: [74, 222, 128] },
  info: { fill: [219, 234, 254], text: [30, 64, 175], line: [96, 165, 250] },
  neutral: { fill: [241, 245, 249], text: [51, 65, 85], line: [148, 163, 184] },
  navy: { fill: [30, 58, 95], text: [255, 255, 255], line: [30, 58, 95], foot: [226, 232, 240] },
  forest: { fill: [21, 94, 59], text: [255, 255, 255], line: [21, 94, 59], foot: [220, 252, 231] },
}
const hexRGB = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB
const darker = (c: RGB, f = 0.55): RGB => c.map((n) => Math.round(n * f)) as RGB
const rs = (s: string) => s.replace(/₹/g, 'Rs ')

export async function downloadPDF(r: Report) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: r.landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  const M = 40
  const TOP = 56
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const CW = W - M * 2
  const BOTTOM = H - 44
  const font = (size: number, style: 'normal' | 'bold' = 'normal', color: RGB = INK) => doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color)
  let y = M
  const room = (need: number) => {
    if (y + need > BOTTOM) {
      doc.addPage()
      y = TOP
    }
  }
  const made = /Made (\d{2}-\d{2}-\d{4})/.exec(r.subtitle)?.[1] ?? ''

  // Title block: app name, title, report date.
  doc.setFillColor(...BRAND).rect(0, 0, W, 5, 'F')
  font(7.5, 'bold', BRAND).text('CROP SEASON MANAGER', M, y + 2)
  const title = doc.splitTextToSize(r.title, CW)
  font(15, 'bold').text(title, M, y + 20)
  y += 20 + (title.length - 1) * 17
  if (made) font(8.5, 'normal', MUTED).text(`Report date: ${made}`, M, y + 15)
  y += 24
  doc.setDrawColor(...RULE).setLineWidth(0.8).line(M, y, W - M, y)
  y += 12

  // Headline tiles
  if (r.kpis?.length) {
    const n = r.kpis.length, gap = 8, tw = (CW - gap * (n - 1)) / n, th = 44
    r.kpis.forEach((k, i) => {
      const x = M + i * (tw + gap)
      const c = hexRGB(k.color ?? '#166534')
      const neg = k.value != null && k.value < 0 && (k.kind ?? 'money') === 'money'
      doc.setFillColor(...(c.map((n) => Math.round(n * 0.08 + 255 * 0.92)) as RGB)).setDrawColor(...(c.map((n) => Math.round(n * 0.35 + 255 * 0.65)) as RGB)).setLineWidth(0.7).roundedRect(x, y, tw, th, 3, 3, 'FD')
      doc.setFillColor(...c).rect(x, y + 3, 2.6, th - 6, 'F')
      font(6.8, 'bold', darker(c, 0.8)).text(k.label.toUpperCase(), x + 10, y + 12)
      font(12.5, 'bold', neg ? NEG : darker(c, 0.85)).text(cellText({ v: k.value, k: k.kind ?? 'money' }, { header: '' }, true), x + 10, y + 27)
      if (k.sub) font(7, 'bold', neg ? NEG : darker(c, 0.7)).text(rs(k.sub), x + 10, y + 38)
    })
    y += th + 16
  }

  let part = ''
  const visible = r.sections.filter((s) => s.show?.pdf !== false)
  const parts = new Set(visible.map((s) => s.part).filter(Boolean))
  for (const base of visible) {
    const s = { ...base, ...base.pdf }

    if (parts.size > 1 && s.part && s.part !== part) {
      part = s.part
      room(90)
      doc.setFillColor(...BRAND).rect(M, y, CW, 20, 'F')
      font(10, 'bold', [255, 255, 255]).text(s.part, M + 8, y + 13.5)
      y += 30
    }

    room(s.chart ? 80 : 60)
    font(10.5, 'bold', BRAND).text(s.heading, M, y)
    y += 4
    if (s.sub) {
      font(7.5, 'normal', MUTED).text(rs(s.sub), M, y + 8)
      y += 10
    }
    y += 4

    if (s.chart) {
      // Bars with each amount printed in its series colour.
      const ch = s.chart
      const labelW = 80, valueW = 90
      const barX = M + labelW, barW = Math.min(280, CW - labelW - valueW)
      const max = Math.max(1, ...ch.rows.flatMap((x) => x.values.map((v) => Math.abs(v))))
      const fmt = (v: number) => cellText({ v, k: ch.money === false ? 'number' : 'money' }, { header: '' }, true)
      y += 4
      if (ch.series.length > 1) {
        let lx = M
        for (const x of ch.series) {
          doc.setFillColor(...hexRGB(x.color)).rect(lx, y - 6, 7, 7, 'F')
          font(7.5, 'normal', MUTED).text(x.name, lx + 10, y)
          lx += 22 + doc.getTextWidth(x.name)
        }
        y += 10
      }
      if (!ch.rows.length) {
        font(8, 'normal', MUTED).text(s.empty ?? 'No data.', M, y + 4)
        y += 14
      }
      for (const row of ch.rows) {
        const h = row.values.length * 9 + 6
        room(h)
        font(8, 'bold').text(doc.splitTextToSize(row.label, labelW - 8)[0], M, y + 7)
        row.values.forEach((v, i) => {
          const color = hexRGB(ch.series[i]?.color ?? '#166534')
          doc.setFillColor(241, 245, 249).rect(barX, y + i * 9 + 1.5, barW, 6.5, 'F')
          if (v) doc.setFillColor(...color).rect(barX, y + i * 9 + 1.5, (Math.abs(v) / max) * barW, 6.5, 'F')
          font(8, 'bold', v ? darker(color, 0.75) : MUTED).text(fmt(v), barX + barW + 8, y + i * 9 + 7.5)
        })
        y += h
      }
      y += 12
      continue
    }

    // Bar column next to the name (length from the value column, colour per row).
    let cols = s.columns
    if (s.pdfBar && !s.groups) {
      const ins = <T,>(row: T[], v: T) => [row[0], v, ...row.slice(1)]
      cols = ins(cols, { header: '', pdfWidth: 100 })
      s.rows = s.rows.map((r) => ins(r, ''))
      s.totals = s.totals?.map((r) => ins(r, ''))
    }
    const barOf = s.pdfBar && !s.groups ? s.pdfBar.value + 1 : null
    const barMax = barOf == null ? 1 : Math.max(1, ...s.rows.map((r) => Math.abs(Number(cellParts(r[barOf], cols[barOf]).v) || 0)))
    const tone = TONES[s.tone ?? 'neutral']
    // Row labels (key names, metric names) bold in the table's colour.
    const labelInk: RGB = s.tone === 'navy' || s.tone === 'forest' ? tone.fill : tone.text
    const al = cols.map(alignOf)
    const fixed = cols.some((c) => c.pdfWidth)
    const fixedSum = cols.every((c) => c.pdfWidth) ? cols.reduce((x, c) => x + (c.pdfWidth ?? 0), 0) : 0
    const width = s.kv ? 456 : fixedSum ? Math.min(CW, fixedSum) : s.pdfTableWidth === 'full' || fixed || cols.length > 5 ? CW : Math.min(CW, s.pdfTableWidth ?? 150 + 80 * (cols.length - 1))
    const cell = (cells: unknown[], bold: boolean) =>
      cols.map((col, i) => {
        const c = cells[i] as never
        const { v, k } = cellParts(c, col)
        const neg = isNumeric(k) && typeof v === 'number' && v < 0
        const kvLabel = s.kv && i % 2 === 0
        return {
          content: cellText(c, col, true),
          styles: {
            halign: (s.kv ? 'left' : (col.align ?? (isNumeric(k) ? 'right' : al[i]))) as 'left' | 'right' | 'center',
            fontStyle: (bold || kvLabel || col.pdfBold || (s.boldFirst && i === 0) ? 'bold' : 'normal') as 'bold' | 'normal',
            textColor: neg ? NEG : kvLabel || (s.boldFirst && i === 0 && !bold) ? labelInk : INK,
          },
        }
      })
    // Group heading row: label, then its subtotal in the group colour right beside it (drawn in didDrawCell).
    const groupRow = (g: Group) => [{ content: '', colSpan: cols.length, styles: { fillColor: [255, 255, 255] as RGB, minCellHeight: 19 }, _group: g }]
    const body = s.groups ? s.groups.flatMap((g) => [groupRow(g), ...g.rows.map((cells) => cell(cells, false))]) : s.rows.map((cells) => cell(cells, false))
    if (!body.length) body.push([{ content: s.empty ?? 'No data.', colSpan: cols.length, styles: { halign: 'left', fontStyle: 'normal', textColor: MUTED } }] as never)
    const columnStyles: Record<number, { cellWidth: 'wrap' | 'auto' | number }> = {}
    cols.forEach((c, i) => {
      if (c.pdfWidth) columnStyles[i] = { cellWidth: c.pdfWidth }
      else if (s.kv) columnStyles[i] = { cellWidth: [72, 150, 84, 150][i] ?? 'auto' }
      else if (isNumeric(c.kind ?? 'text') || c.kind === 'date' || c.kind === 'check') columnStyles[i] = { cellWidth: 'wrap' }
    })
    // Row index → colour of the line under its first cell.
    const marks = s.rowColors
    const twoLine = new Map<string, string[]>()
    let zebra = 0
    const zebraRows = new Set<number>()
    body.forEach((row, i) => {
      const first = (row as { _group?: Group }[])[0]
      if (first?._group) { zebra = 0; return }
      if (zebra++ % 2 === 1) zebraRows.add(i)
    })

    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: TOP, bottom: H - BOTTOM },
      tableWidth: width,
      head: s.kv ? undefined : [cols.map((c, i) => ({ content: c.header, styles: { halign: (c.align ?? al[i]) as 'left' | 'right' | 'center' } }))],
      body: body as never,
      foot: s.totals?.map((cells) => cell(cells, true)) as never,
      showFoot: 'lastPage',
      showHead: 'everyPage',
      theme: 'plain',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: { top: 3.2, bottom: 3.2, left: 5, right: 5 }, textColor: INK, overflow: 'linebreak', valign: 'top', lineColor: [203, 213, 225], lineWidth: { bottom: 0.6, top: 0, left: 0, right: 0 } },
      headStyles: { fillColor: tone.fill, textColor: tone.text, fontStyle: 'bold', fontSize: 7.5, lineWidth: { bottom: 0.9 }, lineColor: tone.line },
      footStyles: { fillColor: tone.foot ?? tone.fill, textColor: INK, fontStyle: 'bold', lineWidth: { top: 0.9, bottom: 0 }, lineColor: tone.line },
      columnStyles,
      didParseCell: (d) => {
        // Measure two-line cells in bold so the bold first line never spills into the next column.
        if (d.section === 'body' && cols[d.column.index]?.pdfTwoLine) d.cell.styles.fontStyle = 'bold'
        if (d.section === 'body' && zebraRows.has(d.row.index)) d.cell.styles.fillColor = ZEBRA
        if (s.kv && d.section === 'body' && d.row.index % 2 === 1) d.cell.styles.fillColor = ZEBRA
        if (s.kv && d.column.index === 2) d.cell.styles.cellPadding = { top: 3.2, bottom: 3.2, left: 16, right: 5 }
      },
      willDrawCell: (d) => {
        if (d.section === 'body' && cols[d.column.index]?.pdfTwoLine && d.cell.text?.length) {
          twoLine.set(`${d.row.index}:${d.column.index}`, [...d.cell.text])
          d.cell.text = []
        }
      },
      didDrawCell: (d) => {
        if (d.section !== 'body') return
        const raw = d.cell.raw as { _group?: Group } | undefined
        if (raw && typeof raw === 'object' && raw._group) {
          const g = raw._group
          const c = hexRGB(g.color)
          // Same look for every group: light tint of the table colour, name and subtotal bold in that colour; thin group-colour edge.
          const ink = s.tone === 'forest' ? TONES.forest.fill : TONES.navy.fill
          doc.setFillColor(...(ink.map((n) => Math.round(n * 0.1 + 255 * 0.9)) as RGB)).rect(d.cell.x, d.cell.y, d.cell.width, d.cell.height, 'F')
          doc.setFillColor(...c).rect(d.cell.x, d.cell.y, 3, d.cell.height, 'F')
          font(9.5, 'bold', ink).text(g.label, d.cell.x + 9, d.cell.y + 13)
          if (g.right) doc.text(rs(g.right), d.cell.x + 9 + doc.getTextWidth(g.label) + 16, d.cell.y + 13)
          return
        }
        // Bar next to the name: length from the amount, colour per row.
        if (barOf != null && d.column.index === 1 && s.rows[d.row.index]) {
          const val = Math.abs(Number(cellParts(s.rows[d.row.index][barOf], cols[barOf]).v) || 0)
          const color = marks?.[d.row.index] ?? '#166534'
          doc.setFillColor(241, 245, 249).rect(d.cell.x + 4, d.cell.y + d.cell.height / 2 - 3, d.cell.width - 8, 6, 'F')
          if (val) doc.setFillColor(...hexRGB(color)).rect(d.cell.x + 4, d.cell.y + d.cell.height / 2 - 3, (d.cell.width - 8) * (val / barMax), 6, 'F')
        }
        // Two-line cells: first line bold, the rest muted.
        const lines = twoLine.get(`${d.row.index}:${d.column.index}`)
        if (lines) {
          const pad = 5, lh = 8 * 1.15
          lines.forEach((t, li) => {
            font(8, li === 0 ? 'bold' : 'normal', li === 0 ? INK : MUTED).text(t, d.cell.x + pad, d.cell.y + 3.2 + 7 + li * lh)
          })
        }
      },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5
    if (s.note) {
      const lines = doc.splitTextToSize(rs(s.note), CW)
      room(lines.length * 9 + 4)
      font(7, 'normal', MUTED).text(lines, M, y + 6)
      y += lines.length * 9
    }
    y += 16
  }

  // Running header (pages 2+) and footer on every page.
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    if (i > 1) {
      doc.setFillColor(...BRAND).rect(0, 0, W, 3, 'F')
      font(7.5, 'bold', MUTED).text(doc.splitTextToSize(r.title, CW - 120)[0], M, 26)
      if (made) font(7.5, 'normal', MUTED).text(`Report date: ${made}`, W - M, 26, { align: 'right' })
      doc.setDrawColor(...RULE).setLineWidth(0.5).line(M, 33, W - M, 33)
    }
    doc.setDrawColor(...RULE).setLineWidth(0.5).line(M, H - 30, W - M, H - 30)
    font(7, 'normal', MUTED).text('Crop Season Manager · cash basis report', M, H - 19)
    doc.text(`Page ${i} of ${pages}`, W - M, H - 19, { align: 'right' })
  }
  doc.save(`${r.fileName}.pdf`)
}

export async function downloadExcel(r: Report) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  type XCell = { value?: string | number | Date | boolean; type?: StringConstructor | NumberConstructor | DateConstructor; format?: string; fontWeight?: 'bold'; backgroundColor?: string; color?: string; align?: 'left' | 'center' | 'right' }
  const data: (XCell | null)[][] = []
  const widths: number[] = []
  const fit = (i: number, len: number) => (widths[i] = Math.min(48, Math.max(widths[i] ?? 8, len + 2)))

  const xcell = (cell: unknown, col: { header: string; kind?: never }, bold = false): XCell | null => {
    const { v, k } = cellParts(cell as never, col)
    const b = bold ? { fontWeight: 'bold' as const } : {}
    if (k === 'check') return { value: v ? '✓' : '', type: String, align: 'center', ...b }
    if (v == null || v === '') return bold ? { ...b } : null
    if (typeof v === 'string' && !isValueOf(v, k)) return { value: v, type: String, align: isNumeric(k) ? 'right' : 'left', ...b }
    if (k === 'money' || k === 'number' || k === 'pct') {
      const n = Number(v)
      if (!Number.isFinite(n)) return { value: String(v), type: String, ...b }
      return { value: k === 'pct' ? n / 100 : n, type: Number, format: k === 'pct' ? '0.0%' : k === 'money' ? '#,##0.00' : '#,##0.##', ...b }
    }
    if (k === 'date') return { value: new Date(`${String(v).slice(0, 10)}T00:00:00Z`), type: Date, format: 'dd-mm-yyyy', ...b }
    return { value: String(v), type: String, ...b }
  }

  data.push([{ value: r.title, type: String, fontWeight: 'bold' }])
  data.push([{ value: r.subtitle, type: String, color: '#57534e' }])
  for (const s of r.sections) {
    if (s.show?.excel === false) continue
    data.push([])
    data.push([{ value: s.heading, type: String, fontWeight: 'bold', color: '#166534' }])
    if (s.sub) data.push([{ value: s.sub, type: String, color: '#57534e' }])
    data.push(s.columns.map((c, i) => {
      fit(i, c.header.length)
      return { value: c.header, type: String, fontWeight: 'bold', backgroundColor: '#f3f4f6', align: isNumeric(c.kind ?? 'text') ? 'right' : 'left' }
    }))
    if (!s.rows.length && !s.groups?.length) data.push([{ value: s.empty ?? 'No data.', type: String, color: '#78716c' }])
    const put = (cells: unknown[]) => data.push(s.columns.map((c, i) => { fit(i, cellText(cells[i] as never, c).length); return xcell(cells[i], c as never) }))
    if (s.groups) {
      for (const g of s.groups) {
        data.push(s.columns.map((_, i) => ({ value: i === 0 ? `${g.label}${g.right ? `   ${g.right}` : ''}` : '', type: String, fontWeight: 'bold' as const, backgroundColor: tintHex(g.color) })))
        g.rows.forEach(put)
      }
    } else s.rows.forEach(put)
    for (const cells of s.totals ?? []) data.push(s.columns.map((c, i) => xcell(cells[i], c as never, true)))
    if (s.note) data.push([{ value: s.note, type: String, color: '#57534e' }])
  }
  // Title / note cells span visually; keep column A from growing to their width.
  widths[0] = Math.max(widths[0] ?? 12, 12)
  await writeXlsxFile(data as never, { columns: widths.map((width) => ({ width })), sheet: 'Report' }).toFile(`${r.fileName}.xlsx`)
}
