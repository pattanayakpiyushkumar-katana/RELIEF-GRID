import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Crosshair,
  Layers,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react'
import CommandGate from '../components/CommandGate'
import DispatchModal from '../components/DispatchModal'
import LeafletMap from '../components/LeafletMap'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PriorityBadge,
  StatusBadge,
  Tabs,
  inputClassDark,
  useToast,
} from '../components/ui'
import {
  DEMO_COMMUNITY_REPORTS,
  DEMO_FLOOD_ZONES,
  DEMO_SANDBOX_INCIDENTS,
  DEMO_SANDBOX_TEAMS,
  DEMO_SHELTER_FACILITIES,
  KOLKATA_CENTER,
} from '../data/demoData'
import {
  fetchAllSos,
  fetchNearbyShelters,
  fetchReports,
  fetchRescueTeams,
  getSavedDispatchPin,
  loadStorageJson,
  setSavedDispatchPin,
  STORAGE_KEYS,
  updateSosStatus,
} from '../lib/api'
import { formatAge, formatCategoryLabel, formatCoords, getPriorityMeta } from '../lib/utils'

const DEFAULT_LAYERS = {
  incidents: true,
  shelters: true,
  teams: true,
  hazards: true,
  zones: true,
  heatmap: true,
}

const TIME_WINDOWS_MS = {
  '1h': 3600000,
  '6h': 6 * 3600000,
  '24h': 24 * 3600000,
}

