// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GOOGLE_FAILED,
  RESEND_DELAY_SECONDS,
  SignInScreen,
} from './SignInScreen'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const fetchMock = vi.fn()

/** Calls to the sign-in link endpoint, leaving out GET /auth/methods. */
function linkCalls() {
  return fetchMock.mock.calls.filter(([url]) => url === '/api/v1/auth/link')
}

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
    expect(linkCalls()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Send another/ })).toBeNull()
  })

  it('asks for an address before sending', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { google: false }))
    render(<SignInScreen />)
    await submit('  ')
    expect(screen.getByRole('alert').textContent).toBe(
      'Enter your email address.',
    )
    expect(linkCalls()).toHaveLength(0)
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

  it('confirms a deleted account', () => {
    window.history.pushState({}, '', '/signin?deleted=1')
    render(<SignInScreen />)
    expect(screen.getByRole('status').textContent).toBe(
      'Your account and all your projects were deleted.',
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

  describe('Continue with Google', () => {
    it('is offered when the server has Google sign-in, carrying next', async () => {
      window.history.pushState({}, '', '/signin?next=%2Fplan%3Fproject%3Dp-1')
      fetchMock.mockResolvedValue(jsonResponse(200, { google: true }))
      render(<SignInScreen />)
      const google = await screen.findByRole('link', {
        name: 'Continue with Google',
      })
      expect(google.getAttribute('href')).toBe(
        '/api/v1/auth/google/start?next=%2Fplan%3Fproject%3Dp-1',
      )
      expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/methods')
      // The email form is still there.
      expect(screen.getByLabelText('Email')).toBeTruthy()
    })

    it('is not offered when the server has none, or cannot say', async () => {
      fetchMock.mockRejectedValue(new Error('offline'))
      render(<SignInScreen />)
      await act(async () => {})
      expect(
        screen.queryByRole('link', { name: 'Continue with Google' }),
      ).toBeNull()
    })

    it('never sends next to another site', async () => {
      window.history.pushState({}, '', '/signin?next=%2F%2Fevil.example')
      fetchMock.mockResolvedValue(jsonResponse(200, { google: true }))
      render(<SignInScreen />)
      const google = await screen.findByRole('link', {
        name: 'Continue with Google',
      })
      expect(google.getAttribute('href')).toBe(
        '/api/v1/auth/google/start?next=%2Fprojects',
      )
    })

    it('says so when Google sign-in did not finish', () => {
      window.history.pushState({}, '', '/signin?error=google')
      fetchMock.mockResolvedValue(jsonResponse(200, { google: true }))
      render(<SignInScreen />)
      expect(screen.getByRole('status').textContent).toBe(GOOGLE_FAILED)
    })
  })
})
