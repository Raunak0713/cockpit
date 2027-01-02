// The app's own connection against a real daemon, from the first greeting to an answered request.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isRecord } from "@cockpit/protocol";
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

test("the app shows a new session, answers its request, and notices that it was removed", async () => {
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
  const live = new Live({
    vault: nothing,
    api: (to) => createApi(to),
    // The same calls as on the phone. Only the types of Bun's events are wider.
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

    await fetch(`${url}/v1/devices/${deviceId}`, {
      ...{ method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
    });
    expect((await until(({ phase }) => phase === "unpaired")).app.sessions).toEqual({});
  } finally {
    await daemon.stop();
  }
}, 20_000);
