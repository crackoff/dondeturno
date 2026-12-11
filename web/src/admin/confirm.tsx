// Confirmation flow for actions that may cancel bookings (delete class/activity/schedule, edits that drop dates).
// 1. `ask` shows a dialog first; `run` calls the action right away.
// 2. The action is called with confirm=false. A `409 confirmation_required` turns the dialog into the
//    bookings warning ("Hay 3 reservas futuras…"); accepting calls the action again with confirm=true.
import { useCallback, useState, type ReactElement, type ReactNode } from 'react'
import { adminT as t } from '@/i18n/admin'
import { Alert, Button, Dialog } from '@/ui'
import { futureBookings, useAdminErrorText } from './lib/errors'

export interface ConfirmRequest {
  title: string
  /** Text of the first step (`ask`). */
  message?: ReactNode
  /** Extra content under the message (e.g. a reason field). */
  body?: ReactNode
  confirmLabel: string
  /** Label of the button that closes the dialog ("Cancelar" by default). */
  cancelLabel?: string
  tone?: 'danger' | 'primary'
  action: (confirm: boolean) => Promise<unknown>
  onDone?: () => void
}

interface FlowState {
  req: ConfirmRequest
  step: 'ask' | 'bookings'
  bookings: number
  busy: boolean
  error: string | null
}

export interface ConfirmFlow {
  /** Opens the dialog; the action runs when the person accepts. */
  ask: (req: ConfirmRequest) => void
  /**
   * Runs the action now. Resolves true when it succeeded, false when the bookings dialog opened
   * (`onDone` runs later if accepted). Other errors are thrown to the caller.
   */
  run: (req: ConfirmRequest) => Promise<boolean>
  dialog: ReactElement | null
}

export function useConfirmFlow(): ConfirmFlow {
  const [state, setState] = useState<FlowState | null>(null)
  const errorText = useAdminErrorText()

  const ask = useCallback((req: ConfirmRequest) => {
    setState({ req, step: 'ask', bookings: 0, busy: false, error: null })
  }, [])

  const run = useCallback(async (req: ConfirmRequest): Promise<boolean> => {
    try {
      await req.action(false)
    } catch (err) {
      const n = futureBookings(err)
      if (n === null) throw err
      setState({ req, step: 'bookings', bookings: n, busy: false, error: null })
      return false
    }
    req.onDone?.()
    return true
  }, [])

  const accept = async (): Promise<void> => {
    if (!state || state.busy) return
    const { req, step } = state
    setState({ ...state, busy: true, error: null })
    try {
      await req.action(step === 'bookings')
    } catch (err) {
      const n = futureBookings(err)
      if (n !== null && step === 'ask') {
        setState({ req, step: 'bookings', bookings: n, busy: false, error: null })
      } else {
        setState((s) => (s ? { ...s, busy: false, error: errorText(err) } : s))
      }
      return
    }
    setState(null)
    req.onDone?.()
  }

  const close = (): void => {
    if (!state?.busy) setState(null)
  }

  const dialog = state ? (
    <Dialog
      open
      onClose={close}
      title={state.req.title}
      closeLabel={t('close')}
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={state.busy}>
            {state.req.cancelLabel ?? t('cancel')}
          </Button>
          <Button
            variant={state.step === 'bookings' || state.req.tone !== 'primary' ? 'danger' : 'primary'}
            className={state.step === 'bookings' || state.req.tone !== 'primary' ? 'flex-1 bg-dbg' : 'flex-1'}
            loading={state.busy}
            onClick={() => void accept()}
          >
            {state.step === 'bookings' ? t('confirm.bookingsAction', { n: state.bookings }) : state.req.confirmLabel}
          </Button>
        </>
      }
    >
      {state.req.message && <div className="text-sm leading-normal text-tx2">{state.req.message}</div>}
      {state.step === 'bookings' && (
        <Alert tone="warn" role="alert">
          {t('confirm.bookings', { n: state.bookings })}
        </Alert>
      )}
      {state.step === 'ask' && state.req.body}
      {state.error && <Alert tone="danger">{state.error}</Alert>}
    </Dialog>
  ) : null

  return { ask, run, dialog }
}
