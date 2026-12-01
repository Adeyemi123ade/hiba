# Hiba deployment architecture

**Updated:** 2 December 2026 · **Jira:** HPD-185 (with HPD-182 for CI) · **Audit items:** D-1 to D-5, T-1

How Hiba moves from a developer's laptop to real users, and how to undo a bad release.

## 1. Environments

| | Development | Staging (test) | Production |
|---|---|---|---|
| Who uses it | One developer | The team, browser tests, Vercel previews | Real users |
| Website | `npm run dev` on a laptop | Vercel **Preview** deployments (one per pull request) | Vercel **Production**: https://hiba-neon.vercel.app |
| Supabase project | Staging (never production) | `qlqajbhzyorrturnlfmm` | `dyqmzgebcbalboecncjv` |
| Database | Staging database | Staging database | Production database |
| LinkedIn | Staging redirect; test accounts only | Staging redirect; test accounts only | Production redirect |
| Data | Test data only | Test data only, can be wiped | Real user data |

**Rule:** nothing but the production website and production functions talks to the production project. Pull request previews, local development and the browser tests use staging.

## 2. Flow of a change

```
branch from main ──► pull request ──► checks run ──► review ──► merge to main ──► production
                         │                 │
                         │                 ├─ CI (ci.yml): type check, lint, unit/function/database tests, build, npm audit
                         │                 └─ Browser tests (browser-tests.yml): stand-in Supabase always; staging journey when secrets are set
                         └─ Vercel preview built against STAGING, for clicking through by hand
```

- `main` is the only branch that deploys to production.
- **Branch protection on `main`** (GitHub > Settings > Branches): require a pull request and the `checks` and `browser` jobs to pass. Turn this on after PR #65 is merged (HPD-182).
- One pull request per Jira ticket. No commits straight to `main`.

## 3. Automatic checks

| Workflow | Runs | What it checks |
|---|---|---|
| `.github/workflows/ci.yml` | every PR and push to main | `tsc -b`, `npm run lint`, `npm test` (unit, function and database tests), `vite build`, `npm audit --omit=dev --audit-level=high` |
| `.github/workflows/browser-tests.yml` | every PR and push to main | Type check of `e2e/`; Playwright on phone and desktop sizes with a stand-in Supabase (admin page, paused accounts, the full journey); the staging journey when staging secrets exist |

**Database tests:** `supabase/tests/*.db.test.ts` apply **every migration in order** to a throwaway Postgres (PGlite) and test the access rules. A migration that fails to apply, or that weakens the rules, fails CI before it reaches any real database.

## 4. Secrets and settings

Never commit secrets. `.env*` and `*.local` are git-ignored. Only the public anon key is in the browser.

| Where | Setting | Development | Staging | Production |
|---|---|---|---|---|
| Vercel > Environment Variables | `VITE_SUPABASE_URL` | – | Preview: `https://qlqajbhzyorrturnlfmm.supabase.co` | Production: `https://dyqmzgebcbalboecncjv.supabase.co` |
| | `VITE_SUPABASE_ANON_KEY` | – | Preview: staging anon key | Production: production anon key |
| Laptop `.env.local` | same two | staging values | – | – |
| Supabase > Edge Functions > Secrets (each project its own values) | `OPENAI_API_KEY` | – | its own key, low spending limit | live key |
| | `TOKEN_ENCRYPTION_KEY` | – | **its own** random 32 bytes | live key; never copy it to staging |
| | `PUBLISHER_SECRET` | – | its own long random value | live value |
| | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | – | same LinkedIn app is fine | live |
| | `LINKEDIN_REDIRECT_URI` | – | `https://qlqajbhzyorrturnlfmm.supabase.co/functions/v1/linkedin-callback` | production callback |
| | `APP_ORIGINS` | – | `http://localhost:5173` plus the staging/preview addresses | `https://hiba-neon.vercel.app` |
| | `RESEND_API_KEY`, `EXPORT_FROM_EMAIL` | – | optional | live |
| GitHub > Settings > Secrets > Actions | `E2E_SUPABASE_URL`, `E2E_SUPABASE_ANON_KEY`, `E2E_SUPABASE_SERVICE_ROLE_KEY` | – | staging values only | **never** production |

The staging service role key is only for the browser tests (they create and delete a throwaway account). The production service role key stays inside Supabase.

