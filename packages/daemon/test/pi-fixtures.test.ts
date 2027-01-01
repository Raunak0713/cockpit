import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { findSecretPatterns } from "../../../scripts/scrub-fixtures.ts";

const FIXTURE = resolve(import.meta.dir, "fixtures/pi/basic.jsonl");

interface PiResponse {
  id: string;
  type: string;
  command: string;
  success: boolean;
  data: Record<string, unknown>;
}

function loadFixture(): { text: string; records: PiResponse[] } {
  const text = readFileSync(FIXTURE, "utf8");
  const records = text
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as PiResponse);
  return { text, records };
}

describe("pi fixture contract (pi 1.2.0)", () => {
  test("fixture is scrubbed and newline-terminated", () => {
    const { text } = loadFixture();
    expect(text.endsWith("\n")).toBe(true);
    expect(findSecretPatterns(text)).toEqual([]);
    expect(text).not.toContain("/Users/");
  });

  test("contains exactly the five captured response records in order", () => {
    const { records } = loadFixture();
    expect(records.length).toBe(5);
    expect(records.map((r) => r.type)).toEqual([
      "response",
      "response",
      "response",
      "response",
      "response",
    ]);
    expect(records.map((r) => r.id)).toEqual(["1", "2", "3", "4", "5"]);
    expect(records.map((r) => r.command)).toEqual([
      "get_state",
      "get_available_models",
      "get_available_thinking_levels",
      "get_commands",
      "get_session_stats",
    ]);
    expect(records.every((r) => r.success === true)).toBe(true);
  });

  test("get_state exposes model, thinking level and session identity", () => {
    const [state] = loadFixture().records;
    const data = state?.data ?? {};
    const model = data.model as Record<string, unknown>;
    expect(typeof model.id).toBe("string");
    expect(typeof model.provider).toBe("string");
    expect(typeof model.contextWindow).toBe("number");
    expect(Array.isArray(model.input)).toBe(true);
    expect(typeof data.thinkingLevel).toBe("string");
    expect(typeof data.sessionId).toBe("string");
    expect(data.isStreaming).toBe(false);
  });

  test("get_available_models returns models with provider, contextWindow and cost", () => {
    const models = loadFixture().records[1]?.data.models as Array<Record<string, unknown>>;
    expect(models.length).toBeGreaterThan(0);
    for (const model of models) {
      expect(typeof model.id).toBe("string");
      expect(typeof model.name).toBe("string");
      expect(typeof model.provider).toBe("string");
      expect(typeof model.contextWindow).toBe("number");
    }
    const withCost = models.find((m) => typeof m.cost === "object" && m.cost !== null);
    expect(withCost).toBeDefined();
  });

  test("get_available_thinking_levels matches the verified extended levels", () => {
    const levels = loadFixture().records[2]?.data.levels;
    expect(levels).toEqual(["off", "low", "high", "max"]);
  });

  test("get_commands returns well-formed command entries", () => {
    const commands = loadFixture().records[3]?.data.commands as Array<Record<string, unknown>>;
    expect(Array.isArray(commands)).toBe(true);
    expect(commands.length).toBeGreaterThan(0);
    for (const cmd of commands.slice(0, 5)) {
      expect(typeof cmd.name).toBe("string");
      expect(typeof cmd.description).toBe("string");
    }
  });

  test("get_session_stats returns tokens, cost and context usage", () => {
    const data = loadFixture().records[4]?.data ?? {};
    const tokens = data.tokens as Record<string, unknown>;
    const context = data.contextUsage as Record<string, unknown>;
    expect(typeof data.sessionId).toBe("string");
    expect(typeof tokens.total).toBe("number");
    expect(typeof data.cost).toBe("number");
    expect(typeof context.contextWindow).toBe("number");
    expect(typeof context.percent).toBe("number");
  });
});
