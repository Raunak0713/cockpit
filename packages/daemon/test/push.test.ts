import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { Push, PushError } from "../src/push.ts";
import { Store } from "../src/store.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const stores: Store[] = [];
afterAll(() => {
  for (const store of stores) store.close();
  folders.clean();
});

function start(reply: () => Promise<Response> = async () => new Response("{}")) {
  const store = new Store({ path: join(folders.make(), "state.db"), log: quietLog().log });
  stores.push(store);
  const calls: Array<{ url: string; method?: string; body: unknown }> = [];
  const make = () =>
    new Push({
      ...{ store, server: "https://ntfy.example" },
      fetch: async (url, { method, body }) => {
        calls.push({ url, ...(method ? { method } : {}), body: JSON.parse(String(body)) });
        return reply();
      },
    });
  return { store, push: make(), again: make, calls };
}

const message = { text: "pi finished", isUrgent: false, path: "session/s_1" };

describe("the settings", () => {
  test("are off at first, and stay as they were after a restart", () => {
    const { push, again } = start();
    expect(push.settings()).toMatchObject({ isOn: false, server: "https://ntfy.example" });
    push.setOn(true);
    expect(again().settings()).toEqual(push.settings());
    expect(again().isOn).toBe(true);
    push.setOn(false);
    expect(again().isOn).toBe(false);
  });

  test("are found again by a newer Cockpit, so that nobody has to subscribe twice", () => {
    const { store, push } = start();
    const { topic } = push.settings();
    push.setOn(true);
    push.setLink("cockpit:///");
    const saved = ["push_topic", "push_on", "push_link"].map((key) => store.getKv(key));
    expect(saved).toEqual([topic, "1", "cockpit:///"]);
  });

  test("the topic is hard to guess, is one that ntfy takes, and is another one on each Mac", () => {
    const [one, two] = [start().push.settings().topic, start().push.settings().topic];
    expect(one).toMatch(/^cockpit-[0-9a-f]{40}$/);
    expect(one).not.toBe(two);
  });
});

describe("a message", () => {
  test("goes to the topic, and a tap opens the right page", async () => {
    const { push, calls } = start();
    const { topic } = push.settings();
    await push.send(message);
    push.setLink("exp://10.0.0.2:8081/--/");
    await push.send({ text: "pi has a question", isUrgent: true, path: "approval/a_1" });
    const to = { url: "https://ntfy.example/", method: "POST" };
    const same = { topic, title: "Cockpit" };
    expect(calls).toEqual([
      {
        ...to,
        body: { ...same, message: "pi finished", priority: 3, click: "cockpit://session/s_1" },
      },
      {
        ...to,
        body: {
          ...{ ...same, message: "pi has a question", priority: 4 },
          click: "exp://10.0.0.2:8081/--/approval/a_1",
        },
      },
    ]);
  });

  test("that fails says why, without the topic", async () => {
    const cases: Array<[() => Promise<Response>, string]> = [
      [() => Promise.reject(new Error("no network")), "Your Mac can't reach ntfy."],
      [async () => new Response("", { status: 429 }), "ntfy says that it got too many messages."],
      [async () => new Response("", { status: 500 }), "ntfy refused the message (500)."],
    ];
    for (const [reply, problem] of cases) {
      const { push } = start(reply);
      const error = await push.send(message).catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(PushError);
      expect(error).toMatchObject({ message: problem });
      expect(push.test()).rejects.toMatchObject({ code: "internal", message: problem });
    }
  });

  test("can be tried while notifications are off", async () => {
    const { push, calls } = start();
    await push.test();
    const body = { message: "Notifications work", priority: 4, click: "cockpit://" };
    expect(calls).toMatchObject([{ body }]);
  });
});
