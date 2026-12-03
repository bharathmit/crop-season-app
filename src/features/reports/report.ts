import { formatDate, formatINR } from '../../lib/format'

// One report model drives the screen view, the PDF and the Excel file.
export type Kind = 'text' | 'money' | 'number' | 'pct' | 'date' | 'check'
// pdfTwoLine: first line bold, the rest muted (e.g. item over category). pdfBold: bold values.
export type Col = { header: string; kind?: Kind; align?: 'left' | 'right'; pdfWidth?: number; pdfTwoLine?: boolean; pdfBold?: boolean }
// A cell is a plain value (formatted by its column kind) or a value with its own kind.
export type Cell = string | number | boolean | null | undefined | { v: number | string | null | undefined; k: Kind }
// Horizontal bar chart: one or two series per row. `palette`: one colour per row (single series).
export type ChartRow = { label: string; values: number[]; extra?: string }
export type Chart = { series: { name: string; color: string }[]; rows: ChartRow[]; palette?: boolean; money?: boolean; total?: ChartRow }
// Grouped table rows: a coloured heading row (label left, `right` text e.g. subtotal) then its rows.
export type Group = { label: string; color: string; right?: string; rows: Cell[][] }
// A section is a table, or a chart (its columns / rows then hold the same numbers for Excel).
export type Section = { heading: string; sub?: string; columns: Col[]; rows: Cell[][]; totals?: Cell[][]; note?: string; empty?: string; titleCol?: number; chart?: Chart; groups?: Group[]
  // Crop (or other subject) the section belongs to: shown before the heading on screen, as a banner in the PDF when it changes.
  part?: string
  // Document layout (screen, PDF and Excel) when it differs from the plain data layout above.
  pdf?: Partial<Pick<Section, 'columns' | 'rows' | 'groups' | 'totals' | 'sub' | 'note' | 'rowColors' | 'pdfBar' | 'titleCol'>>
  // Header colour: expense (red), income (green), info (blue), neutral (grey).
  tone?: 'expense' | 'income' | 'info' | 'neutral' | 'navy' | 'forest'
  // Label / value pairs without a header row (e.g. crop details in 4 columns).
  kv?: boolean
  // PDF: coloured line under the first cell of each body row (e.g. one colour per stage).
  rowColors?: string[]
  // PDF table width; default narrow for small tables, full width for wide ones.
  pdfTableWidth?: number | 'full'
  // PDF: a bar column after the name, length from column `value` (rowColors give the colours).
  pdfBar?: { value: number }
  // PDF: first column (row names) bold in the table colour.
  boldFirst?: boolean
}
// Headline figures shown as tiles at the top of the PDF.
export type Kpi = { label: string; value: number | null; kind?: Kind; sub?: string; color?: string }
export type Report = { title: string; subtitle: string; fileName: string; sections: Section[]; landscape?: boolean; kpis?: Kpi[] }

export function cellParts(c: Cell, col: Col): { v: Cell; k: Kind } {
  if (c != null && typeof c === 'object') return { v: c.v, k: c.k }
  return { v: c, k: col.kind ?? 'text' }
}

const grouped = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 })

// Text for a cell. `pdf` swaps ₹ for "Rs" (the PDF font has no ₹ sign) and ticks for [x].
export function cellText(c: Cell, col: Col, pdf = false): string {
  const { v, k } = cellParts(c, col)
  if (k === 'check') return v ? (pdf ? '[x]' : '☑') : pdf ? '[ ]' : '☐'
  if (pdf && typeof v === 'string' && k === 'text') return v.replace(/₹/g, 'Rs ')
  if (v === '') return ''
  if (v == null) return k === 'text' ? '' : '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  // Labels in a numeric / date column (e.g. "Expense" in a totals row, "25 qtl") print as they are.
  if (typeof v === 'string' && !isValueOf(v, k)) return v
  if (k === 'money') {
    const n = Number(v)
    if (!pdf) return formatINR(n)
    return `${n < 0 ? '-' : ''}Rs ${grouped(Math.abs(n))}`
  }
  if (k === 'number') return grouped(Number(v))
  if (k === 'pct') return `${grouped(Number(v))}%`
  if (k === 'date') return formatDate(String(v))
  return String(v)
}

// Numeric value for colouring (negative money in red).
export function cellNumber(c: Cell, col: Col): number | null {
  const { v, k } = cellParts(c, col)
  return k === 'money' && v != null && v !== '' ? Number(v) : null
}

export const isNumeric = (k: Kind) => k === 'money' || k === 'number' || k === 'pct'

export const safeName = (s: string) => s.replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim()

