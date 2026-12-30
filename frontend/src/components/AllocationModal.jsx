import { useEffect, useId, useState } from 'react'
import { AlertTriangle, PackageCheck, ShieldCheck } from 'lucide-react'
import { Badge, Button, Field, Modal, inputClassDark } from './ui'

/**
 * Human-in-the-loop Resource Allocation Confirmation Modal.
 * Never allocates more than available stock and always requires explicit dispatcher approval.
 */
export default function AllocationModal({
  open,
  onClose,
  item,
  initialQty = 1,
  initialDestination = '',
  shelterId = null,
  peopleAffected = null,
  severity = null,
  recommendationSteps = [],
  onConfirm,
  loading = false,
  error = '',
}) {
  const [qty, setQty] = useState(String(initialQty))
  const [destination, setDestination] = useState(initialDestination)
  const [approvedBy, setApprovedBy] = useState('dispatcher')
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(false)

  const qtyId = useId()
  const destId = useId()
  const approverId = useId()
  const noteId = useId()

  useEffect(() => {
    if (open && item) {
      const safeQty = Math.min(Math.max(1, Number(initialQty) || 1), Math.max(0, item.stock))
      setQty(String(item.stock > 0 ? safeQty : 0))
      setDestination(initialDestination || '')
      setNote('')
      setConfirmed(false)
    }
  }, [open, item, initialQty, initialDestination])

  if (!item) return null

  const numericQty = Number(qty)
  const outOfStock = item.stock <= 0
  const invalidQty = !Number.isInteger(numericQty) || numericQty <= 0
  const exceedsStock = numericQty > item.stock
  const missingDest = !destination.trim()
  const missingApprover = !approvedBy.trim()

  const canSubmit = !outOfStock && !invalidQty && !exceedsStock && !missingDest && !missingApprover && confirmed && !loading

  function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return
    onConfirm({
      resource_id: item.id,
      quantity: numericQty,
      destination: destination.trim(),
      shelter_id: shelterId ? Number(shelterId) : null,
      people_affected: peopleAffected ? Number(peopleAffected) : null,
      severity: severity || null,
      approved_by: approvedBy.trim(),
      note: note.trim() || undefined,
    })
  }

  return (
    <Modal open={open} onClose={onClose} title="Confirm Resource Allocation" dark>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-white">{item.item}</span>
            <Badge variant="darkDemo">DEMO Stock</Badge>
          </div>
          <p className="mt-1 text-slate-300">
            {item.category} · {item.warehouse}
          </p>
          <p className="mt-1.5 font-mono text-slate-100">
            Available: <strong>{item.stock} {item.unit}</strong> (min threshold: {item.minThreshold} {item.unit})
          </p>
        </div>

        {recommendationSteps.length > 0 && (
          <div className="rounded-lg border border-sky-500/40 bg-sky-950/30 p-3 text-[11px] text-sky-100">
            <p className="mb-1 font-bold text-sky-200">Recommendation Breakdown</p>
            <ul className="space-y-0.5">
              {recommendationSteps.map((step) => (
                <li key={step}>• {step}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={qtyId} label={`Quantity to Allocate (${item.unit})`} dark>
            <input
              id={qtyId}
              type="number"
              min={1}
              max={Math.max(1, item.stock)}
              step={1}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className={`${inputClassDark} font-mono tabular-nums`}
            />
            {outOfStock && (
              <p className="mt-1 text-xs font-medium text-red-300">
                Out of stock — restock before allocating.
              </p>
            )}
            {!outOfStock && exceedsStock && (
              <p className="mt-1 text-xs font-medium text-red-300">
                Cannot exceed available stock ({item.stock} {item.unit}).
              </p>
            )}
            {!outOfStock && !exceedsStock && invalidQty && (
              <p className="mt-1 text-xs font-medium text-amber-300">
                Enter a whole number greater than 0.
              </p>
            )}
          </Field>

          <Field id={destId} label="Destination (Team or Shelter)" dark>
            <input
              id={destId}
              type="text"
              maxLength={160}
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="e.g. DEMO Shelter - Park Circus"
              className={inputClassDark}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={approverId} label="Approving Dispatcher" dark>
            <input
              id={approverId}
              type="text"
              maxLength={80}
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
              placeholder="e.g. dispatcher-1"
              className={inputClassDark}
            />
          </Field>
          <Field id={noteId} label="Audit Note (optional)" dark>
            <input
              id={noteId}
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Delivery note or urgency reason"
              className={inputClassDark}
            />
          </Field>
        </div>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-amber-500/50 bg-amber-950/50 p-3 text-xs leading-relaxed text-amber-100">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-red-600"
          />
          <span>
            I confirm as an authorized human dispatcher that I reviewed available stock, destination need, and approve deducting this DEMO supply allocation.
          </span>
        </label>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-500/50 bg-red-950/70 px-3 py-2 text-xs text-red-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-[#24324a] pt-3">
          <Button type="button" variant="darkSecondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="emerald" disabled={!canSubmit}>
            {loading ? (
              <PackageCheck className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            {loading ? 'Committing...' : 'Approve & Allocate'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
