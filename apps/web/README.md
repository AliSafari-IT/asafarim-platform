# ASafariM Web (asafarim.com)

The professional portfolio of **Ali Safari, PhD**: profile, case studies, research, publications and CV. The software brand **ASafariM Digital**, with its full application directory and services, lives under `/studio`.

## Development

```bash
pnpm --filter @asafarim/web dev
```

Local URL: `http://localhost:3000`

The app reads shared environment variables from the repo-root `.env`/`.env.local`. See `.env.local.example` for the `NEXT_PUBLIC_*` variables used by the web app (`NEXT_PUBLIC_WEB_URL`, `NEXT_PUBLIC_HUB_URL`, etc.).

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS
- **Auth:** Auth.js v5 (shared via `@asafarim/auth` for any protected pages)
- **Content:** typed files in `apps/web/content`, locale strings in `apps/web/lib`
- **Shared packages:** `@asafarim/ui`, `@asafarim/auth`, `@asafarim/shared-i18n`, `@asafarim/theme-toggle`, `@asafarim/storage`

## Content Structure

- `content/profile.ts` — the single source for the CV: experience, education, competencies, publications, research
- `content/case-studies.ts` — the case studies on `/work` and `/work/[slug]`
- `content/shots` — real screenshots of the public project sites, 1440×900 WebP; for employer products, the public home page only
- `content/projects.ts` — the full directory on `/studio/projects`
- `content/packages.ts` — the public npm packages in that directory; add each newly published one
- `content/career.ts` — career profiles; they only select from the two files above and also drive `/cv?profile=<slug>`
- `content/site.ts` — page metadata, studio and public contact details
- `lib/portfolio-dictionaries.ts` — navigation, footer and home page copy (`en`, `nl`, `fr`, `de`; `lb` falls back to `en`). The longer pages are English only
- `lib/i18n-dictionaries.ts` — the other locale strings (studio, AI Workbench)
- `app/theme.css` — the site's palette and fonts, as overrides of the `@asafarim/ui` tokens
- `app/_portfolio` — shared parts of the portfolio pages; `app/_studio` and `app/_home` belong to `/studio`

Only publish what the CV or the product itself supports. Keep phone numbers, private addresses and vacancy-specific CVs out of this repository.

Browser tests: `pnpm --filter @asafarim/web build`, then `pnpm --filter @asafarim/web e2e`.

## Deployment

Built from `apps/web/Dockerfile` (Next.js standalone) and proxied by Caddy at `https://asafarim.com` as part of `docker-compose.prod.yml`.

## Related

- [Platform README](../../README.md)
- [Architecture docs](../../docs/architecture.md)
- [Migration plan](../../docs/migration-plan.md)
