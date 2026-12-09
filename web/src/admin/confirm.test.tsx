import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'
import { useConfirmFlow, type ConfirmFlow, type ConfirmRequest } from './confirm'

function Harness({ onFlow }: { onFlow: (f: ConfirmFlow) => void }): ReactElement {
  const flow = useConfirmFlow()
  useEffect(() => {
    onFlow(flow)
  })
  return <>{flow.dialog}</>
}

function setup(): { flow: () => ConfirmFlow } {
  let current: ConfirmFlow | undefined
  render(
    <Harness
      onFlow={(f) => {
        current = f
      }}
    />,
  )
  return {
    flow: () => {
      if (!current) throw new Error('no flow')
      return current
    },
  }
}

const needsConfirm = (n: number) => new ApiError(409, 'confirmation_required', 'x', { future_bookings: n })

describe('useConfirmFlow', () => {
  it('asks first, then shows the bookings warning and retries with confirm=true', async () => {
    const user = userEvent.setup()
    const { flow } = setup()
    const action = vi.fn<(c: boolean) => Promise<void>>().mockRejectedValueOnce(needsConfirm(3)).mockResolvedValueOnce(undefined)
    const onDone = vi.fn()
    const req: ConfirmRequest = { title: 'Eliminar clase', message: 'Se borran las clases.', confirmLabel: 'Eliminar', action, onDone }

    act(() => flow().ask(req))
    expect(screen.getByRole('dialog', { name: 'Eliminar clase' })).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(action).toHaveBeenLastCalledWith(false)
    expect(await screen.findByText(/Hay 3 reservas futuras/)).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Cancelar 3 reservas y seguir' }))
    expect(action).toHaveBeenLastCalledWith(true)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('run() succeeds without a dialog when nothing would be cancelled', async () => {
    const { flow } = setup()
    const action = vi.fn(async () => undefined)
    const onDone = vi.fn()
    let ok = false
    await act(async () => {
      ok = await flow().run({ title: 'Cambiar', confirmLabel: 'Guardar', action, onDone })
    })
    expect(ok).toBe(true)
    expect(action).toHaveBeenCalledWith(false)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('run() opens the bookings step on 409 and rethrows other errors', async () => {
    const { flow } = setup()
    let ok = true
    await act(async () => {
      ok = await flow().run({ title: 'Cambiar', confirmLabel: 'Guardar', action: () => Promise.reject(needsConfirm(1)) })
    })
    expect(ok).toBe(false)
    expect(screen.getByText(/Hay 1 reserva futura/)).toBeInTheDocument()

    const boom = new ApiError(409, 'capacity_below_bookings')
    await expect(flow().run({ title: 'x', confirmLabel: 'y', action: () => Promise.reject(boom) })).rejects.toBe(boom)
  })

  it('shows an error in the dialog when the confirmed action fails', async () => {
    const user = userEvent.setup()
    const { flow } = setup()
    act(() =>
      flow().ask({ title: 'Quitar', confirmLabel: 'Quitar', action: () => Promise.reject(new ApiError(409, 'last_admin')) }),
    )
    await user.click(screen.getByRole('button', { name: 'Quitar' }))
    expect(await screen.findByText('El gimnasio tiene que tener al menos un admin.')).toBeInTheDocument()
  })
})
