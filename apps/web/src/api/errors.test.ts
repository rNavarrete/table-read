// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toApiError } from './errors'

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
