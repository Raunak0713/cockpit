import { afterAll, expect, test } from "bun:test";
import { addDevice, LOCAL_DEVICE_ID, makeLocalLogin } from "../src/auth.ts";
import { startServer } from "../src/server.ts";
import { startCore } from "./helpers/core.ts";
import { PuppetAdapter } from "./helpers/puppet.ts";
import { approval, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

class RealAgent extends PuppetAdapter {
  override readonly isFake = false;
}

async function setup(agent: PuppetAdapter) {
  const core = startCore(folders.make(), [agent]);
  const { login, token } = makeLocalLogin(1);
  const server = startServer({
    ...core,
    ...{ port: 0, hosts: ["127.0.0.1"], allowPlainHttp: false, name: "Mac", version: "1" },
    localLogin: login,
  });
  const { id } = await core.create();
  const sessionId = id;
  core.hub.emit({ type: "approval_request", approval: approval("a_1", { sessionId }) });
  const call = (path: string, as: string, body?: unknown) =>
    fetch(`http://127.0.0.1:${server.port}${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${as}` },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const resolve = (as: string, decision: string) =>
    call("/v1/approvals/a_1/resolve", as, { decision });
  const stop = async () => {
    await server.stop();
    await core.stop();
  };
  return { ...core, token, call, resolve, stop, phone: addDevice(core.store, "My iPhone", 1) };
}

test("an agent can't approve itself with the token that it finds on disk", async () => {
  const agent = new RealAgent();
  const { resolve, token, phone, store, stop } = await setup(agent);
  for (const decision of ["allow_once", "deny"]) {
    const reply = await resolve(token, decision);
    expect(reply.status).toBe(403);
    expect(await reply.json()).toEqual({
      error: { code: "forbidden", message: "Only your phone can answer a real agent." },
    });
  }
  expect(store.getApproval("a_1")?.status).toBe("pending");
  expect(agent.puppets[0]?.calls).toEqual([]);
  expect((await resolve(phone.token, "allow_once")).status).toBe(200);
  expect(agent.puppets[0]?.calls).toEqual(["allow_once a_1"]);
  await stop();
});

test("for the fake agent it may answer, and the audit log says who did", async () => {
  const { resolve, token, call, stop } = await setup(new PuppetAdapter());
  expect((await resolve(token, "deny")).status).toBe(200);
  const reply = await call("/v1/audit?limit=1", token);
  expect(await reply.json()).toMatchObject({
    entries: [{ action: "approval.deny", deviceId: LOCAL_DEVICE_ID, approvalId: "a_1" }],
  });
  expect((await call("/v1/audit?limit=0", token)).status).toBe(400);
  expect((await call("/v1/audit?limit=201", token)).status).toBe(400);
  await stop();
});

test("only the real token works, and the device is in no list", async () => {
  const { token, call, store, stop } = await setup(new PuppetAdapter());
  const me = await (await call("/v1/me", token)).json();
  expect(me).toMatchObject({ device: { id: LOCAL_DEVICE_ID, name: "This Mac" } });
  expect((await call("/v1/me", makeLocalLogin(1).token)).status).toBe(401);
  expect((await call("/v1/me", `${LOCAL_DEVICE_ID}.`)).status).toBe(401);
  expect(store.getDevice(LOCAL_DEVICE_ID)).toBeNull();
  expect(LOCAL_DEVICE_ID).toBe("local");
  await stop();
});

test("an agent can't turn off its own questions with that token, but may turn them on", async () => {
  const { call, token, phone, hub, cwd, stop } = await setup(new RealAgent());
  const [{ id } = { id: "" }] = hub.inboxSnapshot().sessions;
  const set = (as: string, approvalMode: string) =>
    call(`/v1/sessions/${id}/mode`, as, { approvalMode });
  expect((await set(token, "auto_edits")).status).toBe(403);
  const fresh = { agent: "pi", cwd, approvalMode: "auto_edits" };
  expect((await call("/v1/sessions", token, fresh)).status).toBe(403);
  expect(hub.inboxSnapshot().sessions.map(({ approvalMode }) => approvalMode)).toEqual(["ask"]);
  expect((await set(phone.token, "auto_edits")).status).toBe(200);
  expect((await set(token, "ask")).status).toBe(200);
  expect(hub.getSession(id)?.approvalMode).toBe("ask");
  await stop();
});
