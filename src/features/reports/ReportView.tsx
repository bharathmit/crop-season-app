import { useState, type CSSProperties, type ReactNode } from 'react'
import { Check, FileSpreadsheet, FileText } from 'lucide-react'
import { Button, ErrorText } from '../../components/ui/form'
import { formatINR } from '../../lib/format'
import { alignOf, cellNumber, cellParts, cellText, docSections, isNumeric, labelInk, STYLE, tintHex, TONE_HEX, type Cell, type Chart, type Col, type Group, type Report, type Section } from './report'
import { downloadExcel, downloadPDF } from './exporters'

// On-screen report in the same document layout as the PDF and Excel files.
export default function ReportView({ report, loading }: { report: Report | null; loading?: boolean }) {
  const [busy, setBusy] = useState<'' | 'pdf' | 'xlsx'>('')
  const [error, setError] = useState('')

  async function run(kind: 'pdf' | 'xlsx') {
    if (!report) return
    setError('')
    setBusy(kind)
    try {
      await (kind === 'pdf' ? downloadPDF(report) : downloadExcel(report))
    } catch (e) {
      setError(`Download failed: ${e instanceof Error ? e.message : String(e)}`)
    }
    setBusy('')
  }

  if (loading && !report) return <p className="text-sm text-stone-500">Loading…</p>
  if (!report) return null
  const sections = docSections(report)
  const made = /Made (\d{2}-\d{2}-\d{4})/.exec(report.subtitle)?.[1]
  const parts = new Set(sections.map((s) => s.part).filter(Boolean))
  // Pair consecutive charts (1+2, 3+4 …) into half-width cells on desktop.
  const half: boolean[] = []
  sections.forEach((s, i) => {
    if (half[i] !== undefined) return
    const pair = !!s.chart && !!sections[i + 1]?.chart
    half[i] = pair
    if (pair) half[i + 1] = true
  })

  return (
    <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 md:p-6">
      {/* Title block */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-green-800">CROP SEASON MANAGER</p>
          <h3 className="text-lg font-bold text-stone-900 md:text-xl">{report.title}</h3>
          {made && <p className="text-xs text-stone-500">Report date: {made}</p>}
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
          <Button tone="secondary" disabled={!!busy} onClick={() => run('pdf')}><FileText className="h-4 w-4 text-red-700" />{busy === 'pdf' ? 'Making…' : 'PDF'}</Button>
          <Button tone="secondary" disabled={!!busy} onClick={() => run('xlsx')}><FileSpreadsheet className="h-4 w-4 text-green-700" />{busy === 'xlsx' ? 'Making…' : 'Excel'}</Button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>

      {/* Headline tiles */}
      {!!report.kpis?.length && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {report.kpis.map((k) => {
            const c = k.color ?? STYLE.brand
            const neg = k.value != null && k.value < 0 && (k.kind ?? 'money') === 'money'
            return (
              <div key={k.label} className="rounded-lg border p-3" style={{ background: tintHex(c, 0.92), borderColor: tintHex(c, 0.65), borderLeft: `4px solid ${c}` }}>
                <p className="text-[11px] font-bold uppercase" style={{ color: c }}>{k.label}</p>
                <p className="mt-1 text-lg font-bold" style={{ color: neg ? STYLE.neg : c }}>{cellText({ v: k.value, k: k.kind ?? 'money' }, { header: '' })}</p>
                {k.sub && <p className="text-[11px] font-bold" style={{ color: neg ? STYLE.neg : c }}>{k.sub}</p>}
              </div>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {sections.map((s, i) => {
          const banner = parts.size > 1 && s.part && s.part !== sections[i - 1]?.part
          return (
            <div key={i} className={`min-w-0 ${half[i] ? '' : 'lg:col-span-2'}`}>
              {banner && <p className="mb-3 rounded-md px-3 py-2 text-sm font-bold text-white" style={{ background: STYLE.brand }}>{s.part}</p>}
              <h4 className="text-base font-bold" style={{ color: STYLE.brand }}>{s.heading}</h4>
              {s.sub && <p className="text-xs text-stone-500">{s.sub}</p>}
              <div className="mt-2">{s.chart ? <ChartView s={s} chart={s.chart} /> : s.kv ? <KeyValues s={s} /> : <DocTable s={s} />}</div>
              {s.note && <p className="mt-2 text-xs text-stone-500">{s.note}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

const isNeg = (c: Cell, col: Col) => {
  const n = cellNumber(c, col)
  return n != null && n < 0
}

// Tick box, two-line text (first line bold) or plain text.
function show(c: Cell, col: Col): ReactNode {
  const { v, k } = cellParts(c, col)
  if (k === 'check') {
    return (
      <span role="img" aria-label={v ? 'Done' : 'Not done'} className={`inline-grid h-5 w-5 place-items-center rounded border align-middle ${v ? 'border-green-700 bg-green-700 text-white' : 'border-stone-300 bg-white'}`}>
        {v ? <Check className="h-3.5 w-3.5" /> : null}
      </span>
    )
  }
  const text = cellText(c, col)
  if (col.pdfTwoLine && text.includes('\n')) {
    const [first, ...rest] = text.split('\n')
    return <><span className="block font-bold text-stone-900">{first}</span>{rest.map((r, i) => <span key={i} className="block text-xs font-normal text-stone-500">{r}</span>)}</>
  }
  if (text.includes('\n')) return text.split('\n').map((r, i) => <span key={i} className="block">{r}</span>)
  return text
}

// Crop details: label / value pairs, 4 columns from tablet up, 2 on phones.
function KeyValues({ s }: { s: Section }) {
  const ink = labelInk(s.tone)
  // Column-first order (matches the PDF): left half, then right half.
  const ordered = s.rows.map((r) => [r[0], r[1]]).concat(s.rows.map((r) => [r[2], r[3]])).filter((p) => cellText(p[0], s.columns[0]))
  if (!ordered.length) return <p className="text-sm text-stone-500">{s.empty ?? 'No data.'}</p>
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] text-sm md:hidden">
        {ordered.map((p, i) => (
          <div key={i} className="contents">
            <dt className="border-b border-slate-200 py-1.5 pl-2 pr-4 font-bold" style={{ color: ink, background: i % 2 ? STYLE.zebra : undefined }}>{cellText(p[0], s.columns[0])}</dt>
            <dd className="border-b border-slate-200 py-1.5 pr-2" style={{ background: i % 2 ? STYLE.zebra : undefined }}>{cellText(p[1], s.columns[1])}</dd>
          </div>
        ))}
      </dl>
      <table className="hidden text-sm md:table">
        <tbody>
          {s.rows.map((r, ri) => (
            <tr key={ri} className="border-b border-slate-200" style={{ background: ri % 2 ? STYLE.zebra : undefined }}>
              {r.map((c, i) => (
                <td key={i} className={`py-1.5 ${i % 2 === 0 ? `pr-4 font-bold ${i === 2 ? 'pl-10' : 'pl-2'}` : 'pr-4'}`} style={i % 2 === 0 ? { color: ink } : undefined}>{cellText(c, s.columns[i])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function DocTable({ s }: { s: Section }) {
  // Bar column after the name (length from the amount, colour per row).
  let cols = s.columns
  let rows = s.rows
  let totals = s.totals
  const barSrc = s.pdfBar && !s.groups ? s.pdfBar.value + 1 : null
  if (barSrc != null) {
    const ins = <T,>(row: T[], v: T) => [row[0], v, ...row.slice(1)]
    cols = ins(cols, { header: '', pdfWidth: 100 })
    rows = rows.map((r) => ins(r, ''))
    totals = totals?.map((r) => ins(r, ''))
  }
  const barMax = barSrc == null ? 1 : Math.max(1, ...rows.map((r) => Math.abs(Number(cellParts(r[barSrc], cols[barSrc]).v) || 0)))
  const tone = TONE_HEX[s.tone ?? 'neutral']
  const ink = labelInk(s.tone)
  // Narrow tables (fixed widths) stay compact like the PDF; wide ones use the full width.
  const fixed = cols.every((c) => c.pdfWidth) ? cols.reduce((x, c) => x + (c.pdfWidth ?? 0), 0) * 1.4 : 0
  const wide = cols.length > 5
  const title = s.titleCol ?? 0
  const groups: { g?: Group; rows: Cell[][] }[] = s.groups ? s.groups.map((g) => ({ g, rows: g.rows })) : [{ rows }]
  const count = groups.reduce((n, x) => n + x.rows.length, 0)
  const align = (c: Col, cell?: Cell) => {
    const a = c.align ?? (cell !== undefined && isNumeric(cellParts(cell, c).k) ? 'right' : alignOf(c))
    return a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left'
  }
  const cellStyle = (cell: Cell, c: Col, i: number, bold = false): { className: string; style?: CSSProperties } => {
    const k = cellParts(cell, c).k
    const label = s.boldFirst && i === 0 && !bold
    return {
      className: `px-1.5 py-1.5 align-top sm:px-2 ${isNumeric(k) || k === 'date' || c.align === 'right' ? 'whitespace-nowrap' : ''} ${align(c, cell)} ${bold || label || c.pdfBold ? 'font-bold' : ''}`,
      style: { color: isNeg(cell, c) ? STYLE.neg : label ? ink : undefined },
    }
  }
  const groupHead = (g: Group) => (
    <div className="flex flex-wrap items-baseline gap-x-4 px-2 py-1.5 font-bold" style={{ background: tintHex(ink, 0.9), color: ink, borderLeft: `4px solid ${g.color}` }}>
      <span>{g.label}</span>
      {g.right && <span>{g.right}</span>}
    </div>
  )
  const bar = (r: Cell[], ri: number) => {
    const val = barSrc == null ? 0 : Math.abs(Number(cellParts(r[barSrc], cols[barSrc]).v) || 0)
    return (
      <div className="h-2 min-w-12 rounded-sm bg-slate-100">
        {!!val && <div className="h-2 rounded-sm" style={{ width: `${(val / barMax) * 100}%`, background: s.rowColors?.[ri] ?? STYLE.brand }} />}
      </div>
    )
  }

  if (!count) {
    return (
      <div className="text-sm" style={{ maxWidth: fixed || undefined }}>
        <div className="px-2 py-1.5 text-xs font-bold" style={{ background: tone.fill, color: tone.text, borderBottom: `2px solid ${tone.line}` }}>{cols.map((c) => c.header).filter(Boolean).join(' · ')}</div>
        <p className="px-2 py-2 text-stone-500">{s.empty ?? 'No data.'}</p>
      </div>
    )
  }

  const table = (
    <table className={`w-full text-xs sm:text-sm ${wide ? 'hidden lg:table' : ''}`} style={{ maxWidth: fixed || undefined }}>
      <thead>
        <tr style={{ background: tone.fill, color: tone.text, borderBottom: `2px solid ${tone.line}` }}>
          {cols.map((c, i) => <th key={i} className={`px-2 py-1.5 text-xs font-bold ${align(c)} ${barSrc != null && i === 1 ? 'hidden sm:table-cell' : ''}`}>{c.header}</th>)}
        </tr>
      </thead>
      {groups.map((x, gi) => (
        <tbody key={gi}>
          {x.g && <tr><td colSpan={cols.length} className="pt-2">{groupHead(x.g)}</td></tr>}
          {x.rows.map((r, ri) => (
            <tr key={ri} className="border-b border-slate-200" style={{ background: ri % 2 ? STYLE.zebra : undefined }}>
              {cols.map((c, i) => {
                if (barSrc != null && i === 1) return <td key={i} className="hidden w-1/4 px-2 py-1.5 align-middle sm:table-cell">{bar(r, ri)}</td>
                const st = cellStyle(r[i], c, i)
                return <td key={i} className={st.className} style={{ ...st.style, ...(i === 0 && x.g ? { borderLeft: `4px solid ${x.g.color}` } : {}) }}>{show(r[i], c)}</td>
              })}
            </tr>
          ))}
        </tbody>
      ))}
      {totals && (
        <tfoot>
          {totals.map((r, ri) => (
            <tr key={ri} style={{ background: tone.foot, borderTop: `2px solid ${tone.line}` }}>
              {cols.map((c, i) => { const st = cellStyle(r[i], c, i, true); return <td key={i} className={`${st.className} ${barSrc != null && i === 1 ? 'hidden sm:table-cell' : ''}`} style={st.style}>{cellText(r[i], c)}</td> })}
            </tr>
          ))}
        </tfoot>
      )}
    </table>
  )
  if (!wide) return <div className="overflow-x-auto">{table}</div>

  // Phone / tablet: entries as cards (title column first, item bold).
  const card = (r: Cell[], key: string | number, zebra: boolean, bold = false, edge?: string) => (
    <li key={key} className="border-b border-slate-200 px-2 py-2 text-sm" style={{ background: bold ? tone.foot : zebra ? STYLE.zebra : undefined, borderLeft: edge ? `4px solid ${edge}` : undefined }}>
      <div className={bold ? 'font-bold' : ''}>{show(r[title], cols[title])}</div>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {cols.map((c, i) => {
          if (i === title) return null
          const text = cellText(r[i], c)
          if (!text || text === '—') return null
          return (
            <div key={i} className="min-w-0">
              <dt className="text-stone-500">{c.header}</dt>
              <dd className={`break-words ${c.pdfBold || bold ? 'font-bold' : 'font-medium'}`} style={{ color: isNeg(r[i], c) ? STYLE.neg : undefined }}>{show(r[i], c)}</dd>
            </div>
          )
        })}
      </dl>
    </li>
  )
  return (
    <>
      {table}
      <div className="lg:hidden">
        {groups.map((x, gi) => (
          <div key={gi} className={x.g ? 'mt-2' : ''}>
            {x.g && groupHead(x.g)}
            <ul>{x.rows.map((r, ri) => card(r, ri, ri % 2 === 1, false, x.g?.color))}</ul>
          </div>
        ))}
        {totals && <ul className="mt-1" style={{ borderTop: `2px solid ${tone.line}` }}>{totals.map((r, ri) => card(r, `t${ri}`, false, true))}</ul>}
      </div>
    </>
  )
}

function ChartView({ s, chart }: { s: Section; chart: Chart }) {
  const max = Math.max(1, ...chart.rows.flatMap((r) => r.values.map((v) => Math.abs(v))))
  const fmt = (v: number) => (chart.money === false ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : formatINR(v))
  return (
    <div className="max-w-3xl">
      {chart.series.length > 1 && (
        <p className="flex flex-wrap gap-3 text-xs text-stone-600">
          {chart.series.map((x) => <span key={x.name} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} />{x.name}</span>)}
        </p>
      )}
      {!chart.rows.length ? (
        <p className="mt-2 text-sm text-stone-500">{s.empty ?? 'No data.'}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {chart.rows.map((r, ri) => (
            <li key={ri} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-x-3 text-sm">
              <span className="truncate font-bold text-stone-800">{r.label}</span>
              <span className="space-y-1">
                {r.values.map((v, i) => (
                  <span key={i} className="block h-2 rounded-sm bg-slate-100">
                    {!!v && <span className="block h-2 rounded-sm" style={{ width: `${(Math.abs(v) / max) * 100}%`, background: chart.series[i]?.color }} />}
                  </span>
                ))}
              </span>
              <span className="text-right text-xs font-bold leading-4">
                {r.values.map((v, i) => <span key={i} className="block" style={{ color: v ? chart.series[i]?.color : STYLE.muted }}>{fmt(v)}</span>)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
