# qa.igs-pharma.be

The QA copy of IGS-Pharma: the webshop at `https://qa.igs-pharma.be` and the back-office at
`https://platform.qa.igs-pharma.be`. It runs the same igs-pharma images as production, on its own database with
synthetic data only (the demo catalogue, test accounts, test orders). Every e-mail it sends lands in the QA mail sink
at `https://mail.qa.asafarim.site`; nothing is ever delivered.

| Piece | What |
|---|---|
| `docker-compose.yml` | Compose project `igs-qa`: `igs-qa-postgres` (+ its TLS job), `igs-qa-migrate`, `igs-qa-web`, `igs-qa-platform`, `igs-qa-worker` |
| `igs-qa.caddy.template` | Both hosts behind one password (user `igs-qa`), noindex; only the Mollie webhook is open |
| `../scripts/igs-qa-deploy.sh` | The deploy: secrets once, migrations, database logins, demo catalogue, apps, publish |
| `../scripts/igs-qa-cli.sh` | `bootstrap-owner` and `seed-catalog` on QA |
| `.env.igs-qa` | Generated on the VPS on the first deploy (mode 600, git-ignored): secrets, the QA password, optional settings |

What differs from production:

- **Mail** goes to asafarim-os's `qa-os-mailpit` (STARTTLS required, its certificate trusted explicitly).
- **The shop is open** (`SITE_GATE=off`, `LAUNCH_CHECK=report`): the password at the edge keeps it private. Set
  `SITE_GATE=coming-soon` in `.env.igs-qa` to test the gate, the guest preview and early access.
- **Payments**: off by default (`NEXT_PUBLIC_FEATURE_CART=false`). To test ordering, set
  `NEXT_PUBLIC_FEATURE_CART=true` and a Mollie **test** key (`MOLLIE_API_KEY=test_...`); the deploy refuses any other key.
- **Staff sign-in**: `better-auth` like production. QA is where `STAFF_AUTH_MODE=app-auth` is tried first.
- **Cookies**: every IGS cookie is host-only, so production and QA sessions never mix in one browser.

## Deploy (owner, on the VPS)

1. **DNS** (Hostinger, once): `A` records for `qa.igs-pharma.be` and `platform.qa.igs-pharma.be` to the VPS. The edge
   gets their Let's Encrypt certificates on the first request.
2. **Mail sink**: asafarim-os's QA stack runs (`/var/repos/asafarim-os`, `bash deploy/qa-deploy.sh`), so
   `/var/repos/asafarim-os/.qa-certs/smtp.pem` exists and names `qa-os-mailpit`.
3. **Deploy**, in `/var/repos/asafarim-com`, from a commit that has this directory:
   `infra/scripts/igs-qa-deploy.sh` (production's images) or `infra/scripts/igs-qa-deploy.sh <igs-pharma main sha>`.
4. **Password**: `grep '^IGS_QA_BASIC_AUTH_PASSWORD=' infra/igs-qa/.env.igs-qa` on the VPS (never paste it in a chat,
   commit or PR).
5. **First owner**: `infra/scripts/igs-qa-cli.sh bootstrap-owner --email <a QA address> --name <name> --base-url https://platform.qa.igs-pharma.be`,
   then open the printed link. Codes and mails for it are in Mailpit.

Change a setting: edit `infra/igs-qa/.env.igs-qa` on the VPS and run step 3 again. Reseed the demo catalogue:
`IGS_QA_SEED=1 infra/scripts/igs-qa-deploy.sh`.

**Start over** (QA's accounts, orders and catalogue; never production's):
`docker compose -p igs-qa -f infra/igs-qa/docker-compose.yml --env-file infra/igs-qa/.env.igs-qa down -v` and remove
`.env.igs-qa`. **Take it off**: also remove `sites/igs-qa.caddy` from the edge (and, before the cutover,
`infra/caddy/sites.local/igs-qa.caddy`), then reload.

## Checked locally (2026-12-09, igs-pharma 5277e4b)

First and second deploy up to the edge step (no edge on a laptop): migrations, logins, demo catalogue (38 products,
9 categories), the three apps healthy, `/api/health` 200; a customer sign-in code delivered to a Mailpit with
STARTTLS required; a `live_` Mollie key refused. The site file validates with Caddy.
