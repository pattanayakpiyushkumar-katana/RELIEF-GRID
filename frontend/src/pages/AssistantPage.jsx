import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Languages,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Send,
  ShieldAlert,
} from 'lucide-react'
import LeafletMap from '../components/LeafletMap'
import { Badge, Button, Card, Field, PageHeader, PriorityBadge, inputClassLight, useToast } from '../components/ui'
import { EMERGENCY_CATEGORIES, KOLKATA_CENTER } from '../data/demoData'
import {
  createSos,
  loadStorageJson,
  previewAiTriage,
  rememberSubmittedSosId,
  saveStorageJson,
  STORAGE_KEYS,
} from '../lib/api'
import { formatCoords } from '../lib/utils'

const VOICE_LANGUAGES = [
  { code: 'en-IN', pref: 'en', label: 'English' },
  { code: 'bn-IN', pref: 'bn', label: 'Bengali (বাংলা)' },
  { code: 'hi-IN', pref: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'or-IN', pref: 'or', label: 'Odia (ଓଡ଼ିଆ)' },
  { code: 'ta-IN', pref: 'ta', label: 'Tamil (தமிழ்)' },
]

const SAMPLE_PROMPTS = [
  {
    label: 'English Example',
    text: 'There is water entering our house. Four people are trapped, including my grandmother. We are near a school in Kolkata.',
  },
  {
    label: 'বাংলা Example',
    text: 'আমাদের বাড়িতে কোমর সমান জল, ৩ জন আটকে আছি, খাবার ও জল নেই।',
  },
  {
    label: 'हिन्दी Example',
    text: 'बाढ़ का पानी बढ़ रहा है, 5 लोग छत पर फंसे हैं और दादाजी को सांस लेने में दिक्कत है।',
  },
  {
    label: 'ଓଡ଼ିଆ Example',
    text: 'ଆମ ଘରେ ପାଣି ପଶିଯାଇଛି। 4 ଜଣ ଫସି ଅଛୁ, ଜେଜେମା ଅଛନ୍ତି ଏବଂ ପିଇବା ପାଣି ନାହିଁ।',
  },
  {
    label: 'தமிழ் Example',
    text: 'எங்கள் வீட்டிற்குள் வெள்ளத் தண்ணீர் புகுந்துள்ளது. 4 பேர் சிக்கியுள்ளோம், பாட்டிக்கு மூச்சு விட சிரமமாக உள்ளது.',
  },
]

function computeScoreFromDraft(draft) {
  let score = 0
  const reasons = []
  if (draft.medical_danger) { score += 40; reasons.push('medical_danger (+40)') }
  if (draft.trapped) { score += 30; reasons.push('trapped (+30)') }
  if (draft.children_or_elderly) { score += 15; reasons.push('children_or_elderly (+15)') }
  if (draft.no_water_or_food) { score += 10; reasons.push('no_water_or_food (+10)') }
  if (Number(draft.people_count) > 3) { score += 5; reasons.push('more_than_3_people (+5)') }
  const priority = score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low'
  return { score, priority, reasons }
}

