import { expect, test, type Page } from '@playwright/test'

// T12.5: type your email to delete the account; its projects go with it and
// the address can start over with nothing.

async function signIn(page: Page, email: string) {
  await page.goto('/signin')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click()
  await expect(
    page.getByRole('heading', { name: 'Check your email' }),
  ).toBeVisible()
  const res = await page.request.get('/api/v1/auth/dev-last-link', {
    params: { email },
  })
  const { link } = (await res.json()) as { link: string }
  await page.goto(link)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/account/)
}

test('deletes the account and everything in it', async ({ page, baseURL }) => {
  const email = `leaving-${Date.now()}@example.com`
  await signIn(page, email)
  const keyed = await page.request.put('/api/v1/account/api-key', {
    headers: { Origin: baseURL! },
    data: { apiKey: 'sk-ant-api03-e2e-working-key-AbCd' },
  })
  expect(keyed.status()).toBe(200)
  const created = await page.request.post('/api/v1/projects', {
    headers: { Origin: baseURL!, 'Idempotency-Key': `e2e-leaving-${email}` },
    data: {
      title: 'Soon Gone',
      premise: '',
      format: {
        genre: 'drama',
        runtimeMinutes: 30,
        actCount: 3,
        coldOpen: false,
        tag: false,
        serialization: 0.5,
      },
    },
  })
  expect(created.status()).toBe(201)

  await page.goto('/account')
  const button = page.getByRole('button', { name: 'Delete account' })
  await expect(button).toBeDisabled()
  await page.getByLabel(/to confirm/).fill(email)
  await expect(button).toBeEnabled()
  await button.click()

  await expect(page).toHaveURL(/\/signin\?deleted=1$/)
  await expect(page.getByRole('status')).toHaveText(
    'Your account and all your projects were deleted.',
  )
  expect((await page.request.get('/api/v1/me')).status()).toBe(401)

  // The same address starts over with nothing.
  await signIn(page, email)
  await page.goto('/projects')
  await expect(page.getByText('Soon Gone')).toHaveCount(0)
})
