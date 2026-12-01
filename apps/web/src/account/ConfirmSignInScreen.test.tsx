// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmSignInScreen } from './ConfirmSignInScreen'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const expired = {
  error: {
    code: 'SIGN_IN_LINK_EXPIRED',
    message: 'That link has expired — send a new one.',
  },
}

const me = {
  mode: 'hosted',
  email: 'writer@example.com',
  hasApiKey: true,
  keyHint: null,
  llmMode: 'real',
}

const fetchMock = vi.fn()
const assign = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(window, 'location', 'get').mockReturnValue({
    ...window.location,
    pathname: '/signin/confirm',
    search: '',
    hash: '#token=tok-123',
    assign,
  } as Location)
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  fetchMock.mockReset()
  assign.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ConfirmSignInScreen', () => {
  it('asks before signing in, and opening the page uses nothing up', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { email: 'writer@example.com' }),
    )
    render(<ConfirmSignInScreen />)

    expect(
      await screen.findByRole('heading', {
        name: 'Sign in as writer@example.com?',
      }),
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/auth/peek')
    expect(assign).not.toHaveBeenCalled()
  })

  it('signs in on the button and goes to the page asked for', async () => {
    localStorage.setItem('tableread.signin.next', '/plan?project=p-1')
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { email: 'writer@example.com' }))
      .mockResolvedValueOnce(jsonResponse(200, me))
    render(<ConfirmSignInScreen />)

    const button = await screen.findByRole('button', { name: 'Sign in' })
    await act(async () => {
      button.click()
    })

    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/verify')
    expect(fetchMock.mock.calls[1][1].body).toBe(
      JSON.stringify({ token: 'tok-123' }),
    )
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('/plan?project=p-1'),
    )
  })

  it('sends a writer without a key to the Account page first', async () => {
    localStorage.setItem('tableread.signin.next', '/plan?project=p-1')
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { email: 'writer@example.com' }))
      .mockResolvedValueOnce(jsonResponse(200, { ...me, hasApiKey: false }))
    render(<ConfirmSignInScreen />)

    const button = await screen.findByRole('button', { name: 'Sign in' })
    await act(async () => {
      button.click()
    })
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith(
        '/account?needsKey=1&next=%2Fplan%3Fproject%3Dp-1',
      ),
    )
  })

  it('shows the expired message for a used or expired link', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, expired))
    render(<ConfirmSignInScreen />)
    expect(
      await screen.findByRole('heading', {
        name: 'That link has expired — send a new one.',
      }),
    )
    expect(
      screen
        .getByRole('link', { name: 'Send a new link' })
        .getAttribute('href'),
    ).toBe('/signin')
  })

  it('shows the expired message when the link runs out before the click', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { email: 'writer@example.com' }))
      .mockResolvedValueOnce(jsonResponse(400, expired))
    render(<ConfirmSignInScreen />)
    const button = await screen.findByRole('button', { name: 'Sign in' })
    await act(async () => {
      button.click()
    })
    expect(
      await screen.findByRole('heading', {
        name: 'That link has expired — send a new one.',
      }),
    )
    expect(assign).not.toHaveBeenCalled()
  })
})
