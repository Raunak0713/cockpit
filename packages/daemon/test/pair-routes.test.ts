import { afterAll, describe, expect, test } from "bun:test";
import type { PairExchangeResponse } from "@cockpit/protocol";
import { addDevice, makeLocalLogin } from "../src/auth.ts";
import type { NewPairing, PairingState } from "../src/pairing.ts";
import { type RunningServer, startServer } from "../src/server.ts";
import { type Core, startCore } from "./helpers/core.ts";
import { tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const running: Array<{ core: Core; server: RunningServer }> = [];
afterAll(async () => {
  for (const { core, server } of running) {
    await server.stop();
    await core.stop();
  }
  folders.clean();
});

function start() {
  const core = startCore(folders.make(), []);
  const local = makeLocalLogin(1);
  const server = startServer({
    ...core,
    ...{ port: 0, hosts: ["127.0.0.1"], allowPlainHttp: false, name: "Test Mac", version: "1" },
    ...{ localLogin: local.login, pairingSeconds: 60, now: () => 1_000 },
  });
  running.push({ core, server });
  const call = async (what: string, token?: string, body?: unknown, signal?: AbortSignal) => {
    const [method = "", path = ""] = what.split(" ");
    const response = await fetch(`http://127.0.0.1:${server.port}${path}`, {
      method,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });
    const text = await response.text();
    return { status: response.status, body: text === "" ? undefined : JSON.parse(text) };
  };
  const create = async () => (await call("POST /v1/pairings", local.token)).body as NewPairing;
  const state = async (id: string) =>
    (await call(`GET /v1/pairings/${id}`, local.token)).body as PairingState;
  const until = async (id: string, status: PairingState["status"]) => {
    for (;;) {
      const now = await state(id);
      if (now.status === status) return now;
      await Bun.sleep(2);
    }
  };
  const exchange = (secret: object, signal?: AbortSignal) =>
    call("POST /v1/pair/exchange", undefined, { deviceName: "My iPhone", ...secret }, signal);
  const answer = (id: string | undefined, yes: unknown) =>
    call(`POST /v1/pairings/${id}/answer`, local.token, { yes });
  return { ...core, server, local, call, create, state, until, exchange, answer };
}

describe("a phone without a token", () => {
  test("gets one that works, after a yes on the Mac", async () => {
    const { store, call, create, until, exchange, answer } = start();
    const { id, token, expiresAt } = await create();
    expect(expiresAt).toBe(61_000);
    const reply = exchange({ token });
    const { ask } = await until(id, "asking");
    expect(ask?.deviceName).toBe("My iPhone");
    expect((await answer(ask?.id, true)).status).toBe(204);
    const { status, body } = await reply;
    expect(status).toBe(200);
    expect(body).toEqual({
      deviceToken: expect.any(String),
      device: { id: expect.stringMatching(/^d_/), name: "My iPhone" },
      daemon: { id: store.daemonId, name: "Test Mac", version: "1" },
    });
    const me = await call("GET /v1/me", body.deviceToken);
    expect(me.body).toEqual({ device: body.device, daemon: body.daemon });
  });

  test("that pairs again is in the list once, and its old login stops working", async () => {
    const { store, call, create, until, exchange, answer } = start();
    const pairOnce = async (extra: object) => {
      const { id, code } = await create();
      const reply = exchange({ code, ...extra });
      await answer((await until(id, "asking")).ask?.id, true);
      return (await reply).body as PairExchangeResponse;
    };
    const first = await pairOnce({});
    const second = await pairOnce({ oldToken: first.deviceToken });
    expect(store.listDevices().map(({ id }) => id)).toEqual([second.device.id]);
    expect((await call("GET /v1/me", first.deviceToken)).status).toBe(401);
    expect((await call("GET /v1/me", second.deviceToken)).status).toBe(200);
    expect(store.listAudit(1)).toMatchObject([
      { action: "device.removed", deviceId: second.device.id },
    ]);
  });

  test("gets nothing after a no", async () => {
    const { create, until, exchange, answer } = start();
    const { id, code } = await create();
    const reply = exchange({ code });
    await answer((await until(id, "asking")).ask?.id, false);
    expect(await reply).toMatchObject({
      ...{ status: 403, body: { error: { code: "forbidden", message: "Your Mac said no." } } },
    });
  });

  test("gets nothing with a wrong code, or a request that makes no sense", async () => {
    const { exchange, create, call } = start();
    expect((await exchange({ code: "000000" })).status).toBe(403);
    await create();
    expect((await exchange({ token: "x" })).status).toBe(403);
    expect((await exchange({})).status).toBe(400);
    expect((await call("POST /v1/pair/exchange")).status).toBe(400);
    expect((await call("GET /v1/pair/exchange")).status).toBe(401);
  });

  test("can try again after its connection broke", async () => {
    const { create, until, exchange, answer } = start();
    const { id, code } = await create();
    const line = new AbortController();
    const broken = exchange({ code }, line.signal).catch(() => "broken");
    const first = (await until(id, "asking")).ask?.id;
    line.abort();
    expect(await broken).toBe("broken");
    await until(id, "open");
    expect((await answer(first, true)).status).toBe(409);
    const reply = exchange({ code });
    await answer((await until(id, "asking")).ask?.id, true);
    expect((await reply).status).toBe(200);
  });

  test("is told at once when Cockpit stops", async () => {
    const { server, create, until, exchange } = start();
    const { id, code } = await create();
    const reply = exchange({ code });
    await until(id, "asking");
    await server.stop();
    expect((await reply).status).toBe(403);
  });
});

describe("making and answering codes", () => {
  test("is for this Mac only, not for a phone or a stranger", async () => {
    const { store, call, create, state } = start();
    const phone = addDevice(store, "My iPhone", 1).token;
    const { id } = await create();
    for (const what of [
      "POST /v1/pairings",
      `GET /v1/pairings/${id}`,
      `POST /v1/pairings/${id}/answer`,
    ]) {
      expect((await call(what, phone)).status).toBe(403);
      expect((await call(what)).status).toBe(401);
    }
    expect(await state(id)).toEqual({ status: "open" });
  });

  test("an old code and a strange answer are refused", async () => {
    const { call, local, create, answer } = start();
    const { id } = await create();
    await create();
    expect((await call(`GET /v1/pairings/${id}`, local.token)).status).toBe(404);
    expect((await answer("x", "yes")).status).toBe(400);
    expect((await answer("x", true)).status).toBe(409);
  });
});
