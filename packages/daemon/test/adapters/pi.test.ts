// The pi adapter with the real pi program and a stand-in model. Spec: PLAN.md M3-04 and M3-06.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PiAdapter, type PiAdapterOptions, readModel } from "../../src/adapters/pi.ts";
import { whyAllowed } from "../../src/approvals.ts";
import type { AgentConfig } from "../../src/config.ts";
import { type Core, startCore } from "../helpers/core.ts";
import {
  lastMessage,
  PI,
  piHome,
  pretendPi,
  REAL_PI_MS,
  type Reply,
  startModel,
} from "../helpers/real-pi.ts";
import { quietLog, tempFolders } from "../helpers/samples.ts";
import { adapterSuite } from "./suite.ts";

setDefaultTimeout(REAL_PI_MS);
const MARKER = "marker.txt";
const folders = tempFolders();
const adapters: PiAdapter[] = [];
const cores: Core[] = [];

/** Picks what to do by the last message, so that it works for every session at once. */
const model = startModel((request) => {
  const { role, text } = lastMessage(request);
  if (role === "tool") return `The tool said: ${text}`;
  const [word = "", ...rest] = text.split(" ");
  const two = ["first", "second"].map((name) => `tools.bash({command:"echo ${name}"})`);
  const replies: Record<string, Reply | undefined> = {
    say: rest.join(" "),
    think: { thinking: "Let me see.", text: "I thought about it." },
    run: [["bash", { command: `echo ran >> ${MARKER}` }]],
    edit: [["write", { path: "hello.ts", content: 'console.log("hello");\n' }]],
    two: [["codemode", { code: `await Promise.allSettled([${two.join(", ")}])` }]],
    slow: [["bash", { command: "echo $$; sleep 60" }]],
    both: [
      ["bash", { command: `echo one >> ${MARKER}` }],
      ["bash", { command: `echo two >> ${MARKER}` }],
    ],
    put: [["write", { path: rest.join(" "), content: "new" }]],
    look: [["bash", { command: rest.join(" ") }]],
    fail: { status: 400 },
  };
  return replies[word] ?? `I heard: ${text}`;
});

const EXTENSION = `export default (pi) => {
  const textOf = ({ content }) => typeof content === "string" ? content : content.map((c) => c.text ?? "").join("");
  // Not awaited: pi 1.2.0 reads no answers before this handler is done, so it would end itself.
  pi.on("session_start", (_event, ctx) => {
    void ctx.ui.confirm("Too early", "Nobody can answer this yet");
  });
  pi.on("context", async ({ messages }, ctx) => {
    if (textOf(messages.at(-1)) !== "ask me") return undefined;
    const colour = await ctx.ui.select("Which colour?", ["red", "green", "blue"]);
    return { messages: [...messages, { role: "user", content: "picked " + colour, timestamp: Date.now() }] };
  });
  pi.on("message_end", ({ message }) => {
    if (message.role === "assistant" && textOf(message).includes("crash")) process.exit(3);
  });
  pi.registerCommand("name", {
    description: "x",
    handler: async (_args, ctx) => {
      const name = await ctx.ui.input("Your name?");
      ctx.ui.notify("Hello " + name, "warning");
    },
  });
};`;

function makeAdapter(extra: Partial<PiAdapterOptions> = {}, config: Partial<AgentConfig> = {}) {
  const root = realpathSync(folders.make());
  const extension = join(root, "extension.ts");
  writeFileSync(extension, EXTENSION);
  const extraArgs = ["--extension", extension, "--tools", "+codemode", "--model", "local/stand-in"];
  const adapter = new PiAdapter({
    config: { binary: PI, extraArgs, ...config },
    ...{ env: piHome(root, model.url), log: quietLog().log, ...extra },
  });
  adapters.push(adapter);
  return adapter;
}

afterAll(async () => {
  for (const core of cores) await core.stop();
  await Promise.all(adapters.map((adapter) => adapter.shutdown()));
  model.stop();
  folders.clean();
});

adapterSuite("pi", {
  make: () => {
    const adapter = makeAdapter();
    return { adapter, openSessions: () => adapter.openSessions };
  },
  handoff: (nativeId) => `pi --session ${nativeId}`,
  didRun: (cwd) => existsSync(join(cwd, MARKER)),
  breakRun: (cwd) => void mkdirSync(join(cwd, MARKER)),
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
  asksForScript: true,
});

const ALLOW = { decision: "allow_once" } as const;

