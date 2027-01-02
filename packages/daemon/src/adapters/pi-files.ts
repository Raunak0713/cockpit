// Where pi keeps its conversations: one file for each, with the session's id at the end of its name.
import { lstat, readdir, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isRecord } from "@cockpit/protocol";
import { expandTilde } from "../config.ts";

/** What pi allows as an id. Anything else could point to another file. */
const ID = /^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$/;
/** The first line is short: an id, a time and a folder. */
const HEADER_BYTES = 64 * 1024;

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const isMissing = (error: unknown): boolean =>
  error instanceof Error &&
  "code" in error &&
  (error.code === "ENOENT" || error.code === "ENOTDIR");

/** Nothing there is the same as an empty folder. Any other problem must be known. */
const list = (folder: string): Promise<string[]> =>
  readdir(folder).catch((error: unknown) => {
    if (isMissing(error)) return [];
    throw error;
  });

/** Every folder that pi may use, because the person can move it in three ways. */
async function sessionFolders(
  env: Record<string, string | undefined>,
  extraArgs: string[],
): Promise<string[]> {
  const agent = expandTilde(env.PI_CODING_AGENT_DIR || join(env.HOME || homedir(), ".pi/agent"));
  const settings = Bun.file(join(agent, "settings.json"));
  const saved = (await settings.exists()) ? parse(await settings.text()) : null;
  const at = extraArgs.indexOf("--session-dir");
  const moved = [
    at < 0 ? undefined : extraArgs[at + 1],
    env.PI_CODING_AGENT_SESSION_DIR,
    isRecord(saved) ? saved.sessionDir : undefined,
  ];
  const given = moved.filter((each) => typeof each === "string" && each !== "") as string[];
  return [join(agent, "sessions"), ...given.map((folder) => expandTilde(folder))];
}

/** Deletes what pi saved of one session, for good. Returns how many files that were. */
export async function deletePiSession(
  nativeId: string,
  env: Record<string, string | undefined>,
  extraArgs: string[] = [],
): Promise<number> {
  if (!ID.test(nativeId)) return 0;
  let count = 0;
  for (const root of new Set(await sessionFolders(env, extraArgs))) {
    // pi makes a folder in it for each project.
    const folders = [root, ...(await list(root)).map((name) => join(root, name))];
    for (const folder of folders) {
      for (const name of await list(folder)) {
        if (!name.endsWith(`_${nativeId}.jsonl`)) continue;
        const path = join(folder, name);
        if (!(await lstat(path)).isFile()) continue;
        const start = await Bun.file(path).slice(0, HEADER_BYTES).text();
        const header = parse(start.split("\n")[0] ?? "");
        if (!isRecord(header) || header.type !== "session" || header.id !== nativeId) continue;
        await unlink(path);
        count++;
      }
    }
  }
  return count;
}
