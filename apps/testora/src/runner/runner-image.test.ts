/**
 * The production wiring of the isolated runner (#718) — pinned so a later
 * edit to one file can't silently undo it in another.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const appDir = path.resolve(import.meta.dirname, "../..");
const repoRoot = path.resolve(appDir, "../..");
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), "utf8");

/** One top-level service block of docker-compose.prod.yml. */
function composeService(name: string): string {
  const compose = read("docker-compose.prod.yml");
  const start = compose.indexOf(`\n  ${name}:\n`);
  assert.notEqual(start, -1, `service ${name} not found`);
  const rest = compose.slice(start + 1);
  const end = rest.slice(1).search(/\n {2}\S[^\n]*:\n|\n\S/);
  return end === -1 ? rest : rest.slice(0, end + 1);
}

test("the runner image installs the TestCafe version pnpm-lock.yaml resolves", () => {
  const lock = read("pnpm-lock.yaml");
  const locked = [...lock.matchAll(/^ {2}testcafe@(\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
  assert.ok(locked.length > 0, "testcafe not found in pnpm-lock.yaml");
  assert.equal(new Set(locked).size, 1, `several testcafe versions locked: ${locked.join(", ")}`);
  const pkg = JSON.parse(read("apps", "testora", "runner-image", "package.json"));
  const npmLock = JSON.parse(read("apps", "testora", "runner-image", "package-lock.json"));
  assert.equal(pkg.dependencies.testcafe, locked[0]);
  assert.equal(npmLock.packages["node_modules/testcafe"].version, locked[0]);
});

test("the host filter and compose agree on the testora_egress subnet", () => {
  const compose = read("docker-compose.prod.yml");
  const subnet = /testora_egress:\n(?:.*\n)*?\s+- subnet: (\S+)/.exec(compose)?.[1];
  const script = read("infra", "scripts", "testora-egress-firewall.sh");
  const fallback = /TESTORA_EGRESS_SUBNET:-([^}]+)\}/.exec(script)?.[1];
  assert.ok(subnet);
  assert.equal(fallback, subnet);
  assert.match(compose, /testora_egress:\n\s+enable_ipv6: false/);
  assert.match(compose, /testora_control:\n\s+internal: true/);
});

test("testora-runner: never on asafarim_net, no env_file, hardened", () => {
  const runner = composeService("testora-runner");
  assert.doesNotMatch(runner, /- asafarim_net/);
  assert.doesNotMatch(runner, /^\s+env_file:/m);
  assert.match(runner, /networks:\n\s+- testora_control\n\s+- testora_egress\n/);
  for (const line of [
    /read_only: true/,
    /user: node/,
    /cap_drop: \[ALL\]/,
    /no-new-privileges:true/,
    /pids_limit: \d+/,
    /mem_limit: \S+/,
    /cpus: \S+/,
    /shm_size: 1g/,
    /TESTORA_EGRESS_SELF_TEST: "1"/,
    /profiles: \["testora-runner"\]/,
    /target: runner-worker/,
  ]) {
    assert.match(runner, line);
  }
  // The web app is the runner's only peer on the control network.
  assert.match(composeService("testora"), /- asafarim_net\n\s+- testora_control\n/);
});

test("Caddy answers 404 for /internal/* on both public Testora hosts", () => {
  for (const file of [
    read("infra", "caddy", "Caddyfile"),
    read("infra", "edge", "caddy", "sites", "asafarim-com.caddy"),
  ]) {
    for (const host of ["testora.cloud {", "testora.asafarim.com {"]) {
      const site = file.slice(file.indexOf(`\n${host}`) + 1);
      const block = site.slice(0, site.indexOf("\n}\n"));
      assert.ok(block.startsWith(host), host);
      assert.match(block, /@internal path \/internal \/internal\/\*\n\s+handle @internal \{\n\s+respond 404/);
      // Handles run in order: the 404 comes before anything that reaches the app.
      assert.ok(block.indexOf("handle @internal") < block.indexOf("reverse_proxy"), host);
    }
  }
});

test("testora.cloud is the main address; the old host redirects all but /api (#784)", () => {
  const caddy = read("infra", "caddy", "Caddyfile");
  const old = caddy.slice(caddy.indexOf("\ntestora.asafarim.com {") + 1);
  const block = old.slice(0, old.indexOf("\n}\n"));
  assert.match(block, /@api path \/api \/api\/\*\n\s+handle @api \{\n\s+reverse_proxy testora:3000/);
  assert.match(block, /handle \{\n\s+redir https:\/\/testora\.cloud\{uri\} 301\n\s+\}/);
  assert.match(caddy, /www\.testora\.cloud \{\n\s+redir https:\/\/testora\.cloud\{uri\} 301/);
});

test("production Caddy follows Caddyfile replacement and the deploy proves it (#733)", () => {
  const caddy = composeService("caddy");
  // A single-file bind mount stays pinned to the inode git replaced.
  assert.match(caddy, /- \.\/infra\/caddy:\/etc\/caddy:ro\n/);
  assert.doesNotMatch(caddy, /Caddyfile:\/etc\/caddy\/Caddyfile/);

  const deploy = read("infra", "scripts", "vps-deploy.sh");
  assert.match(deploy, /grep -vx caddy/);
  // Since the edge cutover work (#843) the Caddy steps live in lib/proxy.sh.
  assert.match(deploy, /source .*\/lib\/proxy\.sh"/);
  const proxy = read("infra", "scripts", "lib", "proxy.sh");
  assert.match(proxy, /up -d --no-build --no-recreate caddy/);
  assert.doesNotMatch(proxy, /--force-recreate caddy/);
  // the reload command itself (a comment above it mentions `caddy reload` too)
  const reload = proxy.indexOf("caddy reload --config /etc/caddy/Caddyfile");
  assert.notEqual(reload, -1);
  assert.ok(reload < proxy.indexOf("if ! verify_caddy_config"));

  const verify = read("infra", "scripts", "lib", "verify-caddy.sh");
  assert.match(verify, /exec -T caddy sha256sum \/etc\/caddy\/Caddyfile/);
  for (const probe of ["/internal/runner/lease", "/INTERNAL/x", "/%69nternal/runner/lease"]) {
    assert.ok(verify.includes(probe), probe);
  }
});

test("asafarim.site belongs to the asafarim-os stack; the placeholder stays for a rollback (#775, #838)", () => {
  // #838 removed the placeholder blocks: the OS publishes its own site file for
  // these hosts, and a second definition would make either Caddy refuse it.
  for (const file of [
    ["infra", "caddy", "Caddyfile"],
    ["infra", "edge", "caddy", "sites", "asafarim-com.caddy"],
  ]) {
    const caddy = read(...file).replace(/\r\n/g, "\n");
    assert.doesNotMatch(caddy, /^(www\.)?asafarim\.site[ ,{]/m, file.join("/"));
  }
  const others = read("infra", "caddy", "other-stack-sites.txt").split(/\r?\n/);
  assert.ok(others.includes("asafarim.site") && others.includes("www.asafarim.site"));
  // the placeholder page is kept, static and script-free, for the rollback
  const page = read("infra", "caddy", "static", "asafarim-site", "index.html");
  assert.match(page, /<title>ASafariM OS/);
  assert.doesNotMatch(page, /<script/i);
});

test("the image build plan and the deploy know the runner image", () => {
  assert.match(read("docker-bake.hcl"), /target "testora-runner" \{[^}]*target\s+= "runner-worker"/);
  assert.match(read("scripts", "plan-image-builds.mjs"), /image: "testora-runner"/);
  const deploy = read("infra", "scripts", "vps-deploy.sh");
  assert.match(deploy, /--egress-self-test/);
  assert.match(deploy, /testora-egress-firewall/);
});

/** One stage of apps/testora/Dockerfile, from its FROM line to the next. */
function dockerStage(name: string): string {
  const dockerfile = read("apps", "testora", "Dockerfile");
  const start = dockerfile.search(new RegExp(`^FROM \\S+ AS ${name}$`, "m"));
  assert.notEqual(start, -1, `stage ${name} not found`);
  const rest = dockerfile.slice(start);
  const end = rest.slice(1).search(/^FROM /m);
  return end === -1 ? rest : rest.slice(0, end + 1);
}

test("the app server runs the complete TestCafe tree, not the pruned standalone copy", () => {
  // The standalone trace drops coffeescript and the lazily loaded parts of
  // TestCafe, so every in-process run failed with "Cannot find module
  // 'coffeescript'" (qa.testora.cloud, 2026-12-06).
  const dockerfile = read("apps", "testora", "Dockerfile");
  assert.ok(
    dockerfile.indexOf("AS runner-deps") < dockerfile.indexOf("AS runner\n"),
    "runner-deps must be defined before the runner stage that copies from it",
  );
  const runner = dockerStage("runner");
  assert.match(runner, /COPY --from=runner-deps \S* ?\/deps\/node_modules \/opt\/testcafe\/node_modules/);
  assert.match(runner, /ln -s \/opt\/testcafe\/node_modules "\$1"/);
  assert.match(runner, /node \/opt\/testcafe\/check-testcafe\.cjs /);
  // TestCafe refuses `path:` + --headless without a display (E1057).
  assert.match(runner, /ENV E2E_BROWSER="chromium:headless /);
  assert.doesNotMatch(runner, /E2E_BROWSER="path:/);
});
