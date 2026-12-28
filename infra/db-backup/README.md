# Platform database backups

`vps-deploy.sh` copies the platform database (`postgres`, shared by Web, Hub, Admin, Showcase, Vionto, EduMatch,
TimelineAI and AppBuilder's sign-in) right before it runs the migrations (`infra/scripts/lib/db-backup.sh`, #494).

- **Where:** `/var/repos/asafarim-com/.deploy/db-backups/platform-<UTC time>.dump.age`, readable only by the deploy user.
- **Encrypted** to `.age/key.pub`. Reading one needs `.age/key.txt`.
- **Checked:** each copy is decrypted and read in full. If that fails, the deploy stops before the migrations and the
  running release keeps serving.
- **Kept:** the newest 5, plus the newest of each of the last 7 days that had a deploy.

**What this does not cover.** The copies are on the same disk as the database, so they help against a bad migration or a
mistake, not against losing the server. They are made only when something is deployed. The separate databases of
Testora, AppBuilder, ResuMatch and TasksAI are not included.

## Restore

Restoring loses everything written after the copy was made. Load the copy next to the live database first, so nothing is
replaced until you have looked at it. Run on the VPS, in `/var/repos/asafarim-com`.

```bash
dc() { docker compose -p asafarim-com -f docker-compose.prod.yml --env-file .env.production "$@"; }
ls -1 .deploy/db-backups
```

1. Load the copy into a new, empty database:

   ```bash
   dc exec -T postgres createdb -U asafarim asafarim_restored
   age -d -i .age/key.txt .deploy/db-backups/<file> | dc exec -T postgres pg_restore -U asafarim -d asafarim_restored --exit-on-error
   ```

2. Check it, for example the number of accounts:

   ```bash
   dc exec -T postgres psql -U asafarim -d asafarim_restored -c 'SELECT count(*) FROM "User"'
   ```

3. Stop what uses the database, and swap the two. The old one is kept as `asafarim_before_restore`:

   ```bash
   dc stop web hub admin showcase vionto vionto-worker edumatch timelineai appbuilder
   dc exec -T postgres psql -U asafarim -d postgres -v ON_ERROR_STOP=1 \
     -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('asafarim', 'asafarim_restored')" \
     -c 'ALTER DATABASE asafarim RENAME TO asafarim_before_restore' \
     -c 'ALTER DATABASE asafarim_restored RENAME TO asafarim'
   dc start web hub admin showcase vionto vionto-worker edumatch timelineai appbuilder
   ```

4. If a migration caused the problem, revert it before the next deploy, or that deploy applies it again.

Drop `asafarim_before_restore` only when you are sure nothing in it is needed.
