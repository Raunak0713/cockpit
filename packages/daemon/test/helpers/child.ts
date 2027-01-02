// A small program for the process tests. Its first argument says how to behave.
import { createLineSplitter } from "../../scripts/capture-pi.ts";

const mode = process.argv[2];
const say = (record: unknown) => process.stdout.write(`${JSON.stringify(record)}\n`);

if (mode === "stubborn" || mode === "deaf") {
  if (mode === "stubborn") process.on("SIGTERM", () => say({ ignored: "SIGTERM" }));
  setInterval(() => undefined, 1_000);
  say({ ready: true });
} else if (mode === "crash") {
  process.stderr.write("first problem\n\nlast words");
  process.exit(7);
} else if (mode === "half") {
  process.stdout.write('{"whole":1}\nnot json\n{"half":');
} else if (mode === "garbled") {
  process.stdout.write("a\nb\n{}\nc\n{}\nd\ne\nf\n");
} else if (mode === "flood") {
  for (let i = 0; i < 20_000; i++) process.stdout.write(`{"i":${i}}\n`);
} else if (mode === "orphan") {
  // Leaves a short-lived grandchild holding the output open.
  Bun.spawn(["sleep", "3"], { stdout: "inherit", stderr: "inherit" }).unref();
  say({ ready: true });
  process.exit(0);
} else {
  say({
    env: process.env.GIVEN,
    home: process.env.HOME,
    cwd: process.cwd(),
    args: process.argv.slice(3),
  });
  const splitter = createLineSplitter();
  const decoder = new TextDecoder();
  if (mode === "slow") await Bun.sleep(300);
  for await (const chunk of Bun.stdin.stream()) {
    for (const line of splitter.push(decoder.decode(chunk, { stream: true }))) {
      const record = JSON.parse(line);
      say({ echo: typeof record.big === "string" ? record.big.length : record });
    }
  }
  say({ bye: true });
}
