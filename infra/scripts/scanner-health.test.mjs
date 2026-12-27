// vps-deploy.sh warns on Discord when the virus scanner is not working, and never fails because of it (#1039).
//
// Runs the real lib/scanner-health.sh and the real notify_discord() from vps-deploy.sh, against a fake
// `docker` and `curl`.
//
//   node --test infra/scripts/scanner-health.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";

const scripts = import.meta.dirname;
const deployScript = readFileSync(path.join(scripts, "vps-deploy.sh"), "utf8");
const notifyDiscord = deployScript.match(/^notify_discord\(\) \{\n[\s\S]*?^\}$/m)?.[0];

const FAKE_DOCKER = `#!/usr/bin/env bash
if [[ "\${FAKE_DOCKER_FAILS:-0}" == 1 ]]; then echo "Cannot connect to the Docker daemon" >&2; exit 1; fi
# FAKE_HANG: a docker command containing this text never answers.
if [[ -n "\${FAKE_HANG:-}" && "$*" == *"$FAKE_HANG"* ]]; then sleep 60; fi
case "$*" in
  *"ps -a -q clamav") [[ -z "\${FAKE_STATE:-}" ]] || echo abc123 ;;
  "inspect -f "*" abc123") echo "$FAKE_STATE" ;;
  *) echo "unexpected: docker $*" >&2; exit 1 ;;
esac
`;

// Keeps the request body; the webhook address is the last argument.
const FAKE_CURL = `#!/usr/bin/env bash
while (( $# )); do
  if [[ "$1" == -d ]]; then printf '%s' "$2" >"$FAKE_BODY"; fi
  shift
done
exit "\${FAKE_CURL_RC:-0}"
`;

const DRIVER = `set -euo pipefail
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.production)
COMPOSE_PROJECT_NAME=asafarim-com
IMAGE_TAG=0123456789abcdef0123456789abcdef01234567
${notifyDiscord}
source "$LIB"
warn_if_scanner_unhealthy
echo "deploy continues"
`;

// The last command of vps-deploy.sh, with a shorter time limit.
const listContainers = deployScript
  .match(/^timeout -k 5 60 "\$\{COMPOSE\[@\]\}" ps \|\| .*$/m)?.[0]
  .replace(" 60 ", " 1 ");

let dir;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "scanner-"));
  for (const [name, body] of [["docker", FAKE_DOCKER], ["curl", FAKE_CURL]]) {
    writeFileSync(path.join(dir, name), body);
    chmodSync(path.join(dir, name), 0o755);
  }
  writeFileSync(path.join(dir, ".env.production"), 'WEBHOOK_SECRET_DISCORD="https://discord.com/api/webhooks/1/x"\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(env, driver = DRIVER) {
  const body = path.join(dir, "body.json");
  const result = spawnSync("bash", ["-c", driver], {
    cwd: dir,
    encoding: "utf8",
    timeout: 20_000,
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      LIB: path.join(scripts, "lib/scanner-health.sh"),
      FAKE_BODY: body,
      ...env,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /deploy continues/);
  const message = existsSync(body) ? JSON.parse(readFileSync(body, "utf8")).content : null;
  return { ...result, message };
}

test("a healthy scanner sends nothing", () => {
  const { message, stdout } = run({ FAKE_STATE: "running healthy" });
  assert.equal(message, null);
  assert.match(stdout, /clamav\): healthy/);
});

test("a scanner that is still starting sends nothing", () => {
  const { message, stdout } = run({ FAKE_STATE: "running starting" });
  assert.equal(message, null);
  assert.match(stdout, /still starting/);
});

for (const [state, problem] of [
  ["running unhealthy", "is unhealthy"],
  ["running no-health-check", "has no health check"],
  ["exited unhealthy", "is not running"],
  ["restarting starting", "is not running"],
  ["", "was not found or could not be checked"],
]) {
  test(`"${state || "no container"}" sends a warning`, () => {
    const { message, stderr } = run({ FAKE_STATE: state });
    assert.ok(message.includes(`deploy 0123456789ab: the virus scanner (clamav) ${problem}.`), message);
    assert.ok(message.includes("docker logs --tail 100 asafarim-com-clamav-1"), message);
    assert.ok(stderr.includes(`WARNING: the virus scanner (clamav) ${problem}.`), stderr);
  });
}

test("a failing docker command warns and does not stop the deploy", () => {
  assert.ok(run({ FAKE_DOCKER_FAILS: "1" }).message.includes("could not be checked"));
});

for (const command of ["ps -a -q clamav", "inspect"]) {
  test(`a docker that never answers "${command}" warns and does not stop the deploy`, () => {
    const { message } = run({ FAKE_STATE: "running healthy", FAKE_HANG: command, SCANNER_CHECK_TIMEOUT: "1" });
    assert.ok(message.includes("could not be checked"), message);
  });
}

test("the final container list can fail or hang without failing the deploy", () => {
  assert.ok(listContainers);
  const driver = `set -euo pipefail\nCOMPOSE=(docker compose)\n${listContainers}\necho "deploy continues"`;
  for (const env of [{ FAKE_DOCKER_FAILS: "1" }, { FAKE_HANG: "compose ps" }]) {
    assert.match(run(env, driver).stderr, /WARNING: could not list the containers/);
  }
});

test("every web request in vps-deploy.sh has a time limit", () => {
  const requests = deployScript.split("\n").filter((line) => /^\s*curl /.test(line));
  assert.ok(requests.length > 0);
  for (const line of requests) assert.match(line, /--max-time \d+/);
});

test("a failing Discord request does not stop the deploy", () => {
  assert.match(run({ FAKE_STATE: "running unhealthy", FAKE_CURL_RC: "7" }).stderr, /Webhook notification failed/);
});

test("vps-deploy.sh runs the check after the release is recorded", () => {
  const release = deployScript.indexOf("> .deploy/current-release");
  const check = deployScript.search(/^warn_if_scanner_unhealthy$/m);
  assert.ok(release !== -1 && check > release);
});
