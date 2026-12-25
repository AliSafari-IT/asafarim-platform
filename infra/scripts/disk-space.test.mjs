// Deploys check disk space, free it when it's low, and stop when it still isn't enough.
//
// Runs the real libraries and the real cleanup_on_exit() from vps-deploy.sh against a
// fake `docker` and `df`. The fake disk gains 1GB per removed image.
//
//   node --test infra/scripts/disk-space.test.mjs
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";

const scripts = import.meta.dirname;
const deploy = readFileSync(path.join(scripts, "vps-deploy.sh"), "utf8");
const [LIVE, PREVIOUS, FAILED, TARGET] = ["a", "b", "c", "d"].map((c) => c.repeat(40));
const P = "ghcr.io/alisafari-it/asafarim-platform";
const IGS = "ghcr.io/alisafari-it/igs-pharma-web";

const FAKE_DOCKER = `#!/usr/bin/env bash
case "$1 $2" in
  "info -f") echo / ;;
  "image ls") if [[ "$3" == ghcr.io/* ]]; then grep "^$3:" "$DIR/images"; else grep asafarim-platform "$DIR/images"; fi ;;
  "image rm") shift 2; for ref; do
      grep -qxF "$ref" "$DIR/used" && { rc=1; continue; }
      grep -vxF "$ref" "$DIR/images" >"$DIR/i2"; mv "$DIR/i2" "$DIR/images"
      echo $(( $(cat "$DIR/free") + 1 )) >"$DIR/free"; done; exit "\${rc:-0}" ;;
  "image prune"|"builder prune") [[ " $* " != *" -a "* && "$*" != *volume* ]] ;;
  *) echo "unexpected: docker $*" >>"$DIR/unexpected"; exit 1 ;;
esac
`;
const FAKE_DF = `#!/usr/bin/env bash
printf 'Avail\\n%sG\\n' "$(cat "$DIR/free")"
`;

let dir;
const file = (name) => path.join(dir, name);
const images = () => readFileSync(file("images"), "utf8").trim().split("\n");
const setup = (free, refs, used = []) => {
  writeFileSync(file("free"), `${free}\n`);
  writeFileSync(file("images"), `${refs.join("\n")}\n`);
  writeFileSync(file("used"), `${used.join("\n")}\n`);
};
const prelude = `set -euo pipefail
source "${scripts}/lib/prune-release-images.sh"
source "${scripts}/lib/disk-space.sh"
`;
const env = () => ({ ...process.env, DIR: dir, PATH: `${dir}:${process.env.PATH}`, DISK_POLL_SECONDS: "0.1" });
const run = (body) => spawnSync("bash", ["-c", prelude + body], { cwd: dir, env: env(), encoding: "utf8" });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "disk-"));
  for (const [name, body] of [["docker", FAKE_DOCKER], ["df", FAKE_DF]]) {
    writeFileSync(file(name), body);
    chmodSync(file(name), 0o755);
  }
  mkdirSync(file(".deploy"));
  writeFileSync(file(".deploy/current-release"), `${LIVE}\n`);
  writeFileSync(file(".deploy/previous-release"), `${PREVIOUS}\n`);
});
afterEach(() => {
  assert.equal(existsSync(file("unexpected")), false, "only the expected docker commands ran");
  rmSync(dir, { recursive: true, force: true });
});

const all = [LIVE, PREVIOUS, FAILED, TARGET].map((sha) => `${P}:web-${sha}`);

test("enough space: nothing is removed", () => {
  setup(30, all);
  const r = run("ensure_deploy_space 20 reclaim_docker_space");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(images(), all);
});

test("low space: frees leftovers, keeps live and previous, then goes on", () => {
  setup(19, all);
  const r = run("ensure_deploy_space 20 reclaim_docker_space; echo deploying");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /deploying/);
  assert.deepEqual(images(), [all[0], all[1]]);
});

test("still low after the clean-up: stops", () => {
  setup(2, all);
  const r = run("ensure_deploy_space 20 reclaim_docker_space; echo deploying");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /only 4GB free; 20GB is required/);
  assert.doesNotMatch(r.stdout, /deploying/);
});

test("images in use by a container stay", () => {
  setup(2, all, [all[2]]);
  run("ensure_deploy_space 20 reclaim_docker_space");
  assert.ok(images().includes(all[2]));
});

test("another stack's deploy leaves platform images alone while a platform deploy runs", () => {
  setup(2, all);
  run("exec 9>.vps-deploy.lock; flock -n 9; ensure_deploy_space 20 reclaim_docker_space");
  assert.deepEqual(images(), all);
});

test("igs images: the three newest and the used one stay", () => {
  const igs = [1, 2, 3, 4, 5].map((n) => `${IGS}:${String(n).repeat(40)}`);
  setup(2, igs, [igs[4]]);
  run("prune_old_igs_images");
  assert.deepEqual(images(), [igs[0], igs[1], igs[2], igs[4]]);
});

test("a pull is stopped before the disk is full", () => {
  setup(30, all);
  const r = run(`(sleep 0.3; echo 4 >"$DIR/free") & run_with_disk_floor 5 sleep 30`);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /stopped at 4GB free/);
});

