import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ROLES, requireRole } from "@asafarim/auth";
import {
  Alert,
  Badge,
  ButtonLink,
  EmptyState,
  Metric,
  PageHeader,
  Section,
} from "@asafarim/ui";
import {
  HealthBadge,
  aiHint,
  usd,
} from "../../../../lib/control-station/cells";
import type { SummaryResult } from "../../../../lib/control-station/probe";
import { attentionFor } from "../../../../lib/control-station/view";
import { loadStationApp } from "../../../../lib/server/control-station";

export const metadata: Metadata = { title: "App" };
export const dynamic = "force-dynamic";

function notConnected(
  summary: Exclude<SummaryResult, { state: "ok" }>
): string {
  switch (summary.state) {
    case "not_built":
      return "This app does not report its totals yet.";
    case "no_key":
      return `This app can report its totals, but the console has no key for it. Set ${summary.variable} here and in the app, with the same value.`;
    case "failed":
      return `This app's totals could not be read: it ${summary.problem}.`;
  }
}

export default async function StationAppPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  await requireRole([ROLES.SUPERADMIN]);
  const status = await loadStationApp((await params).key);
  if (!status) notFound();

  const { app, health, summary, users, ai } = status;
  const attention = attentionFor(status);
  const report = summary.state === "ok" ? summary.summary : null;

  return (
    <>
      <PageHeader
        kicker="Control station"
        kickerIndex={app.glyph}
        title={app.name}
        description={new URL(app.url).host}
        actions={
          <span
            style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}
          >
            <ButtonLink href="/" variant="ghost" size="sm">
              All apps
            </ButtonLink>
            {app.adminPath ? (
              <ButtonLink
                href={new URL(app.adminPath, app.url).href}
                variant="primary"
                size="sm"
                newTab
              >
                Open its admin
              </ButtonLink>
            ) : (
              <ButtonLink href={app.url} variant="ghost" size="sm" newTab>
                Open the app
              </ButtonLink>
            )}
          </span>
        }
      />

      <p
        style={{
          display: "flex",
          gap: "var(--space-3)",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <HealthBadge health={health} />
        <span className="u-muted">
          {[
            health.problem,
            health.latencyMs === null ? null : `${health.latencyMs} ms`,
            report?.version ? `version ${report.version}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </p>

      {summary.state !== "ok" ? (
        <Alert tone={summary.state === "failed" ? "warning" : "info"}>
          {notConnected(summary)}
        </Alert>
      ) : null}

      <Section kicker="Needs attention" kickerIndex="01">
        {attention.length === 0 ? (
          <p className="u-muted">Nothing reported.</p>
        ) : (
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "grid",
              gap: "var(--space-2)",
            }}
          >
            {attention.map((item) => (
              <li key={item.id}>
                <Badge tone={item.severity}>
                  {item.severity === "danger" ? "urgent" : "check"}
                </Badge>{" "}
                {item.text}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section kicker="Totals" kickerIndex="02">
        {!users && !report && typeof ai !== "object" ? (
          <EmptyState
            glyph="[ ]"
            title="No totals yet"
            description="Only this app's health is known."
          />
        ) : (
          <div className="ui-grid ui-grid--metrics">
            {users ? (
              <>
                <Metric
                  label="Users"
                  value={users.total.toLocaleString("en")}
                  hint={
                    app.key === "hub"
                      ? "accounts of the shared sign-in"
                      : `${users.newLast7Days} new in 7 days`
                  }
                />
                <Metric
                  label="Active, 7 days"
                  value={users.activeLast7Days?.toLocaleString("en") ?? "—"}
                  hint={
                    users.activeLast7Days === null ? "not measured" : undefined
                  }
                />
              </>
            ) : null}
            <Metric
              label="AI cost, this month"
              value={typeof ai === "object" ? usd(ai.micros) : "—"}
              hint={aiHint(ai)}
            />
            {report?.metrics.map((metric) => (
              <Metric
                key={metric.key}
                label={metric.label}
                value={metric.value.toLocaleString("en")}
              />
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
