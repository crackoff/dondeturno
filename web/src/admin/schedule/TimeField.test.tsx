import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { TimeField } from './TimeField'

function Harness({ initial, onChange }: { initial: string; onChange: (v: string) => void }): ReactElement {
  const [v, setV] = useState(initial)
  return (
    <TimeField
      id="tf"
      label="Empieza"
      value={v}
      onChange={(x) => {
        setV(x)
        onChange(x)
      }}
    />
  )
}

describe('TimeField', () => {
  it('picks hours 00–23 and minutes, never AM/PM', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial="08:00" onChange={onChange} />)
    const hour = screen.getByRole('combobox', { name: 'Empieza: hora' })
    const minute = screen.getByRole('combobox', { name: 'Empieza: minutos' })
    expect(hour).toHaveValue('08')
    expect(screen.getAllByRole('option', { name: '23' })).toHaveLength(1)
    expect(screen.queryByText(/AM|PM|a\. ?m\.|p\. ?m\./i)).not.toBeInTheDocument()

    await user.selectOptions(hour, '18')
    expect(onChange).toHaveBeenLastCalledWith('18:00')
    await user.selectOptions(minute, '30')
    expect(onChange).toHaveBeenLastCalledWith('18:30')
    expect(hour).toHaveValue('18')
    expect(minute).toHaveValue('30')
  })

  it('shows a saved off-step minute', () => {
    render(<Harness initial="07:07" onChange={() => undefined} />)
    expect(screen.getByRole('combobox', { name: 'Empieza: minutos' })).toHaveValue('07')
  })
})
