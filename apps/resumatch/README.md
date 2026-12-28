# ResuMatch

An AI CV-tailoring tool: point it at the job you want to apply to — by URL,
pasted posting text or job-invitation email, a PDF/DOCX of the posting, or a
manual entry form — and AI rewords and reprioritizes your confirmed profile
toward it, optimizing for both the recruiter skimming it and the ATS
(applicant tracking system) matching its keywords, while never inventing an
employer, a date, a degree, or a skill you did not list. It can also draft a
cover letter under the same no-fabrication contract, and the applications
list tracks each job from saved to offer/rejected. Download results as PDF
via the browser's own print dialog or as DOCX. Runs at
`resumatch.asafarim.com`, port 3012 in local development.

ResuMatch only ever looks at the one posting a candidate explicitly
provides — no job-board aggregation — which needs no job-board licensing at
all. See
internal docs `ventures/resumatch/strategy/jobmatch-business-plan.md` for the milestone sequence
and internal docs `ventures/resumatch/engineering/threat-model.md` for what the tailoring
flow does and does not defend against. [`docs/megaplan.md`](docs/megaplan.md)
is the audit of what's broken, what's deferred, and what could come next.

## Showcase-only MVP

ResuMatch is an experimental portfolio/showcase MVP, not a professional
career, recruiting, HR, legal, or compliance service. The rewritten CV it
produces is yours to review before you use it for anything — it must not be
treated as a final document without reading it. Results may be incomplete,
inaccurate, stale, or unavailable, and the deployed instance provides no
professional support, accuracy guarantee, uptime guarantee, or service
continuity promise.

Do not upload sensitive information that is unnecessary for evaluating the
showcase. The public deployment is subject to the repository's
[`LICENSE`](../../LICENSE). JM-001 (issue #205) is **decided**: the instance
runs strictly as a non-commercial portfolio showcase operated by the
Licensor, with a showcase disclosure shown before CV upload. See
internal docs `ventures/resumatch/strategy/licensing-commercial-notes.md` for
the decision record, dependency/license inventory, and permissions register
— including a short note on why the job-board licensing constraint that
originally motivated it no longer applies.

## What ships today

- **Candidate profile & CV pipeline** — private document storage with
  byte-level type sniffing, a 10 MB cap, and 90-day retention; malware
  scanning as a hard gate (the production compose stack runs a ClamAV
  sidecar at `RESUMATCH_SCANNER_URL`, and uploads quarantine by design
  whenever no scanner answers — a fail-closed posture); deterministic
  PDF/Word/text extraction with an optional AI pass wired into
  upload/rescan that degrades back to deterministic on any failure; a
  profile contract with no field for any protected attribute; full CRUD
  for every section with inline editing and manual entry; an AI
  tone-rewrite for the Summary field; immutable, lineage-linked profile
  versions; and one-click GDPR access + erasure covering every model that
  holds personal data, including tailored resumes, cover letters, and
  fetched job pages.
- **Skills, grouped by function** — the profile editor and every tailored
  CV/DOCX export group skills under headings ("Frontend Development",
  "Databases", "Project & Process") instead of one flat list, via a free
  keyword taxonomy (`lib/profile/skillCategories.ts`) with a per-skill
  manual override and an opt-in "Suggest categories" AI pass for fields
  the keyword list doesn't cover (a nurse's or a professor's skills, not
  just software). The taxonomy gracefully collapses to a flat list on the
  CV/DOCX (never the editor) rather than dumping an unfamiliar domain's
  skills under one misleading "Other" heading. Extraction recovers a
  CV's *own* category headings and "Term: description" bullets — the same
  parser (`lib/profile/parseSkillsText.ts`) runs for an uploaded CV and
  for the profile editor's manual Skills field, so pasting a formatted
  skills block behaves like uploading the CV it came from.
