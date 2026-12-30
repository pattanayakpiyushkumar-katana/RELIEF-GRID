import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Bot,
  History,
  Map as MapIcon,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react'
import { DistributionBarChart } from '../components/Charts'
import CommandGate from '../components/CommandGate'
import DispatchModal from '../components/DispatchModal'
import LeafletMap from '../components/LeafletMap'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  PriorityBadge,
  StatusBadge,
  Tabs,
  inputClassDark,
  useToast,
} from '../components/ui'
import {
  DEMO_INITIAL_INVENTORY,
  DEMO_SANDBOX_INCIDENTS,
  DEMO_SANDBOX_TEAMS,
  KOLKATA_CENTER,
} from '../data/demoData'
import {
  fetchAiSituationSummary,
  fetchAllSos,
  fetchNearbyShelters,
  fetchRescueTeams,
  fetchTransparencyHistory,
  getSavedDispatchPin,
  loadStorageJson,
  setSavedDispatchPin,
  STORAGE_KEYS,
  updateSosStatus,
} from '../lib/api'
import {
  formatAge,
  formatCategoryLabel,
  formatCoords,
  formatTimestamp,
  parseJsonSafe,
} from '../lib/utils'

function formatFactValue(val) {
  if (val === true) return 'Yes'
  if (val === false) return 'No'
  return 'Not stated'
}

function getVulnerabilitySummary(factsRaw) {
  const facts = parseJsonSafe(factsRaw, null)
  if (!facts) return ''
  const tags = []
  if (facts.medical_danger === true) tags.push('Medical risk')
  if (facts.trapped === true) tags.push('Trapped')
  if (facts.children_or_elderly === true) tags.push('Child/Elderly')
  if (facts.no_water_or_food === true) tags.push('No food/water')
  if (facts.vulnerability_notes) tags.push(String(facts.vulnerability_notes))
  return tags.join(', ')
}

