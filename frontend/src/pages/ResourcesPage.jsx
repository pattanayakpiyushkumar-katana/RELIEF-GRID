import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Package,
  Plus,
  RotateCcw,
  Search,
  Send,
  Truck,
  Warehouse,
} from 'lucide-react'
import AllocationModal from '../components/AllocationModal'
import { DistributionBarChart } from '../components/Charts'
import CommandGate from '../components/CommandGate'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  PageHeader,
  inputClassDark,
  useToast,
} from '../components/ui'
import {
  DEMO_INITIAL_DELIVERIES,
  DEMO_INITIAL_INVENTORY,
  DEMO_SANDBOX_TEAMS,
  DEMO_SHELTER_LIST,
  DEMO_WAREHOUSES,
  KOLKATA_CENTER,
} from '../data/demoData'
import {
  adjustResourceStock,
  allocateResourceStock,
  fetchNearbyShelters,
  fetchResourceHistory,
  fetchResources,
  getSavedDispatchPin,
  loadStorageJson,
  recommendResourceAllocation,
  saveStorageJson,
  setSavedDispatchPin,
  STORAGE_KEYS,
} from '../lib/api'
import { formatTimestamp, haversineKm, parseJsonSafe } from '../lib/utils'

const CORE_CATEGORIES = [
  { key: 'Food', label: 'Food' },
  { key: 'Drinking Water', label: 'Drinking Water' },
  { key: 'Medicine', label: 'Medicine' },
  { key: 'Blankets', label: 'Blankets' },
  { key: 'First-Aid Supplies', label: 'First-Aid Supplies' },
  { key: 'Other', label: 'Other Essentials' },
]

const SEVERITY_MULTIPLIER = { high: 1.5, medium: 1.2, low: 1.0 }

function categoryBucket(category) {
  const c = String(category || '').toLowerCase()
  if (c === 'food') return 'Food'
  if (c === 'drinking water') return 'Drinking Water'
  if (c === 'medicine') return 'Medicine'
  if (c === 'blankets') return 'Blankets'
  if (c === 'first-aid supplies') return 'First-Aid Supplies'
  return 'Other'
}

function getDemoRatio(itemName, category) {
  const n = String(itemName || '').toLowerCase()
  const c = String(category || '').toLowerCase()
  if (n.includes('water') && !n.includes('tablet')) return { ratio: 0.25, label: '1 x 10L water can per 4 people' }
  if (n.includes('tablet')) return { ratio: 0.1, label: '1 purification box per 10 people' }
  if (c.includes('food') || n.includes('ration')) return { ratio: 1.0, label: '1 ration pack per person' }
  if (c.includes('medicine') || n.includes('ors')) return { ratio: 0.5, label: '1 medicine/ORS pack per 2 people' }
  if (c.includes('blanket') || n.includes('blanket')) return { ratio: 1.0, label: '1 blanket per person' }
  if (c.includes('first-aid') || n.includes('trauma')) return { ratio: 0.125, label: '1 first-aid kit per 8 people' }
  if (n.includes('boat')) return { ratio: 0.1, label: '1 boat per 10 people' }
  if (n.includes('jacket')) return { ratio: 1.0, label: '1 life jacket per person' }
  if (n.includes('lantern')) return { ratio: 0.2, label: '1 solar lantern per 5 people' }
  return { ratio: 0.25, label: '1 unit per 4 people' }
}

