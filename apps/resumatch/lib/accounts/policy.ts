import { definePolicy } from "@asafarim/access-control";

/**
 * Who may do what in ResuMatch, with its own accounts. Two rules on purpose:
 * everything that stores, reads or generates candidate data is one action, so
 * no page or route can be left out by accident (proxy.ts and
 * lib/workspace.ts apply it to all of them).
 *
 * How much AI a person may use is not a rule here: the monthly budgets in
 * lib/tailoring/ai/quota.ts are in money and count real cost.
 */
export const policy = definePolicy({
  roles: { admin: ["manage"] },
  actions: {
    "workspace.use": { access: "approved" },
    "app.manage": { access: "approved", permission: "manage" },
  },
});

export const ROLES = ["admin"] as const;
