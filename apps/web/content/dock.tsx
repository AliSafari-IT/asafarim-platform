/** The categories of the app dock, from the app directory in ./apps. */
import { AndroidIcon, GlobeIcon, NetworkIcon, type DockGroup } from "@asafarim/app-dock";
import type { ReactNode } from "react";
import { HOME_APPS, OWN_DOMAIN_APPS, PLATFORM_APPS, type HomeApp } from "./apps";

const group = (id: string, label: string, icon: ReactNode, apps: readonly HomeApp[]): DockGroup => ({
  id,
  label,
  icon,
  apps: apps.map(({ key, name, href, icon }) => ({ id: key, name, href, icon })),
});

export function dockGroups(t: (key: string) => string): DockGroup[] {
  return [
    group("subdomains", t("web.dock.subdomains"), <NetworkIcon />, PLATFORM_APPS.filter((a) => !a.android)),
    group("own-domains", t("web.dock.ownDomains"), <GlobeIcon />, OWN_DOMAIN_APPS.filter((a) => !a.android)),
    group("android", t("web.dock.android"), <AndroidIcon />, HOME_APPS.filter((a) => a.android)),
  ];
}