function computeDemoRecommendation(item, peopleAffected, severity, shelter) {
  const { ratio, label } = getDemoRatio(item.item, item.category)
  const multiplier = SEVERITY_MULTIPLIER[severity] || 1.0
  const baseQty = Math.ceil(peopleAffected * ratio)
  const rawNeed = Math.max(1, Math.ceil(peopleAffected * ratio * multiplier))
  const recommended = Math.min(rawNeed, item.stock)
  const shortfall = Math.max(0, rawNeed - item.stock)

  const shelterOpen = shelter ? shelter.available_capacity ?? Math.max(0, shelter.capacity - shelter.occupancy) : null
  const capacityWarning =
    shelter && peopleAffected > shelterOpen
      ? `Warning: ${peopleAffected} affected exceeds ${shelterOpen} open spot(s) at ${shelter.name}.`
      : null

  const wh = DEMO_WAREHOUSES.find((w) => w.name === item.warehouse)
  let distanceKm = null
  let deliveryNote = 'Select a DEMO shelter to estimate hub-to-shelter distance.'
  if (wh && shelter) {
    distanceKm = haversineKm(wh.lat, wh.lng, shelter.lat, shelter.lng)
    deliveryNote =
      distanceKm > 8
        ? `DEMO hub is ${distanceKm} km away — allow extra transit time for waterlogged roads.`
        : `DEMO hub is ${distanceKm} km away (straight-line DEMO estimate, not live routing).`
  }

  const steps = [
    `Base need: ${peopleAffected} people × ${label} = ${baseQty} ${item.unit}`,
    `Severity multiplier (${severity}): ×${multiplier} → ${rawNeed} ${item.unit} needed`,
    `Available warehouse stock cap: min(${rawNeed}, ${item.stock}) → ${recommended} ${item.unit}`,
  ]
  if (shortfall > 0) steps.push(`Shortfall: ${shortfall} ${item.unit} cannot be met from current stock.`)
  if (capacityWarning) steps.push(capacityWarning)

  return {
    resource_id: item.id,
    item: item.item,
    category: item.category,
    warehouse: item.warehouse,
    unit: item.unit,
    available_stock: item.stock,
    min_threshold: item.minThreshold,
    raw_need_qty: rawNeed,
    recommended_qty: recommended,
    shortfall_qty: shortfall,
    severity,
    people_affected: peopleAffected,
    shelter_id: shelter?.id || null,
    shelter_name: shelter?.name || null,
    shelter_available_capacity: shelterOpen,
    distance_km: distanceKm,
    delivery_note: deliveryNote,
    capacity_warning: capacityWarning,
    steps,
  }
}

function formatHistoryRow(entry) {
  const prevObj = parseJsonSafe(entry.previous_value, null)
  const newObj = parseJsonSafe(entry.new_value, null)
  const itemLabel = newObj?.item || prevObj?.item || `Item #${entry.entity_id}`
  const stockChange =
    prevObj?.stock !== undefined && newObj?.stock !== undefined
      ? `${prevObj.stock} → ${newObj.stock} (${newObj.delta >= 0 ? `+${newObj.delta}` : newObj.delta})`
      : ''
  return {
    id: `HIST-${entry.id}`,
    actor: entry.actor || 'dispatcher',
    action: entry.action === 'resource_allocation' ? 'Allocation' : 'Stock Adjustment',
    item: itemLabel,
    change: stockChange,
    details: entry.details || '',
    time: formatTimestamp(entry.created_at),
  }
}

