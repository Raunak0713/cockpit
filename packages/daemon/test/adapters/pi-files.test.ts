import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { deletePiSession } from "../../src/adapters/pi-files.ts";
import { tempFolders } from "../helpers/samples.ts";

const folders = tempFolders();
afterAll(() => folders.clean());

const ID = "01a2d592-e8ef-7048";
function start() {
  const home = folders.make();
  const save = (path: string, id = ID, type = "session") => {
    const file = join(home, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ type, id, cwd: "/a" })}\n{"type":"message"}\n`);
    return file;
  };
  return { home, save, agent: ".pi/agent" };
}

describe("the file of a pi session", () => {
  test("is deleted, and no other one", async () => {
    const { home, save, agent } = start();
    const mine = save(`${agent}/sessions/--a--/2027_${ID}.jsonl`);
    const others = [
      save(`${agent}/sessions/--a--/2027_other.jsonl`, "other"),
      save(`${agent}/sessions/--a--/2027_x${ID}.jsonl`, `x${ID}`),
      save(`${agent}/sessions/--a--/2027_${ID}.jsonl.bak`),
      // These only look like it.
      save(`${agent}/sessions/--b--/2027_${ID}.jsonl`, "other"),
      save(`${agent}/sessions/--c--/2027_${ID}.jsonl`, ID, "message"),
    ];
    const broken = join(home, agent, "sessions/--d--", `2027_${ID}.jsonl`);
    mkdirSync(dirname(broken));
    writeFileSync(broken, "not JSON");
    expect(await deletePiSession(ID, { HOME: home })).toBe(1);
    expect(existsSync(mine)).toBe(false);
    for (const other of [...others, broken]) expect(existsSync(other)).toBe(true);
    expect(await deletePiSession(ID, { HOME: home })).toBe(0);
  });

  test("is found wherever the person told pi to keep it", async () => {
    const { home, save } = start();
    const places = ["args", "env", "settings", "agent/sessions/--a--"];
    for (const place of places) save(`${place}/1_${ID}.jsonl`);
    writeFileSync(
      join(home, "agent/settings.json"),
      JSON.stringify({ sessionDir: join(home, "settings") }),
    );
    const env = {
      PI_CODING_AGENT_DIR: join(home, "agent"),
      PI_CODING_AGENT_SESSION_DIR: join(home, "env"),
    };
    expect(await deletePiSession(ID, env, ["--session-dir", join(home, "args")])).toBe(4);
    for (const place of places) expect(readdirSync(join(home, place))).toEqual([]);
  });

  test("an id that could point elsewhere deletes nothing, and neither does a link", async () => {
    const { home, save, agent } = start();
    const file = save(`${agent}/sessions/--a--/x_.jsonl`, "");
    for (const id of ["", "../x", "a/b", "*", "."]) {
      expect(await deletePiSession(id, { HOME: home })).toBe(0);
    }
    const real = save("elsewhere.jsonl");
    symlinkSync(real, join(home, agent, `sessions/--a--/1_${ID}.jsonl`));
    expect(await deletePiSession(ID, { HOME: home })).toBe(0);
    for (const kept of [file, real]) expect(existsSync(kept)).toBe(true);
  });

  test("without any pi folder there is nothing to delete", async () => {
    expect(await deletePiSession(ID, { HOME: folders.make() })).toBe(0);
  });
});