function buildOfflineFallback(message, people) {
  const lower = message.toLowerCase()
  const trapped = /trap|stuck|roof|entering our house|waist|আটকে|ছাদ|জল|फंसे|छत|ଫସି|ଛାତ|ପାଣି ପଶ|சிக்கி|மாடி|வெள்ளம்/.test(lower)
  const medical = /medical|injur|breath|doctor|sick|অসুস্থ|শ্বাস|चोट|सांस|ଅସୁସ୍ଥ|ନିଶ୍ୱାସ|ଡାକ୍ତର|மூச்சு|காயம்|மருத்துவ/.test(lower)
  const elderlyOrChild = /elder|grandmother|grandfather|child|baby|বাচ্চা|বৃদ্ধ|दादा|दादी|बच्च|ଜେଜେମା|ବୃଦ୍ଧ|ପିଲା|பாட்டி|தாத்தா|முதியவர்|குழந்தை/.test(lower)
  const noWater = /no water|no food|hungry|thirst|খাবার নেই|জল নেই|পানি নেই|पानी नहीं|खाना नहीं|ପାଣି ନାହିଁ|ଖାଦ୍ୟ ନାହିଁ|தண்ணீர் இல்லை|உணவு இல்லை/.test(lower)

  const draft = {
    translation: message,
    summary: message.slice(0, 120),
    category: medical ? 'medical' : trapped ? 'rescue' : noWater ? 'food_water' : 'other',
    people_count: people,
    medical_danger: medical,
    trapped,
    children_or_elderly: elderlyOrChild,
    no_water_or_food: noWater,
    vulnerability_notes: elderlyOrChild ? ['Children or elderly mentioned (keyword match)'] : [],
    location_text: null,
    location_needs_confirmation: true,
    urgency_recommendation: medical && trapped ? 'high' : trapped || medical ? 'medium' : 'low',
    confidence_level: 'low',
    explanation: 'Backend is unreachable — transparent client keyword fallback generated. Verify all fields manually.',
    missing_information: ['Exact GPS pin or verified address', 'Landmark / floor number'],
  }
  const scored = computeScoreFromDraft(draft)
  return {
    engine: 'offline-fallback',
    needs_manual_review: true,
    originalMessage: message,
    draft,
    ...scored,
    similar_reports: [],
    ai_estimate_notice: 'Offline fallback estimate — NOT connected to Gemini or live emergency services.',
  }
}

