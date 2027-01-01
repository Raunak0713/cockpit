import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { redactForLog, redactText, redactValue, truncateText } from "../../src/util/redact.ts";

const keys = {
  openai: ["sk", "-proj-", "abcdefghijklmnop1234567890"].join(""),
  github: ["ghp", "_", "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].join(""),
  githubPat: ["github_pat", "_", "11ABCDEFG0123456789_abcdef"].join(""),
  slack: ["xoxb", "-", "123456789012-123456789012-abcdefghijklmnop"].join(""),
  aws: ["AKIA", "IOSFODNN7EXAMPLE"].join(""),
  proj: ["proj", "_", "abcdefghijklmnop1234"].join(""),
  ops: ["ops", "_", "abcdefghijklmnop1234"].join(""),
  bearer: ["Bearer ", "aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789"].join(""),
};

describe("redact (O.2 U23–U32)", () => {
  test("U23 redacts Authorization: Bearer headers", () => {
    const out = redactText(`GET /x\nAuthorization: ${keys.bearer}\nAccept: */*`);
    expect(out).toContain("Authorization: [REDACTED]");
    expect(out).not.toContain("aBcDeFgHiJkLmNoPqRsTuVwXyZ");
    expect(out).toContain("Accept: */*");
  });

  test("U23b redacts Authorization without bearer scheme", () => {
    const out = redactText("Authorization: Basic dXNlcjpwYXNz");
    expect(out).toBe("Authorization: [REDACTED]");
  });

  test("U24 redacts sk- and sk-proj- API keys", () => {
    const out = redactText(`OPENAI_API_KEY=${keys.openai}`);
    expect(out).not.toContain("abcdefghijklmnop1234567890");
    expect(out).toContain("[REDACTED]");
  });

  test("U25 redacts ghp_ and github_pat_ tokens", () => {
    const out = redactText(`token ${keys.github} alt ${keys.githubPat}`);
    expect(out).not.toContain("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");
    expect(out).not.toContain("11ABCDEFG0123456789");
  });

  test("U26 redacts AWS AKIA access keys", () => {
    const out = redactText(`aws=${keys.aws}`);
    expect(out).not.toContain("IOSFODNN7EXAMPLE");
  });

  test("U27b redacts token fields inside JSON strings", () => {
    const raw = '{"token":"abc123","password":"hunter2","keep":"yes"}';
    expect(redactText(raw)).toBe('{"token":"[REDACTED]","password":"[REDACTED]","keep":"yes"}');
  });

  test("U27 redacts api_key=, token=, password= query and form values", () => {
    const out = redactText("url?api_key=abc123&token=def456&password=hunter2&x=1");
    expect(out).toBe("url?api_key=[REDACTED]&token=[REDACTED]&password=[REDACTED]&x=1");
  });

  test("U28 redacts Slack tokens, cookies and proj_/ops_ keys", () => {
    const cookie = ["Cookie", ": sessionid=abc123; csrftoken=xyz"].join("");
    const out = redactText(`${keys.slack}\n${cookie}\n${keys.proj}\n${keys.ops}`);
    expect(out).not.toContain("123456789012-123456789012");
    expect(out).not.toContain("sessionid=abc123");
    expect(out).not.toContain(keys.proj);
    expect(out).not.toContain(keys.ops);
    expect(out).toContain("Cookie: [REDACTED]");
    expect(redactText(`Set-Cookie: sid=abc; HttpOnly`)).toBe("Set-Cookie: [REDACTED]");
  });

  test("U29 redacts Authorization inside nested JSON strings/objects recursively", () => {
    const payload = {
      headers: { Authorization: keys.bearer, accept: "application/json" },
      nested: [{ cookie: "sid=abc", url: "https://x?token=secret123" }],
      password: "plain-text-password",
      api_key: "my-key",
      ok: true,
    };
    const redacted = redactValue(payload) as Record<string, unknown>;
    const headers = redacted.headers as Record<string, unknown>;
    expect(headers.Authorization).toBe("[REDACTED]");
    expect(headers.accept).toBe("application/json");
    const nested = redacted.nested as Array<Record<string, unknown>>;
    expect(nested[0]?.cookie).toBe("[REDACTED]");
    expect(nested[0]?.url).toBe("https://x?token=[REDACTED]");
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.api_key).toBe("[REDACTED]");
    expect(redacted.ok).toBe(true);
    expect(JSON.stringify(redacted)).not.toContain(keys.bearer);
  });

  test("U30 keeps surrounding context and truncates safely", () => {
    expect(truncateText("short", 10)).toBe("short");
    expect(truncateText("abc", 3)).toBe("abc");
    expect(truncateText("abc", 0)).toBe("…[truncated]");
    expect(truncateText("abcdefghij", 4)).toBe("abcd…[truncated]");
    expect(() => truncateText("x", -1)).toThrow(RangeError);

    const log = redactForLog(`before ${keys.bearer} after`, 1000);
    expect(log.startsWith("before ")).toBe(true);
    expect(log.endsWith(" after")).toBe(true);
    expect(log).not.toContain("aBcDeFg");

    const huge = redactForLog("x".repeat(5000), 100);
    expect(huge.length).toBe(100 + "…[truncated]".length);
    expect(huge.endsWith("…[truncated]")).toBe(true);
  });

  test("redactValue enforces the exact depth boundary for objects and arrays", () => {
    let obj: unknown = "leaf";
    for (let i = 0; i < 6; i++) obj = { a: obj };
    expect(redactValue(obj)).toEqual({ a: { a: { a: { a: { a: { a: "leaf" } } } } } });
    expect(redactValue({ a: 1 }, 5)).toEqual({ a: 1 });
    expect(redactValue({ a: 1 }, 6)).toBe("[TRUNCATED_DEPTH]");

    let arr: unknown = "leaf";
    for (let i = 0; i < 6; i++) arr = [arr];
    expect(redactValue(arr)).toEqual([[[[[["leaf"]]]]]]);
    expect(redactValue(["x"], 6)).toBe("[TRUNCATED_DEPTH]");
  });

  test("U30b redactForLog handles objects, undefined, primitives and cycles", () => {
    expect(redactForLog({ token: "abc", n: 1 })).toBe('{"token":"[REDACTED]","n":1}');
    expect(redactForLog(undefined)).toBe("[undefined]");
    expect(redactForLog(42)).toBe("42");
    expect(redactForLog(null)).toBe("null");
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(redactForLog(cyclic)).toContain("[TRUNCATED_DEPTH]");
    expect(redactForLog(10n)).toBe("[unserializable]");
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };
    expect(redactForLog(deep)).toContain("[TRUNCATED_DEPTH]");
  });

  test("every sensitive key name is redacted in objects", () => {
    const payload = {
      authorization: "x",
      cookie: "x",
      "set-cookie": "x",
      token: "x",
      api_key: "x",
      apikey: "x",
      password: "x",
      secret: "x",
      access_token: "x",
      refresh_token: "x",
      keep: "visible",
    };
    const out = redactValue(payload) as Record<string, unknown>;
    for (const key of [
      "authorization",
      "cookie",
      "set-cookie",
      "token",
      "api_key",
      "apikey",
      "password",
      "secret",
      "access_token",
      "refresh_token",
    ]) {
      expect(out[key]).toBe("[REDACTED]");
    }
    expect(out.keep).toBe("visible");
  });

  test("redactForLog applies the default 2000 char cap", () => {
    const long = "y".repeat(5000);
    const out = redactForLog(long);
    expect(out.length).toBe(2000 + "…[truncated]".length);
  });

  test("U31 redaction is idempotent", () => {
    const once = redactText(`Auth ${keys.bearer} key=${keys.openai} Cookie: sid=1`);
    expect(redactText(once)).toBe(once);
    const value = redactValue({ token: keys.openai, nested: [keys.github] });
    expect(redactValue(value)).toEqual(value);
  });

  test("U32 property: any string with token patterns yields output without the full token", () => {
    const prefixArb = fc.string({ maxLength: 30 });
    fc.assert(
      fc.property(prefixArb, fc.constantFrom(...Object.values(keys)), (prefix, secret) => {
        const input = `${prefix} ${secret} end`;
        const out = redactText(input);
        expect(out).not.toContain(secret);
        expect(out).toContain("end");
      }),
      { numRuns: 100 },
    );
  });
});
