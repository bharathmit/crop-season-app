import { useState } from 'react'
import { Field, ErrorText, Select } from '../../components/ui/form'
import { capitalize, daysSince, formatAcres, formatDate, todayISO } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { useRows } from '../../lib/useRows'
import { useFarms } from '../farms/data'
import { useCrops, type CropWithStage } from '../crops/data'
import { DateRangeFields, Segmented } from './filters'
import ReportView from './ReportView'
import { chartSection, EXPENSE_HEX, INCOME_HEX, monthLabel, monthRows, safeName, type Cell, type Report, type Section } from './report'

type Status = 'all' | 'active' | 'closed'
type Name = 'pl' | 'compare' | 'checklist'
type Profit = {
  crop_id: string; revenue: number; expense: number; profit: number; revenue_per_acre: number; expense_per_acre: number; profit_per_acre: number
  roi_pct: number | null; cost_benefit_ratio: number | null; net_yield_qtl: number | null; profit_per_qtl: number | null; produce_price_per_qtl: number | null
  breakeven_yield_qtl_per_acre: number | null; breakeven_price_per_qtl: number | null
}
type StageRow = { crop_id: string; stage_name: string; sort_order: number; expense_net: number; expense_per_acre: number; share_pct: number | null }
type CatRow = { crop_id: string; category_name: string; entry_type: string; sort_order: number; net_total: number; net_per_acre: number; share_pct: number | null }
type TaskRow = { crop_id: string; title: string; type: string | null; due_date: string | null; status: 'open' | 'done'; done_on: string | null; sort_order: number; stage: { name: string; sort_order: number } | null }
type Entry = {
  crop_id: string; entry_type: 'expense' | 'income'; start_date: string; quantity: number | null; unit: string | null; rate: number | null; amount: number; govt_support: number; net_amount: number
  party: string | null; remarks: string | null; item: { name: string; category: { name: string } | null } | null; stage: { name: string; sort_order: number } | null
}
type Data = { profits: Profit[]; stages: StageRow[]; cats: CatRow[]; entries: Entry[] }

const REPORTS: { key: Name; label: string }[] = [
  { key: 'pl', label: 'Profit / loss' },
  { key: 'compare', label: 'Compare 2 crops' },
  { key: 'checklist', label: 'Crops check list' },
]
const ALL = 'all'

// A crop is in the date range if its season (sowing / added date → harvest date, or today while growing) overlaps it.
function cropInRange(c: CropWithStage, from: string, to: string) {
  const start = (c.sowing_date ?? c.created_at).slice(0, 10)
  const end = (c.harvest_date ?? todayISO()).slice(0, 10)
  return (!to || start <= to) && (!from || end >= from)
}

const sown = (c: CropWithStage) => (c.sowing_date ? `Sown ${monthLabel(c.sowing_date)}` : 'Not sown')
// Crop name with season and sowing month, used in the dropdowns and every heading.
const cropLabel = (c: CropWithStage) => `${c.crop_name}${c.variety ? ` (${c.variety})` : ''} · ${c.season} ${c.season_year} · ${sown(c)}`
const statusText = (c: CropWithStage) => (c.status === 'closed' ? 'Closed' : c.status === 'active' ? 'Active' : capitalize(c.status))
const seasonText = (c: CropWithStage) => `Sowing ${c.sowing_date ? formatDate(c.sowing_date) : '—'} to Harvest ${c.harvest_date ? formatDate(c.harvest_date) : 'not yet'}`

const m = (v: number | null | undefined): Cell => ({ v, k: 'money' })
const qtl = (v: number | null | undefined): Cell => (v == null ? { v: null, k: 'number' } : `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })} qtl`)
const pct = (v: number | null | undefined): Cell => ({ v, k: 'pct' })
const perAc = (v: number | null | undefined, acres: number) => (v == null || !acres ? null : Math.round((Number(v) / acres) * 100) / 100)
const share = (v: number, total: number) => (total ? `${Math.round((v / total) * 1000) / 10}%` : '')
const CASH_NOTE = 'Cash basis: own labour and farm-made inputs are not costed. Break-even yield = expense per acre ÷ average sale price (shown after a produce sale in quintals is entered).'

