// Log and diagnostics redaction. Spec: docs/COCKPIT_PLAN.md O.2 U23–U32 / §12.5.
const REDACTED = "[REDACTED]";

interface Redactor {
  pattern: RegExp;
  replace: (match: string, ...groups: string[]) => string;
}

/** Field names whose value is always secret, in snake_case and camelCase. */
const SECRET_FIELD =
  "authorization|cookie|set-cookie|api_?key|password|secret|topic|(?:(?:access|refresh|device|push)_?)?token";

const TEXT_REDACTORS: Redactor[] = [
  {
    pattern: /\b(cockpit:\/\/pair\?)[^\s"'<>]+/gi,
    replace: (_m, prefix) => `${prefix}${REDACTED}`,
  },
  {
    pattern: /\b(Expo(?:nent)?PushToken\[)[^\]\s[]+\]/g,
    replace: (_m, prefix) => `${prefix}${REDACTED}]`,
  },
  {
    // `<deviceId>.<secret>`. The id alone is not secret and helps when reading a log.
    pattern: /\b(d_[A-Za-z0-9_-]{12,}\.)[A-Za-z0-9_-]{8,}/g,
    replace: (_m, prefix) => `${prefix}${REDACTED}`,
  },
  {
    pattern: /\b((?:pair(?:ing)?[_ ]?)?code"?(?:\s*[:=]\s*|\s+is\s+|\s+)"?)\d{3}[ -]?\d{3}\b/gi,
    replace: (_m, prefix) => `${prefix}${REDACTED}`,
  },
  {
    // Anyone who knows an ntfy topic can read it.
    pattern: /\b(ntfy\.[a-z0-9.-]+(?::\d+)?\/)[^\s"'<>[]+/gi,
    replace: (_m, prefix) => `${prefix}${REDACTED}`,
  },
  {
    pattern: /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net\b/gi,
    replace: () => `${REDACTED}.ts.net`,
  },
  {
    pattern: /\b(Authorization\s*:\s*)[^\r\n]+/gi,
    replace: (_m, prefix) => `${prefix}${REDACTED}`,
  },
  {
    pattern: /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{4,}/gi,
    replace: (_m, prefix) => `${prefix}${REDACTED}`,
  },
  {
    pattern: /\b((?:Set-)?Cookie\s*:\s*)[^\r\n]+/gi,
    replace: (_m, prefix) => `${prefix}${REDACTED}`,
  },
  {
    pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}/g,
    replace: () => REDACTED,
  },
  {
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}/g,
    replace: () => REDACTED,
  },
  {
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{8,}/g,
    replace: () => REDACTED,
  },
  {
    pattern: /\bAKIA[A-Z0-9]{12,}/g,
    replace: () => REDACTED,
  },
  {
    pattern: /\b(?:proj|ops)_[A-Za-z0-9]{16,}/g,
    replace: () => REDACTED,
  },
  {
    pattern: new RegExp(`"(${SECRET_FIELD})"\\s*:\\s*"[^"]*"`, "gi"),
    replace: (_m, key) => `"${key}":"${REDACTED}"`,
  },
  {
    pattern: /\b(api_?key|access_token|refresh_token|token|password|secret)=([^\s&"']+)/gi,
    replace: (_m, key) => `${key}=${REDACTED}`,
  },
];

const SENSITIVE_KEY = new RegExp(`^(?:${SECRET_FIELD})$`, "i");
const PAIRING_CODE_KEY = /^(?:pair(?:ing)?_?)?code$/i;
const MAX_DEPTH = 6;
const DEEP_MARKER = "[TRUNCATED_DEPTH]";

export function redactText(input: string): string {
  let out = input;
  for (const redactor of TEXT_REDACTORS) {
    out = out.replace(redactor.pattern, redactor.replace);
  }
  return out;
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactText(value);
  if (typeof value !== "object" || value === null) return value;
  if (depth >= MAX_DEPTH) return DEEP_MARKER;
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    const isPairingCode = PAIRING_CODE_KEY.test(key) && /^\d{3}[ -]?\d{3}$/.test(String(val));
    if (SENSITIVE_KEY.test(key) || isPairingCode) {
      out[key] = REDACTED;
    } else {
      out[key] = redactValue(val, depth + 1);
    }
  }
  return out;
}

export function truncateText(text: string, maxLength: number): string {
  if (maxLength < 0) throw new RangeError(`invalid max length: ${maxLength}`);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}…[truncated]`;
}

export function redactForLog(value: unknown, maxLength = 2000): string {
  if (typeof value === "string") return truncateText(redactText(value), maxLength);
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(redactValue(value));
  } catch {
    return "[unserializable]";
  }
  if (serialized === undefined) return "[undefined]";
  return truncateText(serialized, maxLength);
}
