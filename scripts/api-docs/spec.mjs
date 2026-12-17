// Hiba API, as an OpenAPI 3.1 document (HPD-200). The single source of truth for
// docs/api/openapi.json, docs/api/openapi.yaml and the offline HTML (scripts/api-docs/build.mjs).
// Facts here come from the code (supabase/functions, src/features) and the live database
// (tables, rules, grants, RPC functions, storage buckets) on 5 Dec 2026. Keep it in step when they change.
// No secrets: keys are typed into "Authorize" by the person testing.

const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
const uuid = { type: 'string', format: 'uuid' }
const time = { type: 'string', format: 'date-time' }
// A value that may also be null. Shared schemas ($ref) and type lists need oneOf instead of a type list.
const nullable = (schema) => (typeof schema.type === 'string'
  ? { ...schema, type: [schema.type, 'null'] }
  : { oneOf: [schema, { type: 'null' }] })
const json = (schema, example) => ({ 'application/json': { schema, ...(example !== undefined ? { example } : {}) } })
const ok = (description, schema, example) => ({ description, content: json(schema, example) })
const err = (description, codes) => ({
  description,
  content: json(ref('FunctionError'), { error: codes[0] }),
})

const USER = [{ apikey: [], bearerAuth: [] }]
const PUBLIC = [{ apikey: [] }]
const SCHEDULER = [{ publisherSecret: [] }]

// ---------------------------------------------------------------- shared database query parameters
const select = { name: 'select', in: 'query', schema: { type: 'string', default: '*' }, description: 'Columns to return, comma-separated (PostgREST). Example: `id,status,body`.' }
const order = { name: 'order', in: 'query', schema: { type: 'string' }, description: 'Sort, for example `created_at.desc` or `updated_at.desc,id.desc`.' }
const limit = { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1 }, description: 'Maximum rows.' }
const offset = { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 }, description: 'Rows to skip (paging).' }
const filter = (column, example, description = `Filter on ${column}. PostgREST operators: eq., neq., in.(a,b), is.null, gt., lt.`) =>
  ({ name: column, in: 'query', schema: { type: 'string' }, example, description })
const prefer = { name: 'Prefer', in: 'header', schema: { type: 'string', enum: ['return=representation', 'return=minimal', 'count=exact'] }, description: '`return=representation` returns the saved rows; `count=exact` adds the total in Content-Range.' }
const singleObject = { name: 'Accept', in: 'header', schema: { type: 'string', enum: ['application/json', 'application/vnd.pgrst.object+json'] }, description: '`application/vnd.pgrst.object+json` returns one object instead of a list (error if not exactly one row).' }

const dbError = { description: 'Refused by the database (PostgREST error). Row Level Security hides other people\'s rows; rules (triggers) refuse invalid changes.', content: json(ref('PostgrestError')) }
const noAuth = { description: 'Missing or expired login (JWT), or wrong apikey.', content: json(ref('PostgrestError'), { code: 'PGRST301', message: 'JWT expired' }) }

/** A PostgREST table: list (GET), and the writes the signed-in role is allowed. */
function table({ name, tag = 'Database tables', schema, summary, description, filters = [], insert, update, del, insertSchema, updateSchema }) {
  const path = {}
  path.get = {
    tags: [tag], operationId: `list_${name}`, summary: `List ${summary}`, security: USER,
    description: `${description}\n\nOnly your own rows are returned (Row Level Security).`,
    parameters: [select, ...filters, order, limit, offset, singleObject, prefer],
    responses: { 200: ok('Rows', { type: 'array', items: ref(schema) }), 401: noAuth, 400: dbError },
  }
  if (insert) path.post = {
    tags: [tag], operationId: `create_${name}`, summary: `Create ${summary}`, security: USER,
    description: insert,
    parameters: [prefer],
    requestBody: { required: true, content: json(insertSchema ?? ref(schema)) },
    responses: { 201: ok('Created (with Prefer: return=representation)', { type: 'array', items: ref(schema) }), 401: noAuth, 400: dbError, 409: dbError },
  }
  if (update) path.patch = {
    tags: [tag], operationId: `update_${name}`, summary: `Update ${summary}`, security: USER,
    description: `${update}\n\nAlways filter the rows to change, for example \`?id=eq.<uuid>\`.`,
    parameters: [...filters, prefer],
    requestBody: { required: true, content: json(updateSchema ?? ref(schema)) },
    responses: { 200: ok('Updated rows (with Prefer: return=representation)', { type: 'array', items: ref(schema) }), 204: { description: 'Updated' }, 401: noAuth, 400: dbError },
  }
  if (del) path.delete = {
    tags: [tag], operationId: `delete_${name}`, summary: `Delete ${summary}`, security: USER,
    description: `${del}\n\nAlways filter, for example \`?id=eq.<uuid>\`.`,
    parameters: [...filters, prefer],
    responses: { 204: { description: 'Deleted' }, 200: ok('Deleted rows', { type: 'array', items: ref(schema) }), 401: noAuth, 400: dbError },
  }
  return { [`/rest/v1/${name}`]: path }
}

/** A PostgREST RPC function (POST /rest/v1/rpc/name). */
function rpc({ name, tag = 'Database functions (RPC)', summary, description, body, result, example, security = USER }) {
  return {
    [`/rest/v1/rpc/${name}`]: {
      post: {
        tags: [tag], operationId: `rpc_${name}`, summary, description, security,
        requestBody: { required: true, content: json(body ?? { type: 'object', properties: {} }, example ?? {}) },
        responses: { 200: ok('Result', result), 204: { description: 'Done (no result)' }, 401: noAuth, 400: dbError, 403: dbError },
      },
    },
  }
}

