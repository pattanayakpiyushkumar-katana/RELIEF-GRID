import { useState } from 'react'
import { AlertTriangle, Play, RotateCcw, Sliders } from 'lucide-react'
import { ComparisonBarChart } from '../components/Charts'
import { Badge, Button, Card, ConfirmDialog, PageHeader, useToast } from '../components/ui'
import { DEMO_SIMULATION_ZONES } from '../data/demoData'

const DEFAULT_PARAMS = {
  floodSeverity: 3,
  incidentVolume: 48,
  shelterCapacityPct: 100,
  teamAvailabilityPct: 80,
  foodWaterStockPct: 75,
  roadAccessibilityPct: 65,
}

const BASELINE_PARAMS = {
  floodSeverity: 2,
  incidentVolume: 30,
  shelterCapacityPct: 120,
  teamAvailabilityPct: 100,
  foodWaterStockPct: 100,
  roadAccessibilityPct: 100,
}

function runModel(params, floodedZones) {
  const totalTeams = 5 // matches 5 DEMO rescue teams
  const activeTeams = Math.max(1, totalTeams * (params.teamAvailabilityPct / 100))
  const severityMult = 0.65 + params.floodSeverity * 0.24
  const roadFactor = Math.max(0.3, params.roadAccessibilityPct / 100)
  const zonePenalty = floodedZones.length * 0.08

  // Estimated hourly response capacity scaled by active teams, road access, and flood severity
  const capacityPerHr = Math.max(
    1,
    Math.round((activeTeams * 6 * roadFactor) / (1 + zonePenalty))
  )

  // Unserved requests over a 3-hour peak surge window
  const servedInWindow = Math.round(capacityPerHr * 3)
  const effectiveDemand = Math.round(params.incidentVolume * severityMult * 0.85)
  const unserved = Math.max(0, effectiveDemand - servedInWindow)

  // Shelter pressure (%)
  const baseShelterPct = 62
  const shelterDemand = (baseShelterPct * params.incidentVolume) / 48 * (0.78 + params.floodSeverity * 0.1)
  const shelterPressurePct = Math.min(
    180,
    Math.round((shelterDemand * 100) / Math.max(40, params.shelterCapacityPct))
  )

  // Resource shortages (estimated % below safe food & water reserve for incident volume)
  const requiredStockIndex = Math.round((params.incidentVolume / 48) * severityMult * 75)
  const shortagePct = Math.max(0, Math.round(((requiredStockIndex - params.foodWaterStockPct) / Math.max(1, requiredStockIndex)) * 100))
  const shortageLines = shortagePct === 0 ? 0 : Math.min(9, Math.max(1, Math.ceil(shortagePct / 14)))

  // Team workload (requests assigned per active team)
  const teamWorkload = Number((effectiveDemand / activeTeams).toFixed(1))

  const zones = DEMO_SIMULATION_ZONES.map((z) => {
    const disrupted = floodedZones.includes(z.id)
    const load = Math.min(
      100,
      Math.round((z.baseLoad * severityMult * (disrupted ? 1.2 : 0.88)) / Math.max(0.45, roadFactor))
    )
    return { ...z, disrupted, simulatedLoad: load }
  })

  return {
    unserved,
    shelterPressurePct,
    shortagePct,
    shortageLines,
    teamWorkload,
    capacityPerHr,
    zones,
  }
}

function computeSimulation(params, floodedZones) {
  return {
    before: runModel(BASELINE_PARAMS, []),
    after: runModel(params, floodedZones),
  }
}

