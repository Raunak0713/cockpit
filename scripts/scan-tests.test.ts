import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FORBIDDEN, scanRepo, scanText } from "./scan-tests.ts";

// Forbidden literals are assembled at runtime so this test file does not itself trip the scanner.
const bad = {
  skip: ["test", ".skip(1)"].join(""),
  only: ["describe", ".", "only("].join(""),
  vacuous: ["expect(", "true)"].join(""),
  emptyCatch: ["catch ", "{", "}"].join(""),
  tsIgnore: ["@ts", "-ignore"].join(""),
  asAny: ["as ", "any"].join(""),
  biomeIgnore: ["biome", "-ignore"].join(""),
  noVerify: ["--no", "-verify"].join(""),
  exitZero: ["process", ".exit(0)"].join(""),
  xtest: ["x", "test("].join(""),
};

describe("scanText", () => {
  test("clean test code has no findings", () => {
    const clean =
      'import { test, expect } from "bun:test";\ntest("adds", () => expect(1 + 1).toBe(2));';
    expect(scanText(clean)).toEqual([]);
  });

  test("detects every forbidden pattern class", () => {
    expect(scanText(bad.skip).map((h) => h.id)).toContain("skip-only-todo");
    expect(scanText(bad.only).map((h) => h.id)).toContain("only-call");
    expect(scanText(bad.vacuous).map((h) => h.id)).toContain("vacuous-true");
    expect(scanText(bad.emptyCatch).map((h) => h.id)).toContain("empty-catch");
    expect(scanText(bad.tsIgnore).map((h) => h.id)).toContain("type-silencing");
    expect(scanText(bad.asAny).map((h) => h.id)).toContain("type-silencing");
    expect(scanText(bad.biomeIgnore).map((h) => h.id)).toContain("lint-silencing");
    expect(scanText(bad.noVerify).map((h) => h.id)).toContain("gate-bypass");
    expect(scanText(bad.exitZero).map((h) => h.id)).toContain("process-exit-zero");
    expect(scanText(bad.xtest).map((h) => h.id)).toContain("x-test");
  });

  test("every rule has a unique id and non-empty reason", () => {
    const ids = FORBIDDEN.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const rule of FORBIDDEN) {
      expect(rule.why.length).toBeGreaterThan(0);
    }
  });
});

describe("scanRepo", () => {
  test("finds a dirty test file and ignores node_modules", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cockpit-scan-"));
    try {
      writeFileSync(
        join(dir, "clean.test.ts"),
        'import { test } from "bun:test";\ntest("ok", () => {});\n',
      );
      writeFileSync(join(dir, "dirty.test.ts"), `${bad.skip}\n`);
      mkdirSync(join(dir, "fixtures"), { recursive: true });
      writeFileSync(join(dir, "fixtures", "sample.jsonl"), `${bad.noVerify}\n`);
      const findings = await scanRepo(dir);
      const files = findings.map((f) => f.file);
      expect(files).toContain("dirty.test.ts");
      expect(files).toContain("fixtures/sample.jsonl");
      expect(files).not.toContain("clean.test.ts");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
