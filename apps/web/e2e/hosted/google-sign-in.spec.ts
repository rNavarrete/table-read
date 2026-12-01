import { expect, test } from '@playwright/test'

// Continue with Google, against the fake Google that TABLEREAD_DEV_AUTH=1
// serves when no real Google client is configured. No test calls Google.

test('signs in with Google, then lands on Settings for a key', async ({
  page,
}) => {
  const email = `google.writer-${Date.now()}@example.com`

  await page.goto('/projects')
  await expect(page).toHaveURL(/\/signin\?next=%2Fprojects$/)
  await page.getByRole('link', { name: 'Continue with Google' }).click()

  // The fake Google's account picker.
  await expect(
    page.getByRole('heading', { name: 'Fake Google (test only)' }),
  ).toBeVisible()
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()

  // A new writer has no key yet, so Settings first, then where they were going.
  await expect(page).toHaveURL(/\/settings\?needsKey=1&next=%2Fprojects$/)
  await expect(
    page.getByText('Table Read needs your Anthropic API key to work.'),
  ).toBeVisible()
  const me = await page.request.get('/api/v1/me')
  expect(((await me.json()) as { email: string }).email).toBe(email)
})

test('cancelling at Google comes back to sign-in and says so', async ({
  page,
}) => {
  await page.goto('/signin?next=%2Fprojects')
  await page.getByRole('link', { name: 'Continue with Google' }).click()
  await page.getByRole('link', { name: 'Cancel' }).click()

  await expect(page).toHaveURL(/\/signin\?error=google&next=%2Fprojects$/)
  await expect(
    page.getByText(
      "Google sign-in didn't finish. Try again, or use an email link.",
    ),
  ).toBeVisible()
  const me = await page.request.get('/api/v1/me')
  expect(me.status()).toBe(401)
})