export default function SimulatorPage() {
  const { showToast } = useToast()
  const [params, setParams] = useState(DEFAULT_PARAMS)
  const [floodedZones, setFloodedZones] = useState(['howrah', 'behala'])
  const [result, setResult] = useState(() => computeSimulation(DEFAULT_PARAMS, ['howrah', 'behala']))
  const [dirty, setDirty] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  function updateParam(key, value) {
    setParams((prev) => ({ ...prev, [key]: value }))
    setDirty(true)
  }

  function toggleZone(zoneId) {
    setFloodedZones((prev) =>
      prev.includes(zoneId) ? prev.filter((id) => id !== zoneId) : [...prev, zoneId]
    )
    setDirty(true)
  }

  function handleRecalculate() {
    setResult(computeSimulation(params, floodedZones))
    setDirty(false)
    showToast({
      title: 'SIMULATED scenario updated',
      description: 'Calculated from local planning formulas (not live data).',
      tone: 'info',
    })
  }

  function handleResetConfirm() {
    setParams(BASELINE_PARAMS)
    setFloodedZones([])
    setResult(computeSimulation(BASELINE_PARAMS, []))
    setDirty(false)
    setConfirmReset(false)
    showToast({ title: 'Baseline restored', description: 'Reset all 6 simulation sliders.', tone: 'info' })
  }

  const sliderDefs = [
    { key: 'floodSeverity', label: 'Flood severity', min: 1, max: 5, step: 1, display: `Level ${params.floodSeverity} / 5` },
    { key: 'incidentVolume', label: 'Number of SOS incidents', min: 15, max: 150, step: 5, display: `${params.incidentVolume} SOS` },
    { key: 'shelterCapacityPct', label: 'Shelter capacity', min: 50, max: 200, step: 10, display: `${params.shelterCapacityPct}%` },
    { key: 'teamAvailabilityPct', label: 'Rescue team availability', min: 25, max: 100, step: 5, display: `${params.teamAvailabilityPct}%` },
    { key: 'foodWaterStockPct', label: 'Food & water stock', min: 25, max: 150, step: 5, display: `${params.foodWaterStockPct}%` },
    { key: 'roadAccessibilityPct', label: 'Road accessibility', min: 20, max: 100, step: 5, display: `${params.roadAccessibilityPct}%` },
  ]

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <PageHeader
        dark
        eyebrow="Planning Sandbox"
        title="What-If Disaster Simulator"
        badges={<Badge variant="darkDemo">ALL RESULTS SIMULATED</Badge>}
        description="Explore how flood severity, SOS load, shelter capacity, team availability, food/water stock, and road access interact. Results are simplified planning estimates, NOT live forecasts."
        actions={
          <Button type="button" variant="darkSecondary" size="sm" onClick={() => setConfirmReset(true)}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset to Baseline
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card dark className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Sliders className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Scenario Controls (SIMULATED)
            </h2>
            {dirty && <Badge variant="darkDemo">Unapplied</Badge>}
          </div>

          {sliderDefs.map((ctrl) => {
            const sliderId = `sim-${ctrl.key}`
            return (
              <div key={ctrl.key} className="space-y-1">
                <div className="flex justify-between gap-2 text-xs">
                  <label htmlFor={sliderId} className="font-semibold text-slate-200">
                    {ctrl.label}
                  </label>
                  <span className="font-mono font-bold tabular-nums text-amber-300">{ctrl.display}</span>
                </div>
                <input
                  id={sliderId}
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={params[ctrl.key]}
                  aria-valuetext={ctrl.display}
                  onChange={(e) => updateParam(ctrl.key, Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )
          })}

          <fieldset className="space-y-2 border-t border-[#223352] pt-3">
            <legend className="text-xs font-bold text-slate-200">Disrupted zones (SIMULATED)</legend>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_SIMULATION_ZONES.map((z) => {
                const active = floodedZones.includes(z.id)
                return (
                  <button
                    key={z.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleZone(z.id)}
                    className={`min-h-9 cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-red-500 bg-red-950/80 text-red-100'
                        : 'border-[#4e6485] bg-[#060b14] text-slate-300 hover:text-white'
                    }`}
                  >
                    {z.name}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <Button type="button" variant="primary" className="w-full" onClick={handleRecalculate}>
            <Play className="h-4 w-4" aria-hidden="true" />
            Recalculate Simulation
          </Button>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: 'Unserved requests', before: `${result.before.unserved}`, after: `${result.after.unserved}` },
              { label: 'Shelter pressure', before: `${result.before.shelterPressurePct}%`, after: `${result.after.shelterPressurePct}%` },
              { label: 'Resource shortages', before: `${result.before.shortageLines} lines`, after: `${result.after.shortageLines} lines (${result.after.shortagePct}%)` },
              { label: 'Team workload', before: `${result.before.teamWorkload}/team`, after: `${result.after.teamWorkload}/team` },
              { label: 'Est. response capacity', before: `${result.before.capacityPerHr}/hr`, after: `${result.after.capacityPerHr}/hr` },
            ].map((card) => (
              <Card key={card.label} dark className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-xs font-medium text-slate-300">{card.label}</dt>
                  <span className="rounded bg-amber-950/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                    SIM
                  </span>
                </div>
                <dd className="mt-2 flex flex-wrap items-baseline gap-1.5 font-mono tabular-nums">
                  <span className="text-xs text-slate-400">{card.before}</span>
                  <span aria-hidden="true" className="text-slate-400">→</span>
                  <span className="text-xl font-bold text-amber-300">{card.after}</span>
                </dd>
              </Card>
            ))}
          </dl>

          <Card dark className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Baseline vs. Scenario Comparison (SIMULATED)</h2>
              <Badge variant="darkDemo">Transparent Formula</Badge>
            </div>
            <ComparisonBarChart
              rows={[
                { label: 'Unserved Requests (3h peak)', before: result.before.unserved, after: result.after.unserved, unit: 'cases' },
                { label: 'Shelter Pressure', before: result.before.shelterPressurePct, after: result.after.shelterPressurePct, unit: '%' },
                { label: 'Food & Water Shortfall', before: result.before.shortagePct, after: result.after.shortagePct, unit: '%' },
                { label: 'Team Workload (per team)', before: result.before.teamWorkload, after: result.after.teamWorkload, unit: 'req' },
                { label: 'Response Capacity (served/hr)', before: result.before.capacityPerHr, after: result.after.capacityPerHr, unit: '/hr' },
              ]}
            />
          </Card>

          <Card dark className="p-5">
            <h2 className="mb-3 text-sm font-bold text-white">Projected Zone Stress (SIMULATED)</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {result.after.zones.map((z) => {
                const highRisk = z.simulatedLoad >= 75 || z.disrupted
                return (
                  <li
                    key={z.id}
                    className={`rounded-lg border p-3.5 text-xs ${
                      highRisk ? 'border-red-500/60 bg-red-950/40' : 'border-[#223352] bg-[#060b14]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">{z.name}</span>
                      {highRisk && (
                        <Badge variant="darkDanger">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" /> High
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1.5 font-mono text-lg font-bold tabular-nums text-amber-300">
                      {z.simulatedLoad}% load
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-300">
                      {z.disrupted ? 'Disruption active (SIMULATED)' : 'Standard load (SIMULATED)'}
                    </p>
                  </li>
                )
              })}
            </ul>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={handleResetConfirm}
        dark
        title="Reset simulator to baseline?"
        description="This clears all 6 scenario slider adjustments and disrupted zone selections."
        confirmLabel="Reset baseline"
      />
    </div>
  )
}
