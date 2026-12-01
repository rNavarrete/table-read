// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RESEND_DELAY_SECONDS, SignInScreen } from './SignInScreen'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  window.history.pushState({}, '', '/')
})

async function submit(email: string) {
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: email },
  })
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Email me a sign-in link' }),
    )
  })
}

describe('SignInScreen', () => {
  it('sends a link and says to check your email', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, {}))
    render(<SignInScreen />)

    await submit('writer@example.com')

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/link',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'writer@example.com' }),
      }),
    )
    expect(screen.getByRole('heading', { name: 'Check your email' }))
    expect(screen.getByText('writer@example.com'))
  })

  it('offers "Send another" only after 30 seconds', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValue(jsonResponse(202, {}))
    render(<SignInScreen />)
    await submit('writer@example.com')

    expect(screen.queryByRole('button', { name: /Send another/ })).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime((RESEND_DELAY_SECONDS - 1) * 1000)
    })
    expect(screen.queryByRole('button', { name: /Send another/ })).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    const again = screen.getByRole('button', {
      name: "Didn't get it? Send another",
    })
    await act(async () => {
      fireEvent.click(again)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: /Send another/ })).toBeNull()
  })

  it('asks for an address before sending', async () => {
    render(<SignInScreen />)
    await submit('  ')
    expect(screen.getByRole('alert').textContent).toBe(
      'Enter your email address.',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows the throttling message from the server', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(429, {
        error: {
          code: 'SIGN_IN_THROTTLED',
          message:
            'Too many sign-in links were requested. Try again in an hour.',
        },
      }),
    )
    render(<SignInScreen />)
    await submit('writer@example.com')
    expect(screen.getByRole('alert').textContent).toBe(
      'Too many sign-in links were requested. Try again in an hour.',
    )
    expect(screen.getByLabelText('Email')).toBeTruthy()
  })

  it('says an expired link needs a new one', () => {
    window.history.pushState({}, '', '/signin?expired=1')
    render(<SignInScreen />)
    expect(screen.getByRole('status').textContent).toBe(
      'That link has expired — send a new one.',
    )
  })

  it('remembers where to go after signing in', async () => {
    window.history.pushState({}, '', '/signin?next=%2Fplan%3Fproject%3Dp-1')
    fetchMock.mockResolvedValue(jsonResponse(202, {}))
    render(<SignInScreen />)
    await submit('writer@example.com')
    expect(localStorage.getItem('tableread.signin.next')).toBe(
      '/plan?project=p-1',
    )
  })
})
