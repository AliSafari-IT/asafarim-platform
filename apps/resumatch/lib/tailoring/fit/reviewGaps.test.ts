import { describe, expect, it } from "vitest";
import { reviewGapsFrom, type FitViewRow } from "./view";

const row = (id: string, extra: Partial<FitViewRow> = {}): FitViewRow => ({
  id,
  quote: `Requirement ${id}`,
  priority: "required",
  priorityCorrectedFrom: null,
  category: "skill",
  constraint: false,
  essential: false,
  groupId: null,
  protectedTrait: false,
  removed: false,
  judgment: "unknown",
  citations: [],
  explanation: "",
  equivalence: null,
  flags: [],
  answeredBy: null,
  ...extra,
});

describe("review-step gaps from the AI fit assessment", () => {
  it("lists unknown, unmet and conflicting requirements only", () => {
    const gaps = reviewGapsFrom([
      row("a", { judgment: "direct" }),
      row("b", { judgment: "partial" }),
      row("c", { judgment: "unknown", priority: "preferred" }),
      row("d", { judgment: "unmet" }),
      row("e", { judgment: "conflict" }),
    ]);
    expect(gaps).toEqual([
      { id: "c", text: "Requirement c", priority: "preferred", status: "unknown" },
      { id: "d", text: "Requirement d", priority: "required", status: "unmet" },
      { id: "e", text: "Requirement e", priority: "required", status: "conflict" },
    ]);
  });

  it("leaves out removed requirements, protected traits, work conditions and alternatives already met", () => {
    const gaps = reviewGapsFrom([
      row("removed", { removed: true }),
      row("trait", { protectedTrait: true, category: "other" }),
      row("remote", { category: "work_arrangement" }),
      row("permit", { category: "authorization" }),
      row("java", { groupId: "g1", judgment: "direct" }),
      row("csharp", { groupId: "g1" }),
      row("dutch", { category: "language" }),
    ]);
    expect(gaps.map((g) => g.id)).toEqual(["dutch"]);
  });

  it("does not let a protected trait meet a group and hide its alternative", () => {
    const gaps = reviewGapsFrom([row("trait", { groupId: "g1", protectedTrait: true, judgment: "direct" }), row("degree", { groupId: "g1" })]);
    expect(gaps.map((g) => g.id)).toEqual(["degree"]);
  });
});
