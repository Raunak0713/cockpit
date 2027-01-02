import { describe, expect, test } from "bun:test";
import type { ServerFrame } from "@cockpit/protocol";
import { fakeClock } from "../../../../packages/daemon/test/helpers/clock.ts";
import { Connection, type ConnectionStatus, type Line } from "./socket.ts";

const agent = { available: true };
const HELLO = {
  ...{ type: "hello", seq: 7, time: 1, agents: { pi: agent, codex: agent, claude: agent } },
  daemon: { id: "d_1", name: "My Mac", version: "1" },
};
const BEAT = { type: "heartbeat", seq: 7, at: 1 };

/** A network that the test controls. `random` is always 1, so each wait is the longest one. */
function start({ random = 1, paired = true } = {}) {
  const clock = fakeClock();
  const lines: Array<Line & { sent: unknown[]; closed: boolean }> = [];
  const frames: ServerFrame[] = [];
  const seen: ConnectionStatus[] = [];
  const phone = { paired, asked: 0, lastSeq: 3 };
  const connection = new Connection({
    open: () => {
      const line = {
        ...{ onmessage: null, onclose: null, sent: [] as unknown[], closed: false },
        send: (text: string) => void line.sent.push(JSON.parse(text)),
        close: () => {
          line.closed = true;
        },
      };
      lines.push(line);
      return line;
    },
    isPaired: async () => {
      phone.asked += 1;
      return phone.paired;
    },
    lastSeq: () => phone.lastSeq,
    onFrame: (frame) => void frames.push(frame),
    onStatus: (status) => void seen.push(status),
    ...{ schedule: clock.schedule, random: () => random },
  });
  const line = () => {
    const last = lines.at(-1);
    if (!last) throw new Error("nobody called");
    return last;
  };
  const say = (frame: unknown) => line().onmessage?.({ data: JSON.stringify(frame) });
  const cut = (code = 1006) => line().onclose?.({ code });
  connection.start();
  return { clock, lines, frames, seen, phone, connection, line, say, cut };
}

describe("a connection", () => {
  test("is live after the greeting, and asks for what it missed", () => {
    const { connection, lines, line, say, seen, frames } = start();
    connection.start();
    expect(lines.length).toBe(1);
    expect(seen).toEqual(["connecting"]);
    expect(line().sent).toEqual([]);
    say(HELLO);
    expect(seen).toEqual(["connecting", "live"]);
    expect(line().sent).toEqual([
      { type: "resume", lastSeq: 3 },
      { type: "ping" },
      { type: "presence", foreground: true },
    ]);
    say(HELLO);
    say(BEAT);
    expect(line().sent.length).toBe(3);
    expect(frames.map(({ type }) => type)).toEqual(["hello", "hello", "heartbeat"]);
  });

  test("the greeting is handed over before it is asked where it left off", () => {
    const order: string[] = [];
    let line: Line | undefined;
    new Connection({
      open: () => {
        line = { onmessage: null, onclose: null, send: () => undefined, close: () => undefined };
        return line;
      },
      isPaired: async () => true,
      lastSeq: () => order.push("lastSeq"),
      onFrame: () => void order.push("frame"),
      ...{ onStatus: () => undefined, schedule: fakeClock().schedule },
    }).start();
    line?.onmessage?.({ data: JSON.stringify(HELLO) });
    expect(order).toEqual(["frame", "lastSeq"]);
  });

  test("tells what is being read, also after it came back", () => {
    const { connection, line, say, cut, clock } = start();
    connection.setOnScreen("s_1");
    expect(line().sent).toEqual([]);
    say(HELLO);
    const reading = { type: "presence", foreground: true, sessionId: "s_1" };
    expect(line().sent.at(-1)).toEqual(reading);
    const before = line().sent.length;
    connection.setOnScreen("s_1");
    expect(line().sent.length).toBe(before);
    cut();
    clock.advance(1_000);
    say(HELLO);
    expect(line().sent.at(-1)).toEqual(reading);
    connection.setOnScreen(null);
    expect(line().sent.at(-1)).toEqual({ type: "presence", foreground: true });
  });

  test("skips what it doesn't understand", () => {
    const { line, say, frames } = start();
    line().onmessage?.({ data: "{" });
    say({ no: "type" });
    expect(frames).toEqual([]);
    say(HELLO);
    expect(frames.length).toBe(1);
  });

  test("stop ends it for good", () => {
    const { connection, clock, line, say, lines, seen } = start();
    say(HELLO);
    connection.stop();
    expect(line().closed).toBe(true);
    say(BEAT);
    connection.hurry();
    clock.advance(100_000);
    expect([lines.length, clock.waiting(), seen.at(-1)]).toEqual([1, 0, "live"]);
  });
});

