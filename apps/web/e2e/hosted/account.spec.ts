import { expect, test, type Page } from '@playwright/test'

// The Account page: name, linking Google (the fake Google that
// TABLEREAD_DEV_AUTH=1 serves), and signing out everywhere.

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

test('names yourself, links Google, then signs out everywhere', async ({
  browser,
}) => {
  const stamp = Date.now()
  const email = `account-${stamp}@example.com`
  const laptop = await (await browser.newContext()).newPage()
  const phone = await (await browser.newContext()).newPage()
  await signIn(laptop, email)
  await signIn(phone, email)

  await laptop.goto('/account')
  await expect(
    laptop.getByRole('heading', { name: 'Account', level: 1 }),
  ).toBeVisible()

  // Profile.
  await laptop.getByLabel('Name').fill('Rosa Diaz')
  await laptop.getByRole('button', { name: 'Save' }).click()
  await expect(laptop.getByText('Saved.')).toBeVisible()

  // Link Google, through the fake Google, with a different address.
  await laptop.getByRole('link', { name: 'Link Google' }).click()
  await laptop.getByLabel('Email').fill(`rosa-${stamp}@gmail.example`)
  await laptop.getByRole('button', { name: 'Continue' }).click()
  await expect(laptop).toHaveURL(/\/account\?google=linked$/)
  await expect(
    laptop.getByText('Google is linked. You can sign in with it from now on.'),
  ).toBeVisible()
  await expect(laptop.getByRole('button', { name: 'Unlink' })).toBeVisible()

  // Two devices, then none.
  await expect(laptop.getByText('Signed in on 2 devices.')).toBeVisible()
  await laptop.getByRole('button', { name: 'Sign out everywhere' }).click()
  await expect(laptop).toHaveURL(/\/signin/)
  expect((await phone.request.get('/api/v1/me')).status()).toBe(401)

  // Google now signs in to the same account.
  await laptop.getByRole('link', { name: 'Continue with Google' }).click()
  await laptop.getByLabel('Email').fill(`rosa-${stamp}@gmail.example`)
  await laptop.getByRole('button', { name: 'Continue' }).click()
  const me = await laptop.request.get('/api/v1/me')
  const body = (await me.json()) as { email: string; displayName: string }
  expect(body.email).toBe(email)
  expect(body.displayName).toBe('Rosa Diaz')
})
