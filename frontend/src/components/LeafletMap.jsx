import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import L from 'leaflet'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { getPriorityMeta } from '../lib/utils'

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

function createIncidentIcon(priority) {
  const p = String(priority || 'medium').toLowerCase()
  const meta = getPriorityMeta(p)
  const label = p === 'high' || p === 'critical' ? '!' : p === 'medium' ? 'M' : 'L'
  const size = p === 'high' || p === 'critical' ? 30 : 26
  const inner = p === 'high' || p === 'critical' ? 26 : 22
  const ring = p === 'high' || p === 'critical' ? 'box-shadow:0 0 0 3px rgba(220,38,38,0.45),0 2px 6px rgba(0,0,0,0.5);' : 'box-shadow:0 2px 6px rgba(0,0,0,0.45);'
  return L.divIcon({
    className: 'rg-map-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${inner}px;height:${inner}px;transform:rotate(45deg);border-radius:4px;background:${meta.hex};border:2px solid #ffffff;${ring}display:flex;align-items:center;justify-content:center;margin:${(size - inner) / 2}px;"><span style="transform:rotate(-45deg);color:#fff;font-size:11px;font-weight:800;line-height:1;">${label}</span></div>`,
  })
}

function createShelterIcon() {
  return L.divIcon({
    className: 'rg-map-pin',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="width:22px;height:22px;border-radius:5px;background:#047857;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:800;">S</div>`,
  })
}

function createTeamIcon(available) {
  const bg = available ? '#0369a1' : '#475569'
  const borderStyle = available ? '2px solid #ffffff' : '2px dashed #e2e8f0'
  return L.divIcon({
    className: 'rg-map-pin',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:${bg};border:${borderStyle};box-shadow:0 2px 6px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:800;">T</div>`,
  })
}

function createHazardIcon(severity) {
  const s = String(severity || 'medium').toLowerCase()
  const fill = s === 'high' ? '#c2410c' : s === 'low' ? '#0f766e' : '#b45309'
  return L.divIcon({
    className: 'rg-map-pin',
    iconSize: [28, 26],
    iconAnchor: [14, 22],
    html: `<svg width="28" height="26" viewBox="0 0 28 26" xmlns="http://www.w3.org/2000/svg"><path d="M14 2L26 24H2L14 2Z" fill="${fill}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/><text x="14" y="20" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="800" font-family="Inter,sans-serif">H</text></svg>`,
  })
}

function createPickerIcon() {
  return L.divIcon({
    className: 'rg-map-pin',
    iconSize: [28, 36],
    iconAnchor: [14, 34],
    html: `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14 2C7.4 2 2 7.4 2 14c0 9 12 20 12 20s12-11 12-20C26 7.4 20.6 2 14 2z" fill="#b91c1c" stroke="#ffffff" stroke-width="2.5"/><circle cx="14" cy="14" r="4.5" fill="#ffffff"/></svg>`,
  })
}

function getZoneStyle(severity) {
  const s = String(severity || 'medium').toLowerCase()
  if (s === 'high') {
    return { color: '#ef4444', fillColor: '#dc2626', fillOpacity: 0.24, weight: 2.5, dashArray: '8 4' }
  }
  if (s === 'medium') {
    return { color: '#f59e0b', fillColor: '#d97706', fillOpacity: 0.18, weight: 2, dashArray: '5 5' }
  }
  return { color: '#38bdf8', fillColor: '#0284c7', fillOpacity: 0.14, weight: 2, dashArray: '2 5' }
}

/**
 * Reusable interactive Leaflet + OpenStreetMap map.
 * Distinct marker shapes: ◆ SOS, ■ Shelter, ● Team (DEMO base), ▲ Hazard.
 * Includes tile error detection + retry control.
 */
