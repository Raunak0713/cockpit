#!/usr/bin/env bun
// Fake pi with just enough behaviour to run every recording scenario. FAKE_PI_MODE: crash | silent.
import { APPROVAL_TITLE } from "../../extensions/cockpit-gate.ts";
import { createLineSplitter } from "../../scripts/capture-pi.ts";

const mode = process.env.FAKE_PI_MODE;
if (mode === "crash") {
  console.error("no such model");
  process.exit(3);
}

const out = (record: object) => process.stdout.write(`${JSON.stringify(record)}\n`);
const settle = () => out({ type: "agent_settled" });
let running = false;

function prompt(message: string): void {
  running = true;
  out({ type: "agent_start" });
  const text = `cwd ${process.cwd()} key ${process.env.FAKE_API_KEY}`;
  out({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: text } });
  if (message.includes("plum.txt")) {
    out({ type: "extension_ui_request", id: "u1", method: "input", title: APPROVAL_TITLE });
  } else if (message.includes("sleep")) {
    out({ type: "tool_execution_start", toolName: "bash" });
  } else if (!message.includes("600 words")) {
    running = false;
    settle();
  }
}

const splitter = createLineSplitter();
const decoder = new TextDecoder();
for await (const chunk of Bun.stdin.stream()) {
  for (const line of splitter.push(decoder.decode(chunk, { stream: true }))) {
    const command = JSON.parse(line);
    if (mode === "silent") continue;
    if (command.type === "extension_ui_response") {
      out({ type: "answered", value: command.value });
      settle();
      continue;
    }
    const success = command.type !== "set_model" && command.since !== "no-such-entry";
    const data = { leafId: "e1", baseUrl: "https://llm.corp.example/v1", args: process.argv };
    out({ id: command.id, type: "response", command: command.type, success, data });
    if (command.type === "prompt") prompt(command.message);
    if (command.type === "follow_up" || (command.type === "abort" && running)) settle();
  }
}
