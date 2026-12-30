import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  MapPin,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react'
import { Badge, Button, Tabs } from '../components/ui'
import { PREPAREDNESS_GUIDES } from '../data/demoData'

const CAPABILITIES = [
  {
    icon: Bot,
    title: 'Bengali, Hindi & English AI triage',
    detail: 'Voice or text SOS messages are translated into structured rescue facts. Uncertain fields stay blank instead of being guessed.',
  },
  {
    icon: WifiOff,
    title: 'Offline-resilient SOS queue',
    detail: 'If mobile signal fails, the request stays saved on the device, prompts the user to call 112, and retries automatically once back online.',
  },
  {
    icon: ShieldCheck,
    title: 'Dispatcher-approved assignments',
    detail: 'Rule-based priority scoring sorts incoming alerts, while a human dispatcher approves every rescue team before dispatch.',
  },
  {
    icon: MapPin,
    title: 'Shelter & team map coordination',
    detail: 'OpenStreetMap layers pair SOS coordinates with nearby relief camp capacity and rescue team skills.',
  },
]

const WORKFLOW = [
  { num: '1', title: 'Citizen sends SOS', detail: 'Drop a pin or share GPS, enter people count, and speak or type what happened.' },
  { num: '2', title: 'AI extracts structured facts', detail: 'Identifies medical risk, trapped status, elderly/children, and missing landmarks.' },
  { num: '3', title: 'Dispatcher approves team', detail: 'Authority reviews priority reasons and confirms an available rescue unit.' },
  { num: '4', title: 'Live status & shelter view', detail: 'Citizen tracks milestones and sees nearest Kolkata relief shelters.' },
]

