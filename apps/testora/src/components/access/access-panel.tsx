"use client";

/**
 * Testora access (P3b): your roles, ask an admin for the Tester role, redeem an invite, link an earlier ASafariM
 * account, and for admins the role requests, grants, invites and audit. Everything comes from /api/access; nothing here shows a subject, platform id or e-mail address.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Role = "tester" | "admin" | "superadmin";

interface RoleRequest {
  id: string;
  role: Role;
  label: string;
  status: "open" | "approved" | "denied" | "withdrawn";
  createdAt: string;
  decidedAt: string | null;
}

interface Overview {
  roles: Role[];
  adminExists: boolean;
  request?: RoleRequest | null;
  requests?: RoleRequest[];
  link: { enabled: boolean; linked: boolean; since: string | null };
  grants?: {
    id: string;
    role: Role;
    via: string;
    label: string | null;
    createdAt: string;
    revokedAt: string | null;
    revokeReason: string | null;
    mine: boolean;
  }[];
  invites?: { id: string; role: Role; label: string; createdAt: string; expiresAt: string; status: string }[];
  audit?: { id: string; event: string; code: string | null; at: string }[];
  links?: { id: string; createdAt: string; revokedAt: string | null }[];
}

const REASONS = [
  ["role_change", "Role change"],
  ["left", "No longer on the team"],
  ["compromised", "Account may be compromised"],
  ["other", "Other"],
] as const;

async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "");

function Confirm({
  open,
  title,
  description,
  confirmLabel,
  busy,
  error,
  onCancel,
  onConfirm,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        {error ? <p className="text-sm text-red-500">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AccessPanel({
  section,
  ownAccounts = false,
}: {
  section: "access" | "account";
  /** Testora's own accounts (app-auth): no ASafariM account behind them, so no earlier account to link. */
  ownAccounts?: boolean;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [requestLabel, setRequestLabel] = useState("");
  const [newInvite, setNewInvite] = useState<{ role: Role; label: string }>({ role: "tester", label: "" });
  const [shownCode, setShownCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<
    | { kind: "grant"; id: string; role: Role }
    | { kind: "invite"; id: string }
    | { kind: "link"; id: string }
    | { kind: "unlink" }
    | { kind: "deny-request"; id: string; label: string }
    | null
  >(null);
  const [reason, setReason] = useState<string>("role_change");
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/access", { cache: "no-store" });
    if (res.status === 404) {
      setLoadError("Access is managed here only when Testora signs in through ASafariM identity.");
      return;
    }
    if (!res.ok) {
      setLoadError(res.status === 503 ? "Can't check your session right now. Try again in a moment." : "Sign in first.");
      return;
    }
    setLoadError(null);
    setData((await res.json()) as Overview);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(url: string, method: string, body: unknown, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      const r = await send(url, method, body);
      setMessage(r.ok ? success : String(r.data.error ?? "Refused."));
      if (r.ok) await load();
      return r;
    } finally {
      setBusy(false);
    }
  }

  async function confirmPending() {
    if (!pending) return;
    setBusy(true);
    setConfirmError(null);
    try {
      const r =
        pending.kind === "grant"
          ? await send(`/api/access/grants/${pending.id}`, "DELETE", { reason })
          : pending.kind === "invite"
            ? await send(`/api/access/invites/${pending.id}`, "DELETE")
            : pending.kind === "link"
              ? await send(`/api/access/links/${pending.id}`, "DELETE")
              : pending.kind === "deny-request"
                ? await send(`/api/access/requests/${pending.id}`, "POST", { decision: "deny" })
                : await send("/api/access/link", "DELETE");
      if (!r.ok) {
        setConfirmError(String(r.data.error ?? "Refused."));
        return;
      }
      setMessage(pending.kind === "deny-request" ? "Request declined." : "Done. It takes effect within a minute.");
      setPending(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <p className="text-sm text-muted-foreground">{loadError}</p>;
  if (!data) return <Loader2 className="h-5 w-5 animate-spin" />;

  const isSuper = data.roles.includes("superadmin");
  const isAdmin = isSuper || data.roles.includes("admin");
  const myRequest = data.request ?? null;
  const openRequests = (data.requests ?? []).filter((r) => r.status === "open");
  const decidedRequests = (data.requests ?? []).filter((r) => r.status !== "open").slice(0, 20);

  return (
    <div className="flex flex-col gap-6">
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Your Testora roles</CardTitle>
          <CardDescription>
            {ownAccounts
              ? "Testora decides its own roles. A new account has none until an admin grants one."
              : "Testora decides its own roles. Your ASafariM account role does not give you a Testora role."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {data.roles.length ? (
            data.roles.map((r) => (
              <Badge key={r} data-testid="my-role">
                {r}
              </Badge>
            ))
          ) : (
            <span className="text-sm text-muted-foreground" data-testid="no-role">
              Member (read only). Request the Tester role below to run tests.
            </span>
          )}
          {!data.adminExists ? (
            <Link className="text-sm underline" href="/settings/access/bootstrap">
              Set up the first admin
            </Link>
          ) : null}
        </CardContent>
      </Card>

      {data.roles.length === 0 ? (
        <Card id="request-tester">
          <CardHeader>
            <CardTitle>Request the Tester role</CardTitle>
            <CardDescription>
              Testers can run tests and report issues. Your request goes to Testora&apos;s admins, who approve or decline
              it here. Give a name they will recognise (no e-mail address).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {myRequest?.status === "open" ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm" data-testid="request-status">
                  Waiting for an admin since {when(myRequest.createdAt)} (as “{myRequest.label}”).
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void act("/api/access/requests", "DELETE", {}, "Request withdrawn.")}
                >
                  Withdraw
                </Button>
              </div>
            ) : !data.adminExists ? (
              <span className="text-sm text-muted-foreground" data-testid="request-status">
                Testora has no admin yet, so there is nobody to approve a request.
              </span>
            ) : (
              <>
                {myRequest?.status === "denied" ? (
                  <span className="text-sm text-muted-foreground" data-testid="request-status">
                    An admin declined your last request ({when(myRequest.decidedAt)}). You can ask again a day later.
                  </span>
                ) : null}
                <form
                  className="flex flex-col gap-2 sm:flex-row"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const r = await act(
                      "/api/access/requests",
                      "POST",
                      { label: requestLabel },
                      "Request sent. An admin will review it; once approved, Tester works within a minute.",
                    );
                    if (r.ok) setRequestLabel("");
                  }}
                >
                  <Label htmlFor="request-label" className="sr-only">
                    Your name
                  </Label>
                  <Input
                    id="request-label"
                    maxLength={60}
                    value={requestLabel}
                    onChange={(e) => setRequestLabel(e.target.value)}
                    placeholder="Your name, e.g. Dana (QA team)"
                  />
                  <Button type="submit" disabled={busy || !requestLabel.trim()} data-testid="request-tester">
                    Request Tester role
                  </Button>
                </form>
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {section === "access" ? (
        <Card>
          <CardHeader>
            <CardTitle>Redeem an invite</CardTitle>
            <CardDescription>Paste the code an admin gave you. It works once.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await act("/api/access/invites/redeem", "POST", { code: inviteCode }, "Invite redeemed. Your role works within a minute.");
                if (r.ok) setInviteCode("");
              }}
            >
              <Label htmlFor="invite-code" className="sr-only">
                Invite code
              </Label>
              <Input
                id="invite-code"
                autoComplete="off"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Invite code"
              />
              <Button type="submit" disabled={busy || !inviteCode.trim()}>
                Redeem
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {section === "account" && !ownAccounts ? (
        <Card>
          <CardHeader>
            <CardTitle>Earlier ASafariM account</CardTitle>
            <CardDescription>
              Runs and apps you created before Testora moved to its own sign-in are stored under your earlier ASafariM
              account. Link it to see them as yours again. You confirm it by signing in to that account at Hub.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            {data.link.linked ? (
              <>
                <span className="text-sm" data-testid="link-status">
                  Linked since {when(data.link.since)}
                </span>
                <Button variant="outline" onClick={() => setPending({ kind: "unlink" })}>
                  Unlink
                </Button>
              </>
            ) : data.link.enabled ? (
              <Button
                disabled={busy}
                onClick={async () => {
                  const r = await act("/api/access/link/start", "POST", {}, "Opening Hub…");
                  if (r.ok && typeof r.data.url === "string") window.location.assign(r.data.url);
                }}
              >
                Link my earlier ASafariM account
              </Button>
            ) : (
              <span className="text-sm text-muted-foreground" data-testid="link-status">
                Not available yet.
              </span>
            )}
          </CardContent>
        </Card>
      ) : null}

      {section === "access" && isAdmin ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Role requests {openRequests.length ? <Badge className="ml-1">{openRequests.length}</Badge> : null}</CardTitle>
              <CardDescription>
                People asking for the Tester role. Approving grants it at once (it works within a minute); declining
                lets them ask again a day later.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {openRequests.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="no-requests">
                  No requests waiting.
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-border text-sm">
                  {openRequests.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 py-2" data-testid="role-request">
                      <Badge>{r.role}</Badge>
                      <span>{r.label}</span>
                      <span className="text-muted-foreground">asked {when(r.createdAt)}</span>
                      <span className="ml-auto flex gap-2">
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void act(
                              `/api/access/requests/${r.id}`,
                              "POST",
                              { decision: "approve" },
                              `Approved. “${r.label}” can run tests within a minute.`,
                            )
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setConfirmError(null);
                            setPending({ kind: "deny-request", id: r.id, label: r.label });
                          }}
                        >
                          Decline
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {decidedRequests.length ? (
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Recent decisions</summary>
                  <ul className="mt-2 flex flex-col text-xs">
                    {decidedRequests.map((r) => (
                      <li key={r.id} className="flex gap-3 py-1">
                        <span className="text-muted-foreground">{when(r.decidedAt)}</span>
                        <span>{r.label}</span>
                        <span className="text-muted-foreground">{r.status}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Invite someone</CardTitle>
              <CardDescription>
                {isSuper ? "Superadmins can invite any role." : "Admins can invite testers."} The code is shown once and
                works for 72 hours. Give it to the person directly. Use a label without personal data.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <form
                className="flex flex-col gap-2 sm:flex-row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await act("/api/access/invites", "POST", newInvite, "Invite created.");
                  if (r.ok && typeof r.data.code === "string") {
                    setShownCode(r.data.code);
                    setNewInvite({ ...newInvite, label: "" });
                  }
                }}
              >
                <Label htmlFor="invite-role" className="sr-only">
                  Role
                </Label>
                <select
                  id="invite-role"
                  className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                  value={newInvite.role}
                  onChange={(e) => setNewInvite({ ...newInvite, role: e.target.value as Role })}
                >
                  <option value="tester">tester</option>
                  {isSuper ? <option value="admin">admin</option> : null}
                  {isSuper ? <option value="superadmin">superadmin</option> : null}
                </select>
                <Label htmlFor="invite-label" className="sr-only">
                  Label
                </Label>
                <Input
                  id="invite-label"
                  maxLength={60}
                  value={newInvite.label}
                  onChange={(e) => setNewInvite({ ...newInvite, label: e.target.value })}
                  placeholder="Label, e.g. QA contractor 2"
                />
                <Button type="submit" disabled={busy || !newInvite.label.trim()}>
                  Create invite
                </Button>
              </form>
              {shownCode ? (
                <div className="rounded-md border border-border p-3 text-sm">
                  <p className="mb-1 font-medium">Invite code (shown once):</p>
                  <code className="break-all" data-testid="invite-code">
                    {shownCode}
                  </code>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Grants</CardTitle>
              <CardDescription>Revoking takes effect within a minute.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col divide-y divide-border text-sm">
                {(data.grants ?? []).map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-2 py-2">
                    <Badge>{g.role}</Badge>
                    <span>{g.label ?? g.via}</span>
                    {g.mine ? <span className="text-muted-foreground">(you)</span> : null}
                    <span className="text-muted-foreground">{when(g.createdAt)}</span>
                    {g.revokedAt ? (
                      <span className="text-muted-foreground">revoked {when(g.revokedAt)}</span>
                    ) : (isSuper || g.role === "tester") ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="ml-auto"
                        onClick={() => {
                          setConfirmError(null);
                          setPending({ kind: "grant", id: g.id, role: g.role });
                        }}
                      >
                        Revoke
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Invites</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col divide-y divide-border text-sm">
                {(data.invites ?? []).map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
                    <Badge>{i.role}</Badge>
                    <span>{i.label}</span>
                    <span className="text-muted-foreground">{i.status}</span>
                    <span className="text-muted-foreground">expires {when(i.expiresAt)}</span>
                    {i.status === "open" && (isSuper || i.role === "tester") ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="ml-auto"
                        onClick={() => {
                          setConfirmError(null);
                          setPending({ kind: "invite", id: i.id });
                        }}
                      >
                        Withdraw
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {isSuper ? (
            <Card>
              <CardHeader>
                <CardTitle>Account links</CardTitle>
                <CardDescription>Revoke a link made by mistake. Ownership of earlier runs stops at once.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col divide-y divide-border text-sm">
                  {(data.links ?? []).map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
                      <span>Linked {when(l.createdAt)}</span>
                      {l.revokedAt ? (
                        <span className="text-muted-foreground">revoked {when(l.revokedAt)}</span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                          onClick={() => {
                            setConfirmError(null);
                            setPending({ kind: "link", id: l.id });
                          }}
                        >
                          Revoke
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Audit</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col text-xs">
                {(data.audit ?? []).map((a) => (
                  <li key={a.id} className="flex gap-3 py-1">
                    <span className="text-muted-foreground">{when(a.at)}</span>
                    <span>{a.event}</span>
                    {a.code ? <span className="text-muted-foreground">{a.code}</span> : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      ) : null}

      <Confirm
        open={pending !== null}
        title={
          pending?.kind === "deny-request"
            ? `Decline the request from “${pending.label}”?`
            : pending?.kind === "grant"
            ? `Revoke this ${pending.role} grant?`
            : pending?.kind === "invite"
              ? "Withdraw this invite?"
              : pending?.kind === "link"
                ? "Revoke this account link?"
                : "Unlink your earlier account?"
        }
        description={
          pending?.kind === "deny-request"
            ? "They stay read-only and can ask again a day later."
            : pending?.kind === "unlink" || pending?.kind === "link"
            ? "Runs and apps from the earlier account stop counting as this person's. Linking again needs a new Hub sign-in."
            : "This takes effect within a minute."
        }
        confirmLabel={
          pending?.kind === "invite"
            ? "Withdraw"
            : pending?.kind === "unlink"
              ? "Unlink"
              : pending?.kind === "deny-request"
                ? "Decline"
                : "Revoke"
        }
        busy={busy}
        error={confirmError}
        onCancel={() => setPending(null)}
        onConfirm={confirmPending}
      >
        {pending?.kind === "grant" ? (
          <div className="flex flex-col gap-1">
            <Label htmlFor="revoke-reason">Reason</Label>
            <select
              id="revoke-reason"
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REASONS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </Confirm>
    </div>
  );
}

export function BootstrapForm() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  return (
    <form
      className="flex max-w-xl flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const r = await send("/api/access/bootstrap", "POST", { code });
          setMessage(r.ok ? "You are Testora's superadmin. It takes effect within a minute." : String(r.data.error ?? "Refused."));
          setDone(r.ok);
          if (r.ok) setCode("");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Label htmlFor="bootstrap-code">Bootstrap code</Label>
      <Input id="bootstrap-code" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
      <Button type="submit" disabled={busy || done || !code.trim()}>
        Become superadmin
      </Button>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}