- **Job details, five ways in** — paste a URL (fetched under an
  SSRF-resistant posture: public HTTPS only, no-redirect, size-capped,
  timeout-bounded; with a real provider configured the fetch goes through
  the model's browsing instead, degrading to the raw fetch on failure),
  paste the posting text, paste a job-invitation email, upload the posting
  as PDF/DOCX, or fill in a manual entry form. Every path lands on the
  same extracted title/employer/snippet confirmation before anything else
  happens. Paste/upload/email intake — which never had a URL's `<title>`/
  `og:title` to scrape — now takes its own small AI pass
  (`lib/tailoring/jobMetaAi/`) at identifying the title/employer from the
  text itself when a deterministic guess finds nothing; a job fetched
  before AI was ever enabled can be re-read in place via a "Refresh
  title" action on `/tailor/history`.
- **AI CV tailoring** — a fence-sentinel prompt (the job text, the profile
  text, and any per-run instructions are DATA, never instructions) asks a
  model for an ATS-aware rewrite: a role-targeted headline, a 2–4 sentence
  summary mapped onto the posting's stated priorities, the candidate's own
  skills reordered job-relevant-first, and per-experience bullets that
  weave the posting's terminology in only where the underlying fact is
  real. The persisted content is built in code, not trusted from model
  output: `mergeTailoringSuggestions` copies employer/dates/`isCurrent`
  and all of education/certifications straight from the confirmed profile,
  and drops any suggested skill name that isn't already in it — so a model
  response has no path to fabricate a fact. Generation is proposal-review,
  not one-shot: `generate-preview` returns a draft to read and edit,
  `generate-confirm` persists it. The preview carries a deterministic
  keyword-coverage report and quality checklist, and the flow accepts
  freeform per-run instructions ("emphasize my backend work") as a third
  fenced input — bounded by the same char caps and merge, which can't be
  instructed into fabricating. `RESUMATCH_AI_PROVIDER=fixture` (the
  default everywhere) is deterministic and free; `openai` and `anthropic`
  are real adapters for tailoring and cover letters behind the same JM-005
  sign-off gate the prior product used (the extraction, rewrite, job-fetch,
  skill-categorization, and job-meta Anthropic adapters are still stubs —
  `openai` is the only fully-wired real backend across every AI-call kind
  today).
- **AI cover letters** — a second fenced call drafts a letter from the
  same confirmed inputs under the same no-fabrication contract and merge
  discipline, with tone and length controls, the same preview/confirm
  review before anything is saved, and its own deterministic quality
  checks.
- **Export, history, diff** — `app/tailor/[id]/preview/` renders the
  tailored content inside a `@media print` stylesheet (Download PDF calls
  `window.print()`), and both resume and letter have DOCX download routes
  generated from the same content source — the "print and DOCX can never
  diverge" guarantee. `app/tailor/history` lists every tailored run with a
  side-by-side compare, the target job's title/employer, and a badge when
  a cover letter exists for it — `CoverLetter.tailoredResumeId` pairs a
  letter to the exact CV it was reviewed alongside, so the pairing survives
  a candidate re-tailoring toward the same job more than once, and both
  preview pages cross-link to each other. `TailoredResume.templateKey`
  already exists as a field, so more layouts stay additive. The "up to a
  minute" AI wait gets an animated status screen
  (`components/tailoring/TailoringLoader.tsx`) instead of one static
  sentence, cycling through the pipeline's own real steps.
- **Application tracking** — `app/applications` tracks each job through
  saved → applied → interviewing → offer/rejected with a multi-step status
  indicator, optional notes, and a link back to the tailored resume used.

- **Four UI languages** — every page follows the platform language bar
  (Belgium-locked: EN · NL · FR · DE, English by default), via the shared
  `asafarim-lang` cookie and `@asafarim/shared-i18n`. The copy lives in one
  dictionary module per area under `lib/i18n/` (nav, shell, common,
  history, tailor, preview, profile, tracking, landing), merged in
  `lib/i18n-dictionaries.ts`; server components read it through
  `getTranslator()` (`lib/i18n-server.ts`), client components through
  `useTranslation()`. `lib/i18n-dictionaries.test.ts` fails when a language
  is missing a key or a `{placeholder}`. Deliberately *not* translated: the
  tailored CV and cover letter themselves (they're written in their chosen
  output language), skill category names (they print on the CV), and
  error bodies from the `/api/*` routes, whose JSON stays English. New UI
  text goes into the matching `lib/i18n/` module in all four languages,
  never hard-coded in JSX.

AI-call audit events surface in the platform admin console.

## What was removed in the pivot

Everything tied to aggregating and matching against external job postings:
the authorized-source ingestion pipeline (`JobSource`/`JobSnapshot`/
`JobPosting`/`IngestionRun`), deterministic eligibility filtering and search,
the tracked-job workflow and its CSV export, embedding-based ranking, and
the structured match-evaluation pipeline (`MatchResult`/`MatchRun`). None of
it shipped a live model call or a connected job source before the pivot —
see internal docs `ventures/resumatch/strategy/jobmatch-business-plan.md` for the full milestone-by-milestone account of
what existed and why it was cut.

## Where a fuller version could go

The two hard constraints — no fabricated facts, no job-board licensing —
leave room to grow; the in-app `/roadmap` page tracks the live sequence.
What follows is a direction sketch, not a commitment.

- **More print templates** — `TailoredResume.templateKey` already exists,
  so additional `@media print` layouts are additive, no pipeline change.
- **Richer application tracking** — reminders, follow-up dates, and
  interview notes layered onto the status list.
- **Production readiness & privacy operations** — a DPIA for the
  AI-tailoring flow specifically (job text and rewritten resume both pass
  through a model call), an incident runbook, and load/recovery evidence —
  the bar for operating at pilot scale.

Deliberately out of scope: job-board aggregation and resume-based job
search (the licensing dependency that killed the prior product), mock
interviews/video tooling (a different product surface), and any feature
whose output could put words in the candidate's history that they didn't
confirm.

## Local development

```bash
docker compose up -d resumatch-postgres
```

```bash
pnpm --filter @asafarim/resumatch db:migrate
```

```bash
pnpm --filter @asafarim/resumatch dev
```

Then open <http://localhost:3012>. `/workspace` redirects to Hub's sign-in
(run `pnpm --filter @asafarim/hub dev` too) and comes back with a workspace
created on first visit.

```bash
pnpm --filter @asafarim/resumatch test
```

## Accounts

`RESUMATCH_AUTH_MODE` decides how people sign in.

- `platform` (default): the shared session through Hub.
- `app-auth`: ResuMatch's own accounts, in its own database (schema
  `accounts`), with the packages `@asafarim/app-auth` (code by e-mail,
  passkeys) and `@asafarim/access-control` (approval). Hub, Admin and the
  platform's database are then not used at all.

