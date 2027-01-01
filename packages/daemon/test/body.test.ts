import { describe, expect, test } from "bun:test";
import {
  checkSize,
  discardBody,
  MAX_BODY_BYTES,
  MAX_DISCARD_BYTES,
  readJson,
} from "../src/body.ts";

/** A body of this many spaces, in pieces of 1 MB. `read` tells how many pieces were taken. */
function spaces(size: number) {
  let left = size;
  let pieces = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (left === 0) return controller.close();
        const length = Math.min(left, MAX_BODY_BYTES);
        left -= length;
        pieces++;
        controller.enqueue(new Uint8Array(length).fill(32));
      },
    },
    { highWaterMark: 0 },
  );
  return { request: new Request("http://localhost", { method: "POST", body }), read: () => pieces };
}

const post = (body?: BodyInit) => new Request("http://localhost", { method: "POST", body });

test("uses the limits we chose", () => {
  expect([MAX_BODY_BYTES, MAX_DISCARD_BYTES]).toEqual([1_048_576, 8_388_608]);
});

test("checkSize believes a size that is too large", () => {
  const check = (size?: string) => () =>
    checkSize(new Headers(size === undefined ? {} : { "content-length": size }));
  for (const size of [undefined, "0", String(MAX_BODY_BYTES)]) expect(check(size)).not.toThrow();
  expect(check(String(MAX_BODY_BYTES + 1))).toThrow("That is too much to send at once.");
});

describe("readJson", () => {
  test("reads JSON, and nothing as undefined", async () => {
    expect(await readJson(post('{"a":"é"}'))).toEqual({ a: "é" });
    expect(await readJson(post())).toBeUndefined();
    expect(await readJson(post(""))).toBeUndefined();
  });

  test("refuses what is not JSON, or not even text", async () => {
    const error = { code: "bad_request", message: "The request is not valid JSON." };
    for (const body of ["{", new Uint8Array([0x22, 0xff, 0x22])]) {
      await expect(readJson(post(body))).rejects.toMatchObject(error);
    }
  });

  test("the largest size is fine, and one byte more is not", async () => {
    const full = `"${"x".repeat(MAX_BODY_BYTES - 2)}"`;
    expect(await readJson(post(full))).toHaveLength(MAX_BODY_BYTES - 2);
    await expect(readJson(post(`${full} `))).rejects.toMatchObject({
      code: "too_large",
      message: "That is too much to send at once.",
    });
  });

  test("reads a refused body to its end, but not for ever", async () => {
    const whole = spaces(MAX_DISCARD_BYTES + 1);
    await expect(readJson(whole.request)).rejects.toMatchObject({ code: "too_large" });
    expect(whole.read()).toBe(9);
    const endless = spaces(20 * MAX_BODY_BYTES);
    await expect(readJson(endless.request)).rejects.toMatchObject({ code: "too_large" });
    expect(endless.read()).toBe(9);
    const edge = spaces(MAX_DISCARD_BYTES);
    await expect(readJson(edge.request)).rejects.toMatchObject({ code: "too_large" });
    expect(edge.read()).toBe(8);
  });
});

describe("discardBody", () => {
  test("reads everything up to the limit, and then gives up", async () => {
    const small = spaces(3 * MAX_BODY_BYTES);
    await discardBody(small.request);
    expect([small.read(), small.request.bodyUsed]).toEqual([3, true]);
    const endless = spaces(20 * MAX_BODY_BYTES);
    await discardBody(endless.request);
    expect(endless.read()).toBe(9);
  });

  test("does nothing without a body, or after it was read", async () => {
    await discardBody(post());
    const used = post("{}");
    await readJson(used);
    await discardBody(used);
    expect(used.bodyUsed).toBe(true);
  });
});