const LeafletMap = forwardRef(function LeafletMap(
  {
    center = [22.5726, 88.3639],
    zoom = 12,
    heightClass = 'h-80',
    pickerMode = false,
    selectedPin = null,
    onPickLocation = null,
    incidents = [],
    shelters = [],
    teams = [],
    hazards = [],
    zones = [],
    layers = { incidents: true, shelters: true, teams: true, hazards: false, zones: false, heatmap: false },
    onSelectItem = null,
    darkTiles = false,
    ariaLabel = 'Interactive disaster operations map',
  },
  ref
) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const tileLayerRef = useRef(null)
  const layerGroupRef = useRef(null)
  const errorCountRef = useRef(0)
  const [tileError, setTileError] = useState(false)

  useImperativeHandle(ref, () => ({
    zoomIn: () => mapRef.current?.zoomIn(),
    zoomOut: () => mapRef.current?.zoomOut(),
    resetView: () => {
      const map = mapRef.current
      if (!map) return
      map.setView(center, zoom, { animate: !prefersReducedMotion() })
    },
    focusOn: (lat, lng, targetZoom = 14) => {
      const map = mapRef.current
      if (!map || lat == null || lng == null) return
      map.setView([lat, lng], Math.max(map.getZoom(), targetZoom), {
        animate: !prefersReducedMotion(),
      })
    },
  }))

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
    })

    const tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
    const attribution = '&copy; OpenStreetMap contributors'
    const tiles = L.tileLayer(tileUrl, { attribution, maxZoom: 19 }).addTo(map)

    tiles.on('tileerror', () => {
      errorCountRef.current += 1
      if (errorCountRef.current >= 2) {
        setTileError(true)
      }
    })
    tiles.on('tileload', () => {
      errorCountRef.current = 0
      setTileError(false)
    })

    const group = L.layerGroup().addTo(map)
    mapRef.current = map
    tileLayerRef.current = tiles
    layerGroupRef.current = group

    const resizeTimer = setTimeout(() => map.invalidateSize(), 150)

    return () => {
      clearTimeout(resizeTimer)
      map.remove()
      mapRef.current = null
      tileLayerRef.current = null
      layerGroupRef.current = null
    }
  }, [darkTiles])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !pickerMode || !selectedPin) return
    map.setView([selectedPin.lat, selectedPin.lng], map.getZoom(), {
      animate: !prefersReducedMotion(),
    })
  }, [pickerMode, selectedPin?.lat, selectedPin?.lng])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !pickerMode || !onPickLocation) return undefined

    function handleClick(e) {
      const nextLat = Number(e.latlng.lat.toFixed(5))
      const nextLng = Number(e.latlng.lng.toFixed(5))
      onPickLocation(nextLat, nextLng)
    }

    map.on('click', handleClick)
    return () => {
      map.off('click', handleClick)
    }
  }, [pickerMode, onPickLocation])

  useEffect(() => {
    const group = layerGroupRef.current
    if (!group) return
    group.clearLayers()

    if (pickerMode && selectedPin) {
      L.marker([selectedPin.lat, selectedPin.lng], {
        icon: createPickerIcon(),
        keyboard: false,
      })
        .bindTooltip('Selected SOS pin (tap map to move)', { permanent: false })
        .addTo(group)
      return
    }

    // Flood zones rendered underneath point markers
    if (layers.zones) {
      zones.forEach((zone) => {
        if (!Array.isArray(zone.coords) || zone.coords.length < 3) return
        const polygon = L.polygon(zone.coords, getZoneStyle(zone.severity))
        polygon.bindTooltip(`${zone.name} (${String(zone.severity).toUpperCase()} — SIMULATED)`)
        polygon.on('click', () => onSelectItem?.({ kind: 'zone', data: zone }))
        polygon.addTo(group)
      })
    }

    // SOS density heatmap clusters (~1.6 km grid buckets, clearly labeled DEMO/SIMULATED)
    if (layers.heatmap && incidents.length > 0) {
      const buckets = new Map()
      incidents.forEach((inc) => {
        if (inc.lat == null || inc.lng == null) return
        const cellLat = Math.round(Number(inc.lat) / 0.015) * 0.015
        const cellLng = Math.round(Number(inc.lng) / 0.015) * 0.015
        const key = `${cellLat.toFixed(3)},${cellLng.toFixed(3)}`
        const current = buckets.get(key) || { latSum: 0, lngSum: 0, count: 0, highCount: 0 }
        current.latSum += Number(inc.lat)
        current.lngSum += Number(inc.lng)
        current.count += 1
        if (String(inc.priority || '').toLowerCase() === 'high') current.highCount += 1
        buckets.set(key, current)
      })

      buckets.forEach((cluster) => {
        const cLat = cluster.latSum / cluster.count
        const cLng = cluster.lngSum / cluster.count
        const isDense = cluster.count >= 2 || cluster.highCount >= 1
        const color = cluster.highCount >= 1 && cluster.count >= 2 ? '#dc2626' : isDense ? '#ea580c' : '#f59e0b'
        const outerRadius = 700 + cluster.count * 380

        L.circle([cLat, cLng], {
          radius: outerRadius,
          color: 'transparent',
          fillColor: color,
          fillOpacity: 0.16,
          interactive: false,
        }).addTo(group)

        L.circle([cLat, cLng], {
          radius: Math.round(outerRadius * 0.52),
          color: color,
          weight: 1,
          opacity: 0.45,
          fillColor: color,
          fillOpacity: 0.28,
          interactive: false,
        }).addTo(group)

        const badgeIcon = L.divIcon({
          className: 'rg-map-pin',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          html: `<div style="width:26px;height:26px;border-radius:9999px;background:${color};border:2px solid rgba(255,255,255,0.9);color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.45);">${cluster.count}</div>`,
        })
        L.marker([cLat, cLng], { icon: badgeIcon, keyboard: false })
          .bindTooltip(
            `DEMO Cluster: ${cluster.count} SOS request(s)${cluster.highCount ? ` (${cluster.highCount} high)` : ''} — NOT real flood intelligence`
          )
          .addTo(group)
      })
    }

    if (layers.shelters) {
      shelters.forEach((shelter) => {
        if (shelter.lat == null || shelter.lng == null) return
        const marker = L.marker([shelter.lat, shelter.lng], {
          icon: createShelterIcon(),
          keyboard: false,
        })
        marker.bindTooltip(`Shelter (DEMO): ${shelter.name} (${shelter.occupancy}/${shelter.capacity})`)
        marker.on('click', () => onSelectItem?.({ kind: 'shelter', data: shelter }))
        marker.addTo(group)
      })
    }

    if (layers.hazards) {
      hazards.forEach((hazard) => {
        if (hazard.lat == null || hazard.lng == null) return
        const marker = L.marker([hazard.lat, hazard.lng], {
          icon: createHazardIcon(hazard.severity),
          keyboard: false,
        })
        marker.bindTooltip(`Hazard (DEMO): ${hazard.type} — ${hazard.area}`)
        marker.on('click', () => onSelectItem?.({ kind: 'hazard', data: hazard }))
        marker.addTo(group)
      })
    }

    if (layers.teams) {
      teams.forEach((team) => {
        if (team.lat == null || team.lng == null) return
        const marker = L.marker([team.lat, team.lng], {
          icon: createTeamIcon(team.available),
          keyboard: false,
        })
        marker.bindTooltip(`Team (DEMO base, not live GPS): ${team.name}`)
        marker.on('click', () => onSelectItem?.({ kind: 'team', data: team }))
        marker.addTo(group)
      })
    }

    if (layers.incidents) {
      incidents.forEach((inc) => {
        if (inc.lat == null || inc.lng == null) return
        const meta = getPriorityMeta(inc.priority)
        const marker = L.marker([inc.lat, inc.lng], {
          icon: createIncidentIcon(String(inc.priority || 'medium').toLowerCase()),
          keyboard: false,
        })
        const tag = inc.isDemo ? 'DEMO' : 'LIVE SOS'
        marker.bindTooltip(`[${tag}] ${meta.label} — ${inc.category || 'general'} (${inc.people} ppl)`)
        marker.on('click', () => onSelectItem?.({ kind: 'incident', data: inc }))
        marker.addTo(group)
      })
    }
  }, [pickerMode, selectedPin, incidents, shelters, teams, hazards, zones, layers, onSelectItem])

  function handleRetryTiles() {
    errorCountRef.current = 0
    setTileError(false)
    tileLayerRef.current?.redraw()
  }

  return (
    <div className="relative">
      <div
        ref={containerRef}
        role="region"
        aria-label={ariaLabel}
        className={`w-full overflow-hidden rounded-lg border ${
          darkTiles ? 'rg-dark-tiles border-[#223352] bg-[#060b14]' : 'border-slate-500 bg-slate-100'
        } ${heightClass}`}
      />

      {tileError && (
        <div
          role="alert"
          className="absolute inset-x-3 bottom-3 z-[400] flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/70 bg-amber-950/95 px-3 py-2 text-xs text-amber-100 shadow-lg"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            Map tiles could not load (check internet). Markers remain interactive.
          </span>
          <button
            type="button"
            onClick={handleRetryTiles}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-amber-300/60 bg-amber-900 px-2.5 py-1 font-semibold text-white hover:bg-amber-800"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Retry tiles
          </button>
        </div>
      )}
    </div>
  )
})

export default LeafletMap
