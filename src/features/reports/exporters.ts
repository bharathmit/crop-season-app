import { alignOf, cellParts, cellText, isNumeric, isValueOf, PALETTE_HEX, tint, tintHex, type Report } from './report'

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
    if (s.chart) {
      // Horizontal bars: label | bar(s) | amount(s).
      const ch = s.chart
      const pageW = doc.internal.pageSize.getWidth()
      const labelW = 130, valueW = 150
      const barX = margin + labelW, barW = pageW - margin * 2 - labelW - valueW
      const max = Math.max(1, ...ch.rows.flatMap((r) => r.values.map((v) => Math.abs(v))))
      const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
      const money = (v: number) => (ch.money === false ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : `${v < 0 ? '-' : ''}Rs ${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`)
      y += 8
      if (ch.series.length > 1) {
        let lx = margin
        doc.setFontSize(8)
        for (const x of ch.series) {
          doc.setFillColor(...hex(x.color)).rect(lx, y - 6, 8, 8, 'F')
          doc.setTextColor(60).text(x.name, lx + 11, y + 1)
          lx += 20 + doc.getTextWidth(x.name)
        }
        doc.setTextColor(0)
        y += 12
      }
      if (!ch.rows.length) {
        doc.setFontSize(8).setTextColor(120).text(s.empty ?? 'No data.', margin, y + 4)
        doc.setTextColor(0)
        y += 12
      }
      ch.rows.forEach((r, ri) => {
        const h = r.values.length * 9 + 5
        if (y + h > pageH - margin) {
          doc.addPage()
          y = margin
        }
        doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(40)
        doc.text(doc.splitTextToSize(r.label, labelW - 8)[0], margin, y + 7)
        r.values.forEach((v, i) => {
          const color = ch.palette ? PALETTE_HEX[ri % PALETTE_HEX.length] : ch.series[i].color
          doc.setFillColor(235, 235, 235).rect(barX, y + i * 9 + 1, barW, 7, 'F')
          doc.setFillColor(...hex(color)).rect(barX, y + i * 9 + 1, Math.max(0.5, (Math.abs(v) / max) * barW), 7, 'F')
          doc.text(`${money(v)}${i === 0 && r.extra ? `  ${r.extra.replace(/₹/g, 'Rs ')}` : ''}`, barX + barW + 6, y + i * 9 + 7)
        })
        doc.setTextColor(0)
        y += h
      })
      if (ch.total && ch.rows.length) {
        doc.setDrawColor(200).setLineWidth(1).line(margin, y + 1, pageW - margin, y + 1)
        doc.setFont('helvetica', 'bold').setFontSize(9).text(ch.total.label, margin, y + 12)
        doc.text(`${ch.total.values.map(money).join('   ')}${ch.total.extra ? `  ${ch.total.extra.replace(/₹/g, 'Rs ')}` : ''}`, barX + barW + 6, y + 12)
        doc.setFont('helvetica', 'normal')
        y += 16
      }
      if (s.note) {
        doc.setFontSize(8).setTextColor(90).text(doc.splitTextToSize(s.note, pageW - margin * 2), margin, y + 6)
        doc.setTextColor(0)
        y += 12
      }
      y += 18
      continue
    }
    const align = s.columns.map(alignOf)
    const row = (cells: unknown[], bold = false) =>
      s.columns.map((col, i) => {
        const cell = cells[i] as never
        const k = cellParts(cell, col).k
        return { content: cellText(cell, col, true), styles: { halign: (col.align ?? (isNumeric(k) ? 'right' : align[i])) as 'left' | 'right' | 'center', fontStyle: bold ? ('bold' as const) : ('normal' as const) } }
      })
    autoTable(doc, {
      startY: y + 4,
      margin: { left: margin, right: margin },
      head: [s.columns.map((c, i) => ({ content: c.header, styles: { halign: align[i] as 'left' | 'right' | 'center' } }))],
      body: s.groups
        ? s.groups.flatMap((g) => [
            [{ content: `${g.label}${g.right ? `      ${g.right.replace(/₹/g, 'Rs ')}` : ''}`, colSpan: s.columns.length, styles: { fillColor: tint(g.color), fontStyle: 'bold' as const, textColor: 20 } }],
            ...g.rows.map((cells) => row(cells)),
          ])
        : s.rows.length ? s.rows.map((cells) => row(cells)) : [[{ content: s.empty ?? 'No data.', colSpan: s.columns.length, styles: { textColor: 120 } }]],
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
