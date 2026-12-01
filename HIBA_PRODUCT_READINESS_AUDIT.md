# Hiba product readiness audit

**Date:** 1 December 2026 · **Jira:** HPD-181 · **Code checked:** `main` at `2b6a541` (PR #62)

This is Stage 1 of the product hardening plan. It records what Hiba does today and what still stands between it and controlled external testing. No code was changed for this audit.

**Out of scope:**
- Google sign-in, tracked in HPD-179.
- The public landing page, which isn't built yet. Search and SEO for public pages wait for it.

## How this was checked

| Method | What it covers |
|---|---|
| Reading the code | All 25 database migrations, 6 Edge Functions, the app's routes and features, `vercel.json` and the config files |
| Automated tests, run on 1 Dec 2026 | `npm test`: **15 test files, 152 tests, all passed.** They use a fake Supabase and a fake AI, so they prove logic, not live behaviour. |
| Build | `npm run build` passes. The main script file is 905 KB (251 KB compressed). |
| Package check | `npm audit --omit=dev`: 2 findings, both in `react-router` (details in S-4) |
| Live checks, read only | Supabase auth settings: email confirmation is on and Google is on. Google's sign-in page shows "Hiba". |

**Not checked live:** publishing to LinkedIn, the background publisher job, and the Supabase dashboard settings (password rules, auth rate limits, backups). The Supabase connector isn't authorised in this workspace. Anything that depends on these is marked *unverified*.

**Statuses used:**
- ✅ Verified: built, and tests ran.
- 🟡 Unverified: built, but not tested end to end.
- 🟠 Partial: some of it works, and important parts are missing.
- 🔴 Broken: built, but it doesn't work.
- ⚫ Missing: not built at all.
- 🔧 Needs improvement: works, but is fragile or not ready for outside users.

---

## 1. Summary

**Hiba's core loop is built and well-protected.**
- People can sign up, capture an idea by voice or text, get drafts in their own voice, edit and approve them, attach images, publish to LinkedIn or schedule a post, and have follow-up comments posted.
- The database lets each person see only their own rows.
- LinkedIn tokens are encrypted, and the scheduled publisher is built to avoid double posting.

**What's missing is mostly the layer that lets the team run Hiba for other people.** There is:
- no admin area;
- no way to suspend an account;
- no product analytics;
- no error alerts;
- no automatic checks on code before it goes live;
- only one environment, so every test runs against the live database and live LinkedIn.

**Blockers before outside testers (Critical/High):**

| # | Finding | Priority |
|---|---|---|
| O-1 | No error monitoring: failures are invisible unless a user reports them | Critical |
| D-1 | No CI: nothing stops broken code reaching the live site | Critical |
| D-2 | One environment only: previews and tests use the live database and live LinkedIn | High |
| A-1 | No admin area, roles or account suspension | High |
| A-3 | No audit log of admin and security events | High |
| T-1 | No end-to-end test of the full journey on the live stack | High |
| P-6 | Background publisher job: no proof it is running in production, and no alert if it stops | High |
| S-1 | Sign out on one device signs out every device (fix ready in PR #63, HPD-180) | High |

---

## 2. Core product

| ID | Feature | Status | Evidence | Problem / risk | Action | Priority |
|---|---|---|---|---|---|---|
| C-1 | Sign-up with email code, sign-in, password reset | ✅ / 🟡 | `features/auth/*`, `auth-service.ts`. Live: email confirmation on (`mailer_autoconfirm: false`). If confirmation were ever switched off, the code refuses to let sign-up through. | No automated browser test in the repo (earlier browser tests ran outside it). | Add to the end-to-end suite (T-1) | Medium |
| C-2 | Staying signed in | 🔴 → fix ready | `signOutUser()` used Supabase's default *global* sign-out | Signing out on one device signed out every device; the owner's phone kept asking to sign in | Merge PR #63 (HPD-180) | High |
| C-3 | Onboarding and brand voice | 🟡 | `features/onboarding`, `features/voice`, migration `0015_voice_profile` | Works in code. Unit tests cover the drafting rules, not the onboarding screens. | End-to-end test | Medium |
| C-4 | Capture an idea: text and voice | ✅ / 🟡 | `features/capture`; `transcribe` function (OpenAI, per-day limit); `capture-draft.ts` keeps unsaved text per tab (8 tests) | Unsaved text is kept per tab only (sessionStorage), so it's lost if the tab is closed before saving | Fine for beta. Note it in the test plan. | Low |
| C-5 | Draft generation | ✅ | `generate-drafts` (1,514 lines) with a brand core, banned phrases, length rules and one retry; 38 tests in `supabase/tests/generate-drafts.test.ts` plus 20 in `drafting-service.test.ts` | AI cost and quality only checked with the fake AI | Watch cost in the admin view (A-2) | Low |
| C-6 | Edit, versions, approve | 🟡 | `post_versions` (0006), status rules enforced by a database trigger (0005) | Server-side rules are solid. The screens aren't covered by the tests in the repo. | End-to-end test | Medium |
| C-7 | Images: upload, library, attach | 🟡 | Private buckets `post-images` (5 MB; jpeg, png, gif) and `post-media`; library (0018); 25 tests across `local-images`, `post-image-size` and `selection` | The brief mentions images "not consistently attached". No code fault was found, but there's no live proof either. | Live test with 1, 2 and 3+ images. The layout proposal is waiting for the owner's approval. | Medium |
| C-8 | Follow-up comments: write, edit, reorder, approve | 🟡 | `post_comments` (0014, 0020); the final-check screen shows them before publishing (PR #62) | The brief mentions comments "not visible for editing". PR #62 added the preview, but it hasn't been confirmed live. | Owner checks live, then HPD-177 moves to Done | Medium |
| C-9 | Notifications | 🟡 | `notifications` table (0022) with one row per event; bell in the app; 4 tests | Notifications appear in the app only; nothing is emailed | Fine for beta | Low |
| C-10 | Saved ideas, library search, archive and delete | 🟡 | 0010, 0011, 0025 | None found | End-to-end test | Low |
| C-11 | Account deletion and data export | ✅ | 0021, 0024; `send-my-data` function; 18 tests | The export email goes out from the old email domain | Move to a Hiba email domain when there is budget (decided) | Low |
| C-12 | Daily limits per plan | ✅ | `usage_limits`, `user_plans` and `ai_usage` (0019). People can read their own plan but can't change it. | No way to change someone's plan without SQL | Add to the admin area (A-1) | Medium |

## 3. LinkedIn

| ID | Item | Status | Evidence | Problem / risk | Action | Priority |
|---|---|---|---|---|---|---|
| L-1 | Connect (OAuth) | 🟡 | `linkedin` function; scopes `openid profile w_member_social`; one-time state rows (`linkedin_oauth_states`) | Live connection works per earlier tests; no automated test in the repo | End-to-end test | Medium |
| L-2 | Token storage | ✅ | AES-GCM with the `TOKEN_ENCRYPTION_KEY` secret. The browser can only read the encrypted text, never the key. | People can read their own encrypted token text. It's harmless without the key, but it doesn't need to be readable. | Remove browser read access to `access_token_enc` | Low |
| L-3 | Token expiry | 🔧 | `expires_at` is checked before every publish; the person gets a "reconnect" notification | LinkedIn gives refresh tokens only to approved partners, so tokens last about 60 days and then need reconnecting. Nobody is warned in advance. | Notify 7 days before expiry | Medium |
| L-4 | Publish now: text, images, video or document | 🟡 | `linkedin/index.ts` | Live behaviour proven earlier, not re-tested for this audit | End-to-end test | Medium |
| L-5 | Duplicate protection | ✅ | Publish now moves the post from `approved` to `scheduled` in one step before calling LinkedIn, so a double tap gets "not approved". The publisher uses `claim_due_posts` with row locks. Already-published posts are refused with 409. | None found | None | — |
| L-6 | Comment order and gaps | ✅ | `claim_due_comments` takes one comment per post at a time, with random gaps; publisher tests cover it (22 tests) | None found | None | — |
| L-7 | Mentions and tags | ⚫ | No mention handling. Text is escaped (`littleText`), so `@Name` goes out as plain text. | Typing @Name does **not** tag anyone. A real mention needs the person's or company's LinkedIn ID (URN), and Hiba's permissions can't look people up. Company lookup needs an approved partner product. | Leave it out of beta. Don't suggest tags in drafts. | Low |
| L-8 | Disconnect and reconnect | 🟡 | Delete policy on `linkedin_connections`; Settings screen | Disconnecting removes the row but doesn't revoke the token at LinkedIn. That's normal for this permission level, since it expires anyway. | Note it in the Privacy Policy wording if needed | Low |
| L-9 | Publishing rate limit | ✅ | 10 posts and 30 comments an hour per person (`linkedin` function) | None | None | — |

## 4. Other platforms

| Platform | State |
|---|---|
| X | Drafts only (100-word limit), copy and paste. No connection or publishing. X's API for posting costs money. |
| Substack | Drafts only. Substack has no public posting API. |
| Others | Planned only |

Nothing here is presented as working when it isn't. No change is needed for beta.

## 5. Scheduling and background jobs

| ID | Item | Status | Evidence | Problem / risk | Action | Priority |
|---|---|---|---|---|---|---|
| P-1 | Scheduled publishing | 🟡 | `publisher` function, called every 15 seconds by pg_cron (`supabase/sql/publisher_cron.sql`). The secret is kept in Vault. | Logic is tested, live run not checked | Confirm the job runs (P-6) | High |
| P-2 | Retries | ✅ | Temporary failures retry with waits, up to 3 attempts (`MAX_ATTEMPTS`); a 400 error fails at once | None | None | — |
| P-3 | Stuck jobs | ✅ | Claims older than the limit are marked `failed` with "unconfirmed", never posted again by surprise | None | None | — |
| P-4 | Expired token at the scheduled time | ✅ | The post fails with a clear "reconnect" reason and a notification | None | L-3 adds an early warning | — |
| P-5 | Many users at once | 🟡 | Row-lock claims let runs overlap safely; about 1,000 due posts clear in a few minutes (code comment) | Not load-tested | Not needed for a small beta | Low |
| P-6 | Is the job alive? | ⚫ | Nothing checks that cron is calling the publisher | If pg_cron or the secret breaks, scheduled posts silently stay "scheduled" | Show the "last publisher run" time in the admin area, and flag posts overdue by more than 10 minutes | High |
| P-7 | Need for n8n or a queue service? | — | pg_cron with Edge Functions already gives claim, retry, stale detection and logs (`publish_attempts`) | Adding n8n would move product logic and tokens outside Hiba for no gain at this size | **Don't add n8n or a queue now.** Revisit at thousands of posts a day. | — |

## 6. Security

| ID | Item | Status | Evidence | Problem / risk | Action | Priority |
|---|---|---|---|---|---|---|
| S-1 | Sign-out scope | 🔴 → fix ready | See C-2 | — | PR #63 | High |
| S-2 | Row Level Security | ✅ | Turned on for all 19 tables. Policies use `auth.uid()`. Tables people shouldn't write to (`user_plans`, `usage_limits`, `publish_attempts`) have their grants revoked. `ai_usage` is append-only from the app. | None found | Keep the database tests as tables are added | — |
| S-3 | Use of the service_role key | 🔧 | Used only in `publisher` (no user present) and `send-my-data`. Every other function acts as the caller. | Correct use. The 19 Nov audit said it was "never used", which is no longer true. | Keep the list in the security audit | Low |
| S-4 | Package vulnerabilities | 🔧 | `react-router` 7.0.0 to 7.18.4: 1 high and 1 moderate (server rendering denial of service, prototype pollution in turbo-stream, XSS in meta refresh) | Hiba runs as a browser-only app, so most of these don't apply, but the fix is a minor update | `npm update react-router react-router-dom`, then test | Medium |
| S-5 | Security headers | ✅ | HSTS, CSP, X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy in `vercel.json` | The CSP hard-codes the production Supabase address, which blocks a second environment (D-2) | Generate it per environment | Medium |
| S-6 | CORS on functions | ✅ | Only addresses listed in `APP_ORIGINS` | None | None | — |
| S-7 | Rate limits | ✅ / 🟡 | AI per day per plan, publishing per hour, comments 30 an hour | Supabase auth rate limits and password rules can only be checked in the dashboard | Owner checks Authentication > Settings, and turns on leaked-password protection if available | Medium |
| S-8 | Prompt injection | ✅ | Ideas, samples and posts are labelled as content, never instructions, in prompts | None | None | — |
| S-9 | Secrets | ✅ | `.env*` and `*.local` are git-ignored. Only the public anon key is in the browser. Server secrets are function secrets. | None | None | — |
| S-10 | Account suspension | ⚫ | No status column, and no check in functions or policies | A tester who abuses Hiba can't be stopped except by deleting them in the Supabase dashboard | Part of A-1 | High |

## 7. Admin, analytics and monitoring

| ID | Item | Status | Evidence | Action | Priority |
|---|---|---|---|---|---|
| A-1 | Admin roles, admin area, user list, suspend and reactivate | ⚫ | No role table and no admin route | Add a server-only `admin_users` table that the browser can't write to; admin reads through security-definer functions that check it; an `/admin` route; a suspended flag checked in the functions and policies | High |
| A-2 | Admin dashboard: users, content, LinkedIn, health | ⚫ | Most of the data already exists: profiles, posts by status, `publish_attempts`, `ai_usage`, `linkedin_connections`, `notifications` | Read-only summary functions; no new services | High |
| A-3 | Audit log | ⚫ | `publish_attempts` covers publishing only | An `audit_events` table: who, what, when and context, never tokens. Written by triggers and admin functions. | High |
| A-4 | Product analytics | ⚫ | None in the code | **Recommendation:** start with an internal `product_events` table (free, private, in Hiba's own database) and the 14 events in the brief. Consider an external tool only if funnels outgrow SQL. | Medium |
| O-1 | Error monitoring | ⚫ | Only an error screen (`app-error-boundary.tsx`) and `console.error` in functions. No one is told when something fails. | Record browser errors and function failures in an `app_errors` table with no personal content, shown in the admin area. An external service is optional (free tiers exist) and would be a later decision. | Critical |

## 8. Deployment and environments

| ID | Item | Status | Evidence | Action | Priority |
|---|---|---|---|---|---|
| D-1 | CI checks | ⚫ | No `.github/workflows`. Vercel builds whatever is merged. | A GitHub Actions workflow on every PR: install, type check, lint, tests, build. Protect `main` so merging requires it to pass. | Critical |
| D-2 | Environments | ⚫ | One Supabase project; Vercel previews use the live database and live LinkedIn | A second free Supabase project for staging, with its own secrets and LinkedIn redirect; Vercel preview variables point to it | High |
| D-3 | Migrations | 🔧 | 25 numbered files, mostly "run in the SQL Editor". No record in the database of which ones were applied. | Use `supabase db push` (records each one) or a manual applied-migrations log; run on staging first | High |
| D-4 | Rollback and backups | ⚫ undocumented | Vercel can roll back the site; database changes are not undone by that | Write the procedure in `HIBA_DEPLOYMENT_ARCHITECTURE.md`; check the backup level of the Supabase plan | Medium |
| D-5 | Release versions | ⚫ | `package.json` version is `0.0.0` | Tag releases | Low |

## 9. Testing

| ID | Item | Status | Evidence | Action | Priority |
|---|---|---|---|---|---|
| T-1 | Full user journey, end to end | ⚫ in the repo | 152 unit and function tests. The browser tests in the 19 Nov audit aren't in the repository, so they can't be rerun. | Add a browser test suite against staging for the 20-step journey in the brief | High |
| T-2 | Problem states: offline, slow network, expired session, double click | 🟡 | "Sign in again" handles an expired session; publishing has double-click protection | Checklist run during T-1 | Medium |

## 10. Performance and the app's search settings

| ID | Item | Status | Evidence | Action | Priority |
|---|---|---|---|---|---|
| F-1 | Script size | 🔧 | One 905 KB file; no pages are loaded only when opened (no `lazy()` in the router) | Split by page so the first load is faster on phones | Medium |
| F-2 | Private pages hidden from search engines | ✅ | `robots.txt` blocks `/dashboard/`, `/onboarding` and `/auth/` | Add `/admin` when it exists | — |
| F-3 | Page title and description | 🔧 | `index.html` says "AI Personal Brand Operating System for Creators" | Reword as a professional brand management platform when the landing page is built (out of scope now) | Low |
| F-4 | README | 🔧 | Says "Foundation scaffold only" and "React 18" | Update | Low |

---

## 11. Needs the owner (accounts, approvals, dashboards)

1. Merge PR #63 (staying signed in), then test on the phone.
2. Supabase dashboard:
   - confirm the `hiba-publisher` cron job is listed and running;
   - check the auth settings: password rules, rate limits, leaked-password protection;
   - check the backup level.
3. Create a second free Supabase project for staging, and add a staging redirect address in the LinkedIn developer app.
4. GitHub: turn on branch protection for `main` once CI exists.
5. Authorise the Supabase connector here, if you want me to check the database settings directly.
6. Later: a Hiba email domain, and the landing page.

## 12. Proposed order for the next stages

Each stage gets its own Jira ticket and PR, and you review each one before the next begins.

1. **Safety net:** CI checks (D-1), the react-router update (S-4), and code-splitting by page (F-1).
2. **See problems:** an error log (O-1), the publisher heartbeat (P-6), and the audit log (A-3).
3. **Admin:** roles, dashboard, user list, and suspend/reactivate (A-1, A-2, S-10).
4. **Analytics:** the internal events table (A-4).
5. **Staging environment and migration process** (D-2, D-3), plus `HIBA_DEPLOYMENT_ARCHITECTURE.md`.
6. **End-to-end tests on staging** (T-1, T-2), then `HIBA_BETA_READINESS_REPORT.md`.

**Is Hiba ready for controlled external testing today?** Not yet. The product itself is close. The blockers are about seeing and controlling what happens once other people use it: errors, admin, suspension and a safe release path. Stages 1 to 3 remove them.
