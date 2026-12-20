/** Trims string values while preserving non-string values (null/undefined/numbers). */
export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Trims and lowercases string values while preserving non-string values. */
export const trimLowerString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