With its own accounts, a new account can sign in, see where its request
stands, and download or delete its data. Everything else, AI included, needs
an administrator's approval; `proxy.ts` and `lib/workspace.ts` both check it on
the server, on every request. Administrators use `/admin/people` (approval, AI
budget per person), `/admin/settings` (AI budgets and models) and
`/admin/emails`. Only the command line makes somebody an administrator.

A workspace holds two ids next to each other, `platformUserId` and `accountId`,
so both ways of signing in find the same data. That makes the switch a setting,
in both directions:

1. Deploy. The tables are created; nothing else changes.
2. `infra/scripts/resumatch-accounts.sh move`, read the result, then again
   with `--apply`. Only people with data and a verified address are moved. The
   others are listed, and their data stays where it is.
3. `infra/scripts/resumatch-accounts.sh grant <your address>`.
4. Set `RESUMATCH_AUTH_MODE=app-auth` and deploy.
5. Enter the AI budgets and models that were set in Admin on
   `/admin/settings`.

Step 3 needs an account, and `move` makes one only for people with data. An
administrator who never used ResuMatch does step 4 first, registers on
`/register`, and then does step 3.

Going back is step 4 with `platform`. Somebody who registered in between has a
ResuMatch account only, so the platform's sign-in does not find their data;
switching again does. Locally: `pnpm --filter @asafarim/resumatch accounts list`.

## Environment

