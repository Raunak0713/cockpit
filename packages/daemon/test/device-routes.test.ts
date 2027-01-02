import { afterAll, describe, expect, test } from "bun:test";
import { addDevice, makeLocalLogin } from "../src/auth.ts";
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
    ...{ localLogin: local.login, now: () => 1_000 },
  });
  running.push({ core, server });
  const call = async (what: string, token?: string) => {
    const [method = "", path = ""] = what.split(" ");
    const response = await fetch(`http://127.0.0.1:${server.port}${path}`, {
      ...{ method, headers: token ? { Authorization: `Bearer ${token}` } : {} },
    });
    const text = await response.text();
    return { status: response.status, body: text === "" ? undefined : JSON.parse(text) };
  };
  const old = addDevice(core.store, "Old iPhone", 1);
  const phone = addDevice(core.store, "My iPhone", 2);
  return { ...core, mac: local.token, call, old, phone };
}

describe("the phones that are paired", () => {
  test("are listed for the Mac and for a phone, without secrets", async () => {
    const { call, mac, old, phone } = start();
    const list = [
      { id: phone.id, name: "My iPhone", createdAt: 2 },
      { id: old.id, name: "Old iPhone", createdAt: 1 },
    ];
    expect(await call("GET /v1/devices", mac)).toEqual({ status: 200, body: { devices: list } });
    const [mine, other] = list;
    expect((await call("GET /v1/devices", phone.token)).body).toEqual({
      devices: [{ ...mine, lastSeenAt: expect.any(Number) }, other],
    });
  });

  test("can't be seen or removed by a stranger", async () => {
    const { call, store, old } = start();
    expect((await call("GET /v1/devices")).status).toBe(401);
    expect((await call(`DELETE /v1/devices/${old.id}`)).status).toBe(401);
    expect(store.listDevices().length).toBe(2);
  });

  test("the Mac removes one, and only that one stops working", async () => {
    const { call, store, mac, old, phone } = start();
    expect(await call(`DELETE /v1/devices/${old.id}`, mac)).toEqual({
      ...{ status: 204, body: undefined },
    });
    expect((await call("GET /v1/me", old.token)).status).toBe(401);
    expect((await call("GET /v1/me", phone.token)).status).toBe(200);
    expect(store.listAudit(5)).toEqual([
      {
        ...{ at: 1_000, action: "device.removed", deviceId: "local" },
        detail: `Old iPhone (${old.id})`,
      },
    ]);
  });

  test("a phone can remove another one, and itself", async () => {
    const { call, store, old, phone } = start();
    expect((await call(`DELETE /v1/devices/${old.id}`, phone.token)).status).toBe(204);
    expect((await call(`DELETE /v1/devices/${phone.id}`, phone.token)).status).toBe(204);
    expect((await call("GET /v1/devices", phone.token)).status).toBe(401);
    expect(store.listAudit(5).map(({ deviceId }) => deviceId)).toEqual([phone.id, phone.id]);
  });

  test.each(["d_unknown", "local"])("%p can't be removed", async (id) => {
    const { call, store, mac } = start();
    expect(await call(`DELETE /v1/devices/${id}`, mac)).toEqual({
      ...{
        status: 404,
        body: { error: { code: "not_found", message: "That phone is not paired." } },
      },
    });
    expect(store.listAudit(5)).toEqual([]);
  });

  test("one that was removed can't be removed again", async () => {
    const { call, store, mac, old } = start();
    await call(`DELETE /v1/devices/${old.id}`, mac);
    expect((await call(`DELETE /v1/devices/${old.id}`, mac)).status).toBe(404);
    expect(store.listAudit(5).length).toBe(1);
  });
});