function plRows(p: Profit | undefined, acres: number): Cell[][] {
  return [
    ['Total revenue', m(p?.revenue ?? 0), m(p?.revenue_per_acre ?? 0)],
    ['Total expense', m(p?.expense ?? 0), m(p?.expense_per_acre ?? 0)],
    ['Net profit / loss', m(p?.profit ?? 0), m(p?.profit_per_acre ?? 0)],
    ['ROI', pct(p?.roi_pct), ''],
    ['Cost-benefit ratio (revenue ÷ expense)', { v: p?.cost_benefit_ratio, k: 'number' }, ''],
    ['Net yield', qtl(p?.net_yield_qtl), qtl(perAc(p?.net_yield_qtl, acres))],
    ['Average sale price / qtl', m(p?.produce_price_per_qtl), ''],
    ['Profit per quintal', m(p?.profit_per_qtl), ''],
    ['Break-even yield (qtl / acre)', '', qtl(p?.breakeven_yield_qtl_per_acre)],
    ['Break-even price / qtl', m(p?.breakeven_price_per_qtl), ''],
  ]
}

export default function CropReports() {
  const farms = useFarms()
  const crops = useCrops()
  const today = todayISO()
  const [from, setFrom] = useState(`${Number(today.slice(0, 4)) - 1}${today.slice(4)}`)
  const [to, setTo] = useState(today)
  const [status, setStatus] = useState<Status>('all')
  const [name, setName] = useState<Name>('pl')
  const [pick, setPick] = useState('')
  const [pickA, setPickA] = useState('')
  const [pickB, setPickB] = useState('')

  const farmName = (id: string) => farms.data?.find((f) => f.id === id)?.name ?? ''
  const list = (crops.data ?? []).filter((c) => (status === 'all' || (status === 'closed') === (c.status === 'closed')) && cropInRange(c, from, to))

  // One crop from the dropdown (default: the newest), or all crops in the list.
  const one = pick === ALL ? null : (list.find((c) => c.id === pick) ?? list[0])
  const chosen = pick === ALL ? list : one ? [one] : []
  // Compare: two crops from the filtered list.
  const a = list.find((c) => c.id === pickA) ?? list[0]
  const b = list.find((c) => c.id === pickB && c.id !== a?.id) ?? list.find((c) => c.id !== a?.id)
  const ids = name === 'compare' ? ([a?.id, b?.id].filter(Boolean) as string[]) : chosen.map((c) => c.id)
  const idKey = ids.join(',')

  const money = useRows<Data>(async () => {
    if (!ids.length || name === 'checklist') return { data: { profits: [], stages: [], cats: [], entries: [] }, error: null }
    const [p, s, c, e] = await Promise.all([
      supabase.from('v_crop_profit').select('*').in('crop_id', ids).returns<Profit[]>(),
      supabase.from('v_crop_stage_summary').select('crop_id, stage_name, sort_order, expense_net, expense_per_acre, share_pct').in('crop_id', ids).order('sort_order').returns<StageRow[]>(),
      supabase.from('v_category_summary').select('crop_id, category_name, entry_type, sort_order, net_total, net_per_acre, share_pct').eq('scope', 'crop').in('crop_id', ids).order('entry_type').order('sort_order').returns<CatRow[]>(),
      supabase.from('transactions').select('crop_id, entry_type, start_date, quantity, unit, rate, amount, govt_support, net_amount, party, remarks, item:items(name, category:categories(name)), stage:crop_stages(name, sort_order)').in('crop_id', ids).order('start_date').order('created_at').returns<Entry[]>(),
    ])
    const error = p.error ?? s.error ?? c.error ?? e.error
    return { data: error ? null : { profits: p.data ?? [], stages: s.data ?? [], cats: c.data ?? [], entries: e.data ?? [] }, error }
  }, [idKey, name])
  const tasks = useRows<TaskRow[]>(async () => {
    if (!ids.length || name !== 'checklist') return { data: [], error: null }
    return supabase.from('tasks').select('crop_id, title, type, due_date, status, done_on, sort_order, stage:crop_stages(name, sort_order)').in('crop_id', ids).returns<TaskRow[]>()
  }, [idKey, name])

  const made = `Made ${formatDate(today)}`
  // Subtitle: one crop → its acres, status and season dates; all crops → count and acres.
  const subtitleFor = (cs: CropWithStage[]) =>
    cs.length === 1
      ? `${formatAcres(cs[0].area_acres)} · ${statusText(cs[0])} · ${seasonText(cs[0])} · ${made}`
      : `${cs.length} crops · ${formatAcres(cs.reduce((s, c) => s + Number(c.area_acres), 0))} · ${status === 'all' ? 'Active and closed' : status === 'active' ? 'Active' : 'Closed'} · ${from || to ? `${from ? formatDate(from) : '…'} to ${to ? formatDate(to) : '…'}` : 'All dates'} · ${made}`

  // Crop page details as a two-column table.
  const details = (c: CropWithStage, p?: Profit): Section => {
    const age = daysSince(c.sowing_date)
    const end = c.harvest_date && c.sowing_date ? Math.round((Date.parse(c.harvest_date) - Date.parse(c.sowing_date)) / 86400000) : age
    return {
      heading: `${cropLabel(c)} · Crop details`,
      columns: [{ header: 'Detail' }, { header: 'Value' }],
      rows: [
        ['Farm', farmName(c.farm_id)],
        ['Crop', `${c.crop_name}${c.variety ? ` (${c.variety})` : ''}`],
        ['Season', `${c.season} ${c.season_year}`],
        ['Area', formatAcres(c.area_acres)],
        ['Status', statusText(c)],
        ['Current stage', c.current_stage?.name ?? '—'],
        ['Sowing date', c.sowing_date ? formatDate(c.sowing_date) : '—'],
        ['Harvest date', c.harvest_date ? formatDate(c.harvest_date) : 'Not yet'],
        ['Days', end == null ? '—' : `${end} days${c.harvest_date ? ' (sowing to harvest)' : ' since sowing'}`],
        ['Gross yield', qtl(c.gross_yield_qtl)],
        ['Moisture loss', pct(c.moisture_loss_pct)],
        ['Net yield', qtl(c.net_yield_qtl ?? p?.net_yield_qtl)],
      ],
    }
  }

  // Stage / category table, all in the same layout: name · amount · per acre · % · total.
  const splitTable = (heading: string, first: string, rows: { name: string; v: number }[], total: number, acres: number, empty: string): Section => ({
    heading,
    columns: [{ header: first }, { header: 'Amount', kind: 'money' }, { header: 'Per acre', kind: 'money' }, { header: '%', kind: 'pct' }],
    rows: rows.map((r) => [r.name, r.v, perAc(r.v, acres), total ? Math.round((r.v / total) * 1000) / 10 : 0]),
    totals: rows.length ? [['Total', total, perAc(total, acres), 100]] : undefined,
    empty,
  })

  let report: Report | null = null

  if (name === 'compare' && a && b && money.data) {
    const pa = money.data.profits.find((p) => p.crop_id === a.id)
    const pb = money.data.profits.find((p) => p.crop_id === b.id)
    const diff = (x: number | null | undefined, y: number | null | undefined) => (x == null || y == null ? null : Math.round((Number(x) - Number(y)) * 100) / 100)
    const cols = [{ header: 'A total', kind: 'money' as const }, { header: 'A / acre', kind: 'money' as const }, { header: 'B total', kind: 'money' as const }, { header: 'B / acre', kind: 'money' as const }, { header: 'A - B / acre', kind: 'money' as const }]
    const line = (label: string, x: number | null | undefined, xa: number | null | undefined, y: number | null | undefined, ya: number | null | undefined): Cell[] => [label, x ?? 0, xa ?? 0, y ?? 0, ya ?? 0, diff(xa ?? 0, ya ?? 0)]
    const names = <T,>(rows: T[], key: (r: T) => string) => rows.reduce<string[]>((acc, r) => (acc.includes(key(r)) ? acc : [...acc, key(r)]), [])
    const sumOf = <T extends { crop_id: string }>(rows: T[], key: (r: T) => string, amt: (r: T) => number, nm: string, id: string) => rows.filter((r) => key(r) === nm && r.crop_id === id).reduce((s, r) => s + amt(r), 0)
    const matched = <T extends { crop_id: string }>(rows: T[], key: (r: T) => string, amt: (r: T) => number) =>
      names(rows, key).map((nm) => { const x = sumOf(rows, key, amt, nm, a.id), y = sumOf(rows, key, amt, nm, b.id); return line(nm, x, perAc(x, a.area_acres), y, perAc(y, b.area_acres)) })
    const stageRows = [...money.data.stages].sort((p, q) => p.sort_order - q.sort_order)
    const exp = money.data.cats.filter((c) => c.entry_type === 'expense')
    const inc = money.data.cats.filter((c) => c.entry_type === 'income')
    const AB = [{ name: 'A', color: '#0ea5e9' }, { name: 'B', color: '#f59e0b' }]
    const perAcreChart = <T extends { crop_id: string }>(rows: T[], key: (r: T) => string, amt: (r: T) => number) =>
      names(rows, key).map((nm) => ({ label: nm, values: [perAc(sumOf(rows, key, amt, nm, a.id), a.area_acres) ?? 0, perAc(sumOf(rows, key, amt, nm, b.id), b.area_acres) ?? 0] }))
    const ab = `A: ${cropLabel(a)} · B: ${cropLabel(b)}`
    const detail = (label: string, f: (c: CropWithStage) => string): Cell[] => [label, f(a), f(b)]
    report = {
      title: 'Compare 2 crops · Profit / loss',
      subtitle: `A: ${formatAcres(a.area_acres)} · ${statusText(a)} · ${seasonText(a)} | B: ${formatAcres(b.area_acres)} · ${statusText(b)} · ${seasonText(b)} · ${made}`,
      fileName: safeName(`Compare ${a.crop_name} ${a.season} ${a.season_year} vs ${b.crop_name} ${b.season} ${b.season_year}`),
      landscape: true,
      sections: [
        {
          heading: 'Crop details', columns: [{ header: 'Detail' }, { header: 'A' }, { header: 'B' }],
          rows: [
            detail('Crop', (c) => `${c.crop_name}${c.variety ? ` (${c.variety})` : ''}`), detail('Season', (c) => `${c.season} ${c.season_year}`), detail('Farm', (c) => farmName(c.farm_id)),
            detail('Area', (c) => formatAcres(c.area_acres)), detail('Status', statusText), detail('Current stage', (c) => c.current_stage?.name ?? '—'),
            detail('Sowing date', (c) => (c.sowing_date ? formatDate(c.sowing_date) : '—')), detail('Harvest date', (c) => (c.harvest_date ? formatDate(c.harvest_date) : 'Not yet')),
          ],
        },
        {
          heading: 'Profit / loss', sub: ab, columns: [{ header: 'Metric' }, ...cols],
          rows: [
            line('Total revenue', pa?.revenue, pa?.revenue_per_acre, pb?.revenue, pb?.revenue_per_acre),
            line('Total expense', pa?.expense, pa?.expense_per_acre, pb?.expense, pb?.expense_per_acre),
            line('Net profit / loss', pa?.profit, pa?.profit_per_acre, pb?.profit, pb?.profit_per_acre),
            ['ROI', pct(pa?.roi_pct), '', pct(pb?.roi_pct), '', ''],
            ['Net yield', qtl(pa?.net_yield_qtl), qtl(perAc(pa?.net_yield_qtl, a.area_acres)), qtl(pb?.net_yield_qtl), qtl(perAc(pb?.net_yield_qtl, b.area_acres)), ''],
            ['Average sale price / qtl', m(pa?.produce_price_per_qtl), '', m(pb?.produce_price_per_qtl), '', ''],
          ],
          note: 'Per acre values make crops of different sizes comparable. A - B / acre: positive means A is higher.',
        },
        chartSection('Profit / loss per acre', { series: AB, rows: [{ label: 'Revenue / acre', values: [pa?.revenue_per_acre ?? 0, pb?.revenue_per_acre ?? 0] }, { label: 'Expense / acre', values: [pa?.expense_per_acre ?? 0, pb?.expense_per_acre ?? 0] }, { label: 'Profit / acre', values: [pa?.profit_per_acre ?? 0, pb?.profit_per_acre ?? 0] }] }),
        chartSection('Expense per acre by stage', { series: AB, rows: perAcreChart(stageRows.filter((r) => Number(r.expense_net)), (r) => r.stage_name, (r) => Number(r.expense_net)) }, { empty: 'No expenses.', labelHeader: 'Stage' }),
        chartSection('Expense per acre by category', { series: AB, rows: perAcreChart(exp, (r) => r.category_name, (r) => Number(r.net_total)) }, { empty: 'No expenses.', labelHeader: 'Category' }),
        { heading: 'Expense by stage', columns: [{ header: 'Stage' }, ...cols], rows: matched(stageRows, (r) => r.stage_name, (r) => Number(r.expense_net)), empty: 'No expenses.' },
        { heading: 'Expense by category', columns: [{ header: 'Category' }, ...cols], rows: matched(exp, (r) => r.category_name, (r) => Number(r.net_total)), empty: 'No expenses.' },
        { heading: 'Income by category', columns: [{ header: 'Category' }, ...cols], rows: matched(inc, (r) => r.category_name, (r) => Number(r.net_total)), empty: 'No income yet.' },
      ],
    }
  }

  if (name === 'checklist' && chosen.length && tasks.data) {
    report = {
      title: 'Crops check list',
      subtitle: subtitleFor(chosen),
      fileName: safeName(`Crops check list ${chosen.length === 1 ? `${chosen[0].crop_name} ${chosen[0].season} ${chosen[0].season_year} ` : ''}${today}`),
      sections: chosen.map((c) => {
        const rows = tasks.data!.filter((t) => t.crop_id === c.id).sort((x, y) => (x.stage?.sort_order ?? 999) - (y.stage?.sort_order ?? 999) || x.sort_order - y.sort_order)
        const done = rows.filter((t) => t.status === 'done').length
        return {
          heading: cropLabel(c), sub: `${farmName(c.farm_id)} · ${formatAcres(c.area_acres)} · Current stage: ${c.current_stage?.name ?? '—'} · ${done} of ${rows.length} done`,
          columns: [{ header: 'Done', kind: 'check' }, { header: 'Stage' }, { header: 'Task' }, { header: 'Type' }, { header: 'Due', kind: 'date' }, { header: 'Done on', kind: 'date' }],
          rows: rows.map((t) => [t.status === 'done', t.stage?.name ?? '—', t.title, t.type ? capitalize(t.type) : 'Own', t.due_date, t.done_on]),
          empty: 'No tasks.',
          titleCol: 2,
        } satisfies Section
      }),
    }
  }

  if (name === 'pl' && chosen.length && money.data) {
    const sections: Section[] = []
    if (chosen.length > 1) {
      const ps = chosen.map((c) => ({ c, p: money.data!.profits.find((p) => p.crop_id === c.id) }))
      const sum = (k: 'revenue' | 'expense' | 'profit') => ps.reduce((s, x) => s + Number(x.p?.[k] ?? 0), 0)
      const acres = chosen.reduce((s, c) => s + Number(c.area_acres), 0)
      sections.push({
        heading: 'All crops',
        columns: [{ header: 'Crop' }, { header: 'Acres', kind: 'number' }, { header: 'Revenue', kind: 'money' }, { header: 'Expense', kind: 'money' }, { header: 'Profit / loss', kind: 'money' }, { header: 'Profit / acre', kind: 'money' }, { header: 'ROI', kind: 'pct' }],
        rows: ps.map(({ c, p }) => [cropLabel(c), c.area_acres, p?.revenue ?? 0, p?.expense ?? 0, p?.profit ?? 0, p?.profit_per_acre ?? 0, p?.roi_pct]),
        totals: [['Total', acres, sum('revenue'), sum('expense'), sum('profit'), perAc(sum('profit'), acres), sum('expense') ? Math.round((1000 * sum('profit')) / sum('expense')) / 10 : null]],
      })
      sections.push(chartSection('Profit / loss per acre by crop', { series: [{ name: 'Profit / acre', color: INCOME_HEX }], rows: ps.map(({ c, p }) => ({ label: cropLabel(c), values: [Number(p?.profit_per_acre ?? 0)] })) }))
      sections.push(chartSection('Expense per acre by crop', { series: [{ name: 'Expense / acre', color: EXPENSE_HEX }], rows: ps.map(({ c, p }) => ({ label: cropLabel(c), values: [Number(p?.expense_per_acre ?? 0)] })) }))
    }
    for (const c of chosen) {
      const ac = Number(c.area_acres)
      const lab = cropLabel(c)
      const p = money.data.profits.find((x) => x.crop_id === c.id)
      const st = money.data.stages.filter((s) => s.crop_id === c.id).map((s) => ({ name: s.stage_name, v: Number(s.expense_net) }))
      const expCats = money.data.cats.filter((s) => s.crop_id === c.id && s.entry_type === 'expense').map((s) => ({ name: s.category_name, v: Number(s.net_total) })).sort((x, y) => y.v - x.v)
      const incCats = money.data.cats.filter((s) => s.crop_id === c.id && s.entry_type === 'income').map((s) => ({ name: s.category_name, v: Number(s.net_total) })).sort((x, y) => y.v - x.v)
      const lines = money.data.entries.filter((t) => t.crop_id === c.id)
      const expTotal = st.reduce((x, r) => x + r.v, 0)
      const incTotal = incCats.reduce((x, r) => x + r.v, 0)
      const bar = (rows: { name: string; v: number }[], total: number) => rows.filter((r) => r.v).map((r) => ({ label: r.name, values: [r.v], extra: `${perAc(r.v, ac) == null ? '' : `₹${Number(perAc(r.v, ac)).toLocaleString('en-IN')}/ac · `}${share(r.v, total)}` }))
      const one = (color: string) => ({ series: [{ name: 'Amount', color }], palette: color === EXPENSE_HEX })

      sections.push(details(c, p))
      sections.push({ heading: `${lab} · Profit / loss`, columns: [{ header: 'Metric' }, { header: 'Total' }, { header: 'Per acre' }], rows: plRows(p, ac), note: CASH_NOTE })
      // Graphs first …
      sections.push(chartSection(`${lab} · Expense by stage`, { ...one(EXPENSE_HEX), rows: bar(st, expTotal) }, { empty: 'No expenses yet.', extraHeader: 'Per acre · %', labelHeader: 'Stage' }))
      sections.push(chartSection(`${lab} · Expense by category`, { ...one(EXPENSE_HEX), rows: bar(expCats, expTotal) }, { empty: 'No expenses yet.', extraHeader: 'Per acre · %', labelHeader: 'Category' }))
      sections.push(chartSection(`${lab} · Expense vs income by month`, { series: [{ name: 'Expense', color: EXPENSE_HEX }, { name: 'Income', color: INCOME_HEX }], rows: monthRows(lines) }, { empty: 'No entries yet.', labelHeader: 'Month' }))
      if (incCats.length) sections.push(chartSection(`${lab} · Income by category`, { ...one(INCOME_HEX), rows: bar(incCats, incTotal) }, { extraHeader: 'Per acre · %', labelHeader: 'Category' }))
      // … then the tables …
      sections.push(splitTable(`${lab} · Expense by stage`, 'Stage', st, expTotal, ac, 'No expenses yet.'))
      sections.push(splitTable(`${lab} · Expense by category`, 'Category', expCats, expTotal, ac, 'No expenses yet.'))
      if (incCats.length) sections.push(splitTable(`${lab} · Income by category`, 'Category', incCats, incTotal, ac, 'No income yet.'))
      // … and the list of entries last.
      const sumT = (t: Entry['entry_type']) => lines.filter((l) => l.entry_type === t).reduce((s, l) => s + Number(l.net_amount), 0)
      const blank = (label: string, v: number): Cell[] => [label, '', '', '', '', '', '', '', '', '', v, perAc(v, ac), '', '']
      sections.push({
        heading: `${lab} · Entries`,
        sub: `${lines.length} ${lines.length === 1 ? 'entry' : 'entries'} · stage order, oldest first`,
        columns: [{ header: 'Date', kind: 'date' }, { header: 'Stage' }, { header: 'Type' }, { header: 'Category' }, { header: 'Item' }, { header: 'Qty', kind: 'number' }, { header: 'Unit' }, { header: 'Rate', kind: 'money' }, { header: 'Amount', kind: 'money' }, { header: 'Subsidy', kind: 'money' }, { header: 'Net', kind: 'money' }, { header: 'Per acre', kind: 'money' }, { header: 'Supplier / buyer' }, { header: 'Remarks' }],
        rows: [...lines]
          .sort((x, y) => (x.stage?.sort_order ?? 999) - (y.stage?.sort_order ?? 999) || x.start_date.localeCompare(y.start_date))
          .map((t) => [t.start_date, t.stage?.name ?? '—', t.entry_type === 'income' ? 'Income' : 'Expense', t.item?.category?.name ?? '', t.item?.name ?? '', t.quantity, t.unit, t.rate, t.amount, Number(t.govt_support) || null, t.net_amount, perAc(t.net_amount, ac), t.party, t.remarks]),
        totals: lines.length ? [blank('Expense', sumT('expense')), blank('Income', sumT('income')), blank('Net', sumT('income') - sumT('expense'))] : undefined,
        empty: 'No entries yet.',
      })
    }
    report = {
      title: chosen.length === 1 ? `${cropLabel(chosen[0])} · Profit / loss` : 'Crops profit / loss',
      subtitle: subtitleFor(chosen),
      fileName: safeName(`Profit loss ${chosen.length === 1 ? `${chosen[0].crop_name} ${chosen[0].season} ${chosen[0].season_year} ` : 'all crops '}${today}`),
      sections,
      landscape: true,
    }
  }

  const loading = crops.loading || (name === 'checklist' ? tasks.loading : money.loading)
  const options = list.map((c) => <option key={c.id} value={c.id}>{cropLabel(c)}</option>)

  return (
    <div className="space-y-4">
      <ErrorText>{farms.error ?? crops.error ?? money.error ?? tasks.error}</ErrorText>
      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-200 bg-stone-50/60 p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <DateRangeFields from={from} to={to} setFrom={setFrom} setTo={setTo} />
          <div>
            <p className="mb-1 text-sm font-medium text-stone-700">Status</p>
            <Segmented label="Status" value={status} onChange={setStatus} options={[{ key: 'all', label: 'All' }, { key: 'active', label: 'Active' }, { key: 'closed', label: 'Closed' }]} />
          </div>
          <p className="text-xs text-stone-500">A crop is listed when its season (sowing → harvest, or today while growing) falls in the dates.</p>
        </div>
        <div className="space-y-3">
          {name === 'compare' ? (
            <>
              <Field label="Crop A">
                <Select value={a?.id ?? ''} onChange={(e) => setPickA(e.target.value)} disabled={!list.length}>{options}</Select>
              </Field>
              <Field label="Crop B">
                <Select value={b?.id ?? ''} onChange={(e) => setPickB(e.target.value)} disabled={list.length < 2}>
                  {list.filter((c) => c.id !== a?.id).map((c) => <option key={c.id} value={c.id}>{cropLabel(c)}</option>)}
                </Select>
              </Field>
              {list.length < 2 && <p className="text-sm text-amber-700">Widen the dates or status to have two crops to compare.</p>}
            </>
          ) : (
            <Field label={`Crop (${list.length})`}>
              <Select value={pick === ALL ? ALL : (one?.id ?? '')} onChange={(e) => setPick(e.target.value)} disabled={!list.length}>
                {!list.length && <option value="">No crops match the filter</option>}
                {options}
                {list.length > 1 && <option value={ALL}>All crops in the list ({list.length})</option>}
              </Select>
            </Field>
          )}
        </div>
      </section>

      <div>
        <p className="mb-1 text-sm font-medium text-stone-700">Report</p>
        <Segmented label="Report" value={name} onChange={setName} options={REPORTS} />
      </div>

      {name === 'compare' ? (
        list.length >= 2 && <ReportView report={report} loading={loading} />
      ) : !chosen.length ? (
        <p className="rounded-2xl border border-dashed border-stone-200 p-6 text-center text-sm text-stone-500">No crops match the dates and status.</p>
      ) : (
        <ReportView report={report} loading={loading} />
      )}
    </div>
  )
}
