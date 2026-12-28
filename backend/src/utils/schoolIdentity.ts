/**
 * School identity for generated documents. The name an admin saves in
 * Admin -> Website Management is the single source of truth (the same
 * WebsiteContent document the sidebar and public site read); documents
 * fall back to the generic product name only when no name is saved yet.
 */
export const DEFAULT_SCHOOL_NAME = "School ERP";

export function resolveSchoolName(name?: string | null): string {
  const trimmed = typeof name === "string" ? name.trim() : "";
  return trimmed || DEFAULT_SCHOOL_NAME;
}
