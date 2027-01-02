// The app's own sync code against the real hub, over a line that is slow and breaks at any moment.
// Whatever gets lost, the phone ends up with the daemon's state. PLAN.md M2-05.
import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";
import type { ServerFrame } from "@cockpit/protocol";
import * as fc from "fast-check";
import { Sync } from "../../../apps/mobile/src/net/sync.ts";
import { Hub } from "../src/hub.ts";
import { Store } from "../src/store.ts";
import { fakeClock } from "./helpers/clock.ts";
import { view } from "./helpers/phone.ts";
import { approval, item, quietLog, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const pick = fc.nat({ max: 2 });
const step = fc.oneof(
  { weight: 4, arbitrary: fc.record({ do: fc.constant("connect" as const) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("cut" as const) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("restart" as const) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant("open" as const), s: pick }) },
  { weight: 6, arbitrary: fc.record({ do: fc.constant("deliver" as const), count: pick }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant("older" as const), s: pick }) },
  // The daemon reads the answer, the answer arrives, or it gets lost.
  { weight: 3, arbitrary: fc.record({ do: fc.constant("read" as const), at: pick }) },
  {
    weight: 4,
    arbitrary: fc.record({ do: fc.constant("land" as const), at: pick, ok: fc.boolean() }),
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("wait" as const) }) },
  {
    weight: 10,
    arbitrary: fc.record({
      do: fc.constantFrom("text", "start", "end", "ask", "answer", "title"),
      s: pick,
      i: pick,
    }),
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constantFrom("remove", "add"), s: pick, i: pick }) },
);

