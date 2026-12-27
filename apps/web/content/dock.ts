/** The categories of the app dock, from the app directory in ./apps. */
import type { DockGroup } from "@asafarim/app-dock";
import { HOME_APPS, OWN_DOMAIN_APPS, PLATFORM_APPS, type HomeApp } from "./apps";

const group = (id: string, label: string, apps: readonly HomeApp[]): DockGroup => ({
  id,
  label,
  apps: apps.map(({ key, name, href, icon }) => ({ id: key, name, href, icon })),
});

export function dockGroups(t: (key: string) => string): DockGroup[] {
  return [
    group("subdomains", t("web.dock.subdomains"), PLATFORM_APPS.filter((a) => !a.android)),
    group("own-domains", t("web.dock.ownDomains"), OWN_DOMAIN_APPS.filter((a) => !a.android)),
    group("android", t("web.dock.android"), HOME_APPS.filter((a) => a.android)),
  ];
}
