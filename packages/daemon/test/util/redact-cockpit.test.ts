import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { redactForLog, redactText, redactValue } from "../../src/util/redact.ts";

const secret = ["Zx9", "kLmN0pQrStUvWxYz_-12"].join("");
const deviceId = "d_AbCdEfGh12345678";

describe("Cockpit's own secrets (PLAN.md M0-06)", () => {
  test("Expo push tokens, in both spellings", () => {
    for (const name of ["ExponentPushToken", "ExpoPushToken"]) {
      expect(redactText(`to ${name}[${secret}] now`)).toBe(`to ${name}[[REDACTED]] now`);
    }
  });

  test("device tokens keep the device id, which is not secret", () => {
    expect(redactText(`got ${deviceId}.${secret}!`)).toBe(`got ${deviceId}.[REDACTED]!`);
    expect(redactText(`device ${deviceId}.`)).toBe(`device ${deviceId}.`);
  });

  test("pairing links lose everything after the question mark", () => {
    const link = `cockpit://pair?v=1&url=https://mac.example.org&token=${secret}`;
    expect(redactText(`scan ${link} now`)).toBe("scan cockpit://pair?[REDACTED] now");
    expect(redactText(`"${link}"`)).toBe('"cockpit://pair?[REDACTED]"');
  });

  test("the six digit pairing code", () => {
    expect(redactText("code: 123456")).toBe("code: [REDACTED]");
    expect(redactText("Pairing code is 123 456.")).toBe("Pairing code is [REDACTED].");
    expect(redactText("pairing code 123-456")).toBe("pairing code [REDACTED]");
    expect(redactText("?code=123456&x=1")).toBe("?code=[REDACTED]&x=1");
    expect(redactText('{"code":"123456"}')).toBe('{"code":"[REDACTED]"}');
    expect(redactText('{"pairingCode": 123456}')).toBe('{"pairingCode": [REDACTED]}');
    expect(redactValue({ code: "123456", pairingCode: 123456, pair_code: "123 456" })).toEqual({
      code: "[REDACTED]",
      pairingCode: "[REDACTED]",
      pair_code: "[REDACTED]",
    });
  });

  test("other numbers and codes stay readable", () => {
    for (const text of [
      "exit code 1",
      "code: 1234567",
      "code: 12345",
      '{"code":"conflict"}',
      "took 123456 ms",
      "barcode 1234",
    ]) {
      expect(redactText(text)).toBe(text);
    }
    const value = { code: "conflict", exitCode: 1, size: 123456 };
    expect(redactValue(value)).toEqual(value);
  });

  test("ntfy topics, since anyone who knows one can read it", () => {
    expect(redactText("POST https://ntfy.sh/cockpit-abc 200")).toBe(
      "POST https://ntfy.sh/[REDACTED] 200",
    );
    expect(redactText("ntfy.sh/cockpit-abc?up=1")).toBe("ntfy.sh/[REDACTED]");
    expect(redactText("http://ntfy.example.org:8080/t/json")).toBe(
      "http://ntfy.example.org:8080/[REDACTED]",
    );
    expect(redactText("see https://ntfy.sh for help")).toBe("see https://ntfy.sh for help");
  });

  test("tailnet host names", () => {
    const host = ["my-mac.tail1a2b", "ts.net"].join(".");
    expect(redactText(`https://${host}/health`)).toBe("https://[REDACTED].ts.net/health");
    expect(redactText(`${host.toUpperCase()}:443`)).toBe("[REDACTED].ts.net:443");
    expect(redactText("https://charts.network/x")).toBe("https://charts.network/x");
  });

  test("camelCase and snake_case token fields", () => {
    for (const key of [
      "deviceToken",
      "device_token",
      "pushToken",
      "push_token",
      "accessToken",
      "refreshToken",
      "topic",
    ]) {
      expect(redactValue({ [key]: secret })).toEqual({ [key]: "[REDACTED]" });
      expect(redactText(JSON.stringify({ [key]: secret }))).toBe(`{"${key}":"[REDACTED]"}`);
    }
  });

  test("property: none of them survive, and a second pass changes nothing", () => {
    const secrets = [
      `ExponentPushToken[${secret}]`,
      `${deviceId}.${secret}`,
      `cockpit://pair?token=${secret}`,
      `https://ntfy.sh/${secret}`,
    ];
    fc.assert(
      fc.property(fc.string(), fc.constantFrom(...secrets), (noise, value) => {
        const once = redactText(`${noise} ${value} end`);
        expect(once).not.toContain(secret);
        expect(redactText(once)).toBe(once);
        expect(redactForLog({ a: [value] })).not.toContain(secret);
      }),
      { numRuns: 200 },
    );
  });
});
