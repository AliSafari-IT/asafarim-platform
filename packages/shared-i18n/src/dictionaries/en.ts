import type { Dict } from "../types";

/** Base English dictionary — fallback for every other locale. */
const en: Dict = {
  // Common actions
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.signIn": "Sign in",
  "common.signOut": "Sign out",
  "common.signUp": "Sign up",
  "common.loading": "Loading…",
  "common.search": "Search",
  "common.close": "Close",
  "common.language": "Language",
  "common.country": "Country",
  "common.delete": "Delete",
  "common.rename": "Rename",
  "common.duplicate": "Duplicate",
  "common.edit": "Edit",
  "common.remove": "Remove",
  "common.ok": "OK",

  // Portal nav / marketing
  "portal.nav.capabilities": "Capabilities",
  "portal.nav.work": "Work",
  "portal.nav.process": "Process",
  "portal.nav.stack": "Stack",
  "portal.nav.contact": "Contact",
  "portal.nav.admin": "Admin",
  "portal.hero.eyebrow": "Product engineering partner",
  "portal.hero.cta": "Start a project",
  "portal.nav.studio": "Studio",
  "portal.nav.about": "About",
  "portal.nav.services": "Services",
  "portal.nav.projects": "Projects",
  "portal.footer.privacy": "Privacy",
  "portal.footer.terms": "Terms",

  // Content Generator
  "cg.nav.generator": "Generator",
  "cg.nav.library": "Library",
  "cg.nav.templates": "Templates",
  "cg.nav.history": "History",
  "cg.nav.settings": "Settings",
  "cg.header.aiEngine": "AI Engine",
  "cg.generate.button": "Generate",
  "cg.generate.hint": "Describe what you want to create",

  // App shell (@asafarim/ui AppShell, UserMenu, AppSwitcher, TopNav;
  // @asafarim/theme-toggle) — passed in as their `labels` / `tagline` props.
  "shell.tagline": "practical apps, built with care.",
  "shell.accountMenu": "Account menu",
  "shell.signedIn": "Signed in",
  "shell.viewProfile": "View profile →",
  "shell.platform": "Platform",
  "shell.platformApps": "Platform apps",
  "shell.osSection": "ASafariM OS",
  "shell.osTagline": "Sign-in, notes and docs",
  "shell.researchSection": "Research",
  "shell.rffmTagline": "River flow and flood modelling",
  "shell.androidApps": "Android apps",
  "shell.breinhapTagline": "Study companion",
  "shell.igsPharmaTagline": "Pharmacy app",
  "shell.playTesting": "In testing",
  "shell.navigation": "Primary",
  "shell.menu": "Menu",
  "shell.theme.toDark": "Switch to dark theme",
  "shell.theme.toLight": "Switch to light theme",
  "shell.theme.dark": "Dark theme",
  "shell.theme.light": "Light theme",
};

export default en;
