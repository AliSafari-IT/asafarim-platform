// Isolated apps receive only their own production variables (infra/app-env/README.md).
//
// Runs the real lib/app-env.sh, and compares each allow-list with the names that the app's code reads.
//
//   node --test infra/scripts/app-env.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");

/** Each allow-list: the app's code, and the Compose services that get its file. */
const APPS = {
  // `code`: Labs only imports the app list from @asafarim/auth, not its sign-in code.
  labs: { dir: "apps/labs", services: ["labs"], code: ["apps/labs", "packages/ui", "packages/theme-toggle"] },
  resumatch: { dir: "apps/resumatch", services: ["resumatch"] },
  tasksai: { dir: "apps/tasks-ai", services: ["tasksai", "tasksai-worker"] },
  testora: { dir: "apps/testora", services: ["testora", "testora-migrate", "testora-seed"] },
};

/** Read by code these apps contain but do not use, or that must never reach them. */
const WITHHELD = {
  DATABASE_URL: "the platform database",
  PLATFORM_TEST_DATABASE_URL: "tests",
  PLATFORM_DB_INTEGRATION_REQUIRED: "tests",
  SETTINGS_ENCRYPTION_KEY: "decrypts platform settings, which need the platform database",
  SEED_ADMIN_EMAIL: "platform seeding, which these apps never run",
  SUPERADMIN_EMAILS: "used when signing in, which happens in Hub",
  AUTH_GOOGLE_ID: "Google sign-in happens in Hub",
  AUTH_GOOGLE_SECRET: "Google sign-in happens in Hub",
  EMAIL_CODE_MAX_ATTEMPTS: "platform e-mail codes are Hub's",
  EMAIL_CODE_MAX_REQUESTS: "platform e-mail codes are Hub's",
  EMAIL_CODE_REQUEST_WINDOW_MINUTES: "platform e-mail codes are Hub's",
  EMAIL_LOGIN_CODE_TTL_MINUTES: "platform e-mail codes are Hub's",
};
/** Admin's seed tooling, installed with @asafarim/db but never run by these apps. */
const NOT_RUN = new Set(["packages/seed-manager"]);
/** Platform mail code inside @asafarim/auth; TasksAI sends no mail itself. */
const WITHHELD_FROM = { tasksai: /^SMTP_/ };
/** Set by the shell, Node, Next.js, CI or a developer, or an example in Testora's screens and generated tests. */
const NOT_CONFIGURATION =
  /^(CI|PORT|PATH|HOME|DEBUG|NO_COLOR|NAME|ADMIN_PASSWORD|CF_ACCESS_CLIENT_SECRET|NEXT_PHASE|NEXT_RUNTIME|BUILD_STANDALONE|AI_FIXTURE_DEBUG|AI_EVAL_PROVIDER|(PLAYWRIGHT|PW|E2E)_.*)$/;

