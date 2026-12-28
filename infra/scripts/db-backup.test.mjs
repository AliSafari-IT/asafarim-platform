// The platform database is copied, and the copy checked, before a deploy migrates it (#494).
//
// Runs the real lib/db-backup.sh with real age and a fake `docker compose exec`.
//
//   node --test infra/scripts/db-backup.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";

const scripts = import.meta.dirname;
const NAME = /^platform-\d{8}T\d{6}Z\.dump\.age$/;
const OLD = "platform-20260101T000000Z.dump.age";

// Called as: compose exec -T postgres <command...>
const FAKE_COMPOSE = `#!/usr/bin/env bash
shift 3
case "$1" in
  sh) printf 'secret rows'; exit "\${DUMP_EXIT:-0}" ;;
  pg_restore) cat >"$DIR/read-back"; exit "\${RESTORE_EXIT:-0}" ;;
  *) exit 99 ;;
esac
`;

let dir;
const file = (name) => path.join(dir, name);
const backups = () => readdirSync(file("backups")).sort();
const run = (body, env = {}) =>
  spawnSync("bash", ["-c", `set -euo pipefail\nCOMPOSE=("${file("compose")}")\nsource "${scripts}/lib/db-backup.sh"\n${body}`], {
    cwd: dir,
    env: { ...process.env, DIR: dir, ...env },
    encoding: "utf8",
  });
const backup = (env) => run('backup_platform_db backups; echo "$DB_BACKUP_FILE"', env);

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "db-backup-"));
  writeFileSync(file("compose"), FAKE_COMPOSE);
  chmodSync(file("compose"), 0o755);
  mkdirSync(file(".age"));
  execFileSync("age-keygen", ["-o", file(".age/key.txt")], { stdio: "ignore" });
  writeFileSync(file(".age/key.pub"), execFileSync("age-keygen", ["-y", file(".age/key.txt")]));
  mkdirSync(file("backups"));
  writeFileSync(file(`backups/${OLD}`), "old");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("writes one encrypted, private copy that was read back in full", () => {
  const result = backup();
  assert.equal(result.status, 0, result.stderr);
  const [, made] = backups();
  assert.match(made, NAME);
  assert.equal(result.stdout.trim(), `backups/${made}`);
  assert.equal(statSync(file(`backups/${made}`)).mode & 0o777, 0o600);
  assert.equal(statSync(file("backups")).mode & 0o777, 0o700);
  assert.ok(!readFileSync(file(`backups/${made}`)).includes("secret rows"));
  assert.equal(readFileSync(file("read-back"), "utf8"), "secret rows");
});

for (const [what, env] of [
  ["the dump", { DUMP_EXIT: "1" }],
  ["reading it back", { RESTORE_EXIT: "1" }],
]) {
  test(`fails when ${what} fails, leaves no partial copy and keeps the old ones`, () => {
    const result = run("if backup_platform_db backups; then echo ok; else echo failed; fi", { ...env, DB_BACKUP_KEEP_NEWEST: "0", DB_BACKUP_KEEP_DAYS: "0" });
    assert.equal(result.stdout.trim(), "failed");
    assert.deepEqual(backups(), [OLD]);
  });
}

test("fails when the server's key can't read the copy", () => {
  rmSync(file(".age/key.txt"));
  execFileSync("age-keygen", ["-o", file(".age/key.txt")], { stdio: "ignore" });
  assert.notEqual(backup().status, 0);
  assert.deepEqual(backups(), [OLD]);
});

test("removes what a cancelled deploy left, and old copies only after a good one", () => {
  writeFileSync(file("backups/platform-20260102T000000Z.dump.age.partial"), "cut off");
  writeFileSync(file("backups/notes.txt"), "mine");
  assert.equal(backup({ DB_BACKUP_KEEP_NEWEST: "1", DB_BACKUP_KEEP_DAYS: "1" }).status, 0);
  const left = backups();
  assert.equal(left.length, 2);
  assert.equal(left[0], "notes.txt");
  assert.match(left[1], NAME);
  assert.notEqual(left[1], OLD);
});

test("keeps the newest 5 and the newest of each of the last 7 days", () => {
  const at = (day, hour) => `platform-202612${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}0000Z.dump.age`;
  const all = [];
  for (let day = 1; day <= 10; day++) for (const hour of [8, 12, 18]) all.push(at(day, hour));
  const result = run(`printf '%s\\n' ${[...all, "notes.txt"].join(" ")} | db_backup_expired`);
  const removed = new Set(result.stdout.trim().split("\n"));
  assert.ok(!removed.has("notes.txt"));
  assert.deepEqual(
    all.filter((name) => !removed.has(name)),
    [at(4, 18), at(5, 18), at(6, 18), at(7, 18), at(8, 18), at(9, 12), at(9, 18), at(10, 8), at(10, 12), at(10, 18)],
  );
});

test("the deploy backs up after the database is up and before it migrates, and stops without a copy", () => {
  const deploy = readFileSync(path.join(scripts, "vps-deploy.sh"), "utf8");
  const at = (text) => {
    const index = deploy.indexOf(text);
    assert.ok(index > 0, text);
    return index;
  };
  const start = at("if ! backup_platform_db ");
  assert.ok(at("up -d --wait --no-build postgres") < start);
  assert.ok(start < at("run --rm platform-migrate"));
  assert.match(deploy.slice(start, at("run --rm platform-migrate")), /\n {2}exit 1\nfi\n/);
});
