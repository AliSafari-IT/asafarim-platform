import type { Translate } from "./tools/labels";

export interface NavItem {
  label: string;
  href: string;
}

/** Header navigation: what a recruiter or research group looks for, and no more. */
export function primaryNavItems(t: Translate): NavItem[] {
  return [
    { label: t("portal.nav.about"), href: "/about" },
    { label: t("web.nav.expertise"), href: "/expertise" },
    { label: t("web.nav.projects"), href: "/work" },
    { label: t("web.nav.research"), href: "/research" },
    { label: t("web.nav.cv"), href: "/cv" },
    { label: t("portal.nav.contact"), href: "/contact" },
  ];
}

/**
 * Footer navigation: every other public page. The AI Workbench appears only
 * once the catalogue lists at least one public tool.
 */
export function footerNavItems(t: Translate, { showTools }: { showTools: boolean }): NavItem[] {
  return [
    { label: t("web.nav.experience"), href: "/experience" },
    { label: t("web.nav.publications"), href: "/publications" },
    { label: t("web.nav.career"), href: "/career" },
    { label: t("portal.nav.studio"), href: "/studio" },
    ...(showTools ? [{ label: t("web.nav.tools"), href: "/tools" }] : []),
    { label: t("portal.footer.privacy"), href: "/privacy" },
    { label: t("web.nav.cookies"), href: "/cookies" },
    { label: t("portal.footer.terms"), href: "/terms" },
  ];
}
