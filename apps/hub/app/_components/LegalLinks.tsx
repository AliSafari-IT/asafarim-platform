import { getPlatformLinks } from "@asafarim/ui";

/** Opens in a new tab, so a half-filled sign-up form isn't lost. */
function LegalLink({ path, children }: { path: string; children: string }) {
  return (
    <a
      href={`${getPlatformLinks().web}${path}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <span className="u-visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

export function TermsLink() {
  return <LegalLink path="/terms">Terms of Service</LegalLink>;
}

export function PrivacyLink() {
  return <LegalLink path="/privacy">Privacy Policy</LegalLink>;
}
