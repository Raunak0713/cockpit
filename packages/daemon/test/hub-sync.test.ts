// The promise behind sync: whatever a phone misses, it ends up with the daemon's state. PLAN.md 7.2.
import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";
import type { DaemonEvent } from "@cockpit/protocol";
import * as fc from "fast-check";
import { type AppState, applyEvent, initialState } from "../../../apps/mobile/src/state/reducer.ts";
import { Hub } from "../src/hub.ts";
import { Store } from "../src/store.ts";
import { fakeClock } from "./helpers/clock.ts";
import { approval, item, quietLog, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

/** A phone that follows the rules in PLAN.md 7.2, and uses the app's own reducer. */
class Phone {
  state: AppState = initialState();
  private leave: (() => void) | null = null;

  constructor(private readonly sessionIds: string[]) {}

  connect(hub: Hub): void {
    if (this.leave) return;
    this.leave = hub.subscribe((event) => this.take(event));
    const resume = hub.resume(this.state.lastSeq);
    if (resume.type === "replay") resume.events.forEach((event) => void this.take(event));
    else this.reload(hub);
  }

  disconnect(): void {
    this.leave?.();
    this.leave = null;
  }

  private take(event: DaemonEvent): void {
    if (event.seq > this.state.lastSeq) this.state = applyEvent(this.state, event);
  }

  private reload(hub: Hub): void {
    const { seq, sessions, approvals, agents } = hub.inboxSnapshot();
    this.state = {
      ...initialState(),
      lastSeq: seq,
      agents,
      sessions: Object.fromEntries(sessions.map((s) => [s.id, s])),
      approvals: Object.fromEntries(approvals.map((a) => [a.id, a])),
      itemsBySession: Object.fromEntries(
        this.sessionIds.map((id) => [id, hub.itemsPage(id, null, 1_000).items]),
      ),
    };
  }
}

/** What can be compared: no empty lists, and no approvals that are already closed. */
function view(state: Pick<AppState, "sessions" | "itemsBySession" | "approvals">) {
  return JSON.parse(
    JSON.stringify({
      sessions: state.sessions,
      items: Object.fromEntries(
        Object.entries(state.itemsBySession).filter(
          ([id, items]) => items.length > 0 && state.sessions[id],
        ),
      ),
      approvals: Object.values(state.approvals)
        .filter((a) => a.status === "pending")
        .map((a) => a.id)
        .sort(),
    }),
  );
}

const pick = fc.nat({ max: 2 });
const step = fc.oneof(
  { weight: 2, arbitrary: fc.record({ do: fc.constant("connect" as const), phone: pick }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant("disconnect" as const), phone: pick }) },
  { weight: 6, arbitrary: fc.record({ do: fc.constant("text" as const), s: pick, i: pick }) },
  {
    weight: 3,
    arbitrary: fc.record({ do: fc.constant("wait" as const), ms: fc.nat({ max: 300 }) }),
  },
  {
    weight: 8,
    arbitrary: fc.record({
      do: fc.constantFrom("start", "end", "update", "ask", "answer", "status", "title"),
      s: pick,
      i: pick,
    }),
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constantFrom("remove", "add"), s: pick, i: pick }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constantFrom("restart", "crash") }) },
);

