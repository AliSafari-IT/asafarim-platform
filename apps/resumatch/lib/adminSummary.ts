import {
  ADMIN_SUMMARY_SCHEMA,
  type AdminSummary,
} from "@asafarim/admin-summary";
import { version } from "../package.json";
import { getJobmatchDb } from "./db/client";
import { buildHealthPayload } from "./health";
import {
  globalMonthlyBudgetUsd,
  globalMonthUsd,
  monthStart,
} from "./tailoring/ai/quota";

/**
 * ResuMatch's totals for the admin control station. Counts only: no workspace id, user id or text leaves this module.
 */

const DAY_MS = 86_400_000;
const toMicros = (usd: number) =>
  String(Math.max(0, Math.round(usd * 1_000_000)));

/** Audit events that ResuMatch or an operator writes, so they don't show that a person was active. */
const NOT_BY_THE_PERSON = [
  "workspace.ai_budget.set",
  "document.retention.expired",
  "personalization.retention.expired",
];

export async function buildAdminSummary(
  now = new Date()
): Promise<AdminSummary> {
  const db = getJobmatchDb();
  const day = { gte: new Date(now.getTime() - DAY_MS) };
  const week = { gte: new Date(now.getTime() - 7 * DAY_MS) };

  const [
    total,
    newLast7Days,
    active,
    monthUsd,
    budgetUsd,
    unpricedCalls,
    failedCalls,
    refusedCalls,
    resumes,
    letters,
    applications,
    health,
  ] = await Promise.all([
    db.workspace.count(),
    db.workspace.count({ where: { createdAt: week } }),
    db.auditEvent.groupBy({
      by: ["workspaceId"],
      where: {
        createdAt: week,
        workspaceId: { not: null },
        action: { notIn: NOT_BY_THE_PERSON },
      },
    }),
    globalMonthUsd(now),
    globalMonthlyBudgetUsd(),
    db.aiCostEvent.count({
      where: {
        occurredAt: { gte: monthStart(now) },
        entryType: "usage",
        fixture: false,
        actualCostMicros: null,
        estimatedCostMicros: null,
      },
    }),
    db.aiCallOutcome.count({
      where: {
        createdAt: day,
        outcome: { notIn: ["success", "budget_refused"] },
      },
    }),
    db.aiCallOutcome.count({
      where: { createdAt: day, outcome: "budget_refused" },
    }),
    db.tailoredResume.count({ where: { createdAt: week } }),
    db.coverLetter.count({ where: { createdAt: week } }),
    db.application.count({ where: { createdAt: week } }),
    buildHealthPayload(now),
  ]);

  const attention: AdminSummary["attention"] = [
    {
      key: "ai_calls.failed",
      label: "Failed AI calls, 24 hours",
      count: failedCalls,
      severity: "warning",
    },
    {
      key: "ai_calls.refused",
      label: "AI calls refused by a budget, 24 hours",
      count: refusedCalls,
      severity: "warning",
    },
    {
      key: "scanner.unreachable",
      label: "Virus scanner unreachable: uploads are held back",
      count: health.scanner.configured && !health.scanner.reachable ? 1 : 0,
      severity: "danger",
    },
    {
      key: "config.warnings",
      label: "Configuration warnings",
      count: health.warnings.length,
      severity: "warning",
    },
  ];

  return {
    schema: ADMIN_SUMMARY_SCHEMA,
    app: "resumatch",
    version,
    generatedAt: now.toISOString(),
    users: { total, newLast7Days, activeLast7Days: active.length },
    ai: {
      monthMicros: toMicros(monthUsd),
      unpricedCalls,
      budgetMicros: budgetUsd === null ? null : toMicros(budgetUsd),
    },
    attention: attention.filter((item) => item.count > 0),
    metrics: [
      { key: "resumes", label: "Tailored CVs, 7 days", value: resumes },
      { key: "cover_letters", label: "Cover letters, 7 days", value: letters },
      {
        key: "applications",
        label: "Applications added, 7 days",
        value: applications,
      },
    ],
  };
}
