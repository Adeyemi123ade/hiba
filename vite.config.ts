import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

/**
 * On Vercel, a build without the Supabase settings stops with an error instead of going live.
 * Vercel then keeps the last working version online, so people never land on a broken Hiba
 * (5 Dec 2026: Production lost its settings and the live site showed a setup message).
 */
function requireSupabaseSettings(mode: string) {
  if (!process.env.VERCEL) return
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].filter((k) => !env[k]?.trim())
  if (missing.length) {
    throw new Error(
      `${missing.join(' and ')} missing for this Vercel ${process.env.VERCEL_ENV ?? ''} build. `
      + 'Add them in Vercel > Settings > Environment Variables for this environment, then redeploy. '
      + 'The previous deployment stays live.',
    )
  }
}

/** Runs the check above when building (not for the dev server or tests). */
const supabaseSettingsGuard: Plugin = {
  name: 'hiba-require-supabase-settings',
  configResolved(config) {
    if (config.command === 'build') requireSupabaseSettings(config.mode)
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), supabaseSettingsGuard],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
