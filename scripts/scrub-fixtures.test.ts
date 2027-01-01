import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkRepo,
  findSecretPatterns,
  PLACEHOLDER_ADDRESS,
  PLACEHOLDER_EMAIL,
  PLACEHOLDER_HOME,
  PLACEHOLDER_TEMP,
  PLACEHOLDER_TOKEN,
  redactText,
  scrubRepo,
} from "./scrub-fixtures.ts";

// Secrets are synthesized at runtime so this test file itself stays clean.
const secrets = {
  bearer: ["Bearer ", "aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789"].join(""),
  openai: ["sk", "-proj-", "abcdefghijklmnop1234567890"].join(""),
  github: ["ghp", "_", "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].join(""),
  githubPat: ["github_pat", "_", "11ABCDEFG0123456789_abcdef"].join(""),
  slack: ["xoxb", "-", "123456789012-123456789012-abcdefghijklmnop"].join(""),
  aws: ["AKIA", "IOSFODNN7EXAMPLE"].join(""),
  email: ["dev", "@", "example.com"].join(""),
};

describe("redactText", () => {
  test("redacts bearer tokens", () => {
    const out = redactText(`Authorization: ${secrets.bearer}`);
    expect(out).toBe(`Authorization: Bearer ${PLACEHOLDER_TOKEN}`);
    expect(findSecretPatterns(out)).toEqual([]);
  });

  test("redacts OpenAI-style keys (sk- and sk-proj-)", () => {
    const out = redactText(`key=${secrets.openai}`);
    expect(out).toContain(PLACEHOLDER_TOKEN);
    expect(out).not.toContain("abcdefghijklmnop1234567890");
    expect(findSecretPatterns(out)).toEqual([]);
  });

  test("redacts GitHub tokens and fine-grained PATs", () => {
    const out = redactText(`${secrets.github} and ${secrets.githubPat}`);
    expect(out).not.toContain("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(out).not.toContain("11ABCDEFG0123456789");
    expect(findSecretPatterns(out)).toEqual([]);
  });

  test("redacts Slack and AWS keys", () => {
    const out = redactText(`${secrets.slack} ${secrets.aws}`);
    expect(out).not.toContain("123456789012-123456789012");
    expect(out).not.toContain("IOSFODNN7EXAMPLE");
    expect(findSecretPatterns(out)).toEqual([]);
  });

  test("redacts JSON secret fields and query-style secrets", () => {
    const json = JSON.stringify({ token: "super-secret-value", api_key: "abc123", ok: true });
    const scrubbedJson = redactText(json);
    expect(scrubbedJson).not.toContain("super-secret-value");
    expect(scrubbedJson).not.toContain("abc123");
    expect(JSON.parse(scrubbedJson)).toEqual({
      token: PLACEHOLDER_TOKEN,
      api_key: PLACEHOLDER_TOKEN,
      ok: true,
    });
    const query = redactText("GET /cb?token=abc123&password=hunter2&x=1");
    expect(query).toBe(`GET /cb?token=${PLACEHOLDER_TOKEN}&password=${PLACEHOLDER_TOKEN}&x=1`);
    expect(findSecretPatterns(query)).toEqual([]);
  });

  test("redacts home paths and emails", () => {
    const out = redactText(
      `cwd=/Users/dev/Documents/Code/crypt mail=${secrets.email} alt=/Users/alice/x`,
    );
    expect(out).toBe(
      `cwd=${PLACEHOLDER_HOME}/Documents/Code/crypt mail=${PLACEHOLDER_EMAIL} alt=${PLACEHOLDER_HOME}/x`,
    );
    expect(findSecretPatterns(out)).toEqual([]);
  });

  test("redacts Linux home folders and macOS temp folders", () => {
    const out = redactText("/home/dev/x /var/folders/ab/c1_2/T/y /private/var/folders/ab/c1/T");
    expect(out).toBe(`${PLACEHOLDER_HOME}/x ${PLACEHOLDER_TEMP}/T/y ${PLACEHOLDER_TEMP}/T`);
    expect(findSecretPatterns(out)).toEqual([]);
    expect(findSecretPatterns("/home/dev /var/folders/ab/c1")).toEqual(["home-path", "temp-path"]);
  });

  test("redacts private model provider addresses but keeps public ones", () => {
    const line = (baseUrl: string) => JSON.stringify({ baseUrl });
    for (const url of ["https://llm.corp.example/v1", "https://api.openai.com.evil.example/v1"]) {
      expect(findSecretPatterns(line(url))).toEqual(["provider-address"]);
      expect(redactText(line(url))).toBe(line(PLACEHOLDER_ADDRESS));
      expect(findSecretPatterns(redactText(line(url)))).toEqual([]);
    }
    for (const url of ["https://api.openai.com/v1", "https://api.deepseek.com"]) {
      expect(redactText(line(url))).toBe(line(url));
      expect(findSecretPatterns(line(url))).toEqual([]);
    }
  });

  test("flags a list of skills, which has to be recorded again", () => {
    expect(findSecretPatterns('{"name":"x","source":"skill"}')).toEqual(["skills"]);
    expect(findSecretPatterns("<available_skills>")).toEqual(["skills"]);
    expect(findSecretPatterns('{"source":"extension"}')).toEqual([]);
  });

  test("keeps benign fixture text intact and is idempotent", () => {
    const benign =
      '{"id":"1","type":"get_state","success":true,"data":{"model":{"id":"deepseek-flash"}}}';
    expect(redactText(benign)).toBe(benign);
    const once = redactText(`Authorization: ${secrets.bearer} ${secrets.openai}`);
    expect(redactText(once)).toBe(once);
    expect(findSecretPatterns(once)).toEqual([]);
  });

  test("findSecretPatterns flags unredacted input", () => {
    const patterns = findSecretPatterns(
      `${secrets.bearer} ${secrets.openai} ${secrets.email} /Users/dev/x`,
    );
    expect(patterns).toContain("bearer");
    expect(patterns).toContain("openai-key");
    expect(patterns).toContain("email");
    expect(patterns).toContain("home-path");
  });

  test("scrubbed JSON stays parseable", () => {
    const raw = JSON.stringify({
      url: `https://api.example.com?api_key=abc123`,
      email: secrets.email,
      home: "/Users/dev/work",
    });
    const parsed = JSON.parse(redactText(raw));
    expect(parsed.email).toBe(PLACEHOLDER_EMAIL);
    expect(parsed.home).toBe(`${PLACEHOLDER_HOME}/work`);
    expect(findSecretPatterns(redactText(raw))).toEqual([]);
  });
});

describe("scrubRepo / checkRepo", () => {
  test("check fails on dirty fixture and passes after --write scrubs it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cockpit-scrub-"));
    try {
      const fixtures = join(dir, "packages/daemon/test/fixtures/pi");
      mkdirSync(fixtures, { recursive: true });
      writeFileSync(
        join(fixtures, "session.jsonl"),
        `${JSON.stringify({ cwd: "/Users/dev/work", auth: secrets.bearer })}\n`,
      );
      const dirty = await checkRepo(dir);
      expect(dirty.checked).toBe(1);
      expect(dirty.findings.length).toBe(1);
      expect(dirty.findings[0]?.patterns.length).toBeGreaterThan(0);

      const wrote = await scrubRepo(dir, true);
      expect(wrote.changed).toEqual(["packages/daemon/test/fixtures/pi/session.jsonl"]);
      const content = readFileSync(join(fixtures, "session.jsonl"), "utf8");
      expect(content).toContain(PLACEHOLDER_HOME);
      expect(content).toContain(PLACEHOLDER_TOKEN);

      const clean = await checkRepo(dir);
      expect(clean.findings).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("ignores files outside fixtures directories", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cockpit-scrub-"));
    try {
      writeFileSync(join(dir, "notes.txt"), `leak ${secrets.bearer}\n`);
      const result = await checkRepo(dir);
      expect(result.checked).toBe(0);
      expect(result.findings).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
