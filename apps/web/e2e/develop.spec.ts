import { expect, test, type Page } from '@playwright/test'

// Develop mode (T13.2–T13.4, test plan "Develop"; UI spec §3a). Runs against
// the real api + the seeded fixture, whose `project.develop` is populated for
// "The Long Pour" (data contract §1b). No route interception: every add and
// every board toggle is the real `POST/DELETE /projects/{pid}/develop/…`.
//
// Shared-DB note (one worker, one seeded project for the whole run): this
// file only appends to `develop.ideas` and `develop.cards`. No other spec
// reads the Develop workspace, and Develop edits touch nothing Write, Plan,
// Review or Ledger render, so it is inert for them in either run order.

// Same reason as plan.spec.ts: fail the Google Fonts requests fast so a late
// font swap can't move elements under a click.
test.beforeEach(({ page }) =>
  page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.abort(),
  ),
)

function sidebar(page: Page) {
  return page.getByRole('navigation', { name: 'Develop sections' })
}

async function openSection(page: Page, name: string) {
  // Accessible names run number, name and count together ("01Spark5").
  await sidebar(page)
    .getByRole('button', { name: new RegExp(name) })
    .click()
}

test('Develop: overview, add an idea, put it on the board, open a character sheet, see the card', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/develop?project=proj-longpour')

  const main = page.getByTestId('develop-page')

  // Overview: the project's title heads the page.
  await expect(
    main.getByRole('heading', { level: 1, name: 'The Long Pour' }),
  ).toBeVisible()
  await expect(
    sidebar(page).getByRole('button', { name: /Overview/ }),
  ).toHaveAttribute('aria-current', 'page')

  // Spark: add an idea; it lands highlighted as New.
  await openSection(page, 'Spark')
  await expect(page).toHaveURL(/section=spark/)
  const idea = `The jukebox skips on the song Dad loved ${Date.now()}`
  const field = main.getByPlaceholder('Type an idea and press Enter')
  await field.fill(idea)
  await field.press('Enter')

  const row = main.locator('[data-new]', { hasText: idea })
  await expect(row).toBeVisible()
  await expect(row.getByText('New', { exact: true })).toBeVisible()
  await expect(field).toHaveValue('')

  // Add to board flips to "✓ On board".
  await row.getByRole('button', { name: 'Add to board' }).click()
  await expect(row.getByRole('button', { name: '✓ On board' })).toBeVisible()

  // People → Marta → Character sheet: image generation is not wired yet
  // (T13.6), so Generate is shown but disabled.
  await openSection(page, 'People')
  await expect(page).toHaveURL(/section=people/)
  await main
    .getByRole('button', { name: /Marta Vega/ })
    .first()
    .click()
  await expect(page).toHaveURL(/item=char-marta/)
  await expect(
    main.getByRole('heading', { level: 1, name: 'Marta Vega' }),
  ).toBeVisible()
  await main.getByRole('tab', { name: 'Character sheet' }).click()
  await expect(
    main.getByRole('tab', { name: 'Character sheet' }),
  ).toHaveAttribute('aria-selected', 'true')
  await expect(
    main.getByRole('button', { name: 'Generate', exact: true }),
  ).toBeDisabled()

  // Board: the new idea is there as a card, next to the fixture's four.
  await openSection(page, 'Board')
  await expect(page).toHaveURL(/section=board/)
  await expect(main.getByText(idea)).toBeVisible()
  await expect(
    main.getByText('Cash taped inside an ice machine.'),
  ).toBeVisible()
})

test('Develop works at phone width with no sideways scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/develop?project=proj-longpour&section=spark')
  await expect(sidebar(page)).toBeVisible()
  await expect(
    page
      .getByTestId('develop-page')
      .getByPlaceholder('Type an idea and press Enter'),
  ).toBeVisible()
  // The Develop area itself fits the screen: the sidebar strip scrolls on
  // its own and the page never pushes wider than the viewport. (The shared
  // top bar is wider than a phone in every mode; that predates Develop.)
  const fit = await page.getByTestId('develop-screen').evaluate((el) => ({
    width: el.getBoundingClientRect().width,
    overflow: el.scrollWidth - el.clientWidth,
  }))
  expect(fit.width).toBeLessThanOrEqual(390)
  expect(fit.overflow).toBeLessThanOrEqual(0)
})
