// The conversations that record-pi.ts records. One fixture file each. Spec: PLAN.md M0-07.
import { APPROVAL_TITLE } from "../extensions/cockpit-gate.ts";
import type { PiRecord, PiTalk } from "./record-pi.ts";

export interface PiScenario {
  name: string;
  /** Made-up project files, by path. */
  files: Record<string, string>;
  /** Load the approval gate. */
  gate?: boolean;
  piArgs?: string[];
  run: (pi: PiTalk) => Promise<void>;
}

const FILES = {
  "README.md": "# Fruit shop\n\nA made-up project for recordings.\n",
  "fruit.txt": "mango\npear\n",
};

const settled = (pi: PiTalk) => pi.waitFor("the run to settle", (r) => r.type === "agent_settled");

const streamed = (pi: PiTalk, kind: string) =>
  pi.waitFor(kind, (r) => (r.assistantMessageEvent as PiRecord | undefined)?.type === kind);

const approval = (pi: PiTalk) =>
  pi.waitFor("an approval", (r) => r.type === "extension_ui_request" && r.title === APPROVAL_TITLE);

const answer = (pi: PiTalk, request: PiRecord, value: PiRecord) =>
  pi.write({ type: "extension_ui_response", id: request.id, value: JSON.stringify(value) });

async function ask(pi: PiTalk, message: string): Promise<void> {
  await pi.send({ type: "prompt", message });
  await settled(pi);
}

const WRITE_PLUM = "Use the write tool to create plum.txt containing the word plum. Then say done.";
const ESSAY = "Without using tools, write 600 words about the history of apples.";

export const SCENARIOS: PiScenario[] = [
  {
    name: "text",
    files: FILES,
    piArgs: ["--thinking", "off"],
    run: async (pi) => {
      await pi.send({ type: "get_state" });
      await ask(pi, "Without using tools, name three fruits in one short sentence.");
      await pi.send({ type: "get_session_stats" });
    },
  },
  {
    name: "thinking",
    files: FILES,
    piArgs: ["--thinking", "high"],
    run: (pi) =>
      ask(pi, "Without tools: a shop sells 17 boxes of 23 pears and 9 go bad. How many are left?"),
  },
  {
    name: "tools",
    files: FILES,
    run: (pi) =>
      ask(
        pi,
        "Do these one at a time, each with the named tool. 1. read fruit.txt. 2. edit fruit.txt, " +
          "changing pear to plum. 3. write new.txt containing kiwi. 4. bash: cat fruit.txt new.txt. " +
          "5. bash: cat missing.txt. Then say done.",
      ),
  },
  {
    name: "approve",
    files: FILES,
    gate: true,
    run: async (pi) => {
      await pi.send({ type: "prompt", message: WRITE_PLUM });
      answer(pi, await approval(pi), { decision: "allow" });
      await settled(pi);
    },
  },
  {
    name: "deny",
    files: FILES,
    gate: true,
    run: async (pi) => {
      await pi.send({ type: "prompt", message: `${WRITE_PLUM} If it is refused, just say so.` });
      const message = "Not now. Leave the folder as it is and stop.";
      answer(pi, await approval(pi), { decision: "deny", message });
      await settled(pi);
    },
  },
  {
    name: "steer",
    files: FILES,
    run: async (pi) => {
      await pi.send({
        type: "prompt",
        message: "Use the bash tool to run `sleep 3`. Then say slept.",
      });
      await pi.waitFor("a tool to start", (r) => r.type === "tool_execution_start");
      await pi.send({ type: "steer", message: "Also say the word mango in your answer." });
      await pi.send({ type: "follow_up", message: "Now say only the word pear." });
      await settled(pi);
    },
  },
  {
    name: "stop",
    files: FILES,
    gate: true,
    piArgs: ["--thinking", "off"],
    run: async (pi) => {
      await pi.send({ type: "prompt", message: WRITE_PLUM });
      await approval(pi);
      await pi.send({ type: "abort" });
      await settled(pi);
      await pi.send({ type: "prompt", message: ESSAY });
      await streamed(pi, "text_delta");
      await pi.send({ type: "abort" });
      await settled(pi);
    },
  },
  {
    name: "error",
    files: FILES,
    piArgs: ["--api-key", "not-a-real-key"],
    run: async (pi) => {
      await pi.send({ type: "set_model", provider: "nobody", modelId: "no-such-model" });
      await ask(pi, "Say hello.");
    },
  },
  {
    name: "compact",
    files: {
      ...FILES,
      // Keep almost nothing, so that a short conversation is long enough to compact.
      ".pi/settings.json": JSON.stringify({ compaction: { keepRecentTokens: 1 } }),
    },
    piArgs: ["--thinking", "off"],
    run: async (pi) => {
      await ask(pi, "Without tools, name one fruit.");
      await ask(pi, "Without tools, name another one.");
      await pi.send({ type: "compact" });
      await ask(pi, "Without tools, which fruits did you name?");
    },
  },
  {
    name: "entries",
    files: FILES,
    piArgs: ["--thinking", "off"],
    run: async (pi) => {
      await ask(pi, "Without tools, say one.");
      const first = await pi.send({ type: "get_entries" });
      const since = (first.data as PiRecord | undefined)?.leafId;
      await ask(pi, "Without tools, say two.");
      await pi.send({ type: "get_entries", since });
      await pi.send({ type: "get_entries", since: "no-such-entry" });
    },
  },
];
