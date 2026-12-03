import { formatDate, formatINR } from '../../lib/format'

// One report model drives the screen view, the PDF and the Excel file.
export type Kind = 'text' | 'money' | 'number' | 'pct' | 'date' | 'check'
export type Col = { header: string; kind?: Kind }
// A cell is a plain value (formatted by its column kind) or a value with its own kind.
export type Cell = string | number | boolean | null | undefined | { v: number | string | null | undefined; k: Kind }
export type Section = { heading: string; sub?: string; columns: Col[]; rows: Cell[][]; totals?: Cell[][]; note?: string; empty?: string; titleCol?: number }
export type Report = { title: string; subtitle: string; fileName: string; sections: Section[]; landscape?: boolean }

export function cellParts(c: Cell, col: Col): { v: Cell; k: Kind } {
  if (c != null && typeof c === 'object') return { v: c.v, k: c.k }
  return { v: c, k: col.kind ?? 'text' }
}

const grouped = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 })

// Text for a cell. `pdf` swaps ₹ for "Rs" (the PDF font has no ₹ sign) and ticks for [x].
export function cellText(c: Cell, col: Col, pdf = false): string {
  const { v, k } = cellParts(c, col)
  if (k === 'check') return v ? (pdf ? '[x]' : '☑') : pdf ? '[ ]' : '☐'
  if (v == null || v === '') return k === 'text' ? '' : '—'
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
