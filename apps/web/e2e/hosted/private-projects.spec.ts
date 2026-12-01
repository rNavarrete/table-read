import { expect, test, type Page } from '@playwright/test'

// T12.2: a second writer can't see or open the first writer's project.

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
  await expect(page).toHaveURL(/\/settings/)
}

test("a writer never sees another writer's project", async ({
  browser,
  baseURL,
}) => {
  const stamp = Date.now()
  const a = await (await browser.newContext()).newPage()
  const b = await (await browser.newContext()).newPage()

  await signIn(a, `first-${stamp}@example.com`)
  const keyed = await a.request.put('/api/v1/account/api-key', {
    headers: { Origin: baseURL! },
    data: { apiKey: 'sk-ant-api03-e2e-working-key-AbCd' },
  })
  expect(keyed.status()).toBe(200)
  const created = await a.request.post('/api/v1/projects', {
    headers: { Origin: baseURL!, 'Idempotency-Key': `e2e-private-${stamp}` },
    data: {
      title: 'Only Mine',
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
  const { id } = (await created.json()) as { id: string }
  await a.goto('/projects')
  await expect(a.getByText('Only Mine')).toBeVisible()

  await signIn(b, `second-${stamp}@example.com`)
  await b.goto('/projects')
  // B has no key: read-only, and told so.
  await expect(b.getByTestId('key-required-banner')).toBeVisible()
  await expect(
    b.getByRole('heading', { name: 'What are we writing?' }),
  ).toBeVisible()
  await expect(b.getByText('Only Mine')).toHaveCount(0)
  const res = await b.request.get(`/api/v1/projects/${id}`)
  expect(res.status()).toBe(404)
})
