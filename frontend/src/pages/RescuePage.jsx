import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, Compass, MapPin, ShieldCheck, Truck, Wrench } from 'lucide-react'
import CommandGate from '../components/CommandGate'
import DispatchModal from '../components/DispatchModal'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  PageHeader,
  PriorityBadge,
  StatusBadge,
  inputClassDark,
  useToast,
} from '../components/ui'
import { DEMO_SANDBOX_INCIDENTS, DEMO_SANDBOX_TEAMS } from '../data/demoData'
import {
  fetchAllSos,
  fetchAuditLogs,
  fetchMissions,
  fetchRescueTeams,
  fetchTeamRecommendations,
  getSavedDispatchPin,
  loadStorageJson,
  saveStorageJson,
  setSavedDispatchPin,
  STORAGE_KEYS,
  updateSosStatus,
} from '../lib/api'
import { formatAge, formatCoords, haversineKm, parseJsonSafe } from '../lib/utils'

const CLOSED_STATUSES = new Set([
  'completed',
  'unable_to_complete',
  'rescued',
  'resolved',
  'cancelled',
])

const CATEGORY_SKILL_MAP = {
  rescue: ['boat', 'water-rescue', 'rope-rescue', 'diving'],
  medical: ['medical', 'first-aid'],
  food_water: ['food-water', 'evacuation'],
  shelter: ['evacuation', 'food-water'],
  other: ['evacuation', 'boat'],
  general: ['evacuation', 'boat'],
}

const INITIAL_LOGS = [
  { id: 'LOG-1', text: 'DEMO: Team Bravo assigned to Park Circus transfer request.', time: '18 mins ago' },
  { id: 'LOG-2', text: 'DEMO: Team Alpha completed boat readiness inspection at Howrah.', time: '45 mins ago' },
]

const MISSION_TIMELINE = [
  { key: 'received', label: 'Received' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'team_assigned', label: 'Team Assigned' },
  { key: 'en_route', label: 'En Route' },
  { key: 'arrived', label: 'Arrived' },
  { key: 'completed', label: 'Completed' },
]

function missionStepIndex(status) {
  const s = String(status || '').toLowerCase()
  if (s === 'completed' || s === 'rescued' || s === 'resolved') return 6
  if (s === 'arrived') return 5
  if (s === 'en_route' || s === 'dispatched') return 4
  if (s === 'team_assigned') return 3
  if (s === 'approved') return 2
  if (s === 'under_review' || s === 'needs manual review') return 1
  return 0
}

function formatAuditValue(raw) {
  const parsed = parseJsonSafe(raw, null)
  if (!parsed || typeof parsed !== 'object') return raw || ''
  const parts = []
  if (parsed.status) parts.push(parsed.status)
  if (parsed.team_id !== undefined && parsed.team_id !== null) parts.push(`Team #${parsed.team_id}`)
  if (parsed.available !== undefined) parts.push(parsed.available ? 'available' : 'busy')
  if (parsed.stock !== undefined) parts.push(`stock=${parsed.stock}`)
  return parts.join(' · ') || String(raw)
}

function formatAuditEntry(entry) {
  const prev = formatAuditValue(entry.previous_value)
  const next = formatAuditValue(entry.new_value)
  const change = prev ? `${prev} → ${next}` : next
  const noteText = entry.details ? ` — "${entry.details}"` : ''
  return {
    id: entry.id,
    text: `${entry.actor || 'dispatcher'}: ${entry.entity_type} ${entry.entity_id} (${change})${noteText}`,
    time: new Date(entry.created_at).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  }
}