function start(extra?: Partial<PiAdapterOptions>, config?: Partial<AgentConfig>) {
  const adapter = makeAdapter(extra, config);
  const core = startCore(folders.make(), [adapter], { allows: whyAllowed });
  cores.push(core);
  return { ...core, adapter };
}

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Starts a long command, says yes to it, and waits until it runs. */
async function startLong(extra?: Partial<PiAdapterOptions>) {
  const core = start(extra);
  const { id } = await core.create("slow work");
  const [question] = await core.pending(id);
  await core.approvals.resolve(question?.id ?? "", ALLOW, "d_1");
  // The command prints its process id first.
  const pid = await core.until(() =>
    core
      .items(id)
      .reduce((found, { tool }) => found || Number.parseInt(tool?.resultPreview ?? "", 10), 0),
  );
  expect(isAlive(pid)).toBe(true);
  return { ...core, id, pid };
}

test("a model is only called free if its provider says so", () => {
  const model = { provider: "hub", id: "big", name: "Big" };
  const read = (extra: object) => readModel({ ...model, ...extra }, ["low", "max"]);
  expect(read({ cost: { input: 0.3, output: 1.2 } })).toEqual({
    ...{ id: "hub/big", name: "Big", provider: "hub", isFree: false, levels: ["low", "max"] },
    price: { input: 0.3, output: 1.2 },
  });
  for (const cost of [undefined, { input: 0, output: 0 }, { input: "1", output: 2 }]) {
    const unknown = read({ cost });
    expect(unknown.isFree).toBe(false);
    expect(unknown).not.toHaveProperty("price");
  }
  expect(read({ id: "small:free", name: "" })).toMatchObject({ name: "small:free", isFree: true });
});

