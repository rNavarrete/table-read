import { expect, test, type APIRequestContext } from '@playwright/test'

// T12.1 acceptance: a hosted e2e signs in through the dev link.

async function devLink(request: APIRequestContext, email: string) {
  const res = await request.get('/api/v1/auth/dev-last-link', {
    params: { email },
  })
  expect(res.ok()).toBe(true)
  return ((await res.json()) as { link: string }).link
}

test('signs in with an emailed link, then signs out', async ({
  page,
  request,
}) => {
  const email = `writer.read-${Date.now()}@example.com`

  // Signed out, any page goes to /signin and remembers where it was going.
  await page.goto('/projects')
  await expect(page).toHaveURL(/\/signin\?next=%2Fprojects$/)
  await expect(
    page.getByRole('heading', { name: 'Sign in to Table Read' }),
  ).toBeVisible()

  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click()
  await expect(
    page.getByRole('heading', { name: 'Check your email' }),
  ).toBeVisible()

  // Opening the link only asks; it doesn't sign in.
  const link = await devLink(request, email)
  expect(new URL(link).pathname).toBe('/signin/confirm')
  await page.goto(link)
  await expect(
    page.getByRole('heading', { name: `Sign in as ${email}?` }),
  ).toBeVisible()
  // The token is dropped from the address bar.
  expect(page.url()).not.toContain('token=')

  await page.getByRole('button', { name: 'Sign in' }).click()

  // T12.3: no key yet, so Settings first.
  await expect(page).toHaveURL(/\/settings\?needsKey=1/)
  await expect(
    page.getByText('Table Read needs your Anthropic API key to work.'),
  ).toBeVisible()
  const keyField = page.getByLabel('Anthropic API key')
  await keyField.fill('sk-ant-api03-e2e-invalid-key-0000')
  await page.getByRole('button', { name: 'Add key' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    "Anthropic didn't accept this key.",
  )
  await keyField.fill('sk-ant-api03-e2e-working-key-AbCd')
  await page.getByRole('button', { name: 'Add key' }).click()
  await expect(page.getByTestId('key-status')).toHaveText(
    'Key ending AbCd · working',
  )
  await page.getByRole('link', { name: 'Continue' }).click()

  await expect(page).toHaveURL(/\/projects$/)
  await expect(
    page.getByRole('heading', { name: 'What are we writing?' }),
  ).toBeVisible()
  await expect(page.getByTestId('key-required-banner')).toHaveCount(0)

  const avatar = page.getByRole('button', { name: 'Account menu' })
  await expect(avatar).toHaveText('WR')
  await avatar.click()
  await expect(page.getByRole('menu')).toContainText(email)

  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/signin$/)

  // Signed out again: pages and the api are both closed.
  await page.goto('/projects')
  await expect(page).toHaveURL(/\/signin\?next=%2Fprojects$/)
  const me = await page.request.get('/api/v1/me')
  expect(me.status()).toBe(401)
})

test('a used link says it has expired', async ({ page, request }) => {
  const email = `again-${Date.now()}@example.com`
  await page.goto('/signin')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click()
  await expect(
    page.getByRole('heading', { name: 'Check your email' }),
  ).toBeVisible()
  const link = await devLink(request, email)

  await page.goto(link)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/settings/)

  await page.goto(link)
  await expect(
    page.getByRole('heading', {
      name: 'That link has expired — send a new one.',
    }),
  ).toBeVisible()
})

test('writes from another origin are refused', async ({ request }) => {
  const res = await request.post('/api/v1/auth/link', {
    data: { email: 'x@example.com' },
    headers: { Origin: 'https://evil.example' },
  })
  expect(res.status()).toBe(403)
})
