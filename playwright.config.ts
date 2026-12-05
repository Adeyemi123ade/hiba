import { defineConfig, devices } from '@playwright/test'

/**
 * Browser tests (HPD-185). Two kinds:
 *
 * - e2e/*.mock.spec.ts: the real built app in a real browser, with Supabase answered by a stand-in
 *   inside the test (e2e/fake-supabase.ts). Runs anywhere, including CI, with no accounts or keys.
 * - e2e/*.staging.spec.ts: the full journey against the STAGING Supabase
 *   project. Runs only when the E2E_* staging settings are present (see HIBA_DEPLOYMENT_ARCHITECTURE.md).
 *   It never touches production.
 */
const staging = Boolean(process.env.E2E_SUPABASE_URL && process.env.E2E_SUPABASE_ANON_KEY)
const supabaseUrl = staging ? process.env.E2E_SUPABASE_URL! : 'https://fake.supabase.test'
const anonKey = staging ? process.env.E2E_SUPABASE_ANON_KEY! : 'eyJmYWtl.eyJmYWtlLWFub24ta2V5.ZmFrZQ'  // shaped like a real key; not a real key
const port = 4173

export default defineConfig({
  testDir: 'e2e',
  // Staging runs only the staging journey; the stand-in tests expect the fake Supabase address.
  testMatch: staging ? /\.staging\.spec\.ts$/ : /\.mock\.spec\.ts$/,
  timeout: staging ? 120_000 : 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // Built with the test Supabase address, so the app never talks to production.
    command: `npx vite build --mode e2e && npx vite preview --port ${port} --strictPort`,
    port,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { VITE_SUPABASE_URL: supabaseUrl, VITE_SUPABASE_ANON_KEY: anonKey },
  },
})
