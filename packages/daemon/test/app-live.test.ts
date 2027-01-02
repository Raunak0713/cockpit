// The app's own connection against a real daemon, from the first greeting to an answered request.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isRecord, newClientMsgId } from "@cockpit/protocol";
import { createApi } from "../../../apps/mobile/src/net/api.ts";
import type { Login, Vault } from "../../../apps/mobile/src/net/login.ts";
import type { Line } from "../../../apps/mobile/src/net/socket.ts";
import { Live, type LiveState } from "../../../apps/mobile/src/state/live.ts";
import { FAKE_MARKER } from "../src/adapters/fake.ts";
import { addDevice } from "../src/auth.ts";
import { startDaemon } from "../src/daemon.ts";
import { Store } from "../src/store.ts";
import { openSocket } from "../src/util/socket.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

test("the app shows a new session, answers and writes to it, and notices that it was removed", async () => {
  const root = realpathSync(folders.make());
  const home = join(root, "home");
  const cwd = join(root, "shop");
  for (const folder of [home, cwd]) mkdirSync(folder);
  writeFileSync(join(home, "config.json"), JSON.stringify({ repos: { roots: [root] } }));
  const { log } = quietLog();
  const store = new Store({ path: join(home, "state.db"), log });
  const { token, id: deviceId } = addDevice(store, "My iPhone", 1);
  store.close();
  const env = { COCKPIT_HOME: home, COCKPIT_PORT: "0", COCKPIT_FAKE_AGENT: "1" };
  const daemon = await startDaemon(env, log);

  const url = `http://127.0.0.1:${daemon.port}`;
  const login: Login = { url, token, deviceId, daemonId: "d_1", daemonName: "My Mac" };
  const nothing: Vault = {
    ...{ get: async () => null, set: async () => undefined, remove: async () => undefined },
  };
  let answersGetLost = false;
  const live = new Live({
    vault: nothing,
    askPerson: async () => ({ success: true }),
    api: (to) =>
      createApi(to, {
        fetch: async (address, init) => {
          const reply = await fetch(address, init);
          if (!answersGetLost || init.method !== "POST") return reply;
          throw new Error("the answer got lost");
        },
      }),
    // The same calls as on the phone. Only the types of Bun's events are wider.
    newId: newClientMsgId,
    openLine: (to) => openSocket(to.url, to.token) as unknown as Line,
  });
  const until = (isSo: (state: LiveState) => boolean): Promise<LiveState> =>
    new Promise((resolve) => {
      const look = (state: LiveState) => {
        if (!isSo(state)) return;
        leave();
        resolve(state);
      };
      const leave = live.store.subscribe(look);
      look(live.store.getState());
    });
  const post = async (path: string, body: unknown): Promise<unknown> => {
    const headers = { Authorization: `Bearer ${token}` };
    const reply = await fetch(`${url}${path}`, {
      ...{ method: "POST", headers, body: JSON.stringify(body) },
    });
    return reply.json();
  };

  try {
    live.connect(login);
    await until((state) => state.status === "live" && state.hasLoaded);
    const made = await post("/v1/sessions", { agent: "pi", cwd, prompt: "run it" });
    if (!isRecord(made) || !isRecord(made.session)) throw new Error(JSON.stringify(made));
    const sessionId = String(made.session.id);

    const waiting = await until(({ app }) => Object.keys(app.approvals).length > 0);
    expect(waiting.app.sessions[sessionId]?.status).toBe("needs_you");
    const [approvalId = ""] = Object.keys(waiting.app.approvals);
    expect(existsSync(join(cwd, FAKE_MARKER))).toBe(false);
    await live.answer(approvalId, { decision: "allow_once" });
    const done = await until(({ app }) => app.sessions[sessionId]?.status === "idle");
    expect(done.answers).toEqual({});
    expect(existsSync(join(cwd, FAKE_MARKER))).toBe(true);

    // The Mac gets this message several times, and the phone doesn't know that it did.
    live.read(sessionId);
    await until(({ reading }) => reading?.state === "ready");
    answersGetLost = true;
    live.send(sessionId, "say hello", "auto");
    const isWaiting = ({ outbox }: LiveState) => outbox[0]?.state === "waiting";
    const texts = (state: LiveState) =>
      state.app.itemsBySession[sessionId]?.map(({ text }) => text ?? "") ?? [];
    await until((state) => isWaiting(state) || texts(state).includes("hello"));
    answersGetLost = false;
    const told = await until((state) => texts(state).includes("hello") && !state.outbox.length);
    expect(texts(told).filter((text) => text === "say hello")).toEqual(["say hello"]);

    live.send(sessionId, "slow", "auto");
    await until(({ app }) => app.sessions[sessionId]?.status === "running");
    live.send(sessionId, "later", "follow_up");
    await until(({ outbox }) => outbox.some(({ state }) => state === "sent"));
    await live.stop(sessionId);
    const stopped = await until(({ app }) => app.sessions[sessionId]?.status === "idle");
    expect(stopped.outbox).toMatchObject([{ text: "later", state: "failed" }]);

    await fetch(`${url}/v1/devices/${deviceId}`, {
      ...{ method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
    });
    expect((await until(({ phase }) => phase === "unpaired")).app.sessions).toEqual({});
  } finally {
    await daemon.stop();
  }
}, 20_000);
