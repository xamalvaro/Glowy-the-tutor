/** Parse the comma-separated ALLOWED_EMAILS setting into a lowercase set. */
export function parseAllowedEmails(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  );
}

/** True only when the email is an allowed account. Empty or missing never passes. */
export function isAllowedEmail(email: string | null | undefined, allowed: Set<string>): boolean {
  if (!email) return false;
  return allowed.has(email.trim().toLowerCase());
}
