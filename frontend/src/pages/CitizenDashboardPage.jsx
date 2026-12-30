import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Languages,
  MapPin,
  Navigation,
  Plus,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  StatusBadge,
  Tabs,
  inputClassLight,
  useToast,
} from '../components/ui'
import {
  DEMO_ALERTS,
  DEMO_COMMUNITY_REPORTS,
  KOLKATA_CENTER,
} from '../data/demoData'
import {
  createReport,
  fetchAlerts,
  fetchNearbyShelters,
  fetchReports,
  fetchSosById,
  loadPendingSosQueue,
  loadStorageJson,
  saveStorageJson,
  STORAGE_KEYS,
} from '../lib/api'
import { formatAge, formatCoords } from '../lib/utils'

const COPY = {
  en: {
    title: 'Citizen Flood Hub',
    subtitle: 'Send an SOS, check nearby relief shelters, and read local safety alerts.',
    sosTitle: 'Need rescue or medical help?',
    sosBody: 'Share your location, people count, and a voice or text message in Bengali, Hindi, or English.',
    sosBtn: 'Send Emergency SOS',
    aiBtn: 'Use AI Assistant',
    trackTitle: 'Track a Request',
    trackLabel: 'SOS tracking ID',
    trackPlaceholder: 'Paste your tracking ID',
    trackBtn: 'Track',
    recentLabel: 'Recent requests on this device',
    sheltersTitle: 'Nearby Relief Shelters',
    shelterSearch: 'Filter shelters by name',
    gpsBtn: 'Sort by my GPS',
    alertsTitle: 'Current Alerts',
    reportsTitle: 'Community Reports',
  },
  bn: {
    title: 'নাগরিক বন্যা সহায়তা কেন্দ্র',
    subtitle: 'জরুরি SOS পাঠান, কাছাকাছি আশ্রয়কেন্দ্র খুঁজুন এবং স্থানীয় সতর্কতা পড়ুন।',
    sosTitle: 'উদ্ধার বা চিকিৎসা সাহায্য প্রয়োজন?',
    sosBody: 'আপনার অবস্থান, কতজন আছেন এবং বাংলা, হিন্দি বা ইংরেজিতে বার্তা পাঠান।',
    sosBtn: 'জরুরি SOS পাঠান',
    aiBtn: 'AI সহায়ক খুলুন',
    trackTitle: 'অনুরোধের অবস্থা দেখুন',
    trackLabel: 'SOS ট্র্যাকিং আইডি',
    trackPlaceholder: 'আপনার ট্র্যাকিং আইডি লিখুন',
    trackBtn: 'খুঁজুন',
    recentLabel: 'এই ডিভাইস থেকে সাম্প্রতিক অনুরোধ',
    sheltersTitle: 'কাছাকাছি আশ্রয়কেন্দ্র',
    shelterSearch: 'নাম দিয়ে আশ্রয়কেন্দ্র খুঁজুন',
    gpsBtn: 'আমার GPS দিয়ে সাজান',
    alertsTitle: 'বর্তমান সতর্কতা',
    reportsTitle: 'স্থানীয় কমিউনিটি রিপোর্ট',
  },
  hi: {
    title: 'नागरिक बाढ़ सहायता केंद्र',
    subtitle: 'तुरंत SOS भेजें, नज़दीकी राहत आश्रय देखें और स्थानीय सुरक्षा अलर्ट पढ़ें।',
    sosTitle: 'बचाव या चिकित्सा सहायता चाहिए?',
    sosBody: 'अपनी लोकेशन, लोगों की संख्या और बांग्ला, हिंदी या अंग्रेज़ी में संदेश भेजें।',
    sosBtn: 'आपातकालीन SOS भेजें',
    aiBtn: 'AI सहायक खोलें',
    trackTitle: 'अनुरोध की स्थिति देखें',
    trackLabel: 'SOS ट्रैकिंग आईडी',
    trackPlaceholder: 'अपनी ट्रैकिंग आईडी डालें',
    trackBtn: 'ट्रैक करें',
    recentLabel: 'इस डिवाइस से हाल के अनुरोध',
    sheltersTitle: 'नज़दीकी राहत आश्रय',
    shelterSearch: 'नाम से आश्रय खोजें',
    gpsBtn: 'मेरे GPS से क्रमबद्ध करें',
    alertsTitle: 'वर्तमान अलर्ट',
    reportsTitle: 'स्थानीय सामुदायिक रिपोर्ट',
  },
}

