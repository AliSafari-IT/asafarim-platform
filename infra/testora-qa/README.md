# qa.testora.cloud

The QA copy of Testora, signing in with `@asafarim/app-auth` (`TESTORA_AUTH_MODE=app-auth`): the acceptance target
for Testora's own sign-in before production switches (design: asafarim-docs
`ventures/asafarim-os/specs/reusable-auth-same-origin-correction-design.md`, § 8 to § 10). Production keeps OIDC.

| Piece | What |
|---|---|
| `docker-compose.yml` | Compose project `testora-qa`: `testora-qa-postgres`, `testora-qa-migrate`, `testora-qa-seed`, `testora-qa` (only it joins `edge_net`) |
| `testora-qa.caddy` | The private QA listener (noindex) on port 8118 and the direct public origin rejection |
| `../scripts/testora-qa-deploy.sh` | The deploy (secrets once, migrations, seed, app, publish) |
| `.env.testora-qa` | Generated on the VPS on the first deploy (mode 600, git-ignored, synthetic data only) |

Sign-in codes go to asafarim-os's QA mail sink (`qa-os-mailpit` on `edge_net`, STARTTLS, its certificate trusted
explicitly); read them at `https://mail.qa.asafarim.site`.

## Deploy (owner, on the VPS)

1. **Cloudflare**: `qa.testora.cloud` uses a proxied Tunnel route with **Protect with Access** and its own application audience. The connector forwards to port 8118 on the active Caddy over `edge_net`. Keep that port unpublished. Update the Tunnel service address when moving to the shared edge Caddy.
2. **Mail sink certificate**: in `/var/repos/asafarim-os`, from a commit with asafarim-os #480, run
   `bash deploy/qa-deploy.sh` once. It renews the mail sink's certificate so it also names `qa-os-mailpit`.
3. **Deploy**: in `/var/repos/asafarim-com`, from a commit that has this directory:
   `infra/scripts/testora-qa-deploy.sh` (production's images) or `infra/scripts/testora-qa-deploy.sh <main commit>`.
4. **Check**: Open `https://qa.testora.cloud/api/status` in a browser signed in to Cloudflare Access, then register at `https://qa.testora.cloud/register`.
5. **First admin** (QA only): after registering,
   `docker compose -p testora-qa -f infra/testora-qa/docker-compose.yml --env-file infra/testora-qa/.env.testora-qa run --rm --no-deps testora-qa-migrate pnpm --filter testora access:bootstrap`,
   then enter the code at `https://qa.testora.cloud/settings/access/bootstrap`.

**Start over** (QA's accounts, grants and runs; never production's): `docker compose -p testora-qa -f
infra/testora-qa/docker-compose.yml --env-file infra/testora-qa/.env.testora-qa down -v` and remove
`.env.testora-qa`. **Take it off**: also remove `sites/testora-qa.caddy` from the edge and
`infra/caddy/sites.local/testora-qa.caddy`, then reload.

## Known limits

- No isolated runner in this stack: runs execute inside the `testora-qa` container itself (TESTORA_RUNNER_MODE unset,
  so in-process), with its headless Chromium. Production (read-only) targets skip data-changing fixtures, as on
  testora.cloud.
- The public pages' build-time platform links (app switcher, Hub) still point at production hosts; links into Testora
  itself stay on qa.testora.cloud in this mode.
