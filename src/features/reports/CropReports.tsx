import { useState } from 'react'
import { Field, ErrorText, Select } from '../../components/ui/form'
import { capitalize, daysSince, formatAcres, formatDate, todayISO } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { useRows } from '../../lib/useRows'
import { useFarms } from '../farms/data'
import { useCrops, type CropWithStage } from '../crops/data'
import { DateRangeFields, Segmented } from './filters'
import ReportView from './ReportView'
import { chartSection, EXPENSE_HEX, INCOME_HEX, monthLabel, monthRows, PALETTE_HEX, safeName, type Cell, type Group, type Report, type Section } from './report'
import { formatINR } from '../../lib/format'

type Status = 'all' | 'active' | 'closed'
type Name = 'pl' | 'compare' | 'checklist'
type Profit = {
  crop_id: string; revenue: number; expense: number; profit: number; revenue_per_acre: number; expense_per_acre: number; profit_per_acre: number
  roi_pct: number | null; cost_benefit_ratio: number | null; expected_yield_kg: number | null; actual_yield_kg: number | null; profit_per_kg: number | null; produce_price_per_qtl: number | null
  breakeven_yield_kg_per_acre: number | null; breakeven_price_per_kg: number | null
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

// Crop name with season and sowing month, e.g. "Paddy (White Ponni) · Samba Nov 2026" (season year when not sown yet).
const cropLabel = (c: CropWithStage) => `${c.crop_name}${c.variety ? ` (${c.variety})` : ''} · ${c.season} ${c.sowing_date ? monthLabel(c.sowing_date) : c.season_year}`
const statusText = (c: CropWithStage) => (c.status === 'closed' ? 'Closed' : c.status === 'active' ? 'Active' : capitalize(c.status))
const seasonText = (c: CropWithStage) => `Sowing ${c.sowing_date ? formatDate(c.sowing_date) : '—'} to Harvest ${c.harvest_date ? formatDate(c.harvest_date) : 'not yet'}`

const m = (v: number | null | undefined): Cell => ({ v, k: 'money' })
const kg = (v: number | null | undefined): Cell => (v == null ? { v: null, k: 'number' } : `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg`)
const num = (v: number | null | undefined, unit = '') => (v == null ? '—' : `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}${unit}`)
// Expected vs actual yield: difference in kg and actual as % of expected.
const yieldDiff = (e: number | null | undefined, a: number | null | undefined) => (e == null || a == null ? null : Math.round((Number(a) - Number(e)) * 100) / 100)
const yieldPct = (e: number | null | undefined, a: number | null | undefined) => (!e || a == null ? null : Math.round((Number(a) / Number(e)) * 1000) / 10)
const pct = (v: number | null | undefined): Cell => ({ v, k: 'pct' })
const perAc = (v: number | null | undefined, acres: number) => (v == null || !acres ? null : Math.round((Number(v) / acres) * 100) / 100)
const share = (v: number, total: number) => (total ? `${Math.round((v / total) * 1000) / 10}%` : '')
const CASH_NOTE = 'Cash basis: own labour and farm-made inputs are not costed. Per-kg figures use the actual yield. Break-even yield = expense per acre ÷ average sale price (shown after a produce sale in quintals is entered).'

function plRows(p: Profit | undefined): Cell[][] {
  return [
    ['Total revenue', m(p?.revenue ?? 0), m(p?.revenue_per_acre ?? 0)],
    ['Total expense', m(p?.expense ?? 0), m(p?.expense_per_acre ?? 0)],
    ['Net profit / loss', m(p?.profit ?? 0), m(p?.profit_per_acre ?? 0)],
    ['ROI', pct(p?.roi_pct), ''],
    ['Cost-benefit ratio (revenue ÷ expense)', { v: p?.cost_benefit_ratio, k: 'number' }, ''],
    ['Average sale price / qtl', m(p?.produce_price_per_qtl), ''],
    ['Profit per kg', m(p?.profit_per_kg), ''],
    ['Break-even yield (kg / acre)', '', kg(p?.breakeven_yield_kg_per_acre)],
    ['Break-even price / kg', m(p?.breakeven_price_per_kg), ''],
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

  // Crop page details + profit / loss in one table (two coloured groups), values right-aligned.
  const detailsAndPL = (c: CropWithStage, p?: Profit): Section => {
    const age = daysSince(c.sowing_date)
    const days = c.harvest_date && c.sowing_date ? Math.round((Date.parse(c.harvest_date) - Date.parse(c.sowing_date)) / 86400000) : age
    const d = (label: string, v: Cell): Cell[] => [label, v, '']
    return {
      heading: `${cropLabel(c)} · Crop details & profit / loss`,
      columns: [{ header: 'Item' }, { header: 'Value', align: 'right' }, { header: 'Per acre', align: 'right' }],
      rows: [],
      groups: [
        {
          label: 'Crop details', color: '#16a34a',
          rows: [
            d('Farm', farmName(c.farm_id)), d('Crop', `${c.crop_name}${c.variety ? ` (${c.variety})` : ''}`), d('Season', `${c.season} ${c.season_year}`),
            d('Area', formatAcres(c.area_acres)), d('Status', statusText(c)), d('Current stage', c.current_stage?.name ?? '—'),
            d('Sowing date', c.sowing_date ? formatDate(c.sowing_date) : '—'), d('Harvest date', c.harvest_date ? formatDate(c.harvest_date) : 'Not yet'),
            d('Days', days == null ? '—' : `${days} days${c.harvest_date ? ' (sowing to harvest)' : ' since sowing'}`),
          ],
        },
        { label: 'Profit / loss', color: '#0ea5e9', rows: plRows(p) },
      ],
      note: CASH_NOTE,
    }
  }

  // Stage / category table, all in the same layout: name · amount · per acre · % · total.
  const splitTable = (heading: string, first: string, rows: { name: string; v: number }[], total: number, acres: number, empty: string, tone: Section['tone'] = 'expense'): Section => {
    const toRow = (r: { name: string; v: number }): Cell[] => [r.name, r.v, perAc(r.v, acres), total ? Math.round((r.v / total) * 1000) / 10 : 0]
    // PDF: rows with an amount only, each name underlined in its own colour.
    const nonZero = rows.filter((r) => r.v)
    return {
      heading, tone,
      columns: [{ header: first }, { header: 'Amount', kind: 'money' }, { header: 'Per acre', kind: 'money' }, { header: '%', kind: 'pct' }],
      rows: rows.map(toRow),
      totals: rows.length ? [['Total', total, perAc(total, acres), 100]] : undefined,
      empty,
      // PDF: same fixed widths in every such table so the Amount columns line up; a bar after the name.
      pdf: {
        columns: [{ header: first, pdfWidth: 140 }, { header: 'Amount', kind: 'money', pdfWidth: 80 }, { header: 'Per acre', kind: 'money', pdfWidth: 75 }, { header: '%', kind: 'pct', pdfWidth: 50 }],
        rows: nonZero.map(toRow),
        rowColors: nonZero.map((_, i) => (tone === 'income' ? ['#22c55e', '#14b8a6', '#84cc16', '#10b981'][i % 4] : PALETTE_HEX[i % PALETTE_HEX.length])),
        pdfBar: { value: 1 },
      },
      boldFirst: true,
    }
  }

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
      sections: [
        {
          heading: 'Crop details', tone: 'info', columns: [{ header: 'Detail' }, { header: 'A' }, { header: 'B' }],
          rows: [
            detail('Crop', (c) => `${c.crop_name}${c.variety ? ` (${c.variety})` : ''}`), detail('Season', (c) => `${c.season} ${c.season_year}`), detail('Farm', (c) => farmName(c.farm_id)),
            detail('Area', (c) => formatAcres(c.area_acres)), detail('Status', statusText), detail('Current stage', (c) => c.current_stage?.name ?? '—'),
            detail('Sowing date', (c) => (c.sowing_date ? formatDate(c.sowing_date) : '—')), detail('Harvest date', (c) => (c.harvest_date ? formatDate(c.harvest_date) : 'Not yet')),
            detail('Why this crop', (c) => c.crop_reason ?? '—'),
            detail('Soil test date', (c) => (c.soil_test_date ? formatDate(c.soil_test_date) : '—')), detail('Soil pH', (c) => num(c.soil_ph)), detail('Soil EC', (c) => num(c.soil_ec, ' dS/m')),
            detail('Organic carbon', (c) => num(c.soil_oc_pct, '%')), detail('N / P / K (kg/ha)', (c) => `${num(c.soil_n)} / ${num(c.soil_p)} / ${num(c.soil_k)}`),
          ],
        },
        {
          heading: 'Profit / loss', tone: 'info', sub: ab, columns: [{ header: 'Metric' }, ...cols],
          rows: [
            line('Total revenue', pa?.revenue, pa?.revenue_per_acre, pb?.revenue, pb?.revenue_per_acre),
            line('Total expense', pa?.expense, pa?.expense_per_acre, pb?.expense, pb?.expense_per_acre),
            line('Net profit / loss', pa?.profit, pa?.profit_per_acre, pb?.profit, pb?.profit_per_acre),
            ['ROI', pct(pa?.roi_pct), '', pct(pb?.roi_pct), '', ''],
            ['Expected yield', kg(pa?.expected_yield_kg), kg(perAc(pa?.expected_yield_kg, a.area_acres)), kg(pb?.expected_yield_kg), kg(perAc(pb?.expected_yield_kg, b.area_acres)), kg(diff(perAc(pa?.expected_yield_kg, a.area_acres), perAc(pb?.expected_yield_kg, b.area_acres)))],
            ['Actual yield', kg(pa?.actual_yield_kg), kg(perAc(pa?.actual_yield_kg, a.area_acres)), kg(pb?.actual_yield_kg), kg(perAc(pb?.actual_yield_kg, b.area_acres)), kg(diff(perAc(pa?.actual_yield_kg, a.area_acres), perAc(pb?.actual_yield_kg, b.area_acres)))],
            ['Actual vs expected', pct(yieldPct(pa?.expected_yield_kg, pa?.actual_yield_kg)), '', pct(yieldPct(pb?.expected_yield_kg, pb?.actual_yield_kg)), '', ''],
            ['Average sale price / qtl', m(pa?.produce_price_per_qtl), '', m(pb?.produce_price_per_qtl), '', ''],
          ],
          note: 'Per acre values make crops of different sizes comparable. A - B / acre: positive means A is higher.',
        },
        chartSection('Profit / loss per acre', { series: AB, rows: [{ label: 'Revenue / acre', values: [pa?.revenue_per_acre ?? 0, pb?.revenue_per_acre ?? 0] }, { label: 'Expense / acre', values: [pa?.expense_per_acre ?? 0, pb?.expense_per_acre ?? 0] }, { label: 'Profit / acre', values: [pa?.profit_per_acre ?? 0, pb?.profit_per_acre ?? 0] }] }),
        chartSection('Expense per acre by stage', { series: AB, rows: perAcreChart(stageRows.filter((r) => Number(r.expense_net)), (r) => r.stage_name, (r) => Number(r.expense_net)) }, { empty: 'No expenses.', labelHeader: 'Stage' }),
        chartSection('Expense per acre by category', { series: AB, rows: perAcreChart(exp, (r) => r.category_name, (r) => Number(r.net_total)) }, { empty: 'No expenses.', labelHeader: 'Category' }),
        { heading: 'Expense by stage', tone: 'expense', columns: [{ header: 'Stage' }, ...cols], rows: matched(stageRows, (r) => r.stage_name, (r) => Number(r.expense_net)), empty: 'No expenses.' },
        { heading: 'Expense by category', tone: 'expense', columns: [{ header: 'Category' }, ...cols], rows: matched(exp, (r) => r.category_name, (r) => Number(r.net_total)), empty: 'No expenses.' },
        { heading: 'Income by category', tone: 'income', columns: [{ header: 'Category' }, ...cols], rows: matched(inc, (r) => r.category_name, (r) => Number(r.net_total)), empty: 'No income yet.' },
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
        tone: 'info',
        columns: [{ header: 'Crop' }, { header: 'Acres', kind: 'number' }, { header: 'Revenue', kind: 'money' }, { header: 'Expense', kind: 'money' }, { header: 'Profit / loss', kind: 'money' }, { header: 'Profit / acre', kind: 'money' }, { header: 'ROI', kind: 'pct' }],
        rows: ps.map(({ c, p }) => [cropLabel(c), c.area_acres, p?.revenue ?? 0, p?.expense ?? 0, p?.profit ?? 0, p?.profit_per_acre ?? 0, p?.roi_pct]),
        totals: [['Total', acres, sum('revenue'), sum('expense'), sum('profit'), perAc(sum('profit'), acres), sum('expense') ? Math.round((1000 * sum('profit')) / sum('expense')) / 10 : null]],
      })
      sections.push(chartSection('Profit / loss per acre by crop', { series: [{ name: 'Profit / acre', color: INCOME_HEX }], rows: ps.map(({ c, p }) => ({ label: cropLabel(c), values: [Number(p?.profit_per_acre ?? 0)] })) }))
      sections.push(chartSection('Expense per acre by crop', { series: [{ name: 'Expense / acre', color: EXPENSE_HEX }], rows: ps.map(({ c, p }) => ({ label: cropLabel(c), values: [Number(p?.expense_per_acre ?? 0)] })) }))
    }
    for (const c of chosen) {
      const first = sections.length
      const ac = Number(c.area_acres)
      const lab = cropLabel(c)
      const p = money.data.profits.find((x) => x.crop_id === c.id)
      const st = money.data.stages.filter((s) => s.crop_id === c.id).map((s) => ({ name: s.stage_name, v: Number(s.expense_net), order: s.sort_order }))
      const expCats = money.data.cats.filter((s) => s.crop_id === c.id && s.entry_type === 'expense').map((s) => ({ name: s.category_name, v: Number(s.net_total) })).sort((x, y) => y.v - x.v)
      const incCats = money.data.cats.filter((s) => s.crop_id === c.id && s.entry_type === 'income').map((s) => ({ name: s.category_name, v: Number(s.net_total) })).sort((x, y) => y.v - x.v)
      const lines = money.data.entries.filter((t) => t.crop_id === c.id)
      const expTotal = st.reduce((x, r) => x + r.v, 0)
      const incTotal = incCats.reduce((x, r) => x + r.v, 0)
      const pa = (v: number) => (perAc(v, ac) == null ? '' : `${formatINR(perAc(v, ac))}/ac`)

      // 1. Crop details (4 columns: label, value, label, value) and profit / loss
      {
        const dt = detailsAndPL(c, p).groups![0].rows.map((r) => [r[0], r[1]] as Cell[])
        const half = Math.ceil(dt.length / 2)
        sections.push({
          heading: `${lab} · Crop details`, kv: true, tone: 'info',
          columns: [{ header: 'Detail' }, { header: 'Value' }, { header: 'Detail' }, { header: 'Value' }],
          rows: Array.from({ length: half }, (_, i) => [...dt[i], ...(dt[i + half] ?? ['', ''])]),
        })
        sections.push({
          heading: `${lab} · Profit / loss`, tone: 'info', boldFirst: true,
          columns: [{ header: 'Metric', pdfWidth: 200 }, { header: 'Total', align: 'right', pdfWidth: 95 }, { header: 'Per acre', align: 'right', pdfWidth: 85 }],
          // Revenue, expense and net are in the tiles at the top.
          rows: plRows(p).slice(3), note: CASH_NOTE,
        })
        // Harvest: expected vs actual yield
        const e = c.expected_yield_kg, y = c.actual_yield_kg
        sections.push({
          heading: `${lab} · Harvest: expected vs actual yield`, tone: 'info', boldFirst: true,
          columns: [{ header: 'Yield', pdfWidth: 200 }, { header: 'Total', align: 'right', pdfWidth: 95 }, { header: 'Per acre', align: 'right', pdfWidth: 85 }],
          rows: [
            ['Expected yield', kg(e), kg(perAc(e, ac))],
            ['Actual yield', kg(y), kg(perAc(y, ac))],
            ['Difference (actual - expected)', kg(yieldDiff(e, y)), kg(perAc(yieldDiff(e, y), ac))],
            ['Actual as % of expected', pct(yieldPct(e, y)), ''],
          ],
        })
        // Soil test report (label / value pairs) and why this crop
        const soil: Cell[][] = [
          ['Test date', c.soil_test_date ? formatDate(c.soil_test_date) : '—'], ['Lab / tested by', c.soil_lab ?? '—'],
          ['pH', num(c.soil_ph)], ['EC', num(c.soil_ec, ' dS/m')],
          ['Organic carbon', num(c.soil_oc_pct, '%')], ['Nitrogen (N)', num(c.soil_n, ' kg/ha')],
          ['Phosphorus (P)', num(c.soil_p, ' kg/ha')], ['Potassium (K)', num(c.soil_k, ' kg/ha')],
        ]
        const sh = soil.length / 2
        sections.push({
          heading: `${lab} · Soil test report`, kv: true, tone: 'info',
          columns: [{ header: 'Detail' }, { header: 'Value' }, { header: 'Detail' }, { header: 'Value' }],
          rows: [...Array.from({ length: sh }, (_, i) => [...soil[i], ...soil[i + sh]]), ...(c.soil_notes ? [['Remarks', c.soil_notes, '', ''] as Cell[]] : [])],
        })
        sections.push({
          heading: `${lab} · Why this crop`, kv: true, tone: 'info',
          columns: [{ header: 'Detail' }, { header: 'Value' }, { header: 'Detail' }, { header: 'Value' }],
          rows: [['Reason', c.crop_reason ?? 'Not added', '', '']],
        })
      }
      // 2. Expense by stage and by category (bar after each name)
      sections.push(splitTable(`${lab} · Expense by stage`, 'Stage', st, expTotal, ac, 'No expenses yet.'))
      sections.push(splitTable(`${lab} · Expense by category`, 'Category', expCats, expTotal, ac, 'No expenses yet.'))
      // 3. Income by category (same table layout), then the month graph
      sections.push(splitTable(`${lab} · Income by category`, 'Category', incCats, incTotal, ac, 'No income yet.', 'income'))
      sections.push(chartSection(`${lab} · Expense vs income by month`, { series: [{ name: 'Expense', color: EXPENSE_HEX }, { name: 'Income', color: INCOME_HEX }], rows: monthRows(lines) }, { empty: 'No entries yet.', labelHeader: 'Month' }))

      // 4. Expense entries grouped by stage (stage colour), date order inside
      const byDate = (x: Entry, y: Entry) => x.start_date.localeCompare(y.start_date)
      const groupBy = (rows: Entry[], key: (t: Entry) => string, order: (t: Entry) => number, colorOf: (name: string, i: number) => string, total: number, toRow: (t: Entry) => Cell[]): Group[] => {
        const map = new Map<string, { rows: Entry[]; order: number }>()
        for (const t of rows) {
          const g = map.get(key(t)) ?? { rows: [], order: order(t) }
          g.rows.push(t)
          map.set(key(t), g)
        }
        return [...map.entries()].sort((a, b) => a[1].order - b[1].order).map(([label, g], i) => {
          const v = g.rows.reduce((x, t) => x + Number(t.net_amount), 0)
          return { label: `${label} (${g.rows.length})`, color: colorOf(label, i), right: [formatINR(v), pa(v), share(v, total)].filter(Boolean).join(' · '), rows: [...g.rows].sort(byDate).map(toRow) }
        })
      }
      // PDF: compact entry rows (item over category, qty × rate, supplier over remarks) so the table fits A4 portrait.
      const compactCols = (who: string) => [{ header: 'Date', kind: 'date' as const, pdfWidth: 54 }, { header: 'Item / category', pdfWidth: 128, pdfTwoLine: true }, { header: 'Qty × rate', align: 'right' as const, pdfWidth: 96 }, { header: 'Net', kind: 'money' as const, pdfWidth: 62, pdfBold: true }, { header: 'Per acre', kind: 'money' as const, pdfWidth: 56, pdfBold: true }, { header: who }]
      const compactRow = (t: Entry): Cell[] => [
        t.start_date,
        `${t.item?.name ?? ''}${t.item?.category?.name ? `\n${t.item.category.name}` : ''}`,
        t.quantity != null ? `${Number(t.quantity).toLocaleString('en-IN')} ${t.unit ?? ''}${t.rate != null ? ` × ${formatINR(t.rate)}` : ''}`.trim() : '',
        t.net_amount,
        perAc(t.net_amount, ac),
        [t.party, t.remarks].filter(Boolean).join('\n'),
      ]
      const stageColour = (name: string) => PALETTE_HEX[Math.max(0, st.findIndex((x) => x.name === name)) % PALETTE_HEX.length]
      const expLines = lines.filter((t) => t.entry_type === 'expense')
      const incLines = lines.filter((t) => t.entry_type === 'income')
      const expSum = expLines.reduce((x, t) => x + Number(t.net_amount), 0)
      const incSum = incLines.reduce((x, t) => x + Number(t.net_amount), 0)
      sections.push({
        heading: `${lab} · Expense entries by stage`,
        tone: 'navy',
        sub: `${expLines.length} ${expLines.length === 1 ? 'entry' : 'entries'}, sorted by stage order and then by date.`,
        columns: [{ header: 'Date', kind: 'date' }, { header: 'Category' }, { header: 'Item' }, { header: 'Qty', kind: 'number' }, { header: 'Unit' }, { header: 'Rate', kind: 'money' }, { header: 'Amount', kind: 'money' }, { header: 'Subsidy', kind: 'money' }, { header: 'Net', kind: 'money' }, { header: 'Per acre', kind: 'money' }, { header: 'Supplier' }, { header: 'Remarks' }],
        rows: [],
        groups: groupBy(expLines, (t) => t.stage?.name ?? '—', (t) => t.stage?.sort_order ?? 999, stageColour, expSum, (t) => [t.start_date, t.item?.category?.name ?? '', t.item?.name ?? '', t.quantity, t.unit, t.rate, t.amount, Number(t.govt_support) || null, t.net_amount, perAc(t.net_amount, ac), t.party, t.remarks]),
        totals: expLines.length ? [['Total expense', '', '', '', '', '', '', '', expSum, perAc(expSum, ac), '', '']] : undefined,
        empty: 'No expense entries yet.',
        pdf: {
          titleCol: 1,
          columns: compactCols('Supplier / remarks'),
          groups: groupBy(expLines, (t) => t.stage?.name ?? '—', (t) => t.stage?.sort_order ?? 999, stageColour, expSum, compactRow),
          totals: expLines.length ? [['Total', '', '', expSum, perAc(expSum, ac), '']] : undefined,
        },
      })
      // 5. Income entries grouped by category
      const catOrder = (t: Entry) => incCats.findIndex((x) => x.name === (t.item?.category?.name ?? '—'))
      sections.push({
        heading: `${lab} · Income entries by category`,
        tone: 'forest',
        sub: `${incLines.length} ${incLines.length === 1 ? 'entry' : 'entries'}, sorted by category and then by date.`,
        columns: [{ header: 'Date', kind: 'date' }, { header: 'Item' }, { header: 'Qty', kind: 'number' }, { header: 'Unit' }, { header: 'Rate', kind: 'money' }, { header: 'Amount', kind: 'money' }, { header: 'Govt bonus', kind: 'money' }, { header: 'Net', kind: 'money' }, { header: 'Per acre', kind: 'money' }, { header: 'Buyer' }, { header: 'Remarks' }],
        rows: [],
        groups: groupBy(incLines, (t) => t.item?.category?.name ?? '—', catOrder, (_, i) => ['#22c55e', '#14b8a6', '#0ea5e9', '#84cc16', '#10b981'][i % 5], incSum, (t) => [t.start_date, t.item?.name ?? '', t.quantity, t.unit, t.rate, t.amount, Number(t.govt_support) || null, t.net_amount, perAc(t.net_amount, ac), t.party, t.remarks]),
        totals: incLines.length ? [['Total income', '', '', '', '', '', '', incSum, perAc(incSum, ac), '', '']] : undefined,
        empty: 'No income entries yet.',
        pdf: {
          titleCol: 1,
          columns: compactCols('Buyer / remarks'),
          groups: groupBy(incLines, (t) => t.item?.category?.name ?? '—', catOrder, (_, i) => ['#22c55e', '#14b8a6', '#0ea5e9', '#84cc16', '#10b981'][i % 5], incSum, compactRow),
          totals: incLines.length ? [['Total', '', '', incSum, perAc(incSum, ac), '']] : undefined,
        },
      })
      // 6. Final totals
      sections.push({
        heading: `${lab} · Total`,
        tone: 'info',
        boldFirst: true,
        columns: [{ header: '', pdfWidth: 200 }, { header: 'Amount', kind: 'money', pdfWidth: 95 }, { header: 'Per acre', kind: 'money', pdfWidth: 85 }],
        rows: [['Total expense', expSum, perAc(expSum, ac)], ['Total income', incSum, perAc(incSum, ac)]],
        totals: [['Net profit / loss', incSum - expSum, perAc(incSum - expSum, ac)]],
      })
      // Headings without the crop name; the crop goes in `part` (screen prefix, PDF banner).
      for (const x of sections.slice(first)) {
        x.heading = x.heading.replace(`${lab} · `, '')
        x.part = lab
      }
    }
    report = {
      title: chosen.length === 1 ? `${cropLabel(chosen[0])} · Profit / loss` : 'Crops profit / loss',
      subtitle: subtitleFor(chosen),
      kpis: (() => {
        const sum = (k: 'revenue' | 'expense' | 'profit') => chosen.reduce((x, c) => x + Number(money.data!.profits.find((p) => p.crop_id === c.id)?.[k] ?? 0), 0)
        const acres = chosen.reduce((x, c) => x + Number(c.area_acres), 0)
        const pa = (v: number) => `${formatINR(perAc(v, acres))} / acre`
        return [
          { label: 'Total expense', value: sum('expense'), sub: pa(sum('expense')), color: '#dc2626' },
          { label: 'Total income', value: sum('revenue'), sub: pa(sum('revenue')), color: '#16a34a' },
          { label: 'Net profit / loss', value: sum('profit'), sub: pa(sum('profit')), color: '#2563eb' },
          { label: 'Area', value: acres, kind: 'number' as const, sub: `acres · ${chosen.length} ${chosen.length === 1 ? 'crop' : 'crops'}`, color: '#d97706' },
        ]
      })(),
      fileName: safeName(`Profit loss ${chosen.length === 1 ? `${chosen[0].crop_name} ${chosen[0].season} ${chosen[0].season_year} ` : 'all crops '}${today}`),
      sections,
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
