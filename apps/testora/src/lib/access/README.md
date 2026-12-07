# Testora access: grants and legacy links (P3b)

Design: asafarim-docs `ventures/asafarim-os/specs/reusable-auth-p3b-testora-linking-grants.md` (PR #420).
Tracker: asafarim-os#339. Applies in `oidc` mode only; `platform` mode (local development) keeps the Hub session roles.

## What it does

| Piece | Where |
|---|---|
| Grant store keyed by `(iss, sub)`: `tester` / `admin` / `superadmin` | `store.ts`, migration `0027_access_grants.sql` |
| Roles for a session = its active grants, re-read every ≤ 60 s; the `roles` claim is ignored | `../auth/central.ts` (`testoraAuthorization`) |
| Owner-run first-admin bootstrap, break-glass revoke, grant list | `src/access/cli.ts` |
| Invites (admin → tester; superadmin → any), revocation, last-superadmin guard | `store.ts`, `/api/access/*` |
| Tester-role requests: a member asks with a label, an admin approves (grant `via = 'request'`) or declines (24 h cooldown); one open per person, 200 open max | `store.ts`, `/api/access/requests`, migration `0028_access_requests.sql` |
| Authenticated one-time legacy link (Testora side of the Hub exchange) | `links.ts`, `hub-link.ts`, `/settings/account/link/callback` |
| Read-time owner resolution `{sub} ∪ {linked legacy id}`; no row rewritten | `links.ts`, `owner.ts` |
| Append-only audit, log lines with event + reason code only | `audit.ts` |
| Counts-only review of ownership ids | `src/access/classify-owners.ts` |

Every grant-mutating path is one transaction holding `pg_advisory_xact_lock(ACCESS_LOCK_KEY)` that re-reads the
actor's active grants under the lock. The session's cached roles are never the authority for a write.

## Owner steps (production, after the deploy that ships this)

Nobody has a Testora role until the owner bootstraps.

```bash
# On the VPS, in the deploy directory. Same image tag and env file as infra/scripts/vps-deploy.sh, and --no-deps:
# without --env-file the database password interpolates empty, and `run` would then RECREATE testora-postgres
# (its config hash differs from the deployed one) before failing (#1001).
cd /var/repos/asafarim-com
export IMAGE_TAG="$(git rev-parse HEAD)"
T="docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps testora-migrate"

$T pnpm --filter testora access:bootstrap
# Sign in at https://testora.cloud as yourself, open /settings/access/bootstrap, paste the code (15 min, single use).
# Then invite people from /settings/access.

# Break-glass (lost access, compromised admin):
$T pnpm --filter testora access:list
$T pnpm --filter testora access:revoke <grant-id>

# Counts-only review of ownership columns (read-only transaction):
$T pnpm --filter testora access:classify-owners
```

Legacy linking stays off until Hub's side (PR B) is deployed. Then set, with one shared secret in both environments:

- Testora: `TESTORA_LEGACY_LINK_ENABLED=true`, `TESTORA_LINK_HUB_ORIGIN=https://hub.asafarim.com`,
  `TESTORA_LINK_CLIENT_SECRET=<≥ 32 chars>`
- Hub: `HUB_LINK_CLIENTS=testora` plus the same secret (PR B defines the variable name).

## Contract with Hub (PR B implements the other side)

- Browser: `GET {hub}/link/authorize?client_id=testora&state=…&code_challenge=…&code_challenge_method=S256`.
  Hub accepts no `redirect_uri`; it returns to the registered `https://testora.cloud/settings/account/link/callback`
  with `code` and `state` (or `error` and `state`). Consent requires fresh credential proof (≤ 5 min) and a CSRF token.
- Server: `POST {hub}/api/link/token`, `Authorization: Basic base64(testora:secret)`, form `code`, `code_verifier`.
  `200 {"platform_user_id": "…"}` exactly once; anything else is a refusal (no reason in the body). Hub authenticates
  the client first, then under a row lock checks unused, unexpired, client match and `S256(verifier) = challenge`
  before a conditional consume; a failed check never burns the code.
- No endpoint takes or returns an e-mail address.

Binding: a challenge is bound to the hash of THIS Testora runtime session id (narrower than the identity `sid`, which
is shared by every app in one SSO session). PKCE S256 is computed with `node:crypto` (RFC 7636 § 4.2), the same
computation `openid-client` performs; Testora does not depend on `openid-client` directly.

## Rollback

A revert is a push to `main`, so it deploys. The new tables stay (forward-only migrations) and are ignored by the
previous version; grants, invites and links remain and take effect again on any roll-forward, so revoke them with the
CLI first if that is not wanted. No existing row was rewritten. Turning the link flag off stops new links only.