export default function AssistantPage() {
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [lang, setLang] = useState(() => {
    const saved = loadStorageJson(STORAGE_KEYS.PREF_LANG, 'en')
    return VOICE_LANGUAGES.find((item) => item.pref === saved)?.code || 'en-IN'
  })
  const [input, setInput] = useState('')
  const [people, setPeople] = useState(4)
  const [lat, setLat] = useState(KOLKATA_CENTER.lat)
  const [lng, setLng] = useState(KOLKATA_CENTER.lng)
  const [locationConfirmedByUser, setLocationConfirmedByUser] = useState(false)
  const [showMapPicker, setShowMapPicker] = useState(false)
  const [locationNote, setLocationNote] = useState('Unverified default — use GPS or pick a map pin to confirm.')

  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Describe your flood emergency in English, Bengali, Hindi, Odia, or Tamil. I will extract an editable AI estimate, flag missing information and possible duplicates, and wait for your confirmation before submitting.',
    },
  ])
  const [preview, setPreview] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null
  const [listening, setListening] = useState(false)
  const recRef = useRef(null)

  function handleLangChange(code) {
    setLang(code)
    const entry = VOICE_LANGUAGES.find((item) => item.code === code)
    if (entry) saveStorageJson(STORAGE_KEYS.PREF_LANG, entry.pref)
  }

  function handleUseGps() {
    if (!navigator.geolocation) {
      setLocationNote('GPS unavailable — open the map picker to place your pin.')
      return
    }
    setLocationNote('Requesting GPS location...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(5)))
        setLng(Number(pos.coords.longitude.toFixed(5)))
        setLocationConfirmedByUser(true)
        setLocationNote('GPS pin captured by browser. Please verify on map if unsure.')
        showToast({ title: 'GPS captured', description: 'SOS pin updated.', tone: 'success' })
      },
      () => setLocationNote('GPS permission denied — open the map picker to place a pin manually.'),
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  function toggleVoice() {
    if (!SpeechRecognition) return
    if (listening && recRef.current) {
      recRef.current.stop()
      setListening(false)
      return
    }
    const rec = new SpeechRecognition()
    rec.lang = lang
    rec.interimResults = false
    rec.onstart = () => setListening(true)
    rec.onresult = (e) => {
      const text = Array.from(e.results).map((r) => r[0]?.transcript || '').join(' ').trim()
      if (text) setInput((prev) => (prev ? `${prev} ${text}` : text))
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    recRef.current = rec
    rec.start()
  }

  function updateDraft(patch) {
    setPreview((prev) => {
      if (!prev) return prev
      const nextDraft = { ...prev.draft, ...patch }
      const scored = computeScoreFromDraft(nextDraft)
      return { ...prev, draft: nextDraft, ...scored }
    })
  }

  async function analyzeText(textToAnalyze) {
    const clean = textToAnalyze.trim()
    if (!clean) {
      setError('Type or speak your emergency message before analyzing.')
      return
    }
    setError('')
    setConfirmed(false)
    setMessages((prev) => [...prev, { role: 'user', text: clean }])
    setInput('')
    setAnalyzing(true)

    try {
      const res = await previewAiTriage(clean, people)
      const facts = res.facts || {}
      const draft = {
        translation: res.translation || clean,
        summary: res.summary || res.translation || clean.slice(0, 120),
        category: res.category || 'other',
        people_count: facts.people_count ?? people,
        medical_danger: Boolean(facts.medical_danger),
        trapped: Boolean(facts.trapped),
        children_or_elderly: Boolean(facts.children_or_elderly),
        no_water_or_food: Boolean(facts.no_water_or_food),
        vulnerability_notes: facts.vulnerability_notes || [],
        location_text: facts.location_text || null,
        location_needs_confirmation: true,
        urgency_recommendation: facts.urgency_recommendation || res.priority,
        confidence_level: facts.confidence_level || (res.available ? 'medium' : 'low'),
        explanation: facts.explanation || res.ai_estimate_notice,
        missing_information: facts.missing_information || [],
      }

      setPreview({
        engine: res.engine || (res.available ? 'gemini' : 'rule-based-fallback'),
        needs_manual_review: Boolean(res.needs_manual_review),
        originalMessage: clean,
        draft,
        score: res.score,
        priority: res.priority,
        reasons: res.reasons || [],
        similar_reports: res.similar_reports || [],
        ai_estimate_notice:
          res.ai_estimate_notice ||
          (res.available
            ? 'AI-generated estimate via Gemini — verify all facts.'
            : 'Transparent Python rule-based fallback — verify all facts.'),
      })

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            res.engine === 'gemini'
              ? `Gemini structured estimate ready (${res.priority.toUpperCase()} urgency, confidence: ${draft.confidence_level}). Review and edit the fields on the right, confirm your location, and submit only when accurate.`
              : 'Gemini was unavailable, so transparent Python keyword rules produced this fallback estimate. A human must review every field before submitting.',
        },
      ])
    } catch {
      setPreview(buildOfflineFallback(clean, people))
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Backend unreachable — showing offline keyword fallback estimate.' },
      ])
    } finally {
      setAnalyzing(false)
    }
  }

  async function handleConfirmSubmit() {
    if (!preview || !confirmed) return
    setSubmitting(true)
    setError('')
    const editedSummary = preview.draft.summary?.trim() || preview.draft.translation?.trim() || preview.originalMessage
    const flags = []
    if (preview.draft.medical_danger) flags.push('Medical danger')
    if (preview.draft.trapped) flags.push('Trapped')
    if (preview.draft.children_or_elderly) flags.push('Children or elderly')
    if (preview.draft.no_water_or_food) flags.push('No water or food')

    const finalMessage = `${preview.originalMessage} | User-confirmed summary: ${editedSummary}${
      flags.length ? ` [${flags.join(', ')}]` : ''
    }${locationConfirmedByUser ? ' [Pin confirmed]' : ' [Location unconfirmed]'}`

    try {
      const created = await createSos({
        message: finalMessage,
        lat: Number(lat),
        lng: Number(lng),
        people: Math.max(1, Number(preview.draft.people_count) || 1),
        category: preview.draft.category || 'other',
      })
      rememberSubmittedSosId(created.id)
      navigate(`/track/${created.id}`, { state: { justSubmitted: true } })
    } catch (err) {
      setError(`NOT SENT YET (${err.message}). If urgent, call 112 or submit via /sos offline queue.`)
      showToast({ title: 'NOT SENT YET, call 112', description: 'Could not reach backend.', tone: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <PageHeader
        title="AI Emergency Triage Assistant"
        description="Structured extraction in English, Bengali, Hindi, Odia, and Tamil. AI outputs are estimates for human review — never verified facts or automatic dispatch."
        actions={
          <div className="flex items-center gap-2">
            <Languages className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <label htmlFor="assistant-lang" className="text-xs font-semibold text-slate-800">
              Language
            </label>
            <select
              id="assistant-lang"
              value={lang}
              onChange={(e) => handleLangChange(e.target.value)}
              className="min-h-9 rounded-md border border-slate-500 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
            >
              {VOICE_LANGUAGES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Conversation Panel */}
        <Card className="flex flex-col justify-between p-4 lg:col-span-3">
          <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1" role="log" aria-live="polite">
            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white" aria-hidden="true">
                    <Bot className="h-4 w-4" />
                  </span>
                )}
                <div
                  className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-red-700 text-white'
                      : 'border border-slate-300 bg-[#f5f7fa] text-slate-900'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            {analyzing && (
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Extracting structured emergency details...
              </div>
            )}
          </div>

          <div className="mt-4 space-y-3 border-t border-slate-300 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-700">Try sample:</span>
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setInput(sample.text)}
                  className="min-h-8 cursor-pointer rounded-md border border-slate-400 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                analyzeText(input)
              }}
              className="flex flex-wrap items-end gap-2"
            >
              <div className="w-20">
                <label htmlFor="assistant-people" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  People
                </label>
                <input
                  id="assistant-people"
                  type="number"
                  min={1}
                  value={people}
                  onChange={(e) => setPeople(Math.max(1, Number(e.target.value) || 1))}
                  className={`${inputClassLight} text-center font-bold tabular-nums`}
                />
              </div>

              <div className="min-w-[180px] flex-1">
                <label htmlFor="assistant-input" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Emergency message
                </label>
                <input
                  id="assistant-input"
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type or speak in English, Bengali, Hindi, Odia, or Tamil..."
                  className={inputClassLight}
                />
              </div>

              {SpeechRecognition && (
                <Button
                  type="button"
                  variant={listening ? 'amber' : 'secondary'}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  aria-pressed={listening}
                  onClick={toggleVoice}
                >
                  {listening ? <MicOff className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
                </Button>
              )}
              <Button type="submit" variant="navy" loading={analyzing}>
                <Send className="h-4 w-4" aria-hidden="true" />
                Analyze
              </Button>
            </form>
            {error && (
              <p role="alert" className="text-xs font-semibold text-red-800">
                {error}
              </p>
            )}
          </div>
        </Card>

        {/* Editable Structured Preview */}
        <Card className="flex flex-col justify-between space-y-4 p-5 lg:col-span-2">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-950">Editable AI Estimate</h2>
              {preview && (
                <Badge variant={preview.engine === 'gemini' ? 'live' : 'demo'}>
                  {preview.engine === 'gemini' ? 'Gemini Estimate' : 'Rule Fallback'}
                </Badge>
              )}
            </div>

            {!preview ? (
              <p className="mt-5 rounded-lg border border-dashed border-slate-400 p-5 text-center text-xs text-slate-700">
                Send a message to inspect AI-generated estimates, missing info, duplicate warnings, and editable fields before submitting.
              </p>
            ) : (
              <div className="mt-4 space-y-3 text-xs">
                {/* Duplicate Similarity Warning */}
                {preview.similar_reports?.length > 0 && (
                  <div role="alert" className="rounded-md border border-amber-400 bg-amber-50 p-2.5 text-amber-950">
                    <p className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                      Possible duplicate ({preview.similar_reports[0].similarity_pct}% wording match)
                    </p>
                    <p className="mt-0.5 text-[11px]">
                      A recent {preview.similar_reports[0].category} request ({preview.similar_reports[0].status}) has similar phrasing. Confirm this is a separate emergency before submitting.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-300 bg-[#f5f7fa] p-3">
                  <div>
                    <p className="font-semibold text-slate-800">Urgency (Python score)</p>
                    <p className="text-[11px] text-slate-600">
                      AI estimate: <strong>{preview.draft.urgency_recommendation || 'unspecified'}</strong> · Confidence:{' '}
                      <strong>{preview.draft.confidence_level || 'unknown'}</strong> (model estimate)
                    </p>
                  </div>
                  <PriorityBadge priority={preview.priority} score={preview.score} />
                </div>

                {preview.draft.explanation && (
                  <div className="rounded-md border border-sky-300 bg-sky-50 p-2.5 text-sky-950">
                    <p className="font-bold">AI Explanation (unverified estimate)</p>
                    <p className="mt-0.5">{preview.draft.explanation}</p>
                  </div>
                )}

                <Field id="edit-summary" label="Description / summary (editable)">
                  <textarea
                    id="edit-summary"
                    rows={2}
                    value={preview.draft.summary}
                    onChange={(e) => updateDraft({ summary: e.target.value })}
                    className={inputClassLight}
                  />
                </Field>

                <div className="grid grid-cols-2 gap-2">
                  <Field id="edit-category" label="Category">
                    <select
                      id="edit-category"
                      value={preview.draft.category}
                      onChange={(e) => updateDraft({ category: e.target.value })}
                      className={inputClassLight}
                    >
                      {EMERGENCY_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="edit-people" label="People affected">
                    <input
                      id="edit-people"
                      type="number"
                      min={1}
                      value={preview.draft.people_count}
                      onChange={(e) => updateDraft({ people_count: Math.max(1, Number(e.target.value) || 1) })}
                      className={`${inputClassLight} tabular-nums`}
                    />
                  </Field>
                </div>

                <fieldset className="space-y-1.5">
                  <legend className="text-xs font-semibold text-slate-800">Vulnerability & risk flags</legend>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { key: 'medical_danger', label: 'Medical danger' },
                      { key: 'trapped', label: 'Trapped' },
                      { key: 'children_or_elderly', label: 'Children / elderly' },
                      { key: 'no_water_or_food', label: 'No water / food' },
                    ].map((flag) => (
                      <label key={flag.key} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-[#f5f7fa] px-2.5">
                        <input
                          type="checkbox"
                          checked={Boolean(preview.draft[flag.key])}
                          onChange={(e) => updateDraft({ [flag.key]: e.target.checked })}
                          className="accent-red-700"
                        />
                        <span>{flag.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {/* Location never invented */}
                <div className="space-y-2 rounded-md border border-slate-300 bg-[#f5f7fa] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1 font-semibold text-slate-900">
                      <MapPin className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                      {locationConfirmedByUser ? `Pin: ${formatCoords(lat, lng)}` : 'Location: Needs confirmation'}
                    </span>
                    <div className="flex gap-1.5">
                      <Button type="button" size="sm" variant="secondary" onClick={handleUseGps}>
                        <Navigation className="h-3 w-3" aria-hidden="true" /> GPS
                      </Button>
                      <Button type="button" size="sm" variant="secondary" onClick={() => setShowMapPicker((v) => !v)}>
                        {showMapPicker ? 'Hide Map' : 'Pick Pin'}
                      </Button>
                    </div>
                  </div>
                  {preview.draft.location_text && (
                    <p className="text-[11px] text-slate-800">
                      Mentioned in text: <strong>"{preview.draft.location_text}"</strong> (no GPS inferred)
                    </p>
                  )}
                  <p className="text-[11px] text-slate-600">{locationNote}</p>
                  {showMapPicker && (
                    <LeafletMap
                      center={[lat, lng]}
                      zoom={12}
                      heightClass="h-44"
                      pickerMode
                      ariaLabel="Select SOS pin location"
                      selectedPin={{ lat, lng }}
                      onPickLocation={(nLat, nLng) => {
                        setLat(nLat)
                        setLng(nLng)
                        setLocationConfirmedByUser(true)
                        setLocationNote('Manual pin selected by user.')
                      }}
                    />
                  )}
                </div>

                {/* Uncertainty & Missing Info */}
                <div className="rounded-md border border-amber-400 bg-amber-50 p-2.5 text-amber-950">
                  <p className="flex items-center gap-1.5 font-bold">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Estimate notice & missing details
                  </p>
                  <p className="mt-1">{preview.ai_estimate_notice}</p>
                  {preview.draft.missing_information?.length > 0 && (
                    <p className="mt-1">
                      <strong>Missing:</strong> {preview.draft.missing_information.join(', ')}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {preview && (
            <div className="space-y-3 border-t border-slate-300 pt-3">
              <label className="flex min-h-10 cursor-pointer items-start gap-2.5 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-red-700"
                />
                <span>I confirm these edited details are accurate and want to queue this SOS for human dispatcher review.</span>
              </label>
              <Button
                type="button"
                variant="primary"
                size="lg"
                className="w-full"
                onClick={handleConfirmSubmit}
                disabled={!confirmed}
                loading={submitting}
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Submitting SOS...' : 'Confirm & Submit SOS'}
              </Button>
              <p className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                AI never dispatches teams or changes operational statuses.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