// Whether a string value really is a number / ISO date for its kind.
export function isValueOf(v: string, k: Kind) {
  if (k === 'date') return /^\d{4}-\d{2}-\d{2}/.test(v)
  if (k === 'money' || k === 'number' || k === 'pct') return v.trim() !== '' && Number.isFinite(Number(v))
  return true
}

// Bar colours (same order as the app's ExpenseBars palette).
export const PALETTE_HEX = ['#f87171', '#fb923c', '#fbbf24', '#84cc16', '#10b981', '#14b8a6', '#0ea5e9', '#818cf8', '#a78bfa', '#f472b6']
export const EXPENSE_HEX = '#f87171'
export const INCOME_HEX = '#22c55e'

// Chart section; the table form (label + one column per series) is what Excel gets.
export function chartSection(heading: string, chart: Chart, extra?: { sub?: string; note?: string; empty?: string; extraHeader?: string; labelHeader?: string }): Section {
  const kind: Kind = chart.money === false ? 'number' : 'money'
  const columns: Col[] = [{ header: extra?.labelHeader ?? '' }, ...chart.series.map((s) => ({ header: s.name, kind })), ...(extra?.extraHeader ? [{ header: extra.extraHeader }] : [])]
  return {
    heading, sub: extra?.sub, note: extra?.note, empty: extra?.empty ?? 'No data.', chart, columns,
    rows: chart.rows.map((r) => [r.label, ...r.values, ...(extra?.extraHeader ? [r.extra ?? ''] : [])]),
    totals: chart.total ? [[chart.total.label, ...chart.total.values, ...(extra?.extraHeader ? [chart.total.extra ?? ''] : [])]] : undefined,
  }
}

// "Aug 2026" from an ISO date.
export function monthLabel(iso: string | null | undefined) {
  if (!iso) return ''
  const [y, m] = iso.slice(0, 7).split('-').map(Number)
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}

// Expense vs income per month (first → last entry month), as chart rows.
export function monthRows(lines: { start_date: string; entry_type: string; net_amount: number }[]) {
  if (!lines.length) return []
  const keys = lines.map((l) => l.start_date.slice(0, 7)).sort()
  let [y, m] = keys[0].split('-').map(Number)
  const last = keys[keys.length - 1]
  const out: { label: string; values: number[] }[] = []
  for (let guard = 0; guard < 120; guard++) {
    const k = `${y}-${String(m).padStart(2, '0')}`
    const of = (t: string) => lines.filter((l) => l.entry_type === t && l.start_date.startsWith(k)).reduce((s, l) => s + Number(l.net_amount), 0)
    out.push({ label: monthLabel(k), values: [of('expense'), of('income')] })
    if (k >= last) break
    m += 1
    if (m > 12) { m = 1; y += 1 }
  }
  return out
}

// Column alignment: explicit, else numbers right, ticks centred, text left.
export const alignOf = (c: Col): 'left' | 'right' | 'center' => c.align ?? (isNumeric(c.kind ?? 'text') ? 'right' : c.kind === 'check' ? 'center' : 'left')

// Light tint of a #rrggbb colour (mix with white), for group heading rows.
export function tint(hex: string, amount = 0.85): [number, number, number] {
  return [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount) + 255 * amount)) as [number, number, number]
}
export const tintHex = (hex: string, amount = 0.85) => `#${tint(hex, amount).map((n) => n.toString(16).padStart(2, '0')).join('')}`

// The sections as every view shows them (document layout applied).
export const docSections = (r: Report): Section[] => r.sections.map((s) => ({ ...s, ...s.pdf }))

// Shared report styling (screen, PDF, Excel).
export const STYLE = {
  ink: '#1f2937', muted: '#6b7280', rule: '#cbd5e1', brand: '#166534', neg: '#b91c1c', zebra: '#f4f6f9',
}
export const TONE_HEX: Record<string, { fill: string; text: string; line: string; foot: string }> = {
  expense: { fill: '#fee2e2', text: '#991b1b', line: '#f87171', foot: '#fee2e2' },
  income: { fill: '#dcfce7', text: '#166534', line: '#4ade80', foot: '#dcfce7' },
  info: { fill: '#dbeafe', text: '#1e40af', line: '#60a5fa', foot: '#dbeafe' },
  neutral: { fill: '#f1f5f9', text: '#334155', line: '#94a3b8', foot: '#f1f5f9' },
  navy: { fill: '#1e3a5f', text: '#ffffff', line: '#1e3a5f', foot: '#e2e8f0' },
  forest: { fill: '#155e3b', text: '#ffffff', line: '#155e3b', foot: '#dcfce7' },
}
// Colour for row labels / group headings in a table of this tone.
export const labelInk = (tone: Section['tone']) => (tone === 'navy' || tone === 'forest' ? TONE_HEX[tone].fill : TONE_HEX[tone ?? 'neutral'].text)
