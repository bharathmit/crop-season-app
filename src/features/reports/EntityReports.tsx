import { useState } from 'react'
import { ErrorText } from '../../components/ui/form'
import PeriodFilter from '../../components/PeriodFilter'
import { formatDate, formatINR, todayISO } from '../../lib/format'
import { usePeriod } from '../../lib/period'
import { supabase } from '../../lib/supabase'
import { useRows } from '../../lib/useRows'
import { PickList, Segmented, usePicked } from './filters'
import ReportView from './ReportView'
import { chartSection, EXPENSE_HEX, INCOME_HEX, monthRows, safeName, type Report, type Section } from './report'

type Kind = 'machinery' | 'farm'
type Use = 'in' | 'out' | 'all'
type Entity = { id: string; name: string; is_active: boolean; sub: string }
type Entry = {
  id: string; farm_id: string; machinery_id: string | null; entry_type: 'expense' | 'income'; start_date: string; quantity: number | null; unit: string | null; rate: number | null
  amount: number; govt_support: number; net_amount: number; party: string | null; remarks: string | null; item: { name: string; category: { name: string } | null } | null
}

const PERIOD_TEXT = { month: 'This month', year: 'This year', custom: '', all: 'All dates' } as const

// Machinery / Farm tab: period, In use / Not in use, tick list, and the Entries list report.
// Amounts have no per acre (owner decision for farm and machinery).
export default function EntityReports({ kind }: { kind: Kind }) {
  const period = usePeriod('year')
  const [use, setUse] = useState<Use>('in')
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const today = todayISO()
  const noun = kind === 'machinery' ? 'Machines' : 'Farms'

  const entities = useRows<Entity[]>(async () => {
    if (kind === 'farm') {
      const r = await supabase.from('farms').select('id, name, is_active, area_acres, location').order('created_at')
      return { data: (r.data ?? []).map((f) => ({ id: f.id, name: f.name, is_active: f.is_active, sub: [`${Number(f.area_acres)} acres`, f.location].filter(Boolean).join(' · ') })), error: r.error }
    }
    const r = await supabase.from('machinery').select('id, name, is_active, type, farm:farms(name)').order('name').returns<{ id: string; name: string; is_active: boolean; type: string | null; farm: { name: string } | null }[]>()
    return { data: (r.data ?? []).map((m) => ({ id: m.id, name: m.name, is_active: m.is_active, sub: [m.type, m.farm?.name].filter(Boolean).join(' · ') })), error: r.error }
  }, [kind])

  const list = (entities.data ?? []).filter((e) => use === 'all' || e.is_active === (use === 'in'))
  const items = list.map((e) => ({ id: e.id, label: e.name, sub: e.sub }))
  const { picked, onChange } = usePicked(items, excluded, setExcluded)
  const chosen = list.filter((e) => picked.has(e.id))
  const ids = chosen.map((e) => e.id)
  const { from, to } = period.range

  const entries = useRows<Entry[]>(async () => {
    if (!ids.length) return { data: [], error: null }
    let q = supabase
      .from('transactions')
      .select('id, farm_id, machinery_id, entry_type, start_date, quantity, unit, rate, amount, govt_support, net_amount, party, remarks, item:items(name, category:categories(name))')
      .eq('scope', kind)
      .in(kind === 'machinery' ? 'machinery_id' : 'farm_id', ids)
    if (from) q = q.gte('start_date', from)
    if (to) q = q.lte('start_date', to)
    return q.order('start_date').order('created_at').returns<Entry[]>()
  }, [kind, ids.join(','), from, to])

  let report: Report | null = null
  if (chosen.length && entries.data) {
    const of = (e: Entity) => entries.data!.filter((t) => (kind === 'machinery' ? t.machinery_id : t.farm_id) === e.id)
    const total = (rows: Entry[], type: Entry['entry_type']) => rows.filter((t) => t.entry_type === type).reduce((s, t) => s + Number(t.net_amount), 0)
    const range = period.key === 'custom' ? `${from ? formatDate(from) : '…'} to ${to ? formatDate(to) : '…'}` : PERIOD_TEXT[period.key]
    const sections: Section[] = []
    // Graphs first (all ticked machines / farms together), then the entries.
    const all = entries.data
    const expTotal = total(all, 'expense')
    const byCat = new Map<string, number>()
    for (const t of all) if (t.entry_type === 'expense') byCat.set(t.item?.category?.name ?? '—', (byCat.get(t.item?.category?.name ?? '—') ?? 0) + Number(t.net_amount))
    sections.push(chartSection('Expense by category', { series: [{ name: 'Amount', color: EXPENSE_HEX }], palette: true, rows: [...byCat].sort((x, y) => y[1] - x[1]).map(([label, v]) => ({ label, values: [v], extra: expTotal ? `${Math.round((v / expTotal) * 1000) / 10}%` : '' })) }, { empty: 'No expenses in this period.', extraHeader: '%', labelHeader: 'Category' }))
    sections.push(chartSection('Expense vs income by month', { series: [{ name: 'Expense', color: EXPENSE_HEX }, { name: 'Income', color: INCOME_HEX }], rows: monthRows(all) }, { empty: 'No entries in this period.', labelHeader: 'Month' }))
    if (chosen.length > 1) {
      sections.push({
        heading: `All selected ${noun.toLowerCase()}`,
        tone: 'info',
        columns: [{ header: kind === 'machinery' ? 'Machine' : 'Farm' }, { header: 'Entries', kind: 'number' }, { header: 'Expense', kind: 'money' }, { header: 'Income', kind: 'money' }, { header: 'Net', kind: 'money' }],
        rows: chosen.map((e) => { const r = of(e); const x = total(r, 'expense'), y = total(r, 'income'); return [e.name, r.length, x, y, y - x] }),
        totals: [['Total', all.length, total(all, 'expense'), total(all, 'income'), total(all, 'income') - total(all, 'expense')]],
      })
    }
    for (const e of chosen) {
      const rows = of(e)
      const x = total(rows, 'expense'), y = total(rows, 'income')
      sections.push({
        heading: e.name,
        sub: `${e.sub ? `${e.sub} · ` : ''}${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`,
        columns: [{ header: 'Date', kind: 'date' }, { header: 'Type' }, { header: 'Category' }, { header: 'Item' }, { header: 'Qty', kind: 'number' }, { header: 'Unit' }, { header: 'Rate', kind: 'money' }, { header: 'Amount', kind: 'money' }, { header: 'Subsidy', kind: 'money' }, { header: 'Net', kind: 'money' }, { header: 'Supplier / buyer' }, { header: 'Remarks' }],
        rows: rows.map((t) => [t.start_date, t.entry_type === 'income' ? 'Income' : 'Expense', t.item?.category?.name ?? '', t.item?.name ?? '', t.quantity, t.unit, t.rate, t.amount, Number(t.govt_support) || null, t.net_amount, t.party, t.remarks]),
        totals: rows.length ? [['Expense', '', '', '', '', '', '', '', '', x, '', ''], ['Income', '', '', '', '', '', '', '', '', y, '', ''], ['Net', '', '', '', '', '', '', '', '', y - x, '', '']] : undefined,
        empty: 'No entries in this period.',
        tone: 'navy',
        // PDF: compact columns so the list fits A4 portrait.
        pdf: {
          titleCol: 2,
          columns: [{ header: 'Date', kind: 'date', pdfWidth: 54 }, { header: 'Type', pdfWidth: 46 }, { header: 'Item / category', pdfWidth: 128, pdfTwoLine: true }, { header: 'Qty × rate', align: 'right', pdfWidth: 96 }, { header: 'Net', kind: 'money', pdfWidth: 64, pdfBold: true }, { header: 'Supplier / remarks' }],
          rows: rows.map((t) => [
            t.start_date, t.entry_type === 'income' ? 'Income' : 'Expense',
            `${t.item?.name ?? ''}${t.item?.category?.name ? `\n${t.item.category.name}` : ''}`,
            t.quantity != null ? `${Number(t.quantity).toLocaleString('en-IN')} ${t.unit ?? ''}${t.rate != null ? ` × ${formatINR(t.rate)}` : ''}`.trim() : '',
            t.net_amount, [t.party, t.remarks].filter(Boolean).join('\n'),
          ]),
          totals: rows.length ? [['Expense', '', '', '', x, ''], ['Income', '', '', '', y, ''], ['Net', '', '', '', y - x, '']] : undefined,
        },
      })
    }
    report = {
      title: `${kind === 'machinery' ? 'Machinery' : 'Farm'} entries list`,
      subtitle: `${chosen.length} ${chosen.length === 1 ? noun.toLowerCase().slice(0, -1) : noun.toLowerCase()} · ${use === 'all' ? 'In use and not in use' : use === 'in' ? 'In use' : 'Not in use'} · ${range} · Made ${formatDate(today)}`,
      fileName: safeName(`${kind === 'machinery' ? 'Machinery' : 'Farm'} entries ${today}`),
      sections,
    }
  }

  return (
    <div className="space-y-4">
      <ErrorText>{entities.error ?? entries.error}</ErrorText>
      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-200 bg-stone-50/60 p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-sm font-medium text-stone-700">Dates</p>
            <PeriodFilter period={period} />
          </div>
          <div>
            <p className="mb-1 text-sm font-medium text-stone-700">Status</p>
            <Segmented label="Status" value={use} onChange={setUse} options={[{ key: 'in', label: 'In use' }, { key: 'out', label: 'Not in use' }, { key: 'all', label: 'All' }]} />
          </div>
        </div>
        <PickList label={noun} items={items} picked={picked} onChange={onChange} />
      </section>

      <div>
        <p className="mb-1 text-sm font-medium text-stone-700">Report</p>
        <Segmented label="Report" value="entries" onChange={() => {}} options={[{ key: 'entries', label: 'Entries list' }]} />
      </div>

      {!chosen.length ? (
        <p className="rounded-2xl border border-dashed border-stone-200 p-6 text-center text-sm text-stone-500">Tick at least one {kind === 'machinery' ? 'machine' : 'farm'} to see the report.</p>
      ) : (
        <ReportView report={report} loading={entries.loading} />
      )}
    </div>
  )
}
