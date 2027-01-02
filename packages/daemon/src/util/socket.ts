/** Connects to a daemon. Only Bun's own WebSocket can send a login, and TypeScript picks the browser's. */
export function openSocket(base: string, token: string): Bun.WebSocket {
  const BunSocket = WebSocket as unknown as new (
    url: string,
    options: Bun.WebSocketOptions,
  ) => Bun.WebSocket;
  const url = `${base.replace(/^http/, "ws")}/v1/ws`;
  return new BunSocket(url, { headers: { Authorization: `Bearer ${token}` } });
}
