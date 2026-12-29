/**
 * Public npm packages on /studio/projects, newest first.
 *
 * Source: https://www.npmjs.com/~asafarim.be (checked December 2026). When a
 * package is published, add it here and to `src/lib/packages.ts` in the
 * asafarim-devtools repository, which serves the page each card links to.
 */
import type { Project } from "./projects";

/** npm name, page on asafarim.be, description, technologies. */
const PACKAGES: [name: string, slug: string, description: string, tech: string[]][] = [
  ["@asafarim/app-dock", "app-dock", "Floating dock of app logos in categories, with tooltips, keyboard access and CSS variable theming.", ["React", "TypeScript"]],
  ["@asafarim/qr-studio", "qr-studio", "QR codes made in the browser: a typed core and a React studio for logos, branding and PNG/SVG export.", ["React", "TypeScript", "SVG"]],
  ["@asafarim/appsafe", "appsafe", "AES-256-GCM encryption for files and data in the browser, with a password or a public key.", ["TypeScript", "Web Crypto"]],
  ["@asafarim/appsafe-cli", "appsafe-cli", "Command line tool that encrypts local files and folders with AppSafe, from a configuration file.", ["TypeScript", "CLI"]],
  ["@asafarim/envage", "envage", "Encrypts .env files with age, so they can be committed safely, for several environments and monorepos.", ["TypeScript", "CLI", "age"]],
  ["@asafarim/navigation", "navigation", "Navigation components for React: navbar, sidebar, drawer and dropdown.", ["React", "TypeScript"]],
  ["@asafarim/password-checklist", "password-checklist", "Component and headless hook that show which password rules are met while someone types.", ["React", "TypeScript"]],
  ["@asafarim/country-language-selector", "country-language-selector", "Accessible country and language selector for navigation bars.", ["React", "TypeScript"]],
  ["@asafarim/progress-bars", "progress-bars", "Accessible, themeable progress bars: linear, circular, step, segmented, threshold and vertical.", ["React", "TypeScript", "CSS Modules"]],
  ["@asafarim/direxpo", "direxpo", "Turns a project folder into one formatted Markdown file.", ["Markdown", "CLI"]],
  ["@asafarim/direxpo-core", "direxpo-core", "File discovery and folder tree utilities behind Direxpo.", ["TypeScript", "Node.js"]],
  ["@asafarim/direxpo-server", "direxpo-server", "Express API around the Markdown exporter, with folder tree generation.", ["Node.js", "Express"]],
  ["@asafarim/react-dropdowns", "react-dropdowns", "Dropdown components for React, designed for small screens first.", ["React", "TypeScript"]],
  ["@asafarim/md-exporter", "md-exporter", "Exports the files of a folder into a single Markdown file.", ["TypeScript", "CLI"]],
  ["@asafarim/changelog-timeline", "changelog-timeline", "Responsive, paginated changelog shown as a vertical timeline.", ["React", "TypeScript"]],
  ["@asafarim/design-tokens", "design-tokens", "Design tokens as CSS variables, with several themes and 30 variable fonts.", ["CSS variables"]],
  ["@asafarim/booking-calendar", "booking-calendar", "Booking interface in the style of a calendar app.", ["React", "TypeScript", "date-fns"]],
  ["@asafarim/shared-logging", "shared-logging", "Small logging utility that works in any JavaScript environment.", ["TypeScript"]],
  ["@asafarim/shared-i18n", "shared-i18n", "Translation setup for React applications, built on i18next.", ["React", "TypeScript", "i18next"]],
  ["@asafarim/shared-tokens", "shared-tokens", "Design tokens in plain CSS for use across several projects.", ["CSS variables"]],
  ["@asafarim/toast", "toast", "Toast notifications for React.", ["React", "TypeScript"]],
  ["@asafarim/complete-md-viewer", "complete-md-viewer", "Markdown viewer that runs on its own or inside an application's routes.", ["React", "TypeScript", "Markdown"]],
  ["@asafarim/simple-md-viewer", "simple-md-viewer", "Markdown viewer with a file tree, folder browsing and YAML front matter.", ["React", "TypeScript", "Markdown"]],
  ["@asafarim/md-file-explorer", "md-file-explorer", "Explores folders of Markdown files, loading each level when it is needed.", ["TypeScript", "Node.js", "Markdown"]],
  ["@asafarim/project-card", "project-card", "Project card with an image, description, tech stack and links.", ["React", "TypeScript"]],
  ["@asafarim/paginated-project-grid", "paginated-project-grid", "Responsive grid of project cards with pages and search.", ["React", "TypeScript"]],
  ["@asafarim/shared", "shared", "Components and utilities shared by web applications.", ["React", "TypeScript"]],
  ["@asafarim/markdown-explorer-viewer", "markdown-explorer-viewer", "Component to explore and read Markdown files from a file tree.", ["React", "TypeScript", "Markdown"]],
  ["@asafarim/sidebar", "sidebar", "Collapsible sidebar for React applications.", ["React", "TypeScript"]],
  ["@asafarim/display-code", "display-code", "Code blocks with syntax highlighting, a copy button and themes.", ["React", "TypeScript"]],
  ["setup-data", "setup-data", "Fills database tables with real or mock data, through MySQL or a REST API.", ["Node.js", "CLI", "MySQL"]],
  ["@asafarim/markdown-utils", "markdown-utils", "Functions that read Markdown content, metadata and dates.", ["TypeScript", "Markdown"]],
  ["@asafarim/react-privacy-consent", "react-privacy-consent", "Privacy consent banner and settings for React.", ["React", "TypeScript"]],
  ["@asafarim/react-themes", "react-themes", "Theme management for React, with light and dark detection and custom themes.", ["React", "TypeScript", "CSS variables"]],
  ["@asafarim/dd-menu", "dd-menu", "Dropdown menu for React that can be nested and themed.", ["React", "TypeScript"]],
  ["asafarim-navlinks", "navlinks", "Navigation links for React with nested dropdowns and a mobile menu.", ["React", "TypeScript"]],
  ["@asafarim/themeswitch", "themeswitch", "Light and dark theme switch for React, with a context provider.", ["React", "styled-components"]],
];

export const packageProjects: Project[] = PACKAGES.map(([name, slug, description, tech]) => ({
  name,
  status: "live",
  description,
  tech,
  href: `https://asafarim.be/packages/${slug}`,
}));
