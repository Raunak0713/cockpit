// The real pi program with a stand-in model, so that tests need no account and cost nothing.
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isRecord } from "@cockpit/protocol";
import { startProcess } from "../../src/process.ts";
import { quietLog } from "./samples.ts";

export const PI = resolve(import.meta.dir, "../../node_modules/.bin/pi");
export const GATE = resolve(import.meta.dir, "../../extensions/cockpit-gate.ts");

/** Starting a real program takes far longer on a busy Mac. This only limits how long a hang lasts. */
export const REAL_PI_MS = 60_000;

type Json = Record<string, unknown>;

/** What the model does next: say something, think first, call tools, or fail. */
export type Reply =
  | string
  | { thinking: string; text: string }
  | Array<[tool: string, input: Json]>
  | { status: number };

/** Who spoke last in a request to the model, and what was said. */
export function lastMessage(request: string): { role: string; text: string } {
  const { role, content } = JSON.parse(request).messages.at(-1);
  const parts = Array.isArray(content) ? content : [{ text: content }];
  return { role, text: parts.map((part: Json) => part.text ?? "").join("") };
}

/**
 * Speaks just enough of the OpenAI format. Answers with each reply in turn, and then with "done".
 * Or a function picks the reply.
 */
export function startModel(replies: Reply[] | ((request: string) => Reply)) {
  const left = Array.isArray(replies) ? [...replies] : [];
  const requests: string[] = [];
  let calls = 0;
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: async (request) => {
      const asked = await request.text();
      requests.push(asked);
      const reply = typeof replies === "function" ? replies(asked) : (left.shift() ?? "done");
      if (typeof reply === "object" && "status" in reply) {
        const error = { message: "The stand-in model refused." };
        return Response.json({ error }, { status: reply.status });
      }
      const said = typeof reply === "string" ? { thinking: "", text: reply } : reply;
      const delta =
        "text" in said
          ? {
              role: "assistant",
              content: said.text,
              ...(said.thinking ? { reasoning_content: said.thinking } : {}),
            }
          : {
              role: "assistant",
              tool_calls: said.map(([name, input], index) => ({
                ...{ index, id: `call_${++calls}`, type: "function" },
                function: { name, arguments: JSON.stringify(input) },
              })),
            };
      const chunk = (choice: Json) =>
        `data: ${JSON.stringify({ id: "r", object: "chat.completion.chunk", choices: [{ index: 0, ...choice }] })}\n\n`;
      const reason = "text" in said ? "stop" : "tool_calls";
      const body = `${chunk({ delta })}${chunk({ delta: {}, finish_reason: reason })}data: [DONE]\n\n`;
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}/v1`,
    /** What pi told the model, one text for each request. */
    requests,
    stop: () => server.stop(true),
  };
}

/** A settings folder for pi with only the stand-in model in it, and the environment that uses it. */
export function piHome(root: string, modelUrl: string): Record<string, string> {
  const agent = join(root, "pi-agent");
  mkdirSync(agent, { recursive: true });
  const thinkingLevelMap = { off: null, minimal: null, medium: null, max: "max" };
  const models = [
    { id: "stand-in", name: "Stand-in" },
    { id: "thinker", name: "Thinker", reasoning: true, thinkingLevelMap },
  ];
  const provider = { baseUrl: modelUrl, api: "openai-completions", apiKey: "none", models };
  writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: { local: provider } }));
  return {
    ...{ PATH: process.env.PATH ?? "", HOME: root, PI_CODING_AGENT_DIR: agent },
    ...{ PI_OFFLINE: "1", PI_TELEMETRY: "0" },
  };
}

/** A program that stands in for a pi that misbehaves. `code` runs once the gate has said hello. */
export function pretendPi(folder: string, code: string): string {
  const hello = { type: "extension_ui_request", method: "setStatus", statusKey: "cockpit-gate" };
  const file = join(folder, "pi.ts");
  writeFileSync(
    file,
    `const say = (record) => console.log(JSON.stringify(record));
     const reply = (id) => say({ type: "response", id, success: true, data: {} });
     const onCommand = async (run) => {
       for await (const line of console) run(JSON.parse(line));
     };
     say(${JSON.stringify(hello)});
     ${code}`,
  );
  const binary = join(folder, "pi");
  writeFileSync(binary, `#!/bin/sh\nexec "${process.execPath}" "${file}"\n`, { mode: 0o755 });
  return binary;
}

export function startRealPi(folder: string, replies: Reply[], args: string[] = []) {
  const root = realpathSync(folder);
  const cwd = join(root, "project");
  mkdirSync(cwd, { recursive: true });
  const model = startModel(replies);
  const records: Json[] = [];
  const waiting = new Set<() => void>();
  const pi = startProcess({
    name: "pi",
    command: [PI, "--mode", "rpc", "--model", "local/stand-in", ...args],
    ...{ cwd, env: piHome(root, model.url), log: quietLog().log },
    onRecord: (record) => {
      if (isRecord(record)) records.push(record);
      for (const check of [...waiting]) check();
    },
    onExit: model.stop,
  });
  /** The first record that fits and was not returned before. */
  const seen = new Set<Json>();
  const next = (fits: (record: Json) => boolean): Promise<Json> =>
    new Promise((done) => {
      const check = () => {
        const found = records.find((record) => !seen.has(record) && fits(record));
        if (!found) return;
        seen.add(found);
        waiting.delete(check);
        done(found);
      };
      waiting.add(check);
      check();
    });
  return {
    ...{ cwd, pi, records, model, next },
    prompt: (message: string) => pi.write({ type: "prompt", message }),
    question: () =>
      next(({ type, method }) => type === "extension_ui_request" && method === "input"),
    settled: () => next(({ type }) => type === "agent_settled"),
    answer: (question: Json, answer: Json) =>
      pi.write({ type: "extension_ui_response", id: question.id, ...answer }),
    has: (file: string) => existsSync(join(cwd, file)),
  };
}
