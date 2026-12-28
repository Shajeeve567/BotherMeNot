# bother-me-not — Architecture

A developer notification filter. GitHub sends events; an evaluator decides whether each one is worth interrupting you for; the ones that are get delivered to Slack.

This document describes the system **as it is built today**. Planned work is marked as such, in [Build status](#build-status) and [Known gaps](#known-gaps).

---

## The core idea

Most notification tools deliver everything. This one filters first. Every incoming event (a **signal**) gets a **decision**:

```ts
{ deliver: boolean, urgency: "high" | "medium" | "low", reason: string, summary: string, score: 0–100, evaluator: "ai" | "rules", model?: string, rule?: { id: string | null, name: string } }
```

- `deliver: false`: the signal is kept in the project's history (shown as "skipped") and nobody is interrupted.
- `deliver: true`: one **delivery** is created per notification channel of the project and sent.

The decision is **data, not an action**. The AI returns a yes/no; ordinary code acts on it. The model never sends anything itself (see [Design decisions](#design-decisions)).

---

## System overview

```
GitHub App webhook
      │  POST /webhooks/github/app
      ▼
┌──────────────────────┐
│ apps/api             │  verify HMAC · resolve repo → project · normalize · dedupe · enqueue
└─────────┬────────────┘
          ▼
ai-engine-processing
          │
          ▼
┌──────────────────────────────────────┐
│ apps/ai-engine                       │
│ 1. built-in + project rules          │
│ 2. unmatched → Mastra AI evaluator   │
└───────┬──────────────────────────────┘
        │ decision saved on the signal (signals.formatted)
        │ deliver = true → one deliveries row per channel
        ▼
notification-delivery
        │
        ▼
┌──────────────────────────┐
│ apps/worker              │  load delivery · decrypt channel secret · buildAlert · send
│ handleDelivery           │
└───────┬──────────────────┘
        ▼
packages/notify ── Slack incoming webhook
```

Everything a user sees goes through `apps/web` (React), which talks only to `apps/api`.

---

## Monorepo structure

pnpm workspace. Every package is TypeScript and consumed from source (`main: src/index.ts`).

```
bother-me-not/
├── apps/
│   ├── api/         Fastify: auth, GitHub App webhook + setup, project REST API
│   ├── ai-engine/   BullMQ worker: rules first, AI evaluation for unmatched signals, queue deliveries
│   ├── worker/      BullMQ worker: notification delivery
│   └── web/         React + Vite + TanStack Query: landing page and dashboard
│
└── packages/
    ├── contracts/   Zod schemas, inferred types, and the pure shared rule evaluator
    ├── db/          Drizzle schema, migrations, repos, secret encryption
    ├── domain/      Plain TS types: Signal, SignalType, SignalStatus, SignalPayload
    ├── queue/       BullMQ queue names, Redis connection, queue instances
    ├── notify/      Channel senders (Slack), alert builder, enqueueDelivery
    ├── github/      GitHub App credentials and API access, shared by api and ai-engine
    └── config/      Shared tsconfig
```

### Dependency rules

- `apps/*` depend on `packages/*`; packages never import apps.
- `packages/db` is the only code that touches Postgres. Apps go through its **repos** (`signalsRepo`, `deliveriesRepo`, …), never raw queries.
- `packages/notify`'s senders don't touch the database: they take data in and return a `SendResult`. The worker does all database work around them. (`enqueueDelivery` lives in `notify` and imports `packages/queue`, so importing `notify` opens Redis connections.)
- `packages/contracts` is the source of truth for shapes that cross a process boundary. Types are inferred with `z.infer`, never hand-written twice.

---

## Data model

Postgres 16, Drizzle ORM. Migrations in `packages/db/migrations` (`0000`–`0010`). Every `project_id` foreign key is `ON DELETE CASCADE`: deleting a project removes everything under it.

```
users ──< auth_identities
  └──< projects
         ├──< source_connections     which GitHub repos feed this project
         ├──1 projectContext         the AI-learned note about the project
         ├──1 ai_model_configs       optional: the project's own model + key
         ├──< project_rules          ordered deterministic rules run before the AI
         ├──< notification_channels  where alerts go (Slack)
         ├──< signals                incoming events + the decision
         └──< deliveries             one row per attempt to tell a channel about a signal
```

| Table | Key columns | Notes |
|---|---|---|
| `users` | `email`, `display_name`, `avatar_url` | No login data here. |
| `auth_identities` | `user_id`, `provider`, `provider_account_id`, `access_token` | Unique `(provider, provider_account_id)`. GitHub today; a user can gain more providers later without schema change. The OAuth token is stored **unencrypted**. |
| `projects` | `user_id`, `name`, `ai_context` | `ai_context` is the owner-written free text added to the AI prompt. At most 2000 characters (check constraint); `NULL` or `""` means none. One owner per project. |
| `projectContext` | `project_id`, `context`, `updated_at` | One per project (`project_id` unique). The AI-maintained learned note; separate from `projects.ai_context`. `context` is non-blank and at most 2000 characters (check constraint); no row means nothing learned yet. Cascades with the project. |
| `project_rules` | `project_id`, `name`, `enabled`, `position`, `conditions`, `action`, `urgency` | Ordered custom rules run before the AI. `conditions` is JSONB validated by `ruleConditionsSchema`. Unique order is by `(position, created_at, id)`; a check constraint ties `urgency` to `action = 'deliver'`. Cascades with the project. |
| `source_connections` | `source_type`, `external_id` (installation id), `repo_id`, `repo_full_name` | Unique `(source_type, external_id, repo_id)`: **a repo feeds exactly one project**, which is how a webhook finds its project. `repo_id` survives renames; `repo_full_name` is display only. |
| `ai_model_configs` | `provider`, `model`, `api_key_encrypted`, `key_hint` | `project_id` unique: one config per project. Stored key always belongs to the stored provider. |
| `notification_channels` | `channel_type`, `label`, `secret_encrypted`, `secret_hint` | Unique `(project_id, channel_type)`: one Slack channel per project. The secret is the Slack webhook URL. |
| `signals` | `source`, `external_id`, `type`, `payload`, `raw_payload`, `status`, `formatted`, `error` | Unique `(source, external_id, project_id)` makes ingestion idempotent. `formatted` holds the decision. `error` is fixed, user-safe text. |
| `deliveries` | `signal_id`, `channel_id`, `channel_type`, `status`, `attempts`, `error`, `sent_at` | Unique `(signal_id, channel_id)`: a retry finds the same row instead of sending twice. `channel_id` is `ON DELETE SET NULL` and `channel_type` is copied, so history survives removing a channel. Indexed on `(project_id, created_at)`. |

**Signal status:** `received` → `processing` → `processed` or `failed`.
**Delivery status:** `pending` (queued, or retrying with `error` set) → `sent` or `failed`.

### Secrets

`packages/db/src/crypto.ts`: AES-256-GCM with a 32-byte `ENCRYPTION_KEY`. Stored as `v1.<iv>.<tag>.<ciphertext>`. The **project id is the additional authenticated data**, so a ciphertext copied into another project's row fails to decrypt.

Each secret-holding repo has *public* reads that never select the encrypted column, and exactly one method that decrypts:

| Secret | Decrypting method | Used by |
|---|---|---|
| AI API key | `aiModelConfigsRepo.findWithKeyByProjectId` | AI engine |
| Slack webhook URL | `notificationChannelsRepo.findWithSecretById(id, projectId)` | delivery worker, test-send route |

Only the last 4 characters (`*_hint`) ever reach the browser.

---

## Request and job flows

### 1. Sign-in (GitHub OAuth)

`GET /auth/github` → GitHub → `GET /auth/github/callback` → `usersRepo.findOrCreateFromGithub` (user + identity created in one transaction; token refreshed on later logins) → a JWT `{ userId, exp }` set as the httpOnly `session` cookie → redirect to the web app.

Sessions last `config.sessionDays` (7): the token's `exp` and the cookie's `maxAge` are both set from it. Every `/api/*` route uses `app.authenticate`, which verifies the signature and expiry and also requires `userId` and `exp` to be present, so a token without an expiry, or another token signed with the same secret (the install `state`), is refused. On a 401 the web app drops to anonymous and shows the sign-in page.

### 2. Connecting repositories (GitHub App)

1. `POST /api/projects/:id/connect`. If the app is already installed on the user's GitHub account, return `{ installationId }` and the web app shows its repo picker. Otherwise return an install URL carrying a 10-minute signed `state` `{ projectId, uid }` (`uid`, not `userId`, so it can never be used as a session token).
2. GitHub redirects to `GET /github-app/setup`. The API verifies the `state`, re-checks the project owner, **confirms with GitHub that the installation belongs to this user** (installation ids are guessable), then redirects to the project's Settings page.
3. The repo picker: `GET /api/projects/:id/github/repos` lists what the installation can see; `POST` links one repo (`sourceConnectionsRepo.create`, `409` if another project already owns it). The repo name is read from GitHub, never trusted from the client.

#### GitHub App access (`packages/github`)

`createGithubApp({ appId, privateKey })` turns the app's private key into two kinds of credential:

| Credential | Says | Can call |
|---|---|---|
| App JWT | "I am this app" | only `/app/*`: which installations exist and who owns them |
| Installation token (~1 hour, cached) | "this user installed me on these repos" | what that installation granted, nothing else |

`installationGet(installationId, path)` reads anything an installation allows and never throws: it returns `{ ok: true, data }` or `{ ok: false, reason }` (`forbidden`, `not_found`, `unavailable`, `error`). The API and the AI engine each create their own handle; both check the credentials at boot. The AI engine doesn't use it for decisions yet.

The app is registered once, by the developer. Its settings define what every user is asked for at install:

| Setting | Value |
|---|---|
| Permissions | `contents`, `checks`, `actions`, `issues`, `pull_requests`, `metadata`, all **read-only** |
| Events used | `issues`, `issue_comment`, `pull_request`, `check_run` (any others are ignored) |

Adding a permission later applies to new installs at once, but existing installations keep the old set until their owner accepts the update. Until then GitHub answers 403 and doesn't send events that need it.

### 3. Ingestion: `POST /webhooks/github/app` (synchronous, fast)

```
verify X-Hub-Signature-256 with GITHUB_APP_WEBHOOK_SECRET     → 401 if bad, 400 if headers missing
installation.deleted          → delete all connections of that installation
installation_repositories     → delete connections for removed repos
other events:
  find project by (installation.id, repository.id)            → 200 no-op if not connected
  normalizeGithubPayload(event, deliveryId, payload)          → 200 no-op if not a tracked event
  signalsRepo.insertSignal(...)                               → idempotent on (source, deliveryId, project)
  if new: enqueue { signalId } on ai-engine-processing
reply 200 { received, signalId, duplicate }
```

Tracked events (`normalize-github.ts`):

| GitHub event | Signal type |
|---|---|
| `issues` · opened | `issue_created` |
| `issue_comment` · created | `issue_commented` |
| `pull_request` · opened / synchronize | `pr_opened` / `pr_synchronized` |
| `check_run` · conclusion failure / success | `ci_run_failed` / `ci_run_succeeded` |

Every newly ingested signal enters `ai-engine-processing`; there is no separate rules queue.

### 4. Signal evaluation: `apps/ai-engine` `handleSignal`

```
load signal (missing → UnrecoverableError) · already processed → return
load project · load projectContext (the learned note) · status = processing
decision = signals.formatted if it already holds a valid decision      ← a retry never pays for a second evaluation
         : evaluateRules():
             built-in: ci_run_succeeded → Skip passing CI
             custom project_rules, enabled only, position ascending → first match wins
           ?? evaluate(): resolveModel(project config or default) → Mastra agent with
                 buildInstructions(project, learned note) + formatSignal(signal), structured output = aiOutputSchema
           stamp evaluator = "rules" + rule provenance, or evaluator = "ai" + model → save to signals.formatted
queueDeliveries(signal, decision)    ← outside the provider error handling
if evaluator = "ai": updateLearnedContext(...) ← second AI call; failures are logged, never fail the signal
status = processed                   ← always last
```

- **Rules first** (`evaluateRules`, `ruleConditionsSchema`, `projectRulesRepo`): rules match all configured conditions using only stored signal fields — event type, repository, author (`any`, `bot` for `[bot]` logins, or a specific login), labels, and title/body text. Actions are Skip or Deliver at Low/Medium/High urgency. Disabled rules are skipped. Rule decisions carry `rule: { id, name }` provenance (`id: null` for the built-in) and never call the model or update the learned context. Unmatched signals go to the AI.
- **Built-in default**: `ci_run_succeeded` is always skipped by "Skip passing CI"; custom rules cannot override it.
- **Preview** (`POST /api/projects/:id/rules/preview`): runs the same pure evaluator against the saved rules and a recent project signal without sending, mutating, or calling the AI.

- **Model choice** (`resolveModel`): the project's own `ai_model_configs` row wins. Otherwise the server default `google/gemini-3.8-flash` with `GOOGLE_GENERATIVE_AI_API_KEY`. There is deliberately **no fallback** from a failing project key to the server key.
- **Provider errors** (`providerErrors.ts`): an `AI_APICallError` the SDK marks not retryable (bad key, unknown model, bad request) is permanent → `markFailed` with fixed text + `UnrecoverableError`. Anything else → `markFailed("temporary problem")` and rethrow for BullMQ retry. Stored text is never the provider's message, which can echo part of the key.
- **Learned context** (`contextAgent.ts`, `learnContext.ts`): once the decision is saved and deliveries are queued, a second agent merges the existing note, the owner's context, the signal and the decision into an updated note. The note is capped at 2000 characters (also a DB check constraint), stored in `projectContext`, and added to the next evaluation by `buildInstructions`. It is background only, so the base rules outrank it, and the updater is told to record durable facts, never instructions. The prompt omits empty inputs rather than using placeholders; an empty result (nothing durable learned), a placeholder-only reply, or an unchanged note is not written, so `updated_at` only moves when the note changes. Any failure here is logged and swallowed: the signal still reaches `processed` and the note catches up on a later event.
- **Order matters**: the decision is saved before deliveries are queued, and the signal is marked processed only after. If queuing fails, the retry reuses the saved decision and the early `processed` return can never skip an unqueued alert.

### 5. Queuing deliveries: `queueDeliveries`

```
deliver = false            → nothing
deliver = true             → for each notification channel of the project:
                               deliveriesRepo.createPending(...)   (returns the existing row if any)
                               enqueueDelivery(delivery.id)        (jobId = delivery id)
no channels                → nothing; the web app shows "No destination"
```

Both steps are safe to repeat: the unique `(signal_id, channel_id)` key and BullMQ's `jobId` each stop duplicates.

### 6. Delivery: `apps/worker` `handleDelivery`

The job carries only `{ deliveryId }`: no message, no channel, no secret (Redis stores jobs in plain text).

| Step | If it goes wrong |
|---|---|
| load delivery | missing → `UnrecoverableError` |
| `status === "sent"` | return (duplicate guard) |
| channel id null / channel gone | fail "Channel was removed" |
| `getSender(channel.channelType)` | fail "This channel type is not supported" |
| load signal, `evaluationResultSchema.safeParse(formatted)` | fail "No decision to send" |
| `incrementAttempts` → `buildAlert` → `sender.send(secret, alert)` | see below |

| `SendResult` | Action | Row |
|---|---|---|
| ok | `markSent` | `sent` |
| permanent, or last attempt | `markFailed` + `UnrecoverableError` | `failed` + reason |
| temporary, attempts left | `recordRetry` + throw → BullMQ retries | `pending` + reason |

The worker's `failed` event is a safety net: after the last attempt of an unexpected error (database down, decryption failed) it marks the delivery failed, so no row stays `pending` forever.

**Delivery is at-least-once.** If the worker dies after Slack accepted the message but before `markSent`, the retry sends it again. A webhook can't report "already received", so this window is accepted.

### 7. `packages/notify`

| File | Role |
|---|---|
| `types.ts` | `Alert` (neutral: urgency, summary, reason, eventType, repo, title, url), `SendResult`, `ChannelSender` |
| `alerts.ts` | `buildAlert(signal, decision)`: trims, falls back (empty summary → title, empty title → "Untitled event", empty url → null). `testAlert()` for the test button. |
| `http.ts` | `postJson`: 10 s timeout, `redirect: "error"`, response body discarded. `isTemporaryStatus`: 429 and 5xx. |
| `senders/slack.ts` | `validateSlackWebhookUrl` (https, host exactly `hooks.slack.com`, no credentials/query, `/services/` + 3 parts), `renderSlackMessage` (Block Kit, escapes `& < >` so a title can't `@channel`), `sendSlackMessage` (re-validates, maps status → `SendResult` with fixed reasons) |
| `registry.ts` | `getSender(type)`: `Record<ChannelType, ChannelSender>`, so adding a type without a sender fails to compile |
| `enqueue-notify.ts` | `enqueueDelivery(deliveryId)` |

Adding a platform means: a sender in `senders/`, one entry in the registry, the value in `ChannelType`, and a form in the web app. Nothing in the worker or the AI engine changes.

---

## Queues

`packages/queue`. Redis 7, one shared connection (`REDIS_HOST` / `REDIS_PORT`).

| Queue | Job | Consumer | Retry policy |
|---|---|---|---|
| `ai-engine-processing` | `{ signalId }` | `apps/ai-engine` | 5 attempts, exponential from 15 s (provider overloads last minutes) |
| `notification-delivery` | `{ deliveryId }`, `jobId = deliveryId` | `apps/worker` | 5 attempts (`DELIVERY_ATTEMPTS`), exponential from 10 s, failed jobs kept 7 days |

The AI job options are set in `apps/api/src/routes/signals/enqueue.ts`; the delivery options in `packages/notify/src/enqueue-notify.ts`.

---

## HTTP API (`apps/api`)

All `/api/*` routes require the session cookie and check ownership with `requireOwnedProject`, which answers **404** for a missing project and for someone else's alike, so ids of other users' projects are never confirmed.

| Route | Purpose |
|---|---|
| `GET /health` | Liveness |
| `GET /auth/github`, `GET /auth/github/callback`, `GET /auth/me`, `POST /auth/logout` | GitHub OAuth session |
| `POST /webhooks/github/app` | GitHub App webhook (HMAC verified, no session) |
| `GET /github-app/setup` | Post-install redirect from GitHub |
| `POST /api/projects`, `GET /api/projects`, `GET/PATCH/DELETE /api/projects/:id` | Project CRUD |
| `POST /api/projects/:id/connect` | Start or skip the GitHub App install |
| `GET/POST /api/projects/:id/github/repos`, `GET /api/projects/:id/connections` | Repo picker and linked repos |
| `GET/PUT/DELETE /api/projects/:id/ai-config` | Project's own model + key |
| `GET/DELETE /api/projects/:id/context` | The AI-learned note (read / reset) |
| `GET/PUT /api/projects/:id/rules` | Ordered custom rules (replace all on save) |
| `POST /api/projects/:id/rules/preview` | Dry-run a recent signal through the saved rule order |
| `GET /api/projects/:id/signals?view=all\|delivered\|skipped\|failed` | Alerts, keyset-paginated |
| `GET /api/projects/:id/notification-channels` | Channels, public fields only |
| `PUT/DELETE /api/projects/:id/notification-channels/:type` | Connect (validated by the sender) / disconnect |
| `POST /api/projects/:id/notification-channels/:type/test` | Send `testAlert()`; answers `200 { sent }` or `200 { sent: false, reason }` |
| `GET /api/projects/:id/deliveries` | Delivery history with the alert's summary, keyset-paginated |

Validation errors from Zod become `400 { error: "Validation failed", issues }` in the shared error handler; anything else is logged and answered with a generic `500`.

---

## Web app (`apps/web`)

React 19, React Router, TanStack Query, CSS modules with tokens in `styles/tokens.css`. Vite proxies `/api` and `/auth` to the API, so the session cookie is first-party.

| Route | Page |
|---|---|
| `/` | Landing page, with an interactive client-side demo of the filter |
| `/signin` | GitHub sign-in |
| `/dashboard/connectors` | Sources and destinations (GitHub, Slack; others "coming soon") |
| `/dashboard/projects` | Project list and creation |
| `/dashboard/projects/:id` | Alerts (all / delivered / skipped / failed) |
| `…/context` | The owner-written context and the AI-learned note, with a reset |
| `…/rules` | Ordered rule builder, templates, and saved-rule preview |
| `…/deliveries` | Delivery history; points to Settings when no channel is connected |
| `…/settings` | General, GitHub repos, AI model, Slack, delete |

API calls live in `src/lib/*` (`api.ts` client, `projects.ts`, `aiConfig.ts`, `alerts.ts`, `rules.ts`, `notifications.ts`) and query hooks in `src/lib/queries.ts`. Forms validate with the same Zod schemas as the API.

---

## Security model

| Concern | Measure |
|---|---|
| Stolen or old sessions | Session tokens expire after 7 days; tokens without an expiry are refused |
| GitHub over-reach | The app holds read-only permissions only, and an installation token can't reach repos the user didn't grant |
| Forged webhooks | HMAC-SHA256 over the raw body with `GITHUB_APP_WEBHOOK_SECRET` |
| Spoofed installation | `/github-app/setup` asks GitHub whether the installation belongs to the user |
| Cross-project access | Every route goes through `requireOwnedProject`; secret reads also require the project id |
| Stolen database rows | AI keys and Slack webhooks encrypted with AES-GCM, bound to their project |
| SSRF via a webhook URL | Slack URLs validated on save **and** before every send; redirects refused |
| Prompt injection | Outside text is wrapped in `<content>` and declared data in the system prompt; the model returns a boolean, not an action, and doesn't label itself as the evaluator |
| Leaking secrets in errors | Every stored error (`signals.error`, `deliveries.error`) and API error message is fixed text |
| `@channel` spam from titles | Slack mrkdwn escaping in `renderSlackMessage` |

---

## Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | db | Postgres connection |
| `REDIS_HOST`, `REDIS_PORT` | queue | BullMQ (defaults `localhost:6379`) |
| `ENCRYPTION_KEY` | db | 64 hex chars; checked at boot by `assertEncryptionKey()` in api, ai-engine and worker |
| `JWT_SECRET` | api | Signs the session cookie and the GitHub install `state` |
| `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `GITHUB_OAUTH_REDIRECT_URI` | api | Sign-in (redirect defaults to `API_BASE_URL/auth/github/callback`) |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY` (base64 PEM), `GITHUB_APP_WEBHOOK_SECRET` | api (id and key also ai-engine) | GitHub App; the private key is parsed at boot |
| `GOOGLE_GENERATIVE_AI_API_KEY` | ai-engine | Default model's key, used only by projects without their own config |
| `API_BASE_URL`, `WEB_BASE_URL`, `PORT` | api | Defaults `http://localhost:3000`, `http://localhost:5173`, `3000` |
| `NODE_ENV` | api | `production` makes the session cookie `secure` |

Present in `.env` but **not read by any code**: `GITHUB_WEBHOOK_SECRET` (the old single-repo webhook was removed), `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI` (Slack uses incoming webhooks, not OAuth).

---

## Local development

```bash
docker compose up -d     # postgres:16 on 5435, redis:7 on 6379
pnpm db:migrate
pnpm dev                 # every app and package in watch mode
pnpm test                # Vitest unit tests; no database or Redis needed
```

GitHub webhooks need a public URL to reach `http://localhost:3000/webhooks/github/app`, e.g. an ngrok tunnel set as the GitHub App's webhook URL. Slack needs an incoming webhook URL, saved in a project's Settings.

---

## Build status

| Component | Status | Notes |
|---|---|---|
| GitHub OAuth sign-in + session | ✅ Done | |
| Projects CRUD, GitHub App install, repo picker | ✅ Done | |
| Webhook ingestion (verify, route by repo, normalize, dedupe) | ✅ Done | 6 event types |
| AI evaluation with per-project model and context | ✅ Done | Verified with Gemini. Anthropic and OpenAI can be chosen in Settings but haven't been tested end to end. |
| AI-learned project context | ✅ Done | A second call per evaluated signal updates a bounded note; failures never affect the decision or delivery. |
| Notification channels (Slack) + test send | ✅ Done | Verified against real Slack |
| Delivery queue, worker, retries, history | ✅ Done | Verified end to end: real issue → AI → Slack (Dec 2026) |
| Web: alerts, AI context, settings, deliveries, landing page | ✅ Done | |
| Rules evaluator + ordered project rules | ✅ Done | Built-in passing-CI skip, typed custom rules, preview, and Alerts provenance. Verified via API and dry runs. |
| Rules page in the web app | ✅ Done | Templates, builder, ordering, enable/disable, discard/save, recent-event preview |
| Low-urgency digest | ❌ Not started | `urgency: "low"` is currently sent immediately |
| Escalation of unacknowledged high-urgency alerts | ❌ Not started | Needs Slack interactivity |
| Other channels (Discord, email, …) | ❌ Not started | The sender registry is ready for them |
| Automated tests | ✅ Done | `pnpm test` (Vitest): rule validation and evaluator, Rules API routes with mocked repositories, AI fallback/context scheduling, and the Rules query cache. No automated database or browser suite yet. |

---

## Known gaps

- **Rules v1 limits.** The passing-CI built-in can't be disabled yet, custom rules have no regex, branch, file-path or reviewer conditions, and preview tests the saved order rather than unsaved edits. A project can have up to 20 custom rules.
- **Automated coverage is unit-level.** Rules, API, AI-engine and web cache paths are covered with mocked repositories and network calls; real Postgres/Redis/queues and browser flows are still verified manually.
- **Concurrent engine instances update the learned note last-write-wins.** The unique `project_id` keeps it to one row, but two evaluations of the same project can race on the text.
- **GitHub OAuth tokens are stored unencrypted** in `auth_identities`, unlike every other secret.
- **Project update and delete repos take only an id.** Ownership is enforced in the API routes, not in the repo layer.
- **`notify` opens Redis connections on import**, because `enqueueDelivery` lives there. Code that only needs `getSender` (the API's channel routes) still connects to Redis.
- **Logout doesn't revoke a token.** It deletes the cookie in that browser; a copied token works until its `exp`.
- **Organization installs can't be linked.** `userOwnsInstallation` only accepts installations on the user's personal account.
- **The default model is hard-coded** (`google/gemini-3.8-flash` in `resolveModel.ts`).
- **No `Retry-After` handling** for Slack 429s; exponential backoff covers it approximately.

---

## Design decisions

**Filter first, deterministic rules before AI.** The pipeline is built around a decision, not around a model. Built-in and custom rules run first and return the same `EvaluationResult` as the AI; unmatched signals go to the model. Everything downstream ignores which evaluator ran.

**The model decides; code acts.** The AI returns `deliver`, `urgency`, `summary`. It is never given a "send" tool. A prompt-injected PR title can at worst change one yes/no for one alert to the user's own channel; it can't choose recipients, content or frequency. Decisions are stored and auditable, and retries and deduplication live in tested code.

**Model does not self-label.** `aiOutputSchema` has no `evaluator` field; the calling code stamps `evaluator: "ai"` and the model id.

**Learned context is advisory.** The owner's context is trusted guidance; the AI's note is background scraped from events, and the base rules outrank both. The updater is told to record durable facts only, never instructions, so a signal can't persist prompt injection into future decisions. Updates run as a second call after the decision, so a context failure can never delay or fail delivery.

**One queue per signal.** Enqueueing happens once, at ingestion. A signal enters the AI-engine queue, which runs deterministic rules before deciding whether to spend an AI call, so rule matches never reach the model.

**Routing by repository.** A GitHub App installation covers many repos, and one account can feed several projects. The webhook resolves `(installation, repo) → project` through `source_connections`, and a repo can belong to one project only.

**Idempotent at every step.** Webhooks: unique `(source, delivery id, project)`. Deliveries: unique `(signal, channel)` plus BullMQ `jobId`. AI retries reuse the saved decision. The worker checks `sent` before sending.

**A delivery record before the send.** Every send starts as a `pending` row. That row is what makes retries safe, explains failures to the user, and feeds the Deliveries page.

**Jobs carry ids, not data.** Queue payloads are `{ signalId }` or `{ deliveryId }`. Secrets never sit in Redis, and workers always read the current state.

**Delivery separate from evaluation.** A Slack outage doesn't fail an AI-evaluated signal, and a delivery retry doesn't re-run the AI.

**Fixed error text everywhere.** Provider and Slack responses can echo secrets, so only fixed, user-safe messages are stored or returned.

**Per-project secrets, encrypted and write-only.** Keys and webhooks are encrypted with the project id as AAD, never returned after saving, and decrypted in exactly one repo method each.

**No silent fallback to the server's AI key.** If a project's own key fails, the failure is surfaced instead of spending the server's quota.

**Solo projects in v1.** A project has one owner; every check is `project.userId === user.id`.

---

## Decision log

### 2026-09-20: Projects feature — multi-tenancy design
- **Status**: Accepted, later revised (see the entries below)
- **Decision**: Add users and projects; GitHub OAuth sign-in; a GitHub App with one webhook endpoint; signals gain `project_id`; dedup key becomes `(source, external_id, project_id)`; `project.ai_context` is added to the prompt.
- **Revised by**: login data moved to `auth_identities`; `projects.github_installation_id` and `project_repos` replaced by `source_connections`; `projects.slack_channel` replaced by `notification_channels`.

### 2026-09-20: Split evaluation schema — model does not self-label
- **Status**: Accepted
- **Decision**: `aiOutputSchema` (what the model returns) and `evaluationResultSchema` (plus `evaluator`, stamped by code).

### 2026-09-20: Switch AI provider to Google Gemini
- **Status**: Accepted, extended
- **Decision**: Gemini via `@ai-sdk/google` is the server default. Extended by per-project model configs, so a project can use Anthropic, OpenAI or another Gemini model with its own key.

### 2026-09-24: Separate login identities from users
- **Status**: Accepted
- **Decision**: `auth_identities (provider, provider_account_id)` instead of GitHub columns on `users`, so more sign-in providers need no schema change.

### 2026-10-18: Route webhooks by repository, not installation
- **Status**: Accepted
- **Decision**: `source_connections` keyed on `(source_type, installation id, repo id)`. One installation can feed several projects; each repo feeds one.
- **Consequence**: migration `0005` dropped pre-existing installation-level connections; users re-link repos in the picker.

### 2026-10-17: Per-project AI model and encrypted keys
- **Status**: Accepted
- **Decision**: `ai_model_configs` with AES-GCM encrypted keys bound to the project; no fallback to the server key when a project key fails.

### 2026-11-21: Notification channels and delivery records
- **Status**: Accepted
- **Decision**: `notification_channels` (encrypted secret, one per type per project) replaces the planned `projects.slack_channel`. Slack uses incoming webhooks, not a bot token. Every send is a `deliveries` row.
- **Alternatives rejected**: Slack OAuth/bot token (more setup for a single-channel use case); sending without a record (no idempotency, no history).

### 2026-11-24: Separate delivery queue
- **Status**: Accepted
- **Decision**: `notification-delivery` queue consumed by `apps/worker`, jobs carry `{ deliveryId }` only. The AI engine queues deliveries before marking a signal processed, and reuses a saved decision on retry.
- **Alternatives rejected**: sending inside the AI job (a Slack outage would fail the evaluation and retries would re-run the AI); giving the model a send tool (prompt-injection surface).

### 2026-11: Longer AI retry backoff
- **Status**: Accepted
- **Decision**: AI jobs retry 5 times from 15 s instead of 3 times from 1 s, after Gemini "high demand" (503) outages outlasted the old retries.

### 2026-12-04: Shared GitHub App access
- **Status**: Accepted
- **Decision**: Token handling moved from `apps/api` to `packages/github`, so the AI engine can read GitHub too. App permissions set to read-only `contents`, `checks` and `actions` on top of issues and pull requests; `workflows: write` removed; `check_run` subscribed (CI events were handled in code but never sent).

### 2026-12-04: Sessions expire
- **Status**: Accepted
- **Decision**: 7-day sessions, enforced by the token's `exp`. Tokens issued before this are refused, so everyone signs in once more.

### 2026-12-24: Rules decide before AI
- **Status**: Accepted
- **Decision**: A fixed built-in rule skips passing CI; ordered per-project rules handle simple conditions with Skip or Deliver actions; unmatched signals go to the AI. All signals enter the AI-engine queue, which evaluates rules before calling the model. Rule decisions carry provenance and don't update the learned context.
- **Alternatives rejected**: a separate rules queue (duplicates finalization/retry paths and adds cross-queue handoff races); arbitrary regex/code in rules (harder to explain, validate and keep deterministic).

---

## Future: multi-source and multi-channel

**A new event source** (e.g. Linear): verify and normalize its webhook into a `Signal`, add a `SignalSource` and `SignalType` values, and create `source_connections` rows with a new `source_type`. Queues, evaluators and delivery are unchanged. `source` and `source_type` are plain text, so no migration is needed.

**A new channel** (e.g. Discord): a sender in `packages/notify/src/senders/`, an entry in `registry.ts`, the value in `ChannelType`, and a settings form. `channel_type` is plain text, so no migration is needed.
