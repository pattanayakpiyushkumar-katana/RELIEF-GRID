import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  MessageSquareHeart,
  RefreshCw,
  ShieldCheck,
  Star,
  Truck,
  Users,
} from 'lucide-react'
import LeafletMap from '../components/LeafletMap'
import { Badge, Button, Card, ErrorState, Field, LoadingState, PageHeader, PriorityBadge, StatusBadge, inputClassLight, useToast } from '../components/ui'
import { DEMO_SANDBOX_INCIDENTS } from '../data/demoData'
import {
  fetchNearbyShelters,
  fetchSosById,
  fetchSosFeedback,
  fetchSosUpdates,
  loadStorageJson,
  saveStorageJson,
  STORAGE_KEYS,
  submitSosFeedback,
} from '../lib/api'
import { formatCategoryLabel, formatCoords, formatTimestamp, parseJsonSafe } from '../lib/utils'

const TIMELINE_STAGES = [
  { key: 'received', label: 'Received', detail: 'Saved in the ReliefGrid database' },
  { key: 'under_review', label: 'Under Review', detail: 'Triage details prepared for human dispatcher review' },
  { key: 'approved', label: 'Approved', detail: 'Human dispatcher reviewed and approved this SOS request' },
  { key: 'team_assigned', label: 'Team Assigned', detail: 'A DEMO rescue team has been assigned by a dispatcher' },
  { key: 'en_route', label: 'En Route', detail: 'Rescue unit is moving toward your pin' },
  { key: 'arrived', label: 'Arrived', detail: 'Rescue unit has arrived at the incident location' },
  { key: 'completed', label: 'Completed', detail: 'Operation completed safely' },
]

function getStageIndex(status) {
  const s = String(status || '').toLowerCase()
  if (s === 'completed' || s === 'rescued' || s === 'resolved') return 6
  if (s === 'arrived') return 5
  if (s === 'en_route' || s === 'dispatched') return 4
  if (s === 'team_assigned') return 3
  if (s === 'approved') return 2
  if (s === 'under_review' || s === 'needs manual review') return 1
  return 0
}

