import { describe, expect, test } from "bun:test";
import type { ModelChoice } from "@cockpit/protocol";
import { session } from "../../../../packages/daemon/test/helpers/samples.ts";
import {
  asPicked,
  lastLevel,
  lastModel,
  matches,
  priceText,
  sortFolders,
  sortModels,
} from "./new-chat.ts";

const model = (id: string, extra: Partial<ModelChoice> = {}): ModelChoice => ({
  ...{ id, name: id, provider: "hub", isFree: false, levels: ["low", "high"] },
  ...extra,
});
const chat = (updatedAt: number, cwd: string, used?: string) => ({
  ...session(),
  ...{ id: `s_${updatedAt}`, updatedAt, cwd, ...(used ? { model: used } : {}) },
});

describe("what is offered first", () => {
  test("the folders of recent chats, newest first and only once", () => {
    const folders = ["/a", "/b", "/c", "/d"].map((path) => ({ path, name: path.slice(1) }));
    const chats = [chat(1, "/b"), chat(3, "/d"), chat(2, "/d"), chat(4, "/gone")];
    expect(sortFolders(folders, chats).map(({ name }) => name)).toEqual(["d", "b", "a", "c"]);
    expect(sortFolders(folders, [])).toEqual(folders);
  });

  test("the model of the last chat that still exists, and never just any", () => {
    const models = [model("paid"), model("cheap")];
    const chats = [chat(1, "/a", "paid"), chat(2, "/a", "cheap"), chat(3, "/a", "gone")];
    expect(lastModel(models, chats)?.id).toBe("cheap");
    expect(lastModel(models, [chat(1, "/a")])).toBeUndefined();
    const elsewhere = [chat(1, "/a", "paid"), chat(2, "/b", "cheap")];
    expect(lastModel(models, elsewhere, "/a")?.id).toBe("paid");
    expect(lastModel(models, elsewhere, "/c")?.id).toBe("cheap");
  });

  test("the level that the model had last, if it still has it", () => {
    const chats = [
      { ...chat(1, "/a", "m"), thinking: "high" },
      { ...chat(2, "/b", "m"), thinking: "low" },
      { ...chat(3, "/b", "other"), thinking: "high" },
    ];
    expect(lastLevel(model("m"), chats)).toBe("low");
    expect(lastLevel(model("m", { levels: ["max"] }), chats)).toBeUndefined();
    expect(lastLevel(model("new"), chats)).toBeUndefined();
  });

  test("free models, and then the rest as they come", () => {
    const models = [model("b"), model("a"), model("x", { isFree: true })];
    expect(sortModels(models).map(({ id }) => id)).toEqual(["x", "b", "a"]);
  });
});

test("a search finds all words in any order", () => {
  expect(matches("DeepSeek V4.1 Flash hub", "flash DEEP")).toBe(true);
  expect(matches("DeepSeek V4.1 Flash", "flash opus")).toBe(false);
  expect(matches("anything", " ")).toBe(true);
});

test("a price that isn't known is never called free", () => {
  expect(priceText(model("a", { isFree: true }))).toBe("Free");
  expect(priceText(model("a"))).toBe("Price not known");
  const price = { input: 0.3, output: 1.2 };
  expect(priceText(model("a", { price }))).toBe("$0.3 in, $1.2 out per million tokens");
});

test("a picked model shows before the agent has answered, with an effort that it knows", () => {
  const models = [model("a/big", { name: "Big", levels: ["low", "high"] }), model("a/old")];
  const now = { ...chat(1, "/a", "a/old"), modelDisplay: "Old", thinking: "high" };
  expect(asPicked(now)).toEqual(now);
  expect(asPicked(now, { thinking: "low" }, models)).toEqual({ ...now, thinking: "low" });
  const big = { ...now, model: "a/big", modelDisplay: "Big" };
  expect(asPicked(now, { model: "a/big" }, models)).toEqual(big);
  expect(asPicked(now, { model: "a/big", thinking: "max" }, models).thinking).toBeUndefined();
  const unknown = { ...now, model: "a/x", modelDisplay: "a/x", thinking: undefined };
  expect(asPicked(now, { model: "a/x" })).toEqual(unknown);
});
