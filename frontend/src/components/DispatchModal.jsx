import { useEffect, useId, useState } from 'react'
import { AlertTriangle, ShieldCheck } from 'lucide-react'
import { Badge, Button, Field, Modal, PriorityBadge, inputClassDark } from './ui'
import { formatCategoryLabel } from '../lib/utils'

const TEAM_REQUIRED_STATUSES = new Set(['team_assigned', 'en_route', 'arrived', 'dispatched'])

const STATUS_OPTIONS = [
  { value: 'received', label: 'Received' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved (Ready for Assignment)' },
  { value: 'team_assigned', label: 'Team Assigned (Team Required)' },
  { value: 'en_route', label: 'En Route (Team Required)' },
  { value: 'arrived', label: 'Arrived on Scene (Team Required)' },
  { value: 'completed', label: 'Completed' },
  { value: 'unable_to_complete', label: 'Unable to Complete' },
]

/**
 * Human-in-the-loop Dispatch Confirmation Modal.
 * Enforces AGENTS.md: A dispatcher must explicitly approve every assignment
 * and every operational status update.
 */
export default function DispatchModal({
  open,
  onClose,
  incident,
  teams = [],
  initialTeamId = '',
  initialStatus = 'approved',
  onConfirm,
  loading = false,
  error = '',
}) {
  const [teamId, setTeamId] = useState(initialTeamId ? String(initialTeamId) : '')
  const [nextStatus, setNextStatus] = useState(initialStatus)
  const [approvedBy, setApprovedBy] = useState('dispatcher')
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(false)

  const statusSelectId = useId()
  const teamSelectId = useId()
  const approverInputId = useId()
  const noteInputId = useId()

  useEffect(() => {
    if (open) {
      setTeamId(initialTeamId ? String(initialTeamId) : incident?.team_id ? String(incident.team_id) : '')
      const allowedInitial = STATUS_OPTIONS.some((opt) => opt.value === initialStatus)
        ? initialStatus
        : 'approved'
      setNextStatus(allowedInitial)
      setNote('')
      setConfirmed(false)
    }
  }, [open, incident, initialTeamId, initialStatus])

  if (!incident) return null

  const needsTeam = TEAM_REQUIRED_STATUSES.has(nextStatus) && !teamId
  const approverMissing = !approvedBy.trim()

  function handleSubmit(e) {
    e.preventDefault()
    if (!confirmed || needsTeam || approverMissing) return
    onConfirm({
      incidentId: incident.id,
      status: nextStatus,
      team_id: teamId ? Number(teamId) : null,
      approved_by: approvedBy.trim(),
      note: note.trim() || undefined,
    })
  }

  return (
    <Modal open={open} onClose={onClose} title="Dispatcher Approval Required" dark>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg border border-[#24324a] bg-[#070d18] p-3.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-slate-300">ID: {incident.id}</span>
            <div className="flex items-center gap-2">
              {incident.isDemo && <Badge variant="darkDemo">DEMO</Badge>}
              <PriorityBadge priority={incident.priority} score={incident.score ?? 0} dark />
            </div>
          </div>
          <p className="mt-2 font-medium text-white">{incident.translation || incident.message}</p>
          <p className="mt-1 text-xs text-slate-300">
            {incident.people} people · {formatCategoryLabel(incident.category)} · Current status: {incident.status}
          </p>
        </div>

        <Field id={statusSelectId} label="Approved Mission Status" dark>
          <select
            id={statusSelectId}
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value)}
            className={inputClassDark}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </Field>

        <Field id={teamSelectId} label="Assign Rescue Team (DEMO)" dark>
          <select
            id={teamSelectId}
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className={inputClassDark}
          >
            <option value="">No team assigned yet</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                #{team.id} {team.name} — {team.skills} ({team.available ? 'Available' : 'Busy'})
              </option>
            ))}
          </select>
          {needsTeam && (
            <p className="mt-1.5 text-xs font-medium text-amber-300">
              Select a rescue team before approving &ldquo;{nextStatus.replaceAll('_', ' ')}&rdquo;.
            </p>
          )}
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={approverInputId} label="Approving Dispatcher" dark>
            <input
              id={approverInputId}
              type="text"
              maxLength={80}
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
              placeholder="e.g. dispatcher-1"
              className={inputClassDark}
            />
          </Field>
          <Field id={noteInputId} label="Audit Note (optional)" dark>
            <input
              id={noteInputId}
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Reason or instructions"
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
            I confirm as a human dispatcher that I reviewed this request, checked team readiness, and approve this assignment/status update.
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
          <Button
            type="submit"
            variant="emerald"
            disabled={!confirmed || needsTeam || approverMissing || loading}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {loading ? 'Saving...' : 'Approve & Save'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
