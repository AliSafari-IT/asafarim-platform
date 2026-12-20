import { describe, expect, it } from "vitest";
import { capabilities } from "../content/work";
import { services } from "../content/services";
import { projectGroups } from "../content/projects";

describe("work page content", () => {
  it("shows every service once, each with at least one proof", () => {
    expect(capabilities.map((c) => c.title).sort()).toEqual(services.map((s) => s.title).sort());
    for (const cap of capabilities) expect(cap.proofs.length, cap.id).toBeGreaterThan(0);
  });

  it("links proofs over https", () => {
    for (const proof of capabilities.flatMap((c) => c.proofs)) {
      if (proof.href) expect(proof.href, proof.name).toMatch(/^https:\/\//);
    }
  });

  it("puts RFFM and the other own-domain apps on the project wall", () => {
    const wall = projectGroups.flatMap((g) => g.projects);
    for (const name of ["RFFM", "ASafariM OS", "Breinhap", "IGS-Pharma", "Testora"]) {
      expect(wall.find((p) => p.name === name)?.href, name).toBeTruthy();
    }
    expect(new Set(wall.map((p) => p.name)).size).toBe(wall.length);
  });
});
