import type { ReactNode } from "react";
import Link from "next/link";
import { getAppSwitcherApps } from "@asafarim/auth";
import { auth, authMode, signInHref, signOutEverywhere } from "@/lib/auth";
import {
  AppSwitcher,
  BrandWordmark,
  Button,
  ButtonLink,
  LogoMark,
  MenuOutsideClick,
  UserMenu,
  getPlatformLinks,
  toAppSwitcherLinks,
} from "@asafarim/ui";
import { ThemeToggle } from "@asafarim/theme-toggle";

/**
 * The shared platform header — same brand mark, app-switcher and user-menu
 * dropdowns used across web/hub/showcase/admin, so testora reads as part of
 * the ASafariM platform. Server component: reads the session directly (lib/auth) and
 * signs out via a server action. testora keeps its own tool sidebar below this.
 *
 * `nav` is left empty by default — the signed-in (app) layout already has
 * SidebarNav for navigation, so filling this slot there would just duplicate
 * links. The marketing layout passes its own TopNav for visitors who land
 * without an active tool sidebar.
 */
export async function PlatformHeader({ nav }: { nav?: ReactNode } = {}) {
  const session = await auth();
  const links = getPlatformLinks();
  // Testora's own sign-in route: on testora.cloud it signs in through the ASafariM account and stays there (#784).
  const signInUrl = signInHref("/");

  return (
    <>
    <MenuOutsideClick />
    <header className="ui-shell__header">
      <Link href="/" className="ui-shell__brand">
        <LogoMark accent />
        <BrandWordmark product="Testora" />
      </Link>
      <div className="ui-shell__nav">{nav}</div>
      <div className="ui-shell__actions">
        <ThemeToggle />
        <AppSwitcher
          links={toAppSwitcherLinks(
            getAppSwitcherApps("testora", {
              roles: session?.user?.roles ?? [],
              authenticated: Boolean(session?.user),
            }),
            links
          )}
        />
        {session?.user ? (
          <UserMenu
            name={session.user.name}
            email={session.user.email}
            image={session.user.image}
            roles={session.user.roles}
            // Testora's own accounts (app-auth) have no Hub profile: the account page is on this origin.
            profileHref={authMode.kind === "app-auth" ? "/settings/account" : `${links.hub}/profile`}
          >
            <form
              action={async () => {
                "use server";
                await signOutEverywhere();
              }}
            >
              <Button type="submit" variant="secondary" size="sm">
                Sign out
              </Button>
            </form>
          </UserMenu>
        ) : (
          <ButtonLink href={signInUrl} size="sm">
            Sign in
          </ButtonLink>
        )}
      </div>
    </header>
    </>
  );
}
