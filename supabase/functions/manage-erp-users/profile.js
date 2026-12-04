/** @param {Record<string, unknown> | null | undefined} metadata */
export function getProfileName(metadata) {
  if (!metadata || Array.isArray(metadata)) return null;
  const nonEmptyString = (value) => typeof value === "string" ? value.trim() : "";
  const fullName = nonEmptyString(metadata.full_name);
  if (fullName) return fullName;

  const firstAndLastName = [
    nonEmptyString(metadata.first_name),
    nonEmptyString(metadata.last_name)
  ].filter(Boolean).join(" ");
  if (firstAndLastName) return firstAndLastName;

  return nonEmptyString(metadata.name) || null;
}