// ---------------------------------------------------------------- the document
export const spec = {
  openapi: '3.1.0',
  info: {
    title: 'Hiba API',
    version: '2026-12-05',
    summary: 'Every API Hiba uses: Edge Functions, the database API, sign-in and file storage.',
    description: [
      'Hiba is an AI Brand Identity Manager. This document describes every API the Hiba web app uses, so each one can be tested from outside the app.',
      '',
      '## How to test',
      '1. Pick a **server** above: **Test** (safe to experiment) or **Live** (real people and real LinkedIn posts; be careful).',
      '2. Press **Authorize** and paste the project\'s public **anon key** into `apikey` (Supabase dashboard > Project Settings > API Keys; it is also the `VITE_SUPABASE_ANON_KEY` value in Vercel).',
      '3. Sign in with **Auth > POST /auth/v1/token?grant_type=password**. Copy `access_token` from the answer into `bearerAuth` in **Authorize**.',
      '4. Every other request now runs as that person. Row Level Security means you only ever see and change your own data.',
      '',
      '## Testing from this page or from outside',
      '- **Database, sign-in and storage** answer any website, so **Try it out** works from this page.',
      '- **Edge Functions** only answer browsers on Hiba\'s own addresses (secret `APP_ORIGINS`). From this page the browser blocks them; use the **curl** command Swagger shows under each request, or import `openapi.json` into Postman or Insomnia. Those tools are not browsers, so the address rule does not apply. The login (JWT) is still checked.',
      '- **publisher** and **daily-report** are run by the database scheduler with a secret header; people never call them.',
      '',
      '## Answers and errors',
      '- Edge Functions answer JSON. Errors are `{ "error": "<code>" }`, sometimes with `detail`. Each request below lists its codes.',
      '- The database API (PostgREST) answers `{ code, message, details, hint }` on errors.',
      '- Daily limits answer **429** with `{ "error": "daily_limit", "nextAt": "<when more is available>" }`.',
      '',
      '## Limits (per person)',
      '| What | Limit |',
      '|---|---|',
      '| Drafting requests (generate-drafts) | 20 per hour, plus the daily allowance per operation (see `my_allowances`) |',
      '| Voice recordings (transcribe) | 30 per hour, plus the daily allowance; up to 10 MB / 5 minutes each |',
      '| Publishing to LinkedIn (post now) | 10 per hour |',
      '| Posting a follow-up comment | 30 per hour |',
      '| Copy of your data by email | once every 3 days |',
      '',
      'Generated from the code and the live database on 5 December 2026 (Jira HPD-200). Source: `scripts/api-docs/spec.mjs`.',
    ].join('\n'),
    contact: { name: 'Hiba' },
  },
  servers: [
    { url: 'https://qlqajbhzyorrturnlfmm.supabase.co', description: 'Test (staging): safe to experiment' },
    { url: 'https://dyqmzgebcbalboecncjv.supabase.co', description: 'Live (production): real people and real LinkedIn posts' },
  ],
  tags: [
    { name: 'Auth', description: 'Sign up, sign in, refresh, password reset and sign out (Supabase Auth).' },
    { name: 'Drafting (generate-drafts)', description: 'AI drafts, angles, rewrites and follow-up comments. Edge Function, login required.' },
    { name: 'Voice (transcribe)', description: 'Turns a voice recording into text. Edge Function, login required.' },
    { name: 'LinkedIn (linkedin)', description: 'Connect, disconnect and publish to LinkedIn. Edge Function, login required.' },
    { name: 'Your data (send-my-data)', description: 'Emails a private 7-day link to a copy of your data. Edge Function, login required.' },
    { name: 'Admin', description: 'Admin page: overview, users, errors, audit log, suspend and reactivate. Admins only; the database refuses everyone else.' },
    { name: 'Database tables', description: 'Direct table access through PostgREST, as the signed-in person. Row Level Security and database rules apply.' },
    { name: 'Database functions (RPC)', description: 'Database functions the app calls.' },
    { name: 'Storage', description: 'Private files: post images, post media (video and documents) and data exports. Each person may only use their own folder `<user id>/...`.' },
    { name: 'Scheduled and system', description: 'Run by the database scheduler or by LinkedIn. Not called by people.' },
  ],
  paths: {
    // ============================================================ Auth
    '/auth/v1/signup': {
      post: {
        tags: ['Auth'], operationId: 'auth_signup', summary: 'Create an account', security: PUBLIC,
        description: 'Creates an account and sends a confirmation email. The terms acceptance is stored in user metadata and copied to the profile.',
        requestBody: { required: true, content: json(ref('SignUpRequest'), { email: 'person@example.com', password: 'a-strong-password', data: { terms_version: '2026-11-25' } }) },
        responses: { 200: ok('Account created; confirm the email before signing in', ref('AuthUserOrSession')), 400: { description: 'Invalid email or weak password', content: json(ref('AuthError')) }, 422: { description: 'Email already registered', content: json(ref('AuthError')) }, 429: { description: 'Too many attempts', content: json(ref('AuthError')) } },
      },
    },
    '/auth/v1/token?grant_type=password': {
      post: {
        tags: ['Auth'], operationId: 'auth_sign_in', summary: 'Sign in with email and password', security: PUBLIC,
        description: 'Returns `access_token` (the JWT for `bearerAuth`, valid for about an hour) and `refresh_token`. A suspended account is refused.',
        requestBody: { required: true, content: json(ref('PasswordSignIn'), { email: 'person@example.com', password: 'a-strong-password' }) },
        responses: { 200: ok('Signed in', ref('Session')), 400: { description: 'Wrong email or password, email not confirmed, or account paused', content: json(ref('AuthError'), { error: 'invalid_grant', error_description: 'Invalid login credentials' }) } },
      },
    },
    '/auth/v1/token?grant_type=refresh_token': {
      post: {
        tags: ['Auth'], operationId: 'auth_refresh', summary: 'Get a new access token', security: PUBLIC,
        description: 'Exchanges a refresh token for a new session. The app does this automatically, so people stay signed in.',
        requestBody: { required: true, content: json({ type: 'object', required: ['refresh_token'], properties: { refresh_token: { type: 'string' } } }) },
        responses: { 200: ok('New session', ref('Session')), 400: { description: 'Refresh token invalid or used', content: json(ref('AuthError')) } },
      },
    },
    '/auth/v1/recover': {
      post: {
        tags: ['Auth'], operationId: 'auth_recover', summary: 'Send a password reset email', security: PUBLIC,
        description: 'Always answers 200, so nobody can find out which emails have accounts.',
        parameters: [{ name: 'redirect_to', in: 'query', schema: { type: 'string', format: 'uri' }, description: 'Where the reset link opens, for example https://hiba-neon.vercel.app/auth/callback' }],
        requestBody: { required: true, content: json({ type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } }) },
        responses: { 200: { description: 'Email sent if the account exists' }, 429: { description: 'Too many attempts', content: json(ref('AuthError')) } },
      },
    },
    '/auth/v1/user': {
      get: {
        tags: ['Auth'], operationId: 'auth_get_user', summary: 'Who am I', security: USER,
        responses: { 200: ok('The signed-in person', ref('AuthUser')), 401: { description: 'Not signed in', content: json(ref('AuthError')) } },
      },
      put: {
        tags: ['Auth'], operationId: 'auth_update_user', summary: 'Change password (or email)', security: USER,
        description: 'Used after a password reset link. Changing the email sends a confirmation to the new address.',
        requestBody: { required: true, content: json({ type: 'object', properties: { password: { type: 'string', minLength: 8 }, email: { type: 'string', format: 'email' } } }) },
        responses: { 200: ok('Updated', ref('AuthUser')), 422: { description: 'Weak or reused password', content: json(ref('AuthError')) } },
      },
    },
    '/auth/v1/logout': {
      post: {
        tags: ['Auth'], operationId: 'auth_logout', summary: 'Sign out', security: USER,
        parameters: [{ name: 'scope', in: 'query', schema: { type: 'string', enum: ['local', 'global', 'others'], default: 'local' }, description: '`local`: this device only (Sign out). `global`: every device (Sign out everywhere).' }],
        responses: { 204: { description: 'Signed out' } },
      },
    },

    // ============================================================ generate-drafts
    '/functions/v1/generate-drafts': {
      post: {
        tags: ['Drafting (generate-drafts)'], operationId: 'generate_drafts', summary: 'Drafts, angles, rewrites and follow-up comments', security: USER,
        description: [
          'One endpoint with several **modes**, chosen by the body. Pick an example in the dropdown.',
          '',
          '| Body | What it does | Answer |',
          '|---|---|---|',
          '| `{ mode: "info" }` | Version and features of this function (no AI; answers with just the apikey, no login needed) | `{ version, features }` |',
          '| `{ ideaId }` | First drafts for an idea (new drafts are LinkedIn only) | `{ posts }` |',
          '| `{ ideaId, platforms: ["linkedin"] }` | Same, for the platforms asked | `{ posts }` |',
          '| `{ ideaId, auto: true }` | First drafts in "Publish automatically" mode (HPD-215): written with the quality process. Used only if the saved setting is automatic; then the answer has `auto: true` and `hold` (why the AI held the LinkedIn post for the person, saved as Needs review; empty = ready to schedule). A post that is not held also gets its follow-up comments (10, approved, posted after it; HPD-218) when follow-up comments are on: `comments` says how many were saved | `{ posts, auto, hold, comments }` |',
          '| `{ ideaId, platform, guidance }` | Rewrite one draft with your instruction (max 300 characters) | `{ posts }` |',
          '| `{ ideaId, mode: "angles" }` | Suggest angles for the idea | `{ angles }` |',
          '| `{ ideaId, angleId }` | Rewrite the drafts from a chosen angle | `{ posts }` |',
          '| `{ ideaId, mode: "comments", postId, count }` | Write 5 to 10 follow-up comments for a LinkedIn post (replaces drafts) | `{ comments }` |',
          '| `{ ideaId, mode: "comments", postId, count, add: true }` | Add only the missing comments (total max 10) | `{ comments }` |',
          '| `{ ideaId, mode: "comment", commentId }` | Rewrite one comment | `{ comments }` |',
          '',
          'Uses the person\'s voice profile, past change requests and writing sample. Each mode counts against its daily allowance (`draft`, `rewrite`, `angles`, `comments`, `comment_rewrite`).',
        ].join('\n'),
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: ref('DraftingRequest'),
              examples: {
                info: { summary: 'Version and features (no AI)', value: { mode: 'info' } },
                drafts: { summary: 'First drafts for an idea', value: { ideaId: '00000000-0000-4000-8000-000000000001', platforms: ['linkedin'] } },
                rewrite: { summary: 'Rewrite with an instruction', value: { ideaId: '00000000-0000-4000-8000-000000000001', platform: 'linkedin', guidance: 'Shorter, and end with a question.' } },
                angles: { summary: 'Suggest angles', value: { ideaId: '00000000-0000-4000-8000-000000000001', mode: 'angles' } },
                fromAngle: { summary: 'Drafts from a chosen angle', value: { ideaId: '00000000-0000-4000-8000-000000000001', angleId: '00000000-0000-4000-8000-000000000002' } },
                comments: { summary: 'Write follow-up comments', value: { ideaId: '00000000-0000-4000-8000-000000000001', mode: 'comments', postId: '00000000-0000-4000-8000-000000000003', count: 5 } },
                addComments: { summary: 'Add the missing comments', value: { ideaId: '00000000-0000-4000-8000-000000000001', mode: 'comments', postId: '00000000-0000-4000-8000-000000000003', count: 3, add: true } },
                rewriteComment: { summary: 'Rewrite one comment', value: { ideaId: '00000000-0000-4000-8000-000000000001', mode: 'comment', commentId: '00000000-0000-4000-8000-000000000004' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Depends on the mode', content: json({ oneOf: [ref('FunctionInfo'), ref('DraftsResult'), ref('AnglesResult'), ref('CommentsResult')] }) },
          400: err('Invalid body or combination (`bad_request`)', ['bad_request']),
          401: err('Missing or expired login', ['unauthorized']),
          404: err('Idea, post, angle or comment not found (or not yours)', ['not_found']),
          409: err('`nothing_to_change` (every draft already approved/published), `comments_posted` (comments already being posted)', ['nothing_to_change', 'comments_posted']),
          429: { description: '`rate_limited` (20 per hour) or `daily_limit` with `operation` and `nextAt`', content: json(ref('LimitError'), { error: 'daily_limit', operation: 'draft', nextAt: '2026-12-06T00:00:00Z' }) },
          502: err('`ai_failed` or `ai_busy`: the AI did not answer well; nothing was saved', ['ai_failed', 'ai_busy']),
          503: err('`not_configured`: the AI key is missing or the account cannot be used', ['not_configured']),
          500: err('`server_error`', ['server_error']),
        },
      },
    },

    // ============================================================ transcribe
    '/functions/v1/transcribe': {
      post: {
        tags: ['Voice (transcribe)'], operationId: 'transcribe', summary: 'Turn a voice recording into text', security: USER,
        description: [
          'Send the recording as `multipart/form-data`. Accepted types: webm, ogg, mp4, m4a, mp3, wav. Up to **10 MB** (about 5 minutes).',
          'The recording goes straight to OpenAI (model `gpt-4o-transcribe`, falls back to `whisper-1`) and is never stored or logged.',
          'Names and work terms from the person\'s profile are used only as a spelling hint.',
          '',
          'The app retries a dropped connection once, and keeps an unsent recording on the device until its text arrives.',
          '',
          'curl example:',
          '```',
          'curl -X POST "$SERVER/functions/v1/transcribe" -H "apikey: $ANON" -H "Authorization: Bearer $JWT" -F "audio=@idea.webm;type=audio/webm" -F seconds=42',
          '```',
        ].join('\n'),
        requestBody: {
          required: true,
          content: { 'multipart/form-data': { schema: ref('TranscribeRequest'), encoding: { audio: { contentType: 'audio/webm, audio/ogg, audio/mp4, audio/mpeg, audio/wav' } } } },
        },
        responses: {
          200: ok('The words heard', ref('TranscribeResult'), { text: 'Last week I cancelled two standing meetings and nothing broke.' }),
          400: err('No audio, empty file or unsupported type', ['bad_request']),
          401: err('Missing or expired login', ['unauthorized']),
          413: err('Recording over 10 MB', ['too_large']),
          429: { description: '`rate_limited` (30 per hour) or `daily_limit` with `nextAt`', content: json(ref('LimitError')) },
          502: err('`failed` or `busy`: transcription did not work; send the same recording again', ['failed', 'busy']),
          503: err('`not_configured`: the AI key is missing', ['not_configured']),
          500: err('`server_error`', ['server_error']),
        },
      },
    },

    // ============================================================ linkedin
    '/functions/v1/linkedin': {
      post: {
        tags: ['LinkedIn (linkedin)'], operationId: 'linkedin', summary: 'Connect, disconnect and publish to LinkedIn', security: USER,
        description: [
          'One endpoint with several **actions**. Pick an example in the dropdown.',
          '',
          '| action | What it does | Answer |',
          '|---|---|---|',
          '| `info` | Version and features (images, comments, multi-image, media) | `{ version, features }` |',
          '| `start` | Builds the LinkedIn approval link; `origin` must be a Hiba address | `{ url }` |',
          '| `exchange` | Finishes connecting with LinkedIn\'s `code` and `state` (one-time, 10 minutes) | `{ name, picture, expires_at }` |',
          '| `disconnect` | Removes the connection | `{ ok: true }` |',
          '| `publish` | Posts an **approved** LinkedIn post now, with its images or video/document | `{ published, url, images, attachment, commentsQueued }` |',
          '| `comment` | Posts one approved follow-up comment under a published post | `{ published }` |',
          '',
          '**Careful on Live:** `publish` and `comment` post to the person\'s real LinkedIn profile. LinkedIn tokens are stored encrypted (AES-GCM) and never returned.',
        ].join('\n'),
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: ref('LinkedInRequest'),
              examples: {
                info: { summary: 'Version and features', value: { action: 'info' } },
                start: { summary: 'Start connecting', value: { action: 'start', origin: 'https://hiba-neon.vercel.app' } },
                exchange: { summary: 'Finish connecting', value: { action: 'exchange', code: '<code from LinkedIn>', state: '<state from LinkedIn>' } },
                disconnect: { summary: 'Disconnect', value: { action: 'disconnect' } },
                publish: { summary: 'Publish an approved post now', value: { action: 'publish', postId: '00000000-0000-4000-8000-000000000003' } },
                comment: { summary: 'Post one follow-up comment', value: { action: 'comment', commentId: '00000000-0000-4000-8000-000000000004' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Depends on the action', content: json({ oneOf: [ref('FunctionInfo'), ref('LinkedInStartResult'), ref('LinkedInConnection'), ref('OkResult'), ref('LinkedInPublishResult')] }) },
          400: err('`bad_request`, `state_invalid` (approval expired or not yours), `too_long` (post over LinkedIn\'s limit)', ['bad_request', 'state_invalid', 'too_long']),
          401: err('`unauthorized` (Hiba login) or `linkedin_expired` (reconnect LinkedIn)', ['unauthorized', 'linkedin_expired']),
          403: err('`comment_not_allowed`: LinkedIn refused the comment', ['comment_not_allowed']),
          404: err('Post or comment not found, or not LinkedIn', ['not_found']),
          409: err('`already_published` (detail = the post link), `not_approved`, `not_connected`, `post_not_published`', ['already_published', 'not_approved', 'not_connected', 'post_not_published']),
          429: err('`rate_limited`: 10 posts or 30 comments per hour', ['rate_limited']),
          502: err('`linkedin_failed`, `comment_unconfirmed` or `media_failed`: check LinkedIn before retrying', ['linkedin_failed', 'comment_unconfirmed']),
          503: err('`not_configured`: LinkedIn secrets missing', ['not_configured']),
          500: err('`server_error`', ['server_error']),
        },
      },
    },

    // ============================================================ send-my-data
    '/functions/v1/send-my-data': {
      post: {
        tags: ['Your data (send-my-data)'], operationId: 'send_my_data', summary: 'Email a 7-day link to your data copy', security: USER,
        description: [
          'Two steps:',
          '1. `{ check: true }`: may I send one now? Answers `{ allowed, nextAt }` (one copy every 3 days).',
          '2. Upload the ZIP to Storage bucket `data-exports` at `<your user id>/<file>.zip`, then send `{ path, email }`. The email must be your own sign-in email. The link works for 7 days; then the file is deleted.',
        ].join('\n'),
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: ref('SendMyDataRequest'),
              examples: {
                check: { summary: 'May I send one now?', value: { check: true } },
                send: { summary: 'Send the link', value: { path: '00000000-0000-4000-8000-0000000000aa/hiba-data-2026-12-05.zip', email: 'person@example.com' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Check result, or sent', content: json({ oneOf: [ref('SendMyDataCheck'), ref('SendMyDataSent')] }) },
          400: err('`bad_request` (path not in your folder) or `email_mismatch`', ['bad_request', 'email_mismatch']),
          401: err('Missing or expired login', ['unauthorized']),
          404: err('The file was not found', ['not_found']),
          429: { description: '`rate_limited` with `nextAt` (once every 3 days)', content: json(ref('LimitError'), { error: 'rate_limited', nextAt: '2026-12-08T09:00:00Z' }) },
          502: err('`send_failed`: the email service refused', ['send_failed']),
          503: err('`not_configured`: email service not set up', ['not_configured']),
          500: err('`server_error`', ['server_error']),
        },
      },
    },

    // ============================================================ admin function
    '/functions/v1/admin': {
      post: {
        tags: ['Admin'], operationId: 'admin_suspend', summary: 'Suspend or reactivate an account', security: USER,
        description: 'Admins only. A suspended person is signed out and cannot sign in ("This account is paused. Contact support."). Their scheduled posts wait; nothing is deleted. Admins cannot be suspended. The database decides who may do this (`admin_set_suspended`).',
        requestBody: { required: true, content: json(ref('AdminRequest'), { action: 'suspend', userId: '00000000-0000-4000-8000-0000000000bb', reason: 'Spam reports' }) },
        responses: {
          200: ok('Done', { type: 'object', properties: { ok: { const: true }, suspended: { type: 'boolean' } } }, { ok: true, suspended: true }),
          400: err('Invalid action or user id', ['bad_request']),
          401: err('Missing or expired login', ['unauthorized']),
          403: err('Not an admin, or the target is an admin', ['forbidden']),
          500: err('`server_error` (the change was undone)', ['server_error']),
        },
      },
    },

    // ============================================================ scheduled and system
    '/functions/v1/publisher': {
      post: {
        tags: ['Scheduled and system'], operationId: 'publisher', summary: 'Publish due scheduled posts and comments', security: SCHEDULER,
        description: 'Run every minute by the database scheduler (pg_cron). Claims due posts (up to 40 per run, 8 at a time) and due follow-up comments (up to 100, 15 at a time), posts them to LinkedIn, retries up to 3 times (after 5 and 15 minutes), and records a heartbeat. Refuses any request without the `x-publisher-secret` header.',
        requestBody: { required: false, content: json({ type: 'object' }, {}) },
        responses: {
          200: ok('Run summary', { type: 'object', properties: { posts: { type: 'integer' }, comments: { type: 'integer' } } }, { posts: 1, comments: 3 }),
          401: ok('Wrong or missing secret', ref('FunctionError'), { error: 'unauthorized' }),
          405: ok('Only POST', ref('FunctionError'), { error: 'method' }),
          503: ok('Encryption key missing', ref('FunctionError'), { error: 'not_configured' }),
        },
      },
    },
    '/functions/v1/daily-report': {
      post: {
        tags: ['Scheduled and system'], operationId: 'daily_report', summary: 'Daily problem email to admins', security: SCHEDULER,
        description: 'Run once a day by the database scheduler. Emails admins only when something failed in the last day (failed posts, errors, a stopped publisher). Users never see these alerts.',
        requestBody: { required: false, content: json({ type: 'object' }, {}) },
        responses: {
          200: ok('Sent, or nothing to report', { type: 'object', properties: { sent: { type: 'boolean' }, problems: { type: 'integer' } } }, { sent: true, problems: 2 }),
          401: ok('Wrong or missing secret', ref('FunctionError'), { error: 'unauthorized' }),
          502: ok('Email service refused', ref('FunctionError'), { error: 'send_failed' }),
        },
      },
    },
    '/functions/v1/linkedin-callback': {
      get: {
        tags: ['Scheduled and system'], operationId: 'linkedin_callback', summary: 'LinkedIn returns here after approval', security: [],
        description: 'LinkedIn redirects the browser here after the person approves Hiba. It forwards to `<Hiba address>/dashboard/linkedin/callback` with the same `code` and `state`, only to addresses in `APP_ORIGINS` (no open redirect). Touches no data.',
        parameters: [
          { name: 'code', in: 'query', schema: { type: 'string' } },
          { name: 'state', in: 'query', schema: { type: 'string' }, description: 'Base64url JSON with the Hiba address (`o`) and a one-time value.' },
          { name: 'error', in: 'query', schema: { type: 'string' } },
          { name: 'error_description', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 302: { description: 'Redirect to Hiba', headers: { Location: { schema: { type: 'string', format: 'uri' } } } } },
      },
    },

    // ============================================================ database tables
    ...table({
      name: 'profiles', schema: 'Profile', summary: 'your profile',
      description: 'Your profile: names, onboarding answers (tone, topics, posting rhythm...), terms acceptance, voice profile, draft platforms and notification choices. One row per person, created at sign-up.',
      filters: [filter('id', 'eq.<your user id>')],
      update: 'Change your profile, for example onboarding answers or notification choices. `draft_platforms` must be 1 to 3 of linkedin, x, substack (new drafts are LinkedIn only).',
      updateSchema: ref('ProfileUpdate'),
    }),
    ...table({
      name: 'ideas', schema: 'Idea', summary: 'ideas',
      description: 'Your captured ideas (typed or voice). `saved_at` set = saved for later.',
      filters: [filter('id', 'eq.<uuid>'), filter('saved_at', 'not.is.null')],
      insert: 'Save a new idea (1 to 3000 characters). `user_id` must be you.',
      insertSchema: ref('IdeaInsert'),
    }),
    ...table({
      name: 'posts', schema: 'Post', summary: 'posts',
      description: 'Drafts and posts. Status flow: draft or needs_review > approved > scheduled > published (or failed); archived hides a post.',
      filters: [filter('id', 'eq.<uuid>'), filter('idea_id', 'eq.<uuid>'), filter('status', 'in.(needs_review,approved)'), filter('platform', 'eq.linkedin')],
      update: 'Edit a draft, change its status (approve, back to review), schedule it (`scheduled_for`, at least a few minutes ahead), set images or an attachment, or archive and restore. Database rules refuse invalid status changes and editing published posts.',
      updateSchema: ref('PostUpdate'),
      del: 'Delete a post for good (its idea goes too when it has no other posts). Live LinkedIn posts are not removed from LinkedIn.',
    }),
    ...table({
      name: 'post_versions', schema: 'PostVersion', summary: 'post versions',
      description: 'Earlier versions of a post (AI drafts and your edits), newest last. Shown as Versions when there are 2 or more.',
      filters: [filter('post_id', 'eq.<uuid>')],
      insert: 'Save a version of your post (`source`: ai or edit).',
    }),
    ...table({
      name: 'post_comments', schema: 'PostComment', summary: 'follow-up comments',
      description: 'Follow-up comments for a LinkedIn post (5 to 10). Status: draft > approved > publishing > published (or failed).',
      filters: [filter('id', 'eq.<uuid>'), filter('post_id', 'eq.<uuid>'), filter('status', 'eq.draft')],
      update: 'Edit a comment, include or leave it out, reorder (`position`), set the gap before it (`gap_seconds`, 15 to 3600), approve or take back approval. Posted comments cannot change.',
      updateSchema: ref('PostCommentUpdate'),
      del: 'Delete a comment that is not posted.',
    }),
    ...table({
      name: 'angles', schema: 'Angle', summary: 'angles',
      description: 'Angles suggested for an idea (personal story, practical lesson, opinion...).',
      filters: [filter('idea_id', 'eq.<uuid>')],
      update: 'Only `status` can change (suggested, saved, discarded).',
      updateSchema: { type: 'object', properties: { status: { type: 'string', enum: ['suggested', 'saved', 'discarded'] } } },
    }),
    ...table({
      name: 'images', schema: 'Image', summary: 'media library images',
      description: 'Your image library (Media). Files are in Storage bucket `post-images` under your folder.',
      filters: [filter('id', 'eq.<uuid>')],
      insert: 'Add an uploaded image to your library (upload the file to Storage first).',
      del: 'Remove an image from your library.',
    }),
    ...table({
      name: 'notifications', schema: 'Notification', summary: 'notifications',
      description: 'The bell: drafts ready for review, published, failed, reconnect LinkedIn.',
      filters: [filter('read_at', 'is.null')],
      update: 'Mark as read: only `read_at` can change.',
      updateSchema: { type: 'object', properties: { read_at: time } },
    }),
    ...table({
      name: 'linkedin_connections', schema: 'LinkedInConnectionRow', summary: 'your LinkedIn connection',
      description: 'Your LinkedIn connection (name, picture, expiry). Select only the columns you need, for example `select=name,picture,expires_at`. The token is stored encrypted and is useless outside the function.',
      del: 'Disconnect (the `linkedin` function action `disconnect` does the same).',
    }),
    ...table({
      name: 'publish_attempts', schema: 'PublishAttempt', summary: 'publish attempts',
      description: 'Each try to publish a post or comment, with its outcome (published, retry, failed, unconfirmed). Read-only.',
      filters: [filter('post_id', 'eq.<uuid>')],
    }),
    ...table({
      name: 'usage_limits', schema: 'UsageLimit', summary: 'daily allowances per plan',
      description: 'How many of each AI operation each plan allows per day. Read-only.',
    }),
    ...table({
      name: 'user_plans', schema: 'UserPlan', summary: 'your plan',
      description: 'Your plan (free or pro). No row means free. Read-only.',
    }),

    // ============================================================ RPC
    ...rpc({
      name: 'search_posts', summary: 'Search and filter your posts', description: 'The Posts page: text search over body, title and idea, status and platform filters, newest first, with keyset paging (`p_before_updated` + `p_before_id` from the last row).',
      body: { type: 'object', properties: { p_query: nullable({ type: 'string' }), p_statuses: nullable({ type: 'array', items: ref('PostStatus') }), p_platform: nullable(ref('Platform')), p_before_updated: nullable(time), p_before_id: nullable(uuid), p_limit: { type: 'integer', default: 20 } } },
      example: { p_query: 'meetings', p_statuses: ['needs_review', 'approved'], p_limit: 20 },
      result: { type: 'array', items: ref('PostSearchRow') },
    }),
    ...rpc({
      name: 'my_allowances', summary: 'What is left today', description: 'Used, allowed per window and when the next one is available, per operation (draft, rewrite, angles, comments, comment_rewrite, voice). Each window is 24 hours, except comments: 6 per 30 minutes (migration 0030).',
      result: { type: 'array', items: { type: 'object', properties: { operation: { type: 'string' }, used: { type: 'integer' }, per_day: { type: 'integer' }, next_at: nullable(time) } } },
    }),
    ...rpc({
      name: 'queue_post_comments', summary: 'Schedule approved comments after publishing', description: 'Puts the approved, included comments of a published post in the queue, each after its gap. Returns how many were queued.',
      body: { type: 'object', required: ['p_post_id'], properties: { p_post_id: uuid } }, example: { p_post_id: '00000000-0000-4000-8000-000000000003' }, result: { type: 'integer' },
    }),
    ...rpc({
      name: 'prepare_repost', summary: 'Get a published post ready to post again', description: 'For "Post again" (HPD-209): moves my published LinkedIn post back to Approved, forgets its old LinkedIn link, and puts its approved comments back in line. The app then publishes it as usual. Refused while a comment of the post is being posted.',
      body: { type: 'object', required: ['p_post_id'], properties: { p_post_id: uuid } }, example: { p_post_id: '00000000-0000-4000-8000-000000000003' }, result: { type: 'null' },
    }),
    ...rpc({
      name: 'undo_repost', summary: 'Take back "Post again"', description: 'Before the post is posted again: puts it back to Posted with its old LinkedIn link and its posted comments. Returns that link. Refused when there is nothing to take back, or while Hiba is posting it.',
      body: { type: 'object', required: ['p_post_id'], properties: { p_post_id: uuid } }, example: { p_post_id: '00000000-0000-4000-8000-000000000003' }, result: nullable({ type: 'string' }),
    }),
    ...rpc({
      name: 'schedule_post_auto', summary: 'Schedule an automatic post on the next free day',
      description: 'For "Publish automatically" (HPD-215): takes the first of the given times whose day (in `p_zone`) has no other scheduled post, and moves my LinkedIn draft (or approved post) straight to Scheduled at that time. One person at a time, so two devices never take the same day. Returns the time taken, or null when none was free (nothing changes). A held post (Needs review) is never scheduled here.',
      body: { type: 'object', required: ['p_post', 'p_slots', 'p_zone'], properties: { p_post: uuid, p_slots: { type: 'array', items: { type: 'string', format: 'date-time' } }, p_zone: { type: 'string', description: 'IANA time zone, for example Asia/Dubai.' } } },
      example: { p_post: '00000000-0000-4000-8000-000000000003', p_slots: ['2026-12-14T05:00:00Z', '2026-12-15T05:00:00Z'], p_zone: 'Asia/Dubai' },
      result: nullable({ type: 'string', format: 'date-time' }),
    }),
    ...rpc({
      name: 'delete_saved_idea', summary: 'Delete a saved idea', description: 'Deletes one of your saved ideas that has no posts. Returns true when deleted.',
      body: { type: 'object', required: ['p_idea'], properties: { p_idea: uuid } }, result: { type: 'boolean' },
    }),
    ...rpc({ name: 'my_account_paused', summary: 'Is my account paused?', description: 'True when an admin suspended the account; the app then signs out.', result: { type: 'boolean' } }),
    ...rpc({ name: 'delete_my_account', summary: 'Delete my account', description: '**Permanent.** Deletes the account and everything in it (profile, ideas, posts, images, LinkedIn connection). Live LinkedIn posts stay on LinkedIn.', result: { type: 'null' } }),
    ...rpc({
      name: 'report_app_error', summary: 'Report a problem seen in the browser', security: PUBLIC,
      description: 'Records a short problem report for the admin page (no personal content). Allowed signed in or not.',
      body: { type: 'object', required: ['p_source', 'p_area', 'p_message'], properties: { p_source: { type: 'string', enum: ['browser', 'function', 'publisher'] }, p_area: { type: 'string', maxLength: 80 }, p_message: { type: 'string', maxLength: 500 }, p_path: nullable({ type: 'string', maxLength: 200 }) } },
      example: { p_source: 'browser', p_area: 'capture', p_message: 'Draft button did nothing', p_path: '/dashboard/capture' },
      result: { type: 'null' },
    }),
    ...rpc({ name: 'is_admin', tag: 'Admin', summary: 'Am I an admin?', description: 'True only for people in admin_users.', result: { type: 'boolean' } }),
    ...rpc({ name: 'admin_overview', tag: 'Admin', summary: 'Admin overview numbers', description: 'Admins only: people, sign-ups, posts by status, failures, publisher health, AI usage and cost.', result: { type: 'object', additionalProperties: true } }),
    ...rpc({
      name: 'admin_list_users', tag: 'Admin', summary: 'List and search people', description: 'Admins only. Search by email or name; paged.',
      body: { type: 'object', properties: { p_search: nullable({ type: 'string' }), p_limit: { type: 'integer', default: 50 }, p_offset: { type: 'integer', default: 0 } } },
      example: { p_search: 'gmail', p_limit: 50, p_offset: 0 },
      result: { type: 'array', items: ref('AdminUserRow') },
    }),
    ...rpc({
      name: 'admin_recent_errors', tag: 'Admin', summary: 'Recent problems', description: 'Admins only. Latest app_errors rows.',
      body: { type: 'object', properties: { p_limit: { type: 'integer', default: 50 } } }, result: { type: 'array', items: ref('AppError') },
    }),
    ...rpc({
      name: 'admin_audit_log', tag: 'Admin', summary: 'Audit log', description: 'Admins only. Sign-ups, LinkedIn connections, failed publishes, suspensions and admin changes.',
      body: { type: 'object', properties: { p_limit: { type: 'integer', default: 50 } } }, result: { type: 'array', items: ref('AuditRow') },
    }),
    ...rpc({
      name: 'admin_set_suspended', tag: 'Admin', summary: 'Mark an account suspended (database part only)', description: 'Admins only. Use **POST /functions/v1/admin** instead: it also signs the person out. Calling this alone only changes the record.',
      body: { type: 'object', required: ['p_user_id', 'p_suspend'], properties: { p_user_id: uuid, p_suspend: { type: 'boolean' }, p_reason: nullable({ type: 'string', maxLength: 300 }) } }, result: { type: 'null' },
    }),

    // ============================================================ storage
    '/storage/v1/object/{bucket}/{path}': {
      parameters: [
        { name: 'bucket', in: 'path', required: true, schema: { type: 'string', enum: ['post-images', 'post-media', 'data-exports'] }, description: 'post-images: JPEG, PNG, GIF up to 5 MB. post-media: MP4, MOV, PDF, PPT(X), DOC(X) up to 50 MB. data-exports: ZIP up to 50 MB.' },
        { name: 'path', in: 'path', required: true, schema: { type: 'string' }, example: '00000000-0000-4000-8000-0000000000aa/photo.jpg', description: 'Must start with your own user id folder.' },
      ],
      get: {
        tags: ['Storage'], operationId: 'storage_download', summary: 'Download one of your files', security: USER,
        responses: { 200: { description: 'The file', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } }, 400: { description: 'Not found or not yours', content: json(ref('StorageError')) } },
      },
      post: {
        tags: ['Storage'], operationId: 'storage_upload', summary: 'Upload a file to your folder', security: USER,
        parameters: [{ name: 'x-upsert', in: 'header', schema: { type: 'string', enum: ['true', 'false'] }, description: 'true to replace an existing file.' }],
        requestBody: { required: true, content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } }, 'image/png': { schema: { type: 'string', format: 'binary' } }, 'video/mp4': { schema: { type: 'string', format: 'binary' } }, 'application/pdf': { schema: { type: 'string', format: 'binary' } }, 'application/zip': { schema: { type: 'string', format: 'binary' } } } },
        responses: { 200: ok('Uploaded', { type: 'object', properties: { Key: { type: 'string' }, Id: { type: 'string' } } }), 400: { description: 'Wrong type, too large, or not your folder', content: json(ref('StorageError')) } },
      },
      delete: {
        tags: ['Storage'], operationId: 'storage_delete', summary: 'Delete one of your files', security: USER,
        responses: { 200: ok('Deleted', { type: 'object', properties: { message: { type: 'string' } } }), 400: { description: 'Not found or not yours', content: json(ref('StorageError')) } },
      },
    },
    '/storage/v1/object/sign/{bucket}/{path}': {
      parameters: [
        { name: 'bucket', in: 'path', required: true, schema: { type: 'string', enum: ['post-images', 'post-media', 'data-exports'] } },
        { name: 'path', in: 'path', required: true, schema: { type: 'string' } },
      ],
      post: {
        tags: ['Storage'], operationId: 'storage_sign', summary: 'A private link to one of your files', security: USER,
        description: 'Short-lived link for showing a preview (the app uses 1 hour).',
        requestBody: { required: true, content: json({ type: 'object', required: ['expiresIn'], properties: { expiresIn: { type: 'integer', description: 'Seconds', example: 3600 } } }) },
        responses: { 200: ok('Link (relative; prefix with the server and /storage/v1)', { type: 'object', properties: { signedURL: { type: 'string' } } }), 400: { description: 'Not found or not yours', content: json(ref('StorageError')) } },
      },
    },
  },

  components: {
    securitySchemes: {
      apikey: { type: 'apiKey', in: 'header', name: 'apikey', description: 'The project\'s public anon key (safe to share with browsers; it grants nothing by itself). Supabase dashboard > Project Settings > API Keys.' },
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'The `access_token` from POST /auth/v1/token?grant_type=password. Lasts about an hour.' },
      publisherSecret: { type: 'apiKey', in: 'header', name: 'x-publisher-secret', description: 'Only the database scheduler has it. Never share it.' },
    },
    schemas: {
      // ---------- shared
      Platform: { type: 'string', enum: ['linkedin', 'x', 'substack'], description: 'New drafts are LinkedIn only; x and substack remain on older posts.' },
      PostStatus: { type: 'string', enum: ['draft', 'needs_review', 'approved', 'scheduled', 'published', 'failed', 'archived'] },
      FunctionError: { type: 'object', required: ['error'], properties: { error: { type: 'string', description: 'A short code, listed under each request.' }, detail: { type: 'string' } } },
      LimitError: { type: 'object', required: ['error'], properties: { error: { type: 'string', enum: ['daily_limit', 'rate_limited'] }, operation: { type: 'string' }, nextAt: nullable(time) } },
      PostgrestError: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: nullable({ type: 'string' }), hint: nullable({ type: 'string' }) } },
      AuthError: { type: 'object', properties: { error: { type: 'string' }, error_description: { type: 'string' }, code: { type: ['integer', 'string'] }, msg: { type: 'string' } } },
      StorageError: { type: 'object', properties: { statusCode: { type: 'string' }, error: { type: 'string' }, message: { type: 'string' } } },
      FunctionInfo: { type: 'object', properties: { version: { type: 'integer' }, features: { type: 'array', items: { type: 'string' } } }, example: { version: 11, features: ['comments', 'comment-status', 'voice', 'platforms', 'limits', 'brand-core', 'comments-add', 'auto-publish', 'auto-comments', 'comment-voice', 'content-intent', 'layout', 'auto-images'] } },
      OkResult: { type: 'object', properties: { ok: { const: true } } },

      // ---------- auth
      SignUpRequest: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8 }, data: { type: 'object', description: 'User metadata, for example terms_version.', additionalProperties: true } } },
      PasswordSignIn: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } } },
      AuthUser: { type: 'object', properties: { id: uuid, email: { type: 'string' }, email_confirmed_at: nullable(time), created_at: time, last_sign_in_at: nullable(time), user_metadata: { type: 'object', additionalProperties: true } } },
      Session: { type: 'object', properties: { access_token: { type: 'string' }, token_type: { const: 'bearer' }, expires_in: { type: 'integer' }, expires_at: { type: 'integer' }, refresh_token: { type: 'string' }, user: ref('AuthUser') } },
      AuthUserOrSession: { oneOf: [ref('AuthUser'), ref('Session')] },

      // ---------- functions
      DraftingRequest: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['info', 'angles', 'comments', 'comment'], description: 'Leave out for drafts and rewrites.' },
          ideaId: { ...uuid, description: 'Required for every mode except info.' },
          platforms: { type: 'array', items: ref('Platform'), description: 'New drafts: which platforms (only linkedin is written).' },
          platform: { ...ref('Platform'), description: 'Rewrite one draft (with guidance).' },
          guidance: { type: 'string', maxLength: 300, description: 'Your instruction for the rewrite.' },
          angleId: { ...uuid, description: 'Write from this angle.' },
          postId: { ...uuid, description: 'mode comments: the LinkedIn post.' },
          count: { type: ['integer', 'string'], minimum: 1, maximum: 10, description: 'mode comments: how many (5 to 10; with add, 1 or more up to a total of 10).' },
          add: { type: 'boolean', description: 'mode comments: add to the existing ones instead of replacing drafts.' },
          auto: { type: 'boolean', description: 'New drafts in "Publish automatically" mode: use the quality process (ignored unless the saved setting is automatic).' },
          images: { type: 'array', maxItems: 12, description: 'Only with auto: the images the person approved for automatic posts, as {id, note} (one-line description). The images themselves stay on their device.', items: { type: 'object', properties: { id: { type: 'string' }, note: { type: 'string', maxLength: 160 } } } },
          commentId: { ...uuid, description: 'mode comment: the comment to rewrite.' },
        },
      },
      DraftsResult: { type: 'object', properties: { posts: { type: 'array', items: ref('Post') }, auto: { type: 'boolean', description: 'Only with auto: the quality process was used.' }, hold: { type: 'string', description: 'Only with auto: why the post waits for the person (empty = ready to schedule).' }, comments: { type: 'integer', description: 'Only with auto: approved follow-up comments saved for the LinkedIn post (0 = none yet; the app then writes them).' }, image: { type: 'string', description: 'Only with auto: id of the approved image the AI chose (empty = none fits; the app uses the default).' } } },
      AnglesResult: { type: 'object', properties: { angles: { type: 'array', items: ref('Angle') } } },
      CommentsResult: { type: 'object', properties: { comments: { type: 'array', items: ref('PostComment') } } },
      TranscribeRequest: { type: 'object', required: ['audio'], properties: { audio: { type: 'string', format: 'binary', description: 'The recording (webm, ogg, mp4, m4a, mp3, wav), up to 10 MB.' }, seconds: { type: 'number', minimum: 0, maximum: 330, description: 'Length in seconds, for the cost record.' } } },
      TranscribeResult: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } },
      LinkedInRequest: {
        type: 'object', required: ['action'],
        properties: {
          action: { type: 'string', enum: ['info', 'start', 'exchange', 'disconnect', 'publish', 'comment'] },
          origin: { type: 'string', format: 'uri', description: 'start: the Hiba address to return to (must be in APP_ORIGINS).' },
          code: { type: 'string', description: 'exchange: from LinkedIn.' },
          state: { type: 'string', description: 'exchange: from LinkedIn.' },
          postId: { ...uuid, description: 'publish: an approved LinkedIn post.' },
          commentId: { ...uuid, description: 'comment: an approved, included comment of a published post.' },
        },
      },
      LinkedInStartResult: { type: 'object', properties: { url: { type: 'string', format: 'uri', description: 'Open this LinkedIn approval page.' } } },
      LinkedInConnection: { type: 'object', properties: { name: nullable({ type: 'string' }), picture: nullable({ type: 'string' }), expires_at: time } },
      LinkedInPublishResult: { type: 'object', properties: { published: { const: true }, url: nullable({ type: 'string', format: 'uri' }), image: { type: 'boolean' }, images: { type: 'integer' }, attachment: { type: 'boolean' }, commentsQueued: { type: 'boolean' }, warning: { type: 'string', enum: ['saved_status_failed'], description: 'Posted on LinkedIn, but Hiba could not save the new status.' } } },
      SendMyDataRequest: { type: 'object', properties: { check: { type: 'boolean' }, path: { type: 'string', description: '<your user id>/<file>.zip in data-exports' }, email: { type: 'string', format: 'email' } } },
      SendMyDataCheck: { type: 'object', properties: { allowed: { type: 'boolean' }, nextAt: nullable(time) } },
      SendMyDataSent: { type: 'object', properties: { sent: { const: true }, expiresAt: time } },
      AdminRequest: { type: 'object', required: ['action', 'userId'], properties: { action: { type: 'string', enum: ['suspend', 'reactivate'] }, userId: uuid, reason: { type: 'string', maxLength: 300 } } },

      // ---------- tables
      Profile: {
        type: 'object',
        properties: {
          id: uuid, preferred_name: nullable({ type: 'string', maxLength: 60 }), first_name: nullable({ type: 'string', maxLength: 60 }), last_name: nullable({ type: 'string', maxLength: 60 }),
          onboarding: { type: 'object', additionalProperties: true, description: 'Answers by question id: preferredName, craft, intro, writingSample, goals, audience, tone, topics, platforms, frequency (1 to 7 posts a week), approval (i-will-review-every-post or publish-automatically), workingPrefs (["autoDraft=on","bestTimes=on","postingTime=09:00","timezone=Asia/Dubai","postingDays=mon,tue,wed,thu,fri"]), followUpComments (on/off).' },
          onboarding_completed: { type: 'boolean' }, terms_accepted_at: nullable(time), terms_version: nullable({ type: 'string' }),
          voice_profile: nullable({ type: 'object', additionalProperties: true, description: 'How Hiba hears you (tone and themes), written by the drafting function.' }), voice_profile_at: nullable(time),
          draft_platforms: { type: 'array', items: ref('Platform'), minItems: 1, maxItems: 3 },
          notify: { type: 'object', description: 'Bell notifications: { review: bool, published: bool }. Failures always show.', additionalProperties: { type: 'boolean' } },
          created_at: time, updated_at: time,
        },
      },
      ProfileUpdate: { type: 'object', properties: { preferred_name: { type: 'string' }, first_name: { type: 'string' }, last_name: { type: 'string' }, onboarding: { type: 'object', additionalProperties: true }, onboarding_completed: { type: 'boolean' }, terms_accepted_at: time, terms_version: { type: 'string' }, draft_platforms: { type: 'array', items: ref('Platform') }, notify: { type: 'object', additionalProperties: { type: 'boolean' } } } },
      Idea: { type: 'object', properties: { id: uuid, user_id: uuid, body: { type: 'string', minLength: 1, maxLength: 3000 }, source: { type: 'string', enum: ['typed', 'voice'] }, saved_at: nullable(time), created_at: time } },
      IdeaInsert: { type: 'object', required: ['user_id', 'body'], properties: { user_id: uuid, body: { type: 'string', minLength: 1, maxLength: 3000 }, source: { type: 'string', enum: ['typed', 'voice'], default: 'typed' }, saved_at: nullable(time) } },
      PostImageItem: { type: 'object', properties: { path: { type: 'string' }, alt: nullable({ type: 'string' }) } },
      PostAttachment: { type: 'object', properties: { path: { type: 'string' }, kind: { type: 'string', enum: ['video', 'document'] }, title: { type: 'string' }, bytes: { type: 'integer' } } },
      Post: {
        type: 'object',
        properties: {
          id: uuid, user_id: uuid, idea_id: uuid, platform: ref('Platform'), title: nullable({ type: 'string', maxLength: 200 }), body: { type: 'string', maxLength: 30000 },
          status: ref('PostStatus'), scheduled_for: nullable(time), published_at: nullable(time), failure_reason: nullable({ type: 'string' }),
          external_id: nullable({ type: 'string' }), external_url: nullable({ type: 'string', description: 'The live LinkedIn post' }),
          images: { type: 'array', items: ref('PostImageItem'), maxItems: 9 }, attachment: nullable(ref('PostAttachment')),
          image_path: nullable({ type: 'string', description: 'Older single image (kept in step with images).' }), image_alt: nullable({ type: 'string' }),
          archived_from: nullable({ type: 'string' }), archived_at: nullable(time), publish_attempts: { type: 'integer' }, created_at: time, updated_at: time,
        },
      },
      PostUpdate: { type: 'object', properties: { title: nullable({ type: 'string' }), body: { type: 'string' }, status: ref('PostStatus'), scheduled_for: nullable(time), images: { type: 'array', items: ref('PostImageItem') }, attachment: nullable(ref('PostAttachment')) } },
      PostSearchRow: { type: 'object', properties: { id: uuid, idea_id: uuid, platform: ref('Platform'), title: nullable({ type: 'string' }), body: { type: 'string' }, status: ref('PostStatus'), scheduled_for: nullable(time), failure_reason: nullable({ type: 'string' }), external_url: nullable({ type: 'string' }), image_path: nullable({ type: 'string' }), image_alt: nullable({ type: 'string' }), created_at: time, updated_at: time, idea_body: { type: 'string' }, archived_from: nullable({ type: 'string' }), archived_at: nullable(time) } },
      PostVersion: { type: 'object', properties: { id: uuid, user_id: uuid, post_id: uuid, title: nullable({ type: 'string' }), body: { type: 'string', maxLength: 30000 }, source: { type: 'string', enum: ['ai', 'edit'] }, guidance: nullable({ type: 'string', maxLength: 300 }), created_at: time } },
      PostComment: { type: 'object', properties: { id: uuid, user_id: uuid, post_id: uuid, position: { type: 'integer', minimum: 1, maximum: 50 }, body: { type: 'string', minLength: 1, maxLength: 1250 }, included: { type: 'boolean' }, status: { type: 'string', enum: ['draft', 'approved', 'publishing', 'published', 'failed'] }, gap_seconds: nullable({ type: 'integer', minimum: 15, maximum: 3600 }), due_at: nullable(time), external_id: nullable({ type: 'string' }), published_at: nullable(time), failure_reason: nullable({ type: 'string' }), created_at: time, updated_at: time } },
      PostCommentUpdate: { type: 'object', properties: { body: { type: 'string', maxLength: 1250 }, included: { type: 'boolean' }, position: { type: 'integer' }, gap_seconds: nullable({ type: 'integer', minimum: 15, maximum: 3600 }), status: { type: 'string', enum: ['draft', 'approved'] } } },
      Angle: { type: 'object', properties: { id: uuid, user_id: uuid, idea_id: uuid, kind: { type: 'string', enum: ['personal_story', 'practical_lesson', 'common_mistake', 'opinion', 'beginners_guide', 'professional_insight', 'audience_question', 'motivational'] }, title: { type: 'string', maxLength: 120 }, summary: { type: 'string', maxLength: 400 }, status: { type: 'string', enum: ['suggested', 'saved', 'chosen', 'discarded'] }, created_at: time, updated_at: time } },
      Image: { type: 'object', properties: { id: uuid, user_id: uuid, path: { type: 'string', description: '<user id>/<file name>' }, source: { type: 'string', enum: ['upload', 'generated'] }, prompt: nullable({ type: 'string' }), alt: nullable({ type: 'string', maxLength: 300 }), width: nullable({ type: 'integer' }), height: nullable({ type: 'integer' }), bytes: nullable({ type: 'integer', maximum: 5242880 }), created_at: time } },
      Notification: { type: 'object', properties: { id: uuid, user_id: uuid, kind: { type: 'string', enum: ['review', 'published', 'failed', 'reconnect'] }, idea_id: nullable(uuid), post_id: nullable(uuid), message: { type: 'string', maxLength: 600 }, event_key: { type: 'string' }, created_at: time, read_at: nullable(time) } },
      LinkedInConnectionRow: { type: 'object', properties: { user_id: uuid, member_id: { type: 'string' }, name: nullable({ type: 'string' }), picture: nullable({ type: 'string' }), scope: nullable({ type: 'string' }), expires_at: time, connected_at: time, updated_at: time, access_token_enc: { type: 'string', description: 'Encrypted; never select it.' } } },
      PublishAttempt: { type: 'object', properties: { id: uuid, user_id: uuid, post_id: uuid, comment_id: nullable(uuid), started_at: time, finished_at: nullable(time), outcome: nullable({ type: 'string', enum: ['published', 'retry', 'failed', 'unconfirmed'] }), detail: nullable({ type: 'string' }) } },
      UsageLimit: { type: 'object', properties: { plan: { type: 'string', enum: ['free', 'pro'] }, operation: { type: 'string', enum: ['draft', 'rewrite', 'angles', 'comments', 'comment_rewrite', 'voice'] }, per_day: { type: 'integer' } } },
      UserPlan: { type: 'object', properties: { user_id: uuid, plan: { type: 'string', enum: ['free', 'pro'] }, updated_at: time } },
      AppError: { type: 'object', properties: { id: { type: 'integer' }, created_at: time, source: { type: 'string', enum: ['browser', 'function', 'publisher'] }, area: { type: 'string' }, message: { type: 'string' }, path: nullable({ type: 'string' }), user_id: nullable(uuid) } },
      AuditRow: { type: 'object', properties: { id: { type: 'integer' }, created_at: time, event: { type: 'string', enum: ['user_signed_up', 'linkedin_connected', 'linkedin_disconnected', 'publish_failed', 'account_suspended', 'account_reactivated', 'admin_added', 'admin_removed'] }, actor_email: nullable({ type: 'string' }), subject_email: nullable({ type: 'string' }), detail: { type: 'object', additionalProperties: true } } },
      AdminUserRow: { type: 'object', properties: { id: uuid, email: { type: 'string' }, name: nullable({ type: 'string' }), created_at: time, verified: { type: 'boolean' }, last_sign_in_at: nullable(time), last_activity_at: nullable(time), onboarded: { type: 'boolean' }, plan: { type: 'string' }, linkedin: { type: 'string' }, posts: { type: 'integer' }, published: { type: 'integer' }, suspended: { type: 'boolean' }, is_admin: { type: 'boolean' }, total: { type: 'integer' } } },
    },
  },
}
