// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Me } from 'contract'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Avatar,
  DeleteAccountSection,
  ProfileSection,
  SessionsSection,
  SignInSection,
} from './AccountSections'
import { GOOGLE_OUTCOME_COPY } from './api'

function json(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const me: Me = {
  mode: 'hosted',
  email: 'rosa@example.com',
  hasApiKey: true,
  keyHint: 'AbCd',
  llmMode: 'real',
  displayName: null,
  avatarUrl: null,
}

const signInState = {
  email: 'rosa@example.com',
  googleAvailable: true,
  googleLinked: false,
  sessionCount: 2,
}

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

describe('Avatar', () => {
  it("shows Google's photo when there is one, else initials", () => {
    const { rerender, container } = render(
      <Avatar
        me={{ ...me, avatarUrl: 'https://lh3.googleusercontent.com/a' }}
      />,
    )
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      'https://lh3.googleusercontent.com/a',
    )
    rerender(<Avatar me={{ ...me, displayName: 'Rosa Diaz' }} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('RD')
  })
})

describe('ProfileSection', () => {
  it('saves the name and hands the new profile back', async () => {
    const saved = { ...me, displayName: 'Rosa Diaz' }
    fetchMock.mockResolvedValue(json(200, saved))
    const onSaved = vi.fn()
    render(<ProfileSection me={me} onSaved={onSaved} />)

    const save = screen.getByRole('button', { name: 'Save' })
    expect((save as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Rosa Diaz' },
    })
    await act(async () => {
      fireEvent.click(save)
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/account/profile',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ displayName: 'Rosa Diaz' }),
      }),
    )
    expect(onSaved).toHaveBeenCalledWith(saved)
    expect(screen.getByRole('status').textContent).toBe('Saved.')
  })

  it('says so when the name cannot be saved', async () => {
    fetchMock.mockResolvedValue(json(500, {}))
    render(<ProfileSection me={me} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Rosa' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })
    expect(screen.getByRole('alert').textContent).toBe(
      "We couldn't save your name. Try again shortly.",
    )
  })
})

describe('SignInSection', () => {
  it('lists email links and offers to link Google', async () => {
    fetchMock.mockResolvedValue(json(200, signInState))
    render(<SignInSection />)
    const link = await screen.findByRole('link', { name: 'Link Google' })
    expect(link.getAttribute('href')).toBe(
      '/api/v1/auth/google/start?next=%2Faccount&link=1',
    )
    expect(screen.getByText('Always on'))
    expect(screen.getByText('Not linked'))
  })

  it('unlinks Google', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { ...signInState, googleLinked: true }))
      .mockResolvedValueOnce(json(200, signInState))
    render(<SignInSection />)
    const unlink = await screen.findByRole('button', { name: 'Unlink' })
    await act(async () => {
      fireEvent.click(unlink)
    })
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/account/sign-in/google',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(screen.getByRole('link', { name: 'Link Google' }))
  })

  it('hides Google where the server does not offer it', async () => {
    fetchMock.mockResolvedValue(
      json(200, { ...signInState, googleAvailable: false }),
    )
    render(<SignInSection />)
    await screen.findByText('Always on')
    expect(screen.queryByText('Google')).toBeNull()
  })

  it.each(Object.entries(GOOGLE_OUTCOME_COPY))(
    'reports ?google=%s after coming back from Google',
    async (outcome, copy) => {
      window.history.pushState({}, '', `/account?google=${outcome}`)
      fetchMock.mockResolvedValue(json(200, signInState))
      render(<SignInSection />)
      expect((await screen.findByRole('status')).textContent).toBe(copy)
    },
  )
})

describe('SessionsSection', () => {
  it('counts devices and signs out everywhere', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    fetchMock
      .mockResolvedValueOnce(json(200, signInState))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    render(<SessionsSection />)
    expect(await screen.findByText('Signed in on 2 devices.'))
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Sign out everywhere' }),
      )
    })
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/account/sessions/sign-out-everywhere',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(assign).toHaveBeenCalledWith('/signin')
  })
})

describe('DeleteAccountSection', () => {
  it('stays disabled until the email is typed, then deletes and signs out', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    render(<DeleteAccountSection email="rosa@example.com" />)
    const button = screen.getByRole('button', { name: 'Delete account' })
    const field = screen.getByLabelText(/to confirm/)
    expect(button).toHaveProperty('disabled', true)
    fireEvent.change(field, { target: { value: 'rosa@example.co' } })
    expect(button).toHaveProperty('disabled', true)
    fireEvent.change(field, { target: { value: ' Rosa@Example.com ' } })
    expect(button).toHaveProperty('disabled', false)
    await act(async () => {
      fireEvent.click(button)
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/account/delete',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ confirmEmail: 'Rosa@Example.com' }),
      }),
    )
    expect(assign).toHaveBeenCalledWith('/signin?deleted=1')
  })

  it('says so when the delete fails and keeps the account', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    fetchMock.mockResolvedValueOnce(
      json(400, {
        error: {
          code: 'VALIDATION',
          message: 'Type your email address exactly to confirm.',
        },
      }),
    )
    render(<DeleteAccountSection email="rosa@example.com" />)
    fireEvent.change(screen.getByLabelText(/to confirm/), {
      target: { value: 'rosa@example.com' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    })
    expect(screen.getByRole('alert').textContent).toBe(
      'Type your email address exactly to confirm.',
    )
    expect(assign).not.toHaveBeenCalled()
  })
})
