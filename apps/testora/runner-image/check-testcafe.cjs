// Build-time check for the testora image (Dockerfile, runner stage): every
// dependency TestCafe declares must resolve from TestCafe's own directory, and
// TestCafe must load. The standalone trace once dropped 21 of them (coffeescript
// among them), which failed every in-process run at start.
//   node check-testcafe.cjs <path to the testcafe package directory>
const fs = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node check-testcafe.cjs <testcafe package directory>");
  process.exit(2);
}
// Resolve from the real location, as Node does when it loads the package
// through Next's external symlink.
const real = fs.realpathSync(dir);
const req = createRequire(path.join(real, "package.json"));
const pkg = req("./package.json");
const missing = [];
for (const dep of Object.keys(pkg.dependencies ?? {})) {
  if (dep.startsWith("@types/")) continue; // types only, no runtime entry
  try {
    req.resolve(dep);
  } catch {
    try {
      req.resolve(`${dep}/package.json`);
    } catch {
      missing.push(dep);
    }
  }
}
if (missing.length > 0) {
  console.error(`TestCafe ${pkg.version}: dependencies missing: ${missing.join(", ")}`);
  process.exit(1);
}
req(real);
console.log(`TestCafe ${pkg.version}: all ${Object.keys(pkg.dependencies ?? {}).length} dependencies resolve`);
