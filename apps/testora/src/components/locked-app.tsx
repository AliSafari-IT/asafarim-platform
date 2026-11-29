"use client";

import { LogIn, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";


/**
 * Shown in place of a private app's data when the viewer is not signed in.
 * Access is managed by the platform SSO — signing in through the ASafariM
 * identity (any active user) unlocks every private app at once.
 */
export function LockedApp({ name }: { projectId: string; name: string }) {
  function signIn() {
    // Testora's own sign-in route (#784), back to this page afterwards.
    const here = `${window.location.pathname}${window.location.search}`;
    window.location.href = `/sign-in?callbackUrl=${encodeURIComponent(here)}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="mx-auto mt-10 w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-amber-400" />
            “{name}” is private
          </CardTitle>
          <CardDescription>
            Sign in with your ASafariM account to view this app&apos;s requirements, suites,
            fixtures, cases and results. One sign-in covers every private app across the platform.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Button onClick={signIn}>
            <LogIn className="h-4 w-4" />
            Sign in
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