test("the guarded command's own exit code comes through", () => {
  setup(30, all);
  assert.equal(run("run_with_disk_floor 5 true").status, 0);
  assert.equal(run("run_with_disk_floor 5 bash -c 'exit 7'").status, 7);
});

// The real exit handler and its signal traps.
const handler = deploy.slice(deploy.indexOf("cleanup_on_exit() {"), deploy.indexOf("trap cleanup_on_exit EXIT\n") + 27);
const deployBody = (tail) => `${prelude}
IMAGE_TAG=${TARGET}; MIN_PULL_FREE_GB=20; DEPLOY_DOCKER_CONFIG=""
${handler}
${tail}`;

test("a failed deploy cleans up; this release stays for a retry only while there is space", () => {
  setup(30, all);
  spawnSync("bash", ["-c", deployBody("exit 1")], { cwd: dir, env: env() });
  assert.deepEqual(images(), [all[0], all[1], all[3]]);
  setup(2, all);
  spawnSync("bash", ["-c", deployBody("exit 1")], { cwd: dir, env: env() });
  assert.deepEqual(images(), [all[0], all[1]]);
});

test("a cancelled deploy (closed output, then TERM or HUP) stops the pull and cleans up", async () => {
  for (const [signal, code] of [["SIGTERM", 143], ["SIGHUP", 129]]) {
    setup(2, all);
    const child = spawn("bash", ["-c", deployBody("run_with_disk_floor 1 bash -c 'sleep 47.11; true'")], { cwd: dir, env: env(), stdio: ["ignore", "pipe", "ignore"] });
    child.stdout.destroy();
    await new Promise((r) => setTimeout(r, 400));
    child.kill(signal);
    const exit = await new Promise((r) => child.on("exit", r));
    assert.equal(exit, code);
    assert.deepEqual(images(), [all[0], all[1]]);
    assert.notEqual(spawnSync("pgrep", ["-f", "^sleep 47.11"]).status, 0, "the pull is gone");
  }
});

test("vps-deploy.sh checks space before it writes anything, and again before the pull", () => {
  const first = deploy.indexOf("ensure_deploy_space ");
  assert.ok(first > deploy.indexOf("flock -w"), "after taking the deploy lock");
  for (const later of ["\ngit reset --hard", "age -d -i", '" pull "']) {
    assert.ok(first < deploy.indexOf(later), `before ${later.trim()}`);
  }
  const second = deploy.indexOf("ensure_deploy_space ", first + 1);
  assert.ok(second > deploy.indexOf("age -d -i") && second < deploy.indexOf('" pull "'));
});

test("every deploy script on the VPS checks space before it pulls", () => {
  for (const name of ["igs-deploy.sh", "igs-qa-deploy.sh", "testora-qa-deploy.sh"]) {
    const script = readFileSync(path.join(scripts, name), "utf8");
    const check = script.indexOf("\nensure_deploy_space ");
    assert.ok(check > 0 && check < script.indexOf('"${COMPOSE[@]}" pull'), name);
  }
});

test("the exit handler is in place before the first check and the first temporary file", () => {
  const trap = deploy.indexOf("trap cleanup_on_exit EXIT");
  assert.ok(trap > 0 && trap < deploy.indexOf("ensure_deploy_space ") && trap < deploy.indexOf("> .env.production.tmp"));
});

test("a retry stopped for lack of space also lets go of its own images", () => {
  setup(2, all);
  const r = spawnSync("bash", ["-c", deployBody("reclaim() { prune_superseded_platform_images $IMAGE_TAG; }; ensure_deploy_space 20 reclaim || exit 1")], { cwd: dir, env: env() });
  assert.equal(r.status, 1);
  assert.deepEqual(images(), [all[0], all[1]]);
});

test("Docker not answering counts as no space, not as the space on /", () => {
  setup(30, all);
  const r = run("docker() { return 1; }; timeout() { return 1; }; ensure_deploy_space 20 true");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /only 0GB free/);
});

test("the daily root job runs root-owned copies, and works from there", () => {
  const unit = readFileSync(path.join(scripts, "disk-guard.service"), "utf8");
  assert.match(unit, /^ExecStart=\/usr\/local\/lib\/asafarim-disk-guard\/disk-guard\.sh$/m);
  mkdirSync(file("copy/lib"), { recursive: true });
  for (const name of ["disk-guard.sh", "lib/disk-space.sh", "lib/prune-release-images.sh"]) {
    writeFileSync(file(`copy/${name}`), readFileSync(path.join(scripts, name)));
  }
  setup(19, all);
  const r = spawnSync("bash", [file("copy/disk-guard.sh")], { env: { ...env(), REPO_DIR: dir }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(images(), [all[0], all[1]]);
});

test("nothing here can remove volumes, containers or logs", () => {
  for (const name of ["lib/disk-space.sh", "lib/prune-release-images.sh", "disk-guard.sh"]) {
    const code = readFileSync(path.join(scripts, name), "utf8").replace(/^\s*#.*$/gm, "");
    assert.doesNotMatch(code, /docker (volume|container|system|rm)\b|--volumes|journalctl|--force/, name);
  }
});
