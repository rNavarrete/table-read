// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, toApiError, writerKeyMessage } from './errors'
import { structureErrorMessage } from '../ledger/structure/structureErrors'

const assign = vi.fn()

function mockLocation(pathname: string, search = '') {
  vi.spyOn(window, 'location', 'get').mockReturnValue({
    ...window.location,
    pathname,
    search,
    assign,
  } as Location)
}

function unauthenticated(): Response {
  return new Response(
    JSON.stringify({
      error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' },
    }),
    { status: 401 },
  )
}

afterEach(() => {
  assign.mockReset()
  vi.restoreAllMocks()
})

describe('toApiError when the session has ended (T12.1)', () => {
  it('sends the writer to sign in and back to this page', async () => {
    mockLocation('/plan', '?project=p-1')
    const error = await toApiError(unauthenticated())
    expect(error.code).toBe('UNAUTHENTICATED')
    expect(assign).toHaveBeenCalledWith('/signin?next=%2Fplan%3Fproject%3Dp-1')
  })

  it('stays put on the sign-in pages and when asked not to redirect', async () => {
    mockLocation('/signin/confirm')
    await toApiError(unauthenticated())
    mockLocation('/projects')
    await toApiError(unauthenticated(), { redirectWhenSignedOut: false })
    expect(assign).not.toHaveBeenCalled()
  })

  it('leaves other errors alone', async () => {
    mockLocation('/projects')
    await toApiError(
      new Response(
        JSON.stringify({ error: { code: 'NOT_FOUND', message: 'x' } }),
        { status: 404 },
      ),
    )
    expect(assign).not.toHaveBeenCalled()
  })
})

describe('writer key failures (T12.4)', () => {
  const rejected = new ApiError(409, {
    code: 'API_KEY_INVALID',
    message: 'Anthropic rejected your API key. Replace it in Settings.',
  })

  it.each([
    ['API_KEY_REQUIRED', 'Add your Anthropic API key in Settings to use this.'],
    [
      'API_KEY_INVALID',
      'Anthropic rejected your API key. Replace it in Settings.',
    ],
    [
      'API_CREDITS_EXHAUSTED',
      'Your Anthropic account is out of credits or hit its spend limit.',
    ],
    [
      'LLM_RATE_LIMITED',
      'Anthropic is limiting requests on your account. Paused — continue in a minute.',
    ],
  ])('shows %s as the server says it', (code, message) => {
    expect(writerKeyMessage(new ApiError(409, { code, message }))).toBe(message)
  })

  it('leaves other errors to each screen', () => {
    expect(
      writerKeyMessage(
        new ApiError(503, { code: 'LLM_UNAVAILABLE', message: 'x' }),
      ),
    ).toBeNull()
    expect(writerKeyMessage(new Error('x'))).toBeNull()
  })

  it('a rejected key is not shown as the AI being unavailable', () => {
    expect(structureErrorMessage(rejected)).toBe(rejected.message)
    expect(
      structureErrorMessage(
        new ApiError(503, { code: 'LLM_UNAVAILABLE', message: 'x' }),
      ),
    ).toBe('The AI service is unavailable right now. Nothing was saved.')
  })
})