export default function LandingPage() {
  const [checkedPrep, setCheckedPrep] = useState({ 0: false, 1: false, 2: false })
  const [mapFocus, setMapFocus] = useState('all')

  const completedCount = Object.values(checkedPrep).filter(Boolean).length

  function togglePrep(index) {
    setCheckedPrep((prev) => ({ ...prev, [index]: !prev[index] }))
  }

  return (
    <div className="bg-[#f6f7f9] text-slate-900">
      {/* Editorial Hero Split — one primary action, quiet secondary paths */}
      <section className="border-b border-slate-300 bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 lg:grid-cols-12 lg:items-center lg:py-16">
          <div className="space-y-6 lg:col-span-6">
            <p className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
              Kolkata Flood Response Prototype
            </p>

            <div className="space-y-3">
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-5xl sm:leading-[1.08]">
                Every Request Matters. Every Response Counts.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-700">
                RELIEFGRID connects flood-affected citizens with dispatcher-approved rescue teams
                using Bengali, Hindi, and English voice SOS, offline queuing, and live shelter mapping.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link to="/sos">
                <Button size="lg" variant="primary">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                  Send Emergency SOS
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link
                to="/citizen"
                className="inline-flex min-h-12 items-center px-3 text-sm font-semibold text-slate-800 underline underline-offset-4 hover:text-slate-950"
              >
                Open Citizen Hub
              </Link>
              <Link
                to="/dashboard"
                className="inline-flex min-h-12 items-center px-3 text-sm font-semibold text-slate-700 underline underline-offset-4 hover:text-slate-950"
              >
                Command Centre
              </Link>
            </div>

            <p className="flex items-center gap-2 text-xs text-slate-600">
              <PhoneCall className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
              <span>
                In immediate life-threatening danger, dial{' '}
                <a href="tel:112" className="font-bold text-red-800 underline underline-offset-2">
                  112
                </a>{' '}
                directly.
              </span>
            </p>
          </div>

          {/* Interactive Schematic Preview (distinct shapes, high-contrast labels) */}
          <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-4 text-slate-100 lg:col-span-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-200">
                  Kolkata Area Overview
                </span>
                <Badge variant="darkDemo">DEMO</Badge>
              </div>
              <Tabs
                dark
                ariaLabel="Map preview layer filter"
                active={mapFocus}
                onChange={setMapFocus}
                tabs={[
                  { id: 'all', label: 'All' },
                  { id: 'sos', label: 'SOS' },
                  { id: 'shelters', label: 'Shelters' },
                ]}
              />
            </div>

            <div className="overflow-hidden rounded-md border border-[#24324a] bg-[#0b1323]">
              <svg
                viewBox="0 0 520 290"
                className="h-60 w-full sm:h-72"
                role="img"
                aria-label="Schematic preview of Howrah, Salt Lake, Park Circus, and Behala showing sample SOS alerts, rescue team route, and shelters"
              >
                <defs>
                  <pattern id="rg-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e2d47" strokeWidth="0.8" />
                  </pattern>
                </defs>
                <rect width="520" height="290" fill="url(#rg-grid)" />

                {/* Hooghly river band */}
                <path
                  d="M 110 0 C 135 76, 96 152, 146 290"
                  fill="none"
                  stroke="#0284c7"
                  strokeOpacity="0.28"
                  strokeWidth="26"
                />
                <path
                  d="M 110 0 C 135 76, 96 152, 146 290"
                  fill="none"
                  stroke="#38bdf8"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                />

                {/* Proposed boat dispatch line */}
                {mapFocus === 'all' && (
                  <path
                    d="M 358 96 Q 262 114 182 138"
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="2"
                    strokeDasharray="6 5"
                  />
                )}

                {/* High-contrast zone labels (>= 4.5:1 on #0b1323) */}
                <text x="48" y="88" fill="#cbd5e1" fontSize="11" fontWeight="600">Howrah</text>
                <text x="358" y="68" fill="#cbd5e1" fontSize="11" fontWeight="600">Salt Lake</text>
                <text x="234" y="190" fill="#cbd5e1" fontSize="11" fontWeight="600">Park Circus</text>
                <text x="190" y="256" fill="#cbd5e1" fontSize="11" fontWeight="600">Behala</text>

                {/* SOS diamond markers (matches LeafletMap shape language) */}
                {(mapFocus === 'all' || mapFocus === 'sos') && (
                  <g>
                    <g transform="translate(182 138) rotate(45)">
                      <rect x="-10" y="-10" width="20" height="20" rx="3" fill="#dc2626" stroke="#ffffff" strokeWidth="2" />
                    </g>
                    <text x="182" y="142" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="800">!</text>
                    <text x="200" y="135" fill="#fecaca" fontSize="11" fontWeight="700">SOS High (DEMO)</text>

                    <g transform="translate(216 226) rotate(45)">
                      <rect x="-8" y="-8" width="16" height="16" rx="2.5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
                    </g>
                    <text x="216" y="230" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800">M</text>
                  </g>
                )}

                {/* Shelter square markers */}
                {(mapFocus === 'all' || mapFocus === 'shelters') && (
                  <g>
                    <rect x="372" y="102" width="18" height="18" rx="4" fill="#047857" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="381" y="115" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="800">S</text>
                    <text x="398" y="115" fill="#a7f3d0" fontSize="11" fontWeight="600">Salt Lake Camp</text>

                    <rect x="266" y="154" width="18" height="18" rx="4" fill="#047857" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="275" y="167" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="800">S</text>
                    <text x="291" y="167" fill="#a7f3d0" fontSize="11" fontWeight="600">Park Circus Hall</text>
                  </g>
                )}

                {/* Team circle marker */}
                <g>
                  <circle cx="358" cy="96" r="10" fill="#0369a1" stroke="#ffffff" strokeWidth="1.8" />
                  <text x="358" y="100" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="800">T</text>
                  <text x="288" y="88" fill="#bae6fd" fontSize="11" fontWeight="600">Boat Team</text>
                </g>
              </svg>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#24324a] bg-[#0f172a] px-3 py-2 text-xs text-slate-300">
                <span>Legend: Diamond = SOS · Square = Shelter · Circle = Team</span>
                <Link to="/map" className="font-semibold text-sky-300 underline underline-offset-2 hover:text-white">
                  Open live map
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities + Workflow side-by-side ledger (avoids identical card-grid fatigue) */}
      <section className="mx-auto grid max-w-7xl gap-10 px-4 py-14 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-red-800">Platform Capabilities</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-950">Built for stressed flood operations</h2>
          </div>

          <ul className="divide-y divide-slate-300 border-y border-slate-300 bg-white">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon
              return (
                <li key={cap.title} className="flex items-start gap-4 p-5">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-900">
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-950">{cap.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-700">{cap.detail}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-red-800">Dispatch Flow</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-950">How a request moves</h2>
          </div>

          <ol className="space-y-3">
            {WORKFLOW.map((step) => (
              <li
                key={step.num}
                className="flex items-start gap-3.5 rounded-lg border border-slate-300 bg-white p-4"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-bold text-white">
                  {step.num}
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-950">{step.title}</h3>
                  <p className="mt-0.5 text-sm text-slate-700">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>

          <Link
            to="/assistant"
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-red-800 underline underline-offset-4 hover:text-red-950"
          >
            Try the conversational AI triage assistant
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Emergency Preparedness Checklist */}
      <section className="border-t border-slate-300 bg-white py-12">
        <div className="mx-auto max-w-7xl space-y-5 px-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Preparedness Checklist
              </p>
              <h2 className="mt-1 text-2xl font-bold text-slate-950">Ready before water rises</h2>
            </div>
            <p className="text-xs font-semibold text-slate-700 tabular-nums" aria-live="polite">
              {completedCount} of {PREPAREDNESS_GUIDES.length} items checked
            </p>
          </div>

          <div className="divide-y divide-slate-300 rounded-lg border border-slate-300 bg-[#f6f7f9]">
            {PREPAREDNESS_GUIDES.map((guide, index) => {
              const done = Boolean(checkedPrep[index])
              const inputId = `prep-check-${index}`
              return (
                <label
                  key={guide.title}
                  htmlFor={inputId}
                  className="flex min-h-14 cursor-pointer items-start gap-3.5 p-4 transition-colors hover:bg-slate-100"
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={done}
                    onChange={() => togglePrep(index)}
                    className="mt-1 h-4 w-4 shrink-0 accent-emerald-700"
                  />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-sm font-bold ${done ? 'text-emerald-900 line-through' : 'text-slate-950'}`}>
                        {guide.title}
                      </span>
                      <Badge variant={done ? 'live' : 'neutral'}>{guide.tag}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{guide.summary}</p>
                  </div>
                  {done && <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />}
                </label>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}
