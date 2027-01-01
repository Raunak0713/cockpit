#!/usr/bin/env bun
// Deterministic fake pi speaking JSONL RPC and used to test the capture harness.
const hang = process.env.FAKE_PI_HANG === "1";

process.stdout.write(`${JSON.stringify({ type: "agent_start" })}\n`);

const decoder = new TextDecoder();
let buffer = "";
const reader = Bun.stdin.stream().getReader();

function respond(command: { id?: unknown; type?: unknown }): void {
  const id = typeof command.id === "string" ? command.id : null;
  const type = typeof command.type === "string" ? command.type : "";
  if (id === null) return;
  let data: unknown = {};
  if (type === "get_state") {
    data = {
      model: {
        id: "deepseek-flash",
        name: "DeepSeek V4.1 Flash",
        provider: "deepseek",
        contextWindow: 100000,
      },
      thinkingLevel: "high",
    };
  } else if (type === "get_available_models") {
    data = {
      models: [
        {
          id: "claude-fable-5",
          name: "Claude Fable 5",
          provider: "anthropic",
          contextWindow: 1000000,
          cost: { input: 10, output: 50 },
        },
      ],
    };
  } else if (type === "get_available_thinking_levels") {
    data = { levels: ["off", "low", "high", "max"] };
  } else if (type === "get_commands") {
    data = { commands: [] };
  } else if (type === "get_session_stats") {
    data = { tokens: { input: 0, output: 0 }, cost: 0 };
  }
  const response = { id, type: "response", command: type, success: true, data };
  process.stdout.write(`${JSON.stringify(response)}\n`);
}

while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  let idx = buffer.indexOf("\n");
  while (idx !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    idx = buffer.indexOf("\n");
    if (line.length === 0) continue;
    let command: unknown;
    try {
      command = JSON.parse(line);
    } catch {
      continue;
    }
    if (hang || typeof command !== "object" || command === null) continue;
    respond(command as { id?: unknown; type?: unknown });
  }
}

export {};
