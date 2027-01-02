import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";
import { Children, isProcessInfo } from "../src/children.ts";
import { startProcess } from "../src/process.ts";
import { Store } from "../src/store.ts";
import { inspectProcess } from "../src/util/proc.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const spawned: Bun.Subprocess[] = [];
afterAll(() => {
  for (const child of spawned) child.kill("SIGKILL");
  folders.clean();
});

const CHILD = join(import.meta.dir, "helpers", "child.ts");

function setup() {
  const { log, warnings } = quietLog();
  const store = new Store({ path: join(folders.make(), "state.db"), log });
  const saved = (): unknown => JSON.parse(store.getKv("children") ?? "null");
  return { log, warnings, store, saved, children: new Children(store, log) };
}

/** Starts a program that only ends when it is told to. Resolves once it runs. */
async function spawn(mode: "deaf" | "stubborn") {
  const child = Bun.spawn([process.execPath, CHILD, mode], { stdout: "pipe" });
  spawned.push(child);
  await child.stdout.getReader().read();
  return child;
}

test("the next run ends what was left behind, even a stubborn one", async () => {
  const { children, store, log, saved, warnings } = setup();
  const [polite, stubborn] = [await spawn("deaf"), await spawn("stubborn")];
  children.add(polite.pid);
  children.add(stubborn.pid);
  expect(saved()).toEqual([inspectProcess(polite.pid), inspectProcess(stubborn.pid)]);
  // As after a crash: a new daemon on the same database.
  await new Children(store, log).stopLeftovers();
  await Promise.all([polite.exited, stubborn.exited]);
  expect(polite.signalCode).toBe("SIGTERM");
  expect(stubborn.signalCode).toBe("SIGKILL");
  expect(saved()).toEqual([]);
  expect(warnings()).toEqual(Array(2).fill(expect.stringContaining("left behind")));
});

test("a program that only looks like ours is left alone", async () => {
  const { store, log, saved, warnings } = setup();
  const other = await spawn("deaf");
  const info = inspectProcess(other.pid);
  if (!info) throw new Error("it is running");
  const entries = [
    { ...info, startedAt: info.startedAt - 60_000 },
    { ...info, program: "something-else" },
    { ...info, pid: 0 },
    { ...info, pid: -1 },
    { ...info, pid: 1 },
    { pid: info.pid, program: info.program },
    { pid: info.pid, startedAt: info.startedAt },
    null,
  ];
  store.setKv("children", JSON.stringify(entries));
  await new Children(store, log).stopLeftovers();
  expect(inspectProcess(other.pid)).toEqual(info);
  expect(saved()).toEqual([]);
  expect(warnings()).toEqual([]);
});

test("only a complete entry, for one program, is ever used", () => {
  const good = { pid: 2, startedAt: 1, program: "pi" };
  expect(isProcessInfo(good)).toBe(true);
  const bad = [
    ...[1, 0, -1, -2, 1.5, "2", undefined].map((pid) => ({ ...good, pid })),
    { ...good, startedAt: "1" },
    { ...good, program: 1 },
    null,
  ];
  for (const entry of bad) expect(isProcessInfo(entry)).toBe(false);
});

test("trouble with the list is logged, and nothing else happens", async () => {
  const { store, children, warnings } = setup();
  store.setKv("children", "{");
  await children.stopLeftovers();
  expect(warnings()).toEqual(["the list of started programs is damaged"]);
  store.close();
  children.add(process.pid);
  expect(warnings().at(-1)).toBe("could not save the list of started programs");
});

test.each(["{", '{"pid":1}', "1"])("a damaged list (%s) does not stop the start", async (text) => {
  const { store, log, saved } = setup();
  store.setKv("children", text);
  await new Children(store, log).stopLeftovers();
  expect(saved()).toEqual([]);
});

test("an agent is on the list from its start to its end", async () => {
  const { children, log, saved } = setup();
  let answers = 0;
  const agent = startProcess({
    ...{ name: "pi", command: [process.execPath, CHILD], cwd: "/", env: {}, log, children },
    onRecord: () => void answers++,
    onExit: () => undefined,
  });
  expect(saved()).toMatchObject([{ pid: agent.pid }]);
  await agent.write({ hi: 1 });
  await agent.close();
  expect(answers).toBeGreaterThan(0);
  expect(saved()).toEqual([]);
  children.remove(agent.pid);
  children.add(agent.pid);
  expect(saved()).toEqual([]);
});