function computeDemoRecommendations(incident, teams) {
  if (!incident) return []
  const preferred = CATEGORY_SKILL_MAP[String(incident.category || 'general').toLowerCase()] || []
  return teams
    .map((team) => {
      let score = 0
      const reasons = []
      if (team.available) {
        score += 40
        reasons.push('Available now (+40)')
      } else {
        reasons.push('Currently busy (+0)')
      }
      const skills = String(team.skills || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
      const matched = skills.filter((s) => preferred.includes(s))
      if (matched.length > 0) {
        score += 35
        reasons.push(`Matching skills: ${matched.join(', ')} (+35)`)
      }
      if (team.capacity >= (incident.people || 1)) {
        score += 15
        reasons.push(`Capacity covers ${incident.people || 1} people (+15)`)
      } else {
        score += 5
        reasons.push(`Partial capacity ${team.capacity}/${incident.people || 1} (+5)`)
      }
      const dist = haversineKm(incident.lat, incident.lng, team.lat, team.lng)
      const distBonus = Math.max(0, Math.round(15 - dist))
      score += distBonus
      reasons.push(`DEMO base ${dist} km away (+${distBonus})`)
      return {
        team_id: team.id,
        name: team.name,
        skills: team.skills,
        equipment: team.equipment,
        capacity: team.capacity,
        available: team.available,
        distance_km: dist,
        demo_location: true,
        recommendation_score: score,
        reasons,
      }
    })
    .sort((a, b) => b.recommendation_score - a.recommendation_score || a.distance_km - b.distance_km)
}

export default function RescuePage() {
  const { showToast } = useToast()
  const [searchParams] = useSearchParams()
  const requestedSosId = searchParams.get('sos') || ''
  const [pin, setPin] = useState(() => getSavedDispatchPin())
  const [unlocked, setUnlocked] = useState(false)
  const [demoMode, setDemoMode] = useState(() => !getSavedDispatchPin())
  const [authError, setAuthError] = useState('')
  const [loading, setLoading] = useState(false)

  const [incidents, setIncidents] = useState(DEMO_SANDBOX_INCIDENTS)
  const [teams, setTeams] = useState(DEMO_SANDBOX_TEAMS)
  const [missions, setMissions] = useState([])
  const [logs, setLogs] = useState(() => loadStorageJson(STORAGE_KEYS.MISSION_LOGS, INITIAL_LOGS))
  const [recommendations, setRecommendations] = useState([])
  const [recNotice, setRecNotice] = useState('')
  const [recLoading, setRecLoading] = useState(false)

  const [selectedTeamId, setSelectedTeamId] = useState('')
  const [selectedIncidentId, setSelectedIncidentId] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [modalStatus, setModalStatus] = useState('approved')
  const [modalLoading, setModalLoading] = useState(false)
  const [modalError, setModalError] = useState('')
  const [confirmClearLogs, setConfirmClearLogs] = useState(false)

  const loadLive = useCallback(
    async (activePin) => {
      setLoading(true)
      setAuthError('')
      try {
        const [sosList, teamList, missionList, auditList] = await Promise.all([
          fetchAllSos(activePin),
          fetchRescueTeams(activePin),
          fetchMissions(activePin),
          fetchAuditLogs(activePin, 25),
        ])
        setSavedDispatchPin(activePin)
        setPin(activePin)
        setUnlocked(true)
        setDemoMode(false)
        setIncidents(sosList)
        setTeams(teamList)
        setMissions(Array.isArray(missionList) ? missionList : [])
        if (Array.isArray(auditList)) {
          setLogs(auditList.map(formatAuditEntry))
        }
        setSelectedIncidentId(
          requestedSosId && sosList.some((i) => i.id === requestedSosId)
            ? requestedSosId
            : sosList[0]?.id || ''
        )
        setSelectedTeamId(teamList[0] ? String(teamList[0].id) : '')
      } catch (err) {
        setAuthError(err.message || 'Invalid Dispatch PIN')
        setUnlocked(false)
        setSavedDispatchPin('')
      } finally {
        setLoading(false)
      }
    },
    [requestedSosId]
  )

  useEffect(() => {
    const saved = getSavedDispatchPin()
    if (saved) {
      loadLive(saved)
    } else {
      setSelectedIncidentId(
        requestedSosId && DEMO_SANDBOX_INCIDENTS.some((i) => i.id === requestedSosId)
          ? requestedSosId
          : DEMO_SANDBOX_INCIDENTS[0].id
      )
      setSelectedTeamId(String(DEMO_SANDBOX_TEAMS[0].id))
    }
  }, [loadLive, requestedSosId])

  const activeIncident = useMemo(
    () => incidents.find((i) => i.id === selectedIncidentId) || incidents[0] || null,
    [incidents, selectedIncidentId]
  )

  useEffect(() => {
    let cancelled = false
    if (!activeIncident) {
      setRecommendations([])
      setRecNotice('')
      return
    }
    if (!unlocked || demoMode) {
      setRecommendations(computeDemoRecommendations(activeIncident, teams))
      setRecNotice('DEMO recommendation only — a human dispatcher must select and explicitly approve any assignment.')
      return
    }

    setRecLoading(true)
    fetchTeamRecommendations(activeIncident.id, pin)
      .then((res) => {
        if (cancelled) return
        setRecommendations(Array.isArray(res?.recommendations) ? res.recommendations : [])
        setRecNotice(
          res?.notice ||
            'Recommendation only — a human dispatcher must select and explicitly approve any assignment.'
        )
      })
      .catch(() => {
        if (!cancelled) {
          setRecommendations([])
          setRecNotice('Could not load team recommendations.')
        }
      })
      .finally(() => {
        if (!cancelled) setRecLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [activeIncident, unlocked, demoMode, pin, teams])

  function addLog(message) {
    const next = [{ id: `LOG-${Date.now()}`, text: message, time: 'Just now' }, ...logs].slice(0, 12)
    setLogs(next)
    saveStorageJson(STORAGE_KEYS.MISSION_LOGS, next)
  }

  async function handleConfirmMission({ incidentId, status, team_id, approved_by, note }) {
    setModalError('')
    const teamName = teams.find((t) => t.id === team_id)?.name || 'Unassigned'

    if (demoMode && !unlocked) {
      setIncidents((prev) =>
        prev.map((item) => (item.id === incidentId ? { ...item, status, team_id } : item))
      )
      addLog(
        `DEMO (${approved_by}): Incident ${incidentId} → "${status}" (${teamName})${note ? ` — "${note}"` : ''}.`
      )
      setModalOpen(false)
      showToast({ title: 'DEMO mission updated', description: `${teamName} → ${status}.`, tone: 'info' })
      return
    }

    setModalLoading(true)
    try {
      const updated = await updateSosStatus(
        incidentId,
        { status, team_id, approved_by, note },
        pin
      )
      setIncidents((prev) => prev.map((item) => (item.id === incidentId ? updated : item)))
      const [freshSos, freshTeams, freshMissions, freshLogs] = await Promise.all([
        fetchAllSos(pin),
        fetchRescueTeams(pin),
        fetchMissions(pin),
        fetchAuditLogs(pin, 25),
      ])
      setIncidents(freshSos)
      setTeams(freshTeams)
      setMissions(Array.isArray(freshMissions) ? freshMissions : [])
      if (Array.isArray(freshLogs)) {
        setLogs(freshLogs.map(formatAuditEntry))
      }
      setModalOpen(false)
      showToast({ title: 'Approval saved', description: `${teamName} → ${status}.`, tone: 'success' })
    } catch (err) {
      setModalError(err.message || 'Could not save mission update')
    } finally {
      setModalLoading(false)
    }
  }

  const isFailedOrCancelled =
    activeIncident &&
    ['unable_to_complete', 'cancelled'].includes(String(activeIncident.status || '').toLowerCase())

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <PageHeader
        dark
        eyebrow="Field Operations"
        title="Rescue Coordination"
        description="Review DEMO team capabilities, compare recommendations, and explicitly approve every assignment and status change."
        actions={<Badge variant="darkDemo">Teams: DEMO Seeded</Badge>}
      />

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
          setMissions([])
          setLogs(loadStorageJson(STORAGE_KEYS.MISSION_LOGS, INITIAL_LOGS))
        }}
        onEnableDemo={() => setDemoMode(true)}
        error={authError}
        loading={loading}
      />

      {/* Team Management Grid */}
      <section aria-labelledby="team-grid-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="team-grid-heading" className="text-base font-bold text-white">
            DEMO Rescue Teams
          </h2>
          <span className="text-xs text-slate-300">
            Coordinates shown are DEMO staging locations — not live GPS.
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => {
            const activeMissions = missions.filter(
              (m) => m.team_id === team.id && !CLOSED_STATUSES.has(String(m.status).toLowerCase())
            )
            const currentSos =
              incidents.find(
                (inc) => inc.team_id === team.id && !CLOSED_STATUSES.has(String(inc.status).toLowerCase())
              ) ||
              (activeMissions[0]
                ? incidents.find((inc) => inc.id === activeMissions[0].sos_id)
                : null)

            return (
              <Card key={team.id} dark className="flex flex-col justify-between p-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] text-slate-400">Team ID #{team.id}</p>
                      <h3 className="text-sm font-bold text-white">{team.name}</h3>
                    </div>
                    <Badge variant={team.available ? 'darkLive' : 'darkNeutral'}>
                      {team.available ? 'Available' : 'Busy'}
                    </Badge>
                  </div>

                  <p className="text-xs text-slate-300 tabular-nums">
                    Capacity: <strong className="text-white">{team.capacity} people</strong>
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {String(team.skills)
                      .split(',')
                      .map((skill) => (
                        <Badge key={skill} variant="darkInfo">
                          {skill.trim()}
                        </Badge>
                      ))}
                  </div>

                  <div className="space-y-1.5 rounded-md border border-[#24324a] bg-[#070d18] p-2.5 text-[11px]">
                    <p className="flex items-start gap-1.5 text-slate-200">
                      <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                      <span>
                        <strong className="text-slate-100">Equipment:</strong>{' '}
                        {team.equipment || 'DEMO standard rescue kit'}
                      </span>
                    </p>
                    <p className="flex items-start gap-1.5 text-slate-300">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                      <span>
                        <strong className="text-slate-200">DEMO location:</strong>{' '}
                        <span className="font-mono">{formatCoords(team.lat, team.lng)}</span>
                      </span>
                    </p>
                    <p className="text-slate-200">
                      <strong className="text-slate-100">Current mission:</strong>{' '}
                      {currentSos ? (
                        <span className="font-mono text-sky-200">
                          {currentSos.id.slice(0, 12)} ({currentSos.status})
                        </span>
                      ) : (
                        <span className="text-slate-400">Standby (no active mission)</span>
                      )}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="darkSecondary"
                  className="mt-4 w-full"
                  disabled={!activeIncident}
                  onClick={() => {
                    setSelectedTeamId(String(team.id))
                    setModalStatus('team_assigned')
                    setModalError('')
                    setModalOpen(true)
                  }}
                >
                  <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  Assign to Selected SOS
                </Button>
              </Card>
            )
          })}
        </div>
      </section>

      {/* Recommended DEMO Teams Panel */}
      {activeIncident && (
        <Card dark className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">
                Recommended DEMO Teams for Selected SOS
              </h2>
            </div>
            <Badge variant="darkDemo">Never Auto-Assigns</Badge>
          </div>
          <p className="text-xs text-amber-200">{recNotice}</p>

          {recLoading ? (
            <p className="text-xs text-slate-300">Ranking DEMO teams...</p>
          ) : recommendations.length === 0 ? (
            <p className="text-xs text-slate-400">No recommendations available.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {recommendations.slice(0, 3).map((rec, idx) => {
                const isSelected = String(rec.team_id) === String(selectedTeamId)
                return (
                  <div
                    key={rec.team_id}
                    className={`flex flex-col justify-between rounded-lg border p-3 text-xs ${
                      isSelected
                        ? 'border-sky-400 bg-[#12223b]'
                        : 'border-[#24324a] bg-[#070d18]'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-sky-300">
                          Rank #{idx + 1} · Score {rec.recommendation_score}
                        </span>
                        <Badge variant={rec.available ? 'darkLive' : 'darkNeutral'}>
                          {rec.available ? 'Available' : 'Busy'}
                        </Badge>
                      </div>
                      <p className="font-bold text-white">{rec.name}</p>
                      <p className="text-[11px] text-slate-300">
                        DEMO base distance: <span className="font-mono">{rec.distance_km} km</span>
                      </p>
                      <ul className="space-y-0.5 text-[11px] text-slate-300">
                        {rec.reasons.map((reason) => (
                          <li key={reason}>• {reason}</li>
                        ))}
                      </ul>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? 'emerald' : 'darkSecondary'}
                      className="mt-3 w-full"
                      onClick={() => {
                        setSelectedTeamId(String(rec.team_id))
                        showToast({
                          title: 'Team selected for review',
                          description: `Review details and explicitly approve ${rec.name}.`,
                          tone: 'info',
                        })
                      }}
                    >
                      {isSelected ? 'Selected — Review Below' : 'Select Team'}
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      )}

      {/* Assignment Workflow + Audit Trail */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card dark className="space-y-4 p-5 lg:col-span-2">
          <h2 className="text-base font-bold text-white">Mission Assignment &amp; Status Controls</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="rescue-incident" label="SOS incident" dark>
              <select
                id="rescue-incident"
                value={selectedIncidentId}
                onChange={(e) => setSelectedIncidentId(e.target.value)}
                className={`${inputClassDark} text-xs`}
              >
                {incidents.length === 0 ? (
                  <option value="">No SOS incidents available</option>
                ) : (
                  incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      [{String(inc.priority).toUpperCase()} {inc.score}] {inc.translation || inc.message}
                    </option>
                  ))
                )}
              </select>
            </Field>

            <Field id="rescue-team" label="Rescue team (DEMO)" dark>
              <select
                id="rescue-team"
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className={`${inputClassDark} text-xs`}
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.id} {t.name} ({t.available ? 'Available' : 'Busy'})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {activeIncident ? (
            <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PriorityBadge priority={activeIncident.priority} score={activeIncident.score} dark />
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-300">
                    {formatAge(activeIncident.created_at)}
                  </span>
                  <StatusBadge status={activeIncident.status} dark />
                </div>
              </div>
              <p className="mt-2.5 text-sm font-medium text-white">
                {activeIncident.translation || activeIncident.message}
              </p>

              {isFailedOrCancelled && (
                <div
                  role="alert"
                  className="mt-3 flex items-center gap-2 rounded-md border border-red-500/50 bg-red-950/60 px-3 py-2 text-xs text-red-100"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Current status: <strong>{activeIncident.status.replaceAll('_', ' ')}</strong>. Update only after explicit dispatcher review.
                  </span>
                </div>
              )}

              {/* Stage 7 Mission Status Timeline */}
              <ol
                className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
                aria-label="Mission status timeline"
              >
                {MISSION_TIMELINE.map((stage, idx) => {
                  const reached =
                    !isFailedOrCancelled && idx <= missionStepIndex(activeIncident.status)
                  return (
                    <li
                      key={stage.key}
                      className={`rounded-md border px-2 py-2 text-[11px] font-semibold ${
                        reached
                          ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-100'
                          : 'border-[#24324a] bg-[#0c1526] text-slate-400'
                      }`}
                    >
                      <span className="block font-mono text-[10px] opacity-80">0{idx + 1}</span>
                      <span>{stage.label}</span>
                    </li>
                  )
                })}
              </ol>

              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  { status: 'under_review', label: 'Under Review', variant: 'darkSecondary' },
                  { status: 'approved', label: 'Approve SOS', variant: 'emerald' },
                  { status: 'team_assigned', label: 'Assign Team', variant: 'emerald' },
                  { status: 'en_route', label: 'En Route', variant: 'darkSecondary' },
                  { status: 'arrived', label: 'Arrived', variant: 'darkSecondary' },
                  { status: 'completed', label: 'Completed', variant: 'darkSecondary' },
                  { status: 'unable_to_complete', label: 'Unable to Complete', variant: 'primary' },
                ].map((action) => (
                  <Button
                    key={action.status}
                    type="button"
                    size="sm"
                    variant={action.variant}
                    onClick={() => {
                      setModalStatus(action.status)
                      setModalError('')
                      setModalOpen(true)
                    }}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {action.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState
              dark
              title="No SOS requests available"
              description="Wait for incoming requests or switch to DEMO sandbox."
            />
          )}
        </Card>

        <Card dark className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">
                {unlocked ? 'Audit Trail (DB)' : 'Mission Log (DEMO)'}
              </h2>
            </div>
            {!unlocked && logs.length > 0 && (
              <Button type="button" size="sm" variant="darkGhost" onClick={() => setConfirmClearLogs(true)}>
                Clear
              </Button>
            )}
          </div>
          {logs.length === 0 ? (
            <EmptyState
              dark
              className="py-5"
              title="No activity recorded"
              description="Approve or update a mission to create an audit trail entry."
            />
          ) : (
            <ul className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
              {logs.map((entry) => (
                <li key={entry.id} className="rounded-md border border-[#24324a] bg-[#070d18] p-3 text-xs">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                    <div>
                      <p className="break-words text-slate-100">{entry.text}</p>
                      <p className="mt-1 text-[11px] text-slate-400">{entry.time}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <DispatchModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        incident={activeIncident}
        teams={teams}
        initialTeamId={selectedTeamId}
        initialStatus={modalStatus}
        onConfirm={handleConfirmMission}
        loading={modalLoading}
        error={modalError}
      />

      <ConfirmDialog
        open={confirmClearLogs}
        onClose={() => setConfirmClearLogs(false)}
        onConfirm={() => {
          setLogs([])
          saveStorageJson(STORAGE_KEYS.MISSION_LOGS, [])
          setConfirmClearLogs(false)
          showToast({ title: 'Activity log cleared', description: 'Removed local DEMO activity entries.', tone: 'info' })
        }}
        dark
        title="Clear DEMO activity log?"
        description="This clears local browser activity history only. Saved database SOS requests are unaffected."
        confirmLabel="Clear log"
      />
    </div>
  )
}
