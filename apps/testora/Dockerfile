# ---------------------------------------------------------------------------
# testora — E2E test-automation app. Multi-stage:
#   builder  : installs the whole workspace and builds the standalone server.
#   migrator : reuses builder (has tsx + drizzle + source) to run drizzle
#              migrations against testora's own database before the app starts.
#   runner   : slim image that serves the app. Ships chromium so the in-app
#              TestCafe runner can drive a headless browser.
#   runner-worker : the isolated test runner (testora-runner image, #718):
#              runner bundle + TestCafe + chromium, nothing else.
# ---------------------------------------------------------------------------
FROM node:24-alpine AS builder
WORKDIR /app
ENV COREPACK_HOME=/usr/local/share/corepack
# Dependencies are installed once, at build time, with --frozen-lockfile.
# pnpm must never re-verify and reinstall them at container start: running
# as `node`, it resolves a different ($HOME-based) store than the build-time
# install and tries to wipe the root-owned node_modules, so every pnpm-run
# stage (migrators, workers) fails with ERR_PNPM_PACKAGE_MANAGER_REMOVE_MODULES_DIR.
ENV pnpm_config_verify_deps_before_run=false
RUN corepack enable
# NEXT_PUBLIC_* are inlined into client bundles at build time (e.g. the SSO
# sign-in link reads NEXT_PUBLIC_HUB_URL). Provided by compose's public-build-args.
ARG NEXT_PUBLIC_COMPANY_NAME="ASafariM Digital"
ARG NEXT_PUBLIC_PLATFORM_NAME="ASafariM Platform"
ARG NEXT_PUBLIC_HUB_NAME="ASafariM Hub"
ARG NEXT_PUBLIC_WEB_URL=https://asafarim.com
ARG NEXT_PUBLIC_HUB_URL=https://hub.asafarim.com
ARG NEXT_PUBLIC_SHOWCASE_URL=https://showcase.asafarim.com
ARG NEXT_PUBLIC_ADMIN_URL=https://admin.asafarim.com
ARG NEXT_PUBLIC_VIONTO_URL=https://vionto.asafarim.com
ARG NEXT_PUBLIC_EDUMATCH_URL=https://edumatch.asafarim.com
ARG NEXT_PUBLIC_TESTORA_URL=https://testora.cloud
ARG NEXT_PUBLIC_APPBUILDER_URL=https://appbuilder.asafarim.com
ARG NEXT_PUBLIC_TIMELINEAI_URL=https://tlai.asafarim.com
ARG NEXT_PUBLIC_DEVTOOLS_URL=https://asafarim.be
ARG NEXT_PUBLIC_LABS_URL=https://labs.asafarim.com
ARG NEXT_PUBLIC_RESUMATCH_URL=https://resumatch.asafarim.com
ARG NEXT_PUBLIC_TASKSAI_URL=https://tasks-ai.asafarim.com
ARG NEXT_PUBLIC_API_URL=https://api.asafarim.com
ENV NEXT_PUBLIC_COMPANY_NAME=$NEXT_PUBLIC_COMPANY_NAME \
    NEXT_PUBLIC_PLATFORM_NAME=$NEXT_PUBLIC_PLATFORM_NAME \
    NEXT_PUBLIC_HUB_NAME=$NEXT_PUBLIC_HUB_NAME \
    NEXT_PUBLIC_WEB_URL=$NEXT_PUBLIC_WEB_URL \
    NEXT_PUBLIC_HUB_URL=$NEXT_PUBLIC_HUB_URL \
    NEXT_PUBLIC_SHOWCASE_URL=$NEXT_PUBLIC_SHOWCASE_URL \
    NEXT_PUBLIC_ADMIN_URL=$NEXT_PUBLIC_ADMIN_URL \
    NEXT_PUBLIC_VIONTO_URL=$NEXT_PUBLIC_VIONTO_URL \
    NEXT_PUBLIC_EDUMATCH_URL=$NEXT_PUBLIC_EDUMATCH_URL \
    NEXT_PUBLIC_TESTORA_URL=$NEXT_PUBLIC_TESTORA_URL \
    NEXT_PUBLIC_APPBUILDER_URL=$NEXT_PUBLIC_APPBUILDER_URL \
    NEXT_PUBLIC_TIMELINEAI_URL=$NEXT_PUBLIC_TIMELINEAI_URL \
    NEXT_PUBLIC_DEVTOOLS_URL=$NEXT_PUBLIC_DEVTOOLS_URL \
    NEXT_PUBLIC_LABS_URL=$NEXT_PUBLIC_LABS_URL \
    NEXT_PUBLIC_RESUMATCH_URL=$NEXT_PUBLIC_RESUMATCH_URL \
    NEXT_PUBLIC_TASKSAI_URL=$NEXT_PUBLIC_TASKSAI_URL \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV BUILD_STANDALONE=true
