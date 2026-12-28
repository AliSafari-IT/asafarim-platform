# Which production variables each isolated app receives

ResuMatch, TasksAI and Testora have their own databases, so their containers must not hold the platform database password
or another app's secrets. Labs is a public, static app and gets no secrets at all. `vps-deploy.sh` writes one file per `*.allow` list here, `.env.production.<app>`, containing only
the listed variables of `.env.production`. `docker-compose.prod.yml` gives each app its own file.

- One name per line. `PREFIX_*` matches every name that starts with `PREFIX_`. `#` starts a comment.
- **A new variable reaches an app only when it is listed.** `infra/scripts/app-env.test.mjs` fails when an app's code reads a
  name that is neither allowed nor recorded there as deliberately withheld.
- The deploy log lists the names (never the values) that each app does not receive.
- Values that Compose writes under `environment:`, such as `RESUMATCH_DATABASE_URL`, do not come from these files.
