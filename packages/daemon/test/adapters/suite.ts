// What every adapter must do, whichever agent is behind it. The numbers are those of PLAN.md 19.3 and
// docs/COCKPIT_PLAN.md 14.12. Each adapter's own test calls this with prompts that fit its agent.
import { afterAll, describe, expect, test } from "bun:test";
import type { AgentAdapter } from "../../src/adapters/types.ts";
import { type Core, startCore } from "../helpers/core.ts";
import { tempFolders } from "../helpers/samples.ts";

export interface AdapterUnderTest {
  adapter: AgentAdapter;
  /** How many agent processes are open now. */
  openSessions: () => number;
}

export interface SuiteOptions {
  make: () => AdapterUnderTest;
  /** The Mac command that continues a session with this native id. */
  handoff: (nativeId: string) => string;
  /** True once the command behind `prompts.run` has run in this folder. */
  didRun: (cwd: string) => boolean;
  /** Makes the command behind `prompts.run` fail in this folder. */
  breakRun: (cwd: string) => void;
  prompts: Record<
    "say" | "think" | "run" | "edit" | "ask" | "two" | "slow" | "crash" | "fail",
    string
  >;
  /** What the agent answers to `prompts.say`. */
  said: string;
  /** For an agent that can only ask two things at once from a script, and asks about that first. */
  asksForScript?: boolean;
}

const ALLOW = { decision: "allow_once" } as const;
const DENY = { decision: "deny" } as const;

