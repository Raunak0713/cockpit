import { afterAll, expect, test } from "bun:test";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runMutationCheck } from "../scripts/mutate.ts";
import { tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const SOURCE = "export const isFive = (n: number): boolean => n === 5;\n";

/** A project with one module, and a test that expects this of `isFive(5)`. */
function project(expected: boolean) {
  const root = realpathSync(folders.make());
  const target = { name: "five", file: "five.ts", test: "five.test.ts", threshold: 80 };
  const config = { overallThreshold: 80, targets: [target] };
  writeFileSync(join(root, "mutation.config.ts"), `export default ${JSON.stringify(config)};\n`);
  writeFileSync(join(root, "five.ts"), SOURCE);
  writeFileSync(
    join(root, "five.test.ts"),
    `import { expect, test } from "bun:test";
import { isFive } from "./five.ts";
test("five", () => expect(isFive(5)).toBe(${expected}));
`,
  );
  return root;
}

test("a good test catches every change, and the file is as it was", async () => {
  const root = project(true);
  const { ok, results } = await runMutationCheck(root);
  expect(ok).toBe(true);
  expect(results[0]).toMatchObject({ total: 2, killed: 2, cached: false });
  expect(readFileSync(join(root, "five.ts"), "utf8")).toBe(SOURCE);
  expect((await runMutationCheck(root)).results[0]).toMatchObject({ killed: 2, cached: true });
});

test("regression: tests that fail without any change don't count as catching one", async () => {
  const root = project(false);
  expect(runMutationCheck(root)).rejects.toThrow("five: its tests fail before anything is changed");
  expect(existsSync(join(root, ".gate/mutation-cache.json"))).toBe(false);
});