describe("coming back", () => {
  test.each([1001, 1006, 1000])("after code %p, half a second to a second later", (code) => {
    for (const [random, wait] of [
      [0, 500],
      [1, 1_000],
    ] as const) {
      const { clock, lines, say, cut, seen } = start({ random });
      say(HELLO);
      cut(code);
      expect(seen.at(-1)).toBe("reconnecting");
      clock.advance(wait - 1);
      expect(lines.length).toBe(1);
      clock.advance(1);
      expect(lines.length).toBe(2);
      say(HELLO);
      expect(seen.at(-1)).toBe("live");
    }
  });

  test("waits two seconds when it was too far behind", () => {
    const { clock, lines, say, cut } = start({ random: 0 });
    say(HELLO);
    cut(1013);
    clock.advance(1_999);
    expect(lines.length).toBe(1);
    clock.advance(1);
    expect(lines.length).toBe(2);
  });

  test("waits longer each time, up to eight seconds, and says when it is offline", () => {
    const { clock, lines, cut, seen } = start();
    const waits: number[] = [];
    for (let n = 0; n < 6; n++) {
      cut();
      const [before, from] = [lines.length, clock.now()];
      while (lines.length === before) clock.advance(100);
      waits.push(clock.now() - from);
    }
    expect(waits).toEqual([1_000, 2_000, 4_000, 8_000, 8_000, 8_000]);
    expect(seen).toEqual(["connecting", "reconnecting", "offline"]);
  });

  test("the waits start again only after thirty steady seconds", () => {
    const secondWait = (steady: number) => {
      const { clock, lines, say, cut } = start();
      cut();
      clock.advance(1_000);
      say(HELLO);
      clock.advance(steady);
      cut();
      clock.advance(1_000);
      return lines.length;
    };
    expect(secondWait(29_999)).toBe(2);
    expect(secondWait(30_000)).toBe(3);
  });

  test("a Mac that is silent for 35 seconds is gone", () => {
    const { clock, line, say, seen, lines } = start();
    say(HELLO);
    clock.advance(20_000);
    say(BEAT);
    clock.advance(34_999);
    expect(seen.at(-1)).toBe("live");
    clock.advance(1);
    expect(seen.at(-1)).toBe("reconnecting");
    expect(line().closed).toBe(true);
    clock.advance(1_000);
    expect(lines.length).toBe(2);
  });

  test("a call that nobody picks up is given up after ten seconds", () => {
    const { clock, line, seen } = start();
    // Only a greeting counts.
    line().onmessage?.({ data: "{}" });
    clock.advance(9_999);
    expect(seen).toEqual(["connecting"]);
    clock.advance(1);
    expect([seen.at(-1), line().closed]).toEqual(["reconnecting", true]);
  });

  test("nothing from an old connection counts any more", () => {
    const { clock, lines, line, cut, say, frames } = start();
    const late = line().onmessage;
    cut();
    expect([line().onmessage, line().onclose, typeof late]).toEqual([null, null, "function"]);
    clock.advance(1_000);
    say(HELLO);
    expect([lines.length, frames.length]).toEqual([2, 1]);
  });
});

describe("a phone that was removed", () => {
  test("is told with 4001, and doesn't call again", () => {
    const { clock, lines, say, cut, seen, phone } = start();
    say(HELLO);
    cut(4001);
    clock.advance(100_000);
    expect([seen.at(-1), lines.length, phone.asked]).toEqual(["unpaired", 1, 0]);
  });

  test("learns it from the Mac when its call is refused", async () => {
    const { clock, lines, cut, seen } = start({ paired: false });
    cut();
    expect(seen.at(-1)).toBe("reconnecting");
    await Promise.resolve();
    await Promise.resolve();
    clock.advance(100_000);
    expect([seen.at(-1), lines.length]).toEqual(["unpaired", 1]);
  });

  test("isn't suspected while calls work, and a stopped connection stays quiet", async () => {
    const { connection, say, cut, seen, phone, clock } = start({ paired: false });
    say(HELLO);
    cut();
    expect(phone.asked).toBe(0);
    clock.advance(1_000);
    cut();
    connection.stop();
    await Promise.resolve();
    await Promise.resolve();
    expect([phone.asked, seen.at(-1)]).toEqual([1, "reconnecting"]);
  });
});

describe("in the back and in front", () => {
  test("the Mac is told, and the connection is tried when the app returns", () => {
    const { connection, clock, line, say, seen } = start();
    say(HELLO);
    connection.setInFront(true);
    connection.setInFront(false);
    connection.setInFront(true);
    expect(line().sent.slice(3)).toEqual([
      { type: "presence", foreground: false },
      { type: "presence", foreground: true },
      { type: "ping" },
    ]);
    clock.advance(4_999);
    expect(seen.at(-1)).toBe("live");
    clock.advance(1);
    expect(seen.at(-1)).toBe("reconnecting");
  });

  test("an answer shows that the connection still works", () => {
    const { connection, clock, say, seen } = start();
    say(HELLO);
    connection.hurry();
    say(BEAT);
    clock.advance(34_999);
    expect(seen.at(-1)).toBe("live");
  });

  test("it doesn't call from the back, and calls at once in front", () => {
    const { connection, clock, lines, say, cut } = start();
    say(HELLO);
    connection.setInFront(false);
    cut();
    clock.advance(100_000);
    expect(lines.length).toBe(1);
    connection.setInFront(true);
    expect(lines.length).toBe(2);
    connection.hurry();
    expect(lines.length).toBe(2);
  });

  test("going to the back calls off a planned call, and returning leaves only one", () => {
    const { connection, clock, lines, say, cut, line } = start();
    cut();
    connection.setInFront(false);
    clock.advance(100_000);
    expect(lines.length).toBe(1);
    connection.setInFront(true);
    say(HELLO);
    expect(line().sent.at(-1)).toEqual({ type: "presence", foreground: true });
    cut();
    connection.hurry();
    say(HELLO);
    clock.advance(20_000);
    expect(lines.length).toBe(3);
  });
});
