// Popups over popups (a confirmation over the class form): Escape closes only the top one, Tab stays inside it,
// and page scrolling comes back only when the last one closes.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { Button, Dialog } from '@/ui'

function Stack(): ReactElement {
  const [outer, setOuter] = useState(true)
  const [inner, setInner] = useState(false)
  return (
    <>
      <Dialog open={outer} onClose={() => setOuter(false)} title="Nueva clase" closeLabel="Cerrar">
        <Button onClick={() => setInner(true)}>Eliminar</Button>
      </Dialog>
      <Dialog open={inner} onClose={() => setInner(false)} title="Eliminar clase" closeLabel="Cerrar confirmación">
        <Button>Sí, eliminar</Button>
      </Dialog>
    </>
  )
}

/** Deleting a class: accepting the confirmation closes it and the form under it in one update. */
function DeleteFlow(): ReactElement {
  const [open, setOpen] = useState<'form' | 'confirm' | null>('form')
  return (
    <>
      <Dialog open={open !== null} onClose={() => setOpen(null)} title="Editar clase" closeLabel="Cerrar">
        <Button onClick={() => setOpen('confirm')}>Eliminar</Button>
      </Dialog>
      <Dialog open={open === 'confirm'} onClose={() => setOpen('form')} title="Eliminar clase" closeLabel="Cerrar confirmación">
        <Button onClick={() => setOpen(null)}>Sí, eliminar</Button>
      </Dialog>
    </>
  )
}

describe('stacked dialogs', () => {
  it('Escape closes only the top dialog and Tab cycles inside it', async () => {
    const user = userEvent.setup()
    render(<Stack />)
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    const top = within(screen.getByRole('dialog', { name: 'Eliminar clase' }))

    expect(top.getByRole('button', { name: 'Cerrar confirmación' })).toHaveFocus()
    await user.tab()
    expect(top.getByRole('button', { name: 'Sí, eliminar' })).toHaveFocus()
    await user.tab()
    expect(top.getByRole('button', { name: 'Cerrar confirmación' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(top.getByRole('button', { name: 'Sí, eliminar' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Eliminar clase' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Nueva clase' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Eliminar' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('unlocks page scrolling when both dialogs close together', async () => {
    const user = userEvent.setup()
    render(<DeleteFlow />)
    expect(document.body.style.overflow).toBe('hidden')
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(document.body.style.overflow).toBe('hidden')

    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })

  it('keeps scrolling locked while the dialog under the closed one is still open', async () => {
    const user = userEvent.setup()
    render(<Stack />)
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Nueva clase' })).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')

    await user.keyboard('{Escape}')
    expect(document.body.style.overflow).toBe('')
  })
})
