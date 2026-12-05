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
  // A pasting slip (5 Dec 2026: "on<tab>" before the key) also stops the build instead of breaking sign-in.
  const problem = settingsFormatProblem(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_ANON_KEY!)
  if (problem) throw new Error(`${problem} Fix it in Vercel > Settings > Environment Variables, then redeploy. The previous deployment stays live.`)
}

/** Checks the shape only (never the secret itself): a Supabase address, and an anon or publishable key. */
export function settingsFormatProblem(url: string, key: string): string | null {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url)) return 'VITE_SUPABASE_URL must look like https://xxxx.supabase.co, with nothing before or after it.'
  if (!/^(eyJ[\w-]+\.[\w-]+\.[\w-]+|sb_publishable_[\w-]+)$/.test(key)) {
    return 'VITE_SUPABASE_ANON_KEY is not in the right format: it must start with eyJ (or sb_publishable_), with no spaces, tabs or other text before or after it.'
  }
  return null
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