test("property: any mix of events, disconnects, resumes and restarts ends in the same state", () => {
  const { log } = quietLog();
  const store = new Store({ path: join(folders.make(), "state.db"), log });
  let run = 0;
  let resyncs = 0;
  let replays = 0;
  fc.assert(
    fc.property(
      fc.array(step, { maxLength: 80, size: "max" }),
      fc.integer({ min: 1, max: 30 }),
      (steps, ringSize) => {
        run++;
        const clock = fakeClock();
        const open = () => new Hub({ store, log, ringSize, schedule: clock.schedule });
        let hub = open();
        let count = 0;
        const ids = [0, 1, 2].map((n) => `s_${run}_${n}`);
        const phones = ids.map(() => new Phone(ids));

        const add = (id: string) => hub.emit({ type: "session_upsert", session: session(id) });
        const connect = (phone: Phone | undefined) => {
          const seen = phone?.state.lastSeq ?? 0;
          const { type } = hub.resume(seen);
          if (type === "resync") resyncs++;
          else if (seen < hub.currentSeq) replays++;
          phone?.connect(hub);
        };
        ids.forEach(add);
        phones.forEach(connect);

        for (const each of steps) {
          count++;
          if (each.do === "connect") connect(phones[each.phone]);
          else if (each.do === "disconnect") phones[each.phone]?.disconnect();
          else if (each.do === "wait") clock.advance(each.ms);
          else if (each.do === "restart" || each.do === "crash") {
            if (each.do === "restart") hub.close();
            clock.drop();
            for (const phone of phones) phone.disconnect();
            hub = open();
          } else if ("s" in each) {
            const sessionId = ids[each.s] ?? "";
            const itemId = `${sessionId}_i${each.i}`;
            const { seq: _seq, ...body } = item(itemId, 0, { sessionId, text: `t${count}` });
            if (each.do === "text") {
              hub.emit({
                type: "item_delta",
                sessionId,
                itemId,
                delta: `${count},`,
                channel: "text",
              });
            } else if (each.do === "start") {
              hub.emit({ type: "item_start", item: { ...body, status: "streaming" } });
            } else if (each.do === "end") {
              hub.emit({ type: "item_end", sessionId, itemId, item: { ...body, status: "done" } });
            } else if (each.do === "update") {
              hub.emit({ type: "item_update", sessionId, itemId, patch: { durationMs: count } });
            } else if (each.do === "ask") {
              const id = `a_${run}_${count}`;

              hub.emit({
                type: "approval_request",
                approval: approval(id, { sessionId, createdAt: each.i }),
              });
            } else if (each.do === "answer") {
              const open = hub.inboxSnapshot().approvals[each.i];
              if (open) {
                hub.emit({
                  type: "approval_resolved",
                  approvalId: open.id,
                  sessionId: open.sessionId,
                  resolution: { decision: "deny", by: "phone", at: count },
                });
              }
            } else if (each.do === "status") {
              const status = (["idle", "running", "error"] as const)[each.i] ?? "idle";
              hub.emit({ type: "session_status", sessionId, status, lastLine: `l${count}` });
            } else if (each.do === "title") {
              const error = each.i === 0 ? null : `e${count}`;
              hub.emit({ type: "session_patch", sessionId, patch: { title: `n${count}`, error } });
            } else if (each.do === "remove") hub.emit({ type: "session_removed", sessionId });
            else if (!hub.getSession(sessionId)) {
              // A phone drops the items of a removed session, and loads them again when it opens it.
              for (const phone of phones) phone.disconnect();
              for (const phone of phones) phone.state = initialState();
              add(sessionId);
            }
          }
        }

        hub.close();
        phones.forEach(connect);
        const { sessions, approvals } = hub.inboxSnapshot();
        const expected = view({
          sessions: Object.fromEntries(sessions.map((s) => [s.id, s])),
          approvals: Object.fromEntries(approvals.map((a) => [a.id, a])),
          itemsBySession: Object.fromEntries(
            ids.map((id) => [id, hub.itemsPage(id, null, 1_000).items]),
          ),
        });
        for (const phone of phones) {
          expect(phone.state.lastSeq).toBe(hub.currentSeq);
          expect(view(phone.state)).toEqual(expected);
        }
        for (const id of ids) hub.emit({ type: "session_removed", sessionId: id });
      },
    ),
    { numRuns: 1_000 },
  );
  // Make sure that both ways of catching up were really used.
  expect(resyncs).toBeGreaterThan(100);
  expect(replays).toBeGreaterThan(100);
}, 60_000);