export default function MapPage() {
  const { showToast } = useToast()
  const mapRef = useRef(null)

  const [pin, setPin] = useState(() => getSavedDispatchPin())
  const [unlocked, setUnlocked] = useState(false)
  const [demoMode, setDemoMode] = useState(() => !getSavedDispatchPin())
  const [authError, setAuthError] = useState('')
  const [loading, setLoading] = useState(false)

  const [incidents, setIncidents] = useState(DEMO_SANDBOX_INCIDENTS)
  const [teams, setTeams] = useState(DEMO_SANDBOX_TEAMS)
  const [shelters, setShelters] = useState([])
  const [hazards, setHazards] = useState(() =>
    loadStorageJson(STORAGE_KEYS.COMMUNITY_REPORTS, DEMO_COMMUNITY_REPORTS).filter(
      (item) => item.lat != null && item.lng != null
    )
  )

  const [layers, setLayers] = useState(DEFAULT_LAYERS)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [severityFilter, setSeverityFilter] = useState('all')
  const [timeFilter, setTimeFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [listTab, setListTab] = useState('incidents')
  const [selectedItem, setSelectedItem] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [modalLoading, setModalLoading] = useState(false)
  const [modalError, setModalError] = useState('')

  const loadLive = useCallback(async (activePin) => {
    setLoading(true)
    setAuthError('')
    try {
      const [sosList, teamList, shelterList] = await Promise.all([
        fetchAllSos(activePin),
        fetchRescueTeams(activePin),
        fetchNearbyShelters(KOLKATA_CENTER.lat, KOLKATA_CENTER.lng, 10),
      ])
      setSavedDispatchPin(activePin)
      setPin(activePin)
      setUnlocked(true)
      setDemoMode(false)
      setIncidents(sosList)
      setTeams(teamList)
      setShelters(shelterList)
      showToast({
        title: 'Live map unlocked',
        description: `Loaded ${sosList.length} SOS record(s).`,
        tone: 'success',
      })
    } catch (err) {
      setAuthError(err.message || 'Invalid Dispatch PIN')
      setSavedDispatchPin('')
      setUnlocked(false)
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchNearbyShelters(KOLKATA_CENTER.lat, KOLKATA_CENTER.lng, 10)
      .then(setShelters)
      .catch(() => {})
    fetchReports()
      .then((list) => {
        if (!Array.isArray(list)) return
        const mapped = list
          .filter((r) => r.lat != null && r.lng != null)
          .map((r) => ({
            id: r.id,
            area: r.area,
            type: r.report_type,
            note: r.note,
            lat: r.lat,
            lng: r.lng,
            severity: r.severity || 'medium',
            verified: r.verified,
          }))
        if (mapped.length) setHazards(mapped)
      })
      .catch(() => {})
    const saved = getSavedDispatchPin()
    if (saved) loadLive(saved)
  }, [loadLive])

  const q = searchQuery.trim().toLowerCase()

  const filteredIncidents = useMemo(() => {
    const windowMs = TIME_WINDOWS_MS[timeFilter] || null
    const nowMs = Date.now()
    return incidents.filter((inc) => {
      if (categoryFilter !== 'all' && inc.category !== categoryFilter) return false
      if (severityFilter !== 'all' && String(inc.priority).toLowerCase() !== severityFilter) return false
      if (windowMs && inc.created_at) {
        const ts = new Date(inc.created_at).getTime()
        if (Number.isFinite(ts) && nowMs - ts > windowMs) return false
      }
      if (!q) return true
      return (
        String(inc.id).toLowerCase().includes(q) ||
        String(inc.message).toLowerCase().includes(q) ||
        String(inc.translation || '').toLowerCase().includes(q) ||
        String(inc.category || '').toLowerCase().includes(q)
      )
    })
  }, [incidents, categoryFilter, severityFilter, timeFilter, q])

  const densityStats = useMemo(() => {
    const buckets = new Map()
    filteredIncidents.forEach((inc) => {
      if (inc.lat == null || inc.lng == null) return
      const key = `${(Math.round(Number(inc.lat) / 0.015) * 0.015).toFixed(3)},${(Math.round(Number(inc.lng) / 0.015) * 0.015).toFixed(3)}`
      buckets.set(key, (buckets.get(key) || 0) + 1)
    })
    let peak = 0
    buckets.forEach((count) => {
      if (count > peak) peak = count
    })
    return { clusters: buckets.size, peak }
  }, [filteredIncidents])

  const filteredShelters = useMemo(() => {
    if (!q) return shelters
    return shelters.filter((s) => s.name.toLowerCase().includes(q))
  }, [shelters, q])

  const filteredTeams = useMemo(() => {
    if (!q) return teams
    return teams.filter(
      (t) => t.name.toLowerCase().includes(q) || String(t.skills).toLowerCase().includes(q)
    )
  }, [teams, q])

  const filteredHazards = useMemo(() => {
    return hazards.filter((h) => {
      if (severityFilter !== 'all' && String(h.severity || 'medium').toLowerCase() !== severityFilter) return false
      if (!q) return true
      return (
        String(h.area).toLowerCase().includes(q) ||
        String(h.type).toLowerCase().includes(q) ||
        String(h.note).toLowerCase().includes(q)
      )
    })
  }, [hazards, severityFilter, q])

  const filteredZones = useMemo(() => {
    return DEMO_FLOOD_ZONES.filter((z) => {
      if (severityFilter !== 'all' && z.severity !== severityFilter) return false
      if (!q) return true
      return z.name.toLowerCase().includes(q)
    })
  }, [severityFilter, q])

  function selectAndFocus(kind, data) {
    setSelectedItem({ kind, data })
    if (kind === 'zone' && data.coords?.[0]) {
      mapRef.current?.focusOn(data.coords[0][0], data.coords[0][1], 13)
    } else if (data.lat != null && data.lng != null) {
      mapRef.current?.focusOn(data.lat, data.lng, 14)
    }
  }

  function resetFilters() {
    setCategoryFilter('all')
    setSeverityFilter('all')
    setTimeFilter('all')
    setSearchQuery('')
  }

  async function handleConfirmDispatch({ incidentId, status, team_id }) {
    setModalError('')
    if (demoMode && !unlocked) {
      const updated = incidents.map((item) =>
        item.id === incidentId ? { ...item, status, team_id } : item
      )
      setIncidents(updated)
      setSelectedItem({ kind: 'incident', data: updated.find((i) => i.id === incidentId) })
      setModalOpen(false)
      showToast({ title: 'DEMO marker updated', description: `Status set to ${status}.`, tone: 'info' })
      return
    }
    setModalLoading(true)
    try {
      const updatedRow = await updateSosStatus(incidentId, { status, team_id }, pin)
      setIncidents((prev) => prev.map((item) => (item.id === incidentId ? updatedRow : item)))
      setSelectedItem({ kind: 'incident', data: updatedRow })
      setModalOpen(false)
      showToast({ title: 'Mission updated', description: `Saved "${status}" in database.`, tone: 'success' })
    } catch (err) {
      setModalError(err.message || 'Update failed')
    } finally {
      setModalLoading(false)
    }
  }

  const shelterFacilities =
    selectedItem?.kind === 'shelter'
      ? Array.isArray(selectedItem.data.facilities) && selectedItem.data.facilities.length > 0
        ? selectedItem.data.facilities
        : DEMO_SHELTER_FACILITIES[selectedItem.data.id] || ['Drinking water (DEMO)', 'Covered shelter (DEMO)']
      : []

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6">
      <PageHeader
        dark
        eyebrow="Geospatial Ops"
        title="Interactive Disaster Map"
        description="DEMO markers and simulated flood boundaries are clearly labeled. Team markers represent DEMO base locations, not live GPS."
        actions={
          <>
            <Badge variant={unlocked ? 'darkLive' : 'darkDemo'}>
              {unlocked ? 'SOS: LIVE DATABASE' : 'SOS: DEMO SANDBOX'}
            </Badge>
            <Badge variant="darkDemo">Zones / Teams / Shelters: DEMO</Badge>
          </>
        }
      />

      {/* Explicit map safety disclaimer */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3.5 py-2 text-xs text-amber-100">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        <span>
          <strong>DEMO notice:</strong> Flood zones and heatmap clusters are simulated/DEMO only (not actual flood intelligence), team pins are not live GPS, and routes must not be assumed safe without verified official alerts.
        </span>
      </div>

      <CommandGate
        unlocked={unlocked}
        demoMode={demoMode}
        onUnlock={loadLive}
        onLock={() => {
          setSavedDispatchPin('')
          setPin('')
          setUnlocked(false)
          setDemoMode(true)
          setIncidents(DEMO_SANDBOX_INCIDENTS)
          setTeams(DEMO_SANDBOX_TEAMS)
        }}
        onEnableDemo={() => setDemoMode(true)}
        error={authError}
        loading={loading}
      />

      {/* Layer Controls, Search, Filters & Zoom Buttons */}
      <Card dark className="space-y-3 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[200px] flex-1">
            <label htmlFor="map-search" className="sr-only">
              Search map incidents, shelters, teams, hazards, or zones
            </label>
            <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              id="map-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SOS, shelter, team, hazard, or zone..."
              className={`${inputClassDark} pl-9 text-xs`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label htmlFor="map-category-filter" className="sr-only">
                Filter incidents by category
              </label>
              <select
                id="map-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className={`${inputClassDark} w-auto text-xs`}
              >
                <option value="all">All categories</option>
                <option value="rescue">Water Rescue</option>
                <option value="medical">Medical Aid</option>
                <option value="food_water">Food & Water</option>
                <option value="shelter">Shelter</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="map-severity-filter" className="sr-only">
                Filter by severity
              </label>
              <select
                id="map-severity-filter"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className={`${inputClassDark} w-auto text-xs`}
              >
                <option value="all">All severities</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div>
              <label htmlFor="map-time-filter" className="sr-only">
                Filter incidents by time window
              </label>
              <select
                id="map-time-filter"
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
                className={`${inputClassDark} w-auto text-xs`}
              >
                <option value="all">All time</option>
                <option value="1h">Last 1 hour</option>
                <option value="6h">Last 6 hours</option>
                <option value="24h">Last 24 hours</option>
              </select>
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Map zoom controls">
              <Button type="button" size="sm" variant="darkSecondary" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button type="button" size="sm" variant="darkSecondary" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}>
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button type="button" size="sm" variant="darkSecondary" aria-label="Reset map view to Kolkata" onClick={() => mapRef.current?.resetView()}>
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Reset</span>
              </Button>
            </div>
          </div>
        </div>

        <fieldset className="flex flex-wrap items-center gap-2 border-t border-[#223352] pt-3 text-xs">
          <legend className="sr-only">Toggle map layers</legend>
          <span className="inline-flex items-center gap-1.5 pr-1 font-bold text-slate-200">
            <Layers className="h-4 w-4 text-sky-300" aria-hidden="true" /> Layers:
          </span>
          {[
            { key: 'incidents', label: `SOS (${filteredIncidents.length})`, shape: 'rotate-45 rounded-xs bg-red-600' },
            { key: 'teams', label: `Teams (${filteredTeams.length})`, shape: 'rounded-full bg-sky-700' },
            { key: 'shelters', label: `Shelters (${filteredShelters.length})`, shape: 'rounded-xs bg-emerald-700' },
            { key: 'hazards', label: `Hazards (${filteredHazards.length})`, shape: 'rounded-xs bg-amber-600' },
            { key: 'zones', label: `Flood Zones (${filteredZones.length})`, shape: 'border border-dashed border-red-400 bg-red-600/30' },
            { key: 'heatmap', label: `SOS Heatmap (${densityStats.clusters} clusters)`, shape: 'rounded-full bg-orange-500/80 ring-2 ring-orange-400/50' },
          ].map((layer) => (
            <label
              key={layer.key}
              className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-[#4e6485] bg-[#060b14] px-2.5 py-1"
            >
              <input
                type="checkbox"
                checked={layers[layer.key]}
                onChange={(e) => setLayers((prev) => ({ ...prev, [layer.key]: e.target.checked }))}
                className="accent-red-600"
              />
              <span aria-hidden="true" className={`h-2.5 w-2.5 ${layer.shape}`} />
              <span className="font-semibold text-slate-100">{layer.label}</span>
            </label>
          ))}
          {(categoryFilter !== 'all' || severityFilter !== 'all' || timeFilter !== 'all' || searchQuery.trim()) && (
            <Button type="button" size="sm" variant="darkGhost" onClick={resetFilters}>
              Clear filters
            </Button>
          )}
          <span className="ml-auto font-mono text-[11px] text-amber-200">
            Density (DEMO/SIMULATED): {filteredIncidents.length} SOS · {densityStats.clusters} cluster(s) · peak {densityStats.peak}
          </span>
        </fieldset>
      </Card>

      {/* Map + Details Panel */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <LeafletMap
            ref={mapRef}
            center={[KOLKATA_CENTER.lat, KOLKATA_CENTER.lng]}
            zoom={12}
            heightClass="h-[380px] sm:h-[500px]"
            ariaLabel="Interactive disaster map showing SOS incidents, rescue teams, shelters, hazard reports, and simulated flood zones"
            incidents={filteredIncidents}
            shelters={filteredShelters}
            teams={filteredTeams}
            hazards={filteredHazards}
            zones={filteredZones}
            layers={layers}
            darkTiles
            onSelectItem={setSelectedItem}
          />
        </div>

        <Card dark className="flex flex-col justify-between p-4">
          <div className="space-y-4">
            <h2 className="text-base font-bold text-white">Selected Details</h2>

            {!selectedItem ? (
              <p className="rounded-lg border border-dashed border-slate-600 p-4 text-center text-xs text-slate-300">
                Tap any marker or flood zone on the map, or choose from the list below.
              </p>
            ) : selectedItem.kind === 'incident' ? (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={selectedItem.data.isDemo ? 'darkDemo' : 'darkLive'}>
                    {selectedItem.data.isDemo ? 'DEMO / SIMULATED' : 'LIVE SOS'}
                  </Badge>
                  <PriorityBadge priority={selectedItem.data.priority} score={selectedItem.data.score} dark />
                </div>
                <p className="text-sm font-medium text-white">
                  {selectedItem.data.translation || selectedItem.data.message}
                </p>
                <p className="text-slate-300">
                  {formatCategoryLabel(selectedItem.data.category)} · {selectedItem.data.people} people
                </p>
                <p className="font-mono text-slate-300">
                  {formatCoords(selectedItem.data.lat, selectedItem.data.lng)}
                </p>
                <div>
                  <StatusBadge status={selectedItem.data.status} dark />
                </div>
                <div className="space-y-2 pt-1">
                  <Button
                    type="button"
                    variant="emerald"
                    className="w-full"
                    onClick={() => {
                      setModalError('')
                      setModalOpen(true)
                    }}
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Approve / Assign Team
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/track/${encodeURIComponent(selectedItem.data.id)}`}
                      className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-500 bg-slate-800 px-2.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                    >
                      Incident Details
                    </Link>
                    <Link
                      to={`/rescue?sos=${encodeURIComponent(selectedItem.data.id)}`}
                      className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-500 bg-slate-800 px-2.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                    >
                      Rescue Ops
                    </Link>
                  </div>
                </div>
              </div>
            ) : selectedItem.kind === 'shelter' ? (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="darkDemo">DEMO Seeded Shelter</Badge>
                  <Badge variant={selectedItem.data.verified ? 'darkLive' : 'darkDemo'}>
                    {selectedItem.data.verified ? 'DEMO Verified' : 'DEMO Pending'}
                  </Badge>
                </div>
                <p className="text-sm font-bold text-white">{selectedItem.data.name}</p>
                {selectedItem.data.location_label && (
                  <p className="text-slate-300">{selectedItem.data.location_label}</p>
                )}
                <div className="space-y-1">
                  <div className="flex justify-between tabular-nums text-slate-200">
                    <span>Occupancy</span>
                    <span className="font-mono font-semibold">
                      {selectedItem.data.occupancy} / {selectedItem.data.capacity}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-800" role="presentation">
                    <div
                      className="h-full rounded-sm bg-emerald-500"
                      style={{
                        width: `${Math.min(100, Math.round((selectedItem.data.occupancy / selectedItem.data.capacity) * 100))}%`,
                      }}
                    />
                  </div>
                  <p className="text-slate-300 tabular-nums">
                    {selectedItem.data.available_capacity ?? Math.max(0, selectedItem.data.capacity - selectedItem.data.occupancy)} open spots
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-200">Facilities (DEMO)</p>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {shelterFacilities.map((fac) => (
                      <Badge key={fac} variant="darkNeutral">
                        {fac}
                      </Badge>
                    ))}
                  </ul>
                </div>
                {selectedItem.data.accessibility && (
                  <p className="text-slate-200">
                    <strong>Accessibility:</strong> {selectedItem.data.accessibility}
                  </p>
                )}
                <p className="font-mono text-slate-400">
                  {formatCoords(selectedItem.data.lat, selectedItem.data.lng)}
                  {selectedItem.data.updated_at ? ` · Updated ${formatAge(selectedItem.data.updated_at)}` : ''}
                </p>
              </div>
            ) : selectedItem.kind === 'team' ? (
              <div className="space-y-2.5 text-xs">
                <Badge variant="darkDemo">DEMO Base Location — Not Live GPS</Badge>
                <p className="flex items-center gap-2 text-sm font-bold text-white">
                  <Users className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  {selectedItem.data.name}
                </p>
                <p className="text-slate-200">Skills: {selectedItem.data.skills}</p>
                <p className="text-slate-200 tabular-nums">Capacity: {selectedItem.data.capacity} people</p>
                <Badge variant={selectedItem.data.available ? 'darkLive' : 'darkNeutral'}>
                  {selectedItem.data.available ? 'Available (DEMO)' : 'Busy (DEMO)'}
                </Badge>
              </div>
            ) : selectedItem.kind === 'hazard' ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="darkDemo">DEMO Hazard Report</Badge>
                  <PriorityBadge priority={selectedItem.data.severity || 'medium'} dark />
                </div>
                <p className="text-sm font-bold text-white">
                  {selectedItem.data.type} — {selectedItem.data.area}
                </p>
                <p className="text-slate-200">{selectedItem.data.note}</p>
                <p className="text-[11px] text-amber-200">
                  Unverified report — do not assume nearby routes are safe.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="darkDemo">SIMULATED ZONE</Badge>
                  <PriorityBadge priority={selectedItem.data.severity} dark />
                </div>
                <p className="text-sm font-bold text-white">{selectedItem.data.name}</p>
                <p className="text-amber-100">{selectedItem.data.note}</p>
              </div>
            )}

            {/* Keyboard-accessible tabbed list */}
            <div className="space-y-2 border-t border-[#223352] pt-3">
              <Tabs
                dark
                ariaLabel="Map items list"
                active={listTab}
                onChange={setListTab}
                tabs={[
                  { id: 'incidents', label: `SOS (${filteredIncidents.length})` },
                  { id: 'shelters', label: `Shelters (${filteredShelters.length})` },
                  { id: 'hazards', label: `Hazards (${filteredHazards.length})` },
                ]}
              />

              {listTab === 'incidents' &&
                (filteredIncidents.length === 0 ? (
                  <EmptyState dark className="py-4" title="No matching SOS" actionLabel="Reset filters" onAction={resetFilters} />
                ) : (
                  <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
                    {filteredIncidents.map((inc) => (
                      <li key={inc.id}>
                        <button
                          type="button"
                          onClick={() => selectAndFocus('incident', inc)}
                          className={`w-full cursor-pointer rounded-md border px-2.5 py-2 text-left text-xs ${
                            selectedItem?.kind === 'incident' && selectedItem.data.id === inc.id
                              ? 'border-sky-400 bg-[#16243d] text-white'
                              : 'border-[#223352] bg-[#060b14] text-slate-200 hover:bg-[#111d33]'
                          }`}
                        >
                          <span className="font-semibold">[{getPriorityMeta(inc.priority).label}]</span>{' '}
                          <span>{inc.translation || inc.message}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ))}

              {listTab === 'shelters' &&
                (filteredShelters.length === 0 ? (
                  <EmptyState dark className="py-4" title="No shelters found" />
                ) : (
                  <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
                    {filteredShelters.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => selectAndFocus('shelter', s)}
                          className="w-full cursor-pointer rounded-md border border-[#223352] bg-[#060b14] px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-[#111d33]"
                        >
                          <strong>{s.name}</strong> ({s.capacity - s.occupancy} open)
                        </button>
                      </li>
                    ))}
                  </ul>
                ))}

              {listTab === 'hazards' &&
                (filteredHazards.length === 0 ? (
                  <EmptyState dark className="py-4" title="No hazards match" />
                ) : (
                  <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
                    {filteredHazards.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          onClick={() => selectAndFocus('hazard', h)}
                          className="w-full cursor-pointer rounded-md border border-[#223352] bg-[#060b14] px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-[#111d33]"
                        >
                          <strong>{h.type}</strong> — {h.area}
                        </button>
                      </li>
                    ))}
                  </ul>
                ))}
            </div>
          </div>

          {/* Complete Legend (shape + label, never color alone) */}
          <div className="mt-4 space-y-2 border-t border-[#223352] pt-3 text-xs">
            <p className="font-bold text-slate-200">Marker & Zone Legend</p>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rotate-45 rounded-xs bg-red-600 ring-2 ring-red-500/40" />
                High SOS (!)
              </span>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rotate-45 rounded-xs bg-amber-600" />
                Med SOS (M)
              </span>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-sky-700" />
                Team (T · DEMO)
              </span>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-700" />
                Shelter (S · DEMO)
              </span>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-0 w-0 border-r-[6px] border-b-[10px] border-l-[6px] border-r-transparent border-b-amber-600 border-l-transparent" />
                Hazard (H · DEMO)
              </span>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-2.5 w-4 rounded-xs border border-dashed border-red-400 bg-red-600/25" />
                Sim Flood Zone
              </span>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-orange-500/80 ring-2 ring-orange-400/40" />
                Heatmap Cluster (DEMO)
              </span>
            </div>
          </div>
        </Card>
      </div>

      <DispatchModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        incident={selectedItem?.kind === 'incident' ? selectedItem.data : null}
        teams={teams}
        onConfirm={handleConfirmDispatch}
        loading={modalLoading}
        error={modalError}
      />
    </div>
  )
}
