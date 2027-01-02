// Cockpit id generators. Prefixes are part of the protocol contract (O.1 P18–P20).
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";

export function randomId(length = 16): string {
  if (!Number.isInteger(length) || length <= 0) {
    throw new RangeError(`invalid id length: ${length}`);
  }
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] ?? 0;
    out += ALPHABET[b & 63];
  }
  return out;
}

export function newSessionId(): string {
  return `s_${randomId()}`;
}

export function newItemId(): string {
  return `i_${randomId()}`;
}

export function newApprovalId(): string {
  return `a_${randomId()}`;
}

export function newRuleId(): string {
  return `r_${randomId()}`;
}

export function newDeviceId(): string {
  return `d_${randomId()}`;
}

export function newClientMsgId(): string {
  return `cm_${randomId(20)}`;
}

export function newDaemonId(): string {
  return `d_${randomId(12)}`;
}

export const ID_CHARSET = ALPHABET;
