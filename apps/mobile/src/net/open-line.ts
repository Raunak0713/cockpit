import type { Login } from "./login.ts";
import type { Line } from "./socket.ts";

/** React Native can send headers with a WebSocket, which browsers can't. */
type NativeSocket = new (
  url: string,
  protocols: undefined,
  options: { headers: Record<string, string> },
) => Line;

export function openLine(
  { url, token }: Pick<Login, "url" | "token">,
  Socket = WebSocket as unknown as NativeSocket,
): Line {
  const address = `${url.replace(/^http/, "ws")}/v1/ws`;
  // In a header, because addresses end up in logs.
  return new Socket(address, undefined, { headers: { Authorization: `Bearer ${token}` } });
}
