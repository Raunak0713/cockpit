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

/** What the model does next: say something, or call tools. */
export type Reply = string | Array<[tool: string, input: Json]>;

/** Speaks just enough of the OpenAI format. Answers with each reply in turn, and then with "done". */
export function startModel(replies: Reply[]) {
  const left = [...replies];
  const requests: string[] = [];
  let calls = 0;
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: async (request) => {
      requests.push(await request.text());
      const reply = left.shift() ?? "done";
      const delta =
        typeof reply === "string"
          ? { role: "assistant", content: reply }
          : {
              role: "assistant",
              tool_calls: reply.map(([name, input], index) => ({
                ...{ index, id: `call_${++calls}`, type: "function" },
                function: { name, arguments: JSON.stringify(input) },
              })),
            };
      const chunk = (choice: Json) =>
        `data: ${JSON.stringify({ id: "r", object: "chat.completion.chunk", choices: [{ index: 0, ...choice }] })}\n\n`;
      const reason = typeof reply === "string" ? "stop" : "tool_calls";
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
  const models = [{ id: "stand-in", name: "Stand-in" }];
  const provider = { baseUrl: modelUrl, api: "openai-completions", apiKey: "none", models };
  writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: { local: provider } }));
  return {
    ...{ PATH: process.env.PATH ?? "", HOME: root, PI_CODING_AGENT_DIR: agent },
    ...{ PI_OFFLINE: "1", PI_TELEMETRY: "0" },
  };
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