export default function CitizenDashboardPage() {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [lang, setLang] = useState(() => loadStorageJson(STORAGE_KEYS.PREF_LANG, 'en'))
  const [confirmResetReports, setConfirmResetReports] = useState(false)
  const t = COPY[lang] || COPY.en

  function handleLanguageChange(nextLang) {
    setLang(nextLang)
    saveStorageJson(STORAGE_KEYS.PREF_LANG, nextLang)
  }

  const [coords, setCoords] = useState(KOLKATA_CENTER)
  const [gpsMessage, setGpsMessage] = useState('')
  const [shelters, setShelters] = useState([])
  const [shelterLoading, setShelterLoading] = useState(true)
  const [shelterError, setShelterError] = useState('')
  const [shelterSearch, setShelterSearch] = useState('')
  const [maxDistance, setMaxDistance] = useState('')
  const [minAvailable, setMinAvailable] = useState('')
  const [accessibleOnly, setAccessibleOnly] = useState(false)
  const [facilityFilter, setFacilityFilter] = useState('')

  const [alerts, setAlerts] = useState(DEMO_ALERTS)
  const [alertFilter, setAlertFilter] = useState('all')

  const [trackIdInput, setTrackIdInput] = useState('')
  const [trackError, setTrackError] = useState('')
  const [recentSos, setRecentSos] = useState([])
  const [pendingOffline] = useState(() => loadPendingSosQueue())

  const [reports, setReports] = useState(() =>
    loadStorageJson(STORAGE_KEYS.COMMUNITY_REPORTS, DEMO_COMMUNITY_REPORTS)
  )
  const [reportArea, setReportArea] = useState('')
  const [reportType, setReportType] = useState('Road Blocked')
  const [reportNote, setReportNote] = useState('')
  const [reportError, setReportError] = useState('')
  const [reportSuccess, setReportSuccess] = useState('')

  useEffect(() => {
    let active = true
    async function loadShelters() {
      setShelterLoading(true)
      setShelterError('')
      try {
        const list = await fetchNearbyShelters(coords.lat, coords.lng, 10, {
          maxDistanceKm: maxDistance || undefined,
          minAvailable: minAvailable || undefined,
          accessibleOnly,
          facility: facilityFilter || undefined,
        })
        if (active) setShelters(list)
      } catch (err) {
        if (active) setShelterError(err.message || 'Could not reach the backend server')
      } finally {
        if (active) setShelterLoading(false)
      }
    }
    loadShelters()
    return () => {
      active = false
    }
  }, [coords.lat, coords.lng, maxDistance, minAvailable, accessibleOnly, facilityFilter])

  useEffect(() => {
    let active = true
    async function loadSavedStatuses() {
      const ids = loadStorageJson(STORAGE_KEYS.MY_SOS_IDS, [])
      if (!ids.length) return
      const settled = await Promise.allSettled(ids.slice(0, 4).map((id) => fetchSosById(id)))
      if (!active) return
      setRecentSos(settled.filter((res) => res.status === 'fulfilled').map((res) => res.value))
    }
    loadSavedStatuses()
    return () => {
      active = false
    }
  }, [])

  function handleLocateMe() {
    if (!navigator.geolocation) {
      setGpsMessage('GPS is not supported in this browser. Shelters remain sorted from Kolkata center.')
      return
    }
    setGpsMessage('Requesting GPS location...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        })
        setGpsMessage('Sorted by your current GPS location.')
      },
      () => {
        setGpsMessage('Location permission denied or timed out. Showing distances from Kolkata center.')
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  function handleTrackLookup(e) {
    e.preventDefault()
    const clean = trackIdInput.trim()
    if (!clean) {
      setTrackError('Enter your SOS tracking ID (for example DEMO-1).')
      return
    }
    setTrackError('')
    navigate(`/track/${encodeURIComponent(clean)}`)
  }

  useEffect(() => {
    let active = true
    fetchAlerts()
      .then((list) => {
        if (!active || !Array.isArray(list) || !list.length) return
        setAlerts(
          list.map((a) => ({
            id: a.id,
            severity: a.severity,
            zone: a.zone,
            title: a.title,
            source: a.source,
            issuedAt: a.issued_label || 'Just now',
          }))
        )
      })
      .catch(() => {})

    fetchReports()
      .then((list) => {
        if (!active || !Array.isArray(list) || !list.length) return
        setReports(
          list.map((r) => ({
            id: r.id,
            area: r.area,
            type: r.report_type,
            note: r.note,
            lat: r.lat,
            lng: r.lng,
            severity: r.severity,
            verified: r.verified,
            time: r.created_at ? new Date(r.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Just now',
          }))
        )
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [])

  async function handleAddCommunityReport(e) {
    e.preventDefault()
    setReportSuccess('')
    if (!reportArea.trim() || !reportNote.trim()) {
      setReportError('Enter both an area/landmark and a short observation.')
      return
    }
    setReportError('')
    try {
      const saved = await createReport({
        area: reportArea.trim(),
        report_type: reportType,
        note: reportNote.trim(),
        severity: reportType === 'Power Outage' ? 'high' : 'medium',
      })
      const mapped = {
        id: saved.id,
        area: saved.area,
        type: saved.report_type,
        note: saved.note,
        verified: saved.verified,
        time: 'Just now',
      }
      setReports((prev) => [mapped, ...prev])
      setReportArea('')
      setReportNote('')
      setReportSuccess('DEMO community report saved to backend database.')
      showToast({ title: 'DEMO report saved', description: `Recorded for ${saved.area}.`, tone: 'success' })
    } catch {
      const newItem = {
        id: `DEMO-REP-${Date.now()}`,
        area: reportArea.trim(),
        type: reportType,
        note: `DEMO: ${reportNote.trim()}`,
        time: 'Just now',
        verified: false,
      }
      const updated = [newItem, ...reports]
      setReports(updated)
      saveStorageJson(STORAGE_KEYS.COMMUNITY_REPORTS, updated)
      setReportArea('')
      setReportNote('')
      setReportSuccess('Backend offline — saved DEMO report locally in this browser.')
      showToast({ title: 'Saved locally (offline)', description: `Added DEMO update for ${newItem.area}.`, tone: 'warning' })
    }
  }

  const filteredAlerts = alerts.filter((a) => alertFilter === 'all' || a.severity === alertFilter)
  const filteredShelters = shelters.filter((s) => {
    const q = shelterSearch.trim().toLowerCase()
    if (!q) return true
    return (
      s.name.toLowerCase().includes(q) ||
      String(s.location_label || '').toLowerCase().includes(q)
    )
  })
  const hasShelterFilters = Boolean(shelterSearch.trim() || maxDistance || minAvailable || accessibleOnly || facilityFilter)
  function clearShelterFilters() {
    setShelterSearch('')
    setMaxDistance('')
    setMinAvailable('')
    setAccessibleOnly(false)
    setFacilityFilter('')
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <PageHeader
        eyebrow="Citizen Portal"
        title={t.title}
        description={t.subtitle}
        actions={
          <div className="flex items-center gap-2">
            <Languages className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <Tabs
              ariaLabel="Page language"
              active={lang}
              onChange={handleLanguageChange}
              tabs={[
                { id: 'en', label: 'English' },
                { id: 'bn', label: 'বাংলা' },
                { id: 'hi', label: 'हिन्दी' },
              ]}
            />
          </div>
        }
      />

      {/* Offline SOS alert */}
      {pendingOffline.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-red-700 bg-red-50 p-4 text-red-950">
          <div>
            <p className="text-sm font-extrabold">
              NOT SENT YET, call{' '}
              <a href="tel:112" className="underline underline-offset-2">
                112
              </a>
            </p>
            <p className="text-xs text-red-900">
              {pendingOffline.length} unsent SOS request(s) saved on this device. Open the SOS page to retry sending.
            </p>
          </div>
          <Link to="/sos">
            <Button size="sm" variant="primary">
              Open & Retry SOS
            </Button>
          </Link>
        </div>
      )}

      {/* Primary SOS Action + Request Tracker */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="border-red-300 border-l-4 border-l-red-700 bg-white p-6 lg:col-span-2">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <Badge variant="danger">Immediate Help</Badge>
              <h2 className="text-2xl font-extrabold text-slate-950">{t.sosTitle}</h2>
              <p className="max-w-lg text-sm text-slate-700">{t.sosBody}</p>
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <Link to="/sos">
                <Button size="lg" variant="primary" className="w-full">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                  {t.sosBtn}
                </Button>
              </Link>
              <Link to="/assistant">
                <Button size="md" variant="secondary" className="w-full">
                  <Bot className="h-4 w-4" aria-hidden="true" />
                  {t.aiBtn}
                </Button>
              </Link>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-950">{t.trackTitle}</h2>
            <Radio className="h-4 w-4 text-red-700" aria-hidden="true" />
          </div>
          <form onSubmit={handleTrackLookup} className="mt-3 space-y-2">
            <Field id="citizen-track-id" label={t.trackLabel} error={trackError}>
              <div className="flex gap-2">
                <input
                  id="citizen-track-id"
                  type="text"
                  value={trackIdInput}
                  onChange={(e) => setTrackIdInput(e.target.value)}
                  placeholder={t.trackPlaceholder}
                  className={inputClassLight}
                />
                <Button type="submit" variant="navy" size="md">
                  {t.trackBtn}
                </Button>
              </div>
            </Field>
          </form>

          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold text-slate-600">{t.recentLabel}</p>
            {recentSos.length > 0 ? (
              recentSos.map((item) => (
                <Link
                  key={item.id}
                  to={`/track/${item.id}`}
                  className="flex min-h-10 items-center justify-between gap-2 rounded-md border border-slate-300 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <span className="truncate font-mono font-medium text-slate-800">{item.id}</span>
                  <StatusBadge status={item.status} />
                </Link>
              ))
            ) : (
              <Link
                to="/track/DEMO-1"
                className="flex min-h-10 items-center justify-between rounded-md border border-dashed border-slate-400 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>Open sample timeline (DEMO-1)</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </Card>
      </div>

      {/* Shelters + Alerts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-950">{t.sheltersTitle}</h2>
              <Badge variant="demo">DEMO Seeded</Badge>
            </div>
            <Button size="sm" variant="secondary" onClick={handleLocateMe}>
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              {t.gpsBtn}
            </Button>
          </div>

          {gpsMessage && (
            <p className="mt-2 text-xs text-slate-700" role="status" aria-live="polite">
              {gpsMessage}
            </p>
          )}

          <div className="mt-3 space-y-2.5">
            <div>
              <label htmlFor="shelter-filter" className="sr-only">
                {t.shelterSearch}
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" aria-hidden="true" />
                <input
                  id="shelter-filter"
                  type="search"
                  value={shelterSearch}
                  onChange={(e) => setShelterSearch(e.target.value)}
                  placeholder={t.shelterSearch}
                  className={`${inputClassLight} pl-9`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label htmlFor="shelter-distance" className="sr-only">Filter by distance</label>
                <select
                  id="shelter-distance"
                  value={maxDistance}
                  onChange={(e) => setMaxDistance(e.target.value)}
                  className={`${inputClassLight} text-xs`}
                >
                  <option value="">Any distance</option>
                  <option value="3">Within 3 km</option>
                  <option value="5">Within 5 km</option>
                  <option value="10">Within 10 km</option>
                </select>
              </div>
              <div>
                <label htmlFor="shelter-capacity" className="sr-only">Filter by available capacity</label>
                <select
                  id="shelter-capacity"
                  value={minAvailable}
                  onChange={(e) => setMinAvailable(e.target.value)}
                  className={`${inputClassLight} text-xs`}
                >
                  <option value="">Any capacity</option>
                  <option value="50">50+ open spots</option>
                  <option value="80">80+ open spots</option>
                  <option value="120">120+ open spots</option>
                </select>
              </div>
              <div>
                <label htmlFor="shelter-facility" className="sr-only">Filter by facility</label>
                <select
                  id="shelter-facility"
                  value={facilityFilter}
                  onChange={(e) => setFacilityFilter(e.target.value)}
                  className={`${inputClassLight} text-xs`}
                >
                  <option value="">All facilities</option>
                  <option value="Drinking water">Drinking water</option>
                  <option value="First aid">First aid</option>
                  <option value="Medical">Medical triage</option>
                  <option value="Community kitchen">Community kitchen</option>
                  <option value="Backup generator">Backup generator</option>
                  <option value="Restrooms">Restrooms</option>
                  <option value="Child-friendly">Child-friendly</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-[#f6f7f9] px-3 py-1 font-medium text-slate-900">
                <input
                  type="checkbox"
                  checked={accessibleOnly}
                  onChange={(e) => setAccessibleOnly(e.target.checked)}
                  className="h-4 w-4 accent-emerald-700"
                />
                Wheelchair / ramp accessible only
              </label>
              {hasShelterFilters && (
                <Button type="button" size="sm" variant="ghost" onClick={clearShelterFilters}>
                  Clear filters
                </Button>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {shelterLoading && <LoadingState label="Loading nearby shelters..." />}
            {!shelterLoading && shelterError && (
              <ErrorState
                title="Could not load shelters"
                message={`${shelterError}. Start the backend server on port 8000 and retry.`}
                onRetry={() => setCoords((prev) => ({ ...prev }))}
              />
            )}
            {!shelterLoading && !shelterError && filteredShelters.length === 0 && (
              <EmptyState
                title="No matching shelters"
                description="Try widening the distance, lowering the minimum spots, or clearing facility filters."
                actionLabel="Reset shelter filters"
                onAction={clearShelterFilters}
              />
            )}
            {!shelterLoading &&
              !shelterError &&
              filteredShelters.map((shelter) => {
                const free = shelter.available_capacity ?? Math.max(0, shelter.capacity - shelter.occupancy)
                const pct = Math.min(100, Math.round((shelter.occupancy / shelter.capacity) * 100))
                const nearFull = pct > 85
                const facilitiesList = Array.isArray(shelter.facilities)
                  ? shelter.facilities
                  : String(shelter.facilities || '')
                      .split(',')
                      .map((item) => item.trim())
                      .filter(Boolean)
                return (
                  <div
                    key={shelter.id}
                    className="space-y-2 rounded-lg border border-slate-300 bg-[#f6f7f9] p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-bold text-slate-950">{shelter.name}</p>
                          {shelter.verified ? (
                            <Badge variant="live">
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" /> DEMO Verified
                            </Badge>
                          ) : (
                            <Badge variant="demo">DEMO Pending Check</Badge>
                          )}
                        </div>
                        <p className="flex flex-wrap items-center gap-1 text-xs text-slate-700">
                          <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          <span>{shelter.location_label || formatCoords(shelter.lat, shelter.lng)}</span>
                          <span>· {shelter.distance_km} km away</span>
                        </p>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                        {free} free / {shelter.capacity} total {nearFull ? '(Near full)' : ''}
                      </span>
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-300" role="presentation">
                      <div
                        className={`h-full rounded-sm ${nearFull ? 'bg-red-700' : 'bg-emerald-700'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {facilitiesList.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {facilitiesList.map((fac) => (
                          <Badge key={fac} variant="neutral">
                            {fac}
                          </Badge>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700">
                      <span>
                        <strong>Accessibility:</strong> {shelter.accessibility || 'Not specified'}
                      </span>
                      <span className="font-mono text-slate-600">
                        Updated {shelter.updated_at ? formatAge(shelter.updated_at) : 'DEMO seed'}
                      </span>
                    </div>
                  </div>
                )
              })}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-950">{t.alertsTitle}</h2>
              <Badge variant="demo">DEMO</Badge>
            </div>
            <Tabs
              ariaLabel="Filter alerts by severity"
              active={alertFilter}
              onChange={setAlertFilter}
              tabs={[
                { id: 'all', label: `All (${alerts.length})` },
                { id: 'high', label: 'High' },
                { id: 'medium', label: 'Medium' },
                { id: 'low', label: 'Low' },
              ]}
            />
          </div>

          <div className="mt-4 space-y-3">
            {filteredAlerts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-400 p-5 text-center text-xs text-slate-700">
                No {alertFilter} severity alerts right now.
              </p>
            ) : (
              filteredAlerts.map((alert) => (
                <div key={alert.id} className="rounded-lg border border-slate-300 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{alert.zone}</span>
                    <Badge variant={alert.severity === 'high' ? 'danger' : alert.severity === 'medium' ? 'demo' : 'info'}>
                      {alert.severity.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-slate-950">{alert.title}</p>
                  <p className="mt-1 text-xs text-slate-600">
                    {alert.source} · {alert.issuedAt}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Community Reports */}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-950">{t.reportsTitle}</h2>
            <Badge variant="demo">DEMO</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-600">Stored locally in this browser for demo walkthroughs</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => setConfirmResetReports(true)}>
              Reset DEMO Reports
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {reports.map((rep) => (
              <div key={rep.id} className="rounded-lg border border-slate-300 bg-[#f6f7f9] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-950">{rep.area}</span>
                    <Badge variant="neutral">{rep.type}</Badge>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                    {rep.verified ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    )}
                    {rep.verified ? 'Verified DEMO' : 'Unverified DEMO'} · {rep.time}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-slate-800">{rep.note}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddCommunityReport} className="space-y-3 rounded-lg border border-slate-300 bg-[#f6f7f9] p-4">
            <h3 className="text-sm font-bold text-slate-950">Post a DEMO Update</h3>
            <Field id="report-area" label="Area or landmark">
              <input
                id="report-area"
                type="text"
                value={reportArea}
                onChange={(e) => setReportArea(e.target.value)}
                placeholder="e.g. Shyambazar crossing"
                className={inputClassLight}
              />
            </Field>
            <Field id="report-type" label="Report type">
              <select
                id="report-type"
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                className={inputClassLight}
              >
                <option value="Road Blocked">Road Blocked</option>
                <option value="Relief Point">Relief Point</option>
                <option value="Power Outage">Power Outage</option>
                <option value="Water Rising">Water Rising</option>
              </select>
            </Field>
            <Field id="report-note" label="Short observation" error={reportError}>
              <textarea
                id="report-note"
                rows={3}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="What should nearby residents know?"
                className={inputClassLight}
              />
            </Field>
            {reportSuccess && (
              <p role="status" className="text-xs font-semibold text-emerald-800">
                {reportSuccess}
              </p>
            )}
            <Button type="submit" variant="navy" className="w-full">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add DEMO Report
            </Button>
          </form>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmResetReports}
        onClose={() => setConfirmResetReports(false)}
        onConfirm={() => {
          setReports(DEMO_COMMUNITY_REPORTS)
          saveStorageJson(STORAGE_KEYS.COMMUNITY_REPORTS, DEMO_COMMUNITY_REPORTS)
          setConfirmResetReports(false)
          showToast({ title: 'DEMO reports reset', description: 'Restored default Kolkata sample reports.', tone: 'info' })
        }}
        title="Reset DEMO community reports?"
        description="This restores the default sample reports and clears any local demo posts you added."
        confirmLabel="Reset reports"
      />
    </div>
  )
}
