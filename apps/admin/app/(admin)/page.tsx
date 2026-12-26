import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROLES, hasRole, requireRole } from "@asafarim/auth";
import {
  Badge,
  ButtonLink,
  DataTable,
  EmptyState,
  Metric,
  PageHeader,
  Section,
  type ColumnDef,
} from "@asafarim/ui";
import { HealthBadge, aiHint, usd } from "../../lib/control-station/cells";
import {
  attentionList,
  totals,
  type AppStatus,
  type AttentionItem,
} from "../../lib/control-station/view";
import { loadStation } from "../../lib/server/control-station";

export const metadata: Metadata = { title: "Control station" };
/** Asks every app on each load. */
export const dynamic = "force-dynamic";

/** Every other route of the console refuses with /denied. This one is where signing in lands, so admins move on. */
async function requireSuperadmin() {
  const session = await requireRole([ROLES.ADMIN]);
  if (!hasRole(session, ROLES.SUPERADMIN)) redirect("/system");
}

const attentionColumns: ColumnDef<AttentionItem>[] = [
  {
    id: "severity",
    header: "Level",
    render: (item) => (
      <Badge tone={item.severity}>
        {item.severity === "danger" ? "urgent" : "check"}
      </Badge>
    ),
  },
  {
    id: "app",
    header: "App",
    render: (item) => (
      <a href={`/apps/${item.appKey}`} className="ui-table__link">
        {item.app}
      </a>
    ),
  },
  { id: "text", header: "What", render: (item) => item.text },
];

const none = <span className="u-muted">—</span>;

const appColumns: ColumnDef<AppStatus>[] = [
  {
    id: "app",
    header: "App",
    render: ({ app }) => (
      <span className="ui-table__primary">
        <a href={`/apps/${app.key}`} className="ui-table__link">
          {app.name}
        </a>
        <span className="ui-table__sub">{new URL(app.url).host}</span>
      </span>
    ),
  },
  {
    id: "health",
    header: "Health",
    render: ({ health }) => <HealthBadge health={health} />,
  },
  {
    id: "users",
    header: "Users",
    mono: true,
    align: "right",
    render: ({ users }) => (users ? users.total.toLocaleString("en") : none),
  },
  {
    id: "new",
    header: "New, 7 days",
    mono: true,
    align: "right",
    render: ({ users }) =>
      users ? users.newLast7Days.toLocaleString("en") : none,
  },
  {
    id: "active",
    header: "Active, 7 days",
    mono: true,
    align: "right",
    render: ({ users }) => users?.activeLast7Days?.toLocaleString("en") ?? none,
  },
  {
    id: "ai",
    header: "AI cost, this month",
    align: "right",
    render: ({ ai }) =>
      typeof ai === "object" ? (
        <span className="ui-table__primary">
          {usd(ai.micros)}
          <span className="ui-table__sub">{aiHint(ai)}</span>
        </span>
      ) : (
        <span className="u-muted">{ai === "none" ? "no AI" : "—"}</span>
      ),
  },
  {
    id: "totals",
    header: "Totals",
    render: ({ summary }) => {
      if (summary.state === "ok")
        return <Badge tone="success">connected</Badge>;
      if (summary.state === "failed")
        return <Badge tone="warning">failed</Badge>;
      return (
        <Badge tone="neutral">
          {summary.state === "no_key" ? "key missing" : "not connected"}
        </Badge>
      );
    },
  },
];

export default async function ControlStationPage() {
  await requireSuperadmin();
  const statuses = await loadStation();
  const attention = attentionList(statuses);
  const sum = totals(statuses);

  return (
    <>
      <PageHeader
        kicker="Control station"
        kickerIndex="SYS"
        title="Overview"
        description="All your apps in one place. Only totals come here; the people of an app are in that app's own admin area."
      />

      <div className="ui-grid ui-grid--metrics">
        <Metric
          label="Apps up"
          value={`${sum.up} / ${sum.watched}`}
          hint="checked just now"
        />
        <Metric
          label="Needs attention"
          value={attention.length}
          hint={attention.length ? "listed below" : "nothing"}
        />
        <Metric
          label="Accounts"
          value={sum.reportingUsers ? sum.accounts.toLocaleString("en") : "—"}
          hint={`from ${sum.reportingUsers} of ${sum.watched} apps, ${sum.newLast7Days} new in 7 days`}
        />
        <Metric
          label="AI cost, this month"
          value={sum.reportingAi ? usd(sum.aiMicros) : "—"}
          hint={`known spend of ${sum.reportingAi} apps`}
        />
      </div>

      <Section kicker="Needs attention" kickerIndex="01">
        {attention.length === 0 ? (
          <EmptyState
            glyph="[ok]"
            title="Nothing needs you"
            description="Every app that could be asked is fine."
          />
        ) : (
          <DataTable
            columns={attentionColumns}
            rows={attention}
            getRowKey={(item) => item.id}
            caption="Problems that need attention"
          />
        )}
      </Section>

      <Section kicker="Apps" kickerIndex="02">
        <DataTable
          columns={appColumns}
          rows={statuses}
          getRowKey={({ app }) => app.key}
          caption="Your apps: health, users and AI cost"
          stack="wide"
        />
        <p
          className="u-muted"
          style={{ fontSize: "var(--text-sm)", marginTop: "var(--space-3)" }}
        >
          Someone with an account in two apps counts twice. Apps that still use
          the shared sign-in are counted under Hub. A dash means that the app
          does not report it yet.
        </p>
        <ButtonLink href="/system" variant="ghost" size="sm">
          Database, access rules and worker queues
        </ButtonLink>
      </Section>
    </>
  );
}
