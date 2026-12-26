import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// The render worker's image installs its own short list of packages, without
// Next.js (infra/docker/Dockerfile.vionto-worker), so nothing it imports may
// need `next`: the worker would not start.
it("the render worker's own files import nothing from Next.js", () => {
  const root = path.resolve(import.meta.dirname, "../../..");
  const resolve = (from: string, spec: string) => {
    const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec);
    return [`${base}.ts`, path.join(base, "index.ts"), base].find((file) => existsSync(file) && file.endsWith(".ts"));
  };
  const files = new Set([path.join(root, "worker.ts")]);
  const offenders: string[] = [];
  for (const file of files) {
    const imports = readFileSync(file, "utf8").matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm);
    for (const [, spec] of imports) {
      if (/^next(\/|$)/.test(spec!)) offenders.push(`${path.relative(root, file)} → ${spec}`);
      const target = /^(\.|@\/)/.test(spec!) ? resolve(file, spec!) : undefined;
      if (target) files.add(target);
    }
  }
  expect(files.size).toBeGreaterThan(5);
  expect(offenders).toEqual([]);
});