export default function TrackPage() {
  const { showToast } = useToast()
  const { id } = useParams()
  const location = useLocation()
  const isDemoId = String(id || '').startsWith('DEMO-')

  const [sos, setSos] = useState(null)
  const [updates, setUpdates] = useState([])
  const [shelters, setShelters] = useState([])
  const [feedbackList, setFeedbackList] = useState([])
  const [fbRating, setFbRating] = useState(5)
  const [fbComment, setFbComment] = useState('')
  const [fbSubmitting, setFbSubmitting] = useState(false)
  const [fbSaved, setFbSaved] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadData = useCallback(async () => {
    setError('')
    try {
      const record = isDemoId
        ? DEMO_SANDBOX_INCIDENTS.find((item) => item.id === id) || DEMO_SANDBOX_INCIDENTS[0]
        : await fetchSosById(id)
      setSos(record)
      try {
        const nearby = await fetchNearbyShelters(record.lat, record.lng, 4)
        setShelters(nearby)
      } catch {
        setShelters([])
      }
      if (!isDemoId) {
        try {
          const [hist, fb] = await Promise.all([
            fetchSosUpdates(record.id),
            fetchSosFeedback(record.id).catch(() => []),
          ])
          setUpdates(Array.isArray(hist) ? hist : [])
          setFeedbackList(Array.isArray(fb) ? fb : [])
        } catch {
          setUpdates([])
          setFeedbackList([])
        }
      } else {
        setUpdates([])
        const demoAll = loadStorageJson(STORAGE_KEYS.DEMO_FEEDBACK, [])
        setFeedbackList(demoAll.filter((entry) => entry.sos_id_masked === `${id.slice(0, 8)}…` || entry.sos_id === id))
      }
    } catch (err) {
      setError(err.message || 'Could not load SOS request.')
    } finally {
      setLoading(false)
    }
  }, [id, isDemoId])

  useEffect(() => {
    setLoading(true)
    loadData()
    const timer = setInterval(loadData, 15000)
    return () => clearInterval(timer)
  }, [loadData])

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <LoadingState label="Loading SOS tracking details..." />
      </div>
    )
  }

  if (error || !sos) {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-10">
        <ErrorState
          title="SOS request not found"
          message={error || 'Check that you copied the full tracking ID and that the backend is running.'}
          onRetry={loadData}
        />
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/sos">
            <Button variant="primary">Submit New SOS</Button>
          </Link>
          <Link to="/track/DEMO-1">
            <Button variant="secondary">View DEMO Timeline</Button>
          </Link>
        </div>
      </div>
    )
  }

  const normalizedStatus = String(sos.status || '').toLowerCase()
  const isCancelled = normalizedStatus === 'cancelled'
  const isUnable = normalizedStatus === 'unable_to_complete'
  const isHalted = isCancelled || isUnable
  const needsManual = normalizedStatus === 'needs manual review'
  const stageIdx = getStageIndex(sos.status)
  const reasons = parseJsonSafe(sos.reasons, [])

  async function handleSubmitFeedback(e) {
    e.preventDefault()
    setFbSaved('')
    if (isDemoId) {
      const localItem = {
        id: `DEMO-FB-${Date.now()}`,
        sos_id: id,
        sos_id_masked: `${id.slice(0, 8)}…`,
        rating: fbRating,
        comment: fbComment.trim() || null,
        created_at: new Date().toISOString(),
      }
      const existing = loadStorageJson(STORAGE_KEYS.DEMO_FEEDBACK, [])
      saveStorageJson(STORAGE_KEYS.DEMO_FEEDBACK, [localItem, ...existing].slice(0, 20))
      setFeedbackList((prev) => [localItem, ...prev])
      setFbComment('')
      setFbSaved('Saved locally as DEMO feedback.')
      showToast({ title: 'DEMO feedback saved', description: `Rated ${fbRating}/5 locally.`, tone: 'info' })
      return
    }
    setFbSubmitting(true)
    try {
      const saved = await submitSosFeedback(id, {
        rating: fbRating,
        comment: fbComment.trim() || undefined,
      })
      setFeedbackList((prev) => [saved, ...prev])
      setFbComment('')
      setFbSaved('Thank you — feedback saved without sharing extra location data.')
      showToast({ title: 'Feedback submitted', description: `Rated ${fbRating}/5.`, tone: 'success' })
    } catch (err) {
      showToast({ title: 'Could not save feedback', description: err.message, tone: 'error' })
    } finally {
      setFbSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      {location.state?.justSubmitted && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-emerald-400 bg-emerald-50 p-4 text-emerald-950">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">SOS request submitted successfully</p>
            <p className="text-xs">Bookmark this tracking URL. A dispatcher will review and approve team dispatch.</p>
          </div>
        </div>
      )}

      {isHalted && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-red-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <p className="text-sm font-semibold">
            {isUnable
              ? 'This mission was marked Unable to Complete by a dispatcher. If you still need emergency help, submit a new SOS or call '
              : 'This SOS request was marked Cancelled. If you still need emergency help, submit a new SOS or call '}
            <a href="tel:112" className="underline underline-offset-2">
              112
            </a>
            .
          </p>
        </div>
      )}

      <PageHeader
        eyebrow="Citizen Tracking"
        title="Request Tracking"
        badges={
          <>
            {isDemoId ? <Badge variant="demo">DEMO</Badge> : <Badge variant="live">LIVE DATABASE</Badge>}
            <StatusBadge status={sos.status} />
          </>
        }
        description={`ID: ${id} · Created ${formatTimestamp(sos.created_at)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(id)
                  showToast({ title: 'Tracking ID copied', description: id, tone: 'success' })
                } catch {
                  showToast({ title: 'Copy failed', description: 'Select and copy the ID manually.', tone: 'warning' })
                }
              }}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy ID
            </Button>
            <Button variant="secondary" size="sm" onClick={loadData}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh status
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-bold text-slate-950">Response Timeline</h2>
          <ol className="mt-4 space-y-3">
            {TIMELINE_STAGES.map((stage, idx) => {
              const reached = !isHalted && idx <= stageIdx
              const isCurrent = !isHalted && idx === stageIdx
              const detailText =
                idx === 1 && needsManual
                  ? 'AI triage was unavailable — flagged for direct human dispatcher review.'
                  : stage.detail

              async function handleSubmitFeedback(e) {
    e.preventDefault()
    setFbSaved('')
    if (isDemoId) {
      const localItem = {
        id: `DEMO-FB-${Date.now()}`,
        sos_id: id,
        sos_id_masked: `${id.slice(0, 8)}…`,
        rating: fbRating,
        comment: fbComment.trim() || null,
        created_at: new Date().toISOString(),
      }
      const existing = loadStorageJson(STORAGE_KEYS.DEMO_FEEDBACK, [])
      saveStorageJson(STORAGE_KEYS.DEMO_FEEDBACK, [localItem, ...existing].slice(0, 20))
      setFeedbackList((prev) => [localItem, ...prev])
      setFbComment('')
      setFbSaved('Saved locally as DEMO feedback.')
      showToast({ title: 'DEMO feedback saved', description: `Rated ${fbRating}/5 locally.`, tone: 'info' })
      return
    }
    setFbSubmitting(true)
    try {
      const saved = await submitSosFeedback(id, {
        rating: fbRating,
        comment: fbComment.trim() || undefined,
      })
      setFeedbackList((prev) => [saved, ...prev])
      setFbComment('')
      setFbSaved('Thank you — feedback saved without sharing extra location data.')
      showToast({ title: 'Feedback submitted', description: `Rated ${fbRating}/5.`, tone: 'success' })
    } catch (err) {
      showToast({ title: 'Could not save feedback', description: err.message, tone: 'error' })
    } finally {
      setFbSubmitting(false)
    }
  }

  return (
                <li key={stage.key} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
                      reached
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-400 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {reached ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                  </span>
                  <div className={`flex-1 rounded-lg border p-3 ${isCurrent ? 'border-emerald-600 bg-emerald-50/60' : 'border-slate-300 bg-[#f6f7f9]'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={`text-sm font-bold ${reached ? 'text-slate-950' : 'text-slate-600'}`}>
                        {idx === 1 && needsManual ? 'Needs Manual Review' : stage.label}
                      </p>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Current stage
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-700">{detailText}</p>
                  </div>
                </li>
              )
            })}
          </ol>

          {updates.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Database Update History
              </h3>
              <ul className="mt-2 space-y-2">
                {updates.map((u) => (
                  <li key={u.id} className="rounded-md border border-slate-300 bg-[#f5f7fa] px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-900">{u.status}</span>
                      <span>{formatTimestamp(u.created_at)}</span>
                    </div>
                    <p className="mt-0.5 text-slate-800">{u.message}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-950">SOS Summary</h2>
            <PriorityBadge priority={sos.priority} score={sos.score} />
          </div>

          <div className="rounded-md border border-slate-300 bg-[#f6f7f9] p-3 text-sm text-slate-900">
            {sos.message}
          </div>

          {sos.translation && (
            <div className="rounded-md border border-sky-300 bg-sky-50 p-3 text-xs text-sky-950">
              <p className="font-bold">English translation</p>
              <p className="mt-1">{sos.translation}</p>
            </div>
          )}

          <dl className="space-y-2 text-xs text-slate-700">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 font-medium">
                <Users className="h-3.5 w-3.5" aria-hidden="true" /> People
              </dt>
              <dd className="font-semibold text-slate-950">{sos.people}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="font-medium">Category</dt>
              <dd className="font-semibold text-slate-950">{formatCategoryLabel(sos.category)}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 font-medium">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Coordinates
              </dt>
              <dd className="font-mono font-semibold text-slate-950">{formatCoords(sos.lat, sos.lng)}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 font-medium">
                <Truck className="h-3.5 w-3.5" aria-hidden="true" /> Assigned team
              </dt>
              <dd className="font-semibold text-slate-950">
                {sos.team_id ? `Team #${sos.team_id}` : 'Awaiting approval'}
              </dd>
            </div>
          </dl>

          {Array.isArray(reasons) && reasons.length > 0 && (
            <div>
              <p className="text-xs font-bold text-slate-800">Priority factors</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {reasons.map((r) => (
                  <Badge key={r} variant="neutral">
                    {r}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <p className="rounded-md border border-slate-300 bg-[#f6f7f9] p-2.5 text-xs text-slate-700">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Every assignment requires explicit human dispatcher approval.
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-950">Incident & Nearest Shelters Map</h2>
            <Badge variant="demo">DEMO Shelters</Badge>
          </div>
          <LeafletMap
            center={[sos.lat, sos.lng]}
            zoom={12}
            heightClass="h-64"
            ariaLabel="Map showing this SOS pin and nearby relief shelters"
            incidents={[{ ...sos, isDemo: isDemoId }]}
            shelters={shelters}
            layers={{ incidents: true, shelters: true, teams: false }}
          />
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-950">Closest Relief Shelters</h2>
            <Badge variant="demo">DEMO Seeded</Badge>
          </div>
          {shelters.length === 0 ? (
            <p className="rounded-md border border-dashed border-slate-400 p-5 text-center text-xs text-slate-700">
              Nearby shelter list is currently unavailable. Start the backend server on port 8000 and refresh.
            </p>
          ) : (
            <div className="space-y-2.5">
              {shelters.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-[#f6f7f9] p-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-950">{s.name}</p>
                    <p className="text-slate-700">{s.distance_km} km away</p>
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-emerald-800">
                    {Math.max(0, s.capacity - s.occupancy)} free / {s.capacity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Citizen Feedback (Transparency — no extra personal data collected) */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareHeart className="h-4 w-4 text-red-700" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-950">Citizen Feedback</h2>
          </div>
          <Badge variant={isDemoId ? 'demo' : 'neutral'}>
            {isDemoId ? 'DEMO Local' : 'Privacy-Safe'}
          </Badge>
        </div>
        <p className="mb-4 text-xs text-slate-700">
          Rate how clear and helpful this response update was. No name, phone number, or extra GPS is requested.
        </p>

        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={handleSubmitFeedback} className="space-y-3">
            <fieldset>
              <legend className="mb-1.5 text-xs font-semibold text-slate-800">Rating (1–5)</legend>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    aria-label={`Rate ${num} out of 5`}
                    aria-pressed={fbRating === num}
                    onClick={() => setFbRating(num)}
                    className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border text-xs font-bold transition-colors ${
                      num <= fbRating
                        ? 'border-amber-500 bg-amber-100 text-amber-900'
                        : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Star className="h-4 w-4" aria-hidden="true" />
                  </button>
                ))}
                <span className="ml-2 font-mono text-xs font-semibold text-slate-800">{fbRating}/5</span>
              </div>
            </fieldset>

            <Field id="fb-comment" label="Short comment (optional)">
              <textarea
                id="fb-comment"
                rows={3}
                maxLength={500}
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
                placeholder="Share what worked or what could be clearer..."
                className={inputClassLight}
              />
            </Field>

            {fbSaved && (
              <p role="status" className="text-xs font-semibold text-emerald-800">
                {fbSaved}
              </p>
            )}

            <Button type="submit" variant="navy" loading={fbSubmitting}>
              Submit Feedback
            </Button>
          </form>

          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Submitted Feedback ({feedbackList.length})
            </h3>
            {feedbackList.length === 0 ? (
              <p className="rounded-md border border-dashed border-slate-400 p-4 text-center text-xs text-slate-600">
                No feedback recorded for this request yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {feedbackList.map((f) => (
                  <li key={f.id} className="rounded-md border border-slate-300 bg-[#f6f7f9] p-3 text-xs">
                    <div className="flex justify-between gap-2 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-900">Rating: {f.rating}/5</span>
                      <span>{formatTimestamp(f.created_at)}</span>
                    </div>
                    {f.comment && <p className="mt-1 text-slate-800">{f.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>
    </div>
  )
}
