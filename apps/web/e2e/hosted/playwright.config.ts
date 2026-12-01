import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WEB_DIR = path.resolve(__dirname, '../..')
const PORT = Number(process.env.E2E_HOSTED_PORT ?? 8200)

/**
 * Hosted-mode e2e (T12.1): one server, the api in `TABLEREAD_MODE=hosted`
 * serving the built web app from its own origin, exactly as a hosted deploy
 * runs. No Vite dev server: the Origin check, the Secure session cookie and
 * the signed-out redirect are what's under test. Run with `make e2e-hosted`.
 */
export default defineConfig({
  testDir: __dirname,
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'hosted', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'bash e2e/hosted/start-api.sh',
    cwd: WEB_DIR,
    env: { E2E_HOSTED_PORT: String(PORT) },
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
})
