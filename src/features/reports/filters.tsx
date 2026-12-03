import { Check } from 'lucide-react'
import { Field, TextInput } from '../../components/ui/form'

// Segmented buttons (status / report name).
export function Segmented<K extends string>({ label, value, options, onChange }: { label: string; value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-xl bg-stone-100 p-1 sm:inline-grid" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={value === o.key} onClick={() => onChange(o.key)}
          className={`min-h-11 rounded-lg px-2 text-[13px] font-medium leading-tight sm:px-4 sm:text-sm ${value === o.key ? 'bg-white text-green-800 shadow-sm' : 'text-stone-600'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

// From / To date inputs with Clear (in the label row so both dates get the full width on phones).
export function DateRangeFields({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-stone-700">Dates</span>
        <button type="button" onClick={() => { setFrom(''); setTo('') }} disabled={!from && !to} className="min-h-11 rounded-lg px-2 text-sm font-medium text-green-800 hover:bg-green-50 disabled:text-stone-400">Clear</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="From"><TextInput className="min-w-0" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><TextInput className="min-w-0" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
    </div>
  )
}

export type PickItem = { id: string; label: string; sub?: string }

// Tick list of crops / machines / farms with All / None.
export function PickList({ label, items, picked, onChange }: { label: string; items: PickItem[]; picked: Set<string>; onChange: (s: Set<string>) => void }) {
  const toggle = (id: string) => {
    const s = new Set(picked)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    onChange(s)
  }
  const n = items.filter((i) => picked.has(i.id)).length
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-stone-700">{label} <span className="font-normal text-stone-500">({n} of {items.length})</span></span>
        <span className="flex gap-1">
          <button type="button" onClick={() => onChange(new Set(items.map((i) => i.id)))} className="min-h-11 rounded-lg px-2 text-sm font-medium text-green-800 hover:bg-green-50">All</button>
          <button type="button" onClick={() => onChange(new Set())} className="min-h-11 rounded-lg px-2 text-sm font-medium text-green-800 hover:bg-green-50">None</button>
        </span>
      </div>
      {!items.length ? (
        <p className="rounded-xl border border-dashed border-stone-200 p-3 text-sm text-stone-500">Nothing matches the filter.</p>
      ) : (
        <ul className="max-h-60 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 bg-white">
          {items.map((i) => {
            const on = picked.has(i.id)
            return (
              <li key={i.id}>
                <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(i.id)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-stone-50">
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded border ${on ? 'border-green-700 bg-green-700 text-white' : 'border-stone-300 bg-white'}`}>{on && <Check className="h-3.5 w-3.5" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{i.label}</span>
                    {i.sub && <span className="block truncate text-xs text-stone-500">{i.sub}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// Picked ids for a filtered list: everything is ticked unless the user unticked it,
// so items that appear when the filter changes start ticked.
export function usePicked(items: PickItem[], excluded: Set<string>, setExcluded: (s: Set<string>) => void) {
  const picked = new Set(items.filter((i) => !excluded.has(i.id)).map((i) => i.id))
  const onChange = (s: Set<string>) => {
    const shown = new Set(items.map((i) => i.id))
    setExcluded(new Set([...[...excluded].filter((id) => !shown.has(id)), ...items.filter((i) => !s.has(i.id)).map((i) => i.id)]))
  }
  return { picked, onChange }
}
