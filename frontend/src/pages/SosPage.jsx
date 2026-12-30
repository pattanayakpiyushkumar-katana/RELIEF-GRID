import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  ShieldAlert,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react'
import LeafletMap from '../components/LeafletMap'
import { Badge, Button, Card, ConfirmDialog, Field, PageHeader, inputClassLight, useToast } from '../components/ui'
import { EMERGENCY_CATEGORIES, KOLKATA_CENTER } from '../data/demoData'
import {
  createSos,
  loadPendingSosQueue,
  loadStorageJson,
  rememberSubmittedSosId,
  savePendingSosQueue,
  saveStorageJson,
  STORAGE_KEYS,
} from '../lib/api'
import { formatCategoryLabel, formatCoords } from '../lib/utils'

const VOICE_LANGUAGES = [
  { code: 'en-IN', pref: 'en', label: 'English' },
  { code: 'bn-IN', pref: 'bn', label: 'Bengali (বাংলা)' },
  { code: 'hi-IN', pref: 'hi', label: 'Hindi (हिन्दी)' },
]

const WIZARD_STEPS = [
  { id: 1, title: 'Location' },
  { id: 2, title: 'Needs' },
  { id: 3, title: 'Message' },
  { id: 4, title: 'Send' },
]

function prefToSpeechLang(pref) {
  const match = VOICE_LANGUAGES.find((item) => item.pref === pref)
  return match ? match.code : 'en-IN'
}

function generateClientRequestId() {
  const rand = Math.random().toString(36).slice(2, 10)
  return `rg-${Date.now()}-${rand}`
}

function clearSavedDraft() {
  try {
    localStorage.removeItem(STORAGE_KEYS.SOS_DRAFT)
  } catch {
    // Ignore storage errors
  }
}