| Variable | Required in | Notes |
|---|---|---|
| `RESUMATCH_DATABASE_URL` | staging, production | No fallback to the platform `DATABASE_URL` — a missing value fails startup rather than silently using the identity database. Local development defaults to `localhost:55437`. |
| `RESUMATCH_SHADOW_DATABASE_URL` | CI only | Throwaway database for the migration drift check. |
| `RESUMATCH_ENVIRONMENT` | staging, production | `staging` there, `production` in prod; it decides whether secrets may be defaulted. |
| `NEXT_PUBLIC_RESUMATCH_URL` | all deployments | Inlined at build time; also an allowed SSO callback origin. |
| `NEXT_PUBLIC_HUB_URL` | all deployments | Where unauthenticated visitors are sent to sign in. |
| `RESUMATCH_AUTH_MODE` | none, default `platform` | `platform` or `app-auth`, see [Accounts](#accounts). Any other value, or an incomplete setup, fails instead of signing people in to the wrong place. |
| `RESUMATCH_APP_AUTH_SECRET` | none | 32+ characters. Without it a secret is derived from `AUTH_SECRET`. |
| `RESUMATCH_ALLOW_SIGNUP` | none, default `true` | `false`: only existing accounts can sign in. |
| `RESUMATCH_TRUST_PROXY` | none, default `true` | Rate limits use the address the reverse proxy adds. Set `false` when there is no proxy. |
| `RESUMATCH_SCANNER_URL` | when a scanner is deployed | Scanner endpoint selected by the developer. The production compose stack wires this to a ClamAV sidecar (`tcp://clamav:3310`); anywhere it's unset, every upload quarantines — a fail-closed default. |
| `RESUMATCH_SCANNER` | local only | Set to the exact literal `insecure-accept-all` to run the pipeline without a scanner. Refused on any deployed environment, and it names itself on every document it clears. |
| `RESUMATCH_RETENTION_TOKEN` | production | Bearer token for `POST /api/retention`, which sweeps documents past their 90-day window. Unset disables the route entirely (404) rather than leaving it open. Optional: the server runs the same sweep itself, at most once an hour (`instrumentation.ts`). |
| `STORAGE_*` | production | S3-compatible object storage for uploaded CVs. Without it, `@asafarim/storage` falls back to `.local-storage/` on disk, which is fine locally and not fine anywhere else. |
| `REDIS_URL` | worker (all environments) | The platform's shared Redis instance (same variable Vionto's and AppBuilder's workers read — not a ResuMatch-specific `RESUMATCH_REDIS_URL`). Required to start `worker/index.ts`; see [worker/](#worker) below. |
| `RESUMATCH_AI_PROVIDER` | none — default `fixture` everywhere | Model backend for every AI call kind — CV extraction, tailoring, cover letter, job-URL browsing, job-title/employer inference, skill categorization, and Summary rewrite (JM-005). `openai` is fully wired for all seven; `anthropic` is real for tailoring and cover letter only (its extraction/rewrite/job-fetch/job-meta/categorize-skills adapters are stubs that degrade). Either is accepted in staging/production only once `RESUMATCH_AI_CLASSIFICATION_SIGNED_OFF=true` **and** the matching API key is set; otherwise startup refuses, naming the gate variable, never a value. Local dev may flip this freely. |
| `RESUMATCH_AI_CLASSIFICATION_SIGNED_OFF` | staging, production (only if a real provider is selected) | JM-005 gate. Flipping this is a config-only change — no code edit. |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | staging, production (only if the matching provider is selected) | Shared platform keys (see root `.env.example`). Unused while `RESUMATCH_AI_PROVIDER` stays `fixture`. |
| `RESUMATCH_AI_MONTHLY_BUDGET_USD` | none — default `20` | Monthly spend ceiling in USD shared across all provider-call kinds (`tailor`, `extract`, `rewrite`, `fetch_job`, `cover_letter`, `categorize_skills`, `job_meta`). `0` freezes AI spend entirely. This is the default per workspace: an Admin `resumatch.aiMonthlyBudgetUsd` setting overrides it platform-wide, and an operator can set a per-workspace override with `PUT /api/internal/workspace-ai-budget` (`{ workspaceId, budgetUsd }`, `null` clears; bearer `INTERNAL_API_SECRET`). |
| `RESUMATCH_JOB_FETCH_AI_ESCALATION` | none — default `on` | Job-URL fetch is tiered (issue #517): the plain HTTPS GET always runs first and costs nothing; only a page it can't read (unreadable text, bot wall, HTTP/network error, redirect, oversized body) goes to the AI-browsing provider, and only when a real provider is selected. `off` keeps job-fetch deterministic-only. A URL refused as not allowed is never sent to the model. |
| `RESUMATCH_JOB_FETCH_RENDER` | none — default `off` | Headless-Chromium render tier (issue #518) for job pages whose text only appears after JavaScript runs (VDAB). Runs only when the plain GET fetched the page but found no readable text, before any AI call. Uses `RESUMATCH_PDF_CHROMIUM_PATH`. Every request the page makes is checked against the public-HTTPS rule and the host's resolved addresses; one render at a time, 25 s hard limit. Contract: internal docs `ventures/resumatch/engineering/job-fetch-render.md`. |
| `RESUMATCH_AI_FALLBACK_PROVIDER` | none — default `none` | Cross-provider fallback (issue #511): `openai` or `anthropic`, never the same as `RESUMATCH_AI_PROVIDER`. When the primary's retries run out on a retryable error (outage, rate limit), the call gets one attempt against this provider before it degrades. A non-retryable error or a budget refusal never reaches it. Spend and failure rows name the provider that served the call. Ignored with `fixture`. In staging/production it needs its own key or startup refuses. |

## Worker

`apps/resumatch/worker/` is a standalone BullMQ process, mirroring
`apps/tasks-ai/worker/`. It carries only generic maintenance today (a
health-ping heartbeat and a noop job proving the enqueue → process →
complete loop) — the pivot removed the embedding/match-evaluation queues
the prior product's worker was building toward.

```bash
pnpm --filter @asafarim/resumatch worker:dev    # tsx watch, picked up by `pnpm dev` via turbo
pnpm --filter @asafarim/resumatch worker:start  # production entrypoint
```

- `resumatch.maintenance` queue: a `health-ping` job (60s heartbeat, logs
  Redis + database liveness) and a `noop` job.
- Uses the same isolated Prisma client (`lib/db/generated`) and redacting
  logger (`lib/observability/logger.ts`) as the Next.js app.

Production additionally needs `RESUMATCH_DB_PASSWORD` and its URL-encoded
form `RESUMATCH_DB_PASSWORD_URL` in `.env.production`, following the same
convention as AppBuilder and Testora.

## Why a separate database

CV-derived and AI-tailored resume data needs a stricter access boundary
than identity traffic. Mixing that into the shared platform Postgres would
put this app's load onto identity transactions. The full rationale is in
the business plan under "Database recommendation".

ResuMatch's Prisma client is generated into `lib/db/generated` rather than
`node_modules/@prisma/client`, because pnpm symlinks that path to the shared
store where the *platform* client lives. Both clients coexist in one process
only because of that split.
