import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkExtraArgs,
  PiConnection,
  type PiOptions,
  type PiRecord,
  PiRefusedError,
  piEnv,
} from "../src/adapters/pi-connection.ts";
import { NotDeliveredError } from "../src/errors.ts";
import { PI, piHome, REAL_PI_MS, startModel } from "./helpers/real-pi.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

setDefaultTimeout(REAL_PI_MS);
const folders = tempFolders();
const undo: Array<() => unknown> = [];
afterAll(async () => {
  await Promise.all(undo.map((step) => step()));
  folders.clean();
});

function setUp(extra: Partial<PiOptions> = {}) {
  const root = realpathSync(folders.make());
  const model = startModel(["hello"]);
  undo.push(model.stop);
  const records: PiRecord[] = [];
  const lost = Promise.withResolvers<string>();
  const options: PiOptions = {
    ...{ binary: PI, extraArgs: [], args: ["--model", "local/stand-in"], cwd: root },
    ...{ env: piHome(root, model.url), log: quietLog().log },
    onRecord: (record) => void records.push(record),
    onLost: lost.resolve,
    ...extra,
  };
  const open = async () => {
    const opened = await PiConnection.open(options);
    undo.push(() => opened.pi.close());
    return opened;
  };
  return { records, open, lost: lost.promise };
}

/** A stand-in for a pi that misbehaves. `code` runs once the gate has said hello. */
function pretend(code: string, extra: Partial<PiOptions> = {}) {
  const folder = folders.make();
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
  return setUp({ binary, args: [], ...extra });
}

describe("real pi", () => {
  test.concurrent("answers, runs a prompt and closes", async () => {
    const { open, records } = setUp();
    const { pi, state } = await open();
    expect(state).toMatchObject({ sessionId: expect.any(String), model: { id: "stand-in" } });
    const sent = await pi.ask({ type: "prompt", message: "hi", streamingBehavior: "steer" });
    expect(sent).toEqual({ disposition: "started" });
    await pi.ask({ type: "abort" }, null);
    expect(records.some(({ type }) => type === "agent_settled")).toBe(true);
    await pi.close();
    expect(pi.isOpen).toBe(false);
    await expect(pi.write({})).rejects.toBeInstanceOf(NotDeliveredError);
  });

  test.concurrent("says no to an unknown model", async () => {
    const { pi } = await setUp().open();
    const asked = pi.ask({ type: "set_model", provider: "nobody", modelId: "none" });
    await expect(asked).rejects.toBeInstanceOf(PiRefusedError);
  });

  test.concurrent("is closed again if the gate is missing or does nothing", async () => {
    const other = join(realpathSync(folders.make()), "other.ts");
    writeFileSync(other, "export default () => undefined;");
    await expect(setUp({ gateFile: other }).open()).rejects.toMatchObject({
      ...{ code: "agent_unavailable", message: expect.stringContaining("safety check") },
    });
    await expect(setUp({ gateFile: "/not/there.ts" }).open()).rejects.toMatchObject({
      message: "pi stopped while starting.",
    });
  });
});

describe("a pi that misbehaves", () => {
  test("is not there", async () => {
    await expect(setUp({ binary: "/no/such/pi" }).open()).rejects.toMatchObject({
      ...{ code: "agent_unavailable", message: expect.stringContaining("not installed") },
    });
  });

  test("never gets ready", async () => {
    const { open } = pretend("onCommand(() => undefined);", { readyMs: 300 });
    await expect(open()).rejects.toMatchObject({ message: "pi did not get ready in time." });
  });

  test("is slow to start, which is fine", async () => {
    const { open } = pretend("setTimeout(() => onCommand(({ id }) => reply(id)), 100);");
    expect((await open()).state).toEqual({});
  });

  test("dies later, and every open question fails", async () => {
    const { open, lost } = pretend(
      'onCommand(({ id, type }) => type === "abort" ? process.exit(3) : reply(id));',
    );
    const { pi } = await open();
    await expect(pi.ask({ type: "abort" }, null)).rejects.toThrow("pi ended");
    expect(await lost).toBe("pi stopped unexpectedly (code 3).");
    expect(pi.isOpen).toBe(false);
  });

  test("does not answer one command", async () => {
    const { open } = pretend('onCommand(({ id, type }) => type === "get_state" && reply(id));', {
      replyMs: 50,
    });
    const { pi } = await open();
    await expect(pi.ask({ type: "clear_queue" })).rejects.toThrow("did not answer clear_queue");
    expect(pi.isOpen).toBe(true);
  });

  test("talks garbage, and is closed", async () => {
    const { open, lost } = pretend(
      'onCommand(({ id, type }) => { if (type === "get_state") reply(id); else for (const t of "abc") console.log(t); });',
    );
    const { pi } = await open();
    await pi.write({ type: "abort" });
    expect(await lost).toBe("Cockpit doesn't understand this version of pi.");
  });

  test("talks garbage from the start", async () => {
    const { open } = pretend('for (const t of "abc") console.log(t); onCommand(() => undefined);');
    await expect(open()).rejects.toMatchObject({
      message: "Cockpit doesn't understand this version of pi.",
    });
  });

  test("leaves out what is not a record", async () => {
    const { open, records } = pretend('console.log("7"); onCommand(({ id }) => reply(id));');
    await open();
    expect(records.map(({ type }) => type)).toEqual(["extension_ui_request", "response"]);
  });
});

test("arguments that would get around the gate are refused", () => {
  expect(checkExtraArgs(["--extension", "x.ts", "--verbose"])).toHaveLength(3);
  for (const bad of ["--no-extensions", "-ne", "--mode=json", "--session-id", "--", "-p"]) {
    expect(() => checkExtraArgs(["--verbose", bad])).toThrow("extraArgs");
  }
});

test("pi gets the environment, but not what is Cockpit's own", () => {
  const env = piEnv({ PATH: "/bin", API_KEY: "k", COCKPIT_HOME: "/x", EMPTY: undefined });
  expect(env).toEqual({
    ...{ PATH: "/bin", API_KEY: "k", PI_OFFLINE: "1", PI_SKIP_VERSION_CHECK: "1" },
  });
});
