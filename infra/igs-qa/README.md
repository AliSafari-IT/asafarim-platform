# qa.igs-pharma.be

The QA copy of IGS-Pharma: the webshop at `https://qa.igs-pharma.be` and the back-office at
`https://qa-platform.igs-pharma.be`. It runs the same igs-pharma images as production, on its own database with
synthetic data only (the demo catalogue, test accounts, test orders). Every e-mail it sends lands in the QA mail sink
at `https://mail.qa.asafarim.site`; nothing is ever delivered.

| Piece | What |
|---|---|
| `docker-compose.yml` | Compose project `igs-qa`: `igs-qa-postgres` (+ its TLS job), `igs-qa-migrate`, `igs-qa-web`, `igs-qa-platform`, `igs-qa-worker` |
| `igs-qa.caddy` | Public origin 403; the private listener on port 8119 that the Cloudflare Tunnel forwards to, noindex |
| `../scripts/igs-qa-deploy.sh` | The deploy: secrets once, migrations, database logins, demo catalogue, apps, publish |
| `../scripts/igs-qa-cli.sh` | `bootstrap-owner` and `seed-catalog` on QA |
| `.env.igs-qa` | Generated on the VPS on the first deploy (mode 600, git-ignored): secrets and optional settings |

What differs from production:

- **Mail** goes to asafarim-os's `qa-os-mailpit` (STARTTLS required, its certificate trusted explicitly).
- **The shop is open** (`SITE_GATE=off`, `LAUNCH_CHECK=report`): Cloudflare Access keeps it private. Set
  `SITE_GATE=coming-soon` in `.env.igs-qa` to test the gate, the guest preview and early access.
- **Payments**: off by default (`NEXT_PUBLIC_FEATURE_CART=false`). To test ordering, set
  `NEXT_PUBLIC_FEATURE_CART=true` and a Mollie **test** key (`MOLLIE_API_KEY=test_...`); the deploy refuses any other key.
- **Staff sign-in**: `better-auth` like production. QA is where `STAFF_AUTH_MODE=app-auth` is tried first.
- **Cookies**: every IGS cookie is host-only, so production and QA sessions never mix in one browser.

## Cloudflare (once, done 2026-12-09)

igs-pharma.be's DNS is on Cloudflare (all production and mail records DNS only). QA, like `qa.testora.cloud`:

- **Tunnel** `asafarim-knowledge-qa`: routes `qa.igs-pharma.be` and `qa-platform.igs-pharma.be` to
  `http://asafarim-com-caddy-1:8119` (update to the edge Caddy at the cutover), HTTP Host header set to the route's own
  name, **Protect with Access** on. Adding the routes creates the proxied DNS records.
- **Access**: one self-hosted application for both hosts (the same allow policy as `qa.testora.cloud`), plus a
  **Bypass** application for `qa.igs-pharma.be/api/webhooks/mollie` so Mollie test payments can report back.
- Both names are one level below igs-pharma.be: Cloudflare's free certificate covers them (`platform.qa` would not).

## Deploy (owner, on the VPS)

1. **Mail sink**: asafarim-os's QA stack runs (`/var/repos/asafarim-os`, `bash deploy/qa-deploy.sh`), so
   `/var/repos/asafarim-os/.qa-certs/smtp.pem` exists and names `qa-os-mailpit`.
2. **Deploy**, in `/var/repos/asafarim-com`, from a commit that has this directory:
   `infra/scripts/igs-qa-deploy.sh` (production's images) or `infra/scripts/igs-qa-deploy.sh <igs-pharma main sha>`.
3. **Check**: open `https://qa.igs-pharma.be` in a browser; sign in to Cloudflare Access.
4. **First owner**: `infra/scripts/igs-qa-cli.sh bootstrap-owner --email <a QA address> --name <name> --base-url https://qa-platform.igs-pharma.be`,
   then open the printed link. Codes and mails for it are in Mailpit.

**Automatic from then on.** Once `.env.igs-qa` exists (the first deploy above made it), every staging deploy through
the deploy key (`igs-deploy`: the automatic one after igs-pharma main CI, and a manual Run workflow) runs
`igs-qa-deploy.sh <same sha>` right after `igs-deploy.sh` succeeds (`infra/igs/deploy-key-wrapper.sh`), so QA always
runs what production runs. A failed staging deploy never reaches QA. A failed QA deploy leaves staging live and QA on
its previous release, and shows as a "QA deploy failed" warning on the `igs-deploy` run; fix it and run step 2 with
that SHA. A rollback through `igs-deploy` rolls QA back too. To stop it, move `.env.igs-qa` aside (its secrets are
needed again to deploy QA). The wrapper runs from the VPS checkout: it takes effect once `/var/repos/asafarim-com` is
on a commit that has it.

Change a setting: edit `infra/igs-qa/.env.igs-qa` on the VPS and run step 3 again. Reseed the demo catalogue:
`IGS_QA_SEED=1 infra/scripts/igs-qa-deploy.sh`.

**Start over** (wipes QA's accounts, orders and catalogue; never production's), in `/var/repos/asafarim-com`. The
compose file needs `IGS_QA_IMAGE_TAG` and `OS_REPO_DIR` even to stop it; any tag will do for `down`:

```bash
IGS_QA_IMAGE_TAG=down OS_REPO_DIR=/var/repos/asafarim-os docker compose -p igs-qa \
  -f infra/igs-qa/docker-compose.yml --env-file infra/igs-qa/.env.igs-qa down -v
IGS_QA_SEED=1 infra/scripts/igs-qa-deploy.sh
```

This keeps `.env.igs-qa` (its secrets are reused); remove it before the deploy for new ones. Then create the owner
again with `bootstrap-owner` (step 4). **Take it off**: also remove `sites/igs-qa.caddy` from the edge (and, before the cutover,
`infra/caddy/sites.local/igs-qa.caddy`), reload, and delete the two Tunnel routes and the Access applications.

## Checked locally (2026-12-09, igs-pharma 5277e4b)

First and second deploy up to the edge step (no edge on a laptop): migrations, logins, demo catalogue (38 products,
9 categories), the three apps healthy, `/api/health` 200; a customer sign-in code delivered to a Mailpit with
STARTTLS required; a `live_` Mollie key refused. The site file validates with Caddy.
(Before the Cloudflare switch the hosts sat behind a Caddy password; Access replaced it.)
