/**
 * The `code` a refused sign-in returns to the browser (`signIn(...)` result).
 * Kept free of server imports so client components can use it.
 */
export const SIGN_IN_ERROR_CODES = {
  TOO_MANY_ATTEMPTS: "too_many_attempts",
  EMAIL_UNVERIFIED: "email_unverified",
} as const;
