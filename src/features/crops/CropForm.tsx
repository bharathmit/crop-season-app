import { useState, type FormEvent } from 'react'
import Sheet from '../../components/ui/Sheet'
import { Button, ErrorText, Field, FormGrid, NumberInput, Select, TextArea, TextInput, toNumberOrNull, toTextOrNull } from '../../components/ui/form'
import { capitalize, formatAcres } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { CROP_STATUSES, SEASONS, type Crop, type Farm } from '../../types/domain'
import { dbMessage } from '../farms/data'
import { useCropStages } from './data'

const perAcreKg = (kg: number, acres: number) => (Math.round((kg / acres) * 10) / 10).toLocaleString('en-IN')

export default function CropForm({
  crop,
  farms,
  knownNames,
  onClose,
  onSaved,
}: {
  crop: Crop | null
  farms: Farm[]
  knownNames: string[]
  onClose: () => void
  onSaved: (id: string) => void
}) {
  // Farm picker: farms in use, plus the crop's saved farm.
  const farmOptions = farms.filter((x) => x.is_active || x.id === crop?.farm_id)
  const firstFarm = farmOptions[0]
  const isCustomSeason = crop ? !(SEASONS as readonly string[]).includes(crop.season) : false
  const [f, setF] = useState({
    farm_id: crop?.farm_id ?? firstFarm?.id ?? '',
    crop_name: crop?.crop_name ?? 'Paddy',
    variety: crop?.variety ?? '',
    season: isCustomSeason ? 'custom' : (crop?.season ?? 'Samba'),
    custom_season: isCustomSeason ? (crop?.season ?? '') : '',
    season_year: (crop?.season_year ?? new Date().getFullYear()).toString(),
    area_acres: crop?.area_acres?.toString() ?? firstFarm?.area_acres?.toString() ?? '',
    sowing_date: crop?.sowing_date ?? '',
    status: crop?.status ?? 'active',
    harvest_date: crop?.harvest_date ?? '',
    expected_yield_kg: crop?.expected_yield_kg?.toString() ?? '',
    actual_yield_kg: crop?.actual_yield_kg?.toString() ?? '',
    crop_reason: crop?.crop_reason ?? '',
    soil_test_date: crop?.soil_test_date ?? '',
    soil_lab: crop?.soil_lab ?? '',
    soil_ph: crop?.soil_ph?.toString() ?? '',
    soil_ec: crop?.soil_ec?.toString() ?? '',
    soil_oc_pct: crop?.soil_oc_pct?.toString() ?? '',
    soil_n: crop?.soil_n?.toString() ?? '',
    soil_p: crop?.soil_p?.toString() ?? '',
    soil_k: crop?.soil_k?.toString() ?? '',
    soil_notes: crop?.soil_notes ?? '',
    current_stage_id: crop?.current_stage_id ?? '',
  })
  // Edit only: current stage picker (active stages, plus the saved one).
  const stages = useCropStages(crop?.id)
  const stageOptions = (stages.data ?? []).filter((s) => s.is_active || s.id === crop?.current_stage_id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  type K = keyof typeof f
  const set = (k: K) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const farm = farms.find((x) => x.id === f.farm_id)
  const acresNum = toNumberOrNull(f.area_acres)
  const expected = toNumberOrNull(f.expected_yield_kg)
  const actual = toNumberOrNull(f.actual_yield_kg)

  async function save(e?: FormEvent) {
    e?.preventDefault()
    const acres = toNumberOrNull(f.area_acres)
    const year = toNumberOrNull(f.season_year)
    const season = f.season === 'custom' ? f.custom_season.trim() : f.season
    if (!f.farm_id) return setError('Add a farm first.')
    if (!f.crop_name.trim()) return setError('Enter the crop name.')
    if (!season) return setError('Enter the season name.')
    if (!year || year < 2000 || year > 2100) return setError('Enter a valid year.')
    if (!acres || acres <= 0) return setError('Enter the crop area in acres.')
    const ph = toNumberOrNull(f.soil_ph)
    if (ph != null && (ph < 0 || ph > 14)) return setError('Soil pH must be between 0 and 14.')
    const nums = [expected, actual, toNumberOrNull(f.soil_ec), toNumberOrNull(f.soil_oc_pct), toNumberOrNull(f.soil_n), toNumberOrNull(f.soil_p), toNumberOrNull(f.soil_k)]
    if (nums.some((n) => n != null && (Number.isNaN(n) || n < 0))) return setError('Yield and soil values must be numbers, 0 or more.')
    setBusy(true)
    const row = {
      farm_id: f.farm_id,
      crop_name: f.crop_name.trim(),
      variety: toTextOrNull(f.variety),
      season,
      season_year: year,
      area_acres: acres,
      sowing_date: toTextOrNull(f.sowing_date),
      status: f.status as Crop['status'],
      harvest_date: toTextOrNull(f.harvest_date),
      expected_yield_kg: expected,
      actual_yield_kg: actual,
      crop_reason: toTextOrNull(f.crop_reason),
      soil_test_date: toTextOrNull(f.soil_test_date),
      soil_lab: toTextOrNull(f.soil_lab),
      soil_ph: ph,
      soil_ec: toNumberOrNull(f.soil_ec),
      soil_oc_pct: toNumberOrNull(f.soil_oc_pct),
      soil_n: toNumberOrNull(f.soil_n),
      soil_p: toNumberOrNull(f.soil_p),
      soil_k: toNumberOrNull(f.soil_k),
      soil_notes: toTextOrNull(f.soil_notes),
      ...(crop && f.current_stage_id ? { current_stage_id: f.current_stage_id } : {}),
    }
    const res = crop
      ? await supabase.from('crops').update(row).eq('id', crop.id).select('id').single()
      : await supabase.from('crops').insert(row).select('id').single()
    setBusy(false)
    if (res.error) return setError(dbMessage(res.error.message))
    onSaved(res.data.id)
  }

  async function remove() {
    if (!crop || !window.confirm(`Delete "${crop.crop_name}" (${crop.season} ${crop.season_year}) with its stages and tasks?`)) return
    setBusy(true)
    const { error } = await supabase.from('crops').delete().eq('id', crop.id)
    setBusy(false)
    if (error) return setError(dbMessage(error.message))
    onSaved('')
  }

  return (
    <Sheet
      open
      title={crop ? 'Edit crop' : 'Add crop'}
      onClose={onClose}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {crop ? <Button tone="danger" onClick={remove} disabled={busy}>Delete</Button> : <span />}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button tone="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={() => save()} disabled={busy}>{busy ? 'Saving…' : 'Save crop'}</Button>
          </div>
        </div>
      }
    >
      <form onSubmit={save} className="space-y-4">
        <FormGrid>
          <Field label="Crop *" hint={!crop ? 'Paddy gets the paddy checklist as tasks.' : undefined}>
            <TextInput list="crop-names" value={f.crop_name} onChange={set('crop_name')} />
            <datalist id="crop-names">
              {knownNames.map((n) => <option key={n} value={n} />)}
            </datalist>
          </Field>
          <Field label="Variety"><TextInput value={f.variety} onChange={set('variety')} placeholder="e.g. White Ponni" /></Field>
          <Field label="Season *">
            <Select value={f.season} onChange={set('season')}>
              {SEASONS.map((s) => <option key={s} value={s}>{s}</option>)}
              <option value="custom">Other…</option>
            </Select>
          </Field>
          {f.season === 'custom' && <Field label="Season name *"><TextInput value={f.custom_season} onChange={set('custom_season')} /></Field>}
          <Field label="Year *"><NumberInput inputMode="numeric" value={f.season_year} onChange={set('season_year')} /></Field>
          <Field label="Farm *">
            <Select value={f.farm_id} onChange={set('farm_id')}>
              {farmOptions.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
          </Field>
          <Field label="Area (acres) *" hint={farm ? `Farm size: ${formatAcres(farm.area_acres)}. Used for all per-acre figures.` : undefined}>
            <NumberInput value={f.area_acres} onChange={set('area_acres')} />
          </Field>
          <Field label="Sowing date" hint="Used for crop age."><TextInput type="date" value={f.sowing_date} onChange={set('sowing_date')} /></Field>
          <Field label="Status">
            <Select value={f.status} onChange={set('status')}>
              {CROP_STATUSES.map((s) => <option key={s} value={s}>{capitalize(s)}</option>)}
            </Select>
          </Field>
          {crop && (
            <Field label="Current stage">
              <Select value={f.current_stage_id} onChange={set('current_stage_id')}>
                {!f.current_stage_id && <option value="">—</option>}
                {stageOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
          )}
        </FormGrid>

        <Field label="Why this crop?" hint="e.g. market has a high price, suits the soil, water available.">
          <TextArea value={f.crop_reason} onChange={set('crop_reason')} />
        </Field>

        <fieldset className="rounded-xl border border-stone-200 p-4">
          <legend className="px-1 text-sm font-semibold text-stone-800">Harvest</legend>
          <FormGrid>
            <Field label="Expected yield (kg)" hint={expected != null && acresNum ? `${perAcreKg(expected, acresNum)} kg / acre` : undefined}>
              <NumberInput value={f.expected_yield_kg} onChange={set('expected_yield_kg')} />
            </Field>
            {crop && <Field label="Harvest date"><TextInput type="date" value={f.harvest_date} onChange={set('harvest_date')} /></Field>}
            {crop && (
              <Field label="Actual yield (kg)" hint={actual != null && acresNum ? `${perAcreKg(actual, acresNum)} kg / acre` : undefined}>
                <NumberInput value={f.actual_yield_kg} onChange={set('actual_yield_kg')} />
              </Field>
            )}
            {crop && expected != null && actual != null && expected > 0 && (
              <div className={`self-end rounded-lg px-3 py-2 text-sm ${actual >= expected ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'}`}>
                Actual vs expected: <strong>{actual - expected >= 0 ? '+' : ''}{(actual - expected).toLocaleString('en-IN')} kg ({Math.round((actual / expected) * 1000) / 10}%)</strong>
              </div>
            )}
          </FormGrid>
        </fieldset>

        <fieldset className="rounded-xl border border-stone-200 p-4">
          <legend className="px-1 text-sm font-semibold text-stone-800">Soil test report</legend>
          <FormGrid>
            <Field label="Test date"><TextInput type="date" value={f.soil_test_date} onChange={set('soil_test_date')} /></Field>
            <Field label="Lab / tested by"><TextInput value={f.soil_lab} onChange={set('soil_lab')} placeholder="e.g. Soil Testing Lab, Villupuram" /></Field>
            <Field label="pH"><NumberInput value={f.soil_ph} onChange={set('soil_ph')} placeholder="e.g. 7.2" /></Field>
            <Field label="EC (dS/m)"><NumberInput value={f.soil_ec} onChange={set('soil_ec')} placeholder="e.g. 0.4" /></Field>
            <Field label="Organic carbon (%)"><NumberInput value={f.soil_oc_pct} onChange={set('soil_oc_pct')} placeholder="e.g. 0.5" /></Field>
            <Field label="Nitrogen N (kg/ha)"><NumberInput value={f.soil_n} onChange={set('soil_n')} /></Field>
            <Field label="Phosphorus P (kg/ha)"><NumberInput value={f.soil_p} onChange={set('soil_p')} /></Field>
            <Field label="Potassium K (kg/ha)"><NumberInput value={f.soil_k} onChange={set('soil_k')} /></Field>
          </FormGrid>
          <Field label="Remarks / recommendation" className="mt-4">
            <TextArea value={f.soil_notes} onChange={set('soil_notes')} placeholder="e.g. Low zinc – apply 25 kg ZnSO4 / ha" />
          </Field>
        </fieldset>
        <ErrorText>{error}</ErrorText>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
