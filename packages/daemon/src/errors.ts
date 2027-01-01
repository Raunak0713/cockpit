import type { ApiErrorCode } from "@cockpit/protocol";

/** A failure the phone may see. Its message is for a person, so it never holds internal details. */
export class CockpitError extends Error {
  readonly code: ApiErrorCode;
  readonly detail: Record<string, unknown> | undefined;

  constructor(code: ApiErrorCode, message: string, detail?: Record<string, unknown>) {
    super(message);
    this.name = "CockpitError";
    this.code = code;
    this.detail = detail;
  }
}

/** Thrown by an adapter that is certain the agent never received the answer. */
export class NotDeliveredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotDeliveredError";
  }
}