const allowList = (app) =>
  read(`infra/app-env/${app}.allow`)
    .split("\n")
    .map((line) => line.replace(/#.*/, "").trim())
    .filter(Boolean);
const isAllowed = (list, name) => list.some((p) => (p.endsWith("*") ? name.startsWith(p.slice(0, -1)) : p === name));

function* sources(dir) {
  for (const entry of readdirSync(dir)) {
    if (/^(node_modules|dist|generated|e2e|tests?|__tests__|evals?|scripts)$|^\./.test(entry)) continue;
    const file = path.join(dir, entry);
    if (statSync(file).isDirectory()) yield* sources(file);
    else if (/\.(ts|tsx|mts|mjs|js)$/.test(entry) && !/\.(test|spec|config)\./.test(entry)) yield file;
  }
}

const DOCUMENTED = new Set([...read(".env.production.example").matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]));

/** `env.NAME`, a key of a Zod env schema, or a documented or credential-like name in quotes, as in `env[KEYS.openai]`. */
function namesIn(source) {
  const names = (pattern) => [...source.matchAll(pattern)].map((m) => m[1]);
  return [
    ...names(/\benv\??\.([A-Z][A-Z0-9_]+)/g),
    ...names(/^\s+([A-Z][A-Z0-9]*_[A-Z0-9_]+):\s*z\b/gm),
    ...names(/["'`]([A-Z][A-Z0-9_]+)["'`]/g).filter((name) => DOCUMENTED.has(name) || /_(EMAIL|PASSWORD|SECRET|API_KEY)$/.test(name)),
  ];
}

/** The app plus the workspace packages it depends on, directly or not. */
function codeOf(dir) {
  const packages = new Map(
    readdirSync(path.join(root, "packages"))
      .filter((name) => existsSync(path.join(root, "packages", name, "package.json")))
      .map((name) => [JSON.parse(read(`packages/${name}/package.json`)).name, `packages/${name}`]),
  );
  const dirs = new Set([dir]);
  for (const current of dirs) {
    for (const dep of Object.keys(JSON.parse(read(`${current}/package.json`)).dependencies ?? {})) {
      if (packages.has(dep) && !NOT_RUN.has(packages.get(dep))) dirs.add(packages.get(dep));
    }
  }
  return [...dirs];
}

for (const [app, { dir, services, code: ownCode }] of Object.entries(APPS)) {
  test(`${app}: every variable its code reads is allowed or withheld on purpose`, () => {
    const list = allowList(app);
    const unknown = new Map();
    for (const code of ownCode ?? codeOf(dir)) {
      for (const file of sources(path.join(root, code))) {
        for (const name of namesIn(readFileSync(file, "utf8"))) {
          if (isAllowed(list, name) || name in WITHHELD || WITHHELD_FROM[app]?.test(name) || NOT_CONFIGURATION.test(name)) continue;
          unknown.set(name, path.relative(root, file));
        }
      }
    }
    assert.deepEqual(Object.fromEntries(unknown), {}, `add these to infra/app-env/${app}.allow, or to WITHHELD here`);
  });

  test(`${app}: never receives the platform database or another database's password`, () => {
    const list = allowList(app);
    const secrets = ["DATABASE_URL", "POSTGRES_PASSWORD", "SETTINGS_ENCRYPTION_KEY", "HUB_OIDC_ASSERTION_PRIVATE_JWK", "IDENTITY_RO_PASSWORD"];
    const foreign = Object.keys(APPS).concat("appbuilder").filter((other) => other !== app).map((other) => `${other.toUpperCase()}_DB_PASSWORD`);
    assert.deepEqual([...secrets, ...foreign].filter((name) => isAllowed(list, name)), []);
  });

  test(`${app}: its containers load only its own file`, () => {
    const compose = read("docker-compose.prod.yml");
    for (const service of services) {
      const block = compose.match(new RegExp(`^  ${service}:\\n(?:(?:   .*|\\s*)\\n)+`, "m"))?.[0] ?? "";
      assert.deepEqual([...block.matchAll(/^      - (\.env\S*)$/gm)].map((m) => m[1]), [`.env.production.${app}`], service);
      assert.doesNotMatch(block, /^      DATABASE_URL:/m, service);
    }
  });
}

test("labs: receives public values only, and imports no server-side auth or database code", () => {
  assert.deepEqual(allowList("labs"), ["NODE_ENV", "NEXT_PUBLIC_*", "UMAMI_*"]);
  const imported = new Set();
  for (const file of sources(path.join(root, "apps/labs"))) {
    for (const [, name] of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?["'](@asafarim\/[^"']+)["']/g)) imported.add(name);
  }
  const known = /^@asafarim\/(ui|theme-toggle)(\/|$)|^@asafarim\/auth\/(apps|types)$/;
  assert.deepEqual([...imported].filter((name) => !known.test(name)), [], "check what this reads from the environment first");
});

test("copies allowed entries unchanged and prints only the names of the rest", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "app-env-"));
  try {
    writeFileSync(path.join(dir, "allow"), "# comment\nKEEP\nAPP_*  # own\n");
    writeFileSync(
      path.join(dir, "env"),
      [
        "# KEEP=commented", "KEEP=a=b#c", "KEEPER=no-prefix-match", 'APP_JSON="{\\"a\\": 1}"', "DATABASE_URL=postgres://secret-1",
        'APP_KEY="line 1', "DATABASE_URL=inside a value", 'line 3"', "export APP_EXPORTED='x'", "OTHER='secret-2",
        "KEEP=inside a withheld value'", "APP_EMPTY=", "APP_LAST=no newline\r",
      ].join("\n"),
    );
    const run = spawnSync("bash", ["-c", `set -euo pipefail; source "$1"; write_app_env "$2/env" "$2/allow" "$2/out"`, "_", path.join(import.meta.dirname, "lib/app-env.sh"), dir], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, "KEEPER\nDATABASE_URL\nOTHER\n");
    assert.equal(
      readFileSync(path.join(dir, "out"), "utf8"),
      ["KEEP=a=b#c", 'APP_JSON="{\\"a\\": 1}"', 'APP_KEY="line 1', "DATABASE_URL=inside a value", 'line 3"', "export APP_EXPORTED='x'", "APP_EMPTY=", "APP_LAST=no newline", ""].join("\n"),
    );
    assert.equal(statSync(path.join(dir, "out")).mode & 0o777, 0o600);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the deploy writes the files after decrypting and before Compose needs them", () => {
  const deploy = read("infra/scripts/vps-deploy.sh");
  const at = (text) => {
    const index = deploy.indexOf(text);
    assert.ok(index > 0, text);
    return index;
  };
  assert.ok(at("mv -f .env.production.tmp .env.production") < at("\nwrite_all_app_envs "));
  assert.ok(at("\nwrite_all_app_envs ") < at("COMPOSE=(docker compose"));
});
