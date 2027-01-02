import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_MARKER, FakeAdapter, LONG_ITEMS } from "../../src/adapters/fake.ts";
import { NotDeliveredError } from "../../src/errors.ts";
import { type Core, startCore } from "../helpers/core.ts";
import { approval, tempFolders } from "../helpers/samples.ts";
import { adapterSuite } from "./suite.ts";

const QUICK = { stepMs: 0 };

adapterSuite("fake", {
  make: () => {
    const adapter = new FakeAdapter(QUICK);
    return { adapter, openSessions: () => adapter.openSessions };
  },
  handoff: (nativeId) => `echo ${nativeId} is a fake session`,
  didRun: (cwd) => existsSync(join(cwd, FAKE_MARKER)),
  breakRun: (cwd) => void mkdirSync(join(cwd, FAKE_MARKER)),
  prompts: {
    say: "say hello there friend",
    think: "think why",
    run: "run it",
    edit: "edit it",
    ask: "ask me",
    two: "two things",
    slow: "slow work",
    crash: "crash now",
    fail: "fail now",
  },
  said: "hello there friend",
});

describe("the fake agent's own ways", () => {
  const folders = tempFolders();
  const cores: Core[] = [];
  afterAll(async () => {
    for (const core of cores) await core.stop();
    folders.clean();
  });
  const start = (options = QUICK) => {
    const adapter = new FakeAdapter(options);
    const core = startCore(folders.make(), [adapter]);
    cores.push(core);
    return { ...core, adapter };
  };

  test("says that it is fake, once", async () => {
    const { create, sessions, settled, adapter } = start();
    expect(await adapter.health()).toMatchObject({ version: "fake" });
    const { id, title } = await create("say hi");
    expect(title).toBe("FAKE say hi");
    await settled(id);
    await sessions.detach(id);
    expect((await sessions.attach(id)).title).toBe("FAKE say hi");
  });

  test.each([
    ["Fix the login, please", "Fix the login, please"],
    ["SAY loud", "loud"],
    ["say", "Hello from the fake agent."],
  ])("answers %p", async (prompt, answer) => {
    const { create, settled, texts } = start();
    const { id } = await create(prompt);
    await settled(id);
    expect(texts(id, "assistant_text")).toEqual([answer]);
  });

  test.each([
    ["ask text", { value: "main" }, "You said main."],
    ["ask note", { value: "Hi" }, "You said Hi."],
    [
      "ask several",
      { answers: { food: ["Soup"], extras: ["Water", "Cake"] } },
      "You said Soup, then Water and Cake.",
    ],
  ])("%p can be answered, or not", async (prompt, given, answer) => {
    const { create, pending, approvals, settled, texts, send } = start();
    const { id } = await create(prompt);
    const [first] = await pending(id);
    await approvals.resolve(first?.id ?? "", { decision: "allow_once", ...given }, "d_1");
    await settled(id);
    await send(id, prompt);
    const [second] = await pending(id);
    await approvals.resolve(second?.id ?? "", { decision: "deny" }, "d_1");
    await settled(id);
    expect(texts(id, "assistant_text")).toEqual([answer, "You did not answer."]);
  });

  test("risky asks for something dangerous, and never does it", async () => {
    const { create, pending, approvals, settled, items, cwd } = start();
    const build = join(cwd, "build");
    mkdirSync(build);
    const { id } = await create("risky");
    const [question] = await pending(id);
    expect(question).toMatchObject({ command: "rm -rf build", destructive: true });
    await approvals.resolve(question?.id ?? "", { decision: "allow_once" }, "d_1");
    expect(await settled(id)).toBe("idle");
    expect(existsSync(build)).toBe(true);
    const card = items(id).find((item) => item.kind === "tool_call");
    expect(card?.tool?.resultPreview).toContain("not really");
  });

  test("edit more asks about a long change to a second file", async () => {
    const { create, pending, sessions } = start();
    const { id } = await create("edit more");
    const [question] = await pending(id);
    const added = question?.files?.[1]?.diff?.match(/^\+/gm);
    expect(added?.length).toBe(250);
    expect(question?.files?.map(({ additions }) => additions)).toEqual([1, 250]);
    await sessions.stop(id);
  });

  test("long makes 500 items", async () => {
    const { create, settled, texts } = start();
    const { id } = await create("long");
    await settled(id);
    const all = texts(id, "assistant_text");
    expect([all.length, all[0], all.at(-1)]).toEqual([LONG_ITEMS, "Item 1", "Item 500"]);
  });

  test("slow ends by itself, too", async () => {
    const { create, settled, items } = start({ stepMs: 0, slowMs: 1 } as typeof QUICK);
    const { id } = await create("slow");
    expect(await settled(id)).toBe("idle");
    expect(items(id).find((item) => item.kind === "tool_call")?.status).toBe("done");
  });

  test("a summary tells a finished run from a stopped one", async () => {
    const { create, pending, sessions, send, settled, texts } = start();
    const { id } = await create("run");
    await pending(id);
    await sessions.stop(id);
    await send(id, "say hi");
    await settled(id);
    expect(texts(id, "turn_summary")).toEqual(["Stopped", "Done"]);
  });

  test("both commands of `two` leave their line", async () => {
    const { create, pending, approvals, settled, cwd } = start();
    const { id } = await create("two");
    for (const { id: question } of await pending(id, 2)) {
      await approvals.resolve(question, { decision: "allow_once" }, "d_1");
    }
    await settled(id);
    const lines = readFileSync(join(cwd, FAKE_MARKER), "utf8").trim().split("\n").sort();
    expect(lines).toEqual(["the first", "the second"]);
  });

  test("remembers its sessions by folder", async () => {
    const { adapter, create, cwd } = start();
    const { nativeId } = await create();
    expect(await adapter.history(cwd)).toMatchObject([{ nativeId, cwd }]);
    expect(await adapter.history()).toHaveLength(1);
    expect(await adapter.history("/elsewhere")).toEqual([]);
  });

  test("refuses messages and answers that it can't use", async () => {
    const { adapter, cwd } = start();
    const nothing = () => undefined;
    const sink = { emit: nothing, ask: nothing, withdraw: nothing, exited: nothing };
    const session = await adapter.attach({ sessionId: "s_1", cwd, title: "x" }, sink);
    const answer = session.resolve(approval("a"), { decision: "allow_once" });
    await expect(answer).rejects.toBeInstanceOf(NotDeliveredError);
    await session.detach();
    const message = { text: "say hi", clientMsgId: "cm_1", disposition: "auto" } as const;
    await expect(session.send(message)).rejects.toBeInstanceOf(NotDeliveredError);
  });
});
