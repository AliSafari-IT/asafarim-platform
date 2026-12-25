import type { ReactNode } from "react";
import { BrandWordmark, LogoMark, type ProductName } from "./Brand";
import { MenuOutsideClick } from "./MenuOutsideClick";

export interface AppShellProps {
  /** Product suffix in the brand chip (Hub, Admin, ...). */
  product: ProductName;
  /** Replaces the logo and wordmark inside the home link, for a site whose
   *  identity isn't the ASafariM name (the asafarim.com portfolio). */
  brand?: ReactNode;
  /** Top navigation, usually a <TopNav />. */
  nav?: ReactNode;
  /** Header actions: <AppSwitcher />, <UserMenu />, or a sign-in button. */
  user?: ReactNode;
  /** Optional sidebar, usually a <SideNav />. */
  sideNav?: ReactNode;
  /** Extra footer content (left side gets the identity line). */
  footer?: ReactNode;
  /** The identity line's text after "ASafariM Digital —", for localization.
   *  Defaults to "practical apps, built with care." */
  tagline?: string;
  /** Replaces the footer's last line ("asafarim-platform · <year>"), e.g.
   *  to name the app and a date. */
  footerMeta?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  product,
  brand,
  nav,
  user,
  sideNav,
  footer,
  tagline = "practical apps, built with care.",
  footerMeta,
  children,
}: AppShellProps) {
  return (
    <div className="ui-shell">
      <MenuOutsideClick />
      <header className="ui-shell__header">
        <a href="/" className="ui-shell__brand">
          {brand ?? (
            <>
              <LogoMark accent />
              <BrandWordmark product={product} />
            </>
          )}
        </a>
        <div className="ui-shell__nav">{nav}</div>
        {user ? <div className="ui-shell__actions">{user}</div> : null}
      </header>
      <div className="ui-shell__body">
        {sideNav ? <aside className="ui-shell__side">{sideNav}</aside> : null}
        <main className="ui-shell__main">{children}</main>
      </div>
      <footer className="ui-shell__footer">
        <span>
          <strong>ASafariM Digital</strong> — {tagline}
        </span>
        {footer}
        <span className="ui-shell__footer-meta">
          {footerMeta ?? <>asafarim-platform · {new Date().getFullYear()}</>}
        </span>
      </footer>
    </div>
  );
}
