// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NEEDS_KEY_COPY, PRIVACY_COPY, SettingsScreen } from './SettingsScreen'

function json(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const hostedMe = {
  mode: 'hosted',
  email: 'writer@example.com',
  hasApiKey: false,
  keyHint: null,
  llmMode: 'real',
}
const noKey = {
  keyHint: null,
  status: null,
  lastValidatedAt: null,
  warning: null,
}
const working = {
  keyHint: 'AbCd',
  status: 'ok',
  lastValidatedAt: '2026-12-01T00:00:00Z',
  warning: null,
}

let keyState: unknown = noKey
const fetchMock = vi.fn()

function route(url: string, init?: RequestInit): Promise<Response> {
  if (url === '/api/v1/me') return Promise.resolve(json(200, hostedMe))
  if (url === '/api/v1/account/api-key' && !init?.method)
    return Promise.resolve(json(200, keyState))
  if (url === '/api/v1/account/sign-in')
    return Promise.resolve(
      json(200, {
        email: 'writer@example.com',
        googleAvailable: false,
        googleLinked: false,
        sessionCount: 1,
      }),
    )
  return Promise.resolve(json(500, {}))
}

beforeEach(() => {
  keyState = noKey
  fetchMock.mockImplementation(route)
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

async function renderSettings() {
  render(<SettingsScreen />)
  return screen.findByTestId('key-status')
}

describe('SettingsScreen key states', () => {
  it('no key yet: offers Add key, the guide and the privacy text', async () => {
    const status = await renderSettings()
    expect(status.textContent).toBe('No key yet')
    expect(screen.getByRole('button', { name: 'Add key' }))
    expect(screen.getByText(/Set a monthly spend limit on that key/))
    expect(screen.getByText(PRIVACY_COPY))
  })

  it('working key: shows the hint with Replace and Remove', async () => {
    keyState = working
    const status = await renderSettings()
    expect(status.textContent).toBe('Key ending AbCd · working')
    expect(screen.getByRole('button', { name: 'Replace' }))
    expect(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.queryByLabelText('Anthropic API key')).toBeNull()
  })

  it('rejected key: says to replace it', async () => {
    keyState = { ...working, status: 'invalid' }
    const status = await renderSettings()
    expect(status.textContent).toContain('Anthropic rejected it')
  })

  it('out of credits: says so', async () => {
    keyState = { ...working, status: 'out_of_credits' }
    const status = await renderSettings()
    expect(status.textContent).toContain('out of credits')
  })

  it('unchecked key: says it is not checked yet', async () => {
    keyState = { ...working, lastValidatedAt: null }
    const status = await renderSettings()
    expect(status.textContent).toBe('Key ending AbCd · not checked yet')
  })

  it('needsKey: explains why the writer landed here', async () => {
    window.history.pushState({}, '', '/settings?needsKey=1')
    await renderSettings()
    expect(screen.getByText(NEEDS_KEY_COPY))
  })
})

describe('SettingsScreen key actions', () => {
  it('adds a key, clears the field and offers to continue', async () => {
    window.history.pushState({}, '', '/settings?needsKey=1&next=%2Fplan')
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? Promise.resolve(json(200, working))
        : route(url, init),
    )
    await renderSettings()
    fireEvent.change(screen.getByLabelText('Anthropic API key'), {
      target: { value: 'sk-ant-api03-secret-AbCd' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add key' }))
    })
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(put?.[1]?.body).toBe(
      JSON.stringify({ apiKey: 'sk-ant-api03-secret-AbCd' }),
    )
    expect(screen.getByTestId('key-status').textContent).toBe(
      'Key ending AbCd · working',
    )
    expect(screen.queryByText(NEEDS_KEY_COPY)).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Continue' }).getAttribute('href'),
    ).toBe('/plan')
    expect(document.body.textContent).not.toContain('secret')
  })

  it('shows Anthropic rejecting the key', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? Promise.resolve(
            json(422, {
              error: {
                code: 'API_KEY_INVALID',
                message: "Anthropic didn't accept this key.",
              },
            }),
          )
        : route(url, init),
    )
    await renderSettings()
    fireEvent.change(screen.getByLabelText('Anthropic API key'), {
      target: { value: 'sk-ant-api03-wrong-key-0000' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add key' }))
    })
    expect(screen.getByRole('alert').textContent).toBe(
      "Anthropic didn't accept this key.",
    )
    expect(
      (screen.getByLabelText('Anthropic API key') as HTMLInputElement).value,
    ).toBe('')
  })

  it('shows the warning when the key could not be checked', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? Promise.resolve(
            json(200, {
              ...working,
              lastValidatedAt: null,
              warning:
                "Saved, but we couldn't check it with Anthropic just now.",
            }),
          )
        : route(url, init),
    )
    await renderSettings()
    fireEvent.change(screen.getByLabelText('Anthropic API key'), {
      target: { value: 'sk-ant-api03-maybe-fine-AbCd' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add key' }))
    })
    expect(screen.getByText(/couldn't check it with Anthropic/))
  })

  it('removes the key', async () => {
    keyState = working
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? Promise.resolve(new Response(null, { status: 204 }))
        : route(url, init),
    )
    await renderSettings()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    })
    await waitFor(() =>
      expect(screen.getByTestId('key-status').textContent).toBe('No key yet'),
    )
  })
})
