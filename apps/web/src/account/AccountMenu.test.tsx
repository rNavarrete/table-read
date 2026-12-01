// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Me } from 'contract'
import { AccountMenu } from './AccountMenu'
import { initialsFor, safeNext } from './api'

const hostedMe: Me = {
  mode: 'hosted',
  email: 'rolando.navarrete@example.com',
  hasApiKey: false,
  keyHint: null,
  llmMode: 'real',
  displayName: null,
  avatarUrl: null,
}

const localMe: Me = { ...hostedMe, mode: 'local', email: null }

const fetchMock = vi.fn()
const assign = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(window, 'location', 'get').mockReturnValue({
    ...window.location,
    assign,
  } as Location)
})

afterEach(() => {
  cleanup()
  fetchMock.mockReset()
  assign.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('AccountMenu', () => {
  it("shows the writer's initials and opens email, Account, Sign out", () => {
    const onOpenSettings = vi.fn()
    render(<AccountMenu me={hostedMe} onOpenSettings={onOpenSettings} />)
    const avatar = screen.getByRole('button', { name: 'Account menu' })
    expect(avatar.textContent).toBe('RN')

    fireEvent.click(avatar)
    expect(screen.getByText('rolando.navarrete@example.com'))
    const items = screen.getAllByRole('menuitem').map((el) => el.textContent)
    expect(items).toEqual(['Account', 'Sign out'])

    fireEvent.click(screen.getByRole('menuitem', { name: 'Account' }))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('signs out and goes to the sign-in page', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    render(<AccountMenu me={hostedMe} onOpenSettings={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/signout',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(assign).toHaveBeenCalledWith('/signin')
  })

  it('has no Sign out when running locally', () => {
    render(<AccountMenu me={localMe} onOpenSettings={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getByText('Running on this computer'))
    expect(screen.queryByRole('menuitem', { name: 'Sign out' })).toBeNull()
  })

  it('closes on Escape', () => {
    render(<AccountMenu me={hostedMe} onOpenSettings={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('initialsFor', () => {
  it.each([
    ['rolando.navarrete@x.com', 'RN'],
    ['dana@x.com', 'DA'],
    ['j_smith+tr@x.com', 'JS'],
    [null, ''],
  ])('%s → %s', (email, initials) => {
    expect(initialsFor(email)).toBe(initials)
  })
})

describe('safeNext', () => {
  it.each([
    ['/plan?project=p-1', '/plan?project=p-1'],
    ['//evil.example/x', '/projects'],
    ['https://evil.example', '/projects'],
    ['/signin', '/projects'],
    [null, '/projects'],
  ])('%s → %s', (next, expected) => {
    expect(safeNext(next)).toBe(expected)
  })
})
