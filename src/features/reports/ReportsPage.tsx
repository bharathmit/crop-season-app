import { useSearchParams } from 'react-router-dom'
import CropReports from './CropReports'
import EntityReports from './EntityReports'

type Tab = 'crops' | 'machinery' | 'farm'
const TABS: { key: Tab; label: string }[] = [
  { key: 'crops', label: 'Crops' },
  { key: 'machinery', label: 'Machinery' },
  { key: 'farm', label: 'Farm' },
]

// Reports: Crops / Machinery / Farm tabs (kept in ?tab=). Each tab: filters, report list, report with PDF and Excel.
export default function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'crops') as Tab
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Reports" className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 sm:inline-grid">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setParams(t.key === 'crops' ? {} : { tab: t.key }, { replace: true })}
            className={`min-h-11 rounded-lg px-4 text-sm font-semibold sm:px-6 ${tab === t.key ? 'bg-white text-green-800 shadow-sm' : 'text-stone-600'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'crops' && <CropReports />}
      {tab === 'machinery' && <EntityReports key="machinery" kind="machinery" />}
      {tab === 'farm' && <EntityReports key="farm" kind="farm" />}
    </div>
  )
}
