import { cellParts, cellText, isNumeric, isValueOf, type Report } from './report'

// PDF and Excel downloads. Libraries load only when a download is asked for.

export async function downloadPDF(r: Report) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: r.landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  const margin = 36
  const pageH = doc.internal.pageSize.getHeight()
  doc.setFont('helvetica', 'bold').setFontSize(15).text(r.title, margin, margin + 8)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90).text(r.subtitle, margin, margin + 24)
  doc.setTextColor(0)
  let y = margin + 44
  for (const s of r.sections) {
    if (y > pageH - 100) {
      doc.addPage()
      y = margin
    }
    doc.setFont('helvetica', 'bold').setFontSize(11).text(s.heading, margin, y)
    y += 6
    if (s.sub) {
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(90).text(s.sub, margin, y + 8)
      doc.setTextColor(0)
      y += 12
    }
    const align = s.columns.map((c) => (isNumeric(c.kind ?? 'text') ? 'right' : c.kind === 'check' ? 'center' : 'left'))
    const row = (cells: unknown[], bold = false) =>
      s.columns.map((col, i) => {
        const cell = cells[i] as never
        const k = cellParts(cell, col).k
        return { content: cellText(cell, col, true), styles: { halign: (isNumeric(k) ? 'right' : align[i]) as 'left' | 'right' | 'center', fontStyle: bold ? ('bold' as const) : ('normal' as const) } }
      })
    autoTable(doc, {
      startY: y + 4,
      margin: { left: margin, right: margin },
      head: [s.columns.map((c, i) => ({ content: c.header, styles: { halign: align[i] as 'left' | 'right' | 'center' } }))],
      body: s.rows.length ? s.rows.map((cells) => row(cells)) : [[{ content: s.empty ?? 'No data.', colSpan: s.columns.length, styles: { textColor: 120 } }]],
      foot: s.totals?.map((cells) => row(cells, true)),
      showFoot: 'lastPage',
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 4, lineColor: 220, lineWidth: 0.5 },
      headStyles: { fillColor: [21, 128, 61], textColor: 255, fontStyle: 'bold' },
      footStyles: { fillColor: [240, 253, 244], textColor: 20 },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
    if (s.note) {
      const lines = doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(90).splitTextToSize(s.note, doc.internal.pageSize.getWidth() - margin * 2)
      doc.text(lines, margin, y + 2)
      doc.setTextColor(0)
      y += lines.length * 10
    }
    y += 16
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
    data.push([])
    data.push([{ value: s.heading, type: String, fontWeight: 'bold', color: '#166534' }])
    if (s.sub) data.push([{ value: s.sub, type: String, color: '#57534e' }])
    data.push(s.columns.map((c, i) => {
      fit(i, c.header.length)
      return { value: c.header, type: String, fontWeight: 'bold', backgroundColor: '#dcfce7', align: isNumeric(c.kind ?? 'text') ? 'right' : 'left' }
    }))
    if (!s.rows.length) data.push([{ value: s.empty ?? 'No data.', type: String, color: '#78716c' }])
    for (const cells of s.rows) data.push(s.columns.map((c, i) => { fit(i, cellText(cells[i], c).length); return xcell(cells[i], c as never) }))
    for (const cells of s.totals ?? []) data.push(s.columns.map((c, i) => xcell(cells[i], c as never, true)))
    if (s.note) data.push([{ value: s.note, type: String, color: '#57534e' }])
  }
  // Title / note cells span visually; keep column A from growing to their width.
  widths[0] = Math.max(widths[0] ?? 12, 12)
  await writeXlsxFile(data as never, { columns: widths.map((width) => ({ width })), sheet: 'Report' }).toFile(`${r.fileName}.xlsx`)
}
