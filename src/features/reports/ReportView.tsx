import { useState } from 'react'
import { Check, FileSpreadsheet, FileText } from 'lucide-react'
import { Button, ErrorText } from '../../components/ui/form'
import { alignOf, cellNumber, cellParts, cellText, isNumeric, PALETTE_HEX, tintHex, type Cell, type Chart, type Col, type Group, type Report, type Section } from './report'
import { formatINR } from '../../lib/format'
import { downloadExcel, downloadPDF } from './exporters'

// Tick box for check columns; text for everything else.
function show(c: Cell, col: Col) {
  const { v, k } = cellParts(c, col)
  if (k !== 'check') return cellText(c, col)
  return (
    <span role="img" aria-label={v ? 'Done' : 'Not done'} className={`inline-grid h-5 w-5 place-items-center rounded border align-middle ${v ? 'border-green-700 bg-green-700 text-white' : 'border-stone-300 bg-white'}`}>
      {v ? <Check className="h-3.5 w-3.5" /> : null}
    </span>
  )
}

const tone = (c: Cell, col: Col) => {
  const n = cellNumber(c, col)
  return n != null && n < 0 ? 'text-red-700' : ''
}

// On-screen report + PDF / Excel downloads of the same content.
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
  // Pair consecutive charts (1+2, 3+4 …) into half-width cells.
  const half: boolean[] = []
  const shown = report.sections.filter((s) => s.show?.screen !== false)
  shown.forEach((s, i) => {
    if (half[i] !== undefined) return
    const pair = !!s.chart && !!shown[i + 1]?.chart
    half[i] = pair
    if (pair) half[i + 1] = true
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-stone-900">{report.title}</h3>
          <p className="text-xs text-stone-500">{report.subtitle}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
          <Button tone="secondary" disabled={!!busy} onClick={() => run('pdf')}><FileText className="h-4 w-4 text-red-700" />{busy === 'pdf' ? 'Making…' : 'PDF'}</Button>
          <Button tone="secondary" disabled={!!busy} onClick={() => run('xlsx')}><FileSpreadsheet className="h-4 w-4 text-green-700" />{busy === 'xlsx' ? 'Making…' : 'Excel'}</Button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      {/* Two charts in a row sit side by side on desktop; anything else takes the full width. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {shown.map((s, i) => (
          <div key={i} className={half[i] ? '' : 'lg:col-span-2'}>{s.chart ? <ChartView s={s} chart={s.chart} /> : <SectionView s={s} />}</div>
        ))}
      </div>
    </div>
  )
}

function SectionView({ s }: { s: Section }) {
  // Phone: tables of 5+ columns become cards; 8+ columns (entries lists) stay cards until desktop.
  const wide = s.columns.length > 4
  const veryWide = s.columns.length > 7
  // Card title column (check columns sit beside it as tick boxes).
  const title = s.titleCol ?? 0
  const showTable = veryWide ? 'hidden lg:table' : wide ? 'hidden md:table' : ''
  const showCards = veryWide ? 'lg:hidden' : 'md:hidden'
  const al = (c: Col, cell?: Cell) => {
    const a = c.align ?? (cell !== undefined && isNumeric(cellParts(cell, c).k) ? 'right' : alignOf(c))
    return a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left'
  }
  const td = (cell: Cell, c: Col) => {
    const k = cellParts(cell, c).k
    return `py-2 px-2 ${isNumeric(k) || k === 'date' ? 'whitespace-nowrap' : ''} ${al(c, cell)} ${tone(cell, c)}`
  }
  // Groups (coloured heading rows) or plain rows.
  const groups: { g?: Group; rows: Cell[][] }[] = s.groups ? s.groups.map((g) => ({ g, rows: g.rows })) : [{ rows: s.rows }]
  const count = groups.reduce((n, x) => n + x.rows.length, 0)
  const groupHead = (g: Group) => (
    <div className="flex items-baseline justify-between gap-2 rounded-lg px-2 py-1.5 text-sm font-bold" style={{ background: tintHex(g.color), color: '#1c1917', borderLeft: `4px solid ${g.color}` }}>
      <span className="min-w-0 truncate">{g.label}</span>
      {g.right && <span className="shrink-0 text-right text-xs font-semibold">{g.right}</span>}
    </div>
  )
  const row = (r: Cell[], ri: number, g?: Group) => (
    <tr key={ri}>
      {s.columns.map((c, i) => (
        <td key={i} className={`${td(r[i], c)} ${i === 0 ? 'font-medium' : ''}`} style={i === 0 && g ? { borderLeft: `4px solid ${g.color}` } : undefined}>{show(r[i], c)}</td>
      ))}
    </tr>
  )
  const table = (
    <table className={`w-full text-sm ${showTable}`}>
      <thead className="text-xs text-stone-500"><tr>{s.columns.map((c, i) => <th key={i} className={`px-2 py-2 font-medium ${al(c)}`}>{c.header}</th>)}</tr></thead>
      {groups.map((x, gi) => (
        <tbody key={gi} className="divide-y divide-stone-100">
          {x.g && <tr><td colSpan={s.columns.length} className="pt-3 pb-1">{groupHead(x.g)}</td></tr>}
          {x.rows.map((r, ri) => row(r, ri, x.g))}
        </tbody>
      ))}
      {s.totals && (
        <tfoot className="border-t-2 border-stone-200 font-semibold">
          {s.totals.map((r, ri) => <tr key={ri}>{s.columns.map((c, i) => <td key={i} className={td(r[i], c)}>{cellText(r[i], c)}</td>)}</tr>)}
        </tfoot>
      )}
    </table>
  )
  const card = (r: Cell[], key: string | number, bold: boolean, g?: Group) => (
    <li key={key} className={`py-3 text-sm ${bold ? 'font-semibold' : ''}`} style={g ? { borderLeft: `4px solid ${g.color}`, paddingLeft: 8 } : undefined}>
      <p className="flex items-start gap-2 font-medium">
        {s.columns.map((c, i) => (c.kind === 'check' ? <span key={i} className="shrink-0">{show(r[i], c)}</span> : null))}
        <span className="min-w-0">{cellText(r[title], s.columns[title])}</span>
      </p>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {s.columns.map((c, i) => {
          if (i === title || c.kind === 'check') return null
          const cell = r[i]
          const text = cellText(cell, c)
          if (!text || text === '—') return null
          return (
            <div key={i} className="min-w-0">
              <dt className="text-stone-500">{c.header}</dt>
              <dd className={`break-words font-medium text-stone-900 ${tone(cell, c)}`}>{text}</dd>
            </div>
          )
        })}
      </dl>
    </li>
  )

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4">
      <h4 className="text-sm font-bold text-green-900">{s.part ? `${s.part} · ` : ''}{s.heading}</h4>
      {s.sub && <p className="text-xs text-stone-500">{s.sub}</p>}
      <div className="mt-2">
        {!count ? (
          <p className="text-sm text-stone-500">{s.empty ?? 'No data.'}</p>
        ) : (
          <>
            <div className="overflow-x-auto">{table}</div>
            {/* Phone: wide tables become cards (title column first). */}
            {wide && (
              <div className={showCards}>
                {groups.map((x, gi) => (
                  <div key={gi} className={x.g ? 'mt-3' : ''}>
                    {x.g && groupHead(x.g)}
                    <ul className="divide-y divide-stone-100">{x.rows.map((r, ri) => card(r, ri, false, x.g))}</ul>
                  </div>
                ))}
                {s.totals && <ul className="mt-2 divide-y divide-stone-100 border-t-2 border-stone-200">{s.totals.map((r, ri) => card(r, `t${ri}`, true))}</ul>}
              </div>
            )}
          </>
        )}
      </div>
      {s.note && <p className="mt-2 text-xs text-stone-500">{s.note}</p>}
    </section>
  )
}