export function adapterSuite(name: string, options: SuiteOptions): void {
  const { prompts } = options;
  const folders = tempFolders();
  const cores: Core[] = [];
  const start = () => {
    const made = options.make();
    const core = startCore(folders.make(), [made.adapter]);
    cores.push(core);
    return { ...core, ...made };
  };
  /** Starts a session and waits for its first question. */
  const startAndAsk = async (prompt: string) => {
    const core = start();
    const { id } = await core.create(prompt);
    const open = await core.pending(id);
    const first = open[0]?.id ?? "";
    const card = () => core.items(id).find((item) => item.kind === "tool_call");
    return { ...core, id, open, first, card };
  };

  afterAll(async () => {
    for (const core of cores) await core.stop();
    folders.clean();
  });

  describe(`${name}: every adapter`, () => {
    test("C1 health tells the version and what it can do", async () => {
      const health = await start().adapter.health();
      expect(health).toMatchObject({ available: true, version: expect.any(String) });
      expect(health.capabilities).toBeDefined();
    });

    test("C3 there is at least one model", async () => {
      const { models } = await start().adapter.models();
      expect(models.length).toBeGreaterThan(0);
    });

    test("C4 a new session gets a native id and is ready", async () => {
      const { create } = start();
      const session = await create();
      expect(session.nativeId).not.toBe("");
      expect(session.status).toBe("idle");
    });

    test("C6, C7 a prompt starts a run, and the streamed text adds up", async () => {
      const { create, send, settled, texts, events } = start();
      const { id } = await create();
      expect(await send(id, prompts.say)).toBe("started");
      expect(await settled(id)).toBe("idle");
      expect(texts(id, "assistant_text")).toEqual([options.said]);
      const streamed = events.map((e) => (e.type === "item_delta" ? e.delta : "")).join("");
      expect(streamed).toBe(options.said);
      const statuses = events.flatMap((e) => (e.type === "session_status" ? [e.status] : []));
      expect(statuses).toEqual(["connecting", "idle", "running", "idle"]);
    });

    test("C8 thinking is an item of its own", async () => {
      const { create, settled, texts } = start();
      const { id } = await create(prompts.think);
      await settled(id);
      expect(texts(id, "thinking")).toHaveLength(1);
      expect(texts(id, "assistant_text")).toHaveLength(1);
    });

    test("C9, C12, C31 a tool waits for a yes, and only then runs", async () => {
      const { id, first, card, cwd, approvals, settled, status } = await startAndAsk(prompts.run);
      expect(status(id)).toBe("needs_you");
      expect(card()).toMatchObject({ status: "streaming", approvalId: first });
      expect(options.didRun(cwd)).toBe(false);
      await approvals.resolve(first, ALLOW, "d_1");
      expect(await settled(id)).toBe("idle");
      expect(options.didRun(cwd)).toBe(true);
      expect(card()).toMatchObject({ status: "done", durationMs: expect.any(Number) });
      expect(card()?.tool?.isError).not.toBe(true);
    });

    test("C10 a tool that fails is marked, and the run goes on", async () => {
      const core = start();
      options.breakRun(core.cwd);
      const { id } = await core.create(prompts.run);
      const [question] = await core.pending(id);
      await core.approvals.resolve(question?.id ?? "", ALLOW, "d_1");
      expect(await core.settled(id)).toBe("idle");
      const card = core.items(id).find((item) => item.kind === "tool_call");
      expect(card).toMatchObject({ status: "error", tool: { isError: true } });
    });

    test("C13, C33 a denied tool never runs, and shows as denied", async () => {
      const { id, first, card, cwd, approvals, settled, texts } = await startAndAsk(prompts.run);
      const answer = { decision: "deny_with_message", message: "Use bun instead" };
      await approvals.resolve(first, answer, "d_1");
      expect(await settled(id)).toBe("idle");
      expect(options.didRun(cwd)).toBe(false);
      expect(card()).toMatchObject({ status: "done", tool: { outcome: "denied" } });
      expect(card()?.tool?.isError).not.toBe(true);
      expect(texts(id, "assistant_text").join(" ")).toContain("Use bun instead");
    });

    test("C11, C14 an edit shows its files before the yes, and a diff after it", async () => {
      const { id, open, first, approvals, settled, items } = await startAndAsk(prompts.edit);
      expect(open[0]).toMatchObject({ kind: "file_change", risk: ["writes_files"] });
      expect(open[0]?.files?.[0]?.diff).toContain("@@");
      expect(items(id).some((item) => item.kind === "diff")).toBe(false);
      await approvals.resolve(first, ALLOW, "d_1");
      await settled(id);
      const diff = items(id).find((item) => item.kind === "diff")?.diff;
      expect(diff?.files[0]).toMatchObject({ path: open[0]?.files?.[0]?.path });
      expect(diff?.files[0]?.hunks?.length).toBeGreaterThan(0);
    });

    test("C15 the chosen option reaches the agent", async () => {
      const { id, open, first, approvals, settled, texts } = await startAndAsk(prompts.ask);
      const value = open[0]?.options?.[1] ?? "";
      await approvals.resolve(first, { ...ALLOW, value }, "d_1");
      await settled(id);
      expect(texts(id, "assistant_text").join(" ")).toContain(value);
    });

    test("C16, C17, C35 messages during a run arrive in order, with their own ids", async () => {
      const { id, first, approvals, send, settled, items, hub } = await startAndAsk(prompts.run);
      expect(await send(id, `${prompts.say} later`, "follow_up")).toBe("queued");
      expect(await send(id, "be careful", "steer")).toBe("steered");
      const queue = { steering: ["be careful"], followUp: [`${prompts.say} later`] };
      expect(hub.getSession(id)?.queue).toEqual(queue);
      await approvals.resolve(first, ALLOW, "d_1");
      expect(await settled(id)).toBe("idle");
      const mine = items(id).filter((item) => item.kind === "user_message");
      expect(mine.map((item) => item.text)).toEqual([
        prompts.run,
        "be careful",
        `${prompts.say} later`,
      ]);
      expect(mine.slice(1).map((item) => item.clientMsgId)).toEqual(["cm_2", "cm_1"]);
      expect(hub.getSession(id)?.queue).toBeUndefined();
    });

    test("C18 stop ends a long run at once, and nothing stays open", async () => {
      const { create, until, sessions, status, items, send } = start();
      const { id } = await create(prompts.slow);
      await until(() => items(id).some((item) => item.kind === "tool_call"));
      await send(id, "more", "follow_up");
      expect(await sessions.stop(id)).toEqual({ clearedQueue: ["more"] });
      expect(status(id)).toBe("idle");
      expect(items(id).filter((item) => item.status === "streaming")).toEqual([]);
      const card = items(id).find((item) => item.kind === "tool_call");
      expect(card?.tool).toMatchObject({ outcome: "stopped" });
    });

    test("C32 stop during an approval finishes within 2 seconds, and nothing runs", async () => {
      const { id, first, cwd, sessions, approvals, status, store } = await startAndAsk(prompts.run);
      const started = performance.now();
      await sessions.stop(id);
      expect(performance.now() - started).toBeLessThan(2_000);
      expect(status(id)).toBe("idle");
      expect(store.getApproval(first)?.status).toBe("cancelled");
      await expect(approvals.resolve(first, ALLOW, "d_1")).rejects.toThrow();
      expect(options.didRun(cwd)).toBe(false);
    });

    test("C19, C20 title, model and thinking can change", async () => {
      const { adapter, create, hub, cwd } = start();
      const { id } = await create();
      const sink = {
        emit: hub.emit.bind(hub),
        ask: () => undefined,
        withdraw: () => undefined,
        exited: () => undefined,
      };
      const session = await adapter.attach({ sessionId: id, cwd, title: "Shop" }, sink);
      const model = (await adapter.models()).models.at(-1)?.id ?? "";
      await session.configure({ title: "New name", model, approvalMode: "ask" });
      expect(hub.getSession(id)).toMatchObject({ title: "New name", model });
      await session.detach();
    });

    test("C22 when the agent dies, its questions close and the history stays", async () => {
      const { create, settled, items, hub, openSessions, send } = start();
      const { id } = await create(prompts.crash);
      expect(await settled(id)).toBe("error");
      expect(hub.getSession(id)?.error).toBeTruthy();
      expect(hub.pendingApprovals(id)).toEqual([]);
      expect(openSessions()).toBe(0);
      const before = items(id);
      expect(before.length).toBeGreaterThan(0);
      expect(before.filter((item) => item.status === "streaming")).toEqual([]);
      await send(id, prompts.say);
      expect(await settled(id)).toBe("idle");
      expect(items(id).slice(0, before.length)).toEqual(before);
    });

    test("a run that fails says why, and the session still works", async () => {
      const { create, settled, hub, texts, send, openSessions } = start();
      const { id } = await create(prompts.fail);
      expect(await settled(id)).toBe("error");
      expect(texts(id, "error")).toEqual([hub.getSession(id)?.error ?? ""]);
      expect(openSessions()).toBe(1);
      await send(id, prompts.say);
      expect(await settled(id)).toBe("idle");
      expect(hub.getSession(id)?.error).toBeUndefined();
    });

    test("C24 the handoff command continues this session", async () => {
      const { adapter, create } = start();
      const session = await create();
      expect(adapter.handoffCommand(session)).toBe(options.handoff(session.nativeId));
    });

    test("C36 shutdown closes every process, even in the middle of a run", async () => {
      const { adapter, create, openSessions } = start();
      await create();
      await create(prompts.slow);
      expect(openSessions()).toBe(2);
      await adapter.shutdown();
      expect(openSessions()).toBe(0);
    });

    test("C38 two open questions can both be answered", async () => {
      const core = start();
      const { approvals, status, settled, items } = core;
      const { id } = await core.create(prompts.two);
      if (options.asksForScript) {
        const [script] = await core.pending(id);
        await approvals.resolve(script?.id ?? "", ALLOW, "d_1");
      }
      const open = await core.pending(id, 2);
      await approvals.resolve(open[1]?.id ?? "", DENY, "d_1");
      expect(status(id)).toBe("needs_you");
      await approvals.resolve(open[0]?.id ?? "", ALLOW, "d_1");
      expect(await settled(id)).toBe("idle");
      const asked = open.map((approval) => approval.id);
      const cards = items(id).filter(({ approvalId }) => asked.includes(approvalId ?? ""));
      expect(cards.map((item) => item.tool?.outcome === "denied")).toEqual([false, true]);
    });
  });
}
