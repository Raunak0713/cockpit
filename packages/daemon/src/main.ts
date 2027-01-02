import { runCli } from "./cli.ts";

export * from "./version.ts";

/** Sets the exit code instead of exiting, because `start` keeps running. */
export async function main(args: string[]): Promise<void> {
  const code = await runCli(args, { env: process.env, out: console.log, err: console.error });
  if (code !== null) process.exitCode = code;
}

if (import.meta.main) await main(process.argv.slice(2));
