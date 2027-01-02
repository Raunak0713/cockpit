import { afterAll, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AlreadyRunningError, readLock, takeLock } from "../src/lock.ts";
import { inspectProcess } from "../src/util/proc.ts";
import { tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);
const fresh = () => join(folders.make(), "daemon.lock");
const startedAt = inspectProcess(process.pid)?.startedAt ?? 0;

test("only one can hold it, and it tells who and where", () => {
  const path = fresh();
  const lock = takeLock(path);
  expect(readLock(path)).toEqual({ pid: process.pid, startedAt });
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(() => takeLock(path)).toThrow(AlreadyRunningError);
  expect(() => takeLock(path)).toThrow(`already running (process ${process.pid})`);
  expect(new AlreadyRunningError(1).name).toBe("AlreadyRunningError");
  lock.publish(4_321);
  expect(readLock(path)).toEqual({ pid: process.pid, startedAt, port: 4_321 });
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(readdirSync(join(path, ".."))).toEqual(["daemon.lock"]);
  lock.release();
  expect(existsSync(path)).toBe(false);
  // Someone may have deleted the file by hand.
  lock.release();
  takeLock(path).release();
});

test.each([
  ["of a process that is gone", JSON.stringify({ pid: 2 ** 30, startedAt })],
  ["whose process ID was used again", JSON.stringify({ pid: process.pid, startedAt: 1_000 })],
  ["with half its text", '{"pid":'],
  ["without an owner", "{}"],
  ["with an owner that makes no sense", JSON.stringify({ pid: `${process.pid}`, startedAt })],
  ["without a start time", `{"pid":${process.pid}}`],
  ["that is no object", "null"],
])("a lock %s is taken over", (_name, text) => {
  const path = fresh();
  writeFileSync(path, text);
  expect(readLock(path)).toBeNull();
  const lock = takeLock(path);
  expect(readLock(path)).toEqual({ pid: process.pid, startedAt });
  lock.release();
});

test("a port that makes no sense is left out", () => {
  const path = fresh();
  writeFileSync(path, JSON.stringify({ pid: process.pid, startedAt, port: "x" }));
  expect(readLock(path)).toEqual({ pid: process.pid, startedAt });
  expect(readFileSync(path, "utf8")).toContain("x");
});
