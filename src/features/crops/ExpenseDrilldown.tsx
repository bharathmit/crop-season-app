import { Paperclip } from 'lucide-react'
import Sheet from '../../components/ui/Sheet'
import { formatDate, formatINR } from '../../lib/format'
import { perAcre } from '../../lib/perAcre'
import { isOthersStage } from './data'
import { openBill, type TxRow } from '../transactions/data'

export type Split = 'stage' | 'category'

const stageName = (t: TxRow) => t.stage?.name ?? '—'
const categoryName = (t: TxRow) => t.item?.category?.name ?? '—'
// "Others" stage always last, like the Entries tab.
const stageOrder = (t: TxRow) => (t.stage && isOthersStage(t.stage.name) ? 9999 : (t.stage?.sort_order ?? 999))

// Popup for a tapped row in "Expense by stage / category" on the crop Summary:
// that stage's expenses grouped by category, or that category's expenses grouped by stage.
export default function ExpenseDrilldown({ split, label, rows, acres, onClose }: { split: Split; label: string; rows: TxRow[]; acres: number; onClose: () => void }) {
  const keyOf = split === 'stage' ? stageName : categoryName
  const groupOf = split === 'stage' ? categoryName : stageName
  const picked = rows.filter((t) => keyOf(t) === label)
  const total = picked.reduce((a, t) => a + Number(t.net_amount), 0)

  const groups = new Map<string, { rows: TxRow[]; total: number; order: number }>()
  for (const t of picked) {
    const k = groupOf(t)
    const g = groups.get(k) ?? { rows: [], total: 0, order: split === 'category' ? stageOrder(t) : 0 }
    g.rows.push(t)
    g.total += Number(t.net_amount)
    groups.set(k, g)
  }
  // By stage → stage order; by category → amount high → low. Entries oldest first.
  const list = [...groups.entries()].sort((a, b) => (split === 'category' ? a[1].order - b[1].order : b[1].total - a[1].total))
  const pa = (n: number) => {
    const v = perAcre(n, acres)
    return v == null ? '' : `${formatINR(v)}/ac`
  }
  const pct = (n: number) => (total ? `${Math.round((n / total) * 1000) / 10}%` : '')

  return (
    <Sheet open title={`${label} · ${split === 'stage' ? 'Stage' : 'Category'}`} onClose={onClose}>
      <div className="mb-4 flex items-baseline justify-between gap-2 rounded-2xl border border-teal-100 bg-teal-50/60 px-4 py-3">
        <span className="text-sm font-bold text-teal-900">Total expense <span className="font-medium text-teal-700">· {picked.length} {picked.length === 1 ? 'entry' : 'entries'}</span></span>
        <span className="shrink-0 text-right"><span className="block font-semibold">{formatINR(total)}</span><span className="block text-xs text-stone-500">{pa(total)}</span></span>
      </div>
      {!picked.length && <p className="text-sm text-stone-500">No expenses.</p>}
      <div className="space-y-3">
        {list.map(([name, g]) => (
          <section key={name} className="overflow-hidden rounded-2xl border border-stone-200">
            <div className="flex items-baseline justify-between gap-2 bg-stone-50 px-4 py-2">
              <span className="min-w-0 truncate text-sm font-bold text-stone-800">{name} <span className="font-medium text-stone-500">({g.rows.length})</span></span>
              <span className="shrink-0 text-right text-sm"><span className="font-semibold">{formatINR(g.total)}</span> <span className="text-xs text-stone-500">{[pa(g.total), pct(g.total)].filter(Boolean).join(' · ')}</span></span>
            </div>
            <ul className="divide-y divide-stone-100">
              {[...g.rows].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.created_at.localeCompare(b.created_at)).map((t) => (
                <li key={t.id} className="flex items-center">
                  <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2">
                    <span className="w-20 shrink-0 whitespace-nowrap text-xs text-stone-500 md:w-24 md:text-sm md:text-stone-700">{formatDate(t.start_date)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.item?.name}</span>
                      <span className="block truncate text-xs text-stone-500">
                        {t.quantity != null && t.rate != null ? <>{t.quantity} {t.unit ?? ''} × {formatINR(t.rate)}</> : null}
                        {t.party ? `${t.quantity != null && t.rate != null ? ' · ' : ''}${t.party}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold">{formatINR(t.net_amount)}</span>
                      <span className="block text-xs text-stone-500">{pa(Number(t.net_amount))}</span>
                    </span>
                  </div>
                  {t.bill_path && (
                    <button aria-label="Open bill" onClick={() => openBill(t.bill_path!)} className="mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100"><Paperclip className="h-4 w-4" /></button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  )
}
