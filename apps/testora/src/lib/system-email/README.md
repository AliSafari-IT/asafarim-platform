# Testora's automatic e-mails

Built on `@asafarim/email-templates` (vendored, see `vendor/README.md`). Admins edit them at **`/settings/emails`**.

| Mail | Sent when | To |
|---|---|---|
| `welcome` | The first visit of an app-auth account created in the last 24 h. Once per account (`system_email_sends`). | The account's address |
| `access_request_decided` | An admin approves or declines a role request (`POST /api/access/requests/:id`). | The person who asked |
| `run_finished` | A run ends as done or error, not cancelled. Only the call whose `finish` closed the run sends it. | The person who started it |

- **Addresses:** read at send time from `app_auth_users` (enabled accounts only). Testora stores none. OIDC identities and platform mode have no address here, so they get no mail.
- **Mail server:** the one app-auth uses (`TESTORA_SMTP_*`, else `SMTP_*`), with TLS or STARTTLS and the certificate verified. Outside app-auth mode nothing is sent (`reasonCode: no_mail_server`). With `TESTORA_EMAIL_TRANSPORT=fixture`, mails are kept in memory (tests and local runs).
- **Never in the way:** every send runs in the background and never throws. Log lines carry `outcome` (`sent` / `off` / `not_sent` / `failed`) and a reason code, never an address or the words.
- **Storage:** the template tables are in the `email_templates` schema, created by `src/db/migrate.ts` after Drizzle's migrations. Drizzle's own tables don't change, apart from `system_email_sends`.
- **Who may edit:** admins and superadmins, by Testora's own grants (read fresh). The proxy keeps `/api/emails` to admins (reads included), and the route checks the viewer again.