function ChartView({ s, chart }: { s: Section; chart: Chart }) {
  const max = Math.max(1, ...chart.rows.flatMap((r) => r.values.map((v) => Math.abs(v))))
  const fmt = (v: number) => (chart.money === false ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : formatINR(v))
  const two = chart.series.length > 1
  return (
    <section className="h-full rounded-2xl border border-stone-200 bg-white p-4">
      <h4 className="text-sm font-bold text-green-900">{s.part ? `${s.part} · ` : ''}{s.heading}</h4>
      {s.sub && <p className="text-xs text-stone-500">{s.sub}</p>}
      {two && (
        <p className="mt-1 flex flex-wrap gap-3 text-xs text-stone-600">
          {chart.series.map((x) => <span key={x.name} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} />{x.name}</span>)}
        </p>
      )}
      {!chart.rows.length ? (
        <p className="mt-2 text-sm text-stone-500">{s.empty ?? 'No data.'}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {chart.rows.map((r, ri) => (
            <li key={ri} className="text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate font-medium text-stone-800">{r.label}</span>
                <span className="shrink-0 text-right">
                  {two ? r.values.map((v, i) => <span key={i} className="ml-2 font-semibold" style={{ color: chart.series[i].color }}>{fmt(v)}</span>) : <span className="font-semibold">{fmt(r.values[0])}</span>}
                  {r.extra && <span className="ml-1 text-xs text-stone-500">{r.extra}</span>}
                </span>
              </div>
              {r.values.map((v, i) => (
                <div key={i} className="mt-1 h-2 rounded-full bg-stone-100">
                  <div className="h-2 rounded-full" style={{ width: `${(Math.abs(v) / max) * 100}%`, background: chart.palette ? PALETTE_HEX[ri % PALETTE_HEX.length] : chart.series[i].color }} />
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
      {chart.total && chart.rows.length > 0 && (
        <div className="mt-3 flex items-baseline justify-between gap-2 border-t-2 border-stone-200 pt-2 text-sm font-bold">
          <span>{chart.total.label}</span>
          <span className="shrink-0 text-right">
            {chart.total.values.map((v, i) => <span key={i} className="ml-2">{fmt(v)}</span>)}
            {chart.total.extra && <span className="ml-1 text-xs font-medium text-stone-500">{chart.total.extra}</span>}
          </span>
        </div>
      )}
      {s.note && <p className="mt-2 text-xs text-stone-500">{s.note}</p>}
    </section>
  )
}
