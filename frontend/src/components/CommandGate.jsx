import { useId, useState } from 'react'
import { KeyRound, Lock, PlayCircle, Unlock } from 'lucide-react'
import { Badge, Button, Card, inputClassDark } from './ui'

export default function CommandGate({
  unlocked,
  demoMode,
  onUnlock,
  onLock,
  onEnableDemo,
  error = '',
  loading = false,
}) {
  const [pinInput, setPinInput] = useState('')
  const pinId = useId()

  if (unlocked) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/50 bg-emerald-950/60 px-4 py-2.5 text-xs text-emerald-100">
        <div className="flex flex-wrap items-center gap-2">
          <Unlock className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <span className="font-semibold">Live Command Session Unlocked</span>
          <Badge variant="darkLive">LIVE DATABASE</Badge>
        </div>
        <Button type="button" size="sm" variant="darkSecondary" onClick={onLock}>
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Lock Session
        </Button>
      </div>
    )
  }

  return (
    <Card dark className="rg-dark p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Dispatcher PIN Access</h2>
            {demoMode && <Badge variant="darkDemo">DEMO SANDBOX</Badge>}
          </div>
          <p className="max-w-2xl text-xs text-slate-300">
            Enter <code>DISPATCH_PIN</code> from <code>backend/.env</code> to read live SQLite SOS requests and approve dispatches, or continue exploring with DEMO records.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            onUnlock(pinInput)
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <div className="w-full sm:w-44">
            <label htmlFor={pinId} className="mb-1 block text-[11px] font-semibold text-slate-300">
              Dispatch PIN
            </label>
            <input
              id={pinId}
              type="password"
              autoComplete="off"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter PIN"
              className={inputClassDark}
            />
          </div>
          <Button type="submit" variant="primary" size="md" disabled={loading || !pinInput.trim()}>
            {loading ? 'Checking PIN...' : 'Unlock Live Ops'}
          </Button>
          {!demoMode && (
            <Button type="button" variant="darkSecondary" size="md" onClick={onEnableDemo}>
              <PlayCircle className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Use DEMO Data
            </Button>
          )}
        </form>
      </div>
      {error && (
        <p role="alert" className="mt-2.5 text-xs font-semibold text-red-300">
          {error} — check <code>DISPATCH_PIN</code> in <code>backend/.env</code> and try again.
        </p>
      )}
    </Card>
  )
}