describe("pi's own ways", () => {
  test("stop ends a command that is already running", async () => {
    const { id, pid, sessions, status, items } = await startLong();
    await sessions.stop(id);
    expect(status(id)).toBe("idle");
    expect(isAlive(pid)).toBe(false);
    const card = items(id).find((item) => item.kind === "tool_call");
    expect(card?.tool?.outcome).toBe("stopped");
  });

  test("closing the session ends its command, too", async () => {
    const { pid, sessions, adapter } = await startLong();
    await sessions.shutdown();
    expect(isAlive(pid)).toBe(false);
    expect(adapter.openSessions).toBe(0);
  });

  test("stop at the first question also covers the second one", async () => {
    const { create, sessions, pending, status, store, cwd, events } = start();
    const { id } = await create("both of them");
    const [first] = await pending(id);
    await sessions.stop(id);
    expect(status(id)).toBe("idle");
    expect(store.getApproval(first?.id ?? "")?.status).toBe("cancelled");
    expect(events.filter((event) => event.type === "approval_request")).toHaveLength(1);
    expect(existsSync(join(cwd, MARKER))).toBe(false);
  });

  test("stop twice, and when nothing runs, is fine", async () => {
    const { create, sessions, status, pending, send, settled } = start();
    const { id } = await create("run it");
    await pending(id);
    await Promise.all([sessions.stop(id), sessions.stop(id)]);
    expect(await sessions.stop(id)).toEqual({ clearedQueue: [] });
    expect(status(id)).toBe("idle");
    await send(id, "say still here");
    expect(await settled(id)).toBe("idle");
  });

  test("a message that starts with ! is only a message", async () => {
    const { create, settled, cwd, texts } = start();
    const { id } = await create(`!touch ${MARKER}`);
    await settled(id);
    expect(texts(id, "assistant_text")).toEqual([`I heard: !touch ${MARKER}`]);
    expect(existsSync(join(cwd, MARKER))).toBe(false);
  });

  test("a closed session goes on where it was", async () => {
    const { create, settled, sessions, send, texts, hub } = start();
    const { id, nativeId } = await create("say remember the milk");
    await settled(id);
    await sessions.detach(id);
    const before = model.requests.length;
    await send(id, "say what was it");
    await settled(id);
    expect(model.requests.slice(before).join("")).toContain("remember the milk");
    expect(hub.getSession(id)).toMatchObject({ nativeId, model: "local/stand-in" });
    expect(texts(id, "assistant_text")).toEqual(["remember the milk", "what was it"]);
  });

  test("a command of an extension asks, and ends without a run", async () => {
    const { create, send, pending, approvals, until, texts, items, status } = start({ sendMs: 50 });
    const { id } = await create();
    expect(await send(id, "/name")).toBe("started");
    const [question] = await pending(id);
    expect(question).toMatchObject({ kind: "input", title: "Your name?" });
    await approvals.resolve(question?.id ?? "", { ...ALLOW, value: "Ann" }, "d_1");
    await until(() => status(id) === "idle");
    expect(texts(id, "user_message")).toEqual(["/name"]);
    const notice = items(id).find((item) => item.kind === "notice");
    expect(notice?.notice?.text).toBe("Hello Ann");
  });

  test("stop also closes the question of such a command", async () => {
    const { create, send, pending, sessions, status, hub } = start({ sendMs: 50 });
    const { id } = await create();
    await send(id, "/name");
    await pending(id);
    await sessions.stop(id);
    expect(status(id)).toBe("idle");
    expect(hub.pendingApprovals(id)).toEqual([]);
  });

  test("an unknown model is refused, and the session goes on", async () => {
    const { adapter, cwd, log } = start();
    const nothing = () => undefined;
    const sink = { emit: nothing, ask: nothing, withdraw: nothing, exited: nothing };
    const session = await adapter.attach({ sessionId: "s_1", cwd, title: "x" }, sink);
    await expect(session.configure({ model: "nobody/none" })).rejects.toMatchObject({
      ...{ code: "agent_unavailable", message: expect.stringContaining("pi said no") },
    });
    await session.configure({ thinking: "high" });
    await session.detach();
    expect(log).toBeDefined();
  });

  test("a command that only looks runs without a question, and one that does more asks", async () => {
    const { create, send, settled, texts, hub, store, pending, cwd, sessions } = start();
    writeFileSync(join(cwd, "apples.txt"), "");
    const { id } = await create("look ls -l");
    await settled(id);
    expect(texts(id, "assistant_text").join()).toContain("apples.txt");
    expect(hub.pendingApprovals(id)).toEqual([]);
    expect(store.listAudit(5)).toMatchObject([{ action: "approval.auto", sessionId: id }]);
    await send(id, `look ls -l; touch ${MARKER}`);
    expect((await pending(id))[0]?.command).toBe(`ls -l; touch ${MARKER}`);
    await sessions.stop(id);
    expect(existsSync(join(cwd, MARKER))).toBe(false);
  });

  test("auto edits change ordinary files without a question, and no protected ones", async () => {
    const { create, send, settled, items, hub, pending, cwd, sessions } = start();
    const { id } = await create("put early.ts");
    await pending(id);
    await sessions.stop(id);
    sessions.setMode(id, "auto_edits");
    await send(id, "put src/new.ts");
    await settled(id);
    expect(readFileSync(join(cwd, "src/new.ts"), "utf8")).toBe("new");
    expect(items(id).flatMap(({ diff }) => diff?.files ?? [])).toMatchObject([
      { path: "src/new.ts", additions: 1 },
    ]);
    for (const path of [".env", "package.json", "../away.ts"]) {
      await send(id, `put ${path}`);
      await pending(id);
      await sessions.stop(id);
      expect(existsSync(join(cwd, path))).toBe(false);
    }
    sessions.setMode(id, "ask");
    await send(id, "put src/other.ts");
    expect(await pending(id)).toHaveLength(1);
    expect(hub.getSession(id)?.status).toBe("needs_you");
    await sessions.stop(id);
    expect(existsSync(join(cwd, "src/other.ts"))).toBe(false);
  });

  test.each(["still open", "closed in between"])(
    "an empty chat that is %s takes its first message",
    async (how) => {
      const { create, send, settled, items, hub, sessions } = start();
      const { id } = await create();
      expect(hub.getSession(id)).toMatchObject({ title: "shop", status: "idle" });
      expect(items(id)).toEqual([]);
      if (how !== "still open") await sessions.detach(id);
      await send(id, "say hello");
      await settled(id);
      expect(items(id).map(({ text }) => text)).toEqual(["say hello", "hello", "Done"]);
      expect(hub.getSession(id)).toMatchObject({ title: "say hello", status: "idle" });
      // pi knows the name too, and the chat goes on where it was.
      await sessions.detach(id);
      await send(id, "say bye");
      await settled(id);
      expect(items(id).length).toBe(6);
      expect(hub.getSession(id)?.title).toBe("say hello");
    },
  );

  test("lists the models of this pi", async () => {
    const { models } = await makeAdapter().models();
    expect(models).toEqual([
      {
        ...{ id: "local/stand-in", name: "Stand-in", provider: "local" },
        ...{ isFree: false, levels: [] },
      },
      {
        ...{ id: "local/thinker", name: "Thinker", provider: "local" },
        ...{ isFree: false, levels: ["low", "high", "max"] },
      },
    ]);
    expect(await makeAdapter().history()).toEqual([]);
  });

  test("a chat changes its model and level, also after it was closed, and keeps them", async () => {
    const { create, sessions, hub, send, settled } = start();
    const { id } = await create();
    const model = "local/thinker";
    const changed = await sessions.setModel(id, { model, thinking: "max" });
    expect(changed).toMatchObject({ model, modelDisplay: "Thinker", thinking: "max" });
    await sessions.detach(id);
    expect(await sessions.setModel(id, { thinking: "low" })).toMatchObject({
      model,
      thinking: "low",
    });
    await sessions.detach(id);
    await send(id, "say hello");
    await settled(id);
    expect(hub.getSession(id)).toMatchObject({ model, thinking: "low", status: "idle" });
    await expect(sessions.setModel(id, { model: "nobody/none" })).rejects.toThrow("pi said no");
    expect(hub.getSession(id)).toMatchObject({ model, status: "idle" });
  });

  test("a model that can't be asked for its levels does not hide the others", async () => {
    const list = ["a", "b"].map((id) => ({ provider: "hub", id, name: id, reasoning: true }));
    const code = `
      let now = "";
      onCommand(({ id, type, modelId }) => {
        if (type === "get_available_models") {
          return say({ type: "response", id, success: true, data: { models: ${JSON.stringify(list)} } });
        }
        if (type === "set_model" && modelId === "a") {
          return say({ type: "response", id, success: false, error: "No API key" });
        }
        if (type === "get_available_thinking_levels") {
          return say({ type: "response", id, success: true, data: { levels: ["high", 1] } });
        }
        reply(id);
      });`;
    const { models } = await makeAdapter({}, { binary: pretendPi(folders.make(), code) }).models();
    expect(models.map(({ id, levels }) => [id, levels])).toEqual([
      ["hub/a", []],
      ["hub/b", ["high"]],
    ]);
  });

  test("health explains a pi that is missing or broken", async () => {
    expect(await makeAdapter({}, { binary: "no-such-pi" }).health()).toMatchObject({
      ...{ available: false, detail: expect.stringContaining("not installed") },
    });
    const binary = pretendPi(folders.make(), "process.exit(1);");
    expect(await makeAdapter({}, { binary }).health()).toMatchObject({
      ...{ available: false, path: binary, detail: expect.stringContaining("does not work") },
    });
  });
});