export default function DashboardPage() {
  const { showToast } = useToast()
  const [pin, setPin] = useState(() => getSavedDispatchPin())
  const [unlocked, setUnlocked] = useState(false)
  const [demoMode, setDemoMode] = useState(() => !getSavedDispatchPin())
  const [authError, setAuthError] = useState('')
  const [loading, setLoading] = useState(false)

  const [incidents, setIncidents] = useState(DEMO_SANDBOX_INCIDENTS)
  const [teams, setTeams] = useState(DEMO_SANDBOX_TEAMS)
  const [shelters, setShelters] = useState([])
  const [shelterError, setShelterError] = useState('')
  const [selectedIncident, setSelectedIncident] = useState(DEMO_SANDBOX_INCIDENTS[0])
  const [summary, setSummary] = useState(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [transparency, setTransparency] = useState(null)
  const [historyTab, setHistoryTab] = useState('incidents')

  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sortBy, setSortBy] = useState('score')

  const [modalOpen, setModalOpen] = useState(false)
  const [modalLoading, setModalLoading] = useState(false)
  const [modalError, setModalError] = useState('')

  const loadLiveOps = useCallback(async (activePin) => {
    setLoading(true)
    setAuthError('')
    try {
      const [sosList, teamList, shelterList, sumData, histData] = await Promise.all([
        fetchAllSos(activePin),
        fetchRescueTeams(activePin),
        fetchNearbyShelters(KOLKATA_CENTER.lat, KOLKATA_CENTER.lng, 5),
        fetchAiSituationSummary(activePin).catch(() => null),
        fetchTransparencyHistory(activePin, 20).catch(() => null),
      ])
      setSavedDispatchPin(activePin)
      setPin(activePin)
      setUnlocked(true)
      setDemoMode(false)
      setIncidents(sosList)
      setTeams(teamList)
      setShelters(shelterList)
      setSummary(sumData)
      setTransparency(histData)
      setShelterError('')
      setSelectedIncident((prev) => sosList.find((item) => item.id === prev?.id) || sosList[0] || null)
      showToast({
        title: 'Live command unlocked',
        description: `Loaded ${sosList.length} live SOS record(s).`,
        tone: 'success',
      })
    } catch (err) {
      setAuthError(err.message || 'Invalid Dispatch PIN')
      setUnlocked(false)
      setSavedDispatchPin('')
      showToast({ title: 'Unlock failed', description: 'Check DISPATCH_PIN in backend/.env.', tone: 'error' })
    } finally {
      setLoading(false)
    }
  }, [])

  async function refreshSummary() {
    if (!unlocked || !pin) return
    setSummaryLoading(true)
    try {
      const sumData = await fetchAiSituationSummary(pin)
      setSummary(sumData)
      showToast({ title: 'Summary refreshed', description: 'Suggestions updated from live DB totals.', tone: 'info' })
    } catch (err) {
      showToast({ title: 'Summary unavailable', description: err.message, tone: 'error' })
    } finally {
      setSummaryLoading(false)
    }
  }

  useEffect(() => {
    fetchNearbyShelters(KOLKATA_CENTER.lat, KOLKATA_CENTER.lng, 5)
      .then((list) => {
        setShelters(list)
        setShelterError('')
      })
      .catch(() => {
        setShelterError('Shelter API offline')
      })
    const saved = getSavedDispatchPin()
    if (saved) loadLiveOps(saved)
  }, [loadLiveOps])

  function handleLock() {
    setSavedDispatchPin('')
    setPin('')
    setUnlocked(false)
    setDemoMode(true)
    setIncidents(DEMO_SANDBOX_INCIDENTS)
    setTeams(DEMO_SANDBOX_TEAMS)
    setSelectedIncident(DEMO_SANDBOX_INCIDENTS[0])
    setSummary(null)
    setTransparency(null)
    showToast({ title: 'Session locked', description: 'Switched back to DEMO sandbox data.', tone: 'info' })
  }

  async function handleConfirmDispatch({ incidentId, status, team_id, approved_by, note }) {
    setModalError('')
    if (demoMode && !unlocked) {
      const updated = incidents.map((item) =>
        item.id === incidentId ? { ...item, status, team_id } : item
      )
      setIncidents(updated)
      setSelectedIncident(updated.find((item) => item.id === incidentId) || null)
      setModalOpen(false)
      showToast({ title: 'DEMO update saved', description: `Status set to ${status}.`, tone: 'info' })
      return
    }

    setModalLoading(true)
    try {
      const updatedRow = await updateSosStatus(
        incidentId,
        { status, team_id, approved_by, note },
        pin
      )
      const freshTeams = await fetchRescueTeams(pin)
      setIncidents((prev) => prev.map((item) => (item.id === incidentId ? updatedRow : item)))
      setTeams(freshTeams)
      setSelectedIncident(updatedRow)
      setModalOpen(false)
      showToast({ title: 'Dispatch approved', description: `Saved "${status}" in database.`, tone: 'success' })
    } catch (err) {
      setModalError(err.message || 'Failed to update status')
    } finally {
      setModalLoading(false)
    }
  }

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = incidents.filter((item) => {
      if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!q) return true
      return (
        String(item.id).toLowerCase().includes(q) ||
        String(item.message).toLowerCase().includes(q) ||
        String(item.translation || '').toLowerCase().includes(q) ||
        String(item.category || '').toLowerCase().includes(q)
      )
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'score') return (b.score || 0) - (a.score || 0)
      if (sortBy === 'people') return (b.people || 0) - (a.people || 0)
      return new Date(b.created_at || 0) - new Date(a.created_at || 0)
    })
  }, [incidents, search, priorityFilter, statusFilter, sortBy])

  const kpis = useMemo(() => {
    const active = incidents.filter(
      (i) => !['completed', 'unable_to_complete', 'resolved', 'rescued', 'cancelled'].includes(i.status)
    ).length
    const high = incidents.filter((i) => i.priority === 'high').length
    const manual = incidents.filter((i) => i.status === 'needs manual review').length
    const availTeams = teams.filter((t) => t.available).length
    const freeBeds = shelters.reduce((sum, s) => sum + Math.max(0, s.capacity - s.occupancy), 0)
    return { active, high, manual, availTeams, freeBeds }
  }, [incidents, teams, shelters])

  const priorityChart = useMemo(() => {
    const counts = { high: 0, medium: 0, low: 0 }
    incidents.forEach((i) => {
      const p = String(i.priority || 'medium').toLowerCase()
      if (counts[p] !== undefined) counts[p] += 1
    })
    return [
      { label: 'High Priority (60+)', value: counts.high, color: '#dc2626' },
      { label: 'Medium Priority (30–59)', value: counts.medium, color: '#d97706' },
      { label: 'Low Priority (<30)', value: counts.low, color: '#059669' },
    ]
  }, [incidents])

  const categoryChart = useMemo(() => {
    const map = {}
    incidents.forEach((i) => {
      const cat = formatCategoryLabel(i.category || 'other')
      map[cat] = (map[cat] || 0) + 1
    })
    return Object.entries(map).map(([label, value]) => ({
      label,
      value,
      color: '#38bdf8',
    }))
  }, [incidents])

  const selectedFacts = parseJsonSafe(selectedIncident?.facts, null)
  const selectedReasons = parseJsonSafe(selectedIncident?.reasons, [])

  const displaySummary = useMemo(() => {
    if (unlocked && summary) return summary
    const activeList = incidents.filter(
      (i) => !['completed', 'unable_to_complete', 'resolved', 'rescued', 'cancelled'].includes(i.status)
    )
    const highCount = activeList.filter((i) => String(i.priority).toLowerCase() === 'high').length
    const catMap = {}
    const areaMap = {}
    activeList.forEach((inc) => {
      const cat = String(inc.category || 'other').toLowerCase()
      catMap[cat] = (catMap[cat] || 0) + 1
      const label =
        inc.lat > 22.56 && inc.lng < 88.31
          ? 'Howrah area'
          : inc.lat < 22.52 && inc.lng < 88.34
            ? 'Behala area'
            : inc.lng > 88.39
              ? 'Salt Lake area'
              : 'Central / Park Circus area'
      areaMap[label] = (areaMap[label] || 0) + 1
    })
    const totalCap = shelters.reduce((sum, s) => sum + (s.capacity || 0), 0)
    const totalOcc = shelters.reduce((sum, s) => sum + (s.occupancy || 0), 0)
    const utilPct = totalCap > 0 ? Math.round((totalOcc / totalCap) * 100) : 0
    const shortages = DEMO_INITIAL_INVENTORY.filter((r) => r.stock < r.minThreshold)
    const topAreas = Object.entries(areaMap)
      .map(([area, count]) => ({ area, count }))
      .sort((a, b) => b.count - a.count)
    return {
      engine: 'demo-sandbox',
      notice: 'DEMO AI suggestions only — NOT verified facts. Unlock with DISPATCH_PIN for live summary.',
      privacy_note: 'Locations grouped into coarse neighborhood zones — exact citizen GPS omitted.',
      headline: `${activeList.length} active DEMO SOS request(s) (${highCount} high priority); shelters at ${utilPct}% utilization and ${shortages.length} DEMO supply line(s) low.`,
      categories: Object.entries(catMap)
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count),
      top_areas: topAreas,
      shelter_pressure: {
        total_capacity: totalCap,
        total_occupancy: totalOcc,
        available_spots: Math.max(0, totalCap - totalOcc),
        utilization_pct: utilPct,
        near_full_count: shelters.filter((s) => s.capacity > 0 && s.occupancy / s.capacity >= 0.8).length,
      },
      shortages,
      recommendations: [
        highCount > 0 ? `Suggestion: Review ${highCount} high-priority DEMO request(s) first.` : 'Suggestion: Monitor incoming queue.',
        topAreas[0] ? `Suggestion: Verify team readiness near ${topAreas[0].area}.` : 'Suggestion: Verify team availability across zones.',
        shortages.length > 0 ? `Suggestion: Check restock levels for ${shortages.slice(0, 3).map((s) => s.item.replace(/^DEMO\s+/i, '')).join(', ')}.` : 'Suggestion: Supply reserves look healthy.',
      ],
    }
  }, [unlocked, summary, incidents, shelters])

  const localDemoFeedback = useMemo(
    () => loadStorageJson(STORAGE_KEYS.DEMO_FEEDBACK, []),
    [historyTab]
  )

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <PageHeader
        dark
        eyebrow="Authority Operations"
        title="Command Centre"
        badges={
          demoMode && !unlocked ? (
            <Badge variant="darkDemo">DEMO SANDBOX</Badge>
          ) : (
            <Badge variant="darkLive">LIVE DATABASE</Badge>
          )
        }
        description="Review incoming SOS requests, inspect AI triage facts, and explicitly approve rescue teams."
        actions={
          <>
            {unlocked && (
              <Button variant="darkSecondary" size="sm" onClick={() => loadLiveOps(pin)} loading={loading}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </Button>
            )}
            <Link to="/map">
              <Button variant="darkSecondary" size="sm">
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Disaster Map
              </Button>
            </Link>
            <Link to="/rescue">
              <Button variant="darkSecondary" size="sm">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Rescue Ops
              </Button>
            </Link>
          </>
        }
      />

        <CommandGate
          unlocked={unlocked}
          demoMode={demoMode}
          onUnlock={loadLiveOps}
          onLock={handleLock}
          onEnableDemo={() => setDemoMode(true)}
          error={authError}
          loading={loading}
        />

        {/* Restrained KPI Strip (tabular numerals, high contrast, minimal color noise) */}
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: 'Active Incidents', value: kpis.active, accent: 'text-white' },
            { label: 'High Priority', value: kpis.high, accent: 'text-red-300' },
            { label: 'Manual Review', value: kpis.manual, accent: 'text-amber-300' },
            { label: 'Teams Available', value: `${kpis.availTeams}/${teams.length}`, accent: 'text-sky-300' },
            { label: 'Open Shelter Beds', value: shelterError ? '—' : kpis.freeBeds, accent: 'text-emerald-300' },
          ].map((kpi) => (
            <Card key={kpi.label} dark className="p-4">
              <dt className="text-xs font-medium text-slate-300">{kpi.label}</dt>
              <dd className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${kpi.accent}`}>
                {kpi.value}
              </dd>
            </Card>
          ))}
        </dl>

        {/* Triage Queue + Human-Readable Incident Inspector */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card dark className="p-4 lg:col-span-2">
            <div className="mb-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white">Incident Triage Queue</h2>
                <span className="text-xs text-slate-300 tabular-nums">
                  Showing {filteredIncidents.length} of {incidents.length}
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="cmd-search" className="sr-only">
                    Search incidents
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <input
                      id="cmd-search"
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search message or ID"
                      className={`${inputClassDark} pl-8 text-xs`}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cmd-priority" className="sr-only">
                    Filter by priority
                  </label>
                  <select
                    id="cmd-priority"
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className={`${inputClassDark} text-xs`}
                  >
                    <option value="all">All priorities</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="cmd-status" className="sr-only">
                    Filter by status
                  </label>
                  <select
                    id="cmd-status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={`${inputClassDark} text-xs`}
                  >
                    <option value="all">All statuses</option>
                    <option value="received">Received</option>
                    <option value="pending">Pending</option>
                    <option value="under_review">Under review</option>
                    <option value="needs manual review">Needs manual review</option>
                    <option value="approved">Approved</option>
                    <option value="team_assigned">Team assigned</option>
                    <option value="en_route">En route</option>
                    <option value="arrived">Arrived</option>
                    <option value="completed">Completed</option>
                    <option value="unable_to_complete">Unable to complete</option>
                    <option value="dispatched">Dispatched (legacy)</option>
                    <option value="rescued">Rescued (legacy)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="cmd-sort" className="sr-only">
                    Sort incidents
                  </label>
                  <select
                    id="cmd-sort"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className={`${inputClassDark} text-xs`}
                  >
                    <option value="score">Sort: Highest score</option>
                    <option value="newest">Sort: Newest first</option>
                    <option value="people">Sort: Most people</option>
                  </select>
                </div>
              </div>
            </div>

            {filteredIncidents.length === 0 ? (
              <EmptyState
                dark
                title="No SOS incidents match"
                description={
                  incidents.length > 0
                    ? 'Try clearing your search or status/priority filters.'
                    : 'No live SOS requests have been submitted yet.'
                }
                actionLabel={incidents.length > 0 ? 'Reset filters' : undefined}
                onAction={
                  incidents.length > 0
                    ? () => {
                        setSearch('')
                        setPriorityFilter('all')
                        setStatusFilter('all')
                      }
                    : undefined
                }
                actionSlot={
                  incidents.length === 0 ? (
                    <Link to="/sos" className="text-xs font-semibold text-sky-300 underline underline-offset-2">
                      Open SOS intake form
                    </Link>
                  ) : null
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[660px] text-left text-xs">
                  <thead className="border-b border-[#24324a] text-slate-300">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-semibold">Priority</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Request &amp; Location</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">People</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Age</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Status</th>
                      <th scope="col" className="py-2 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1b273b]">
                    {filteredIncidents.map((inc) => {
                      const isSelected = selectedIncident?.id === inc.id
                      const vulnSummary = getVulnerabilitySummary(inc.facts)
                      return (
                        <tr
                          key={inc.id}
                          className={isSelected ? 'bg-[#16243d]' : 'hover:bg-[#111d33]'}
                        >
                          <td className="py-3 pr-3 whitespace-nowrap">
                            <PriorityBadge priority={inc.priority} score={inc.score} dark />
                          </td>
                          <td className="max-w-xs py-3 pr-3">
                            <button
                              type="button"
                              onClick={() => setSelectedIncident(inc)}
                              className="w-full cursor-pointer text-left hover:underline"
                            >
                              <p className="truncate font-semibold text-white">
                                {inc.translation || inc.message}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-300">
                                {formatCategoryLabel(inc.category)} ·{' '}
                                <span className="font-mono">{formatCoords(inc.lat, inc.lng)}</span>
                              </p>
                              {vulnSummary && (
                                <p className="mt-0.5 truncate text-[11px] text-amber-200">
                                  Voluntarily shared: {vulnSummary}
                                </p>
                              )}
                            </button>
                          </td>
                          <td className="py-3 pr-3 font-mono font-semibold tabular-nums text-slate-100">
                            {inc.people}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap font-mono text-[11px] text-slate-300">
                            {formatAge(inc.created_at)}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap">
                            <StatusBadge status={inc.status} dark />
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <Button
                              type="button"
                              size="sm"
                              variant={isSelected ? 'emerald' : 'darkSecondary'}
                              onClick={() => {
                                setSelectedIncident(inc)
                                setModalError('')
                                setModalOpen(true)
                              }}
                            >
                              Review
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Inspector (human-readable facts grid instead of raw JSON) */}
          <Card dark className="flex flex-col justify-between p-4">
            {selectedIncident ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-white">Incident Inspector</h2>
                  {selectedIncident.isDemo && <Badge variant="darkDemo">DEMO</Badge>}
                </div>

                <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-3 text-xs">
                  <p className="font-mono text-[11px] text-slate-300">ID: {selectedIncident.id}</p>
                  <p className="mt-1.5 text-sm font-medium text-white">{selectedIncident.message}</p>
                  {selectedIncident.translation && (
                    <p className="mt-2 border-t border-[#24324a] pt-2 text-sky-200">
                      <strong>Translation:</strong> {selectedIncident.translation}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-200">Scoring reasons</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.isArray(selectedReasons) && selectedReasons.length > 0 ? (
                      selectedReasons.map((r) => (
                        <Badge key={r} variant="darkNeutral">
                          {r}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-slate-400">No risk flags recorded</span>
                    )}
                  </div>
                </div>

                {selectedFacts && (
                  <div className="space-y-2 rounded-lg border border-[#24324a] bg-[#070d18] p-3 text-xs">
                    <p className="font-semibold text-slate-200">Extracted facts</p>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                      <div>
                        <dt className="text-slate-400">Medical danger</dt>
                        <dd className="font-semibold text-slate-100">{formatFactValue(selectedFacts.medical_danger)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Trapped</dt>
                        <dd className="font-semibold text-slate-100">{formatFactValue(selectedFacts.trapped)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Children / elderly</dt>
                        <dd className="font-semibold text-slate-100">{formatFactValue(selectedFacts.children_or_elderly)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">No water / food</dt>
                        <dd className="font-semibold text-slate-100">{formatFactValue(selectedFacts.no_water_or_food)}</dd>
                      </div>
                    </dl>
                    {selectedFacts.missing_information?.length > 0 && (
                      <p className="border-t border-[#24324a] pt-2 text-amber-200">
                        <strong>Missing info:</strong> {selectedFacts.missing_information.join(', ')}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="emerald"
                    className="w-full"
                    onClick={() => {
                      setModalError('')
                      setModalOpen(true)
                    }}
                  >
                    Approve & Assign Team
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/track/${encodeURIComponent(selectedIncident.id)}`}
                      className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-500 bg-slate-800 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                    >
                      Tracking Page
                    </Link>
                    <Link
                      to={`/rescue?sos=${encodeURIComponent(selectedIncident.id)}`}
                      className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-500 bg-slate-800 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                    >
                      Open in Rescue
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <p className="py-10 text-center text-xs text-slate-300">
                Select an incident from the queue to inspect triage details.
              </p>
            )}
          </Card>
        </div>

        {/* Analytics Charts + Map Preview */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card dark className="p-4">
            <h2 className="mb-3 text-sm font-bold text-white">Incidents by priority</h2>
            <DistributionBarChart items={priorityChart} dark />
            <h2 className="mt-6 mb-3 text-sm font-bold text-white">Incidents by category</h2>
            <DistributionBarChart items={categoryChart} dark />
          </Card>

          <Card dark className="p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Kolkata Operations Map Preview</h2>
              <Link to="/map" className="text-xs font-semibold text-sky-300 underline underline-offset-2 hover:text-white">
                Open full interactive map
              </Link>
            </div>
            <LeafletMap
              center={[KOLKATA_CENTER.lat, KOLKATA_CENTER.lng]}
              zoom={11}
              heightClass="h-64"
              ariaLabel="Command centre map preview of incidents, shelters, and teams"
              incidents={incidents}
              shelters={shelters}
              teams={teams}
              darkTiles
              onSelectItem={(item) => {
                if (item.kind === 'incident') setSelectedIncident(item.data)
              }}
            />
          </Card>
        </div>

        {/* Teams + Shelters + Recent Activity */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card dark className="p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Rescue Teams</h2>
              <Badge variant="darkDemo">DEMO Seeded</Badge>
            </div>
            <ul className="space-y-2">
              {teams.map((team) => (
                <li
                  key={team.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-[#24324a] bg-[#070d18] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">{team.name}</p>
                    <p className="truncate text-[11px] text-slate-300">
                      {team.skills} · Cap {team.capacity}
                    </p>
                  </div>
                  <Badge variant={team.available ? 'darkLive' : 'darkNeutral'}>
                    {team.available ? 'Available' : 'Busy'}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>

          <Card dark className="p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Shelter Capacity</h2>
              <Badge variant="darkDemo">DEMO Seeded</Badge>
            </div>
            {shelterError ? (
              <ErrorState dark title="Shelters unavailable" message={`${shelterError}. Start the backend server on port 8000.`} />
            ) : (
              <ul className="space-y-3">
                {shelters.map((s) => {
                  const pct = Math.min(100, Math.round((s.occupancy / s.capacity) * 100))
                  return (
                    <li key={s.id} className="space-y-1 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium text-slate-100">{s.name}</span>
                        <span className="shrink-0 font-mono tabular-nums text-slate-300">
                          {s.occupancy}/{s.capacity}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-800" role="presentation">
                        <div className="h-full rounded-sm bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card dark className="p-4">
            <div className="mb-3 flex items-center gap-2">
              <Activity className="h-4 w-4 text-red-300" aria-hidden="true" />
              <h2 className="text-sm font-bold text-white">Recent Activity</h2>
            </div>
            <ul className="space-y-2.5">
              {incidents.slice(0, 5).map((inc) => (
                <li key={inc.id} className="rounded-md border border-[#24324a] bg-[#070d18] p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span className="font-mono">{inc.id.slice(0, 10)}</span>
                    <span>{formatTimestamp(inc.created_at)}</span>
                  </div>
                  <p className="mt-1 truncate font-medium text-slate-100">
                    {inc.translation || inc.message}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        {/* AI Situation Summary (Privacy-safe aggregate advisory) */}
        <Card dark className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Bot className="h-5 w-5 text-sky-300" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">AI Situation Summary</h2>
              <Badge variant="darkDemo">Suggestions Only — Not Verified Facts</Badge>
              <Badge variant={displaySummary.engine === 'gemini' ? 'darkLive' : 'darkNeutral'}>
                {displaySummary.engine === 'gemini'
                  ? 'Gemini Advisory'
                  : displaySummary.engine === 'demo-sandbox'
                    ? 'DEMO Sandbox'
                    : 'Rule-Based Advisory'}
              </Badge>
            </div>
            {unlocked && (
              <Button type="button" size="sm" variant="darkSecondary" loading={summaryLoading} onClick={refreshSummary}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh Summary
              </Button>
            )}
          </div>

          <p className="rounded-md border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-xs text-amber-100">
            <strong>Notice:</strong> {displaySummary.notice} · {displaySummary.privacy_note}
          </p>

          <p className="text-sm font-medium text-white">{displaySummary.headline}</p>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-3 text-xs">
              <p className="mb-2 font-bold text-slate-200">Main Categories</p>
              {displaySummary.categories?.length ? (
                <ul className="space-y-1">
                  {displaySummary.categories.map((c) => (
                    <li key={c.category} className="flex justify-between">
                      <span className="text-slate-300">{formatCategoryLabel(c.category)}</span>
                      <span className="font-mono font-bold text-white">{c.count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-400">No active incidents</p>
              )}
            </div>

            <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-3 text-xs">
              <p className="mb-2 font-bold text-slate-200">Most Affected Areas (Coarse)</p>
              {displaySummary.top_areas?.length ? (
                <ul className="space-y-1">
                  {displaySummary.top_areas.map((a) => (
                    <li key={a.area} className="flex justify-between">
                      <span className="text-slate-300">{a.area}</span>
                      <span className="font-mono font-bold text-amber-300">{a.count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-400">No hotspots yet</p>
              )}
            </div>

            <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-3 text-xs">
              <p className="mb-2 font-bold text-slate-200">Shelter Pressure (DEMO)</p>
              <p className="font-mono text-2xl font-bold text-emerald-300">
                {displaySummary.shelter_pressure?.utilization_pct ?? 0}%
              </p>
              <p className="mt-1 text-slate-300">
                {displaySummary.shelter_pressure?.available_spots ?? 0} free spots ·{' '}
                {displaySummary.shelter_pressure?.near_full_count ?? 0} near full
              </p>
            </div>

            <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-3 text-xs">
              <p className="mb-2 font-bold text-slate-200">Resource Shortages (DEMO)</p>
              {displaySummary.shortages?.length ? (
                <ul className="space-y-1 text-red-200">
                  {displaySummary.shortages.slice(0, 4).map((s) => (
                    <li key={s.item} className="truncate">
                      • {s.item.replace(/^DEMO\s+/i, '')} ({s.stock}/{s.min_threshold})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-emerald-300">No shortages detected</p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-sky-500/40 bg-sky-950/25 p-3.5 text-xs">
            <p className="mb-2 flex items-center gap-1.5 font-bold text-sky-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI Recommendations (Suggestions — verify before acting)
            </p>
            <ul className="space-y-1 text-slate-100">
              {(displaySummary.recommendations || []).map((rec) => (
                <li key={rec}>• {rec}</li>
              ))}
            </ul>
          </div>
        </Card>

        {/* Transparency & History Panel */}
        <Card dark className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">Transparency &amp; Audit History</h2>
            </div>
            <Badge variant={unlocked ? 'darkLive' : 'darkDemo'}>
              {unlocked ? 'SQLite Masked Records' : 'DEMO Preview'}
            </Badge>
          </div>
          <p className="text-xs text-slate-300">
            Exact citizen GPS coordinates are excluded. SOS IDs are masked in shared history views to protect privacy.
          </p>

          <Tabs
            dark
            ariaLabel="Transparency history tabs"
            active={historyTab}
            onChange={setHistoryTab}
            tabs={[
              { id: 'incidents', label: 'Incident History' },
              { id: 'dispatchers', label: 'Dispatcher Actions' },
              { id: 'allocations', label: 'Allocation History' },
              { id: 'feedback', label: 'Citizen Feedback' },
            ]}
          />

          {historyTab === 'incidents' && (
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
              {(transparency?.incident_history || []).length === 0 ? (
                <li className="rounded-md border border-dashed border-slate-600 p-4 text-center text-slate-400">
                  {unlocked ? 'No incident updates recorded yet.' : 'Unlock with DISPATCH_PIN to inspect database incident history.'}
                </li>
              ) : (
                transparency.incident_history.map((u) => (
                  <li key={u.id} className="rounded-md border border-[#24324a] bg-[#070d18] p-2.5">
                    <div className="flex justify-between gap-2 text-[11px] text-slate-300">
                      <span className="font-mono">{u.sos_id_masked} · {u.status}</span>
                      <span>{formatTimestamp(u.created_at)}</span>
                    </div>
                    <p className="mt-1 text-slate-100">{u.message}</p>
                  </li>
                ))
              )}
            </ul>
          )}

          {historyTab === 'dispatchers' && (
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
              {(transparency?.dispatcher_history || []).length === 0 ? (
                <li className="rounded-md border border-dashed border-slate-600 p-4 text-center text-slate-400">
                  {unlocked ? 'No dispatcher actions recorded yet.' : 'Unlock with DISPATCH_PIN to inspect dispatcher audit logs.'}
                </li>
              ) : (
                transparency.dispatcher_history.map((l) => (
                  <li key={l.id} className="rounded-md border border-[#24324a] bg-[#070d18] p-2.5">
                    <div className="flex justify-between gap-2 text-[11px] text-slate-300">
                      <span><strong>{l.actor}</strong> · {l.action} ({l.entity_id_masked})</span>
                      <span>{formatTimestamp(l.created_at)}</span>
                    </div>
                    <p className="mt-1 text-slate-100">{l.details || l.new_value}</p>
                  </li>
                ))
              )}
            </ul>
          )}

          {historyTab === 'allocations' && (
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
              {(transparency?.allocation_history || []).length === 0 ? (
                <li className="rounded-md border border-dashed border-slate-600 p-4 text-center text-slate-400">
                  {unlocked ? 'No supply allocations recorded yet.' : 'Unlock with DISPATCH_PIN to inspect allocation history.'}
                </li>
              ) : (
                transparency.allocation_history.map((l) => (
                  <li key={l.id} className="rounded-md border border-[#24324a] bg-[#070d18] p-2.5">
                    <div className="flex justify-between gap-2 text-[11px] text-slate-300">
                      <span><strong>{l.actor}</strong> · Item #{l.entity_id}</span>
                      <span>{formatTimestamp(l.created_at)}</span>
                    </div>
                    <p className="mt-1 text-slate-100">{l.details || l.new_value}</p>
                  </li>
                ))
              )}
            </ul>
          )}

          {historyTab === 'feedback' && (
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
              {((unlocked ? transparency?.citizen_feedback : localDemoFeedback) || []).length === 0 ? (
                <li className="rounded-md border border-dashed border-slate-600 p-4 text-center text-slate-400">
                  No citizen feedback submitted yet. Citizens can submit feedback from any /track/:id page.
                </li>
              ) : (
                (unlocked ? transparency.citizen_feedback : localDemoFeedback).map((f) => (
                  <li key={f.id} className="rounded-md border border-[#24324a] bg-[#070d18] p-2.5">
                    <div className="flex justify-between gap-2 text-[11px] text-slate-300">
                      <span className="font-mono">{f.sos_id_masked || 'DEMO'} · Rating {f.rating}/5</span>
                      <span>{formatTimestamp(f.created_at)}</span>
                    </div>
                    {f.comment && <p className="mt-1 text-slate-100">{f.comment}</p>}
                  </li>
                ))
              )}
            </ul>
          )}
        </Card>
      <DispatchModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        incident={selectedIncident}
        teams={teams}
        onConfirm={handleConfirmDispatch}
        loading={modalLoading}
        error={modalError}
      />
    </div>
  )
}
