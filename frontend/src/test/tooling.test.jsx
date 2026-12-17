import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../app/App.jsx'

// Tooling smoke test only: proves Vitest + jsdom + RTL + jest-dom are wired.
// It does not test any business feature.
describe('test tooling', () => {
  it('renders the placeholder App', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'BIONS' })).toBeInTheDocument()
  })
})
