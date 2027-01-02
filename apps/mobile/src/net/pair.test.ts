import { expect, test } from "bun:test";
import { ANSWER_MS, PairError, type PairOptions, pairWith } from "./pair.ts";

const url = "https://my-mac.example.ts.net";
const reply = {
  deviceToken: "d_1.secret",
  device: { id: "d_1", name: "My iPhone" },
  daemon: { id: "d_2", name: "My Mac", version: "1" },
};

/** Answers every request with this, and remembers what was asked. */
function mac(answer: unknown, status = 200) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const send: PairOptions["fetch"] = async (to, init) => {
    calls.push({ url: to, init });
    return Response.json(answer, { status });
  };
  return { calls, send };
}

/** A Mac where nobody says yes or no. */
const silent: PairOptions["fetch"] = (_url, init) =>
  new Promise((_resolve, reject) => {
    const fail = () => reject(new Error("aborted"));
    if (init.signal?.aborted) fail();
    init.signal?.addEventListener("abort", fail);
  });

const failure = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => "no error",
    (error: unknown) => (error instanceof PairError ? error.message : error),
  );

test("sends the secret and the phone's name, and returns the login", async () => {
  const { calls, send } = mac(reply);
  expect(await pairWith(url, { code: "123456" }, " My iPhone ", { fetch: send })).toEqual({
    ...{ url, token: "d_1.secret", deviceId: "d_1", daemonId: "d_2", daemonName: "My Mac" },
  });
  expect(calls[0]?.url).toBe(`${url}/v1/pair/exchange`);
  expect(calls[0]?.init).toMatchObject({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: "123456", deviceName: "My iPhone" }),
  });
});

test("shows its old login to the Mac it came from, and to no other", async () => {
  const { calls, send } = mac(reply);
  const old = {
    ...{ url, token: "d_0.old", deviceId: "d_0", daemonId: "d_2", daemonName: "My Mac" },
  };
  await pairWith(url, { code: "1" }, "x", { fetch: send, old });
  const elsewhere = { ...old, url: "https://other-mac.example.ts.net" };
  await pairWith(url, { code: "1" }, "x", { fetch: send, old: elsewhere });
  await pairWith(url, { code: "1" }, "x", { fetch: send, old: null });
  const sent = calls.map(({ init }) => JSON.parse(String(init.body)).oldToken);
  expect(sent).toEqual(["d_0.old", undefined, undefined]);
});

test("a name that is missing or too long is made to fit", async () => {
  const { calls, send } = mac(reply);
  await pairWith(url, { token: "t" }, "  ", { fetch: send });
  await pairWith(url, { token: "t" }, "x".repeat(100), { fetch: send });
  const names = calls.map(({ init }) => JSON.parse(String(init.body)).deviceName);
  expect(names).toEqual(["Phone", "x".repeat(64)]);
});

test("says what the Mac said", async () => {
  const { send } = mac({ error: { code: "forbidden", message: "Your Mac said no." } }, 403);
  expect(await failure(pairWith(url, { code: "1" }, "x", { fetch: send }))).toBe(
    "Your Mac said no.",
  );
});

test("another server at this address is not Cockpit", async () => {
  const { send } = mac({ hello: "world" });
  expect(await failure(pairWith(url, { code: "1" }, "x", { fetch: send }))).toBe(
    "That address is not Cockpit.",
  );
  const page = async () => new Response("<html>");
  expect(await failure(pairWith(url, { code: "1" }, "x", { fetch: page }))).toContain(
    "Can't reach",
  );
});

test("tells an unreachable Mac from one where nobody answered", async () => {
  const offline = () => Promise.reject(new TypeError("Network request failed"));
  expect(await failure(pairWith(url, { code: "1" }, "x", { fetch: offline }))).toContain(
    "Can't reach your Mac",
  );
  const late = { fetch: silent, answerMs: 1 };
  expect(await failure(pairWith(url, { code: "1" }, "x", late))).toContain("Nobody answered");
  expect(ANSWER_MS).toBe(100_000);
});

test("going back ends the request, before it starts or later", async () => {
  const back = new AbortController();
  const waiting = failure(
    pairWith(url, { code: "1" }, "x", { fetch: silent, signal: back.signal }),
  );
  back.abort();
  expect(await waiting).toContain("Can't reach");
  const options = { fetch: silent, signal: AbortSignal.abort() };
  expect(await failure(pairWith(url, { code: "1" }, "x", options))).toContain("Can't reach");
});
