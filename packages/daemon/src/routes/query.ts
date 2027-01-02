import { CockpitError } from "../errors.ts";

/** A whole number from the query, or null if it isn't there. */
export function wholeNumber(query: URLSearchParams, name: string): number | null {
  const text = query.get(name);
  if (text === null) return null;
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value)) {
    throw new CockpitError("bad_request", `"${name}" must be a whole number.`);
  }
  return value;
}

/** How many entries were asked for. */
export function pageSize(query: URLSearchParams, usual: number, most: number): number {
  const limit = wholeNumber(query, "limit") ?? usual;
  if (limit < 1 || limit > most) {
    throw new CockpitError("bad_request", `"limit" must be from 1 to ${most}.`);
  }
  return limit;
}
