import { useMemo, useState } from 'react'
import { Field, ErrorText, Select } from '../../components/ui/form'
import { formatAcres, formatDate, todayISO } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { useRows } from '../../lib/useRows'
import { useFarms } from '../farms/data'
import { useCrops, type CropWithStage } from '../crops/data'
import { DateRangeFields, PickList, Segmented, usePicked } from './filters'
import ReportView from './ReportView'
import { safeName, type Cell, type Report, type Section } from './report'

type Status = 'active' | 'closed' | 'all'
type Name = 'pl' | 'compare' | 'checklist'
type Profit = {
  crop_id: string; revenue: number; expense: number; profit: number; revenue_per_acre: number; expense_per_acre: number; profit_per_acre: number
  roi_pct: number | null; cost_benefit_ratio: number | null; net_yield_qtl: number | null; profit_per_qtl: number | null; produce_price_per_qtl: number | null
  breakeven_yield_qtl_per_acre: number | null; breakeven_price_per_qtl: number | null
}
type StageRow = { crop_id: string; stage_name: string; sort_order: number; expense_net: number; expense_per_acre: number; share_pct: number | null }
type CatRow = { crop_id: string; category_name: string; entry_type: string; sort_order: number; net_total: number; net_per_acre: number; share_pct: number | null }
type TaskRow = { crop_id: string; title: string; type: string | null; due_date: string | null; status: 'open' | 'done'; done_on: string | null; sort_order: number; stage: { name: string; sort_order: number } | null }
type Data = { profits: Profit[]; stages: StageRow[]; cats: CatRow[] }

const REPORTS: { key: Name; label: string }[] = [
  { key: 'pl', label: 'Profit / loss' },
  { key: 'compare', label: 'Compare 2 crops' },
  { key: 'checklist', label: 'Crops check list' },
]

// A crop is in the date range if its season (sowing / added date → harvest date, or today while growing) overlaps it.
function cropInRange(c: CropWithStage, from: string, to: string) {
  const start = (c.sowing_date ?? c.created_at).slice(0, 10)
  const end = (c.harvest_date ?? todayISO()).slice(0, 10)
  return (!to || start <= to) && (!from || end >= from)
}

const cropLabel = (c: { crop_name: string; variety: string | null; season: string; season_year: number }) =>
  `${c.crop_name}${c.variety ? ` (${c.variety})` : ''} · ${c.season} ${c.season_year}`

const m = (v: number | null | undefined): Cell => ({ v, k: 'money' })
const n = (v: number | null | undefined, unit = ''): Cell => (v == null ? { v: null, k: 'number' } : unit ? `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${unit}` : { v, k: 'number' })
const pct = (v: number | null | undefined): Cell => ({ v, k: 'pct' })
const perAc = (v: number | null | undefined, acres: number) => (v == null || !acres ? null : Math.round((Number(v) / acres) * 100) / 100)
const CASH_NOTE = 'Cash basis: own labour and farm-made inputs are not costed. Break-even yield = expense per acre ÷ average sale price (shown after a produce sale in quintals is entered).'

function plRows(p: Profit | undefined, acres: number): Cell[][] {
  return [
    ['Total revenue', m(p?.revenue ?? 0), m(p?.revenue_per_acre ?? 0)],
    ['Total expense', m(p?.expense ?? 0), m(p?.expense_per_acre ?? 0)],
    ['Net profit / loss', m(p?.profit ?? 0), m(p?.profit_per_acre ?? 0)],
    ['ROI', pct(p?.roi_pct), ''],
    ['Cost-benefit ratio (revenue ÷ expense)', n(p?.cost_benefit_ratio), ''],
    ['Net yield', n(p?.net_yield_qtl, 'qtl'), n(perAc(p?.net_yield_qtl, acres), 'qtl')],
    ['Average sale price / qtl', m(p?.produce_price_per_qtl), ''],
    ['Profit per quintal', m(p?.profit_per_qtl), ''],
    ['Break-even yield (qtl / acre)', '', n(p?.breakeven_yield_qtl_per_acre, 'qtl')],
    ['Break-even price / qtl', m(p?.breakeven_price_per_qtl), ''],
  ]
}

