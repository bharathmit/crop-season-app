import { alignOf, cellParts, cellText, isNumeric, isValueOf, tintHex, type Group, type Report } from './report'

// PDF and Excel downloads. Libraries load only when a download is asked for.

// Corporate PDF: A4 portrait, one accent colour, light rules (no grid), numbers right-aligned and kept on one line,
// headline tiles, running header and page numbers.
type RGB = [number, number, number]
const INK: RGB = [31, 41, 55]
const MUTED: RGB = [107, 114, 128]
const RULE: RGB = [209, 213, 219]
const HEAD: RGB = [243, 244, 246]
const BRAND: RGB = [22, 101, 52]
const NEG: RGB = [185, 28, 28]
const hexRGB = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB
const rs = (s: string) => s.replace(/₹/g, 'Rs ')

export async function downloadPDF(r: Report) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: r.landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  const M = 40
  const TOP = 58 // content top on pages after the first (room for the running header)
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const CW = W - M * 2
  const BOTTOM = H - 46
  const font = (size: number, style: 'normal' | 'bold' = 'normal', color: RGB = INK) => doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color)
  let y = M
  const room = (need: number) => {
    if (y + need > BOTTOM) {
      doc.addPage()
      y = TOP
    }
  }

  // Title block
  doc.setFillColor(...BRAND).rect(0, 0, W, 5, 'F')
  font(7.5, 'bold', BRAND).text('CROP SEASON MANAGER', M, y + 4)
  font(16, 'bold').text(doc.splitTextToSize(r.title, CW), M, y + 24)
  font(8.5, 'normal', MUTED).text(doc.splitTextToSize(rs(r.subtitle), CW), M, y + 40)
  y += 52
  doc.setDrawColor(...RULE).setLineWidth(0.8).line(M, y, W - M, y)
  y += 16

  // Headline tiles
  if (r.kpis?.length) {
    const n = r.kpis.length, gap = 8, tw = (CW - gap * (n - 1)) / n, th = 50
    r.kpis.forEach((k, i) => {
      const x = M + i * (tw + gap)
      doc.setFillColor(249, 250, 251).setDrawColor(...RULE).setLineWidth(0.6).roundedRect(x, y, tw, th, 3, 3, 'FD')
      doc.setFillColor(...BRAND).rect(x, y + 3, 2.2, th - 6, 'F')
      font(7, 'bold', MUTED).text(k.label.toUpperCase(), x + 10, y + 14)
      const neg = k.value != null && k.value < 0 && (k.kind ?? 'money') === 'money'
      font(12.5, 'bold', neg ? NEG : INK).text(cellText({ v: k.value, k: k.kind ?? 'money' }, { header: '' }, true), x + 10, y + 31)
      if (k.sub) font(7, 'normal', MUTED).text(rs(k.sub), x + 10, y + 43)
    })
    y += th + 20
  }

  let part = ''
  const parts = new Set(r.sections.map((s) => s.part).filter(Boolean))
  for (const base of r.sections) {
    if (base.pdfSkip) continue
    const s = { ...base, ...base.pdf }

    // Subject banner when it changes (only when the report covers more than one).
    if (parts.size > 1 && s.part && s.part !== part) {
      part = s.part
      room(90)
      doc.setFillColor(...BRAND).rect(M, y, CW, 20, 'F')
      font(10, 'bold', [255, 255, 255]).text(s.part, M + 8, y + 13.5)
      y += 32
    }

    // Section heading (kept with at least a few lines of its content)
    room(s.chart ? 90 : 70)
    font(10.5, 'bold', BRAND).text(s.heading, M, y)
    y += 4
    if (s.sub) {
      font(7.5, 'normal', MUTED).text(rs(s.sub), M, y + 9)
      y += 11
    }
    y += 4

    if (s.chart) {
      const ch = s.chart
      const labelW = 90, valueW = 150
      const barX = M + labelW, barW = Math.min(260, CW - labelW - valueW)
      const max = Math.max(1, ...ch.rows.flatMap((x) => x.values.map((v) => Math.abs(v))))
      const fmt = (v: number) => cellText({ v, k: ch.money === false ? 'number' : 'money' }, { header: '' }, true)
      y += 6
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
        const h = row.values.length * 8 + 7
        room(h)
        font(8, 'normal').text(doc.splitTextToSize(row.label, labelW - 8)[0], M, y + 7)
        row.values.forEach((v, i) => {
          const color = ch.series[i]?.color ?? '#166534'
          doc.setFillColor(...HEAD).rect(barX, y + i * 8 + 1.5, barW, 6, 'F')
          if (v) doc.setFillColor(...hexRGB(color)).rect(barX, y + i * 8 + 1.5, (Math.abs(v) / max) * barW, 6, 'F')
          font(7.5, 'normal', v < 0 ? NEG : INK).text(fmt(v), barX + barW + 8, y + i * 8 + 7)
        })
        y += h
      }
      y += 14
      continue
    }

    const cols = s.columns
    const al = cols.map(alignOf)
    const numericCol = cols.map((c) => isNumeric(c.kind ?? 'text') || c.kind === 'date' || c.kind === 'check')
    const bar = s.pdfBar
    const barMax = bar == null ? 1 : Math.max(1, ...(s.groups ? s.groups.flatMap((g) => g.rows) : s.rows).map((cells) => Math.abs(Number(cellParts(cells[bar], cols[bar]).v) || 0)))
    const cell = (cells: unknown[], bold: boolean) => {
      const out = cols.map((col, i) => {
        const c = cells[i] as never
        const { v, k } = cellParts(c, col)
        const neg = isNumeric(k) && typeof v === 'number' && v < 0
        return {
          content: cellText(c, col, true),
          styles: {
            halign: (col.align ?? (isNumeric(k) ? 'right' : al[i])) as 'left' | 'right' | 'center',
            fontStyle: (bold ? 'bold' : 'normal') as 'bold' | 'normal',
            textColor: neg ? NEG : INK,
          },
        }
      })
      if (bar != null) out.push({ content: '', styles: { halign: 'left', fontStyle: 'normal', textColor: INK } })
      return out
    }
    const head = [[...cols.map((c, i) => ({ content: c.header, styles: { halign: (c.align ?? al[i]) as 'left' | 'right' | 'center' } })), ...(bar != null ? [{ content: 'Share', styles: { halign: 'left' as const } }] : [])]]
    const span = cols.length + (bar != null ? 1 : 0)
    // Group heading row: label on the left, subtotal on the right.
    const groupRow = (g: Group) => {
      const rightSpan = Math.min(4, span - 1)
      return [
        { content: g.label, colSpan: span - rightSpan, styles: { fontStyle: 'bold' as const, fillColor: [248, 250, 252] as RGB, textColor: INK }, _group: g.color },
        { content: rs(g.right ?? ''), colSpan: rightSpan, styles: { fontStyle: 'bold' as const, halign: 'right' as const, fillColor: [248, 250, 252] as RGB, textColor: MUTED } },
      ]
    }
    const body = s.groups
      ? s.groups.flatMap((g) => [groupRow(g), ...g.rows.map((cells) => cell(cells, false))])
      : s.rows.map((cells) => cell(cells, false))
    if (!body.length) body.push([{ content: s.empty ?? 'No data.', colSpan: span, styles: { halign: 'left', fontStyle: 'normal', textColor: MUTED } }] as never)
    const columnStyles: Record<number, { cellWidth: 'wrap' | 'auto' | number }> = {}
    cols.forEach((c, i) => { if (c.pdfWidth) columnStyles[i] = { cellWidth: c.pdfWidth }; else if (numericCol[i]) columnStyles[i] = { cellWidth: 'wrap' } })
    if (bar != null) columnStyles[cols.length] = { cellWidth: 110 }

    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: TOP, bottom: H - BOTTOM },
      head,
      body: body as never,
      foot: s.totals?.map((cells) => cell(cells, true)) as never,
      showFoot: 'lastPage',
      showHead: 'everyPage',
      theme: 'plain',
      tableWidth: 'auto',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: { top: 3.5, bottom: 3.5, left: 5, right: 5 }, textColor: INK, overflow: 'linebreak', valign: 'top', lineColor: RULE, lineWidth: { bottom: 0.4 } },
      headStyles: { fillColor: HEAD, textColor: MUTED, fontStyle: 'bold', fontSize: 7.5, lineWidth: { bottom: 0.8 }, lineColor: [156, 163, 175] },
      footStyles: { fillColor: [255, 255, 255], textColor: INK, fontStyle: 'bold', lineWidth: { top: 0.9, bottom: 0 }, lineColor: INK },
      columnStyles,
      didDrawCell: (d) => {
        // Coloured edge on group heading rows.
        const raw = d.cell.raw as { _group?: string } | undefined
        if (d.section === 'body' && raw && typeof raw === 'object' && raw._group) doc.setFillColor(...hexRGB(raw._group)).rect(d.cell.x, d.cell.y, 3, d.cell.height, 'F')
        // Share bar in the extra column.
        if (bar != null && d.section === 'body' && d.column.index === cols.length && Array.isArray(d.row.raw) && (d.row.raw as unknown[]).length === span) {
          const src = s.groups ? null : s.rows[d.row.index]
          const val = src ? Math.abs(Number(cellParts(src[bar], cols[bar]).v) || 0) : 0
          if (val) {
            const w = (d.cell.width - 10) * (val / barMax)
            doc.setFillColor(...BRAND).rect(d.cell.x + 5, d.cell.y + d.cell.height / 2 - 3, Math.max(0.5, w), 6, 'F')
          }
        }
      },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
    if (s.note) {
      const lines = doc.splitTextToSize(rs(s.note), CW)
      room(lines.length * 9 + 4)
      font(7, 'normal', MUTED).text(lines, M, y + 6)
      y += lines.length * 9
    }
    y += 18
  }

  // Running header (pages 2+) and footer on every page.
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    if (i > 1) {
      doc.setFillColor(...BRAND).rect(0, 0, W, 3, 'F')
      font(7.5, 'bold', MUTED).text(doc.splitTextToSize(r.title, CW - 60)[0], M, 26)
      doc.setDrawColor(...RULE).setLineWidth(0.5).line(M, 34, W - M, 34)
    }
    doc.setDrawColor(...RULE).setLineWidth(0.5).line(M, H - 32, W - M, H - 32)
    font(7, 'normal', MUTED).text('Crop Season Manager · cash basis report', M, H - 20)
    doc.text(`Page ${i} of ${pages}`, W - M, H - 20, { align: 'right' })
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
    if (s.pdfSkip) continue // its numbers are in the table that follows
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