describe("a pi that misbehaves", () => {
  const reply = `const data = { sessionId: "n1", steering: [], followUp: [], disposition: "started" };
    const ok = ({ id, type }) => say({ type: "response", command: type, id, success: true, data });`;

  test("is closed if it does not stop", async () => {
    const code = `${reply} onCommand((c) => c.type === "abort" || ok(c));`;
    const binary = pretendPi(folders.make(), code);
    const { create, sessions, status, adapter } = start({ stopMs: 50 }, { binary, extraArgs: [] });
    const { id } = await create("go");
    expect(status(id)).toBe("running");
    await sessions.stop(id);
    expect(status(id)).toBe("closed");
    expect(adapter.openSessions).toBe(0);
  });

  test("says no to a message, and the person hears why", async () => {
    const code = `${reply} onCommand((c) => c.type === "prompt"
      ? say({ type: "response", command: "prompt", id: c.id, success: false, error: "No API key" })
      : ok(c));`;
    const binary = pretendPi(folders.make(), code);
    const { create, send } = start({}, { binary, extraArgs: [] });
    const { id } = await create();
    await expect(send(id, "hi")).rejects.toMatchObject({ message: "pi said no: No API key" });
  });

  test("gets a no for a question that can't be read", async () => {
    const question = { type: "extension_ui_request", method: "input", id: "q9" };
    const broken = { ...question, title: "cockpit:approval:v1", placeholder: "{" };
    const code = `${reply} onCommand((c) => {
      if (c.type === "prompt") say(${JSON.stringify(broken)});
      if (c.type !== "extension_ui_response") return ok(c);
      say({ type: "agent_settled", aborted: c.cancelled === true && c.id === "q9" });
    });`;
    const binary = pretendPi(folders.make(), code);
    const { create, settled, texts, hub } = start({}, { binary, extraArgs: [] });
    const { id } = await create("go");
    await settled(id);
    expect(texts(id, "turn_summary")).toEqual(["Stopped"]);
    expect(hub.pendingApprovals(id)).toEqual([]);
  });
});

test("a deleted chat leaves no file of pi behind, and the project stays as it is", async () => {
  const root = folders.make();
  const home = piHome(root, model.url);
  const core = start({ env: home });
  const files = () => [...new Bun.Glob("**/*.jsonl").scanSync(join(root, "pi-agent/sessions"))];
  const first = await core.create("edit it");
  const [question] = await core.pending(first.id);
  await core.approvals.resolve(question?.id ?? "", ALLOW, "d_1");
  await core.settled(first.id);
  const other = await core.create("say hello");
  await core.settled(other.id);
  expect(files().length).toBe(2);
  await core.sessions.delete(first.id);
  expect(files().map((file) => file.includes(other.nativeId))).toEqual([true]);
  expect(existsSync(join(core.cwd, "hello.ts"))).toBe(true);
});
