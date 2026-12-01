// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Me } from 'contract'
import { KEY_REQUIRED_COPY, KeyRequiredBanner } from './KeyRequiredBanner'

const me: Me = {
  mode: 'hosted',
  email: 'w@example.com',
  hasApiKey: false,
  keyHint: null,
  llmMode: 'real',
  displayName: null,
  avatarUrl: null,
}

afterEach(cleanup)

describe('KeyRequiredBanner (the read-only gate)', () => {
  it('tells a hosted writer without a key that projects are read-only', () => {
    render(<KeyRequiredBanner me={me} />)
    expect(screen.getByText(KEY_REQUIRED_COPY))
    expect(
      screen
        .getByRole('link', { name: 'Add it in Settings' })
        .getAttribute('href'),
    ).toBe('/settings')
  })

  it.each([
    ['with a working key', { ...me, hasApiKey: true }],
    ['running locally', { ...me, mode: 'local' as const, email: null }],
    ['before /me answers', null],
  ])('stays hidden %s', (_label, value) => {
    render(<KeyRequiredBanner me={value} />)
    expect(screen.queryByTestId('key-required-banner')).toBeNull()
  })
})