# The full-workspace install below pulls in edumatch's puppeteer
# dependency (pnpm-workspace.yaml approves its postinstall script); this
# app has no use for it, so skip the Chrome/chrome-headless-shell download.
ENV PUPPETEER_SKIP_DOWNLOAD=true
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter testora build

# --- migration runner (one-shot; started by docker compose before the app) ---
FROM builder AS migrator
# Default command applies pending drizzle migrations. TESTORA_DATABASE_URL is
# supplied by compose (points at the in-network testora-postgres).
USER node
CMD ["pnpm", "--filter", "testora", "db:migrate"]

# The complete TestCafe tree, used by the app server (runner) and the isolated
# runner (runner-worker), whose bundle keeps TestCafe as its one external.
# Installed from its own lockfile, pinned to the version pnpm-lock.yaml resolves (runner-image.test.ts).
FROM node:24-alpine AS runner-deps
WORKDIR /deps
COPY apps/testora/runner-image/package.json apps/testora/runner-image/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# --- app server ---
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

# Chromium for the in-app TestCafe runner. testcafe launches the browser from
# the server process, so a real chromium binary must be present.
RUN apk add --no-cache \
      chromium \
      nss \
      freetype \
      harfbuzz \
      ca-certificates \
      ttf-freefont
ENV CHROME_BIN=/usr/bin/chromium-browser
# The browser alias, not `path:`: TestCafe refuses `path:` + --headless with no
# display as "needs a GUI" (E1057), as the isolated runner found (#718 smoke).
ENV E2E_BROWSER="chromium:headless --no-sandbox --disable-gpu --disable-dev-shm-usage"

COPY --from=builder --chown=node:node /app/apps/testora/.next/standalone ./
# The standalone trace keeps only what TestCafe require()s up front: it drops
# coffeescript (required at load, so every in-process run failed with "Cannot
# find module 'coffeescript'"), the reporters and compilers it loads lazily,
# and template files it reads off disk (#623). So the server gets the same
# complete, npm-installed TestCafe tree as the isolated runner image (same
# lockfile, same version), in place of the pruned pnpm copy that Next's
# external symlink points at.
COPY --from=runner-deps --chown=node:node /deps/node_modules /opt/testcafe/node_modules
COPY --chown=node:node apps/testora/runner-image/check-testcafe.cjs /opt/testcafe/check-testcafe.cjs
RUN set -eu; \
    set -- /app/node_modules/.pnpm/testcafe@*/node_modules; \
    if [ "$#" -ne 1 ] || [ ! -d "$1" ]; then echo "expected one pnpm testcafe directory, found: $*" >&2; exit 1; fi; \
    rm -rf "$1"; \
    ln -s /opt/testcafe/node_modules "$1"; \
    node /opt/testcafe/check-testcafe.cjs /app/apps/testora/.next/node_modules/testcafe-*
COPY --from=builder --chown=node:node /app/apps/testora/.next/static ./apps/testora/.next/static
# public/ holds icon.svg + apple-icon.png (linked from the root layout);
# standalone output does not include it, so without this the favicon 404s.
COPY --from=builder --chown=node:node /app/apps/testora/public ./apps/testora/public
EXPOSE 3000
USER node
CMD ["node", "apps/testora/server.js"]

# --- isolated test runner (#718, ADR 0004 §5) --------------------------------
# Node, Chromium, fonts and the runner bundle only: no Next.js build, no
# workspace node_modules, nothing from .env. Runs on testora_control +
# testora_egress (docker-compose.prod.yml), never asafarim_net.
FROM builder AS runner-bundle
RUN node apps/testora/scripts/build-runner.mjs

FROM node:24-alpine AS runner-worker
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache \
      chromium \
      nss \
      freetype \
      harfbuzz \
      ca-certificates \
      ttf-freefont
# --no-sandbox: the container drops every capability (no user namespaces for
# Chromium's own sandbox); the container and the host egress filter are the
# isolation boundary.
# TestCafe needs the browser alias (not `path:`) to accept headless mode with
# no display: `path:` + --headless is refused as "needs a GUI" (#718 smoke).
ENV E2E_BROWSER="chromium:headless --no-sandbox --disable-gpu --disable-dev-shm-usage"
COPY --from=runner-deps /deps/node_modules ./node_modules
COPY --from=runner-bundle /app/apps/testora/dist-runner/ ./
USER node
CMD ["node", "main.mjs"]