The site's Content-Security-Policy (`vercel.json`) allows both Supabase addresses, so previews built against staging work.

## 5. Database changes (migrations)

- Every change is a numbered file in `supabase/migrations/` (`0001_…` to `0026_…`). They are applied in number order, and each one can be run again safely (`if not exists`, `drop … if exists`).
- No hand-made changes in the production SQL Editor. If something has to be fixed by hand, write it as the next migration file.
- **Order for every release that has a migration:**
  1. CI applies all migrations to the throwaway database (automatic).
  2. Apply the new file to **staging** and click through the preview.
  3. Merge the pull request.
  4. Apply the same file to **production**, **before** the website deploy finishes using it. New code must also work on the old database where possible; existing code already does this, for example the publisher keeps working before migration 0019.
  5. Deploy any changed Edge Functions to production.
- **How to apply.** Either:
  - paste the file into the Supabase SQL Editor (as so far), and record it in the pull request; or
  - use the Supabase CLI: `npx supabase link --project-ref <ref>`, then `npx supabase db push`. On production, first mark the files already applied by hand, **once**: `npx supabase migration repair --status applied 0001 0002 … 0025`.

## 6. Releases and rollback

- **Release:** merging to `main` deploys production. Tag releases (`v0.x.y`, GitHub > Releases) so each one can be found again.
- **Website rollback:** Vercel > Deployments > pick the last good one > **Instant Rollback**. This takes seconds.
- **Database rollback:** undoing the website does **not** undo a migration. Hiba's rule is: never write a migration the previous website version cannot live with (add columns and tables; don't rename or drop in the same release). A bad migration is fixed by a new migration, not by deleting data.
- **Edge Function rollback:** deploy the previous version of the file from git (`git checkout <tag> -- supabase/functions/<name>`, then deploy).
- **Backups:** check the Supabase plan's backup level (Settings > Database > Backups). The free plan has limited backups. Before a risky migration, take a manual export (Database > Backups, or `pg_dump`).

## 7. Watching production

- `/admin` (admins only) shows usage, the publisher heartbeat, posts more than 10 minutes late, errors, publishing failures and the audit log.
- A daily email (`daily-report`, 06:00 UTC) goes to admins only when something failed.
- See `HIBA_PRODUCT_READINESS_AUDIT.md` for what is still open.

## 8. One-time staging setup (owner)

Project `qlqajbhzyorrturnlfmm`:

1. **Keys:** Settings > API. Copy the anon key and the service role key.
2. **Database:** SQL Editor. Run `supabase/migrations/0001_profiles.sql` to `0026_admin_and_monitoring.sql`, one by one, in order. Or authorise the Supabase connector for Claude and it can do this.
3. **Auth:**
   - Authentication > Sign In / Providers > Email: turn on "Confirm email".
   - Email template "Confirm signup": use the 6-digit code (`{{ .Token }}`), as in production.
   - URL Configuration: Site URL `http://localhost:5173`. Redirect URLs: `http://localhost:5173/**` and `https://*-<your-vercel-team>.vercel.app/**`.
4. **Functions:** deploy all functions in `supabase/functions` (`npx supabase functions deploy <name> --project-ref qlqajbhzyorrturnlfmm`; `linkedin-callback`, `publisher` and `daily-report` with `--no-verify-jwt`). Set the secrets from section 4.
5. **Background jobs:** SQL Editor. Run `supabase/sql/publisher_cron.sql`, then `monitoring_cron.sql`, with `<PROJECT_REF>` set to `qlqajbhzyorrturnlfmm`.
6. **LinkedIn developer app:** Auth > Authorized redirect URLs. Add the staging callback from section 4.
7. **Vercel:** Settings > Environment Variables. Set the two `VITE_` values for **Preview** to staging, and keep **Production** on production.
8. **GitHub:** Settings > Secrets and variables > Actions. Add `E2E_SUPABASE_URL` (`https://qlqajbhzyorrturnlfmm.supabase.co`), `E2E_SUPABASE_ANON_KEY` and `E2E_SUPABASE_SERVICE_ROLE_KEY`. The staging journey test then runs on every pull request.
9. **Admin on staging:** sign up with techpath411@gmail.com on a preview, then run the last statement of migration 0026 again.
