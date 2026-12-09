// Popups over popups (a confirmation over the class form): Escape closes only the top one, Tab stays inside it.
import { render, screen } from '@testing-library/react'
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

describe('stacked dialogs', () => {
  it('Escape closes only the top dialog and Tab cycles inside it', async () => {
    const user = userEvent.setup()
    render(<Stack />)
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(screen.getByRole('dialog', { name: 'Eliminar clase' })).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Cerrar confirmación' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Sí, eliminar' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Cerrar confirmación' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Sí, eliminar' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Eliminar clase' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Nueva clase' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Eliminar' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
