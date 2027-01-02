import { expect, test } from "bun:test";
import { openLine } from "./open-line.ts";

test("sends the login in a header, and never in the address", () => {
  const made: unknown[][] = [];
  class Socket {
    onmessage = null;
    onclose = null;
    send = () => undefined;
    close = () => undefined;
    constructor(...args: unknown[]) {
      made.push(args);
    }
  }
  const line = openLine({ url: "https://my-mac.example.ts.net", token: "d_1.secret" }, Socket);
  expect(line).toBeInstanceOf(Socket);
  expect(made).toEqual([
    [
      ...["wss://my-mac.example.ts.net/v1/ws", undefined],
      { headers: { Authorization: "Bearer d_1.secret" } },
    ],
  ]);
});