export default function ResourcesPage() {
  const { showToast } = useToast()
  const [pin, setPin] = useState(() => getSavedDispatchPin())
  const [unlocked, setUnlocked] = useState(false)
  const [demoMode, setDemoMode] = useState(() => !getSavedDispatchPin())
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(false)

  const [inventory, setInventory] = useState(() =>
    loadStorageJson(STORAGE_KEYS.RESOURCES_INVENTORY, DEMO_INITIAL_INVENTORY)
  )
  const [shelters, setShelters] = useState(DEMO_SHELTER_LIST)
  const [history, setHistory] = useState([])
  const [deliveries, setDeliveries] = useState(() =>
    loadStorageJson(STORAGE_KEYS.DELIVERIES, DEMO_INITIAL_DELIVERIES)
  )

  const [search, setSearch] = useState('')
  const [warehouseFilter, setWarehouseFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [shortageOnly, setShortageOnly] = useState(false)

  // Recommendation preview controls
  const [recItemId, setRecItemId] = useState(String(DEMO_INITIAL_INVENTORY[4].id))
  const [recPeople, setRecPeople] = useState('60')
  const [recSeverity, setRecSeverity] = useState('high')
  const [recShelterId, setRecShelterId] = useState(String(DEMO_SHELTER_LIST[0].id))
  const [recCustomDest, setRecCustomDest] = useState('')
  const [recLoading, setRecLoading] = useState(false)
  const [recError, setRecError] = useState('')
  const [recommendation, setRecommendation] = useState(null)

  // Allocation confirmation modal
  const [modalOpen, setModalOpen] = useState(false)
  const [modalItem, setModalItem] = useState(null)
  const [modalQty, setModalQty] = useState(1)
  const [modalDest, setModalDest] = useState('')
  const [modalSteps, setModalSteps] = useState([])
  const [modalShelterId, setModalShelterId] = useState(null)
  const [modalMeta, setModalMeta] = useState({ people: null, severity: null })
  const [modalLoading, setModalLoading] = useState(false)
  const [modalError, setModalError] = useState('')
  const [confirmResetStock, setConfirmResetStock] = useState(false)

  const mapBackendRow = (r) => ({
    id: String(r.id),
    item: r.item,
    category: r.category,
    warehouse: r.warehouse,
    stock: r.stock,
    minThreshold: r.min_threshold,
    unit: r.unit,
  })

  const loadLiveResources = useCallback(
    async (activePin) => {
      setAuthLoading(true)
      setAuthError('')
      try {
        const [rows, histRows] = await Promise.all([
          fetchResources(activePin),
          fetchResourceHistory(activePin, 30),
        ])
        const mapped = rows.map(mapBackendRow)
        setSavedDispatchPin(activePin)
        setPin(activePin)
        setUnlocked(true)
        setDemoMode(false)
        setInventory(mapped)
        setHistory(Array.isArray(histRows) ? histRows.map(formatHistoryRow) : [])
        if (mapped.length) {
          setRecItemId((prev) => (mapped.some((m) => m.id === prev) ? prev : mapped[0].id))
        }
        showToast({
          title: 'Live inventory unlocked',
          description: `Loaded ${mapped.length} DEMO supply items from SQLite.`,
          tone: 'success',
        })
      } catch (err) {
        setAuthError(err.message || 'Invalid Dispatch PIN')
        setUnlocked(false)
        setSavedDispatchPin('')
      } finally {
        setAuthLoading(false)
      }
    },
    [showToast]
  )

  useEffect(() => {
    fetchNearbyShelters(KOLKATA_CENTER.lat, KOLKATA_CENTER.lng, 10)
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setShelters(list)
          setRecShelterId(String(list[0].id))
        }
      })
      .catch(() => {})
    const saved = getSavedDispatchPin()
    if (saved) loadLiveResources(saved)
  }, [loadLiveResources])

  const shortages = useMemo(
    () => inventory.filter((item) => item.stock < item.minThreshold),
    [inventory]
  )

  const shortageChartItems = useMemo(() => {
    return [...inventory]
      .map((row) => {
        const pct = row.minThreshold > 0 ? Math.round((row.stock / row.minThreshold) * 100) : 100
        return {
          label: row.item.replace(/^DEMO\s+/i, ''),
          value: pct,
          suffix: `% (${row.stock}/${row.minThreshold} ${row.unit})`,
          color: pct < 80 ? '#dc2626' : pct < 100 ? '#d97706' : '#059669',
        }
      })
      .sort((a, b) => a.value - b.value)
  }, [inventory])

  const categoryCounts = useMemo(() => {
    const counts = {}
    CORE_CATEGORIES.forEach((c) => {
      counts[c.key] = { items: 0, shortages: 0 }
    })
    inventory.forEach((row) => {
      const bucket = categoryBucket(row.category)
      counts[bucket].items += 1
      if (row.stock < row.minThreshold) counts[bucket].shortages += 1
    })
    return counts
  }, [inventory])

  const filteredStock = useMemo(() => {
    const q = search.trim().toLowerCase()
    return inventory.filter((row) => {
      if (warehouseFilter !== 'all' && row.warehouse !== warehouseFilter) return false
      if (categoryFilter !== 'all' && categoryBucket(row.category) !== categoryFilter) return false
      if (shortageOnly && row.stock >= row.minThreshold) return false
      if (!q) return true
      return (
        row.item.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        row.warehouse.toLowerCase().includes(q)
      )
    })
  }, [inventory, search, warehouseFilter, categoryFilter, shortageOnly])

  async function handlePreviewRecommendation(e) {
    e.preventDefault()
    setRecError('')
    const item = inventory.find((r) => String(r.id) === String(recItemId))
    const people = Number(recPeople)
    if (!item) {
      setRecError('Select a supply item.')
      return
    }
    if (!Number.isInteger(people) || people < 1 || people > 5000) {
      setRecError('Enter a valid number of affected people (1–5000).')
      return
    }

    const chosenShelter = shelters.find((s) => String(s.id) === String(recShelterId)) || null

    if (unlocked && !demoMode) {
      setRecLoading(true)
      try {
        const res = await recommendResourceAllocation(
          {
            resource_id: Number(item.id),
            people_affected: people,
            severity: recSeverity,
            shelter_id: chosenShelter ? Number(chosenShelter.id) : null,
            destination: recCustomDest.trim() || chosenShelter?.name || null,
          },
          pin
        )
        setRecommendation(res.recommendations?.[0] || null)
      } catch (err) {
        setRecError(err.message || 'Could not compute recommendation.')
      } finally {
        setRecLoading(false)
      }
      return
    }

    setRecommendation(computeDemoRecommendation(item, people, recSeverity, chosenShelter))
  }

  function openAllocationModal(item, qty = 1, destination = '', steps = [], shelterId = null, meta = { people: null, severity: null }) {
    setModalItem(item)
    setModalQty(qty)
    setModalDest(destination || DEMO_SANDBOX_TEAMS[0].name)
    setModalSteps(steps)
    setModalShelterId(shelterId)
    setModalMeta(meta)
    setModalError('')
    setModalOpen(true)
  }

  async function handleConfirmAllocation(payload) {
    setModalError('')
    const targetItem = inventory.find((r) => String(r.id) === String(payload.resource_id))
    if (!targetItem) {
      setModalError('Supply item not found.')
      return
    }
    if (payload.quantity > targetItem.stock) {
      setModalError(`Cannot allocate more than ${targetItem.stock} ${targetItem.unit} available.`)
      return
    }

    if (unlocked && !demoMode) {
      setModalLoading(true)
      try {
        const res = await allocateResourceStock(
          {
            ...payload,
            resource_id: Number(payload.resource_id),
          },
          pin
        )
        const updatedRow = mapBackendRow(res.resource)
        setInventory((prev) => prev.map((r) => (r.id === updatedRow.id ? updatedRow : r)))
        const freshHist = await fetchResourceHistory(pin, 30)
        if (Array.isArray(freshHist)) setHistory(freshHist.map(formatHistoryRow))

        const nextDel = [
          {
            id: res.allocation?.id || `DEL-${Date.now().toString().slice(-4)}`,
            item: updatedRow.item,
            qty: payload.quantity,
            destination: payload.destination,
            status: 'Queued for Dispatch',
            updatedAt: 'Just now',
          },
          ...deliveries,
        ]
        setDeliveries(nextDel)
        saveStorageJson(STORAGE_KEYS.DELIVERIES, nextDel)
        setRecommendation(null)
        setModalOpen(false)
        showToast({
          title: 'Allocation approved & saved',
          description: `${payload.quantity} ${updatedRow.unit} allocated to ${payload.destination}.`,
          tone: 'success',
        })
      } catch (err) {
        setModalError(err.message || 'Could not commit allocation.')
      } finally {
        setModalLoading(false)
      }
      return
    }

    // DEMO sandbox mode (no DB mutation)
    const nextInv = inventory.map((r) =>
      r.id === targetItem.id ? { ...r, stock: r.stock - payload.quantity } : r
    )
    setInventory(nextInv)
    saveStorageJson(STORAGE_KEYS.RESOURCES_INVENTORY, nextInv)
    setHistory((prev) => [
      {
        id: `DEMO-H-${Date.now()}`,
        actor: payload.approved_by,
        action: 'Allocation (DEMO)',
        item: targetItem.item,
        change: `${targetItem.stock} → ${targetItem.stock - payload.quantity} (-${payload.quantity})`,
        details: `To: ${payload.destination}${payload.note ? ` | Note: ${payload.note}` : ''}`,
        time: 'Just now',
      },
      ...prev,
    ])
    const nextDel = [
      {
        id: `DEL-${Date.now().toString().slice(-4)}`,
        item: targetItem.item,
        qty: payload.quantity,
        destination: payload.destination,
        status: 'Queued for Dispatch',
        updatedAt: 'Just now',
      },
      ...deliveries,
    ]
    setDeliveries(nextDel)
    saveStorageJson(STORAGE_KEYS.DELIVERIES, nextDel)
    setRecommendation(null)
    setModalOpen(false)
    showToast({
      title: 'DEMO allocation saved',
      description: `${payload.quantity} ${targetItem.unit} queued locally (DEMO).`,
      tone: 'info',
    })
  }

  function advanceDelivery(delId) {
    const order = ['Queued for Dispatch', 'In Transit', 'Delivered']
    const next = deliveries.map((d) => {
      if (d.id !== delId) return d
      const idx = order.indexOf(d.status)
      return { ...d, status: order[Math.min(order.length - 1, idx + 1)], updatedAt: 'Just now' }
    })
    setDeliveries(next)
    saveStorageJson(STORAGE_KEYS.DELIVERIES, next)
  }

  async function handleRestock(itemId, delta = 10) {
    const item = inventory.find((r) => r.id === itemId)
    if (unlocked && !demoMode) {
      try {
        const updated = await adjustResourceStock(
          itemId,
          { delta, destination: 'DEMO restock adjustment', approved_by: 'dispatcher' },
          pin
        )
        setInventory((prev) => prev.map((r) => (r.id === itemId ? { ...r, stock: updated.stock } : r)))
        const freshHist = await fetchResourceHistory(pin, 30)
        if (Array.isArray(freshHist)) setHistory(freshHist.map(formatHistoryRow))
      } catch (err) {
        showToast({ title: 'Restock failed', description: err.message, tone: 'error' })
        return
      }
    } else {
      const nextInv = inventory.map((r) => (r.id === itemId ? { ...r, stock: r.stock + delta } : r))
      setInventory(nextInv)
      saveStorageJson(STORAGE_KEYS.RESOURCES_INVENTORY, nextInv)
      if (item) {
        setHistory((prev) => [
          {
            id: `DEMO-H-${Date.now()}`,
            actor: 'dispatcher',
            action: 'Restock (DEMO)',
            item: item.item,
            change: `${item.stock} → ${item.stock + delta} (+${delta})`,
            details: 'Local DEMO restock',
            time: 'Just now',
          },
          ...prev,
        ])
      }
    }
    if (item) {
      showToast({
        title: unlocked ? 'DB stock updated' : 'DEMO stock updated',
        description: `Added +${delta} ${item.unit} to ${item.item}.`,
        tone: 'success',
      })
    }
  }

  function handleResetDemo() {
    setInventory(DEMO_INITIAL_INVENTORY)
    setDeliveries(DEMO_INITIAL_DELIVERIES)
    setHistory([])
    setRecommendation(null)
    saveStorageJson(STORAGE_KEYS.RESOURCES_INVENTORY, DEMO_INITIAL_INVENTORY)
    saveStorageJson(STORAGE_KEYS.DELIVERIES, DEMO_INITIAL_DELIVERIES)
    setConfirmResetStock(false)
    showToast({ title: 'DEMO stock reset', description: 'Restored initial warehouse levels.', tone: 'info' })
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <PageHeader
        dark
        eyebrow="Logistics"
        title="Shelter & Resource Management"
        badges={
          <Badge variant={unlocked ? 'darkLive' : 'darkDemo'}>
            {unlocked ? 'LIVE SQLITE (DEMO STOCK)' : 'DEMO SANDBOX'}
          </Badge>
        }
        description="Track food, drinking water, medicine, blankets, first-aid, and essential supplies. Unlock with DISPATCH_PIN to persist approved allocations and audit logs."
        actions={
          !unlocked ? (
            <Button type="button" variant="darkSecondary" size="sm" onClick={() => setConfirmResetStock(true)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset DEMO Stock
            </Button>
          ) : null
        }
      />

      <CommandGate
        unlocked={unlocked}
        demoMode={demoMode}
        onUnlock={loadLiveResources}
        onLock={() => {
          setSavedDispatchPin('')
          setPin('')
          setUnlocked(false)
          setDemoMode(true)
          setInventory(loadStorageJson(STORAGE_KEYS.RESOURCES_INVENTORY, DEMO_INITIAL_INVENTORY))
          setHistory([])
          setRecommendation(null)
        }}
        onEnableDemo={() => setDemoMode(true)}
        error={authError}
        loading={authLoading}
      />

      {/* Shortage Alert Banner */}
      {shortages.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/60 bg-red-950/50 px-4 py-3 text-xs text-red-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
            <div>
              <p className="font-bold text-red-200">
                {shortages.length} DEMO shortage alert{shortages.length > 1 ? 's' : ''} below minimum threshold
              </p>
              <p className="mt-0.5 text-red-100/90">
                {shortages.map((s) => `${s.item.replace(/^DEMO\s+/i, '')} (${s.stock}/${s.minThreshold} ${s.unit})`).join(' · ')}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="darkSecondary"
            onClick={() => setShortageOnly(true)}
          >
            Show shortages
          </Button>
        </div>
      )}

      {/* KPI Cards */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card dark className="p-4">
          <dt className="text-xs font-medium text-slate-300">Supply Lines (DEMO)</dt>
          <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">{inventory.length}</dd>
        </Card>
        <Card dark className="p-4">
          <dt className="text-xs font-medium text-slate-300">Shortage Alerts</dt>
          <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-300">{shortages.length}</dd>
        </Card>
        <Card dark className="p-4">
          <dt className="text-xs font-medium text-slate-300">DEMO Warehouses</dt>
          <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-300">{DEMO_WAREHOUSES.length}</dd>
        </Card>
        <Card dark className="p-4">
          <dt className="text-xs font-medium text-slate-300">Tracked Deliveries</dt>
          <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-300">{deliveries.length}</dd>
        </Card>
      </dl>

      {/* Core Relief Categories Filter Strip */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold uppercase tracking-wider text-slate-300">
          Filter by relief category
        </legend>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {CORE_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat.key
            const stats = categoryCounts[cat.key] || { items: 0, shortages: 0 }
            return (
              <button
                key={cat.key}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(active ? 'all' : cat.key)}
                className={`cursor-pointer rounded-lg border p-3 text-left transition-colors ${
                  active
                    ? 'border-sky-400 bg-[#16243d] ring-1 ring-sky-400'
                    : 'border-[#24324a] bg-[#0f172a] hover:bg-[#141e30]'
                }`}
              >
                <p className="text-xs font-bold text-white">{cat.label}</p>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-300">
                  {stats.items} line{stats.items === 1 ? '' : 's'}
                  {stats.shortages > 0 && (
                    <span className="ml-1 text-red-300">· {stats.shortages} low</span>
                  )}
                </p>
              </button>
            )
          })}
        </div>
      </fieldset>

      {/* Warehouse Filter Cards */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold uppercase tracking-wider text-slate-300">
          Filter by DEMO warehouse
        </legend>
        <div className="grid gap-3 md:grid-cols-3">
          {DEMO_WAREHOUSES.map((wh) => {
            const active = warehouseFilter === wh.name
            return (
              <button
                key={wh.id}
                type="button"
                aria-pressed={active}
                onClick={() => setWarehouseFilter(active ? 'all' : wh.name)}
                className={`cursor-pointer rounded-lg border p-4 text-left transition-colors ${
                  active
                    ? 'border-sky-400 bg-[#162033] ring-1 ring-sky-400'
                    : 'border-[#24324a] bg-[#0f172a] hover:bg-[#141e30]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-white">
                    <Warehouse className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                    {wh.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-slate-300">
                    {wh.utilization}%
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  {wh.zone} · Lead: {wh.manager}
                </p>
              </button>
            )
          })}
        </div>
      </fieldset>

      {/* Shortage Chart + Allocation Recommendation Preview */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card dark className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Stock vs. Minimum Threshold</h2>
            <Badge variant="darkDemo">DEMO Chart</Badge>
          </div>
          <p className="mb-4 text-xs text-slate-300">
            Bars show current stock as a percentage of minimum safe reserve (red &lt; 80%, amber 80–99%, green ≥ 100%).
          </p>
          <DistributionBarChart items={shortageChartItems} dark />
        </Card>

        <Card dark className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">Allocation Recommendation Preview</h2>
            </div>
            <Badge variant="darkDemo">Never Auto-Allocates</Badge>
          </div>
          <p className="text-xs text-slate-300">
            Transparent calculation using affected people, emergency severity, available stock, shelter capacity, and DEMO hub distance.
          </p>

          <form onSubmit={handlePreviewRecommendation} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="rec-item" label="Supply item" dark>
                <select
                  id="rec-item"
                  value={recItemId}
                  onChange={(e) => setRecItemId(e.target.value)}
                  className={inputClassDark}
                >
                  {inventory.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.item} ({r.stock} {r.unit})
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="rec-shelter" label="Target DEMO shelter (optional)" dark>
                <select
                  id="rec-shelter"
                  value={recShelterId}
                  onChange={(e) => setRecShelterId(e.target.value)}
                  className={inputClassDark}
                >
                  <option value="">Custom destination / team</option>
                  {shelters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.available_capacity ?? Math.max(0, s.capacity - s.occupancy)} free)
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field id="rec-people" label="Affected people" dark>
                <input
                  id="rec-people"
                  type="number"
                  min={1}
                  max={5000}
                  value={recPeople}
                  onChange={(e) => setRecPeople(e.target.value)}
                  className={`${inputClassDark} tabular-nums`}
                />
              </Field>
              <Field id="rec-severity" label="Severity" dark>
                <select
                  id="rec-severity"
                  value={recSeverity}
                  onChange={(e) => setRecSeverity(e.target.value)}
                  className={inputClassDark}
                >
                  <option value="high">High (×1.5)</option>
                  <option value="medium">Medium (×1.2)</option>
                  <option value="low">Low (×1.0)</option>
                </select>
              </Field>
              <Field id="rec-dest" label="Custom label (optional)" dark>
                <input
                  id="rec-dest"
                  type="text"
                  value={recCustomDest}
                  onChange={(e) => setRecCustomDest(e.target.value)}
                  placeholder="Overrides shelter name"
                  className={inputClassDark}
                />
              </Field>
            </div>

            {recError && (
              <p role="alert" className="text-xs font-medium text-red-300">
                {recError}
              </p>
            )}

            <Button type="submit" variant="darkSecondary" className="w-full" loading={recLoading}>
              <Calculator className="h-4 w-4" aria-hidden="true" />
              Calculate Recommendation Preview
            </Button>
          </form>

          {recommendation && (
            <div className="space-y-3 rounded-lg border border-sky-500/50 bg-[#070d18] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-white">
                  Recommended: {recommendation.recommended_qty} {recommendation.unit}
                </span>
                {recommendation.shortfall_qty > 0 ? (
                  <Badge variant="darkDanger">
                    Shortfall: {recommendation.shortfall_qty} {recommendation.unit}
                  </Badge>
                ) : (
                  <Badge variant="darkLive">Fully Covered</Badge>
                )}
              </div>

              <ul className="space-y-1 text-[11px] text-slate-200">
                {recommendation.steps.map((s) => (
                  <li key={s}>• {s}</li>
                ))}
              </ul>

              <p className="text-[11px] text-amber-200">{recommendation.delivery_note}</p>

              <Button
                type="button"
                variant="emerald"
                size="sm"
                className="w-full"
                disabled={recommendation.recommended_qty <= 0}
                onClick={() => {
                  const targetItem = inventory.find(
                    (r) => String(r.id) === String(recommendation.resource_id)
                  )
                  if (!targetItem) return
                  const dest =
                    recCustomDest.trim() ||
                    recommendation.shelter_name ||
                    DEMO_SANDBOX_TEAMS[0].name
                  openAllocationModal(
                    targetItem,
                    recommendation.recommended_qty,
                    dest,
                    recommendation.steps,
                    recommendation.shelter_id,
                    { people: recommendation.people_affected, severity: recommendation.severity }
                  )
                }}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Review &amp; Approve Allocation
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* Warehouse Stock Table */}
      <Card dark className="p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Package className="h-4 w-4 text-sky-300" aria-hidden="true" />
            Warehouse Stock Table (DEMO)
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <label htmlFor="res-search" className="sr-only">
                Filter supplies
              </label>
              <Search className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <input
                id="res-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter supplies..."
                className={`${inputClassDark} pl-8 text-xs`}
              />
            </div>
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-[#526480] bg-[#070d18] px-3">
              <input
                type="checkbox"
                checked={shortageOnly}
                onChange={(e) => setShortageOnly(e.target.checked)}
                className="accent-red-600"
              />
              <span className="font-semibold text-slate-100">Shortages only</span>
            </label>
            {(search || warehouseFilter !== 'all' || categoryFilter !== 'all' || shortageOnly) && (
              <Button
                type="button"
                size="sm"
                variant="darkGhost"
                onClick={() => {
                  setSearch('')
                  setWarehouseFilter('all')
                  setCategoryFilter('all')
                  setShortageOnly(false)
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        {filteredStock.length === 0 ? (
          <EmptyState
            dark
            title="No supply items match"
            description="Clear the search, category, warehouse filter, or shortage toggle."
            actionLabel="Show all stock"
            onAction={() => {
              setSearch('')
              setWarehouseFilter('all')
              setCategoryFilter('all')
              setShortageOnly(false)
            }}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#24324a] text-slate-300">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-semibold">Item &amp; Category</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Warehouse</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Stock Level</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Status</th>
                  <th scope="col" className="py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b273b]">
                {filteredStock.map((row) => {
                  const isLow = row.stock < row.minThreshold
                  const ratioPct =
                    row.minThreshold > 0
                      ? Math.min(100, Math.round((row.stock / row.minThreshold) * 100))
                      : 100
                  return (
                    <tr key={row.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-white">{row.item}</p>
                        <p className="text-[11px] text-slate-300">{row.category}</p>
                      </td>
                      <td className="py-3 pr-3 text-slate-200">{row.warehouse}</td>
                      <td className="min-w-[160px] py-3 pr-3">
                        <p className="font-mono font-bold tabular-nums text-white">
                          {row.stock} {row.unit}{' '}
                          <span className="font-normal text-slate-300">(min {row.minThreshold})</span>
                        </p>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800" role="presentation">
                          <div
                            className={`h-full rounded-sm ${isLow ? 'bg-red-500' : 'bg-emerald-500'}`}
                            style={{ width: `${ratioPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        {isLow ? (
                          <Badge variant="darkDanger">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Shortage
                          </Badge>
                        ) : (
                          <Badge variant="darkLive">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Healthy
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="darkSecondary"
                            onClick={() => handleRestock(row.id, 10)}
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            +10
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="emerald"
                            disabled={row.stock <= 0}
                            onClick={() => openAllocationModal(row, 1, shelters[0]?.name || DEMO_SANDBOX_TEAMS[0].name)}
                          >
                            <Send className="h-3 w-3" aria-hidden="true" />
                            Allocate
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Delivery Tracking + Inventory History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card dark className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-white">
            <Truck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            Delivery Tracking (DEMO)
          </h2>
          {deliveries.length === 0 ? (
            <EmptyState dark title="No deliveries yet" description="Approve an allocation to queue a delivery." />
          ) : (
            <ul className="space-y-2.5">
              {deliveries.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#24324a] bg-[#070d18] p-3.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-white">
                      {d.qty}× {d.item}
                    </p>
                    <p className="mt-0.5 text-slate-300">
                      To: {d.destination} · {d.updatedAt}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={d.status === 'Delivered' ? 'darkLive' : 'darkDemo'}>{d.status}</Badge>
                    {d.status !== 'Delivered' && (
                      <Button type="button" size="sm" variant="darkSecondary" onClick={() => advanceDelivery(d.id)}>
                        Advance status
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card dark className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Clock className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Inventory History
            </h2>
            <Badge variant={unlocked ? 'darkLive' : 'darkDemo'}>
              {unlocked ? 'SQLite Audit Log' : 'Session DEMO Log'}
            </Badge>
          </div>
          {history.length === 0 ? (
            <EmptyState
              dark
              className="py-5"
              title="No inventory changes recorded"
              description="Approve an allocation or restock item to record an audit trail entry."
            />
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {history.map((h) => (
                <li key={h.id} className="rounded-md border border-[#24324a] bg-[#070d18] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      {h.action}: {h.item}
                    </span>
                    <span className="font-mono text-[11px] text-amber-200">{h.change}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    By <strong className="text-slate-100">{h.actor}</strong>
                    {h.details ? ` · ${h.details}` : ''}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{h.time}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <AllocationModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        item={modalItem}
        initialQty={modalQty}
        initialDestination={modalDest}
        shelterId={modalShelterId}
        peopleAffected={modalMeta.people}
        severity={modalMeta.severity}
        recommendationSteps={modalSteps}
        onConfirm={handleConfirmAllocation}
        loading={modalLoading}
        error={modalError}
      />

      <ConfirmDialog
        open={confirmResetStock}
        onClose={() => setConfirmResetStock(false)}
        onConfirm={handleResetDemo}
        dark
        title="Reset DEMO warehouse stock?"
        description="This restores initial inventory counts, clears local history, and restores sample deliveries in this browser."
        confirmLabel="Reset stock"
      />
    </div>
  )
}