export default function SosPage() {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const initialDraft = useRef(loadStorageJson(STORAGE_KEYS.SOS_DRAFT, null)).current

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [draftRestored, setDraftRestored] = useState(() =>
    Boolean(initialDraft && (initialDraft.message || initialDraft.step > 1))
  )
  const [clientRequestId, setClientRequestId] = useState(
    () => initialDraft?.clientRequestId || generateClientRequestId()
  )
  const [step, setStep] = useState(() => initialDraft?.step || 1)

  const [lat, setLat] = useState(() => initialDraft?.lat ?? KOLKATA_CENTER.lat)
  const [lng, setLng] = useState(() => initialDraft?.lng ?? KOLKATA_CENTER.lng)
  const [locationNote, setLocationNote] = useState(
    'Default set to Kolkata center. Use GPS or tap the map to place your pin.'
  )

  const [category, setCategory] = useState(() => initialDraft?.category || 'rescue')
  const [people, setPeople] = useState(() => initialDraft?.people || 1)
  const [vulnerabilities, setVulnerabilities] = useState(() =>
    initialDraft?.vulnerabilities || {
      elderlyOrChildren: false,
      medicalUrgency: false,
      trappedByWater: false,
      noFoodOrWater: false,
    }
  )

  const [message, setMessage] = useState(() => initialDraft?.message || '')
  const [voiceLang, setVoiceLang] = useState(() =>
    prefToSpeechLang(loadStorageJson(STORAGE_KEYS.PREF_LANG, 'en'))
  )
  const [isListening, setIsListening] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [attachment, setAttachment] = useState(null)
  const recognitionRef = useRef(null)
  const attachmentUrlRef = useRef(null)

  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null
  const voiceSupported = Boolean(SpeechRecognition)

  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [pendingQueue, setPendingQueue] = useState(() => loadPendingSosQueue())
  const [confirmClearQueue, setConfirmClearQueue] = useState(false)

  useEffect(() => {
    saveStorageJson(STORAGE_KEYS.SOS_DRAFT, {
      step,
      lat,
      lng,
      category,
      people,
      vulnerabilities,
      message,
      clientRequestId,
      savedAt: new Date().toISOString(),
    })
  }, [step, lat, lng, category, people, vulnerabilities, message, clientRequestId])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) recognitionRef.current.stop()
      if (attachmentUrlRef.current) URL.revokeObjectURL(attachmentUrlRef.current)
    }
  }, [])

  function handleLanguageChange(nextCode) {
    setVoiceLang(nextCode)
    const entry = VOICE_LANGUAGES.find((item) => item.code === nextCode)
    if (entry) saveStorageJson(STORAGE_KEYS.PREF_LANG, entry.pref)
  }

  const retryPendingQueue = useCallback(async () => {
    const queue = loadPendingSosQueue()
    if (!queue.length) return

    setSubmitting(true)
    const remaining = []
    let lastCreated = null
    let sentCount = 0

    for (const item of queue) {
      const { localId: _omit, queuedAt: _omitTime, ...payload } = item
      try {
        const created = await createSos(payload)
        if (!created?.id) throw new Error('Missing tracking ID from server confirmation')
        rememberSubmittedSosId(created.id)
        lastCreated = created
        sentCount += 1
      } catch {
        remaining.push(item)
      }
    }

    savePendingSosQueue(remaining)
    setPendingQueue(remaining)
    setSubmitting(false)

    if (sentCount > 0 && remaining.length === 0 && lastCreated) {
      showToast({
        title: `Sent ${sentCount} queued SOS request${sentCount > 1 ? 's' : ''}`,
        description: 'Redirecting to the latest tracking page.',
        tone: 'success',
      })
      navigate(`/track/${lastCreated.id}`, { state: { justSubmitted: true } })
    } else if (sentCount > 0) {
      showToast({
        title: `Sent ${sentCount} request(s)`,
        description: `${remaining.length} still waiting offline.`,
        tone: 'warning',
      })
    } else {
      showToast({
        title: 'Still offline — NOT SENT YET',
        description: 'In an emergency call 112 directly.',
        tone: 'error',
      })
    }
  }, [navigate, showToast])

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true)
      retryPendingQueue()
    }
    function handleOffline() {
      setIsOnline(false)
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [retryPendingQueue])

  function handleUseMyLocation() {
    setFormError('')
    if (!navigator.geolocation) {
      setLocationNote('GPS unavailable in this browser. Click the map or edit coordinates below.')
      return
    }
    setLocationNote('Requesting GPS coordinates...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(5)))
        setLng(Number(pos.coords.longitude.toFixed(5)))
        setLocationNote('GPS pin captured. Tap the map to fine-tune if needed.')
        showToast({ title: 'GPS captured', description: 'Pin moved to your current location.', tone: 'success' })
      },
      () => {
        setLocationNote('GPS permission denied or timed out. Click the map to set your pin manually.')
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  function handleToggleVoice() {
    setVoiceError('')
    if (!SpeechRecognition) return

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop()
      setIsListening(false)
      return
    }

    try {
      const recognition = new SpeechRecognition()
      recognition.lang = voiceLang
      recognition.interimResults = false
      recognition.continuous = false

      recognition.onstart = () => setIsListening(true)
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((res) => res[0]?.transcript || '')
          .join(' ')
          .trim()
        if (transcript) {
          setMessage((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript))
        }
      }
      recognition.onerror = (event) => {
        setVoiceError(`Microphone error (${event.error}). Check permissions or type below.`)
        setIsListening(false)
      }
      recognition.onend = () => setIsListening(false)

      recognitionRef.current = recognition
      recognition.start()
    } catch {
      setVoiceError('Could not start microphone. Please type your message below.')
      setIsListening(false)
    }
  }

  function handleAttachmentChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      setFormError('Choose a JPG, PNG, or WebP image file (SVG and other formats are blocked).')
      e.target.value = ''
      return
    }
    const maxBytes = 5 * 1024 * 1024
    if (file.size > maxBytes) {
      setFormError('Image exceeds 5 MB limit. Choose a smaller photo.')
      e.target.value = ''
      return
    }
    setFormError('')
    if (attachmentUrlRef.current) URL.revokeObjectURL(attachmentUrlRef.current)
    const previewUrl = URL.createObjectURL(file)
    attachmentUrlRef.current = previewUrl
    setAttachment({ name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)), previewUrl })
  }

  function clearAttachment() {
    if (attachmentUrlRef.current) {
      URL.revokeObjectURL(attachmentUrlRef.current)
      attachmentUrlRef.current = null
    }
    setAttachment(null)
  }

  function buildFullMessage() {
    const notes = []
    if (vulnerabilities.trappedByWater) notes.push('Trapped by floodwater')
    if (vulnerabilities.medicalUrgency) notes.push('Medical urgency')
    if (vulnerabilities.elderlyOrChildren) notes.push('Children or elderly present')
    if (vulnerabilities.noFoodOrWater) notes.push('No clean water or food')
    if (attachment) notes.push(`Photo previewed locally (not uploaded): ${attachment.name}`)
    const base = message.trim()
    return notes.length ? `${base} [Indicators: ${notes.join(', ')}]` : base
  }

  function goToStep(nextStep) {
    setFormError('')
    if (nextStep === 4 && !message.trim()) {
      setFormError('Enter or speak your emergency message before reviewing and sending.')
      setStep(3)
      return
    }
    setStep(nextStep)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setFormError('')
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop()
      setIsListening(false)
    }

    if (!message.trim()) {
      setFormError('Enter or speak your emergency message before sending.')
      setStep(3)
      return
    }

    const payload = {
      message: buildFullMessage(),
      lat: Number(lat),
      lng: Number(lng),
      people: Math.max(1, Number(people) || 1),
      category,
      client_request_id: clientRequestId,
    }

    function queueOfflineDraft() {
      const alreadyQueued = pendingQueue.some((item) => item.client_request_id === clientRequestId)
      const nextQueue = alreadyQueued
        ? pendingQueue.map((item) =>
            item.client_request_id === clientRequestId ? { ...item, ...payload } : item
          )
        : [
            ...pendingQueue,
            {
              ...payload,
              localId: `LOCAL-${Date.now()}`,
              queuedAt: new Date().toISOString(),
            },
          ]
      savePendingSosQueue(nextQueue)
      setPendingQueue(nextQueue)
      showToast({
        title: 'NOT SENT YET, call 112',
        description: `Saved offline with duplicate-safe ID (${nextQueue.length} waiting).`,
        tone: 'error',
        duration: 6000,
      })
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      queueOfflineDraft()
      return
    }

    setSubmitting(true)
    try {
      const created = await createSos(payload)
      if (!created?.id) throw new Error('Backend did not confirm SOS creation.')
      clearSavedDraft()
      setDraftRestored(false)
      setClientRequestId(generateClientRequestId())
      rememberSubmittedSosId(created.id)
      navigate(`/track/${created.id}`, { state: { justSubmitted: true } })
    } catch {
      queueOfflineDraft()
    } finally {
      setSubmitting(false)
    }
  }

  function handleDiscardDraft() {
    clearSavedDraft()
    setDraftRestored(false)
    setStep(1)
    setLat(KOLKATA_CENTER.lat)
    setLng(KOLKATA_CENTER.lng)
    setCategory('rescue')
    setPeople(1)
    setVulnerabilities({
      elderlyOrChildren: false,
      medicalUrgency: false,
      trappedByWater: false,
      noFoodOrWater: false,
    })
    setMessage('')
    setClientRequestId(generateClientRequestId())
    showToast({ title: 'Draft discarded', description: 'Started a fresh SOS form.', tone: 'info' })
  }

  function handleClearQueue() {
    savePendingSosQueue([])
    setPendingQueue([])
    setConfirmClearQueue(false)
    showToast({ title: 'Offline queue cleared', description: 'Removed unsent local drafts.', tone: 'info' })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      {pendingQueue.length > 0 && (
        <div role="alert" className="space-y-3 rounded-lg border-2 border-red-700 bg-red-50 p-4 text-red-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <p className="text-base font-extrabold">
                NOT SENT YET, call{' '}
                <a href="tel:112" className="underline underline-offset-2">
                  112
                </a>
              </p>
            </div>
            <Badge variant="danger">{pendingQueue.length} queued offline</Badge>
          </div>
          <p className="text-xs text-red-900">
            Saved on this device only — <strong>not delivered to emergency services</strong>. Will retry automatically when online.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="primary" size="sm" onClick={retryPendingQueue} loading={submitting}>
              Retry Sending All ({pendingQueue.length})
            </Button>
            <a
              href="tel:112"
              className="inline-flex min-h-9 items-center rounded-md border border-red-700 bg-white px-3 py-1.5 text-xs font-bold text-red-800 hover:bg-red-100"
            >
              Call 112 Now
            </a>
            <Button type="button" variant="secondary" size="sm" onClick={() => setConfirmClearQueue(true)}>
              Clear Queue
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <PageHeader
          eyebrow="Emergency Intake"
          title="Send Emergency SOS"
          badges={
            <>
              <Badge variant="danger">Priority Intake</Badge>
              <Badge variant={isOnline ? 'live' : 'demo'}>
                {isOnline ? (
                  <span className="inline-flex items-center gap-1">
                    <Wifi className="h-3 w-3" aria-hidden="true" /> Online
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <WifiOff className="h-3 w-3" aria-hidden="true" /> Offline — Draft Mode
                  </span>
                )}
              </Badge>
            </>
          }
          description={`Step ${step} of 4 · Draft auto-saved locally with duplicate-safe key (${clientRequestId.slice(0, 12)}…)`}
        />

        {draftRestored && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
          >
            <span>
              <strong>Saved draft restored — NOT SENT YET.</strong> It has not reached the backend until you submit and receive a tracking ID.
            </span>
            <Button type="button" size="sm" variant="secondary" onClick={handleDiscardDraft}>
              Discard draft
            </Button>
          </div>
        )}

        <ol className="grid grid-cols-4 gap-2" aria-label="SOS form steps">
          {WIZARD_STEPS.map((item) => {
            const active = item.id === step
            const completed = item.id < step
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  onClick={() => goToStep(item.id)}
                  className={`flex min-h-12 w-full cursor-pointer flex-col justify-between rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-red-700 bg-red-50 text-red-950 ring-1 ring-red-700'
                      : completed
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center justify-between font-mono text-[11px] font-bold">
                    <span>0{item.id}</span>
                    {completed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />}
                  </span>
                  <span className="truncate text-xs font-semibold">{item.title}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      <form onSubmit={handleSubmit}>
        <Card className="space-y-5 p-5 sm:p-6">
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-950">1. Confirm your location</h2>
                  <p className="mt-0.5 text-xs text-slate-700" role="status" aria-live="polite">
                    {locationNote}
                  </p>
                </div>
                <Button type="button" variant="navy" size="sm" onClick={handleUseMyLocation}>
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                  Use my location
                </Button>
              </div>

              <LeafletMap
                center={[lat, lng]}
                zoom={13}
                heightClass="h-64"
                pickerMode
                ariaLabel="Interactive map to pick your SOS pin location"
                selectedPin={{ lat, lng }}
                onPickLocation={(nextLat, nextLng) => {
                  setLat(nextLat)
                  setLng(nextLng)
                  setLocationNote('Manual map pin updated.')
                }}
              />

              <div className="grid grid-cols-2 gap-3">
                <Field id="sos-lat" label="Latitude">
                  <input
                    id="sos-lat"
                    type="number"
                    step="0.00001"
                    value={lat}
                    onChange={(e) => setLat(Number(e.target.value) || 0)}
                    className={`${inputClassLight} font-mono`}
                  />
                </Field>
                <Field id="sos-lng" label="Longitude">
                  <input
                    id="sos-lng"
                    type="number"
                    step="0.00001"
                    value={lng}
                    onChange={(e) => setLng(Number(e.target.value) || 0)}
                    className={`${inputClassLight} font-mono`}
                  />
                </Field>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-slate-950">2. Situation and people affected</h2>
                <p className="text-xs text-slate-700">Choose the main emergency type and any urgent risks.</p>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-slate-900">Emergency category</legend>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {EMERGENCY_CATEGORIES.map((cat) => {
                    const selected = category === cat.id
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setCategory(cat.id)}
                        className={`min-h-14 cursor-pointer rounded-lg border p-3 text-left transition-colors ${
                          selected
                            ? 'border-red-700 bg-red-50 ring-1 ring-red-700'
                            : 'border-slate-300 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-sm font-bold text-slate-950">{cat.label}</p>
                        <p className="mt-0.5 text-xs text-slate-700">{cat.description}</p>
                      </button>
                    )
                  })}
                </div>
              </fieldset>

              <div>
                <label htmlFor="sos-people" className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Users className="h-4 w-4 text-slate-700" aria-hidden="true" /> Number of people affected
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Decrease number of people"
                    onClick={() => setPeople((p) => Math.max(1, p - 1))}
                    className="inline-flex h-11 w-12 cursor-pointer items-center justify-center rounded-md border border-slate-500 bg-white text-lg font-bold text-slate-900 hover:bg-slate-100"
                  >
                    −
                  </button>
                  <input
                    id="sos-people"
                    type="number"
                    min={1}
                    value={people}
                    onChange={(e) => setPeople(Math.max(1, Number(e.target.value) || 1))}
                    className="h-11 w-full rounded-md border border-slate-500 bg-white text-center text-base font-bold tabular-nums text-slate-950"
                  />
                  <button
                    type="button"
                    aria-label="Increase number of people"
                    onClick={() => setPeople((p) => p + 1)}
                    className="inline-flex h-11 w-12 cursor-pointer items-center justify-center rounded-md border border-slate-500 bg-white text-lg font-bold text-slate-900 hover:bg-slate-100"
                  >
                    +
                  </button>
                </div>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-slate-900">Vulnerability indicators (optional)</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { key: 'trappedByWater', label: 'Trapped by rising water' },
                    { key: 'medicalUrgency', label: 'Medical danger or injury' },
                    { key: 'elderlyOrChildren', label: 'Children or elderly present' },
                    { key: 'noFoodOrWater', label: 'No drinking water or food' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-slate-300 bg-[#f5f7fa] px-3 py-2 text-sm text-slate-900 hover:bg-slate-100"
                    >
                      <input
                        type="checkbox"
                        checked={vulnerabilities[item.key]}
                        onChange={(e) =>
                          setVulnerabilities((prev) => ({ ...prev, [item.key]: e.target.checked }))
                        }
                        className="h-4 w-4 shrink-0 accent-red-700"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-950">3. Describe what happened</h2>
                <p className="text-xs text-slate-700">
                  Speak in Bengali, Hindi, or English, or type directly. You can edit the transcript before sending.
                </p>
              </div>

              <div className="space-y-2.5 rounded-lg border border-slate-300 bg-[#f5f7fa] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="voice-lang" className="text-xs font-semibold text-slate-800">
                    Voice language
                  </label>
                  <select
                    id="voice-lang"
                    value={voiceLang}
                    onChange={(e) => handleLanguageChange(e.target.value)}
                    disabled={!voiceSupported || isListening}
                    className="min-h-9 rounded-md border border-slate-500 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
                  >
                    {VOICE_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                {voiceSupported ? (
                  <Button
                    type="button"
                    variant={isListening ? 'amber' : 'navy'}
                    className="w-full"
                    onClick={handleToggleVoice}
                  >
                    {isListening ? <MicOff className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
                    {isListening ? 'Stop Microphone (Listening...)' : 'Speak Emergency Message'}
                  </Button>
                ) : (
                  <p className="text-xs text-slate-700">
                    Voice input is unavailable in this browser. Please type your message below.
                  </p>
                )}

                {voiceError && (
                  <p role="alert" className="text-xs font-semibold text-red-800">
                    {voiceError}
                  </p>
                )}
              </div>

              <Field
                id="sos-message"
                label="Emergency message (edit transcript before sending)"
                hint="Include landmark, floor level, and urgent medical needs if known."
              >
                <textarea
                  id="sos-message"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Example: Water reached first floor near Howrah Ward 12. 4 people including grandfather need boat rescue."
                  className={inputClassLight}
                />
              </Field>

              <div className="space-y-2 rounded-lg border border-dashed border-slate-500 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <Camera className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    Optional photo (local preview only — not uploaded)
                  </span>
                  <label className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-slate-500 bg-white px-3 py-1 text-xs font-semibold text-slate-900 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-600 hover:bg-slate-100">
                    Choose Photo
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAttachmentChange} className="sr-only" />
                  </label>
                </div>
                {attachment && (
                  <div className="flex items-center justify-between gap-3 pt-2">
                    <div className="flex items-center gap-3">
                      <img
                        src={attachment.previewUrl}
                        alt={`Local preview of ${attachment.name}`}
                        className="h-14 w-14 rounded-md border border-slate-300 object-cover"
                      />
                      <div className="text-xs text-slate-700">
                        <p className="font-semibold text-slate-900">{attachment.name}</p>
                        <p>{attachment.sizeKb} KB · Local preview only; filename noted in message</p>
                      </div>
                    </div>
                    <Button type="button" size="sm" variant="ghost" aria-label="Remove attached photo" onClick={clearAttachment}>
                      <Trash2 className="h-4 w-4 text-red-700" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-950">4. Review and submit SOS</h2>
                <p className="text-xs text-slate-700">
                  Prototype intake saved to ReliefGrid backend. A human dispatcher must approve any rescue team assignment.
                </p>
              </div>

              <dl className="space-y-2.5 rounded-lg border border-slate-300 bg-[#f5f7fa] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <MapPin className="h-3.5 w-3.5 text-red-700" aria-hidden="true" /> Coordinates
                  </dt>
                  <dd className="font-mono font-semibold text-slate-950">{formatCoords(lat, lng)}</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="font-semibold text-slate-700">Category & People</dt>
                  <dd className="font-semibold text-slate-950">
                    {formatCategoryLabel(category)} · {people} {people === 1 ? 'person' : 'people'}
                  </dd>
                </div>
                <div className="border-t border-slate-300 pt-2.5">
                  <dt className="mb-1 font-semibold text-slate-700">Message submitted to prototype backend</dt>
                  <dd className="rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-950">
                    {buildFullMessage() || 'No message entered yet.'}
                  </dd>
                </div>
              </dl>

              <Button type="submit" size="lg" variant="primary" loading={submitting} className="w-full py-4 text-base font-extrabold">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                {submitting ? 'Sending SOS...' : 'SEND SOS NOW'}
              </Button>
            </div>
          )}

          {formError && (
            <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-between border-t border-slate-200 pt-4">
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
            {step < 4 ? (
              <Button type="button" variant="navy" size="md" onClick={() => goToStep(step + 1)}>
                Continue
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <span className="text-xs font-medium text-slate-600">Ready to submit</span>
            )}
          </div>
        </Card>
      </form>

      <ConfirmDialog
        open={confirmClearQueue}
        onClose={() => setConfirmClearQueue(false)}
        onConfirm={handleClearQueue}
        title="Clear offline SOS queue?"
        description={`This will permanently remove ${pendingQueue.length} unsent SOS draft(s) from this browser.`}
        confirmLabel="Clear drafts"
      />
    </div>
  )
}
