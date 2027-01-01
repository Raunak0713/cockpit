// Reads request bodies without trusting what they say about their size.
import { CockpitError } from "./errors.ts";

export const MAX_BODY_BYTES = 1024 * 1024;
/** How much of a refused body we still read. Bun refuses longer ones itself. */
export const MAX_DISCARD_BYTES = 8 * MAX_BODY_BYTES;

const tooLarge = () => new CockpitError("too_large", "That is too much to send at once.");

/** Refuses a body by its own account of its size, before reading any of it. */
export function checkSize(headers: Headers): void {
  if (Number(headers.get("content-length")) > MAX_BODY_BYTES) throw tooLarge();
}

/** Returns undefined for an empty body. */
export async function readJson(request: Request): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_DISCARD_BYTES) break;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw tooLarge();
  if (size === 0) return undefined;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new CockpitError("bad_request", "The request is not valid JSON.");
  }
}

/**
 * Reads what is left of a body that nobody wanted. Otherwise Bun takes the rest of it for the next
 * request on the same connection.
 */
export async function discardBody(request: Request): Promise<void> {
  if (request.bodyUsed) return;
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_DISCARD_BYTES) return;
  }
}
