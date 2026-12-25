import {
  pgTable,
  text,
  jsonb,
  timestamp,
  integer,
  boolean,
  real,
  pgEnum,
  uniqueIndex,
  index,
  primaryKey,
  uuid,
  customType,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

export const testStatusEnum = pgEnum("test_status", [
  "pending",
  "running",
  "passed",
  "failed",
  "error",
]);

export const scriptTypeEnum = pgEnum("script_type", ["single", "multi", "scripted"]);

export const projectVisibilityEnum = pgEnum("project_visibility", ["public", "private"]);

export const issueStatusEnum = pgEnum("issue_status", ["draft", "published"]);

export const githubIssueStateEnum = pgEnum("github_issue_state", ["open", "closed"]);

// Who quarantined a case/suite: an operator through the UI/API, or Testora's
// own auto-quarantine crossing a project's flake threshold (issue #260).
export const quarantineReasonEnum = pgEnum("quarantine_reason", ["manual", "auto"]);

// Lifecycle of a scenario provisioned from a TasksAI acceptance criterion
// (issue #262) — mirrors the contract's PendingScenarioState
// (@asafarim/testora-tasksai-contract). A manually-authored case defaults to
// "active"; a provisioned scaffold starts "pending" and is excluded from the
// green-light set (#263) until promoted.
export const pendingScenarioStateEnum = pgEnum("pending_scenario_state", [
  "pending",
  "authoring",
  "active",
  "passing",
  "failing",
  "quarantined",
]);

// The app registry. Apps used to be code-only (src/data/projects.ts); they now
// live here so new apps can be added from the UI and marked private. A private
// app is locked behind a key (keyHash) — its catalog and results are withheld
// server-side until a viewer unlocks it. `seeded` rows mirror the code defaults
// (their name/URLs/branding are reconciled on each seed, but a user's visibility
// + key are preserved); `seeded = false` rows are user-created.
export const projects = pgTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull().default(""),
  apiUrl: text("api_url").notNull().default(""),
  visibility: projectVisibilityEnum("visibility").notNull().default("public"),
  // Salted scrypt hash of the unlock key; null for public apps.
  keyHash: text("key_hash"),
  productName: text("product_name"),
  companyName: text("company_name"),
  // Optional GitHub wiring for filing issues from failed results. `githubRepo`
  // is "owner/name"; `githubTokenEnc` is an AES-GCM-encrypted PAT — server-only,
  // never returned to the client (see src/lib/github.ts).
  githubRepo: text("github_repo"),
  githubTokenEnc: text("github_token_enc"),
  seeded: boolean("seeded").notNull().default(false),
  // Opt-in (issue #260): when true, a case crossing the flake threshold is
  // quarantined automatically. Off by default — auto-quarantine changes what
  // blocks a green-light check, so a project opts in deliberately.
  autoQuarantineFlaky: boolean("auto_quarantine_flaky").notNull().default(false),
  // Ownership verification (#703): a non-ASafariM app's targets are only
  // runnable once its operator has published `verificationToken` at
  // /.well-known/testora-verification or in a DNS TXT record on the app's
  // host. Seeded (ASafariM) apps are pre-verified. Changing the app's base URL
  // clears the verification.
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verificationToken: text("verification_token"),
  // Platform user id (packages/db's User.id) of whoever created this app.
  // Nullable: projects created before this column existed, or created
  // anonymously before sign-in was required, have no recorded creator.
  // Projects themselves stay team-scoped (anyone with access can edit them);
  // this only tracks provenance, for the superadmin User 360 activity view
  // (issue #301) — it is not an ownership/permission check.
  createdByUserId: text("created_by_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Issues generated from failed results. Always stored here (the markdown
// fallback when an app has no GitHub repo connected); when the app IS wired to a
// repo, "publishing" also files it on GitHub and records the url/number. Deleting
// an app cascades its issues away.
export const issues = pgTable("issues", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  status: issueStatusEnum("status").notNull().default("draft"),
  // Provenance of the failed result that seeded this issue. Loose refs (no FK):
  // results get pruned/re-seeded, but the issue should outlive them.
  resultId: text("result_id"),
  caseId: text("case_id"),
  // Set once published to GitHub.
  githubUrl: text("github_url"),
  githubNumber: integer("github_number"),
  githubState: githubIssueStateEnum("github_state"),
  // Duplicate detection (lib/issue-fingerprint.ts): a stable hash of app +
  // test case + normalized error. Also embedded as a hidden marker in the
  // GitHub issue body so reports filed from another environment still match.
  fingerprint: text("fingerprint"),
  // True when publishing found an already-open GitHub issue for the same
  // fingerprint and linked this report to it instead of filing a new one.
  linkedExisting: boolean("linked_existing").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("issues_project_fingerprint_idx").on(table.projectId, table.fingerprint)]);

export const functionalRequirements = pgTable("functional_requirements", {
  id: text("id").primaryKey(),
  // Which app/project this requirement belongs to. The Run page filters the
  // whole catalog by the active project so a different target domain runs its
  // OWN tests, not another app's. See src/data/projects.ts for the registry.
  projectId: text("project_id").notNull().default("asafarim-timelineai"),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  // Environment root shared by every suite/fixture/case under this FR (e.g.
  // http://localhost:3233 or https://app.example.com). Fixtures may inherit it
  // as-is, extend it with a relative path, or override it entirely with
  // their own absolute baseUrl — see resolveFixtureBaseUrl().
  baseUrl: text("base_url"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const testSuites = pgTable("test_suites", {
  suiteId: text("suite_id").primaryKey(),
  frId: text("fr_id")
    .notNull()
    .references(() => functionalRequirements.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  version: integer("version").notNull().default(1),
  // Suite-level manual quarantine (issue #260) — e.g. an environment is down
  // and every case under the suite is noisy; excludes the whole suite from a
  // green-light check without touching each case.
  quarantined: boolean("quarantined").notNull().default(false),
  quarantinedAt: timestamp("quarantined_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const testFixtures = pgTable("test_fixtures", {
  fixtureId: text("fixture_id").primaryKey(),
  suiteId: text("suite_id")
    .notNull()
    .references(() => testSuites.suiteId, { onDelete: "cascade" }),
  title: text("title").notNull(),
  baseUrl: text("base_url"),
  commonInput: jsonb("common_input").$type<Record<string, unknown>>().default({}),
  setupScript: text("setup_script"),
  teardownScript: text("teardown_script"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const testCases = pgTable("test_cases", {
  caseId: text("case_id").primaryKey(),
  fixtureId: text("fixture_id")
    .notNull()
    .references(() => testFixtures.fixtureId, { onDelete: "cascade" }),
  title: text("title").notNull(),
  scriptType: scriptTypeEnum("script_type").notNull().default("single"),
  input: jsonb("input").$type<Record<string, unknown>>().default({}),
  runs: jsonb("runs").$type<Record<string, unknown>[]>().default([]),
  expected: jsonb("expected").$type<Record<string, unknown>>().default({}),
  // Raw TestCafe test body for scriptType "scripted" — used for multi-step
  // flows that don't fit the generic fill-fields/submit/assert model.
  script: text("script"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  version: integer("version").notNull().default(1),
  // Automatic flake detection (issue #260). flakeScore is the pass rate over
  // the last N stored results (0..1); a case whose score is strictly between
  // 0 and 1, or that failed then passed within one run's repeats, is flaky.
  // Recomputed after every run; lastFlakeAt only advances when a run is
  // actually flaky (not on every score refresh).
  flakeScore: real("flake_score"),
  lastFlakeAt: timestamp("last_flake_at", { withTimezone: true }),
  // A quarantined case still executes and records results but is excluded
  // from the blocking/green-light set (#263). `quarantinedReason` says
  // whether an operator set it or auto-quarantine crossed the threshold;
  // manual quarantine/unquarantine always overrides auto.
  quarantined: boolean("quarantined").notNull().default(false),
  quarantinedAt: timestamp("quarantined_at", { withTimezone: true }),
  quarantineReason: quarantineReasonEnum("quarantine_reason"),
  // TDD-gate provisioning (issue #262). A manually-authored case is "active";
  // a case scaffolded from a TasksAI acceptance criterion is "pending" and
  // carries a loose ref back to its provision + criterion (results get
  // pruned/re-seeded independently, so no FK — same convention as
  // issues.resultId above).
  scenarioState: pendingScenarioStateEnum("scenario_state").notNull().default("active"),
  provisionId: text("provision_id"),
  criterionRef: text("criterion_ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const testResults = pgTable("test_results", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => testCases.caseId, { onDelete: "cascade" }),
  status: testStatusEnum("status").notNull().default("pending"),
  runIndex: integer("run_index"),
  durationMs: integer("duration_ms"),
  details: jsonb("details").$type<Record<string, unknown>>().default({}),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Named deployments a run can be pointed at, per app. Each app (project) carries
// its own Local / Remote (and any user-added) targets, so switching apps offers
// that app's own environments. Built-in entries are seeded (seeded = true) and
// reconciled by seedDatabase(); user-added ones (seeded = false) are created via
// the Run page's "Add new…" flow and never pruned.
export const targetEnvironments = pgTable("target_environments", {
  // Seeded ids are stable (`${projectId}:${slug}`); custom ones are random uuids.
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().default("asafarim-timelineai"),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  apiUrl: text("api_url").notNull(),
  // The Hub (SSO gateway) this deployment signs in through — Local's is the
  // local Hub, Remote's the production one. Exposed to specs per run as
  // TESTORA_TARGET_HUB_URL (#700). Null = the app doesn't use Hub SSO.
  hubUrl: text("hub_url"),
  // Whether data-changing (`destructive`) fixtures may run against this target
  // when it is a web deployment. Local targets always may. Built-ins take it
  // from code (TargetDef.allowsMutations); only an isolated test environment
  // sets it. Raw URL overrides never carry it.
  allowsMutations: boolean("allows_mutations").notNull().default(false),
  // Built-in (reconciled from code on each seed) vs user-added (kept as-is).
  seeded: boolean("seeded").notNull().default(false),
  // Orders the dropdown; seeded entries come first in their defined order.
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Per-target test credentials (#702). Values are AES-256-GCM encrypted
// (lib/crypto.ts), write-only through the API, and reach a run only as that
// run's {{NAME}} placeholders / process.env inside its spec.
export const targetSecrets = pgTable(
  "target_secrets",
  {
    id: text("id").primaryKey(),
    targetId: text("target_id")
      .notNull()
      .references(() => targetEnvironments.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    valueEnc: text("value_enc").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    targetNameUnique: uniqueIndex("target_secrets_target_name_unique").on(table.targetId, table.name),
  }),
);

// Audit of target origin changes (#713): who pointed a target at another
// origin, from where to where, and whether its stored secrets were kept or
// cleared. Testora-local (its DB is isolated from the platform's AuditLog).
export const targetChanges = pgTable(
  "target_changes",
  {
    id: text("id").primaryKey(),
    targetId: text("target_id").notNull(),
    projectId: text("project_id"),
    field: text("field").notNull(),
    fromOrigin: text("from_origin"),
    toOrigin: text("to_origin"),
    // keep | clear | none (the target had no secrets)
    secretsAction: text("secrets_action").notNull(),
    userId: text("user_id"),
    userName: text("user_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("target_changes_target_idx").on(table.targetId, table.createdAt)],
);

// Durable runs (#716, ADR 0004 step 1). The run queue and live log used to
// live in process memory, so a deploy or crash lost queued and in-flight runs.
// A run row is the queue entry + lease; run_events is its append-only log
// (log lines, meta, started, done/error) that the SSE stream tails.
//   status: created → queued → running → done | error | cancelled
export const runs = pgTable(
  "runs",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id"),
    ownerId: text("owner_id"),
    ownerName: text("owner_name"),
    targetId: text("target_id"),
    // Per-target rate-limit key (#703): "target:<id>" or "origin:<origin>".
    rateKey: text("rate_key"),
    label: text("label"),
    status: text("status").notNull().default("created"),
    total: integer("total"),
    error: text("error"),
    queuedAt: timestamp("queued_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    cancelRequested: boolean("cancel_requested").notNull().default(false),
    // Last run_events.seq handed out (#740). Appends bump it in the same
    // statement that inserts the event, so the row lock serialises one run's
    // appends and seqs are exactly 1..n.
    eventSeq: integer("event_seq").notNull().default(0),
    // Remote runner (#717): sha256 of the per-job lease token handed out with
    // the envelope. Scopes the runner's events/artifacts/complete calls to this
    // one job while the lease holds.
    runnerLeaseTokenHash: text("runner_lease_token_hash"),
    // The frozen job (plan + per-run env incl. target secrets), AES-GCM
    // encrypted (lib/crypto.ts); deleted when the run finishes.
    jobEnc: text("job_enc"),
  },
  (table) => [
    index("runs_status_queued_at_idx").on(table.status, table.queuedAt),
    index("runs_owner_idx").on(table.ownerId),
    index("runs_rate_key_idx").on(table.rateKey, table.queuedAt),
  ],
);

export const runEvents = pgTable(
  "run_events",
  {
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: text("kind").notNull(),
    payload: jsonb("payload"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.runId, table.seq] })],
);

export const outboundEventStatusEnum = pgEnum("outbound_event_status", [
  "pending",
  // claimed by a dispatch run, in flight — prevents a concurrent dispatch
  // call (request-path trigger racing a redrive) from double-sending.
  "processing",
  "sent",
  "failed",
  "dead",
]);

// Testora → TasksAI signed webhooks (issue #260 producer, #261 dispatcher).
// A producer (flake detection, a future regression detector) enqueues a row
// here inside the same transaction as its own write; the outbound dispatcher
// worker (#261) drains `pending` rows, signs and POSTs the event, and only
// then marks it `sent` — an at-least-once outbox, the same shape as the
// platform's other transactional-outbox usages.
export const outboundEvents = pgTable("outbound_events", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  /** contract WebhookEventType, e.g. "flake.detected" */
  eventType: text("event_type").notNull(),
  /** the contract event `data` payload (not the signed envelope — the
   *  dispatcher wraps it, since deliveryId/timestamp are assigned at send time) */
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  // The green-light callback (issue #263) goes to the provision's own
  // callbackUrl, not the project's general webhook subscriptions — set only
  // for that event type. Signed with the project's configured webhook
  // secret (same trust relationship as the general dispatch).
  directUrl: text("direct_url"),
  status: outboundEventStatusEnum("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Per-project outbound endpoint (issue #261). A project can register more
// than one (e.g. a staging TasksAI workspace and a production one); each has
// its own signing secret — the same secret TasksAI's Integration row stores
// for this appId, so its signature also doubles as the delivery's routing
// key on the receiving end (see @asafarim/testora-tasksai-contract).
export const outboundWebhooks = pgTable("outbound_webhooks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  url: text("url").notNull(),
  secret: text("secret").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// One row per delivery attempt, per webhook — the delivery log referenced in
// the issue's "/settings/webhooks" acceptance. Kept even after the
// underlying outbound_events row is pruned/reused.
export const outboundDeliveries = pgTable("outbound_deliveries", {
  id: text("id").primaryKey(),
  webhookId: text("webhook_id").notNull(),
  outboundEventId: text("outbound_event_id").notNull(),
  eventType: text("event_type").notNull(),
  /** the deliveryId placed in the signed envelope / x-asafarim-delivery header */
  deliveryId: text("delivery_id").notNull(),
  attempt: integer("attempt").notNull().default(1),
  status: outboundEventStatusEnum("status").notNull().default("pending"),
  responseStatus: integer("response_status"),
  error: text("error"),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// TDD-gate provisioning (issue #262): one row per TasksAI task that asked
// Testora to scaffold acceptance-criteria scenarios. `id` is the contract
// provisionId from the FIRST request for a given taskRef — re-provisioning
// (same taskRef) updates this row and its scaffold set rather than minting a
// new identity, so anything TasksAI already correlated against the original
// provisionId (a check, a proposal) keeps pointing at the same provision.
export const provisions = pgTable("provisions", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  frId: text("fr_id").notNull(),
  taskRef: text("task_ref").notNull(),
  checkRef: text("check_ref").notNull(),
  featureTitle: text("feature_title").notNull(),
  callbackUrl: text("callback_url").notNull(),
  requiredRuns: integer("required_runs").notNull().default(3),
  causationId: text("causation_id"),
  // Stamped the first time this provision's linked scenarios go green
  // (issue #263) — the idempotency marker: greenlight.reached fires exactly
  // once per provision, on that transition, not on every subsequent clean run.
  greenAt: timestamp("green_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),

  // one active provision per TasksAI task
}, (table) => ({
  taskRefUnique: uniqueIndex("provisions_task_ref_unique").on(table.taskRef),
}));

export const functionalRequirementsRelations = relations(functionalRequirements, ({ many }) => ({
  suites: many(testSuites),
}));

export const testSuitesRelations = relations(testSuites, ({ one, many }) => ({
  functionalRequirement: one(functionalRequirements, {
    fields: [testSuites.frId],
    references: [functionalRequirements.id],
  }),
  fixtures: many(testFixtures),
}));

export const testFixturesRelations = relations(testFixtures, ({ one, many }) => ({
  suite: one(testSuites, {
    fields: [testFixtures.suiteId],
    references: [testSuites.suiteId],
  }),
  cases: many(testCases),
}));

export const testCasesRelations = relations(testCases, ({ one, many }) => ({
  fixture: one(testFixtures, {
    fields: [testCases.fixtureId],
    references: [testFixtures.fixtureId],
  }),
  results: many(testResults),
}));

export const testResultsRelations = relations(testResults, ({ one }) => ({
  case: one(testCases, {
    fields: [testResults.caseId],
    references: [testCases.caseId],
  }),
}));

export const issuesRelations = relations(issues, ({ one }) => ({
  project: one(projects, {
    fields: [issues.projectId],
    references: [projects.id],
  }),
}));

/**
 * Back-channel logout notices from the ASafariM identity service (#784). When
 * someone signs out at id.asafarim.site (or an admin ends their sessions), the
 * provider POSTs a signed logout token to /api/auth/backchannel-logout. Testora's
 * session is a stateless JWT cookie, so it can't be deleted; instead each notice
 * is kept here and every session check refuses a session it covers:
 *   - with `sid`: that one identity session;
 *   - without `sid`: every session of `sub` that started before `receivedAt`.
 * `jti` is the logout token's id, so a replayed token is refused. Rows older than
 * the longest Testora session are useless and are pruned on insert.
 */
export const authLogoutEvents = pgTable(
  "auth_logout_events",
  {
    jti: text("jti").primaryKey(),
    sub: text("sub"),
    sid: text("sid"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_logout_events_sid_idx").on(t.sid), index("auth_logout_events_sub_idx").on(t.sub)],
);


// ---------------------------------------------------------------------------
// Testora-owned access (P3b, asafarim-os#339). Testora's roles come from these
// tables, never from the identity `roles` claim. Everything keys on the
// validated `(iss, sub)`; nothing here holds an e-mail address. Codes and
// states are kept only as SHA-256 hashes. See src/lib/access/README.md.
// ---------------------------------------------------------------------------

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** A Testora role held by one identity subject. Revoked rows stay (history); only active rows count. */
export const accessGrants = pgTable(
  "access_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    iss: text("iss").notNull(),
    sub: text("sub").notNull(),
    role: text("role").notNull(),
    /** The grant of whoever granted it (an invite's creator); null for the owner-run bootstrap. */
    grantedByGrantId: uuid("granted_by_grant_id"),
    /** `bootstrap` | `invite` | `request` (an admin approved the holder's own request) */
    via: text("via").notNull(),
    /** The invite's free-text label (no personal data), shown to admins so a grant is recognisable without an id. */
    label: text("label"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** Null with a revoked row = the owner-run break-glass CLI. */
    revokedByGrantId: uuid("revoked_by_grant_id"),
    revokeReason: text("revoke_reason"),
  },
  (t) => [
    check("access_grants_role_check", sql`${t.role} IN ('tester', 'admin', 'superadmin')`),
    check("access_grants_via_check", sql`${t.via} IN ('bootstrap', 'invite', 'request')`),
    uniqueIndex("access_grants_active_unique").on(t.iss, t.sub, t.role).where(sql`${t.revokedAt} IS NULL`),
  ],
);

/** A single-use invitation to one role, created by an admin, redeemed by whoever signs in with the code. */
export const accessInvites = pgTable(
  "access_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    role: text("role").notNull(),
    codeHash: bytea("code_hash").notNull(),
    label: text("label").notNull(),
    createdByGrantId: uuid("created_by_grant_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    redeemedGrantId: uuid("redeemed_grant_id"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    check("access_invites_role_check", sql`${t.role} IN ('tester', 'admin', 'superadmin')`),
    uniqueIndex("access_invites_code_hash_unique").on(t.codeHash),
  ],
);

/**
 * A signed-in person asking for a role (only `tester` for now), so "ask an admin" has a place to happen. An admin
 * approves (which inserts a grant with `via = 'request'`) or denies it. The label is chosen by the requester so admins
 * can recognise them; like invite labels it is short and never an e-mail address. One open request per subject.
 */
export const accessRequests = pgTable(
  "access_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    iss: text("iss").notNull(),
    sub: text("sub").notNull(),
    role: text("role").notNull(),
    label: text("label").notNull(),
    /** `open` | `approved` | `denied` | `withdrawn` */
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** The admin grant that approved or denied it; null while open or when the requester withdrew it. */
    decidedByGrantId: uuid("decided_by_grant_id"),
    /** The grant an approval created; null when the person already held the role. */
    grantId: uuid("grant_id"),
  },
  (t) => [
    check("access_requests_role_check", sql`${t.role} IN ('tester')`),
    check("access_requests_status_check", sql`${t.status} IN ('open', 'approved', 'denied', 'withdrawn')`),
    uniqueIndex("access_requests_open_unique").on(t.iss, t.sub, t.role).where(sql`${t.status} = 'open'`),
    index("access_requests_status_idx").on(t.status, t.createdAt),
  ],
);

/** The owner-run first-admin bootstrap: one code at a time, valid only while no admin exists. */
export const bootstrapCodes = pgTable(
  "bootstrap_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codeHash: bytea("code_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("bootstrap_codes_code_hash_unique").on(t.codeHash)],
);

/** A Hub-era platform user id proven (one-time, authenticated) to belong to `(iss, sub)`. Ownership is read, never rewritten. */
export const legacyLinks = pgTable(
  "legacy_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    iss: text("iss").notNull(),
    sub: text("sub").notNull(),
    legacyPlatformId: text("legacy_platform_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** Null with a revoked row = the subject unlinked it themselves. */
    revokedByGrantId: uuid("revoked_by_grant_id"),
  },
  (t) => [
    uniqueIndex("legacy_links_subject_active_unique").on(t.iss, t.sub).where(sql`${t.revokedAt} IS NULL`),
    uniqueIndex("legacy_links_legacy_active_unique").on(t.legacyPlatformId).where(sql`${t.revokedAt} IS NULL`),
  ],
);

/** A link in progress: bound to one Testora session; the PKCE verifier never leaves the server. Single use, 10 min. */
export const linkChallenges = pgTable(
  "link_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    stateHash: bytea("state_hash").notNull(),
    codeVerifier: text("code_verifier").notNull(),
    iss: text("iss").notNull(),
    sub: text("sub").notNull(),
    sidHash: bytea("sid_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("link_challenges_state_hash_unique").on(t.stateHash)],
);

/**
 * Append-only access audit. Rows reference grants and links by their row id only: no `sub`, platform id, code,
 * token or e-mail address is ever written here. `code` is a reason code (e.g. `inviter_without_authority`).
 */
export const accessAudit = pgTable(
  "access_audit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    event: text("event").notNull(),
    grantId: uuid("grant_id"),
    linkId: uuid("link_id"),
    actorGrantId: uuid("actor_grant_id"),
    code: text("code"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("access_audit_at_idx").on(t.at)],
);

/**
 * Which one-time system e-mails (lib/system-email) went out, so each goes out once: the request that inserts the row
 * sends, every other one does nothing. `recipient` is the app-auth account id, never an address.
 */
export const systemEmailSends = pgTable(
  "system_email_sends",
  {
    kind: text("kind").notNull(),
    recipient: text("recipient").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.recipient] })],
);
