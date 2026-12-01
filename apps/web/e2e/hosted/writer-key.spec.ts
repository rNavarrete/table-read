import { expect, test, type Page } from '@playwright/test'

// T12.4: AI runs on the writer's own key. An import on a validated test key
// completes (the hosted e2e server lands writers' calls on the mock); a
// writer without a key is refused before anything runs.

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
  await expect(page).toHaveURL(/\/(settings|account)/)
}

const SCRIPT = 'INT. BAR - NIGHT\n\nMarta wipes the counter.\n'

function importBody(title: string) {
  return { title, source: { format: 'fountain', content: SCRIPT } }
}

test('an import runs on the writer’s own key', async ({ page, baseURL }) => {
  const stamp = Date.now()
  await signIn(page, `keyed-${stamp}@example.com`)
  const keyed = await page.request.put('/api/v1/account/api-key', {
    headers: { Origin: baseURL! },
    data: { apiKey: 'sk-ant-api03-e2e-working-key-AbCd' },
  })
  expect(keyed.status()).toBe(200)

  const res = await page.request.post('/api/v1/projects/import', {
    headers: { Origin: baseURL!, 'Idempotency-Key': `e2e-key-${stamp}` },
    data: importBody('On My Key'),
  })
  expect(res.status()).toBe(200)
  const text = await res.text()
  expect(text).toContain('event: complete')
  expect(text).not.toContain('event: failed')

  await page.goto('/projects')
  await expect(page.getByText('On My Key')).toBeVisible()
})

test('without a key, an import is refused before it runs', async ({
  page,
  baseURL,
}) => {
  const stamp = Date.now()
  await signIn(page, `keyless-${stamp}@example.com`)
  const res = await page.request.post('/api/v1/projects/import', {
    headers: { Origin: baseURL!, 'Idempotency-Key': `e2e-nokey-${stamp}` },
    data: importBody('Never Runs'),
  })
  expect(res.status()).toBe(409)
  const body = (await res.json()) as { error: { code: string } }
  expect(body.error.code).toBe('API_KEY_REQUIRED')
})
