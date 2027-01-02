import { expect, test } from "bun:test";
import { isRecord } from "@cockpit/protocol";
import { fakeClock } from "../../../../packages/daemon/test/helpers/clock.ts";
import { ApiError, type ApiOptions, createApi, REQUEST_MS } from "./api.ts";

const login = { url: "https://my-mac.example.ts.net", token: "d_1.secret" };
const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: `It said ${code}.` } }, { status });

/** Gives these answers in turn. An error stands for a network that failed. */
function mac(...answers: Array<Response | Error>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const send: ApiOptions["fetch"] = async (url, init) => {
    calls.push({ url, init });
    const answer = answers.shift() ?? new Error("nothing left to say");
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { calls, api: createApi(login, { fetch: send }) };
}

const failure = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => "no error",
    (error: unknown) => (error instanceof ApiError ? [error.code, error.message] : error),
  );

test("sends the login and the body, and returns the answer", async () => {
  const { calls, api } = mac(Response.json({ a: 1 }), Response.json({ b: 2 }));
  expect(await api.get("/v1/snapshot", isRecord)).toEqual({ a: 1 });
  expect(await api.post("/v1/x", { yes: true }, isRecord)).toEqual({ b: 2 });
  const headers = { Authorization: "Bearer d_1.secret", "Content-Type": "application/json" };
  expect(calls.map(({ url }) => url)).toEqual([`${login.url}/v1/snapshot`, `${login.url}/v1/x`]);
  expect(calls[0]?.init).toMatchObject({ method: "GET", headers });
  expect(calls[0]?.init.body).toBeUndefined();
  expect(calls[1]?.init).toMatchObject({ method: "POST", headers, body: '{"yes":true}' });
});

test("says what the Mac said, and doesn't ask again", async () => {
  const { calls, api } = mac(refusal("conflict", 409));
  expect(await failure(api.get("/x", isRecord))).toEqual(["conflict", "It said conflict."]);
  expect(calls.length).toBe(1);
});

test("an answer that makes no sense is an error", async () => {
  const unexpected = ["internal", "Your Mac sent something unexpected."];
  expect(await failure(mac(Response.json([1])).api.get("/x", isRecord))).toEqual(unexpected);
  expect(await failure(mac(new Response("")).api.get("/x", isRecord))).toEqual(unexpected);
  const broken = mac(Response.json({}, { status: 502 }));
  expect(await failure(broken.api.get("/x", isRecord))).toEqual([
    ...["internal", "Something went wrong on the Mac."],
  ]);
});

test("tries once more when the network fails, and then gives up", async () => {
  const offline = new TypeError("Network request failed");
  const second = mac(offline, Response.json({ a: 1 }));
  expect(await second.api.get("/x", isRecord)).toEqual({ a: 1 });
  const never = mac(offline, new Response("<html>"), Response.json({ a: 1 }));
  expect(await failure(never.api.post("/x", {}, isRecord))).toEqual([
    ...["unreachable", "Can't reach your Mac."],
  ]);
  expect(never.calls.length).toBe(2);
});

test("gives up on a Mac that doesn't answer in ten seconds", async () => {
  const { schedule, advance, waiting } = fakeClock();
  const silent: ApiOptions["fetch"] = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    });
  const end = failure(createApi(login, { fetch: silent, schedule }).get("/x", isRecord));
  expect(REQUEST_MS).toBe(10_000);
  advance(REQUEST_MS);
  // The second try begins a moment later.
  while (waiting() === 0) await Promise.resolve();
  advance(REQUEST_MS);
  expect(await end).toEqual(["unreachable", "Can't reach your Mac."]);
  expect(waiting()).toBe(0);
});

test("only a clear no means that the phone is not paired", async () => {
  const { calls, api } = mac(
    ...[Response.json({}), refusal("unauthorized", 401), refusal("rate_limited", 429)],
    new Error("offline"),
  );
  const answers = [];
  for (let n = 0; n < 4; n++) answers.push(await api.isPaired());
  expect(answers).toEqual([true, false, true, true]);
  expect(calls.map(({ url }) => url)).toEqual(Array(4).fill(`${login.url}/v1/me`));
});

test("removes something once, and says so if it is already gone", async () => {
  const { calls, api } = mac(new Response(null, { status: 204 }), refusal("not_found", 404));
  expect(await api.remove("/v1/rules/r_1")).toBeUndefined();
  expect(calls[0]?.init.method).toBe("DELETE");
  expect(await failure(api.remove("/v1/rules/r_1"))).toEqual(["not_found", "It said not_found."]);
  expect(calls.length).toBe(2);
});