export default function CropReports() {
  const farms = useFarms()
  const crops = useCrops()
  const today = todayISO()
  const [from, setFrom] = useState(`${Number(today.slice(0, 4)) - 1}${today.slice(4)}`)
  const [to, setTo] = useState(today)
  const [status, setStatus] = useState<Status>('active')
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [name, setName] = useState<Name>('pl')
  const [pickA, setPickA] = useState('')
  const [pickB, setPickB] = useState('')

  const farmName = (id: string) => farms.data?.find((f) => f.id === id)?.name ?? ''
  const multiFarm = (farms.data?.length ?? 0) > 1
  const list = (crops.data ?? []).filter((c) => (status === 'all' || (status === 'closed') === (c.status === 'closed')) && cropInRange(c, from, to))
  const items = list.map((c) => ({ id: c.id, label: cropLabel(c), sub: `${multiFarm ? `${farmName(c.farm_id)} · ` : ''}${formatAcres(c.area_acres)} · ${c.status === 'closed' ? 'Closed' : (c.current_stage?.name ?? c.status)}` }))
  const { picked, onChange } = usePicked(items, excluded, setExcluded)
  const chosen = list.filter((c) => picked.has(c.id))

  // Compare: two crops from the filtered list (defaults: first two ticked).
  const a = list.find((c) => c.id === pickA) ?? chosen[0] ?? list[0]
  const b = list.find((c) => c.id === pickB && c.id !== a?.id) ?? [...chosen, ...list].find((c) => c.id !== a?.id)
  const ids = name === 'compare' ? [a?.id, b?.id].filter(Boolean) as string[] : chosen.map((c) => c.id)
  const idKey = ids.join(',')

  const money = useRows<Data>(async () => {
    if (!ids.length || name === 'checklist') return { data: { profits: [], stages: [], cats: [] }, error: null }
    const [p, s, c] = await Promise.all([
      supabase.from('v_crop_profit').select('*').in('crop_id', ids).returns<Profit[]>(),
      supabase.from('v_crop_stage_summary').select('crop_id, stage_name, sort_order, expense_net, expense_per_acre, share_pct').in('crop_id', ids).order('sort_order').returns<StageRow[]>(),
      supabase.from('v_category_summary').select('crop_id, category_name, entry_type, sort_order, net_total, net_per_acre, share_pct').eq('scope', 'crop').in('crop_id', ids).order('entry_type').order('sort_order').returns<CatRow[]>(),
    ])
    const error = p.error ?? s.error ?? c.error
    return { data: error ? null : { profits: p.data ?? [], stages: s.data ?? [], cats: c.data ?? [] }, error }
  }, [idKey, name])
  const tasks = useRows<TaskRow[]>(async () => {
    if (!ids.length || name !== 'checklist') return { data: [], error: null }
    return supabase.from('tasks').select('crop_id, title, type, due_date, status, done_on, sort_order, stage:crop_stages(name, sort_order)').in('crop_id', ids).returns<TaskRow[]>()
  }, [idKey, name])

  const report = useMemo<Report | null>(() => {
    const range = from || to ? `${from ? formatDate(from) : '…'} to ${to ? formatDate(to) : '…'}` : 'All dates'
    const statusText = status === 'all' ? 'Active and closed' : status === 'active' ? 'Active' : 'Closed'
    const made = `Made ${formatDate(today)}`
    const sub = (c: CropWithStage) => `${multiFarm ? `${farmName(c.farm_id)} · ` : ''}${formatAcres(c.area_acres)}`

    if (name === 'compare') {
      if (!a || !b || !money.data) return null
      const pa = money.data.profits.find((p) => p.crop_id === a.id)
      const pb = money.data.profits.find((p) => p.crop_id === b.id)
      const diff = (x: number | null | undefined, y: number | null | undefined) => (x == null || y == null ? null : Math.round((Number(x) - Number(y)) * 100) / 100)
      const cols = [{ header: '' }, { header: 'A total', kind: 'money' as const }, { header: 'A / acre', kind: 'money' as const }, { header: 'B total', kind: 'money' as const }, { header: 'B / acre', kind: 'money' as const }, { header: 'A - B / acre', kind: 'money' as const }]
      const line = (label: string, x: number | null | undefined, xa: number | null | undefined, y: number | null | undefined, ya: number | null | undefined): Cell[] => [label, x ?? 0, xa ?? 0, y ?? 0, ya ?? 0, diff(xa ?? 0, ya ?? 0)]
      // Rows matched by name; order by first appearance (stage order / category order).
      const matched = <T,>(rows: T[], key: (r: T) => string, amt: (r: T) => number) => {
        const names: string[] = []
        for (const r of rows) if (!names.includes(key(r))) names.push(key(r))
        return names.map((nm) => {
          const of = (id: string) => rows.filter((r) => key(r) === nm && (r as { crop_id: string }).crop_id === id).reduce((s, r) => s + amt(r), 0)
          const x = of(a.id), y = of(b.id)
          return line(nm, x, perAc(x, a.area_acres), y, perAc(y, b.area_acres))
        })
      }
      const stageRows = [...money.data.stages].sort((p, q) => p.sort_order - q.sort_order)
      const exp = money.data.cats.filter((c) => c.entry_type === 'expense')
      const inc = money.data.cats.filter((c) => c.entry_type === 'income')
      const ab = `A: ${cropLabel(a)}, ${sub(a)} · B: ${cropLabel(b)}, ${sub(b)}`
      const sections: Section[] = [
        {
          heading: 'Profit / loss', sub: ab, columns: [{ header: 'Metric' }, ...cols.slice(1)],
          rows: [
            line('Total revenue', pa?.revenue, pa?.revenue_per_acre, pb?.revenue, pb?.revenue_per_acre),
            line('Total expense', pa?.expense, pa?.expense_per_acre, pb?.expense, pb?.expense_per_acre),
            line('Net profit / loss', pa?.profit, pa?.profit_per_acre, pb?.profit, pb?.profit_per_acre),
            ['ROI', pct(pa?.roi_pct), '', pct(pb?.roi_pct), '', ''],
            ['Net yield', n(pa?.net_yield_qtl, 'qtl'), n(perAc(pa?.net_yield_qtl, a.area_acres), 'qtl'), n(pb?.net_yield_qtl, 'qtl'), n(perAc(pb?.net_yield_qtl, b.area_acres), 'qtl'), ''],
            ['Average sale price / qtl', m(pa?.produce_price_per_qtl), '', m(pb?.produce_price_per_qtl), '', ''],
          ],
          note: 'Per acre values make crops of different sizes comparable. A - B / acre: positive means A is higher.',
        },
        { heading: 'Expense by stage', columns: [{ header: 'Stage' }, ...cols.slice(1)], rows: matched(stageRows, (r) => r.stage_name, (r) => Number(r.expense_net)), empty: 'No expenses.' },
        { heading: 'Expense by category', columns: [{ header: 'Category' }, ...cols.slice(1)], rows: matched(exp, (r) => r.category_name, (r) => Number(r.net_total)), empty: 'No expenses.' },
        { heading: 'Income by category', columns: [{ header: 'Category' }, ...cols.slice(1)], rows: matched(inc, (r) => r.category_name, (r) => Number(r.net_total)), empty: 'No income yet.' },
      ]
      return { title: 'Compare 2 crops · Profit / loss', subtitle: `${cropLabel(a)} vs ${cropLabel(b)} · ${made}`, fileName: safeName(`Compare ${a.crop_name} ${a.season} ${a.season_year} vs ${b.crop_name} ${b.season} ${b.season_year}`), sections, landscape: true }
    }

    if (!chosen.length) return null
    const subtitle = `${chosen.length} ${chosen.length === 1 ? 'crop' : 'crops'} · ${statusText} · ${range} · ${made}`

    if (name === 'checklist') {
      if (!tasks.data) return null
      const sections: Section[] = chosen.map((c) => {
        const rows = tasks.data!.filter((t) => t.crop_id === c.id).sort((x, y) => (x.stage?.sort_order ?? 999) - (y.stage?.sort_order ?? 999) || x.sort_order - y.sort_order)
        const done = rows.filter((t) => t.status === 'done').length
        return {
          heading: cropLabel(c), sub: `${sub(c)} · Current stage: ${c.current_stage?.name ?? '—'} · ${done} of ${rows.length} done`,
          columns: [{ header: 'Done', kind: 'check' }, { header: 'Stage' }, { header: 'Task' }, { header: 'Type' }, { header: 'Due', kind: 'date' }, { header: 'Done on', kind: 'date' }],
          rows: rows.map((t) => [t.status === 'done', t.stage?.name ?? '—', t.title, t.type ? t.type[0].toUpperCase() + t.type.slice(1) : 'Own', t.due_date, t.done_on]),
          empty: 'No tasks.',
          titleCol: 2,
        }
      })
      return { title: 'Crops check list', subtitle, fileName: safeName(`Crops check list ${today}`), sections }
    }

    if (!money.data) return null
    const sections: Section[] = []
    if (chosen.length > 1) {
      const ps = chosen.map((c) => ({ c, p: money.data!.profits.find((p) => p.crop_id === c.id) }))
      const sum = (k: 'revenue' | 'expense' | 'profit') => ps.reduce((s, x) => s + Number(x.p?.[k] ?? 0), 0)
      const acres = chosen.reduce((s, c) => s + Number(c.area_acres), 0)
      sections.push({
        heading: 'All selected crops',
        columns: [{ header: 'Crop' }, { header: 'Acres', kind: 'number' }, { header: 'Revenue', kind: 'money' }, { header: 'Expense', kind: 'money' }, { header: 'Profit / loss', kind: 'money' }, { header: 'Profit / acre', kind: 'money' }, { header: 'ROI', kind: 'pct' }],
        rows: ps.map(({ c, p }) => [cropLabel(c), c.area_acres, p?.revenue ?? 0, p?.expense ?? 0, p?.profit ?? 0, p?.profit_per_acre ?? 0, p?.roi_pct]),
        totals: [['Total', acres, sum('revenue'), sum('expense'), sum('profit'), perAc(sum('profit'), acres), sum('expense') ? Math.round((1000 * sum('profit')) / sum('expense')) / 10 : null]],
      })
    }
    for (const c of chosen) {
      const p = money.data.profits.find((x) => x.crop_id === c.id)
      const st = money.data.stages.filter((s) => s.crop_id === c.id)
      const cats = money.data.cats.filter((s) => s.crop_id === c.id)
      sections.push({ heading: `${cropLabel(c)} · Profit / loss`, sub: sub(c), columns: [{ header: 'Metric' }, { header: 'Total' }, { header: 'Per acre' }], rows: plRows(p, c.area_acres), note: CASH_NOTE })
      sections.push({
        heading: `${cropLabel(c)} · Expense by stage`,
        columns: [{ header: 'Stage' }, { header: 'Expense', kind: 'money' }, { header: 'Per acre', kind: 'money' }, { header: '%', kind: 'pct' }],
        rows: st.map((s) => [s.stage_name, s.expense_net, s.expense_per_acre, s.share_pct ?? 0]),
        totals: [['Total', p?.expense ?? 0, p?.expense_per_acre ?? 0, 100]],
      })
      sections.push({
        heading: `${cropLabel(c)} · By category`,
        columns: [{ header: 'Category' }, { header: 'Type' }, { header: 'Net', kind: 'money' }, { header: 'Per acre', kind: 'money' }, { header: '% of type', kind: 'pct' }],
        rows: cats.map((x) => [x.category_name, x.entry_type === 'income' ? 'Income' : 'Expense', x.net_total, x.net_per_acre, x.share_pct]),
        empty: 'No entries yet.',
      })
    }
    return { title: 'Crops profit / loss', subtitle, fileName: safeName(`Crops profit loss ${today}`), sections }
  }, [name, a, b, chosen, money.data, tasks.data, from, to, status, today, multiFarm, farms.data]) // eslint-disable-line react-hooks/exhaustive-deps

  const loading = crops.loading || (name === 'checklist' ? tasks.loading : money.loading)

  return (
    <div className="space-y-4">
      <ErrorText>{farms.error ?? crops.error ?? money.error ?? tasks.error}</ErrorText>
      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-200 bg-stone-50/60 p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <DateRangeFields from={from} to={to} setFrom={setFrom} setTo={setTo} />
          <div>
            <p className="mb-1 text-sm font-medium text-stone-700">Status</p>
            <Segmented label="Status" value={status} onChange={setStatus} options={[{ key: 'active', label: 'Active' }, { key: 'closed', label: 'Closed' }, { key: 'all', label: 'All' }]} />
          </div>
          <p className="text-xs text-stone-500">A crop is listed when its season (sowing → harvest, or today while growing) falls in the dates.</p>
        </div>
        {name === 'compare' ? (
          <div className="space-y-3">
            <Field label="Crop A">
              <Select value={a?.id ?? ''} onChange={(e) => setPickA(e.target.value)} disabled={!list.length}>
                {list.map((c) => <option key={c.id} value={c.id}>{cropLabel(c)}</option>)}
              </Select>
            </Field>
            <Field label="Crop B">
              <Select value={b?.id ?? ''} onChange={(e) => setPickB(e.target.value)} disabled={list.length < 2}>
                {list.filter((c) => c.id !== a?.id).map((c) => <option key={c.id} value={c.id}>{cropLabel(c)}</option>)}
              </Select>
            </Field>
            {list.length < 2 && <p className="text-sm text-amber-700">Widen the dates or status to have two crops to compare.</p>}
          </div>
        ) : (
          <PickList label="Crops" items={items} picked={picked} onChange={onChange} />
        )}
      </section>

      <div>
        <p className="mb-1 text-sm font-medium text-stone-700">Report</p>
        <Segmented label="Report" value={name} onChange={setName} options={REPORTS} />
      </div>

      {name === 'compare' ? (
        list.length >= 2 && <ReportView report={report} loading={loading} />
      ) : !chosen.length ? (
        <p className="rounded-2xl border border-dashed border-stone-200 p-6 text-center text-sm text-stone-500">Tick at least one crop to see the report.</p>
      ) : (
        <ReportView report={report} loading={loading} />
      )}
    </div>
  )
}