test("property: the app ends with the daemon's state over any unreliable line", async () => {
  const { log } = quietLog();
  const store = new Store({ path: join(folders.make(), "state.db"), log });
  const used = { reloads: 0, replays: 0, lateAnswers: 0, lostAnswers: 0, olderPages: 0 };
  let run = 0;
  await fc.assert(
    fc.asyncProperty(
      fc.array(step, { maxLength: 80, size: "max" }),
      fc.integer({ min: 1, max: 60 }),
      fc.boolean(),
      async (steps, ringSize, isLoaded) => {
        run += 1;
        const clock = fakeClock();
        const newHub = () => new Hub({ store, log, ringSize, schedule: clock.schedule });
        let hub = newHub();
        const ids = [0, 1, 2].map((n) => `s_${run}_${n}`);
        for (const id of ids) hub.emit({ type: "session_upsert", session: session(id) });

        interface Request {
          read: () => void;
          land: (ok: boolean) => void;
        }
        const requests: Request[] = [];
        /** A request whose answer is read at one time, and arrives at a later one. */
        const request = <T>(work: () => T): Promise<T> =>
          new Promise((resolve, reject) => {
            let answer: { value: T } | undefined;
            const read = () => {
              answer ??= { value: structuredClone(work()) };
            };
            requests.push({
              read,
              land: (ok) => {
                if (answer) used.lateAnswers += 1;
                read();
                if (ok && answer) resolve(answer.value);
                else {
                  used.lostAnswers += 1;
                  reject(new Error("lost"));
                }
              },
            });
          });
        const sync = new Sync({
          loadInbox: () => request(() => hub.inboxSnapshot()),
          // Small pages, so that there is often an older part.
          loadItems: (id, before) => request(() => hub.itemsPage(id, before ?? null, 2)),
          ...{ onChange: () => undefined, schedule: clock.schedule },
        });
        const settle = async () => {
          for (let n = 0; n < 12; n++) await Promise.resolve();
        };

        /** Frames on their way to the phone. Null while there is no connection. */
        let line: { frames: ServerFrame[]; leave: () => void; greeted: boolean } | null = null;
        const cut = () => {
          line?.leave();
          line = null;
          sync.lineLost();
        };
        const connect = () => {
          if (line) return;
          const { agents, seq } = hub.inboxSnapshot();
          const daemon = { id: store.daemonId, name: "Mac", version: "1" };
          const frames: ServerFrame[] = [{ type: "hello", seq, daemon, agents, time: 1 }];
          line = { frames, leave: () => undefined, greeted: false };
        };
        const deliver = () => {
          const frame = line?.frames.shift();
          if (!line || !frame) return;
          sync.take(structuredClone(frame));
          if (frame.type !== "hello") return;
          const { frames } = line;
          const missed = hub.resume(sync.state.lastSeq);
          if (missed.type === "resync") {
            used.reloads += 1;
            frames.push({ type: "resync", fromSeq: missed.fromSeq });
          } else {
            if (missed.events.length > 0) used.replays += 1;
            frames.push(...missed.events);
          }
          frames.push({ type: "heartbeat", seq: hub.currentSeq, at: 1 });
          line.leave = hub.subscribe((event) => void frames.push(event));
        };
        const opened = new Set<string>();
        const open = (id: string) => {
          opened.add(id);
          // A page that got lost is opened again at the end, as a person would.
          void sync.openSession(id).catch(() => undefined);
        };

        /** Lets everything arrive that is still on its way. */
        const drain = async () => {
          for (let quiet = 0; quiet < 3; quiet++) {
            while (line?.frames.length || requests.length) {
              quiet = 0;
              deliver();
              requests.shift()?.land(true);
              await settle();
            }
            clock.advance(2_000);
            await settle();
          }
        };
        // Often the trouble starts when the phone has already loaded everything.
        if (isLoaded) {
          connect();
          await drain();
        }
        const older = (id: string) => void sync.loadOlder(id).catch(() => undefined);

        let count = 0;
        for (const each of steps) {
          count += 1;
          if (each.do === "connect") connect();
          else if (each.do === "cut") cut();
          else if (each.do === "restart") {
            hub.close();
            cut();
            hub = newHub();
          } else if (each.do === "deliver") for (let n = 0; n <= each.count; n++) deliver();
          else if (each.do === "read") requests[each.at % requests.length]?.read();
          else if (each.do === "land")
            requests.splice(each.at % requests.length, 1)[0]?.land(each.ok);
          else if (each.do === "wait") clock.advance(2_000);
          else if (each.do === "open") open(ids[each.s] ?? "");
          else if (each.do === "older") older(ids[each.s] ?? "");
          else {
            const sessionId = ids[each.s] ?? "";
            const itemId = `${sessionId}_i${each.i}`;
            const { seq: _seq, ...body } = item(itemId, 0, { sessionId, text: `t${count}` });
            if (each.do === "text") {
              const delta = `${count},`;
              hub.emit({ type: "item_delta", sessionId, itemId, delta, channel: "text" });
            } else if (each.do === "start") {
              hub.emit({ type: "item_start", item: { ...body, status: "streaming" } });
            } else if (each.do === "end") {
              hub.emit({ type: "item_end", sessionId, itemId, item: { ...body, status: "done" } });
            } else if (each.do === "title") {
              hub.emit({ type: "session_patch", sessionId, patch: { title: `n${count}` } });
            } else if (each.do === "ask") {
              const extra = { sessionId, createdAt: each.i };
              const asked = approval(`a_${run}_${count}`, extra);
              hub.emit({ type: "approval_request", approval: asked });
            } else if (each.do === "answer") {
              const waiting = hub.inboxSnapshot().approvals[each.i];
              if (waiting) {
                const { id: approvalId, sessionId: from } = waiting;
                const resolution = { decision: "deny", by: "phone", at: count } as const;
                hub.emit({ type: "approval_resolved", approvalId, sessionId: from, resolution });
              }
            } else if (each.do === "remove") hub.emit({ type: "session_removed", sessionId });
            else if (!hub.getSession(sessionId)) {
              hub.emit({ type: "session_upsert", session: session(sessionId) });
            }
          }
          await settle();
        }

        // The line is good from now on.
        connect();
        await drain();
        const alive = [...opened].filter((id) => hub.getSession(id));
        // One that was removed and came back is opened by hand again.
        for (const id of alive) if (!sync.state.itemsBySession[id]) open(id);
        await drain();

        for (const id of alive) {
          while (sync.hasOlder(id)) {
            used.olderPages += 1;
            older(id);
            await drain();
          }
        }

        const { sessions, approvals, seq } = hub.inboxSnapshot();
        const expected = view({
          sessions: Object.fromEntries(sessions.map((s) => [s.id, s])),
          approvals: Object.fromEntries(approvals.map((a) => [a.id, a])),
          itemsBySession: Object.fromEntries(
            alive.map((id) => [id, hub.itemsPage(id, null, 1_000).items]),
          ),
        });
        expect(sync.hasLoaded).toBe(true);
        expect(sync.state.lastSeq).toBe(seq);
        expect(view(sync.state)).toEqual(expected);
        cut();
        for (const id of ids) hub.emit({ type: "session_removed", sessionId: id });
        hub.close();
      },
    ),
    { numRuns: 1_000 },
  );
  // Make sure that each kind of trouble really happened.
  expect(Object.entries(used).filter(([, times]) => times <= 50)).toEqual([]);
}, 60_000);
